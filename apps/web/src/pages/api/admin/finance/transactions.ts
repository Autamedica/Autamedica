import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers';
import {
  buildScopedCsvExport,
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
    const search = url.searchParams.get('q') || '';
    const statusFilter = url.searchParams.get('status') || '';
    const qaScope = normalizeQaScope(url.searchParams.get('qaScope'));
    const countryFilter = (url.searchParams.get('country') || 'all').trim().toUpperCase();
    const format = (url.searchParams.get('format') || 'json').trim().toLowerCase();

    let query = admin
      .from('appointment_payments')
      .select('id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider, provider_payment_id, metadata, paid_at, created_at')
      .order('created_at', { ascending: false })
      .limit(500);

    if (statusFilter) {
      query = query.eq('status', statusFilter);
    }

    const { data: rawPayments, error } = await query;
    if (error) throw error;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const basePayments = (rawPayments || []) as any[];
    const paymentIds = basePayments.map((p) => p.id).filter(Boolean);
    const patientIds = [...new Set(basePayments.map((p) => p.patient_id).filter(Boolean))];
    const doctorIds = [...new Set(basePayments.map((p) => p.doctor_id).filter(Boolean))];

    const [
      { data: patientsRows, error: patientsErr },
      { data: doctorsRows, error: doctorsErr },
      { data: earningsRows, error: earningsErr },
    ] = await Promise.all([
      patientIds.length
        ? admin.from('patients').select('id, user_id, care_country').in('id', patientIds)
        : Promise.resolve({ data: [], error: null }),
      doctorIds.length
        ? admin.from('doctors').select('id, user_id, care_country, refeps_id, license_number, payout_cbu, payout_alias').in('id', doctorIds)
        : Promise.resolve({ data: [], error: null }),
      paymentIds.length
        ? admin
            .from('doctor_earnings')
            .select('id, appointment_payment_id, net_amount, platform_fee_amount, processor_fee_amount, status, paid_at')
            .in('appointment_payment_id', paymentIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (patientsErr) throw patientsErr;
    if (doctorsErr) throw doctorsErr;
    if (earningsErr) throw earningsErr;

    const userIds = [
      ...new Set([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(patientsRows || []).map((row: any) => row.user_id).filter(Boolean),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(doctorsRows || []).map((row: any) => row.user_id).filter(Boolean),
      ]),
    ];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let profilesRes: { data: any[] | null; error: any } = { data: [], error: null };
    if (userIds.length) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      profilesRes = await (admin as any)
        .from('profiles')
        .select('user_id, first_name, last_name, email, is_qa, qa_marked_at')
        .in('user_id', userIds);
      if (profilesRes.error && isUndefinedColumnError(profilesRes.error)) {
        profilesRes = await admin
          .from('profiles')
          .select('user_id, first_name, last_name, email')
          .in('user_id', userIds);
      }
    }
    if (profilesRes.error) throw profilesRes.error;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const patientById = new Map<string, any>((patientsRows || []).map((row: any) => [row.id, row]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const doctorById = new Map<string, any>((doctorsRows || []).map((row: any) => [row.id, row]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profileByUserId = new Map<string, any>((profilesRes.data || []).map((row: any) => [row.user_id, row]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const earningByPaymentId = new Map<string, any>((earningsRows || []).map((row: any) => [row.appointment_payment_id, row]));

    let qaExcludedCount = 0;

    const formatted = basePayments
      .map((p) => {
        const pat = patientById.get(p.patient_id);
        const doc = doctorById.get(p.doctor_id);
        const patProfile = pat?.user_id ? profileByUserId.get(pat.user_id) : null;
        const docProfile = doc?.user_id ? profileByUserId.get(doc.user_id) : null;
        const earn = earningByPaymentId.get(p.id) ?? null;

        const patQa = classifyAccountQa({
          isQaFlag: patProfile?.is_qa,
          qaMarkedAt: patProfile?.qa_marked_at,
          email: patProfile?.email,
        });
        const docQa = classifyAccountQa({
          isQaFlag: docProfile?.is_qa,
          qaMarkedAt: docProfile?.qa_marked_at,
          email: docProfile?.email,
          refepsId: doc?.refeps_id,
          licenseNumber: doc?.license_number,
        });
        const isQa = patQa.isQa || docQa.isQa;
        const country =
          normalizeCareCountry(pat?.care_country) ??
          normalizeCareCountry(doc?.care_country) ??
          'UNKNOWN';

        return {
          id: p.id,
          appointmentId: p.appointment_id,
          grossAmount: p.gross_amount,
          currency: p.currency,
          country,
          isQa,
          qaSignal: patQa.signal ?? docQa.signal ?? null,
          status: p.status,
          provider: p.provider,
          providerPaymentId: p.provider_payment_id || 'N/A',
          providerStatus: typeof p.metadata?.mp_status === 'string' ? p.metadata.mp_status : null,
          providerStatusDetail: typeof p.metadata?.mp_status_detail === 'string' ? p.metadata.mp_status_detail : null,
          paidAt: p.paid_at,
          createdAt: p.created_at,
          patient: {
            id: pat?.id || p.patient_id || '',
            name: patProfile ? `${patProfile.first_name || ''} ${patProfile.last_name || ''}`.trim() || 'Paciente Desconocido' : 'Paciente Desconocido',
            email: patProfile?.email || '',
          },
          doctor: {
            id: doc?.id || p.doctor_id || '',
            name: docProfile ? `${docProfile.first_name || ''} ${docProfile.last_name || ''}`.trim() || 'Médico Desconocido' : 'Médico Desconocido',
            email: docProfile?.email || '',
            cbu: doc?.payout_cbu || null,
            alias: doc?.payout_alias || null,
          },
          earning: earn ? {
            id: earn.id,
            netAmount: earn.net_amount,
            platformFee: earn.platform_fee_amount,
            processorFee: earn.processor_fee_amount,
            status: earn.status,
            paidAt: earn.paid_at,
          } : null,
        };
      })
      .filter((tx) => {
        if (countryFilter !== 'ALL' && tx.country !== countryFilter) return false;
        if (!matchesQaScope(tx.isQa, qaScope)) {
          if (tx.isQa) qaExcludedCount += 1;
          return false;
        }
        if (search) {
          const lower = search.toLowerCase();
          return (
            tx.patient.name.toLowerCase().includes(lower) ||
            tx.doctor.name.toLowerCase().includes(lower) ||
            tx.providerPaymentId.toLowerCase().includes(lower)
          );
        }
        return true;
      });

    if (format === 'csv') {
      const csv = buildScopedCsvExport({
        dataset: 'finance_transactions',
        countryFilter: countryFilter === 'ALL' ? 'ALL' : countryFilter,
        qaScope,
        statusFilter: statusFilter || 'all',
        headers: [
          'payment_id',
          'appointment_id',
          'country',
          'account_environment',
          'currency',
          'gross_amount_minor',
          'status',
          'provider',
          'paid_at',
          'created_at',
        ],
        rows: formatted.map((tx) => [
          tx.id,
          tx.appointmentId ?? '',
          tx.country,
          tx.isQa ? 'QA' : 'PRODUCTION',
          tx.currency,
          tx.grossAmount,
          tx.status,
          tx.provider ?? '',
          tx.paidAt ?? '',
          tx.createdAt ?? '',
        ]),
      });

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="autamedica-finance-${countryFilter.toLowerCase()}-${qaScope}.csv"`,
          'Cache-Control': 'private, no-store',
          'X-Autamedica-Qa-Scope': qaScope,
          'X-Autamedica-Qa-Excluded': String(qaExcludedCount),
        },
      });
    }

    const response = jsonOk(formatted);
    response.headers.set('X-Autamedica-Qa-Scope', qaScope);
    response.headers.set('X-Autamedica-Qa-Excluded', String(qaExcludedCount));
    return response;
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error('[api/admin/finance/transactions] GET failed', { details });
    return internalError('failed to load transactions', details);
  }
};
