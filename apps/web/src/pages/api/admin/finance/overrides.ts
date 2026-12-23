import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers'
import { extractAdminAuditContext } from '@/lib/admin/audit-context'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  summarizeOverrideReport,
  type FinanceDataScope,
} from '@/lib/admin/finance-coherence'
import {
  loadManualOverrideRecords,
  loadOverridePolicies,
  parseFinanceQueryParams,
} from '@/lib/admin/finance-queries'
import { computeAdminPeriodRange } from '@/lib/admin/operator-context'

export const prerender = false

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const url = new URL(request.url)
    const parsed = parseFinanceQueryParams(url)
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient

    const [overridesBundle, policies] = await Promise.all([
      loadManualOverrideRecords(admin),
      loadOverridePolicies(admin),
    ])

    const periodRange = computeAdminPeriodRange({
      preset: parsed.period,
      timeZone: parsed.timeZone,
      fromDate: parsed.fromDate,
      toDate: parsed.toDate,
    })

    const filteredByCriteria = overridesBundle.records.filter((item) => {
      if (periodRange.startMs !== null || periodRange.endMs !== null) {
        const ts = Date.parse(item.createdAt)
        if (!Number.isFinite(ts)) return false
        if (periodRange.startMs !== null && ts < periodRange.startMs) return false
        if (periodRange.endMs !== null && ts >= periodRange.endMs) return false
      }
      if (parsed.country !== 'ALL' && item.countryCode !== parsed.country) return false
      if (parsed.currency !== 'ALL' && item.currency.toUpperCase() !== parsed.currency) return false
      if (parsed.search) {
        const lower = parsed.search.toLowerCase()
        const hay = [
          item.id,
          item.targetId,
          item.reason,
          item.evidenceReference,
          item.requestedByName ?? item.requestedBy,
          item.reasonCategory,
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(lower)) return false
      }
      return true
    })

    const { items, report } = summarizeOverrideReport(filteredByCriteria, {
      dataScope: parsed.dataScope as FinanceDataScope,
    })

    const response = jsonOk({
      source: overridesBundle.source,
      items,
      report,
      policies,
      periodWindow: periodRange,
      dataScope: parsed.dataScope,
    })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/finance/overrides] GET failed', { error, details })
    return internalError('manual_overrides_report_unavailable', { details })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals)
  if (!isAuthed(auth)) return auth

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || body.action !== 'update_policy') {
      return badRequest('unsupported_override_action')
    }

    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : ''
    const thresholdMinor = Number(body.dualApprovalThresholdMinor)
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''

    if (!/^[A-Z]{3}$/.test(currency)) return badRequest('invalid_currency')
    if (!Number.isSafeInteger(thresholdMinor) || thresholdMinor < 0) {
      return badRequest('invalid_dual_approval_threshold')
    }
    if (reason.length < 8 || reason.length > 500) {
      return badRequest('policy_update_reason_required')
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAstroAdminClient(locals.runtime?.env) as any
    const { data, error } = await db
      .from('financial_override_policies')
      .upsert(
        {
          currency,
          dual_approval_threshold_minor: thresholdMinor,
          allowed_roles: ['admin', 'platform_admin'],
          updated_by: auth.user.id,
          updated_at: new Date().toISOString(),
          reason,
        },
        { onConflict: 'currency' },
      )
      .select('currency, dual_approval_threshold_minor, allowed_roles, updated_at, reason')
      .single()

    if (error) {
      const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
      logger.error('[api/admin/finance/overrides] policy upsert failed', { error, details })
      return internalError('override_policy_update_failed', { details })
    }

    const auditContext = extractAdminAuditContext(request, locals)
    await db.from('audit_logs').insert({
      user_id: auth.user.id,
      action: 'financial_override_policy_updated',
      resource_type: 'financial_override_policies',
      resource_id: auth.user.id,
      metadata: {
        ...auditContext,
        currency,
        dual_approval_threshold_minor: thresholdMinor,
        reason,
      },
    })

    return jsonOk({ success: true, policy: data })
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/finance/overrides] POST failed', { error, details })
    return internalError('override_policy_update_failed', { details })
  }
}
