/**
 * POST /api/admin/doctors/license-verify-live
 * Performs a live verification of a doctor's license against the national REFEPS registry
 * via the Bus de Interoperabilidad. Only explicit persistence records evidence.
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { resolveBusTokenSecret, resolveBusDomainUrl } from '@/lib/runtime-env';
import { RefepsApiValidator } from '@autamedica/prescriptions';
import { recordAdminRefepsCheck, registryDecision, registryFailure } from '@/lib/doctors/services/refeps-checks';
import { fetchOfficialIdentity } from '@/lib/interoperability/non-fhir.service';
import { badRequest, internalError, jsonOk, jsonFail, unauthorized } from '@/lib/api-helpers';

type RequestBody = {
  doctorId?: string;
  userId?: string;
  persist?: boolean;
  matricula?: string;
  jurisdiction?: string;
};

// Validates that the caller has administrative privileges
async function assertAdmin(
  request: Request,
  admin: ReturnType<typeof createAstroAdminClient>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  locals?: any,
): Promise<{ ok: boolean; userId?: string }> {
  // 1. Try Astro's server-side verified locals session
  if (locals?.session?.user) {
    const userId = locals.session.user.id;
    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();

    if (profile?.role && ['admin', 'platform_admin', 'organization_admin'].includes(profile.role)) {
      return { ok: true, userId };
    }
  }

  // 2. Fallback to Authorization Header token
  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return { ok: false };

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return { ok: false };

  const { data: profile } = await admin
    .from('profiles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle();

  if (!profile?.role || !['admin', 'platform_admin', 'organization_admin'].includes(profile.role)) {
    return { ok: false };
  }

  return { ok: true, userId: data.user.id };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function firstText(...values: Array<unknown>): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

const CANONICAL_VERIFICATION_URL = 'https://www.autamedica.com/api/admin/doctors/license-verify-live';
const PROXY_HOSTS = new Set([
  'autamedica.com', 'autamedica-admin.pages.dev', 'autamedica-admin-5r9.pages.dev',
  'doctor.autamedica.com', 'autamedica-doctors-az6.pages.dev',
]);

async function forwardOfficialVerification(request: Request, body: RequestBody): Promise<Response> {
  // The canonical middleware rejects empty User-Agent values before authentication.
  const headers = new Headers({
    'Content-Type': 'application/json',
    'User-Agent': 'AutaMedica-REFEPS-Proxy/1.0',
  });
  for (const name of ['authorization', 'cookie']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 50_000);
  let upstreamStatus: number | undefined;
  let upstreamContentType: string | null = null;
  try {
    // Fixed first-party destination; its backend authenticates and authorizes the caller.
    // No service credential or caller-selected destination is forwarded.
    const response = await fetch(CANONICAL_VERIFICATION_URL, {
      method: 'POST', headers, body: JSON.stringify(body), redirect: 'manual',
      signal: controller.signal,
    });
    upstreamStatus = response.status;
    upstreamContentType = response.headers.get('Content-Type');
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || !('success' in payload)
      || typeof payload.success !== 'boolean' || (response.status >= 300 && response.status < 400)) {
      throw new Error('REFEPS_PROXY_INVALID_RESPONSE');
    }
    return new Response(JSON.stringify(payload), {
      status: response.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch {
    logger.warn('[license-verify-live] Canonical proxy incomplete', {
      upstreamStatus, upstreamContentType, timedOut: controller.signal.aborted,
    });
    return jsonFail('SERVICE_UNAVAILABLE',
      body.persist === false
        ? 'No se pudo completar la consulta oficial de REFEPS. Intentá nuevamente.'
        : 'No se pudo confirmar si la validación se guardó. Actualizá la ficha antes de reintentar.',
      503, { reason: controller.signal.aborted ? 'REFEPS_PROXY_TIMEOUT' : 'REFEPS_PROXY_FAILED' });
  } finally {
    clearTimeout(timeout);
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  let body: RequestBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return badRequest('invalid JSON object');
    const input = parsed as RequestBody;
    if (input.persist !== undefined && typeof input.persist !== 'boolean') return badRequest('persist must be boolean');
    if (input.matricula !== undefined && (!isNonEmptyString(input.matricula) || input.matricula.length > 128)) return badRequest('invalid matricula');
    if (input.jurisdiction !== undefined && (typeof input.jurisdiction !== 'string' || input.jurisdiction.length > 100)) return badRequest('invalid jurisdiction');
    body = {
      doctorId: isNonEmptyString(input.doctorId) ? input.doctorId.trim() : undefined,
      userId: isNonEmptyString(input.userId) ? input.userId.trim() : undefined,
      persist: input.persist,
      matricula: input.matricula?.trim(),
      jurisdiction: input.jurisdiction?.trim() || undefined,
    };
  } catch {
    return badRequest('invalid JSON');
  }
  if (!body.doctorId && !body.userId) return badRequest('doctorId or userId required');

  const tokenSecret = resolveBusTokenSecret(locals.runtime?.env);
  const domainUrl = resolveBusDomainUrl(locals.runtime?.env);
  if (!tokenSecret || !domainUrl) {
    if (PROXY_HOSTS.has(new URL(request.url).hostname)) return forwardOfficialVerification(request, body);
    return jsonFail('SERVICE_UNAVAILABLE',
      'La conexión con REFEPS no está configurada en este portal. No se modificó la validación.',
      503, { reason: 'REFEPS_CREDENTIALS_MISSING' });
  }

  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok || !auth.userId) return unauthorized('admin role required');

  try {
    // 1. Fetch the target doctor's details from the database
    const doctorQuery = admin
      .from('doctors')
      .select('id, user_id, active, license_type, license_number, enrollment_jurisdiction, enrollment_entity, specialty, refeps_id, dni, gender, cuil');

    const targetUserId = body.userId?.trim();
    const targetDoctorId = body.doctorId?.trim();

    const { data: doctor, error: doctorError } = targetDoctorId
      ? await doctorQuery.eq('id', targetDoctorId).maybeSingle()
      : await doctorQuery.eq('user_id', targetUserId ?? '').maybeSingle();

    if (doctorError) throw doctorError;
    if (!doctor?.user_id) return badRequest('doctor not found');

    if (doctor.license_type === 'CRM') return badRequest('ReFePS solo valida matrículas argentinas.');
    const matricula = body.matricula ?? doctor.license_number;
    if (!isNonEmptyString(matricula)) {
      return badRequest('doctor does not have a license number registered');
    }

    const { data: doctorProfile, error: profileError } = await admin.from('profiles')
      .select('first_name, last_name').eq('user_id', doctor.user_id).maybeSingle();
    if (profileError) throw profileError;
    if (!isNonEmptyString(doctorProfile?.first_name) || !isNonEmptyString(doctorProfile?.last_name)) {
      return jsonFail('VALIDATION', 'Completá el nombre y apellido del médico para contrastar la matrícula con REFEPS. No se modificó la validación.', 422,
        { reason: 'REFEPS_PROFILE_NAME_REQUIRED' });
    }

    // Determine matrícula type (MN vs MP)
    // Reconcile the explicitly entered prefix, stored license type, and jurisdiction.
    const requestedProvince = body.jurisdiction ?? doctor.enrollment_jurisdiction ?? undefined;
    const provinceKey = requestedProvince?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const province = provinceKey && ['caba', 'capital federal', 'ciudad autonoma de buenos aires'].includes(provinceKey)
      ? 'CABA' : requestedProvince;
    const isProvincial = isNonEmptyString(province) && province !== 'CABA';
    // An explicit MN/MP prefix takes precedence over jurisdiction and legacy
    // fields (which can disagree with the registration actually being checked).
    const prefix = matricula.trim().toUpperCase().match(/^(MN|MP)(?=\s*[-.:/]?\s*\d)/)?.[1];
    const recordedType = doctor.license_type === 'MN' || doctor.license_type === 'MP'
      ? doctor.license_type : null;
    const type: 'MN' | 'MP' = prefix === 'MN' || prefix === 'MP'
      ? prefix : recordedType ?? (isProvincial ? 'MP' : 'MN');

    // 2. Query the official registry with its own identifier, never a local approval.
    const validator = new RefepsApiValidator({
      baseUrl: 'https://bus.msal.gob.ar',
      domainTokenSecret: tokenSecret,
      domainUrl: domainUrl,
      refepsId: doctor.refeps_id ?? undefined,
      discoverByMatricula: true,
      expectedName: `${doctorProfile.first_name} ${doctorProfile.last_name}`,
    });

    const persist = body.persist === true;
    const credential = {
      actorId: auth.userId, userId: doctor.user_id, type, number: matricula,
      jurisdiction: province, startedAt: new Date().toISOString(),
    };
    const verification = await validator.validateMatricula(matricula, type, province).catch(async error => {
      if (persist) await recordAdminRefepsCheck(admin, doctor.id, registryFailure(error), credential);
      throw error;
    });
    const decision = registryDecision(verification);
    // Negative decisions take effect even if a later administrative write fails.
    // Never bind a query against unsaved form values to a different license.
    const checkedCredential = {
      ...credential,
      number: firstText(verification.matriculaNumber) ?? matricula,
      practitionerId: firstText(verification.practitionerId) ?? undefined,
    };
    if (persist && decision.reason !== 'active'
      && !await recordAdminRefepsCheck(admin, doctor.id, decision,
        decision.reason === 'invalid_response' ? credential : checkedCredential)) {
      return jsonFail('SERVICE_UNAVAILABLE', 'No se pudo registrar la verificación de ReFePS.', 503);
    }

    const source = verification.source ?? 'unverified';
    // Local doctor records and offline mock data cannot establish professional
    // accreditation. Never persist a medical license decision from those sources.
    if (source !== 'national_refeps_api' || decision.reason === 'invalid_response') {
      logger.warn('[license-verify-live] Official REFEPS check unavailable; leaving license unchanged', {
        source,
      });
      return jsonFail('SERVICE_UNAVAILABLE',
        'No se obtuvo una respuesta oficial de REFEPS. La validación anterior se conserva.', 503,
        { reason: 'REFEPS_UNVERIFIED_SOURCE' });
    }

    if (persist && decision.reason === 'active' && (
      !isNonEmptyString(verification.matriculaNumber) || !isNonEmptyString(province)
      || !/^\d{12}$/.test(checkedCredential.practitionerId ?? '')
    )) {
      await recordAdminRefepsCheck(admin, doctor.id, { reason: 'invalid_response' }, credential);
      return jsonFail('VALIDATION', 'Falta confirmar la matrícula, jurisdicción o identificador federal. No se modificó la validación.', 422);
    }

    const checkedAt = new Date().toISOString();
    let finalStatus: 'valid' | 'rejected' | 'pending_review' = 'pending_review';

    if (verification.isValid) {
      finalStatus = 'valid';
    } else if (verification.registrationStatus === 'not_found' || verification.registrationStatus === 'revoked') {
      finalStatus = 'rejected';
    }

    let civilIdentityStatus: 'verified_renaper' | 'mismatch' | 'unverified' = 'unverified';
    let civilIdentityMessage: string | null = null;
    const gender = String(doctor.gender ?? '').toUpperCase();
    const sexId = gender === 'F' || gender === 'FEMALE' || gender === 'FEMENINO' ? 1
      : gender === 'M' || gender === 'MALE' || gender === 'MASCULINO' ? 2
        : gender === 'X' || gender === 'OTHER' ? 3 : null;
    if (isNonEmptyString(doctor.dni) && sexId) {
      try {
        const civil = await fetchOfficialIdentity({ dni: doctor.dni.replace(/\D/g, ''), sexId: sexId as 1 | 2 | 3, runtimeEnv: locals.runtime?.env });
        const legalName = [civil.person.nombres, civil.person.apellido].filter(Boolean).join(' ').trim();
        const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
        const matchDni = (civil.person.numeroDocumento ?? '').replace(/\D/g, '') === doctor.dni.replace(/\D/g, '');
        const matchName = normalize(legalName) === normalize(String(verification.fullName ?? ''));
        const officialCuil = (civil.person.cuil ?? '').replace(/\D/g, '');
        const matchCuil = !isNonEmptyString(doctor.cuil) || officialCuil === doctor.cuil.replace(/\D/g, '');
        civilIdentityStatus = matchDni && matchName && matchCuil && officialCuil.length === 11 ? 'verified_renaper' : 'mismatch';
        if (civilIdentityStatus === 'mismatch') civilIdentityMessage = 'RENAPER no coincide con DNI, titular de REFEPS o CUIL registrado.';
        if (persist) {
          const { error: civilError } = await admin.from('doctors').update({
            identity_status: civilIdentityStatus, official_full_name: legalName || null,
            official_first_name: civil.person.nombres, official_last_name: civil.person.apellido,
            official_cuil: officialCuil || null, official_birth_date: civil.person.fechaNacimiento || null,
            official_gender: civil.person.sexo || null, identity_verified_at: civilIdentityStatus === 'verified_renaper' ? checkedAt : null,
            identity_source: 'msal_bus_renaper', cuil: officialCuil || doctor.cuil,
          }).eq('id', doctor.id);
          if (civilError) throw civilError;
        }
        if (civilIdentityStatus === 'mismatch') finalStatus = 'pending_review';
      } catch {
        logger.warn('[license-verify-live] RENAPER civil identity unavailable');
      }
    }

    const registeredSpecialty = firstText(verification.specialty);
    const practitionerId = firstText(verification.practitionerId);
    const validatedLicense = firstText(verification.matriculaNumber);

    // 3. Persist the official credential first. A failed license write must
    // never leave the profile marked as validated for clinical dispatch.
    if (persist) {
      const { error: licenseError } = await admin
        .from('doctor_licenses')
        .upsert(
          {
            doctor_id: doctor.id,
            license_number: validatedLicense ?? matricula,
            license_type: type,
            province: province ?? null,
            status: verification.registrationStatus === 'suspended' ? 'suspended' : finalStatus === 'valid' ? 'active' : 'inactive',
            issued_by: doctor.enrollment_entity ?? null,
          },
          { onConflict: 'doctor_id,province,license_number' },
        );

      if (licenseError) {
        logger.error('[license-verify-live] Official license persistence failed');
        return jsonFail(
          'SERVICE_UNAVAILABLE',
          'No se pudo guardar la matrícula verificada. La habilitación anterior se conserva.',
          503,
          { reason: 'REFEPS_LICENSE_PERSIST_FAILED' },
        );
      }

      if (finalStatus === 'valid') {
        // Do not overwrite a credential edited during the network request.
        const update = admin
          .from('doctors')
          .update({
            license_type: type,
            ...(doctor.active === false ? { active: true } : {}),
            ...(practitionerId ? { refeps_id: practitionerId } : {}),
            ...(validatedLicense ? { license_number: validatedLicense } : {}),
            ...(province ? { enrollment_jurisdiction: province } : {}),
          })
          .eq('id', doctor.id)
          .eq('user_id', doctor.user_id)
          .eq('license_number', doctor.license_number);
        for (const field of ['license_type', 'enrollment_jurisdiction', 'refeps_id'] as const) {
          const previous = doctor[field];
          if (previous === null) update.is(field, null);
          else update.eq(field, previous);
        }
        const { data: saved, error: doctorUpdateError } = await update.select('id').maybeSingle();
        if (doctorUpdateError) throw doctorUpdateError;
        if (!saved) return jsonFail('CONFLICT', 'La ficha cambió. Actualizala y repetí la verificación de ReFePS.', 409);
      }

      if (decision.reason === 'active') {
        const recorded = await recordAdminRefepsCheck(admin, doctor.id,
          civilIdentityStatus === 'mismatch' ? { reason: 'identity' } : decision, checkedCredential);
        if (!recorded) {
          return jsonFail('SERVICE_UNAVAILABLE', 'No se pudo confirmar la vigencia de la matrícula. Actualizá la ficha y repetí la verificación de ReFePS.', 503);
        }
      }

      // The profile approval is the final write, after mandatory license persistence.
      const profileUpdates: Record<string, string | null> = {
        sss_validation_status: finalStatus,
        sss_last_checked_at: checkedAt,
      };

      if (registeredSpecialty) profileUpdates.especialidad_registrada = registeredSpecialty;
      if (validatedLicense) profileUpdates.matricula_nacional = validatedLicense;

      const { error: updateError } = await admin
        .from('profiles')
        .update(profileUpdates)
        .eq('user_id', doctor.user_id);

      if (updateError) throw updateError;

      if (registeredSpecialty) {
        const { error: specialtyError } = await admin
          .from('doctor_specialties')
          .upsert(
            {
              doctor_id: doctor.id,
              specialty_name: registeredSpecialty,
              certification_entity: source,
            },
            { onConflict: 'doctor_id,specialty_name' },
          );

        if (specialtyError) {
          logger.warn('[license-verify-live] structured specialty upsert skipped');
        }
      }
    }

    logger.info('[license-verify-live] Completed verification', {
      finalStatus,
      isValid: verification.isValid,
    });

    return jsonOk({
      doctorId: doctor.id,
      userId: doctor.user_id,
      matricula: validatedLicense ?? matricula,
      type,
      province,
      fullName: verification.fullName || doctor.specialty || '',
      isValid: verification.isValid,
      status: finalStatus,
      checkedAt,
      source,
      civilIdentityStatus,
      civilIdentityMessage,
      practitionerId,
      registeredSpecialty,
      registrationStatus: verification.registrationStatus,
      qualifications: verification.qualifications ?? [],
    });
  } catch (err) {
    const reason = err instanceof Error && 'code' in err && typeof err.code === 'string'
      ? err.code : '';
    const messages: Record<string, string> = {
      REFEPS_CREDENTIALS_MISSING: 'La conexión con REFEPS no está configurada en este portal.',
      REFEPS_ID_REQUIRED: 'Falta un identificador REFEPS válido del profesional; la matrícula por sí sola no permite esta consulta.',
      REFEPS_AUTH_FAILED: 'REFEPS no autorizó la conexión de AutaMedica. Es necesario revisar sus credenciales y permisos.',
      REFEPS_AUTH_TOKEN_MISSING: 'La autenticación de REFEPS no devolvió una autorización válida.',
      REFEPS_LOOKUP_FAILED: 'El registro oficial no pudo completar la consulta del profesional.',
      REFEPS_TIMEOUT: 'La consulta a REFEPS superó el tiempo de espera. Intentá nuevamente.',
      REFEPS_NETWORK_ERROR: 'No se pudo establecer conexión con REFEPS. Intentá nuevamente.',
      REFEPS_INVALID_RESPONSE: 'REFEPS devolvió una respuesta que no permite comprobar la matrícula.',
      REFEPS_IDENTITY_MISMATCH: 'La respuesta de REFEPS no coincide de forma inequívoca con el identificador del profesional.',
      REFEPS_LICENSE_MISMATCH: 'No se pudo confirmar la matrícula médica y su jurisdicción en la respuesta de REFEPS.',
      REFEPS_QUALIFICATIONS_MISSING: 'REFEPS encontró al profesional, pero no devolvió sus matrículas y profesiones.',
      REFEPS_LICENSE_NUMBER_MISMATCH: 'REFEPS encontró al profesional, pero no devolvió el número de matrícula registrado en esta ficha.',
      REFEPS_LICENSE_JURISDICTION_MISMATCH: 'La matrícula figura en REFEPS, pero su organismo emisor no coincide con la jurisdicción registrada o no pudo reconocerse.',
      REFEPS_MEDICAL_PROFESSION_UNCONFIRMED: 'La matrícula y su emisor coinciden, pero REFEPS no confirmó la profesión médica con un código reconocido.',
      REFEPS_LICENSE_STATUS_UNKNOWN: 'REFEPS no informó de forma explícita la habilitación de esta matrícula.',
      REFEPS_LICENSE_FORMAT: 'Ingresá una matrícula con formato válido, con o sin prefijo MN o MP.',
      REFEPS_DISCOVERY_UNAVAILABLE: 'El buscador oficial de REFEPS no pudo completar la búsqueda por matrícula. Intentá nuevamente.',
      REFEPS_DISCOVERY_INVALID_RESPONSE: 'El buscador oficial de REFEPS devolvió un formato que no permite identificar al profesional.',
      REFEPS_DISCOVERY_NOT_FOUND: 'No se encontró una matrícula médica con ese número y jurisdicción en el buscador oficial.',
      REFEPS_DISCOVERY_IDENTITY_MISMATCH: 'La matrícula encontrada en REFEPS no coincide con el nombre y apellido de esta ficha.',
      REFEPS_DISCOVERY_AMBIGUOUS: 'La matrícula coincide con más de un profesional. Revisá el nombre y la jurisdicción de esta ficha.',
    };
    if (Object.hasOwn(messages, reason)) {
      logger.warn('[license-verify-live] Official verification incomplete', { reason });
      const inputError = ['REFEPS_ID_REQUIRED', 'REFEPS_LICENSE_FORMAT', 'REFEPS_DISCOVERY_NOT_FOUND',
        'REFEPS_DISCOVERY_IDENTITY_MISMATCH', 'REFEPS_DISCOVERY_AMBIGUOUS'].includes(reason);
      const issuerSummary = reason === 'REFEPS_LICENSE_JURISDICTION_MISMATCH'
        && err instanceof Error && 'issuerSummary' in err && typeof err.issuerSummary === 'string'
        ? err.issuerSummary.replace(/[^\p{L}\p{N} .,'()/-]/gu, ' ').slice(0, 220).trim() : '';
      const professionSummary = reason === 'REFEPS_MEDICAL_PROFESSION_UNCONFIRMED'
        && err instanceof Error && 'professionSummary' in err && typeof err.professionSummary === 'string'
        ? err.professionSummary.replace(/[^\p{L}\p{N} .,:;_/-]/gu, ' ').slice(0, 900).trim() : '';
      return jsonFail(inputError ? 'VALIDATION' : 'SERVICE_UNAVAILABLE',
        `${messages[reason]}${issuerSummary ? ` Emisor informado: ${issuerSummary}.` : ''}${professionSummary ? ` Profesión informada: ${professionSummary}.` : ''} No se modificó la validación.`, inputError ? 422 : 503,
        { reason });
    }
    logger.error('[license-verify-live] Critical failure');
    return internalError('No se pudo completar la verificación de la matrícula.');
  }
};
