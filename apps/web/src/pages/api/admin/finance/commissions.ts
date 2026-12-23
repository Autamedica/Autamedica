import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  loadUnifiedFinanceDataset,
  parseFinanceQueryParams,
} from '@/lib/admin/finance-queries'

export const prerender = false

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const url = new URL(request.url)
    const parsed = parseFinanceQueryParams(url)
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient

    const { records, summary, commissionRules, commissionRulesSource } =
      await loadUnifiedFinanceDataset(admin, {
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
      })

    const activeRules = commissionRules.filter((rule) => !rule.effectiveTo)
    const historicalRules = commissionRules.filter((rule) => Boolean(rule.effectiveTo))

    const byCurrency = Object.entries(summary.byCurrency).reduce<
      Record<
        string,
        {
          currency: string
          platformCommissionMinor: number
          partnerCommissionMinor: number
          totalCommissionMinor: number
          grossApprovedMinor: number
          doctorNetMinor: number
          approvedCount: number
        }
      >
    >((acc, [currency, totals]) => {
      acc[currency] = {
        currency,
        platformCommissionMinor: totals.platformFees,
        partnerCommissionMinor: totals.partnerCommissions,
        totalCommissionMinor: totals.platformFees + totals.partnerCommissions,
        grossApprovedMinor: totals.grossApproved,
        doctorNetMinor: totals.pendingPayouts + totals.paidPayouts,
        approvedCount: totals.approvedCount,
      }
      return acc
    }, {})

    const perConsultation = records.slice(0, 200).map((rec) => ({
      id: rec.id,
      domain: rec.domain,
      originId: rec.originId,
      country: rec.country,
      currency: rec.currency,
      status: rec.status,
      createdAt: rec.createdAt,
      paidAt: rec.paidAt,
      doctorName: rec.doctor.name,
      patientName: rec.patient.name,
      grossAmountMinor: rec.grossAmountMinor,
      platformCommissionMinor: rec.platformCommissionMinor,
      partnerCommissionMinor: rec.partnerCommissionMinor,
      processorFeeMinor: rec.processorFeeMinor,
      doctorNetMinor: rec.doctorNetMinor,
      ruleId: rec.commissionRuleId,
      ruleVersion: rec.commissionRuleVersion,
      explanationEs: rec.commissionExplanationEs,
      explanationPt: rec.commissionExplanationPt,
      isTestData: rec.isTestData,
    }))

    const response = jsonOk({
      rulesSource: commissionRulesSource,
      activeRules,
      historicalRules,
      byCurrency,
      counts: summary.counts,
      periodWindow: summary.periodWindow,
      dataScope: summary.dataScope,
      perConsultation,
    })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/finance/commissions] GET failed', { error, details })
    return internalError('commission_report_unavailable', { details })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals)
  if (!isAuthed(auth)) return auth

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return badRequest('invalid_json')

    const countryCode = typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : ''
    const paymentDomain = typeof body.paymentDomain === 'string' ? body.paymentDomain.trim() : ''
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : ''
    const commissionMode = typeof body.commissionMode === 'string' ? body.commissionMode.trim() : ''
    const rateBps = Number(body.rateBps ?? 0)
    const fixedMinor = Number(body.fixedMinor ?? 0)
    const recognitionEvent =
      typeof body.recognitionEvent === 'string' ? body.recognitionEvent.trim() : 'payment_confirmed'
    const reversalPolicy =
      typeof body.reversalPolicy === 'string' ? body.reversalPolicy.trim() : 'full_reversal_entry'
    const reason =
      typeof body.commercialDecisionReason === 'string' ? body.commercialDecisionReason.trim() : ''
    const ref =
      typeof body.commercialDecisionRef === 'string' ? body.commercialDecisionRef.trim() || null : null
    const specialty =
      typeof body.specialty === 'string' ? body.specialty.trim() || null : null

    if (!['AR', 'BR', 'ALL'].includes(countryCode)) return badRequest('invalid_country_code')
    if (!['appointment', 'pharmacy_dispatch'].includes(paymentDomain)) {
      return badRequest('invalid_payment_domain')
    }
    if (!/^[A-Z]{3}$/.test(currency)) return badRequest('invalid_currency')
    if (!['percentage_bps', 'fixed_minor', 'disabled'].includes(commissionMode)) {
      return badRequest('invalid_commission_mode')
    }
    if (commissionMode === 'percentage_bps' && (!Number.isSafeInteger(rateBps) || rateBps <= 0 || rateBps > 10000)) {
      return badRequest('invalid_rate_bps')
    }
    if (commissionMode === 'fixed_minor' && (!Number.isSafeInteger(fixedMinor) || fixedMinor <= 0)) {
      return badRequest('invalid_fixed_minor')
    }
    if (reason.length < 8 || reason.length > 1000) {
      return badRequest('commercial_decision_reason_required')
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAstroAdminClient(locals.runtime?.env) as any
    const { data, error } = await db.rpc('admin_publish_commission_rule', {
      p_actor_id: auth.user.id,
      p_country_code: countryCode,
      p_payment_domain: paymentDomain,
      p_currency: currency,
      p_commission_mode: commissionMode,
      p_rate_bps: commissionMode === 'percentage_bps' ? rateBps : 0,
      p_fixed_minor: commissionMode === 'fixed_minor' ? fixedMinor : 0,
      p_recognition_event: recognitionEvent,
      p_reversal_policy: reversalPolicy,
      p_commercial_decision_reason: reason,
      p_commercial_decision_ref: ref,
      p_specialty: specialty,
      p_doctor_id: null,
    })

    if (error) {
      const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
      logger.error('[api/admin/finance/commissions] RPC failed', { error, details })
      return internalError('commission_rule_publish_failed', { details })
    }

    return jsonOk({ success: true, rule: data })
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/finance/commissions] POST failed', { error, details })
    return internalError('commission_rule_publish_failed', { details })
  }
}
