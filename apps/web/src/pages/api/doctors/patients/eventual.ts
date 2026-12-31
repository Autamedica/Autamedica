import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { badRequest, forbidden, internalError, jsonFail, jsonOk } from '@/lib/api-helpers';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from '@/lib/doctors/api/current-doctor-resolver';
import {
  validateEventualPatientDetails,
  normalizeEventualPatientDocument,
} from '@/lib/prescriptions/eventual-patient';
import {
  fetchOfficialIdentity,
  type OfficialIdentityResult,
} from '@/lib/interoperability/non-fhir.service';
import { isOfficialPhotoAvailable } from '@/lib/patients/services/renaper-display-privacy';
import { returnedRenaperDocumentMatches } from '@/lib/patients/services/renaper-identity-scope';
import {
  DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT,
  maskCuilForPreview,
  maskDniForPreview,
  maskRenaperLocationPreview,
  normalizeGenderAndRenaperSex,
  normalizeRenaperBirthDate,
  persistEventualPatientOfficialIdentity,
  recordEventualRenaperAudit,
  RENAPER_IDENTITY_SOURCE,
} from '@/lib/prescriptions/eventual-patient-renaper';
import type { PatientIdentityStatus } from '@/lib/patients/services/patient-identity.service';

type EventualPatientRpc = {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
};

type PrivateIdentityRow = {
  patient_id?: string | null;
  full_name?: string | null;
  document_type?: string | null;
  document_number?: string | null;
  birth_date?: string | null;
  gender?: string | null;
  phone?: string | null;
  email?: string | null;
};

type ExistingPatientLookupRow = {
  id?: string | null;
  user_id?: string | null;
  care_country?: string | null;
  birth_date?: string | null;
  gender?: string | null;
  official_full_name?: string | null;
  official_cuil?: string | null;
  puco_coverage_name?: string | null;
  address?: string | null;
  identity_status?: string | null;
  identity_verified_at?: string | null;
  identity_source?: string | null;
};

type EventualPatientBody = {
  fullName?: unknown;
  documentNumber?: unknown;
  birthDate?: unknown;
  gender?: unknown;
  contact?: unknown;
  address?: unknown;
  manualFallback?: unknown;
  consentAccepted?: unknown;
  careCountryConfirmed?: unknown;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const admin = createAstroAdminClient(locals?.runtime?.env);
  const untypedAdmin = admin as unknown as SupabaseClient;
  const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
    requireActive: true,
    requireClinicalApproval: true,
    surface: 'api/doctors/patients/eventual:GET',
  });

  if (resolved.ok === false) {
    if (resolved.reason === 'lookup_failed') {
      return internalError('eventual_patient_doctor_lookup_failed');
    }
    return buildDoctorLinkErrorResponse(resolved);
  }
  const doctor = resolved.doctor;

  const { data: rows, error } = await untypedAdmin
    .from('patient_private_identities')
    .select('patient_id, full_name, document_type, document_number, birth_date, gender, phone, email')
    .eq('doctor_id', doctor.id)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error) {
    return internalError('eventual_patients_list_failed');
  }

  const typedRows = (rows ?? []) as PrivateIdentityRow[];
  const items = typedRows.map((row) => ({
    patientId: row.patient_id,
    fullName: row.full_name,
    dni: row.document_number,
    documentType: row.document_type,
    birthDate: row.birth_date,
    gender: row.gender,
    contact: row.phone || row.email || null,
  }));

  return jsonOk(items);
};

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return forbidden('cross_origin_request');

  let body: EventualPatientBody;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return badRequest('request_too_large');
    body = JSON.parse(raw) as EventualPatientBody;
  } catch {
    return badRequest('invalid_json');
  }

  const admin = createAstroAdminClient(locals?.runtime?.env);
  const untypedAdmin = admin as unknown as SupabaseClient;
  const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
    requireActive: true,
    requireClinicalApproval: true,
    surface: 'api/doctors/patients/eventual:POST',
  });

  if (resolved.ok === false) {
    if (resolved.reason === 'lookup_failed') {
      return internalError('eventual_patient_doctor_lookup_failed');
    }
    return buildDoctorLinkErrorResponse(resolved);
  }
  const doctor = resolved.doctor;
  if (doctor.care_country !== 'AR' && doctor.care_country !== 'BR') {
    return forbidden('eventual_patient_doctor_country_invalid');
  }

  if (body.careCountryConfirmed !== true) {
    return badRequest('external_patient_care_country_confirmation_required');
  }

  const documentType = doctor.care_country === 'BR' ? 'CPF' : 'DNI';
  const documentNumber = normalizeEventualPatientDocument(String(body.documentNumber ?? ''));
  const { gender: normalizedGender, sexId, sexCode } = normalizeGenderAndRenaperSex(body.gender);
  const manualFallback = body.manualFallback === true;
  const manualAddress =
    typeof body.address === 'string' ? body.address.trim().slice(0, 300) || null : null;

  let resolvedFullName =
    typeof body.fullName === 'string' ? body.fullName.trim().replace(/\s+/g, ' ') : '';
  let resolvedBirthDate = typeof body.birthDate === 'string' ? body.birthDate.trim() : '';
  let resolvedGender = normalizedGender;
  let resolvedCoverage: string | null = null;
  let resolvedMaskedCuil: string | null = null;
  let resolvedMaskedAddress: string | null = null;
  let resolvedHasAddress = false;
  let resolvedHasCuil = false;
  let resolvedPhotoAvailable = false;
  let identityStatus: PatientIdentityStatus = 'unverified';
  let identitySource: string = 'manual_declared';
  let checkedAt: string | null = null;
  let officialResult: OfficialIdentityResult | null = null;
  let existingPatient: ExistingPatientLookupRow | null = null;

  // 1. Check if this doctor already registered this eventual patient previously
  if ((!resolvedFullName || !resolvedBirthDate) && documentNumber) {
    const { data: existingPrivateData } = await untypedAdmin
      .from('patient_private_identities')
      .select('full_name, birth_date, gender')
      .eq('doctor_id', doctor.id)
      .eq('care_country', doctor.care_country)
      .eq('document_type', documentType)
      .eq('document_number', documentNumber)
      .maybeSingle();

    const existingPrivate = existingPrivateData as PrivateIdentityRow | null;
    if (existingPrivate) {
      if (!resolvedFullName && existingPrivate.full_name) {
        resolvedFullName = String(existingPrivate.full_name).trim();
      }
      if (!resolvedBirthDate && existingPrivate.birth_date) {
        resolvedBirthDate = String(existingPrivate.birth_date).slice(0, 10);
      }
      if (!resolvedGender && existingPrivate.gender) {
        resolvedGender = normalizeGenderAndRenaperSex(existingPrivate.gender).gender;
      }
    }
  }

  // 2. Check if an active patient with this DNI/CPF already exists in public.patients
  //    (used to reuse existing chart without duplicating).
  if (documentNumber) {
    const docColumn = documentType === 'CPF' ? 'cpf' : 'dni';
    const { data: existingPatientData } = await untypedAdmin
      .from('patients')
      .select(
        'id, user_id, care_country, birth_date, gender, official_full_name, official_cuil, puco_coverage_name, address, identity_status, identity_verified_at, identity_source',
      )
      .eq(docColumn, documentNumber)
      .eq('active', true)
      .limit(1)
      .maybeSingle();

    const candidate = existingPatientData as ExistingPatientLookupRow | null;
    if (
      candidate &&
      (!candidate.care_country || candidate.care_country === doctor.care_country)
    ) {
      existingPatient = candidate;
      if (!resolvedFullName && candidate.official_full_name) {
        resolvedFullName = String(candidate.official_full_name).trim();
      }
      if (!resolvedBirthDate && candidate.birth_date) {
        resolvedBirthDate = String(candidate.birth_date).slice(0, 10);
      }
      if (!resolvedGender && candidate.gender) {
        resolvedGender = normalizeGenderAndRenaperSex(candidate.gender).gender;
      }
      resolvedCoverage = resolvedCoverage || candidate.puco_coverage_name || null;
      if (candidate.official_cuil) {
        resolvedMaskedCuil = maskCuilForPreview(candidate.official_cuil);
        resolvedHasCuil = Boolean(resolvedMaskedCuil);
      }
      if (candidate.address) {
        resolvedMaskedAddress = maskRenaperLocationPreview({ address: candidate.address });
        resolvedHasAddress = true;
      }
      if (candidate.identity_status === 'verified_renaper') {
        identityStatus = 'verified_renaper';
        identitySource = candidate.identity_source || RENAPER_IDENTITY_SOURCE;
        checkedAt = candidate.identity_verified_at ?? null;
      }

      if (!resolvedFullName && candidate.user_id) {
        const { data: prof } = await admin
          .from('profiles')
          .select('first_name, last_name')
          .eq('user_id', candidate.user_id)
          .maybeSingle();
        if (prof) {
          const profName = [prof.first_name, prof.last_name].filter(Boolean).join(' ').trim();
          if (profName) resolvedFullName = profName;
        }
      }
    }
  }

  // 3. Authoritative server-side RENAPER + PUCO lookup by DNI + Sex when in Argentina
  //    (skipped only when the doctor explicitly confirmed manual fallback or patient is already verified).
  const shouldLookupRenaper =
    doctor.care_country === 'AR' &&
    !manualFallback &&
    identityStatus !== 'verified_renaper' &&
    /^\d{7,8}$/.test(documentNumber) &&
    sexId !== null;

  if (shouldLookupRenaper) {
    const allowed = checkRateLimit(
      `doctor-eventual-renaper-register:${doctor.id}`,
      DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT.maxRequests,
      DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT.windowMs,
    );
    if (!allowed) {
      await recordEventualRenaperAudit(untypedAdmin, {
        actorUserId: auth.user.id,
        actorDoctorId: doctor.id,
        action: 'doctor_eventual_renaper_lookup',
        careCountry: doctor.care_country,
        dni: documentNumber,
        sexCode,
        outcome: 'rate_limited',
        identityStatus: 'unverified',
        identitySource: RENAPER_IDENTITY_SOURCE,
        hasAddress: false,
        hasCuil: false,
        reason: 'rate_limit_exceeded',
      });
      return jsonFail(
        'RATE_LIMITED',
        'Alcanzaste el límite temporal de consultas RENAPER. Podés cargar el paciente manualmente.',
        429,
      );
    }

    try {
      const official = await fetchOfficialIdentity({
        dni: documentNumber,
        sexId,
        runtimeEnv: locals?.runtime?.env as Record<string, unknown> | undefined,
      });

      if (returnedRenaperDocumentMatches(documentNumber, official.person.numeroDocumento)) {
        const p = official.person;
        const renaperName = [p.nombres?.trim(), p.apellido?.trim()]
          .filter(Boolean)
          .join(' ')
          .trim();
        if (renaperName) {
          officialResult = official;
          checkedAt = new Date().toISOString();
          resolvedFullName = renaperName;
          const renaperBirth = normalizeRenaperBirthDate(p.fechaNacimiento);
          if (renaperBirth) {
            resolvedBirthDate = renaperBirth;
          }
          const renaperSex = normalizeGenderAndRenaperSex(p.sexo);
          if (renaperSex.gender) {
            resolvedGender = renaperSex.gender;
          }
          resolvedMaskedCuil = maskCuilForPreview(p.cuil);
          resolvedHasCuil = Boolean(resolvedMaskedCuil);
          if (official.coverages?.[0]?.cobertura) {
            resolvedCoverage = official.coverages[0].cobertura.trim();
          }
          resolvedMaskedAddress = maskRenaperLocationPreview(p);
          resolvedHasAddress = Boolean(resolvedMaskedAddress);
          resolvedPhotoAvailable = isOfficialPhotoAvailable(p.foto);
        }
      }
    } catch {
      // Non-fatal fallback: never invent identity when RENAPER is unreachable or returns no match.
    }
  }

  // Only preserve legacy BR default when an older mobile client omits birthDate for CPF.
  // For Argentina we NEVER fabricate a birth date.
  if (doctor.care_country === 'BR' && resolvedFullName && !resolvedBirthDate) {
    resolvedBirthDate = '1985-01-01';
  }

  const enrichedBody: EventualPatientBody = {
    ...body,
    fullName: resolvedFullName,
    documentNumber,
    birthDate: resolvedBirthDate,
    gender: resolvedGender ?? body.gender,
  };

  const validationError = validateEventualPatientDetails(enrichedBody, doctor.care_country);
  if (validationError) return badRequest(validationError);

  // 4. Prevent duplicate patients rows for AR when an active patient with the same DNI
  //    already exists in public.patients, even before SQL migration 20261231010000 is applied.
  if (doctor.care_country === 'AR' && existingPatient?.id) {
    const careTeamTable = untypedAdmin.from('patient_care_team') as unknown as {
      upsert?: (
        values: Record<string, unknown>,
        options?: Record<string, unknown>,
      ) => Promise<{ error: unknown }>;
    };
    if (typeof careTeamTable?.upsert === 'function') {
      await careTeamTable.upsert(
        {
          patient_id: existingPatient.id,
          doctor_id: doctor.id,
          role: 'primary',
          assigned_date: new Date().toISOString().slice(0, 10),
          active: true,
        },
        { onConflict: 'patient_id,doctor_id' },
      );
    }
  }

  const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
  const isEmail = contact.includes('@');
  const rpcClient = admin as unknown as EventualPatientRpc;
  const { data, error } = await rpcClient.rpc('create_doctor_eventual_patient', {
    p_doctor_id: doctor.id,
    p_care_country: doctor.care_country,
    p_full_name: resolvedFullName,
    p_document_type: documentType,
    p_document_number: documentNumber,
    p_birth_date: resolvedBirthDate,
    p_gender: resolvedGender,
    p_phone: contact && !isEmail ? contact : null,
    p_email: contact && isEmail ? contact : null,
    p_consent_scope: 'prescription_issuance_and_delivery',
  });

  if (error) {
    const code = error.message ?? 'eventual_patient_create_failed';
    if (code.startsWith('eventual_patient_')) return badRequest(code);
    return internalError('eventual_patient_create_failed');
  }

  const result = data as { patient_id?: unknown; reused?: unknown } | null;
  if (!result || typeof result.patient_id !== 'string' || !UUID_PATTERN.test(result.patient_id)) {
    return internalError('eventual_patient_create_failed');
  }

  const patientId = result.patient_id;
  const reused = result.reused === true || Boolean(existingPatient?.id === patientId);

  // 5. Persist official RENAPER identity (official_full_name, CUIL, birth_date, gender,
  //    structured official_address + address, verified_renaper, checked_at, source) server-side.
  if (doctor.care_country === 'AR' && officialResult) {
    try {
      const persisted = await persistEventualPatientOfficialIdentity({
        admin: untypedAdmin,
        patientId,
        userId: existingPatient?.user_id ?? null,
        dni: documentNumber,
        result: officialResult,
      });
      identityStatus = persisted.identityStatus;
      identitySource = RENAPER_IDENTITY_SOURCE;
      resolvedFullName = persisted.officialFullName || resolvedFullName;
      resolvedBirthDate = persisted.birthDate || resolvedBirthDate;
      resolvedGender = persisted.gender || resolvedGender;
      resolvedMaskedCuil = persisted.maskedCuil;
      resolvedHasCuil = persisted.hasCuil;
      resolvedMaskedAddress = persisted.maskedAddress;
      resolvedHasAddress = persisted.hasAddress;
      resolvedCoverage = persisted.coverageName || resolvedCoverage;
    } catch {
      // Do not fail patient creation if the official identity RPC is unavailable in a partial environment;
      // mark identity truthfully as unverified rather than claiming verified_renaper.
      identityStatus = 'unverified';
      identitySource = 'manual_declared';
    }
  } else if (doctor.care_country === 'AR' && manualAddress) {
    // Optional manual address in fallback mode (never required, never blocks issuance).
    const patientsTable = untypedAdmin.from('patients') as unknown as {
      update?: (values: Record<string, unknown>) => {
        eq: (column: string, value: string) => Promise<{ error: unknown }>;
      };
    };
    if (typeof patientsTable?.update === 'function') {
      await patientsTable
        .update({ address: manualAddress })
        .eq('id', patientId);
    }
    resolvedMaskedAddress = maskRenaperLocationPreview({ address: manualAddress });
    resolvedHasAddress = true;
  }

  // 6. Zero-PII audit entry (never logs full address, CUIL, raw DNI, or photo).
  await recordEventualRenaperAudit(untypedAdmin, {
    actorUserId: auth.user.id,
    actorDoctorId: doctor.id,
    action: 'doctor_eventual_patient_registered',
    patientId,
    careCountry: doctor.care_country,
    dni: documentNumber,
    sexCode,
    outcome: identityStatus === 'verified_renaper' ? 'verified_registered' : 'manual_registered',
    identityStatus,
    identitySource,
    hasAddress: resolvedHasAddress,
    hasCuil: resolvedHasCuil,
    reused,
  });

  // Privacy invariant: NEVER return raw CUIL, full residential address, or photo bytes to client.
  const response = jsonOk(
    {
      patientId,
      reused,
      fullName: resolvedFullName,
      dni: documentNumber,
      maskedDni: maskDniForPreview(documentNumber),
      birthDate: resolvedBirthDate,
      gender: resolvedGender,
      contact: contact || null,
      coverageName: resolvedCoverage,
      identityStatus,
      identitySource,
      checkedAt,
      maskedCuil: resolvedMaskedCuil,
      maskedAddress: resolvedMaskedAddress,
      hasAddress: resolvedHasAddress,
      photoAvailable: resolvedPhotoAvailable,
    },
    reused ? 200 : 201,
  );
  response.headers.set('Cache-Control', 'no-store, private');
  response.headers.set('Pragma', 'no-cache');
  return response;
};
