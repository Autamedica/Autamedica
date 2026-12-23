import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers';
import {
  classifyAccountQa,
  isUndefinedColumnError,
  matchesQaScope,
  normalizeCareCountry,
  normalizeQaScope,
} from '@/lib/admin/country-qa-governance';

export const prerender = false;

async function assertAdmin(
  request: Request,
  admin: ReturnType<typeof createAstroAdminClient>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  locals?: any,
): Promise<{ ok: boolean; userId?: string }> {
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

export const GET: APIRoute = async ({ request, locals }) => {
  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  try {
    const url = new URL(request.url);
    const qaScope = normalizeQaScope(url.searchParams.get('qaScope'));
    const countryFilter = (url.searchParams.get('country') || 'all').trim().toUpperCase();

    const [
      { data: payments, error: paymentsErr },
      { data: earnings, error: earningsErr },
      { data: patientsRows, error: patientsErr },
      { data: doctorsRows, error: doctorsErr },
    ] = await Promise.all([
      admin.from('appointment_payments').select('id, patient_id, doctor_id, gross_amount, currency, status'),
      admin.from('doctor_earnings').select('id, doctor_id, appointment_payment_id, currency, platform_fee_amount, processor_fee_amount, net_amount, status'),
      admin.from('patients').select('id, user_id, care_country').limit(5000),
      admin.from('doctors').select('id, user_id, care_country, refeps_id, license_number').limit(2000),
    ]);
    if (paymentsErr) throw paymentsErr;
    if (earningsErr) throw earningsErr;
    if (patientsErr) throw patientsErr;
    if (doctorsErr) throw doctorsErr;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let profilesRes = await (admin as any)
      .from('profiles')
      .select('user_id, email, is_qa, qa_marked_at')
      .limit(5000);
    if (profilesRes.error && isUndefinedColumnError(profilesRes.error)) {
      profilesRes = await admin.from('profiles').select('user_id, email').limit(5000);
    }
    if (profilesRes.error) throw profilesRes.error;

    const profileByUserId = new Map<string, { email?: string | null; is_qa?: boolean | null; qa_marked_at?: string | null }>(
      (profilesRes.data ?? []).map((p: { user_id: string; email?: string | null; is_qa?: boolean | null; qa_marked_at?: string | null }) => [p.user_id, p]),
    );

    const qaPatientIds = new Set<string>();
    const patientCountryById = new Map<string, string>();
    for (const pat of patientsRows ?? []) {
      const prof = pat.user_id ? profileByUserId.get(pat.user_id) : undefined;
      if (classifyAccountQa({ isQaFlag: prof?.is_qa, qaMarkedAt: prof?.qa_marked_at, email: prof?.email }).isQa) {
        qaPatientIds.add(pat.id);
      }
      patientCountryById.set(pat.id, normalizeCareCountry(pat.care_country) ?? 'UNKNOWN');
    }

    const qaDoctorIds = new Set<string>();
    const doctorCountryById = new Map<string, string>();
    for (const doc of doctorsRows ?? []) {
      const prof = doc.user_id ? profileByUserId.get(doc.user_id) : undefined;
      if (
        classifyAccountQa({
          isQaFlag: prof?.is_qa,
          qaMarkedAt: prof?.qa_marked_at,
          email: prof?.email,
          refepsId: doc.refeps_id,
          licenseNumber: doc.license_number,
        }).isQa
      ) {
        qaDoctorIds.add(doc.id);
      }
      doctorCountryById.set(doc.id, normalizeCareCountry(doc.care_country) ?? 'UNKNOWN');
    }

    type CurrencyTotals = {
      grossApproved: number;
      grossRefunded: number;
      grossPending: number;
      platformFees: number;
      processorFees: number;
      pendingPayouts: number;
      paidPayouts: number;
    };
    const byCurrency: Record<string, CurrencyTotals> = {};
    const emptyTotals = (): CurrencyTotals => ({
      grossApproved: 0, grossRefunded: 0, grossPending: 0,
      platformFees: 0, processorFees: 0, pendingPayouts: 0, paidPayouts: 0,
    });
    const totalsFor = (currency: string | null | undefined): CurrencyTotals => {
      const normalized = String(currency ?? '').trim().toUpperCase() || 'UNKNOWN';
      return byCurrency[normalized] ?? (byCurrency[normalized] = emptyTotals());
    };

    const paymentQaById = new Map<string, boolean>();
    const paymentCountryById = new Map<string, string>();
    let qaExcludedPayments = 0;

    for (const payment of payments ?? []) {
      const isQa = Boolean(
        (payment.patient_id && qaPatientIds.has(payment.patient_id)) ||
        (payment.doctor_id && qaDoctorIds.has(payment.doctor_id)),
      );
      const country =
        (payment.patient_id ? patientCountryById.get(payment.patient_id) : undefined) ??
        (payment.doctor_id ? doctorCountryById.get(payment.doctor_id) : undefined) ??
        'UNKNOWN';

      paymentQaById.set(payment.id, isQa);
      paymentCountryById.set(payment.id, country);

      if (countryFilter !== 'ALL' && country !== countryFilter) continue;
      if (!matchesQaScope(isQa, qaScope)) {
        if (isQa) qaExcludedPayments += 1;
        continue;
      }

      const totals = totalsFor(payment.currency);
      if (payment.status === 'approved') totals.grossApproved += payment.gross_amount;
      else if (payment.status === 'refunded') totals.grossRefunded += payment.gross_amount;
      else if (payment.status === 'pending') totals.grossPending += payment.gross_amount;
    }

    for (const earning of earnings ?? []) {
      const isQa = Boolean(
        (earning.doctor_id && qaDoctorIds.has(earning.doctor_id)) ||
        (earning.appointment_payment_id && paymentQaById.get(earning.appointment_payment_id)),
      );
      const country =
        (earning.appointment_payment_id ? paymentCountryById.get(earning.appointment_payment_id) : undefined) ??
        (earning.doctor_id ? doctorCountryById.get(earning.doctor_id) : undefined) ??
        'UNKNOWN';

      if (countryFilter !== 'ALL' && country !== countryFilter) continue;
      if (!matchesQaScope(isQa, qaScope)) continue;

      const totals = totalsFor(earning.currency);
      if (earning.status !== 'cancelled' && earning.status !== 'refunded') {
        totals.platformFees += earning.platform_fee_amount;
        totals.processorFees += earning.processor_fee_amount;
      }
      if (earning.status === 'pending') totals.pendingPayouts += earning.net_amount;
      else if (earning.status === 'paid') totals.paidPayouts += earning.net_amount;
    }

    return jsonOk({
      success: true,
      summary: {
        byCurrency,
        qaScope,
        qaIncluded: qaScope !== 'real_only',
        qaExcludedPayments,
        countryFilter,
        amountsReconciledWithProvider: false,
        source: 'appointment_payments_and_doctor_earnings',
      },
    });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error('[api/admin/finance/summary] GET failed', { details });
    return internalError('failed to load financial summary', details);
  }
};
