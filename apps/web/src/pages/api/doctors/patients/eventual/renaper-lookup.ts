/**
 * POST /api/doctors/patients/eventual/renaper-lookup
 *
 * Server-side RENAPER lookup for authenticated, clinically approved AR doctors
 * creating an eventual patient during prescription issuance.
 *
 * Security & privacy contract:
 * - Doctor-only RBAC + active + clinical approval + AR care_country required.
 * - Per-doctor rate limit (429 RATE_LIMITED).
 * - Zero-PII audit entry in `audit_logs` (never logs full address, CUIL, raw DNI, or photo).
 * - Returns ONLY privacy-minimized preview fields for visual confirmation before drug selection;
 *   never returns full RENAPER payload, street/house number, raw CUIL, or photo bytes.
 * - On RENAPER outage or no match, returns HTTP 200 `{ matched: false, fallbackToManual: true,
 *   identityStatus: 'unverified' }` so the doctor can continue inline without any dead end.
 */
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
import { fetchOfficialIdentity } from '@/lib/interoperability/non-fhir.service';
import { normalizeEventualPatientDocument } from '@/lib/prescriptions/eventual-patient';
import {
  buildSanitizedEventualRenaperPreview,
  DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT,
  normalizeGenderAndRenaperSex,
  recordEventualRenaperAudit,
  RENAPER_IDENTITY_SOURCE,
  type EventualRenaperFallbackPreview,
} from '@/lib/prescriptions/eventual-patient-renaper';

interface RenaperLookupBody {
  dni?: unknown;
  documentNumber?: unknown;
  gender?: unknown;
  sexId?: unknown;
}

const RENAPER_LOOKUP_TIMEOUT_MS = 8000;

function jsonNoStore<T>(data: T, status = 200): Response {
  const response = jsonOk(data, status);
  response.headers.set('Cache-Control', 'no-store, private');
  response.headers.set('Pragma', 'no-cache');
  return response;
}

async function fetchWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error('renaper_lookup_timeout'), { code: 'RENAPER_LOOKUP_TIMEOUT' }));
      }, timeoutMs);
    });
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return forbidden('cross_origin_request');
  }

  let body: RenaperLookupBody;
  try {
    const raw = await request.text();
    if (raw.length > 2048) return badRequest('request_too_large');
    body = JSON.parse(raw) as RenaperLookupBody;
  } catch {
    return badRequest('invalid_json');
  }

  const admin = createAstroAdminClient(locals?.runtime?.env);
  const untypedAdmin = admin as unknown as SupabaseClient;
  const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
    requireActive: true,
    requireClinicalApproval: true,
    surface: 'api/doctors/patients/eventual/renaper-lookup:POST',
  });

  if (resolved.ok === false) {
    if (resolved.reason === 'lookup_failed') {
      return internalError('eventual_patient_doctor_lookup_failed');
    }
    return buildDoctorLinkErrorResponse(resolved);
  }

  const doctor = resolved.doctor;
  if (doctor.care_country !== 'AR') {
    return forbidden('eventual_patient_renaper_ar_only');
  }

  const rawDocument = body.dni ?? body.documentNumber ?? '';
  const dni = normalizeEventualPatientDocument(String(rawDocument));
  if (!/^\d{7,8}$/.test(dni)) {
    return badRequest('eventual_patient_dni_invalid');
  }

  const { sexId, sexCode } = normalizeGenderAndRenaperSex(body.sexId ?? body.gender);
  if (sexId === null || sexCode === null) {
    return badRequest('eventual_patient_gender_required');
  }

  const rateLimitKey = `doctor-eventual-renaper:${doctor.id}`;
  const allowed = checkRateLimit(
    rateLimitKey,
    DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT.maxRequests,
    DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT.windowMs,
  );
  if (!allowed) {
    await recordEventualRenaperAudit(untypedAdmin, {
      actorUserId: auth.user.id,
      actorDoctorId: doctor.id,
      action: 'doctor_eventual_renaper_lookup',
      careCountry: doctor.care_country,
      dni,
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

  const checkedAt = new Date().toISOString();

  try {
    const official = await fetchWithTimeout(
      fetchOfficialIdentity({
        dni,
        sexId,
        runtimeEnv: locals?.runtime?.env as Record<string, unknown> | undefined,
      }),
      RENAPER_LOOKUP_TIMEOUT_MS,
    );

    const preview = buildSanitizedEventualRenaperPreview(official, dni, sexCode, checkedAt);

    if (preview.matched) {
      await recordEventualRenaperAudit(untypedAdmin, {
        actorUserId: auth.user.id,
        actorDoctorId: doctor.id,
        action: 'doctor_eventual_renaper_lookup',
        careCountry: doctor.care_country,
        dni,
        sexCode,
        outcome: 'matched',
        identityStatus: preview.identityStatus,
        identitySource: RENAPER_IDENTITY_SOURCE,
        hasAddress: preview.hasAddress,
        hasCuil: preview.hasCuil,
      });
      return jsonNoStore(preview, 200);
    }

    const fallbackReason = 'reason' in preview ? preview.reason : 'not_found';
    await recordEventualRenaperAudit(untypedAdmin, {
      actorUserId: auth.user.id,
      actorDoctorId: doctor.id,
      action: 'doctor_eventual_renaper_lookup',
      careCountry: doctor.care_country,
      dni,
      sexCode,
      outcome: fallbackReason === 'document_mismatch' ? 'mismatch' : 'not_found',
      identityStatus: preview.identityStatus,
      identitySource: RENAPER_IDENTITY_SOURCE,
      hasAddress: false,
      hasCuil: false,
      reason: fallbackReason,
    });
    return jsonNoStore(preview, 200);
  } catch (error) {
    const code = error instanceof Error ? (error as Error & { code?: string }).code : null;
    const isNotFound = code === 'RENAPER_PERSON_NOT_FOUND';
    const fallback: EventualRenaperFallbackPreview = {
      matched: false,
      fallbackToManual: true,
      identityStatus: 'unverified',
      source: RENAPER_IDENTITY_SOURCE,
      checkedAt,
      reason: isNotFound ? 'not_found' : 'service_unavailable',
    };

    await recordEventualRenaperAudit(untypedAdmin, {
      actorUserId: auth.user.id,
      actorDoctorId: doctor.id,
      action: 'doctor_eventual_renaper_lookup',
      careCountry: doctor.care_country,
      dni,
      sexCode,
      outcome: isNotFound ? 'not_found' : 'unavailable',
      identityStatus: 'unverified',
      identitySource: RENAPER_IDENTITY_SOURCE,
      hasAddress: false,
      hasCuil: false,
      reason: isNotFound ? 'not_found' : (code ?? 'service_unavailable'),
    });

    return jsonNoStore(fallback, 200);
  }
};
