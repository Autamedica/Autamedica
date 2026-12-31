/**
 * POST /api/doctors/prescriptions/complete-identity
 *
 * Saves missing single identity fields for the patient or the authenticated
 * doctor directly from the prescription issuance screen so issuance can
 * continue immediately without losing the draft or navigating to Profile.
 */
import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, conflict, forbidden, internalError, jsonOk, notFound } from '@/lib/api-helpers';
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from '@/lib/doctors/api/current-doctor-resolver';
import { doctorHasPatientAccess } from '@/lib/doctors/lib/resolve-room';
import { isDemoCredentialValue } from '@/lib/doctors/services/clinical-pdf-pipeline';
import {
  INLINE_IDENTITY_FIELD_CATALOG,
  validateInlineIdentityFieldValue,
  type InlineDoctorFieldName,
  type InlineIdentityFieldKey,
  type InlinePatientFieldName,
} from '@/lib/prescriptions/inline-identity-fields';
import { createAstroAdminClient } from '@/lib/supabase';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_PATIENT_FIELDS = new Set<InlinePatientFieldName>([
  'dni',
  'cuil',
  'cpf',
  'birth_date',
  'gender',
  'address',
  'full_name',
]);

const ALLOWED_DOCTOR_FIELDS = new Set<InlineDoctorFieldName>([
  'professional_address',
  'dni',
  'cuil',
  'birth_date',
  'gender',
  'refeps_id',
  'specialty',
  'enrollment_jurisdiction',
  'license_type',
  'cpf',
]);

const LOCKED_VERIFIED_PATIENT_FIELDS = new Set<InlinePatientFieldName>([
  'dni',
  'cuil',
  'birth_date',
  'gender',
  'full_name',
]);

const LOCKED_VERIFIED_DOCTOR_FIELDS = new Set<InlineDoctorFieldName>([
  'dni',
  'cuil',
  'birth_date',
  'gender',
]);

interface CompleteIdentityBody {
  target?: unknown;
  patientId?: unknown;
  fields?: unknown;
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return forbidden('cross_origin_request');
  }

  let body: CompleteIdentityBody;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return badRequest('request_too_large');
    body = JSON.parse(raw) as CompleteIdentityBody;
  } catch {
    return badRequest('invalid_json');
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return badRequest('invalid_body');
  }

  const target = body.target;
  if (target !== 'patient' && target !== 'doctor') {
    return badRequest('invalid_identity_target');
  }

  if (!body.fields || typeof body.fields !== 'object' || Array.isArray(body.fields)) {
    return badRequest('missing_identity_fields');
  }

  const rawEntries = Object.entries(body.fields as Record<string, unknown>);
  if (rawEntries.length === 0) {
    return badRequest('missing_identity_fields');
  }

  const admin = createAstroAdminClient(locals.runtime?.env);
  const untypedAdmin = admin as unknown as SupabaseClient;
  const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
    requireActive: true,
    surface: 'api/doctors/prescriptions/complete-identity',
  });

  if (resolved.ok === false) {
    if (resolved.reason === 'lookup_failed') {
      return internalError('doctor_lookup_failed');
    }
    return buildDoctorLinkErrorResponse(resolved, {
      legacyCode: 'doctor_profile_required',
    });
  }

  const doctorId = resolved.doctorId;

  if (target === 'patient') {
    const patientId = typeof body.patientId === 'string' ? body.patientId.trim() : '';
    if (!UUID_PATTERN.test(patientId)) {
      return badRequest('invalid_patient_id');
    }

    const normalizedFields: Partial<Record<InlinePatientFieldName, string>> = {};
    for (const [rawKey, rawVal] of rawEntries) {
      if (!ALLOWED_PATIENT_FIELDS.has(rawKey as InlinePatientFieldName)) {
        return badRequest(`unsupported_patient_field:${rawKey}`);
      }
      if (typeof rawVal !== 'string') {
        return badRequest(`invalid_field_value:${rawKey}`);
      }
      const fieldName = rawKey as InlinePatientFieldName;
      const descriptor = INLINE_IDENTITY_FIELD_CATALOG[`patient.${fieldName}` as InlineIdentityFieldKey];
      const check = validateInlineIdentityFieldValue(descriptor, rawVal);
      if (check.ok === false) {
        return badRequest(check.error, { field: fieldName });
      }
      normalizedFields[fieldName] = check.normalized;
    }

    const hasAccess = await doctorHasPatientAccess(admin, doctorId, patientId);
    if (!hasAccess) {
      return forbidden('forbidden_patient_access');
    }

    const { data: patientRow, error: patientLookupError } = await untypedAdmin
      .from('patients')
      .select('id, user_id, identity_status')
      .eq('id', patientId)
      .maybeSingle();

    if (patientLookupError) {
      logger.error('[complete-identity] patient lookup failed', { patientId });
      return internalError('patient_lookup_failed');
    }
    if (!patientRow) {
      return notFound('patient_not_found');
    }

    const typedPatient = patientRow as {
      id: string;
      user_id: string | null;
      identity_status?: string | null;
    };

    const fieldNames = Object.keys(normalizedFields) as InlinePatientFieldName[];
    if (
      typedPatient.identity_status === 'verified_renaper' &&
      fieldNames.some((field) => LOCKED_VERIFIED_PATIENT_FIELDS.has(field))
    ) {
      return conflict('verified_patient_identity_locked');
    }

    const patientUpdate: Record<string, string> = {};
    if (normalizedFields.dni) patientUpdate.dni = normalizedFields.dni;
    if (normalizedFields.cuil) patientUpdate.cuil = normalizedFields.cuil;
    if (normalizedFields.cpf) patientUpdate.cpf = normalizedFields.cpf;
    if (normalizedFields.birth_date) patientUpdate.birth_date = normalizedFields.birth_date;
    if (normalizedFields.gender) patientUpdate.gender = normalizedFields.gender;
    if (normalizedFields.address) patientUpdate.address = normalizedFields.address;

    if (Object.keys(patientUpdate).length > 0) {
      const { error: updatePatientError } = await untypedAdmin
        .from('patients')
        .update(patientUpdate)
        .eq('id', patientId);

      if (updatePatientError) {
        logger.error('[complete-identity] patient update failed', {
          patientId,
          fields: Object.keys(patientUpdate),
        });
        return internalError('patient_identity_update_failed');
      }
    }

    if (normalizedFields.full_name && typedPatient.user_id) {
      const parts = normalizedFields.full_name.split(' ');
      const firstName = parts.slice(0, -1).join(' ');
      const lastName = parts.at(-1) ?? '';
      const { error: profileUpdateError } = await untypedAdmin
        .from('profiles')
        .update({ first_name: firstName, last_name: lastName })
        .eq('user_id', typedPatient.user_id);

      if (profileUpdateError) {
        logger.error('[complete-identity] patient profile name update failed', { patientId });
        return internalError('patient_identity_update_failed');
      }
    }

    // Keep doctor-scoped eventual patient identity synchronized when present.
    const { data: privateIdentityRow } = await untypedAdmin
      .from('patient_private_identities')
      .select('id, document_type')
      .eq('patient_id', patientId)
      .eq('doctor_id', doctorId)
      .maybeSingle();

    if (privateIdentityRow) {
      const typedPrivate = privateIdentityRow as { id: string; document_type: string | null };
      const privateUpdate: Record<string, string> = {};
      if (normalizedFields.dni && typedPrivate.document_type === 'DNI') {
        privateUpdate.document_number = normalizedFields.dni;
      }
      if (normalizedFields.cpf && typedPrivate.document_type === 'CPF') {
        privateUpdate.document_number = normalizedFields.cpf;
      }
      if (normalizedFields.birth_date) privateUpdate.birth_date = normalizedFields.birth_date;
      if (normalizedFields.gender) privateUpdate.gender = normalizedFields.gender;
      if (normalizedFields.full_name) privateUpdate.full_name = normalizedFields.full_name;

      if (Object.keys(privateUpdate).length > 0) {
        const { error: privateUpdateError } = await untypedAdmin
          .from('patient_private_identities')
          .update(privateUpdate)
          .eq('id', typedPrivate.id)
          .eq('doctor_id', doctorId);

        if (privateUpdateError) {
          logger.error('[complete-identity] private identity sync failed', { patientId, doctorId });
          return internalError('patient_identity_update_failed');
        }
      }
    }

    return jsonOk({
      target: 'patient',
      patientId,
      updatedFields: fieldNames,
    });
  }

  // target === 'doctor'
  const normalizedDoctorFields: Partial<Record<InlineDoctorFieldName, string>> = {};
  for (const [rawKey, rawVal] of rawEntries) {
    if (!ALLOWED_DOCTOR_FIELDS.has(rawKey as InlineDoctorFieldName)) {
      return badRequest(`unsupported_doctor_field:${rawKey}`);
    }
    if (typeof rawVal !== 'string') {
      return badRequest(`invalid_field_value:${rawKey}`);
    }
    const fieldName = rawKey as InlineDoctorFieldName;
    const descriptor = INLINE_IDENTITY_FIELD_CATALOG[`doctor.${fieldName}` as InlineIdentityFieldKey];
    const check = validateInlineIdentityFieldValue(descriptor, rawVal);
    if (check.ok === false) {
      return badRequest(check.error, { field: fieldName });
    }
    if (fieldName === 'refeps_id' && (isDemoCredentialValue(rawVal) || isDemoCredentialValue(check.normalized))) {
      return badRequest('invalid_demo_refeps', { field: 'refeps_id' });
    }
    normalizedDoctorFields[fieldName] = check.normalized;
  }

  const { data: doctorRow, error: doctorLookupError } = await untypedAdmin
    .from('doctors')
    .select('id, identity_status')
    .eq('id', doctorId)
    .maybeSingle();

  if (doctorLookupError || !doctorRow) {
    logger.error('[complete-identity] doctor row lookup failed', { doctorId });
    return internalError('doctor_lookup_failed');
  }

  const typedDoctor = doctorRow as { id: string; identity_status?: string | null };
  const doctorFieldNames = Object.keys(normalizedDoctorFields) as InlineDoctorFieldName[];
  if (
    typedDoctor.identity_status === 'verified_renaper' &&
    doctorFieldNames.some((field) => LOCKED_VERIFIED_DOCTOR_FIELDS.has(field))
  ) {
    return conflict('verified_doctor_identity_locked');
  }

  const doctorUpdate: Record<string, string> = {};
  if (normalizedDoctorFields.professional_address) {
    doctorUpdate.professional_address = normalizedDoctorFields.professional_address;
  }
  if (normalizedDoctorFields.dni) doctorUpdate.dni = normalizedDoctorFields.dni;
  if (normalizedDoctorFields.cuil) doctorUpdate.cuil = normalizedDoctorFields.cuil;
  if (normalizedDoctorFields.birth_date) {
    doctorUpdate.official_birth_date = normalizedDoctorFields.birth_date;
  }
  if (normalizedDoctorFields.gender) doctorUpdate.gender = normalizedDoctorFields.gender;
  if (normalizedDoctorFields.refeps_id) doctorUpdate.refeps_id = normalizedDoctorFields.refeps_id;
  if (normalizedDoctorFields.specialty) doctorUpdate.specialty = normalizedDoctorFields.specialty;
  if (normalizedDoctorFields.enrollment_jurisdiction) {
    doctorUpdate.enrollment_jurisdiction = normalizedDoctorFields.enrollment_jurisdiction;
  }
  if (normalizedDoctorFields.license_type) {
    doctorUpdate.license_type = normalizedDoctorFields.license_type;
  }
  if (normalizedDoctorFields.cpf) doctorUpdate.cpf = normalizedDoctorFields.cpf;

  const { error: doctorUpdateError } = await untypedAdmin
    .from('doctors')
    .update(doctorUpdate)
    .eq('id', doctorId);

  if (doctorUpdateError) {
    logger.error('[complete-identity] doctor update failed', {
      doctorId,
      fields: Object.keys(doctorUpdate),
    });
    return internalError('doctor_identity_update_failed');
  }

  return jsonOk({
    target: 'doctor',
    doctorId,
    updatedFields: doctorFieldNames,
  });
};
