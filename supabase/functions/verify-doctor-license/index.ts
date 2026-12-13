import { captureEdgeException, initEdgeSentry, withEdgeSentry } from '../_shared/sentry.ts';
import { getCorsHeaders, jsonResponse, requireAuth } from '../_shared/auth-helpers.ts';
import {
  classifySssLookup,
  isArgentinaDoctorTarget,
  isPlaceholderLicense,
  matriculasMatch,
  normalizeDigits,
  normalizeMatricula,
  normalizeText,
  resolveArLicenseType,
  type SssLicenseRecord,
} from '../_shared/doctor-license-verification.ts';

const SSS_RESOURCE_ID = '7964780d-13f0-4732-8164-603a397962fa';
const SSS_API_URL = 'https://datos.salud.gob.ar/api/3/action/datastore_search';
const SSS_TIMEOUT_MS = 8000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

class SssUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SssUpstreamError';
  }
}

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

const rateLimitStore = new Map<string, RateLimitEntry>();

interface VerifyRequest {
  dni: string;
  matricula: string;
}

interface SssResponse {
  result?: {
    records?: SssLicenseRecord[];
  };
}

initEdgeSentry('verify-doctor-license');

function logVerificationEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown>,
): void {
  const line = JSON.stringify({
    fn: 'verify-doctor-license',
    event,
    ...meta,
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}

function getClientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const current = rateLimitStore.get(key);

  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  current.count += 1;
  return current.count > RATE_LIMIT_MAX_ATTEMPTS;
}

function enforceRateLimit(userId: string, ip: string): boolean {
  return isRateLimited(`user:${userId}`) || isRateLimited(`ip:${ip}`);
}

async function fetchSssRecords(dni: string): Promise<SssLicenseRecord[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SSS_TIMEOUT_MS);

  try {
    const queryUrl = `${SSS_API_URL}?resource_id=${SSS_RESOURCE_ID}&q=${encodeURIComponent(dni)}`;
    const response = await fetch(queryUrl, { signal: controller.signal });

    if (!response.ok) {
      throw new SssUpstreamError(`SSS API returned ${response.status}`);
    }

    const sssData = (await response.json()) as SssResponse;
    return sssData.result?.records ?? [];
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof SssUpstreamError) {
      throw err;
    }
    throw new SssUpstreamError(err instanceof Error ? err.message : 'SSS upstream failure');
  } finally {
    clearTimeout(timeout);
  }
}

async function recordVerificationAudit(
  serviceClient: Awaited<ReturnType<typeof requireAuth>>['serviceClient'],
  input: {
    userId: string;
    doctorId: string;
    action: string;
    metadata: Record<string, unknown>;
  },
): Promise<void> {
  try {
    const { error } = await serviceClient.from('audit_logs').insert({
      user_id: input.userId,
      action: input.action,
      resource_type: 'doctor',
      resource_id: input.doctorId,
      metadata: input.metadata,
    });
    if (error) {
      logVerificationEvent('warn', 'verification_audit_write_failed', {
        doctor_id: input.doctorId,
        action: input.action,
        code: error.code ?? 'AUDIT_INSERT_FAILED',
      });
    }
  } catch {
    logVerificationEvent('warn', 'verification_audit_write_failed', {
      doctor_id: input.doctorId,
      action: input.action,
      code: 'AUDIT_INSERT_EXCEPTION',
    });
  }
}

Deno.serve(withEdgeSentry('verify-doctor-license', async (req) => {
  const corsHeaders = getCorsHeaders(req.headers.get('Origin'));
  const correlationId = crypto.randomUUID();

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(
      { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED', correlation_id: correlationId },
      405,
      corsHeaders,
    );
  }

  try {
    const { user, serviceClient } = await requireAuth(req, corsHeaders);
    let body: Partial<VerifyRequest>;

    try {
      body = (await req.json()) as Partial<VerifyRequest>;
    } catch {
      return jsonResponse(
        { error: 'Invalid JSON body', code: 'VALIDATION_ERROR', correlation_id: correlationId },
        400,
        corsHeaders,
      );
    }

    const dni = normalizeDigits(body.dni);
    const matricula = normalizeMatricula(body.matricula);

    if (dni.length < 7 || dni.length > 9 || matricula.length < 3) {
      return jsonResponse(
        { error: 'DNI and matricula are required', code: 'VALIDATION_ERROR', correlation_id: correlationId },
        400,
        corsHeaders,
      );
    }

    const { data: doctor, error: doctorError } = await serviceClient
      .from('doctors')
      .select('id, user_id, license_number, license_type, enrollment_jurisdiction, enrollment_entity, care_country, active')
      .eq('user_id', user.id)
      .maybeSingle();

    if (doctorError) throw doctorError;

    const { data: profile, error: profileError } = await serviceClient
      .from('profiles')
      .select('role, active, deleted_at, sss_validation_status, especialidad_registrada, matricula_nacional, sss_last_checked_at')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profileError) throw profileError;

    if (!doctor || profile?.role !== 'doctor' || profile?.active === false || profile?.deleted_at !== null) {
      logVerificationEvent('warn', 'doctor_profile_required', {
        correlation_id: correlationId,
        user_id: user.id,
        has_doctor: Boolean(doctor),
        role: profile?.role ?? null,
      });
      return jsonResponse(
        { error: 'doctor_profile_required', code: 'DOCTOR_PROFILE_REQUIRED', correlation_id: correlationId },
        403,
        corsHeaders,
      );
    }

    if (isPlaceholderLicense(doctor.license_number)) {
      logVerificationEvent('warn', 'license_pending_setup', {
        correlation_id: correlationId,
        doctor_id: doctor.id,
      });
      return jsonResponse(
        {
          error: 'Primero guardá tu número de matrícula real en el perfil antes de verificar.',
          code: 'LICENSE_PENDING_SETUP',
          correlation_id: correlationId,
        },
        400,
        corsHeaders,
      );
    }

    if (profile.sss_validation_status === 'exempt') {
      return jsonResponse(
        {
          success: true,
          data: {
            status: 'exempt',
            profession: null,
            is_psychiatrist: false,
            checked_at: profile.sss_last_checked_at ?? new Date().toISOString(),
            already_verified: true,
          },
          correlation_id: correlationId,
        },
        200,
        corsHeaders,
      );
    }

    if (!matriculasMatch(doctor.license_number, matricula)) {
      return jsonResponse(
        {
          error: 'La matrícula ingresada no coincide con la guardada en tu perfil profesional.',
          code: 'LICENSE_PROFILE_MISMATCH',
          correlation_id: correlationId,
        },
        403,
        corsHeaders,
      );
    }

    if (profile.sss_validation_status === 'valid') {
      const savedProfession = normalizeText(profile.especialidad_registrada) || null;
      const lowerProfession = (savedProfession ?? '').toLowerCase();
      return jsonResponse(
        {
          success: true,
          data: {
            status: 'valid',
            profession: savedProfession,
            is_psychiatrist: lowerProfession.includes('psiquiatria') || lowerProfession.includes('psiquiatría'),
            checked_at: profile.sss_last_checked_at ?? new Date().toISOString(),
            already_verified: true,
          },
          correlation_id: correlationId,
        },
        200,
        corsHeaders,
      );
    }

    if (enforceRateLimit(user.id, getClientIp(req))) {
      return jsonResponse(
        { error: 'Too many verification attempts', code: 'RATE_LIMITED', retryable: true, correlation_id: correlationId },
        429,
        corsHeaders,
      );
    }

    const records = await fetchSssRecords(dni);
    const lookup = classifySssLookup(records, dni, matricula);
    const checkedAt = new Date().toISOString();
    const previousStatus = profile.sss_validation_status ?? 'pending';

    if (lookup.status !== 'matched') {
      const reasonCode = lookup.status === 'mismatch' ? 'LICENSE_DATA_MISMATCH' : 'LICENSE_PENDING_REVIEW';

      const { error: updateError } = await serviceClient.from('profiles').update({
        sss_validation_status: 'pending_review',
        sss_last_checked_at: checkedAt,
        especialidad_registrada: null,
        matricula_nacional: null,
      }).eq('user_id', user.id);

      if (updateError) throw updateError;

      await recordVerificationAudit(serviceClient, {
        userId: user.id,
        doctorId: doctor.id,
        action: 'doctor_license_verification_pending_review',
        metadata: {
          decision_origin: 'automatic',
          previous_status: previousStatus,
          new_status: 'pending_review',
          reason_code: reasonCode,
          correlation_id: correlationId,
        },
      });

      logVerificationEvent('info', 'sss_verification_pending_review', {
        correlation_id: correlationId,
        doctor_id: doctor.id,
        reason_code: reasonCode,
      });

      return jsonResponse(
        {
          error:
            lookup.status === 'mismatch'
              ? 'Tu documento figura en el registro oficial con otra matrícula. Revisá los datos guardados o aguardá la revisión manual confirmada.'
              : 'No pudimos confirmar automáticamente la matrícula en el registro consultado. La solicitud quedó marcada para revisión manual.',
          code: reasonCode,
          manual_review_confirmed: true,
          retryable: true,
          correlation_id: correlationId,
        },
        lookup.status === 'mismatch' ? 422 : 404,
        corsHeaders,
      );
    }

    const profesion = normalizeText(lookup.record.profesion);
    const normalizedProfesion = profesion.toLowerCase();
    const isPsychiatrist =
      normalizedProfesion.includes('psiquiatria') || normalizedProfesion.includes('psiquiatría');
    const canonicalMatchedMatricula =
      normalizeMatricula(lookup.record.certificado_numero) || matricula;

    if (isArgentinaDoctorTarget(doctor)) {
      const resolvedLicenseType = resolveArLicenseType(
        doctor.license_type,
        doctor.enrollment_jurisdiction,
      );

      const { data: existingLicenses, error: existingLicErr } = await serviceClient
        .from('doctor_licenses')
        .select('id, license_number')
        .eq('doctor_id', doctor.id)
        .in('license_type', ['MN', 'MP']);

      if (existingLicErr) {
        logVerificationEvent('error', 'license_lookup_failed', {
          correlation_id: correlationId,
          doctor_id: doctor.id,
          code: existingLicErr.code ?? 'DB_ERROR',
        });
        return jsonResponse(
          { error: 'No se pudo activar la matrícula verificada.', code: 'LICENSE_PERSIST_FAILED', correlation_id: correlationId },
          500,
          corsHeaders,
        );
      }

      const matchedRows = (existingLicenses ?? []).filter(
        (row) =>
          !isPlaceholderLicense(row.license_number) &&
          (matriculasMatch(canonicalMatchedMatricula, row.license_number) ||
            matriculasMatch(matricula, row.license_number)),
      );

      if (matchedRows.length > 0) {
        const { error: licUpdErr } = await serviceClient
          .from('doctor_licenses')
          .update({ status: 'active', updated_at: checkedAt })
          .in('id', matchedRows.map((row) => row.id));

        if (licUpdErr) {
          logVerificationEvent('error', 'license_activate_failed', {
            correlation_id: correlationId,
            doctor_id: doctor.id,
            code: licUpdErr.code ?? 'DB_ERROR',
          });
          return jsonResponse(
            { error: 'No se pudo activar la matrícula verificada.', code: 'LICENSE_PERSIST_FAILED', correlation_id: correlationId },
            500,
            corsHeaders,
          );
        }
      } else {
        const rawDoctorLicenseNumber = normalizeText(doctor.license_number);
        const licenseNumberToInsert =
          rawDoctorLicenseNumber && !isPlaceholderLicense(rawDoctorLicenseNumber)
            ? rawDoctorLicenseNumber
            : canonicalMatchedMatricula;
        const { error: licInsErr } = await serviceClient.from('doctor_licenses').insert({
          doctor_id: doctor.id,
          license_number: licenseNumberToInsert,
          license_type: resolvedLicenseType,
          province: doctor.enrollment_jurisdiction ?? null,
          status: 'active',
          issued_by: doctor.enrollment_entity ?? null,
        });

        if (licInsErr) {
          logVerificationEvent('error', 'license_insert_failed', {
            correlation_id: correlationId,
            doctor_id: doctor.id,
            code: licInsErr.code ?? 'DB_ERROR',
          });
          return jsonResponse(
            { error: 'No se pudo registrar la matrícula verificada.', code: 'LICENSE_PERSIST_FAILED', correlation_id: correlationId },
            500,
            corsHeaders,
          );
        }
      }

      const doctorPatch: Record<string, unknown> = {};
      if (doctor.active !== true) {
        doctorPatch.active = true;
      }
      if (doctor.license_type !== 'MN' && doctor.license_type !== 'MP') {
        doctorPatch.license_type = resolvedLicenseType;
      }
      if (Object.keys(doctorPatch).length > 0) {
        const { error: docUpdErr } = await serviceClient
          .from('doctors')
          .update(doctorPatch)
          .eq('id', doctor.id);

        if (docUpdErr) {
          logVerificationEvent('error', 'doctor_activate_failed', {
            correlation_id: correlationId,
            doctor_id: doctor.id,
            code: docUpdErr.code ?? 'DB_ERROR',
          });
          return jsonResponse(
            { error: 'No se pudo activar tu perfil profesional verificado.', code: 'LICENSE_PERSIST_FAILED', correlation_id: correlationId },
            500,
            corsHeaders,
          );
        }
      }
    }

    const { error: updateError } = await serviceClient.from('profiles').update({
      sss_validation_status: 'valid',
      especialidad_registrada: profesion || null,
      sss_last_checked_at: checkedAt,
      matricula_nacional: canonicalMatchedMatricula,
    }).eq('user_id', user.id);

    if (updateError) throw updateError;

    await recordVerificationAudit(serviceClient, {
      userId: user.id,
      doctorId: doctor.id,
      action: 'doctor_license_verification_completed',
      metadata: {
        decision_origin: 'automatic',
        previous_status: previousStatus,
        new_status: 'valid',
        correlation_id: correlationId,
      },
    });

    logVerificationEvent('info', 'sss_verification_completed', {
      correlation_id: correlationId,
      doctor_id: doctor.id,
    });

    return jsonResponse(
      {
        success: true,
        data: {
          status: 'valid',
          profession: profesion || null,
          is_psychiatrist: isPsychiatrist,
          checked_at: checkedAt,
        },
        correlation_id: correlationId,
      },
      200,
      corsHeaders,
    );
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }

    const isTimeout = error instanceof DOMException && error.name === 'AbortError';
    const isUpstream = error instanceof SssUpstreamError;

    if (!isTimeout && !isUpstream) {
      await captureEdgeException(error, {
        layer: 'data-platform',
        surface: 'verify-doctor-license:unexpected',
        owner: 'Medical Board',
      });
    }

    logVerificationEvent(isTimeout || isUpstream ? 'warn' : 'error', 'sss_verification_error', {
      correlation_id: correlationId,
      code: isTimeout ? 'SSS_TIMEOUT' : isUpstream ? 'SSS_UNAVAILABLE' : 'INTERNAL_ERROR',
    });

    return jsonResponse(
      {
        error: isTimeout
          ? 'El registro nacional no respondió a tiempo. Podés guardar tu perfil y reintentar luego.'
          : isUpstream
            ? 'El servicio de verificación oficial no está disponible temporalmente. Podés guardar tu perfil y reintentar luego.'
            : 'Error interno al verificar la matrícula.',
        code: isTimeout ? 'SSS_TIMEOUT' : isUpstream ? 'SSS_UNAVAILABLE' : 'INTERNAL_ERROR',
        retryable: isTimeout || isUpstream,
        manual_review_confirmed: false,
        correlation_id: correlationId,
      },
      isTimeout ? 504 : isUpstream ? 503 : 500,
      corsHeaders,
    );
  }
}));
