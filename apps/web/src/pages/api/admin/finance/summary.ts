import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import type { QaScopeFilter } from '@/lib/admin/country-qa-governance'
import {
  getMetricDefinitions,
  resolveActiveCommissionRule,
} from '@/lib/admin/finance-coherence'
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
): Promise<{ ok: boolean; userId?: string; role?: string }> {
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
      return { ok: true, userId, role: profile.role }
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

  return { ok: true, userId: data.user.id, role: profile.role }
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
    const locale = locals.locale === 'pt' ? 'pt' : 'es'

    const { summary, commissionRules, commissionRulesSource } =
      await loadUnifiedFinanceDataset(admin as unknown as SupabaseClient, {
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

    const activeRulesSummary = [
      resolveActiveCommissionRule(commissionRules, { paymentDomain: 'appointment', countryCode: 'AR' }),
      resolveActiveCommissionRule(commissionRules, { paymentDomain: 'appointment', countryCode: 'BR' }),
      resolveActiveCommissionRule(commissionRules, { paymentDomain: 'pharmacy_dispatch', countryCode: 'AR' }),
      resolveActiveCommissionRule(commissionRules, { paymentDomain: 'pharmacy_dispatch', countryCode: 'BR' }),
    ].filter((r): r is NonNullable<typeof r> => r !== null)

    const totalPlatformAndPartnerFees = Object.values(summary.byCurrency).reduce(
      (sum, row) => sum + row.platformFees + row.partnerCommissions,
      0,
    )

    const zeroCommissionExplanation =
      totalPlatformAndPartnerFees === 0
        ? {
            isZero: true,
            es:
              summary.counts.byDomain.appointment === 0 && summary.counts.byDomain.pharmacy_dispatch > 0
                ? 'Las comisiones de plataforma están en 0 porque los registros visibles pertenecen a Farmacia Express, donde la comisión porcentual de plataforma está desactivada por decisión comercial (tarifario fijo por país; solo devenga comisión de canal en primera adquisición referida).'
                : 'Sin comisiones devengadas en el filtro/período seleccionado (pagos pendientes, reembolsados o excluidos como QA/pruebas).',
            pt:
              summary.counts.byDomain.appointment === 0 && summary.counts.byDomain.pharmacy_dispatch > 0
                ? 'As comissões da plataforma estão em 0 porque os registros visíveis pertencem à Farmácia Express, onde a comissão percentual da plataforma está desativada por decisão comercial (tarifário fixo por país; gera comissão de canal apenas na primeira aquisição indicada).'
                : 'Sem comissões reconhecidas no filtro/período selecionado (pagamentos pendentes, estornados ou excluídos como QA/teste).',
          }
        : { isZero: false, es: null, pt: null }

    const response = jsonOk({
      success: true,
      summary: {
        byCurrency: summary.byCurrency,
        counts: summary.counts,
        periodWindow: summary.periodWindow,
        dataScope: summary.dataScope,
        qaScope,
        qaIncluded: qaScope !== 'real_only',
        qaExcludedPayments: summary.counts.qaExcludedRecords,
        countryFilter: parsed.country,
        ledgerReconciled: summary.ledgerReconciled,
        ledgerUnreconciledCount: summary.ledgerUnreconciledCount,
        amountsReconciledWithProvider: false,
        source: 'unified_appointment_pharmacy_ledger',
        filtersApplied: parsed,
        metricDefinitions: getMetricDefinitions(locale),
        commissionPolicy: {
          source: commissionRulesSource,
          activeRules: activeRulesSummary,
          zeroCommissionExplanation,
        },
      },
    })
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('X-Autamedica-Qa-Scope', qaScope)
    response.headers.set('X-Autamedica-Qa-Excluded', String(summary.counts.qaExcludedRecords))
    return response
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    logger.error('[api/admin/finance/summary] GET failed', { err, details })
    return internalError('failed to load financial summary', { details })
  }
}
