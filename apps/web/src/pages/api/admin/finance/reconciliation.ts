import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, forbidden, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { paymentReconciliationService } from '@/lib/payments/reconciliation.service'
import type { AttributionOriginType } from '@/lib/payments/reconciliation-state-machine'

export const prerender = false

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const VALID_ORIGINS: readonly AttributionOriginType[] = [
  'direct',
  'partner_qr',
  'pharmacy',
  'campaign',
  'doctor_referral',
]

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  }
  return diff === 0
}

function isScheduledJobAuthorized(
  request: Request,
  runtimeEnv?: Record<string, unknown>,
): boolean {
  const expectedSecret =
    (typeof runtimeEnv?.RECONCILIATION_CRON_SECRET === 'string'
      ? runtimeEnv.RECONCILIATION_CRON_SECRET
      : undefined) ?? getRuntimeEnvValue('RECONCILIATION_CRON_SECRET')
  if (!expectedSecret || expectedSecret.length < 16) return false
  const provided = request.headers.get('x-reconciliation-cron-secret')?.trim() ?? ''
  return provided.length > 0 && constantTimeEqual(provided, expectedSecret)
}

/**
 * End-to-end payment × attribution × settlement × ledger reconciliation API (Ref #1049).
 * Returns PII-free per-currency totals, SLA counts, duplicates prevented, and divergences.
 */
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin', 'organization_admin'], locals)
  if (!isAuthed(auth)) return auth

  try {
    const url = new URL(request.url)
    const rawHours = Number(url.searchParams.get('overdueHours') ?? '72')
    const overdueHours = Number.isSafeInteger(rawHours) && rawHours >= 1 && rawHours <= 720 ? rawHours : 72

    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const [report, runsRes] = await Promise.all([
      paymentReconciliationService.getReconciliationReport(admin, overdueHours),
      admin
        .from('payment_reconciliation_runs')
        .select(
          'id, run_source, status, checked_payments_count, duplicates_prevented_count, missing_attribution_count, overdue_settlement_count, ledger_mismatch_count, provider_mismatch_count, total_divergences_count, summary_by_currency, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(20),
    ])

    if (runsRes.error) throw runsRes.error

    const response = jsonOk({
      report,
      recentRuns: runsRes.data ?? [],
    })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/finance/reconciliation] GET failed', { error, details })
    return internalError('payment_reconciliation_report_failed', { details })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = locals.runtime?.env as Record<string, unknown> | undefined
  const isCron = isScheduledJobAuthorized(request, runtimeEnv)

  let actorId: string | null = null
  let actorRole: string | null = null

  if (!isCron) {
    const auth = await withAuthRole(request, ['admin', 'platform_admin', 'organization_admin'], locals)
    if (!isAuthed(auth)) return auth
    actorId = auth.user.id
    const { data: profile } = await auth.supabase
      .from('profiles')
      .select('role')
      .eq('user_id', auth.user.id)
      .maybeSingle()
    actorRole = profile?.role ?? null
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) {
      return forbidden('cross_origin_not_allowed')
    }
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body.action !== 'string') {
      return badRequest('invalid_reconciliation_request')
    }

    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient

    if (body.action === 'run_reconciliation') {
      const rawHours = Number(body.overdueHours ?? 72)
      const overdueHours = Number.isSafeInteger(rawHours) && rawHours >= 1 && rawHours <= 720 ? rawHours : 72
      const includeProviderCheck = body.includeProviderCheck === true

      // Web runtime only holds the Brazil (MLB/BRL) provider credential (ADR-0004).
      const brlToken = includeProviderCheck
        ? ((runtimeEnv?.MERCADOPAGO_ACCESS_TOKEN as string | undefined) ?? getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN'))
        : undefined

      const result = await paymentReconciliationService.runPeriodicReconciliation(admin, {
        runSource: isCron ? 'scheduled_job' : 'admin_manual',
        triggeredBy: actorId,
        overdueHours,
        providerTokens: includeProviderCheck ? { BRL: brlToken } : undefined,
      })

      return jsonOk(result)
    }

    if (body.action === 'correct_attribution') {
      if (isCron || !actorId || (actorRole !== 'admin' && actorRole !== 'platform_admin')) {
        return unauthorized('platform_admin_required_for_attribution_correction')
      }

      const attributionId = typeof body.attributionId === 'string' ? body.attributionId.trim() : ''
      const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
      const originType = typeof body.originType === 'string' ? body.originType.trim() : ''
      const partnerId = typeof body.partnerId === 'string' && UUID.test(body.partnerId.trim())
        ? body.partnerId.trim()
        : null
      const sourceCode = typeof body.sourceCode === 'string' ? body.sourceCode.trim() : null
      const campaignCode = typeof body.campaignCode === 'string' ? body.campaignCode.trim() : null

      if (!UUID.test(attributionId)) return badRequest('invalid_attribution_id')
      if (reason.length < 8) return badRequest('attribution_correction_reason_too_short')
      if (!VALID_ORIGINS.includes(originType as AttributionOriginType)) {
        return badRequest('invalid_attribution_origin_type')
      }

      const corrected = await paymentReconciliationService.correctLockedAttribution(admin, {
        attributionId,
        actorId,
        reason,
        originType: originType as AttributionOriginType,
        partnerId,
        sourceCode,
        campaignCode,
      })

      return jsonOk(corrected)
    }

    return badRequest('unsupported_reconciliation_action')
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/finance/reconciliation] POST failed', { error, details })
    return internalError('payment_reconciliation_action_failed', { details })
  }
}
