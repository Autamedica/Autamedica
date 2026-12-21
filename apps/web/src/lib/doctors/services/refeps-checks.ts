import { RefepsApiValidator, type RefepsValidationResult } from '@autamedica/prescriptions';
import type { Database } from '@autamedica/types';
import type { createAstroAdminClient } from '@/lib/supabase';

type Admin = ReturnType<typeof createAstroAdminClient>;
type Candidate = Database['public']['Functions']['due_refeps_checks']['Returns'][number];
type Failure = 'timeout' | 'unavailable' | 'identity' | 'configuration' | 'invalid_response';
type Decision = { reason: RefepsValidationResult['registrationStatus'] | Failure; licenseUntil?: string };

export function registryFailure(error: unknown): Decision {
  const code = error instanceof Error && 'code' in error ? error.code : null;
  switch (code) {
    case 'REFEPS_TIMEOUT': return { reason: 'timeout' };
    case 'REFEPS_AUTH_FAILED':
    case 'REFEPS_CREDENTIALS_MISSING': return { reason: 'configuration' };
    case 'REFEPS_DISCOVERY_IDENTITY_MISMATCH':
    case 'REFEPS_DISCOVERY_NOT_FOUND':
    case 'REFEPS_IDENTITY_MISMATCH':
    case 'REFEPS_LICENSE_NUMBER_MISMATCH':
    case 'REFEPS_DISCOVERY_AMBIGUOUS': return { reason: 'identity' };
    case 'REFEPS_DISCOVERY_UNAVAILABLE':
    case 'REFEPS_LOOKUP_FAILED':
    case 'REFEPS_NETWORK_ERROR': return { reason: 'unavailable' };
    default: return { reason: 'invalid_response' };
  }
}

export function registryDecision(result: RefepsValidationResult): Decision {
  if (result.source !== 'national_refeps_api' || result.isValid !== (result.registrationStatus === 'active')) {
    return { reason: 'invalid_response' };
  }
  return { reason: result.registrationStatus, licenseUntil: result.licenseUntil };
}

type CheckedCredential = {
  actorId: string;
  userId: string;
  type: 'MN' | 'MP';
  number: string;
  jurisdiction?: string;
  practitionerId?: string;
  startedAt: string;
};

export async function recordAdminRefepsCheck(
  admin: Admin, doctorId: string, decision: Decision, credential: CheckedCredential,
): Promise<boolean> {
  const { data, error } = await admin.rpc('record_license_verification', {
    p_origin: 'admin',
    p_doctor_id: doctorId,
    p_user_id: credential.userId,
    p_actor_user_id: credential.actorId,
    p_started_at: credential.startedAt,
    p_license_type: credential.type,
    p_license_number: credential.number,
    p_jurisdiction: credential.jurisdiction,
    p_refeps_id: credential.practitionerId,
    p_reason: decision.reason,
    p_license_until: decision.licenseUntil,
  });
  if (error || typeof data !== 'boolean') throw new Error('REFEPS_HISTORY_UNAVAILABLE');
  return data;
}

async function recordRefepsCheck(
  admin: Admin, doctorId: string, decision: Decision, revision: string,
): Promise<boolean> {
  const { data, error } = await admin.rpc('record_refeps_check', {
    p_doctor_id: doctorId,
    p_origin: 'monthly',
    p_reason: decision.reason,
    p_license_until: decision.licenseUntil,
    p_revision: revision,
  });
  if (error || typeof data !== 'boolean') throw new Error('REFEPS_HISTORY_UNAVAILABLE');
  return data;
}

async function review(
  row: Candidate, domainUrl?: string, domainTokenSecret?: string,
): Promise<Decision> {
  if (!row.first_name?.trim() || !row.last_name?.trim()) return { reason: 'identity' };
  try {
    // A suspended practitioner can disappear from public discovery. Reuse an
    // existing federal ID only with name, profession, number and issuer checks.
    const federalId = row.refeps_id?.trim();
    const validator = new RefepsApiValidator({
      domainUrl, domainTokenSecret,
      refepsId: federalId && /^\d{12}$/.test(federalId) ? federalId : undefined,
      expectedName: `${row.first_name} ${row.last_name}`,
    });
    const result = await validator.validateMatricula(
      row.license_number, row.license_type, row.enrollment_jurisdiction ?? undefined,
    );
    const decision = registryDecision(result);
    if (decision.reason === 'active' && federalId && result.practitionerId !== federalId) {
      return { reason: 'identity' };
    }
    return decision;
  } catch (error) {
    return registryFailure(error);
  }
}

export async function runRefepsBatch(admin: Admin, domainUrl?: string, domainTokenSecret?: string) {
  const due = await admin.rpc('due_refeps_checks');
  if (due.error || !due.data) throw new Error('REFEPS_ROSTER_UNAVAILABLE');
  const results = await Promise.allSettled(due.data.map(async (row) => {
    const decision = await review(row, domainUrl, domainTokenSecret);
    return recordRefepsCheck(admin, row.doctor_id, decision, row.revision);
  }));
  // Persistence failure is not a SISA error. Do not report uncommitted attempts.
  if (results.some(result => result.status === 'rejected')) throw new Error('REFEPS_HISTORY_UNAVAILABLE');
  const report = await admin.rpc('refeps_monthly_report', {});
  if (report.error || !report.data?.[0]) throw new Error('REFEPS_REPORT_UNAVAILABLE');
  return {
    recorded: results.filter(result => result.status === 'fulfilled' && result.value).length,
    month: report.data[0],
  };
}
