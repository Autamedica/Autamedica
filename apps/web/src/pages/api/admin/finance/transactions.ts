import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import {
  buildScopedCsvExport,
  type QaScopeFilter,
} from '@/lib/admin/country-qa-governance'
import {
  loadUnifiedFinanceDataset,
  parseFinanceQueryParams,
} from '@/lib/admin/finance-queries'

export const prerender = false

async function assertAdmin(
  request: Request,
  admin: ReturnType<typeof createAstroAdminClient>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  locals?: any,
): Promise<{ ok: boolean; userId?: string }> {
  if (locals?.session?.user) {
    const userId = locals.session.user.id
    const { data: profile } = await admin
      .from('profiles')
      .select('role, active')
      .eq('user_id', userId)
      .maybeSingle()

    if (
      profile?.active !== false &&
      profile?.role &&
      ['admin', 'platform_admin', 'organization_admin'].includes(profile.role)
    ) {
      return { ok: true, userId }
    }
  }

  const authHeader = request.headers.get('authorization') ?? ''
  const token = authHeader.replace(/^Bearer\s+/i, '')
  if (!token) return { ok: false }

  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return { ok: false }

  const { data: profile } = await admin
    .from('profiles')
    .select('role, active')
    .eq('user_id', data.user.id)
    .maybeSingle()

  if (
    profile?.active === false ||
    !profile?.role ||
    !['admin', 'platform_admin', 'organization_admin'].includes(profile.role)
  ) {
    return { ok: false }
  }

  return { ok: true, userId: data.user.id }
}

export const GET: APIRoute = async ({ request, locals }) => {
  const admin = createAstroAdminClient(locals.runtime?.env)
  const auth = await assertAdmin(request, admin, locals)
  if (!auth.ok) return unauthorized('admin role required')

  try {
    const url = new URL(request.url)
    const parsed = parseFinanceQueryParams(url)
    const qaScope: QaScopeFilter =
      parsed.dataScope === 'production' ? 'real_only' : parsed.dataScope
    const format = (url.searchParams.get('format') ?? 'json').trim().toLowerCase()

    const { records, summary } = await loadUnifiedFinanceDataset(
      admin as unknown as SupabaseClient,
      {
        period: parsed.period,
        fromDate: parsed.fromDate,
        toDate: parsed.toDate,
        timeZone: parsed.timeZone,
        country: parsed.country,
        currency: parsed.currency,
        status: parsed.status,
        recordType: parsed.recordType,
        doctorId: parsed.doctorId,
        search: parsed.search,
        dataScope: parsed.dataScope,
      },
    )

    const formatted = records.map((rec) => ({
      id: rec.id,
      appointmentId: rec.appointmentId ?? rec.originId,
      dispatchRequestId: rec.dispatchRequestId,
      domain: rec.domain,
      recordType: rec.recordType,
      country: rec.country,
      grossAmount: rec.grossAmountMinor,
      currency: rec.currency,
      status: rec.status,
      provider: rec.provider,
      providerPaymentId: rec.providerPaymentId || 'N/A',
      providerStatus:
        typeof rec.metadata?.mp_status === 'string' ? rec.metadata.mp_status : null,
      providerStatusDetail:
        typeof rec.metadata?.mp_status_detail === 'string'
          ? rec.metadata.mp_status_detail
          : null,
      paidAt: rec.paidAt,
      createdAt: rec.createdAt,
      patient: rec.patient,
      doctor: rec.doctor,
      earning:
        rec.earningId || rec.doctorNetMinor > 0 || rec.platformCommissionMinor > 0
          ? {
              id: rec.earningId ?? rec.id,
              netAmount: rec.doctorNetMinor,
              platformFee: rec.platformCommissionMinor,
              partnerCommission: rec.partnerCommissionMinor,
              processorFee: rec.processorFeeMinor,
              status: rec.settlementStatus ?? 'pending',
              paidAt: rec.paidAt,
            }
          : null,
      hasManualOverride: rec.hasManualOverride,
      manualOverrideBy: rec.manualOverrideBy,
      manualOverrideReason: rec.manualOverrideReason,
      manualOverrideEvidenceRef: rec.manualOverrideEvidenceRef,
      commissionRuleId: rec.commissionRuleId,
      commissionRuleVersion: rec.commissionRuleVersion,
      commissionExplanationEs: rec.commissionExplanationEs,
      commissionExplanationPt: rec.commissionExplanationPt,
      isTestData: rec.isTestData,
      testDataReasons: rec.testDataReasons,
      isQa: rec.isTestData,
      qaSignal: rec.testDataReasons[0] ?? null,
      reconciledWithLedger: rec.reconciledWithLedger,
      ledgerEntryCount: rec.ledgerEntryCount,
      metadata: rec.metadata ?? null,
    }))

    const qaExcludedCount = summary.counts.qaExcludedRecords

    if (format === 'csv') {
      const csv = buildScopedCsvExport({
        dataset: 'finance_transactions',
        countryFilter: parsed.country,
        qaScope,
        statusFilter: parsed.status || 'all',
        periodLabel: parsed.period,
        headers: [
          'payment_id',
          'domain',
          'record_type',
          'appointment_id',
          'dispatch_request_id',
          'country',
          'account_environment',
          'currency',
          'gross_amount_minor',
          'platform_commission_minor',
          'partner_commission_minor',
          'doctor_net_minor',
          'status',
          'provider',
          'manual_override',
          'paid_at',
          'created_at',
        ],
        rows: formatted.map((tx) => [
          tx.id,
          tx.domain,
          tx.recordType,
          tx.appointmentId ?? '',
          tx.dispatchRequestId ?? '',
          tx.country,
          tx.isQa ? 'QA' : 'PRODUCTION',
          tx.currency,
          tx.grossAmount,
          tx.earning?.platformFee ?? 0,
          tx.earning?.partnerCommission ?? 0,
          tx.earning?.netAmount ?? 0,
          tx.status,
          tx.provider ?? '',
          tx.hasManualOverride ? 'YES' : 'NO',
          tx.paidAt ?? '',
          tx.createdAt ?? '',
        ]),
      })

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="autamedica-finance-${parsed.country.toLowerCase()}-${qaScope}.csv"`,
          'Cache-Control': 'private, no-store',
          'X-Autamedica-Qa-Scope': qaScope,
          'X-Autamedica-Qa-Excluded': String(qaExcludedCount),
        },
      })
    }

    if (format === 'unified') {
      const response = jsonOk({
        records: formatted,
        counts: summary.counts,
        byCurrency: summary.byCurrency,
        periodWindow: summary.periodWindow,
        dataScope: summary.dataScope,
        qaScope,
        qaIncluded: qaScope !== 'real_only',
        qaExcludedCount,
      })
      response.headers.set('Cache-Control', 'private, no-store')
      response.headers.set('X-Autamedica-Qa-Scope', qaScope)
      response.headers.set('X-Autamedica-Qa-Excluded', String(qaExcludedCount))
      return response
    }

    const response = jsonOk(formatted)
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('X-Autamedica-Qa-Scope', qaScope)
    response.headers.set('X-Autamedica-Qa-Excluded', String(qaExcludedCount))
    return response
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    logger.error('[api/admin/finance/transactions] GET failed', { err, details })
    return internalError('failed to load transactions', { details })
  }
}
