import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fetchApi } from '@/lib/api-client'
import type { QaScopeFilter } from '@/lib/admin/country-qa-governance'
import { ManualReceiptsIntake } from '@/components/admin/ManualReceiptsIntake'
import { PspAuditCard } from '@/components/admin/PspAuditCard'
import { AttendanceQualityCard } from '@/components/admin/AttendanceQualityCard'
import { PaymentGovernancePanel } from '@/components/admin/PaymentGovernancePanel'
import { AIGovernanceWorkbench } from '@/components/admin/AIGovernanceWorkbench'
import { PharmacyAcrylicQrManager } from '@/components/admin/PharmacyAcrylicQrManager'
import { JordanReconciliationPanel } from '@/components/admin/JordanReconciliationPanel'
import { AdminTimestamp } from '@/components/admin/AdminTimestamp'
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences'
import { buildAdminContextHeaders } from '@/lib/admin/admin-fetch'
import {
  buildAdminCsv,
  normalizeAdminPeriodPreset,
  syncAdminUrlParams,
  type AdminPeriodPreset,
} from '@/lib/admin/operator-context'
import type {
  CommissionMode,
  CommissionRule,
  CurrencyFinanceTotals,
  FinanceCountryFilter,
  FinanceDataScope,
  FinanceRecordType,
  ManualOverrideRecord,
  OverridePatternReport,
  OverridePolicy,
} from '@/lib/admin/finance-coherence'
import type { Locale } from '@/i18n/index'
import { getDateKeyInTimeZone } from '@/i18n/patient-localization'

type FinanceTab = 'reconcile' | 'payouts' | 'disputes' | 'commissions' | 'overrides'

type SummaryData = {
  byCurrency: Record<string, CurrencyFinanceTotals>
  counts?: {
    totalObservedRecords: number
    productionRecords: number
    qaExcludedRecords: number
    visibleRecords: number
    manualOverrideRecords: number
    byDomain: Record<'appointment' | 'pharmacy_dispatch', number>
    byType: Record<string, number>
    byStatus: Record<string, number>
    byCountry: Record<'AR' | 'BR' | 'UNKNOWN', number>
  }
  qaScope?: QaScopeFilter
  qaIncluded?: boolean
  qaExcludedPayments?: number
  countryFilter?: string
  ledgerReconciled?: boolean
  ledgerUnreconciledCount?: number
  amountsReconciledWithProvider: false
  source: string
  metricDefinitions?: {
    grossApproved: string
    commissions: string
    pendingPayouts: string
    paidPayouts: string
  }
  commissionPolicy?: {
    source: string
    activeRules: CommissionRule[]
    zeroCommissionExplanation: {
      isZero: boolean
      es: string | null
      pt: string | null
    }
  }
}

type Transaction = {
  id: string
  appointmentId: string
  dispatchRequestId?: string | null
  domain?: 'appointment' | 'pharmacy_dispatch'
  recordType?: FinanceRecordType
  country?: 'AR' | 'BR' | 'UNKNOWN'
  isQa?: boolean
  qaSignal?: string | null
  grossAmount: number
  currency: string
  status: string
  provider: string
  providerPaymentId: string
  providerStatus: string | null
  providerStatusDetail: string | null
  paidAt: string | null
  createdAt: string
  patient: {
    id: string
    name: string
    email: string
  }
  doctor: {
    id: string
    name: string
    email: string
    cbu: string | null
    alias: string | null
  }
  earning: {
    id: string
    netAmount: number
    platformFee: number
    partnerCommission?: number
    processorFee: number
    status: string
    paidAt: string | null
  } | null
  hasManualOverride?: boolean
  manualOverrideReason?: string | null
  manualOverrideEvidenceRef?: string | null
  commissionRuleVersion?: number | null
  commissionExplanationEs?: string
  commissionExplanationPt?: string
  isTestData?: boolean
  reconciledWithLedger?: boolean
  metadata?: Record<string, unknown> | null
}

type CommissionsApiPayload = {
  rulesSource: string
  activeRules: CommissionRule[]
  historicalRules: CommissionRule[]
  byCurrency: Record<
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
  perConsultation: Array<{
    id: string
    domain: 'appointment' | 'pharmacy_dispatch'
    originId: string
    country: string
    currency: string
    status: string
    createdAt: string
    doctorName: string
    patientName: string
    grossAmountMinor: number
    platformCommissionMinor: number
    partnerCommissionMinor: number
    processorFeeMinor: number
    doctorNetMinor: number
    ruleVersion: number | null
    explanationEs: string
    explanationPt: string
    isTestData: boolean
  }>
}

type OverridesApiPayload = {
  source: string
  items: ManualOverrideRecord[]
  report: OverridePatternReport
  policies: Record<string, OverridePolicy>
}

function readInitialTab(): FinanceTab {
  if (typeof window === 'undefined') return 'reconcile'
  const raw = new URLSearchParams(window.location.search).get('tab')
  if (
    raw === 'payouts' ||
    raw === 'disputes' ||
    raw === 'commissions' ||
    raw === 'overrides'
  ) {
    return raw
  }
  return 'reconcile'
}

export interface FinanceAdminDashboardProps {
  initialLocale?: Locale;
}

export function FinanceAdminDashboard({ initialLocale }: FinanceAdminDashboardProps = {}) {
  const {
    prefs,
    locale,
    timeZone,
    timeZoneTag,
    defaultCountry,
    dict,
    isPt,
    formatCurrencyMinor,
    formatDateTime,
    translateStatus,
    translateError,
  } = useAdminPreferences({ initialLocale })
  const copy = dict.admin.finance
  const qaCopy = dict.admin.countryQa

  const [activeTab, setActiveTab] = useState<FinanceTab>(() => readInitialTab())
  const [summary, setSummary] = useState<SummaryData | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [commissionsData, setCommissionsData] = useState<CommissionsApiPayload | null>(null)
  const [overridesData, setOverridesData] = useState<OverridesApiPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [showDefinitions, setShowDefinitions] = useState(false)

  // Global Finance Filters (URL-synced)
  const [period, setPeriod] = useState<AdminPeriodPreset>(() =>
    typeof window !== 'undefined'
      ? normalizeAdminPeriodPreset(new URLSearchParams(window.location.search).get('period'), 'all')
      : 'all',
  )
  const [countryFilter, setCountryFilter] = useState<FinanceCountryFilter>(() => {
    if (typeof window !== 'undefined') {
      const c = (new URLSearchParams(window.location.search).get('country') ?? '').toUpperCase()
      if (c === 'AR' || c === 'BR' || c === 'UNKNOWN') return c
    }
    return defaultCountry === 'AR' || defaultCountry === 'BR' ? defaultCountry : 'ALL'
  })
  const [currencyFilter, setCurrencyFilter] = useState<string>(() =>
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('currency') ?? 'ALL').toUpperCase()
      : 'ALL',
  )
  const [typeFilter, setTypeFilter] = useState<FinanceRecordType | 'ALL'>('ALL')
  const [statusFilter, setStatusFilter] = useState(() =>
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('status') ?? '')
      : '',
  )
  const [searchQuery, setSearchQuery] = useState(() =>
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('q') ?? '')
      : '',
  )
  const [dataScope, setDataScope] = useState<FinanceDataScope>(() => {
    if (typeof window === 'undefined') return 'production'
    const params = new URLSearchParams(window.location.search)
    const raw = (params.get('dataScope') ?? params.get('qaScope') ?? '').toLowerCase()
    if (raw === 'qa_only' || raw === 'all') return raw
    return 'production'
  })

  // Payout action state
  const [selectedPayout, setSelectedPayout] = useState<Transaction | null>(null)
  const [paymentReference, setPaymentReference] = useState('')
  const [payoutLoading, setPayoutLoading] = useState(false)
  const [payoutSuccess, setPayoutSuccess] = useState<string | null>(null)
  const [payoutError, setPayoutError] = useState<string | null>(null)

  // Refund action state
  const [selectedRefund, setSelectedRefund] = useState<Transaction | null>(null)
  const [refundReason, setRefundReason] = useState('')
  const [refundLoading, setRefundLoading] = useState(false)
  const [refundSuccess, setRefundSuccess] = useState<string | null>(null)
  const [refundError, setRefundError] = useState<string | null>(null)

  // New commission rule publisher state
  const [ruleCountry, setRuleCountry] = useState<'AR' | 'BR'>('BR')
  const [ruleDomain, setRuleDomain] = useState<'appointment' | 'pharmacy_dispatch'>('appointment')
  const [ruleMode, setRuleMode] = useState<CommissionMode>('percentage_bps')
  const [ruleRatePct, setRuleRatePct] = useState('18.00')
  const [ruleFixedMajor, setRuleFixedMajor] = useState('0.00')
  const [ruleReason, setRuleReason] = useState('')
  const [ruleRef, setRuleRef] = useState('')
  const [ruleBusy, setRuleBusy] = useState(false)
  const [ruleNotice, setRuleNotice] = useState('')

  // Override policy threshold editor state
  const [policyCurrency, setPolicyCurrency] = useState<'BRL' | 'ARS' | 'USD'>('BRL')
  const [policyThresholdMajor, setPolicyThresholdMajor] = useState('200.00')
  const [policyReason, setPolicyReason] = useState('')
  const [policyBusy, setPolicyBusy] = useState(false)
  const [policyNotice, setPolicyNotice] = useState('')

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const isDev =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')

  useEffect(() => {
    syncAdminUrlParams(
      {
        tab: activeTab === 'reconcile' ? null : activeTab,
        period: period === 'all' ? null : period,
        country: countryFilter === 'ALL' ? null : countryFilter,
        currency: currencyFilter === 'ALL' ? null : currencyFilter,
        status: statusFilter || null,
        q: searchQuery.trim() || null,
        dataScope: dataScope === 'production' ? null : dataScope,
        tz: timeZone,
      },
      { replace: true },
    )
  }, [activeTab, period, countryFilter, currencyFilter, statusFilter, searchQuery, dataScope, timeZone])

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search)
      setActiveTab(readInitialTab())
      setPeriod(normalizeAdminPeriodPreset(params.get('period'), 'all'))
      const rawCountry = (params.get('country') ?? '').toUpperCase()
      setCountryFilter(
        rawCountry === 'AR' || rawCountry === 'BR' || rawCountry === 'UNKNOWN'
          ? rawCountry
          : 'ALL',
      )
      setCurrencyFilter((params.get('currency') ?? 'ALL').toUpperCase())
      const rawScope = (params.get('dataScope') ?? params.get('qaScope') ?? '').toLowerCase()
      setDataScope(rawScope === 'qa_only' || rawScope === 'all' ? rawScope : 'production')
      setStatusFilter(params.get('status') ?? '')
      setSearchQuery(params.get('q') ?? '')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const qaScope: QaScopeFilter = dataScope === 'production' ? 'real_only' : dataScope

  const buildFilterQueryString = useCallback(() => {
    const qs = new URLSearchParams()
    qs.set('period', period)
    qs.set('tz', timeZone)
    qs.set('country', countryFilter)
    qs.set('currency', currencyFilter)
    qs.set('type', typeFilter)
    qs.set('dataScope', dataScope)
    qs.set('qaScope', qaScope)
    if (statusFilter) qs.set('status', statusFilter)
    if (searchQuery.trim()) qs.set('q', searchQuery.trim())
    if (isDev) qs.set('dev_admin', '1')
    return qs.toString()
  }, [period, timeZone, countryFilter, currencyFilter, typeFilter, dataScope, qaScope, statusFilter, searchQuery, isDev])

  const fetchData = useCallback(async () => {
    setLoading(true)
    setFetchError(null)
    try {
      const qs = buildFilterQueryString()
      const [sumRes, txData, commRes, ovRes] = await Promise.all([
        fetchApi<{ success: boolean; summary: SummaryData }>(`/api/admin/finance/summary?${qs}`),
        fetchApi<Transaction[]>(`/api/admin/finance/transactions?${qs}`),
        fetchApi<CommissionsApiPayload>(`/api/admin/finance/commissions?${qs}`).catch(() => null),
        fetchApi<OverridesApiPayload>(`/api/admin/finance/overrides?${qs}`).catch(() => null),
      ])
      if (sumRes?.summary) setSummary(sumRes.summary)
      if (Array.isArray(txData)) setTransactions(txData)
      if (commRes) setCommissionsData(commRes)
      if (ovRes) setOverridesData(ovRes)
    } catch (err) {
      setFetchError(
        translateError(
          err,
          isPt
            ? 'Não foi possível carregar os dados financeiros.'
            : 'No se pudieron cargar los datos financieros.',
        ),
      )
    } finally {
      setLoading(false)
    }
  }, [buildFilterQueryString, isPt, translateError])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const getChargeStatusLabel = (transaction: Transaction): string => {
    if (transaction.status === 'approved' && transaction.providerStatus === 'in_mediation') {
      return translateStatus('in_mediation')
    }
    return translateStatus(transaction.status)
  }

  const getChargeStatusClassName = (transaction: Transaction): string => {
    if (transaction.status === 'approved' && transaction.providerStatus === 'in_mediation') {
      return 'bg-sky-100 text-[#0284C7] border border-sky-300'
    }
    if (transaction.status === 'approved') {
      return 'bg-sky-50 text-[#0284C7] border border-sky-200'
    }
    if (transaction.status === 'refunded' || transaction.status === 'charged_back') {
      return 'bg-rose-50 text-rose-700 border border-rose-200'
    }
    if (transaction.status === 'pending' || transaction.status === 'pending_payment') {
      return 'bg-slate-100 text-slate-700 border border-slate-300'
    }
    return 'bg-slate-50 text-slate-600 border border-slate-200'
  }

  const getRecordTypeLabel = (recordType?: FinanceRecordType): string => {
    if (recordType === 'consultation_payment') return isPt ? 'Consulta paga' : 'Consulta pagada'
    if (recordType === 'pharmacy_dispatch_payment') return isPt ? 'Farmácia Express' : 'Farmacia Express'
    if (recordType === 'refund') return isPt ? 'Estorno' : 'Reembolso'
    if (recordType === 'adjustment') return isPt ? 'Ajuste / Override' : 'Ajuste / Override'
    if (recordType === 'commission') return isPt ? 'Comissão' : 'Comisión'
    return isPt ? 'Registro' : 'Registro'
  }

  const handleExportServerCsv = () => {
    const params = new URLSearchParams(buildFilterQueryString())
    params.set('format', 'csv')
    window.open(`/api/admin/finance/transactions?${params.toString()}`, '_blank', 'noopener')
  }

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  }

  const handlePayoutSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedPayout?.earning) return

    setPayoutLoading(true)
    setPayoutError(null)
    setPayoutSuccess(null)

    try {
      await fetchApi<{ success: boolean; message: string }>(
        `/api/admin/finance/payouts${isDev ? '?dev_admin=1' : ''}`,
        {
          method: 'POST',
          body: {
            earningId: selectedPayout.earning.id,
            paymentReference,
          },
        },
      )

      setPayoutSuccess(
        isPt ? 'Repasse registrado com sucesso.' : 'Liquidación registrada con éxito.',
      )
      setPaymentReference('')
      setTimeout(() => {
        setSelectedPayout(null)
        setPayoutSuccess(null)
        void fetchData()
      }, 1500)
    } catch (err: unknown) {
      setPayoutError(
        translateError(
          err,
          isPt ? 'Erro ao processar o repasse.' : 'Error al procesar la liquidación.',
        ),
      )
    } finally {
      setPayoutLoading(false)
    }
  }

  const handleRefundSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedRefund) return

    setRefundLoading(true)
    setRefundError(null)
    setRefundSuccess(null)

    try {
      await fetchApi<{ success: boolean; message: string }>(
        `/api/admin/finance/refunds${isDev ? '?dev_admin=1' : ''}`,
        {
          method: 'POST',
          body: {
            paymentId: selectedRefund.id,
            reason: refundReason,
          },
        },
      )

      setRefundSuccess(
        isPt
          ? 'Reembolso efetuado e comissão/repasse revertidos por lançamento compensatório.'
          : 'Reembolso efectuado y comisión/honorario revertidos mediante asiento compensatorio.',
      )
      setRefundReason('')
      setTimeout(() => {
        setSelectedRefund(null)
        setRefundSuccess(null)
        void fetchData()
      }, 1500)
    } catch (err: unknown) {
      setRefundError(
        translateError(
          err,
          isPt ? 'Erro ao efetuar o reembolso.' : 'Error al efectuar el reembolso.',
        ),
      )
    } finally {
      setRefundLoading(false)
    }
  }

  const handlePublishRule = async (e: FormEvent) => {
    e.preventDefault()
    setRuleBusy(true)
    setRuleNotice('')
    setFetchError(null)
    try {
      const currency = ruleCountry === 'BR' ? 'BRL' : 'ARS'
      const rateBps =
        ruleMode === 'percentage_bps' ? Math.round(Number(ruleRatePct) * 100) : 0
      const fixedMinor =
        ruleMode === 'fixed_minor' ? Math.round(Number(ruleFixedMajor) * 100) : 0

      const res = await fetch('/api/admin/finance/commissions', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone }),
        },
        body: JSON.stringify({
          countryCode: ruleCountry,
          paymentDomain: ruleDomain,
          currency,
          commissionMode: ruleMode,
          rateBps,
          fixedMinor,
          commercialDecisionReason: ruleReason.trim(),
          commercialDecisionRef: ruleRef.trim() || null,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message ?? json?.error ?? `HTTP ${res.status}`)
      }
      setRuleNotice(
        isPt
          ? 'Nova versão da regra de comissão publicada sem alterar lançamentos históricos.'
          : 'Nueva versión de la regla de comisión publicada sin modificar asientos históricos.',
      )
      setRuleReason('')
      setRuleRef('')
      await fetchData()
    } catch (err) {
      setFetchError(translateError(err))
    } finally {
      setRuleBusy(false)
    }
  }

  const handleUpdateOverridePolicy = async (e: FormEvent) => {
    e.preventDefault()
    setPolicyBusy(true)
    setPolicyNotice('')
    setFetchError(null)
    try {
      const thresholdMinor = Math.round(Number(policyThresholdMajor) * 100)
      const res = await fetch('/api/admin/finance/overrides', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone }),
        },
        body: JSON.stringify({
          action: 'update_policy',
          currency: policyCurrency,
          dualApprovalThresholdMinor: thresholdMinor,
          reason: policyReason.trim(),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message ?? json?.error ?? `HTTP ${res.status}`)
      }
      setPolicyNotice(
        isPt
          ? `Limite de dupla aprovação para ${policyCurrency} atualizado e auditado.`
          : `Límite de doble aprobación para ${policyCurrency} actualizado y auditado.`,
      )
      setPolicyReason('')
      await fetchData()
    } catch (err) {
      setFetchError(translateError(err))
    } finally {
      setPolicyBusy(false)
    }
  }

  const formatMoney = (amount: number, currency: string = 'ARS') =>
    formatCurrencyMinor(amount, currency)

  const handleExportCsv = () => {
    const todayYmd = getDateKeyInTimeZone(new Date(), timeZone)
    const csv = buildAdminCsv({
      reportTitle: `${copy.heading} (${period} · ${countryFilter} · ${currencyFilter} · ${dataScope})`,
      prefs,
      headers: isPt
        ? [
            'ID',
            'Tipo',
            'País',
            'Moeda',
            'Data',
            'Paciente',
            'Médico',
            'Valor Bruto',
            'Comissão Plataforma',
            'Comissão Canal',
            'Líquido Médico',
            'Estado',
            'Override',
            'QA',
          ]
        : [
            'ID',
            'Tipo',
            'País',
            'Moneda',
            'Fecha',
            'Paciente',
            'Médico',
            'Cobro Bruto',
            'Comisión Plataforma',
            'Comisión Canal',
            'Neto Médico',
            'Estado',
            'Override',
            'QA',
          ],
      rows: transactions.map((t) => [
        t.id,
        getRecordTypeLabel(t.recordType),
        t.country ?? 'UNKNOWN',
        t.currency,
        formatDateTime(t.createdAt),
        t.patient.name,
        t.doctor.name,
        formatMoney(t.grossAmount, t.currency),
        formatMoney(t.earning?.platformFee ?? 0, t.currency),
        formatMoney(t.earning?.partnerCommission ?? 0, t.currency),
        formatMoney(t.earning?.netAmount ?? 0, t.currency),
        getChargeStatusLabel(t),
        t.hasManualOverride ? 'YES' : 'NO',
        t.isTestData ? 'QA' : 'PROD',
      ]),
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `autamedica-finance-${countryFilter.toLowerCase()}-${dataScope}-${todayYmd}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const moneyByCurrency = (field: 'grossApproved' | 'commissions' | 'pendingPayouts' | 'paidPayouts') => {
    if (!summary) return isPt ? 'Sem dados' : 'Sin datos'
    const rows = Object.entries(summary.byCurrency).sort(([a], [b]) => a.localeCompare(b))
    if (!rows.length) return isPt ? 'Sem registros' : 'Sin registros'
    return rows.map(([currency, values]) => {
      const minor =
        field === 'commissions'
          ? values.platformFees + values.partnerCommissions
          : values[field]
      return (
        <span key={currency} className="block tabular-nums">
          {formatMoney(minor, currency)}{' '}
          <span className="text-xs font-medium text-slate-500">({currency})</span>
        </span>
      )
    })
  }

  const pendingPayouts = transactions.filter(
    (t) =>
      t.status === 'approved' &&
      (t.earning?.status === 'pending' || t.earning?.status === 'failed'),
  )
  const zeroComm = summary?.commissionPolicy?.zeroCommissionExplanation
  const counts = summary?.counts

  return (
    <div className="space-y-8">
      {fetchError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {fetchError}
        </div>
      )}

      {/* Global Finance Context & Filter Bar (always visible: period, country, currency, scope, TZ) */}
      <section className="rounded-xl border border-sky-200 bg-white p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-sky-50 border border-sky-200 px-3 py-1 font-semibold text-[#0284C7]">
              {copy.periodLabel}: {period.toUpperCase()}
            </span>
            <span className="rounded-full bg-sky-50 border border-sky-200 px-3 py-1 font-semibold text-[#0284C7]">
              {isPt ? 'País' : 'País'}: {countryFilter}
            </span>
            <span className="rounded-full bg-sky-50 border border-sky-200 px-3 py-1 font-semibold text-[#0284C7]">
              {isPt ? 'Moeda' : 'Moneda'}: {currencyFilter}
            </span>
            <span className="rounded-full bg-slate-100 border border-slate-200 px-3 py-1 font-medium text-slate-700">
              {timeZoneTag}
            </span>
            {summary?.ledgerReconciled !== undefined && (
              <span
                className={`rounded-full px-3 py-1 font-semibold ${
                  summary.ledgerReconciled
                    ? 'bg-sky-50 text-[#0284C7] border border-sky-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {summary.ledgerReconciled ? copy.reconciledBadge : copy.unreconciledBadge}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDefinitions((v) => !v)}
              className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
            >
              {copy.definitionToggle}
            </button>
            <button
              type="button"
              disabled={transactions.length === 0}
              onClick={handleExportCsv}
              className="rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
            >
              {copy.exportCsv}
            </button>
            <button
              type="button"
              onClick={handleExportServerCsv}
              className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100"
            >
              {qaCopy.exportCsvButton}
            </button>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <select
            aria-label={copy.periodLabel}
            value={period}
            onChange={(e) => setPeriod(e.target.value as AdminPeriodPreset)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="all">{copy.periodAll}</option>
            <option value="today">{copy.periodToday}</option>
            <option value="7d">{copy.period7d}</option>
            <option value="30d">{copy.period30d}</option>
            <option value="90d">{copy.period90d}</option>
          </select>

          <select
            aria-label={isPt ? 'País' : 'País'}
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value as FinanceCountryFilter)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="ALL">{copy.allCountries}</option>
            <option value="BR">Brasil (BR)</option>
            <option value="AR">Argentina (AR)</option>
            <option value="UNKNOWN">{isPt ? 'Sem país' : 'Sin país'}</option>
          </select>

          <select
            aria-label={isPt ? 'Moeda' : 'Moneda'}
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="ALL">{copy.allCurrencies}</option>
            <option value="BRL">BRL (R$)</option>
            <option value="ARS">ARS ($)</option>
            <option value="USD">USD (US$)</option>
          </select>

          <select
            aria-label={isPt ? 'Tipo' : 'Tipo'}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as FinanceRecordType | 'ALL')}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="ALL">{copy.allTypes}</option>
            <option value="consultation_payment">{isPt ? 'Consulta paga' : 'Consulta pagada'}</option>
            <option value="pharmacy_dispatch_payment">{isPt ? 'Farmácia Express' : 'Farmacia Express'}</option>
            <option value="refund">{isPt ? 'Estorno' : 'Reembolso'}</option>
            <option value="adjustment">{isPt ? 'Ajuste / Override' : 'Ajuste / Override'}</option>
          </select>

          <select
            aria-label={isPt ? 'Escopo de dados' : 'Alcance de datos'}
            value={dataScope}
            onChange={(e) => setDataScope(e.target.value as FinanceDataScope)}
            className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-2 text-xs font-semibold text-[#0284C7]"
          >
            <option value="production">{copy.dataScopeProduction}</option>
            <option value="qa_only">{copy.dataScopeQaOnly}</option>
            <option value="all">{copy.dataScopeAll}</option>
          </select>

          <input
            type="text"
            placeholder={copy.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
          />
        </div>

        {/* Reconciliation count transparency bar */}
        {counts && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span>
              <strong>{counts.visibleRecords}</strong> {isPt ? 'registros exibidos' : 'registros mostrados'}
              {' · '}
              {isPt ? 'Consultas:' : 'Consultas:'} <strong>{counts.byDomain.appointment}</strong>
              {' · '}
              {isPt ? 'Farmácia Express:' : 'Farmacia Express:'}{' '}
              <strong>{counts.byDomain.pharmacy_dispatch}</strong>
              {' · '}
              Manual overrides: <strong>{counts.manualOverrideRecords}</strong>
            </span>
            {counts.qaExcludedRecords > 0 && dataScope === 'production' && (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-semibold text-[#0284C7]">
                {counts.qaExcludedRecords} {copy.qaExcludedBanner}
              </span>
            )}
          </div>
        )}

        {dataScope !== 'production' && (
          <div role="status" className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
            <p className="font-semibold text-sky-900">{qaCopy.qaIncludedBannerTitle}</p>
            <p className="mt-0.5 text-xs text-sky-800">{qaCopy.qaIncludedBannerBody}</p>
          </div>
        )}

        {showDefinitions && summary?.metricDefinitions && (
          <dl className="grid gap-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="font-semibold text-[#0284C7]">{copy.kpiGrossTitle}</dt>
              <dd className="mt-1 text-slate-700">{summary.metricDefinitions.grossApproved}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[#0284C7]">{copy.kpiCommissionsTitle}</dt>
              <dd className="mt-1 text-slate-700">{summary.metricDefinitions.commissions}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[#0284C7]">{copy.kpiPendingPayoutsTitle}</dt>
              <dd className="mt-1 text-slate-700">{summary.metricDefinitions.pendingPayouts}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[#0284C7]">{copy.kpiPaidPayoutsTitle}</dt>
              <dd className="mt-1 text-slate-700">{summary.metricDefinitions.paidPayouts}</dd>
            </div>
          </dl>
        )}
      </section>

      {/* Per-Currency KPI Cards (strictly separated by ISO currency; white + sky blue palette) */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-4">
        <div className="rounded-xl border border-sky-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0284C7]">
            {copy.kpiGrossTitle}
          </p>
          <div className="mt-2 text-2xl font-bold text-slate-950">
            {moneyByCurrency('grossApproved')}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {isPt
              ? 'Nunca soma moedas diferentes · estados registrados no banco'
              : 'Nunca suma monedas distintas · estados registrados en base'}
          </p>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0284C7]">
            {copy.kpiCommissionsTitle}
          </p>
          <div className="mt-2 text-2xl font-bold text-slate-950">
            {moneyByCurrency('commissions')}
          </div>
          <p className="mt-2 text-xs text-slate-600">
            {zeroComm?.isZero
              ? isPt
                ? 'Zero configurado — ver justificativa abaixo'
                : 'Cero configurado — ver explicación debajo'
              : isPt
                ? 'Regra versionada aplicada por consulta'
                : 'Regla versionada aplicada por consulta'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            {copy.kpiPendingPayoutsTitle}
          </p>
          <div className="mt-2 text-2xl font-bold text-slate-950">
            {moneyByCurrency('pendingPayouts')}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {pendingPayouts.length}{' '}
            {isPt ? 'repasses pendentes de transferência' : 'liquidaciones pendientes de transferir'}
          </p>
        </div>

        <div className="rounded-xl border border-sky-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0284C7]">
            {copy.kpiPaidPayoutsTitle}
          </p>
          <div className="mt-2 text-2xl font-bold text-slate-950">
            {moneyByCurrency('paidPayouts')}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {isPt
              ? 'Transferências registradas com comprovante'
              : 'Transferencias registradas con comprobante'}
          </p>
        </div>
      </div>

      {/* Explicit Zero-Commission Commercial Explanation (never a mysterious 0) */}
      {zeroComm?.isZero && (
        <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 text-xs text-slate-800">
          <strong className="text-[#0284C7]">
            {isPt ? 'Por que as comissões aparecem em 0?' : '¿Por qué las comisiones figuran en 0?'}
          </strong>{' '}
          {isPt ? zeroComm.pt : zeroComm.es}
        </div>
      )}

      {/* Strict multi-currency non-reconciliation notice */}
      <p className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 text-xs text-slate-700">
        {isPt
          ? 'Saldos separados estritamente por moeda ISO (ARS, BRL, USD). Registros aprovados no banco não substituem conciliação bancária; dados de QA/teste permanecem excluídos no modo Produção.'
          : 'Saldos separados estrictamente por moneda ISO (ARS, BRL, USD). Los registros aprobados en base no sustituyen conciliación bancaria; los datos QA/prueba permanecen excluidos en modo Producción.'}
      </p>

      {/* Main Finance Workspace Tabs */}
      <div className="border-b border-slate-200">
        <nav className="flex flex-wrap gap-6 text-sm font-medium">
          {(
            [
              ['reconcile', copy.tabReconcile, transactions.length],
              ['payouts', copy.tabPayouts, pendingPayouts.length],
              [
                'disputes',
                copy.tabDisputes,
                transactions.filter((t) => t.status === 'refunded' || t.status === 'charged_back')
                  .length,
              ],
              ['commissions', copy.tabCommissions, commissionsData?.activeRules.length ?? 0],
              ['overrides', copy.tabOverrides, overridesData?.report.totalOverrides ?? 0],
            ] as const
          ).map(([tabKey, label, badgeCount]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`pb-3 transition-colors flex items-center gap-2 ${
                activeTab === tabKey
                  ? 'border-b-2 border-[#0EA5E9] font-semibold text-[#0284C7]'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <span>{label}</span>
              <span className="rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-bold text-[#0284C7]">
                {badgeCount}
              </span>
            </button>
          ))}
        </nav>
      </div>

      {/* TAB 1: Unified Financial Ledger & Reconciliation */}
      {activeTab === 'reconcile' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {isPt ? 'Auditoria Unificada de Cobranças e Livro Razão' : 'Auditoría Unificada de Cobros y Libro Mayor'}
              </h3>
              <p className="text-xs text-slate-500">
                {isPt
                  ? 'Rastreabilidade ponta a ponta: Paciente pagou = Comissão + Taxa PSP + Líquido Médico, na mesma moeda ISO.'
                  : 'Trazabilidad punta a punta: Paciente pagó = Comisión + Tasa PSP + Neto Médico, en la misma moneda ISO.'}
              </p>
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            >
              <option value="">{copy.allStatuses}</option>
              <option value="approved">{translateStatus('approved')}</option>
              <option value="refunded">{translateStatus('refunded')}</option>
              <option value="pending">{translateStatus('pending')}</option>
              <option value="rejected">{translateStatus('rejected')}</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isPt ? 'Carregando transações…' : 'Cargando transacciones…'}
              </div>
            ) : transactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isPt
                  ? 'Nenhum registro financeiro encontrado para os filtros aplicados.'
                  : 'No se encontraron registros financieros para los filtros aplicados.'}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-600">
                    <th className="px-4 py-3">{isPt ? 'Data' : 'Fecha'}</th>
                    <th className="px-4 py-3">{isPt ? 'Tipo / País' : 'Tipo / País'}</th>
                    <th className="px-4 py-3">{isPt ? 'Paciente' : 'Paciente'}</th>
                    <th className="px-4 py-3">{isPt ? 'Médico' : 'Médico'}</th>
                    <th className="px-4 py-3 text-right">{isPt ? 'Pago Paciente' : 'Cobro Bruto'}</th>
                    <th className="px-4 py-3 text-right">{isPt ? 'Comissão' : 'Comisión'}</th>
                    <th className="px-4 py-3 text-right">{isPt ? 'Líquido Médico' : 'Neto Médico'}</th>
                    <th className="px-4 py-3 text-center">{isPt ? 'Estado' : 'Estado'}</th>
                    <th className="px-4 py-3 text-center">{isPt ? 'Repasse' : 'Liquidación'}</th>
                    <th className="px-4 py-3 text-center">{isPt ? 'Ação' : 'Acción'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((t) => {
                    const totalComm =
                      (t.earning?.platformFee ?? 0) + (t.earning?.partnerCommission ?? 0)
                    const commExplanation = isPt
                      ? t.commissionExplanationPt
                      : t.commissionExplanationEs
                    return (
                      <tr key={t.id} className="transition-colors hover:bg-sky-50/30">
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          <AdminTimestamp
                            value={t.createdAt}
                            recordCountry={t.country === 'BR' || t.country === 'AR' ? t.country : null}
                            initialLocale={locale}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <span className="font-semibold text-slate-900">
                              {getRecordTypeLabel(t.recordType)}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0284C7]">
                                {t.country ?? 'UNKNOWN'} · {t.currency}
                              </span>
                              {t.hasManualOverride && (
                                <span className="rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0284C7]">
                                  OVERRIDE
                                </span>
                              )}
                              {t.isTestData && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  QA
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{t.patient.name}</p>
                          <p className="text-[11px] text-slate-400">{t.patient.email || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{t.doctor.name}</p>
                          <p className="text-[11px] text-slate-400">{t.doctor.email || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-950">
                          {formatMoney(t.grossAmount, t.currency)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <p className="font-semibold text-[#0284C7]">
                            {formatMoney(totalComm, t.currency)}
                          </p>
                          {commExplanation && (
                            <p
                              title={commExplanation}
                              className="max-w-44 truncate text-[10px] text-slate-500"
                            >
                              {commExplanation}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                          {t.earning ? formatMoney(t.earning.netAmount, t.currency) : '—'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${getChargeStatusClassName(t)}`}
                          >
                            {getChargeStatusLabel(t)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {t.earning ? (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                t.earning.status === 'paid' || t.earning.status === 'settled'
                                  ? 'bg-sky-50 text-[#0284C7] border border-sky-200'
                                  : t.earning.status === 'cancelled' || t.earning.status === 'refunded'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {translateStatus(t.earning.status)}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {t.status === 'approved' && t.domain !== 'pharmacy_dispatch' && (
                            <button
                              type="button"
                              onClick={() => setSelectedRefund(t)}
                              className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              {isPt ? 'Estornar' : 'Reembolsar'}
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Doctor Payout Approvals */}
      {activeTab === 'payouts' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 bg-slate-50 p-4">
            <h3 className="text-base font-semibold text-slate-900">
              {isPt ? 'Aprovação Manual de Repasses Médicos' : 'Aprobación Manual de Liquidaciones Médicas'}
            </h3>
            <p className="text-xs text-slate-500">
              {isPt
                ? 'Honorários líquidos de consultas aprovadas aguardando transferência bancária ao médico.'
                : 'Honorarios netos de consultas aprobadas pendientes de transferir a la cuenta bancaria del médico.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isPt ? 'Carregando repasses…' : 'Cargando liquidaciones…'}
              </div>
            ) : pendingPayouts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isPt
                  ? 'Não há repasses pendentes para os filtros selecionados.'
                  : 'No hay liquidaciones pendientes para los filtros seleccionados.'}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-600">
                    <th className="px-4 py-3">{isPt ? 'Data Consulta' : 'Fecha Consulta'}</th>
                    <th className="px-4 py-3">{isPt ? 'Médico' : 'Médico'}</th>
                    <th className="px-4 py-3">{isPt ? 'Dados Bancários (CBU / Alias)' : 'Datos Bancarios (CBU / Alias)'}</th>
                    <th className="px-4 py-3 text-right">{isPt ? 'Valor Líquido' : 'Monto Neto'}</th>
                    <th className="px-4 py-3 text-center">{isPt ? 'Ação' : 'Acción'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingPayouts.map((t) => (
                    <tr key={t.id} className="hover:bg-sky-50/30">
                      <td className="px-4 py-3 text-slate-600">
                        <AdminTimestamp
                          value={t.createdAt}
                          recordCountry={t.country === 'BR' || t.country === 'AR' ? t.country : null}
                          initialLocale={locale}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{t.doctor.name}</p>
                        <p className="text-[11px] text-slate-400">{t.doctor.email}</p>
                      </td>
                      <td className="max-w-sm px-4 py-3">
                        {t.doctor.cbu ? (
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-800">
                              CBU: {t.doctor.cbu}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(t.doctor.cbu ?? '', `cbu-${t.id}`)}
                              className="rounded border border-sky-200 px-1.5 py-0.5 text-[11px] font-semibold text-[#0284C7] hover:bg-sky-50"
                            >
                              {copiedId === `cbu-${t.id}` ? (isPt ? 'Copiado!' : '¡Copiado!') : isPt ? 'Copiar' : 'Copiar'}
                            </button>
                          </div>
                        ) : t.doctor.alias ? (
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-800">
                              ALIAS: {t.doctor.alias}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(t.doctor.alias ?? '', `alias-${t.id}`)}
                              className="rounded border border-sky-200 px-1.5 py-0.5 text-[11px] font-semibold text-[#0284C7] hover:bg-sky-50"
                            >
                              {copiedId === `alias-${t.id}` ? (isPt ? 'Copiado!' : '¡Copiado!') : isPt ? 'Copiar' : 'Copiar'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-semibold italic text-rose-600">
                            {isPt ? 'Faltam dados de transferência' : 'Faltan datos de transferencia'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-950">
                        {t.earning ? formatMoney(t.earning.netAmount, t.currency) : formatMoney(0, t.currency)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          disabled={!t.doctor.cbu && !t.doctor.alias}
                          onClick={() => setSelectedPayout(t)}
                          className="rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0284C7] disabled:opacity-40"
                        >
                          {isPt ? 'Aprovar Repasse' : 'Aprobar Pago'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Refunds & Disputes */}
      {activeTab === 'disputes' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 bg-slate-50 p-4">
            <h3 className="text-base font-semibold text-slate-900">
              {isPt ? 'Histórico de Estornos e Lançamentos Compensatórios' : 'Historial de Reembolsos y Asientos Compensatorios'}
            </h3>
            <p className="text-xs text-slate-500">
              {isPt
                ? 'Estornos revertem comissão e repasse sem apagar o lançamento original no livro razão.'
                : 'Los reembolsos revierten comisión y honorario mediante asientos de ajuste sin borrar el original.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            {transactions.filter((t) => t.status === 'refunded' || t.status === 'charged_back')
              .length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isPt
                  ? 'Não há estornos ou chargebacks registrados nos filtros atuais.'
                  : 'No hay reembolsos o contracargos registrados en los filtros actuales.'}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-600">
                    <th className="px-4 py-3">{isPt ? 'Data' : 'Fecha'}</th>
                    <th className="px-4 py-3">{isPt ? 'Paciente' : 'Paciente'}</th>
                    <th className="px-4 py-3">{isPt ? 'Médico' : 'Médico'}</th>
                    <th className="px-4 py-3 text-right">{isPt ? 'Valor Estornado' : 'Monto Devuelto'}</th>
                    <th className="px-4 py-3">{isPt ? 'Motivo' : 'Motivo'}</th>
                    <th className="px-4 py-3 text-center">{isPt ? 'Estado Repasse' : 'Estado Médico'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions
                    .filter((t) => t.status === 'refunded' || t.status === 'charged_back')
                    .map((t) => (
                      <tr key={t.id} className="hover:bg-sky-50/30">
                        <td className="px-4 py-3 text-slate-600">
                          <AdminTimestamp
                            value={t.paidAt ?? t.createdAt}
                            recordCountry={t.country === 'BR' || t.country === 'AR' ? t.country : null}
                            initialLocale={locale}
                          />
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{t.patient.name}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{t.doctor.name}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-rose-700">
                          {formatMoney(t.grossAmount, t.currency)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {typeof t.metadata?.refund_reason === 'string'
                            ? t.metadata.refund_reason
                            : isPt
                              ? 'Reembolso administrativo'
                              : 'Reembolso administrativo'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            {isPt ? 'Revertido no razão' : 'Revertido en libro mayor'}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Versioned Commission Rules & Per-Consultation Breakdown */}
      {activeTab === 'commissions' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-sky-200 bg-white p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {copy.commissionsReportTitle}
              </h3>
              <p className="text-xs text-slate-500">{copy.commissionsReportSubtitle}</p>
            </div>

            {ruleNotice && (
              <p role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-[#0284C7]">
                {ruleNotice}
              </p>
            )}

            {/* Active rules cards */}
            <div className="grid gap-3 md:grid-cols-2">
              {(commissionsData?.activeRules ?? []).map((rule) => (
                <article
                  key={rule.id}
                  className="rounded-lg border border-sky-200 bg-sky-50/40 p-4 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-950">
                      {rule.countryCode} · {rule.paymentDomain} · {rule.currency}
                    </span>
                    <span className="rounded-full bg-white border border-sky-200 px-2 py-0.5 font-semibold text-[#0284C7]">
                      v{rule.version} ·{' '}
                      {rule.commissionMode === 'disabled'
                        ? isPt
                          ? 'Desativada (0%)'
                          : 'Desactivada (0%)'
                        : rule.commissionMode === 'percentage_bps'
                          ? `${(rule.rateBps / 100).toFixed(2)}%`
                          : formatMoney(rule.fixedMinor, rule.currency)}
                    </span>
                  </div>
                  <p className="text-slate-700">{rule.commercialDecisionReason}</p>
                  <p className="text-[11px] text-slate-500">
                    {isPt ? 'Vigência desde:' : 'Vigente desde:'}{' '}
                    <AdminTimestamp value={rule.effectiveFrom} mode="date" initialLocale={locale} /> ·{' '}
                    {isPt ? 'Reconhecimento:' : 'Reconocimiento:'} {rule.recognitionEvent} ·{' '}
                    {isPt ? 'Estorno:' : 'Reversión:'} {rule.reversalPolicy}
                    {rule.commercialDecisionRef ? ` · Ref: ${rule.commercialDecisionRef}` : ''}
                  </p>
                </article>
              ))}
            </div>

            {/* Publish new commission rule version */}
            <form
              onSubmit={(e) => void handlePublishRule(e)}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="sm:col-span-2 lg:col-span-4">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  {isPt
                    ? 'Publicar nova versão de regra (não reescreve histórico)'
                    : 'Publicar nueva versión de regla (no reescribe histórico)'}
                </h4>
              </div>
              <label className="text-xs font-semibold text-slate-700">
                {isPt ? 'País / Moeda' : 'País / Moneda'}
                <select
                  value={ruleCountry}
                  onChange={(e) => setRuleCountry(e.target.value as 'AR' | 'BR')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="BR">BR · BRL</option>
                  <option value="AR">AR · ARS</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                {isPt ? 'Domínio' : 'Dominio'}
                <select
                  value={ruleDomain}
                  onChange={(e) =>
                    setRuleDomain(e.target.value as 'appointment' | 'pharmacy_dispatch')
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="appointment">{isPt ? 'Consulta agendada' : 'Consulta agendada'}</option>
                  <option value="pharmacy_dispatch">{isPt ? 'Farmácia Express' : 'Farmacia Express'}</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                {isPt ? 'Modo de comissão' : 'Modo de comisión'}
                <select
                  value={ruleMode}
                  onChange={(e) => setRuleMode(e.target.value as CommissionMode)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="percentage_bps">{isPt ? 'Percentual (%)' : 'Porcentaje (%)'}</option>
                  <option value="fixed_minor">{isPt ? 'Valor fixo' : 'Importe fijo'}</option>
                  <option value="disabled">{isPt ? 'Desativada (0% explícito)' : 'Desactivada (0% explícito)'}</option>
                </select>
              </label>
              {ruleMode === 'percentage_bps' ? (
                <label className="text-xs font-semibold text-slate-700">
                  {isPt ? 'Percentual (%)' : 'Porcentaje (%)'}
                  <input
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    value={ruleRatePct}
                    onChange={(e) => setRuleRatePct(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                </label>
              ) : ruleMode === 'fixed_minor' ? (
                <label className="text-xs font-semibold text-slate-700">
                  {isPt ? 'Valor fixo' : 'Importe fijo'}
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={ruleFixedMajor}
                    onChange={(e) => setRuleFixedMajor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                </label>
              ) : (
                <div className="flex items-end pb-2 text-xs text-[#0284C7] font-medium">
                  {isPt ? 'Comissão 0 explicada na UI' : 'Comisión 0 explicada en la UI'}
                </div>
              )}
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
                {isPt ? 'Decisão comercial / Motivo (mín. 8 caracteres) *' : 'Decisión comercial / Motivo (mín. 8 caracteres) *'}
                <input
                  type="text"
                  required
                  minLength={8}
                  value={ruleReason}
                  onChange={(e) => setRuleReason(e.target.value)}
                  placeholder={
                    isPt
                      ? 'Ex.: Política Q1 2026 aprovada pela diretoria comercial'
                      : 'Ej.: Política Q1 2026 aprobada por dirección comercial'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                {isPt ? 'Ref. decisão (opcional)' : 'Ref. decisión (opcional)'}
                <input
                  type="text"
                  value={ruleRef}
                  onChange={(e) => setRuleRef(e.target.value)}
                  placeholder="POLICY-COMM-2026-02"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                <button
                  type="submit"
                  disabled={ruleBusy || ruleReason.trim().length < 8}
                  className="rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
                >
                  {ruleBusy
                    ? isPt
                      ? 'Publicando…'
                      : 'Publicando…'
                    : isPt
                      ? 'Publicar nova versão'
                      : 'Publicar nueva versión'}
                </button>
              </div>
            </form>

            {/* Per-consultation commission breakdown */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 uppercase text-slate-600">
                  <tr>
                    <th className="p-2.5">{isPt ? 'Data' : 'Fecha'}</th>
                    <th className="p-2.5">{isPt ? 'Origem' : 'Origen'}</th>
                    <th className="p-2.5">{isPt ? 'Médico / Paciente' : 'Médico / Paciente'}</th>
                    <th className="p-2.5 text-right">{isPt ? 'Bruto' : 'Bruto'}</th>
                    <th className="p-2.5 text-right">{isPt ? 'Comissão' : 'Comisión'}</th>
                    <th className="p-2.5 text-right">{isPt ? 'Líquido Médico' : 'Neto Médico'}</th>
                    <th className="p-2.5">{isPt ? 'Regra / Explicação' : 'Regla / Explicación'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(commissionsData?.perConsultation ?? []).map((row) => (
                    <tr key={row.id} className="hover:bg-sky-50/30">
                      <td className="p-2.5 text-slate-500">
                        <AdminTimestamp value={row.createdAt} initialLocale={locale} />
                      </td>
                      <td className="p-2.5">
                        <span className="font-semibold text-slate-800">{row.domain}</span>
                        <span className="ml-1.5 text-slate-500">
                          {row.country} · {row.currency}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <p className="font-semibold text-slate-900">{row.doctorName}</p>
                        <p className="text-[11px] text-slate-500">{row.patientName}</p>
                      </td>
                      <td className="p-2.5 text-right font-semibold tabular-nums">
                        {formatMoney(row.grossAmountMinor, row.currency)}
                      </td>
                      <td className="p-2.5 text-right font-bold tabular-nums text-[#0284C7]">
                        {formatMoney(
                          row.platformCommissionMinor + row.partnerCommissionMinor,
                          row.currency,
                        )}
                      </td>
                      <td className="p-2.5 text-right font-semibold tabular-nums">
                        {formatMoney(row.doctorNetMinor, row.currency)}
                      </td>
                      <td className="p-2.5 text-slate-600">
                        {isPt ? row.explanationPt : row.explanationEs}
                      </td>
                    </tr>
                  ))}
                  {(commissionsData?.perConsultation ?? []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-slate-500">
                        {isPt ? 'Sem consultas no período filtrado.' : 'Sin consultas en el período filtrado.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Manual Override Audit & Pattern Report */}
      {activeTab === 'overrides' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-sky-200 bg-white p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {copy.overridesReportTitle}
              </h3>
              <p className="text-xs text-slate-500">{copy.overridesReportSubtitle}</p>
            </div>

            {policyNotice && (
              <p role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-[#0284C7]">
                {policyNotice}
              </p>
            )}

            {overridesData?.report.repeatedPatternAlert && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
              >
                <strong>{isPt ? 'Alerta de recorrência:' : 'Alerta de recurrencia:'}</strong>{' '}
                {isPt
                  ? overridesData.report.repeatedPatternMessagePt
                  : overridesData.report.repeatedPatternMessageEs}
              </div>
            )}

            {/* Summary Metrics */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3.5">
                <p className="text-xs text-slate-600">{isPt ? 'Total de overrides' : 'Total de overrides'}</p>
                <p className="mt-1 text-2xl font-bold text-slate-950">
                  {overridesData?.report.totalOverrides ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="text-xs text-slate-600">{isPt ? 'Aplicados' : 'Aplicados'}</p>
                <p className="mt-1 text-2xl font-bold text-[#0284C7]">
                  {overridesData?.report.appliedCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="text-xs text-slate-600">
                  {isPt ? 'Aguardando 2ª aprovação' : 'Pendientes de 2ª aprobación'}
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-950">
                  {overridesData?.report.pendingDualApprovalCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <p className="text-xs text-slate-600">{isPt ? 'Por moeda (ISO)' : 'Por moneda (ISO)'}</p>
                <div className="mt-1 text-sm font-bold text-slate-900">
                  {Object.entries(overridesData?.report.byCurrency ?? {}).length === 0
                    ? '—'
                    : Object.entries(overridesData?.report.byCurrency ?? {}).map(([curr, info]) => (
                        <span key={curr} className="block">
                          {formatMoney(info.totalAmountMinor, curr)} ({info.count})
                        </span>
                      ))}
                </div>
              </div>
            </div>

            {/* Breakdown by Admin & Reason */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3.5">
                <h4 className="text-xs font-bold uppercase text-slate-600">
                  {isPt ? 'Overrides por administrador' : 'Overrides por administrador'}
                </h4>
                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                  {(overridesData?.report.byActor ?? []).map((actor) => (
                    <li key={actor.actorId} className="flex justify-between">
                      <span>{actor.actorName}</span>
                      <span className="font-bold text-[#0284C7]">{actor.count}</span>
                    </li>
                  ))}
                  {(overridesData?.report.byActor ?? []).length === 0 && (
                    <li className="text-slate-400">{isPt ? 'Sem registros' : 'Sin registros'}</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5">
                <h4 className="text-xs font-bold uppercase text-slate-600">
                  {isPt ? 'Overrides por categoria de motivo' : 'Overrides por categoría de motivo'}
                </h4>
                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                  {(overridesData?.report.byReasonCategory ?? []).map((cat) => (
                    <li key={cat.category} className="flex justify-between">
                      <span className="font-mono">{cat.category}</span>
                      <span className="font-bold text-[#0284C7]">{cat.count}</span>
                    </li>
                  ))}
                  {(overridesData?.report.byReasonCategory ?? []).length === 0 && (
                    <li className="text-slate-400">{isPt ? 'Sem registros' : 'Sin registros'}</li>
                  )}
                </ul>
              </div>
            </div>

            {/* Configurable Dual-Approval Threshold Policy Editor */}
            <form
              onSubmit={(e) => void handleUpdateOverridePolicy(e)}
              className="grid gap-3 rounded-lg border border-sky-200 bg-sky-50/40 p-4 sm:grid-cols-4"
            >
              <div className="sm:col-span-4">
                <h4 className="text-xs font-bold uppercase text-[#0284C7]">
                  {isPt
                    ? 'Política configurável de dupla aprovação por moeda'
                    : 'Política configurable de doble aprobación por moneda'}
                </h4>
              </div>
              <label className="text-xs font-semibold text-slate-700">
                {isPt ? 'Moeda' : 'Moneda'}
                <select
                  value={policyCurrency}
                  onChange={(e) => setPolicyCurrency(e.target.value as 'BRL' | 'ARS' | 'USD')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="BRL">BRL</option>
                  <option value="ARS">ARS</option>
                  <option value="USD">USD</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                {isPt ? 'Limite para 2ª aprovação' : 'Límite para 2ª aprobación'}
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={policyThresholdMajor}
                  onChange={(e) => setPolicyThresholdMajor(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                {isPt ? 'Motivo da alteração (mín. 8 caracteres) *' : 'Motivo del cambio (mín. 8 caracteres) *'}
                <input
                  type="text"
                  required
                  minLength={8}
                  value={policyReason}
                  onChange={(e) => setPolicyReason(e.target.value)}
                  placeholder={isPt ? 'Ex.: Ajuste de alçada operacional' : 'Ej.: Ajuste de límite operativo'}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <div className="sm:col-span-4 flex justify-end">
                <button
                  type="submit"
                  disabled={policyBusy || policyReason.trim().length < 8}
                  className="rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
                >
                  {policyBusy
                    ? isPt
                      ? 'Salvando…'
                      : 'Guardando…'
                    : isPt
                      ? 'Atualizar limite'
                      : 'Actualizar límite'}
                </button>
              </div>
            </form>

            {/* Immutable Override Audit History */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 uppercase text-slate-600">
                  <tr>
                    <th className="p-2.5">{isPt ? 'Data' : 'Fecha'}</th>
                    <th className="p-2.5">{isPt ? 'Registro / Domínio' : 'Registro / Dominio'}</th>
                    <th className="p-2.5">{isPt ? 'Valor' : 'Importe'}</th>
                    <th className="p-2.5">{isPt ? 'Antes → Depois' : 'Antes → Después'}</th>
                    <th className="p-2.5">{isPt ? 'Motivo / Evidência' : 'Motivo / Evidencia'}</th>
                    <th className="p-2.5">{isPt ? 'Solicitante / Aprovador' : 'Solicitante / Aprobador'}</th>
                    <th className="p-2.5">{isPt ? 'Estado' : 'Estado'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overridesData?.items ?? []).map((ov) => (
                    <tr key={ov.id} className="hover:bg-sky-50/30">
                      <td className="p-2.5 text-slate-500">
                        <AdminTimestamp value={ov.createdAt} initialLocale={locale} />
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-slate-800">
                        {ov.targetDomain} · {ov.targetId.slice(0, 8)}
                      </td>
                      <td className="p-2.5 font-bold tabular-nums text-slate-900">
                        {formatMoney(ov.amountMinor, ov.currency)}
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-slate-700">
                        {String(ov.beforeState.status ?? 'pending')} →{' '}
                        <strong className="text-[#0284C7]">
                          {String(ov.afterState.status ?? 'approved')}
                        </strong>
                      </td>
                      <td className="p-2.5 max-w-xs">
                        <p className="font-medium text-slate-900">{ov.reason}</p>
                        <p className="font-mono text-[10px] text-slate-500">
                          Ref: {ov.evidenceReference} ({ov.reasonCategory})
                        </p>
                      </td>
                      <td className="p-2.5 text-slate-700">
                        <p>{ov.requestedByName ?? ov.requestedBy.slice(0, 8)}</p>
                        {ov.dualApprovalRequired && (
                          <p className="text-[10px] text-[#0284C7]">
                            2ª: {ov.approvedByName ?? (ov.approvedBy ? ov.approvedBy.slice(0, 8) : isPt ? 'Pendente' : 'Pendiente')}
                          </p>
                        )}
                      </td>
                      <td className="p-2.5">
                        <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                          {ov.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {(overridesData?.items ?? []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-slate-500">
                        {isPt
                          ? 'Nenhum manual override registrado para os filtros atuais.'
                          : 'Ningún manual override registrado para los filtros actuales.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Existing operational & governance panels preserved without deletion */}
      <PaymentGovernancePanel
        initialLocale={locale}
        dataScope={dataScope}
        countryFilter={countryFilter}
      />
      <PharmacyAcrylicQrManager initialLocale={locale} />
      <JordanReconciliationPanel initialLocale={locale} />
      <ReferralCommissionPayouts initialLocale={locale} />
      <AIGovernanceWorkbench initialLocale={locale} />
      <AttendanceQualityCard initialLocale={locale} />
      <PspAuditCard initialLocale={locale} />
      <ManualReceiptsIntake initialLocale={locale} />

      {/* Modal: Approve Payout Manual Transfer */}
      {selectedPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="relative w-full max-w-md rounded-xl border border-sky-200 bg-white p-6 shadow-2xl">
            <h4 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
              {isPt ? 'Registrar Transferência ao Médico' : 'Registrar Transferencia a Médico'}
            </h4>
            <button
              type="button"
              onClick={() => setSelectedPayout(null)}
              className="absolute right-4 top-4 text-sm font-bold text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>

            <form onSubmit={(e) => void handlePayoutSubmit(e)} className="mt-4 space-y-4">
              <div className="space-y-1.5 rounded-lg border border-sky-100 bg-sky-50/40 p-3 text-xs">
                <p className="text-slate-600">
                  {isPt ? 'Destinatário:' : 'Destinatario:'}{' '}
                  <span className="font-bold text-slate-900">{selectedPayout.doctor.name}</span>
                </p>
                <p className="text-slate-600">
                  {isPt ? 'Valor Líquido:' : 'Monto Neto:'}{' '}
                  <span className="font-bold text-[#0284C7]">
                    {selectedPayout.earning
                      ? formatMoney(selectedPayout.earning.netAmount, selectedPayout.currency)
                      : formatMoney(0, selectedPayout.currency)}
                  </span>
                </p>
                <p className="text-slate-600">
                  CBU / Alias:{' '}
                  <span className="font-mono font-bold text-slate-900">
                    {selectedPayout.doctor.cbu || selectedPayout.doctor.alias || 'N/A'}
                  </span>
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-600">
                  {isPt ? 'Referência de Transferência Bancária *' : 'Referencia de Transferencia Bancaria *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    isPt
                      ? 'Ex.: TRANS-192837 ou ID do comprovante bancário'
                      : 'Ej.: TRANS-192837 o ID de transacción del banco'
                  }
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
                />
              </div>

              {payoutError && <p className="text-xs font-semibold text-rose-600">{payoutError}</p>}
              {payoutSuccess && <p className="text-xs font-semibold text-[#0284C7]">{payoutSuccess}</p>}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedPayout(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {isPt ? 'Cancelar' : 'Cancelar'}
                </button>
                <button
                  type="submit"
                  disabled={payoutLoading}
                  className="rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-bold text-white hover:bg-[#0284C7] disabled:opacity-50"
                >
                  {payoutLoading
                    ? isPt
                      ? 'Processando…'
                      : 'Procesando…'
                    : isPt
                      ? 'Confirmar Repasse'
                      : 'Confirmar Liquidación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Process Refund */}
      {selectedRefund && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="relative w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 shadow-2xl">
            <h4 className="border-b border-rose-100 pb-3 text-base font-bold text-rose-900">
              {isPt ? 'Efetuar Reembolso Administrativo' : 'Efectuar Reembolso Administrativo'}
            </h4>
            <button
              type="button"
              onClick={() => setSelectedRefund(null)}
              className="absolute right-4 top-4 text-sm font-bold text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>

            <form onSubmit={(e) => void handleRefundSubmit(e)} className="mt-4 space-y-4">
              <div className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs">
                <p className="text-rose-950">
                  {isPt ? 'Valor a devolver ao Paciente:' : 'Monto a devolver al Paciente:'}{' '}
                  <span className="font-bold text-rose-800">
                    {formatMoney(selectedRefund.grossAmount, selectedRefund.currency)}
                  </span>
                </p>
                <p className="text-rose-950">
                  {isPt ? 'Paciente:' : 'Paciente:'}{' '}
                  <span className="font-bold text-rose-900">{selectedRefund.patient.name}</span>
                </p>
                <p className="font-semibold italic text-rose-950">
                  {isPt
                    ? 'Aviso: esta ação gera lançamentos compensatórios de comissão e honorário sem apagar o registro original.'
                    : 'Aviso: esta acción genera asientos compensatorios de comisión y honorario sin borrar el registro original.'}
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-600">
                  {isPt ? 'Motivo do Reembolso *' : 'Motivo de Reembolso *'}
                </label>
                <textarea
                  required
                  placeholder={
                    isPt
                      ? 'Detalhe o motivo do estorno para a auditoria…'
                      : 'Detalla el motivo del reembolso para los registros de auditoría…'
                  }
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="h-20 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
                />
              </div>

              {refundError && <p className="text-xs font-semibold text-rose-600">{refundError}</p>}
              {refundSuccess && <p className="text-xs font-semibold text-[#0284C7]">{refundSuccess}</p>}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedRefund(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {isPt ? 'Cancelar' : 'Cancelar'}
                </button>
                <button
                  type="submit"
                  disabled={refundLoading}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {refundLoading
                    ? isPt
                      ? 'Processando…'
                      : 'Procesando…'
                    : isPt
                      ? 'Confirmar Reembolso'
                      : 'Confirmar Reembolso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function ReferralCommissionPayouts({ initialLocale }: { initialLocale?: Locale } = {}) {
  const { locale, isPt, formatCurrencyMinor } = useAdminPreferences({ initialLocale })
  type Commission = {
    id: string
    amount_minor: number
    currency: string
    status: 'eligible' | 'paid' | 'reversed'
    partner_name: string
    eligible_at: string | null
    payment_reference: string | null
    paid_at: string | null
  }
  const [rows, setRows] = useState<Commission[]>([])
  const [references, setReferences] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const load = async () => {
    try {
      const response = await fetch('/api/admin/finance/pharmacy-payments?view=commissions', {
        credentials: 'include',
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error ?? 'No se pudieron cargar las comisiones')
      }
      setRows(payload.data ?? [])
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las comisiones')
    }
  }
  useEffect(() => {
    void load()
  }, [])

  const settle = async (id: string) => {
    const paymentReference = (references[id] ?? '').trim()
    if (!paymentReference) {
      setError(
        isPt
          ? 'Informe a referência de transferência para liquidar a comissão.'
          : 'Ingresá la referencia de transferencia para liquidar la comisión.',
      )
      return
    }
    setBusyId(id)
    setError('')
    setSuccess('')
    try {
      const response = await fetch('/api/admin/finance/pharmacy-payments', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commissionId: id, paymentReference }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error ?? 'No se pudo liquidar la comisión')
      }
      setSuccess(
        isPt
          ? 'Comissão liquidada e referência registrada.'
          : 'Comisión liquidada y referencia registrada.',
      )
      setReferences((current) => ({ ...current, [id]: '' }))
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo liquidar la comisión')
    } finally {
      setBusyId(null)
    }
  }

  const money = (amount: number, currency: string) => formatCurrencyMinor(amount, currency)

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          {isPt ? 'Liquidação de comissões comerciais de canal' : 'Liquidación de comisiones comerciales de canal'}
        </h2>
        <p className="text-xs text-slate-500">
          {isPt
            ? 'Parceiro Jordan recebe R$ 10 na primeira aquisição confirmada. Registre a referência bancária ao transferir.'
            : 'Jordan recibe R$ 10 por primera adquisición confirmada. Registrá la referencia bancaria al transferir.'}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-xs text-[#0284C7]">
          {success}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b uppercase text-slate-500">
              <th className="p-2">{isPt ? 'Parceiro' : 'Partner'}</th>
              <th className="p-2">{isPt ? 'Comissão' : 'Comisión'}</th>
              <th className="p-2">{isPt ? 'Estado' : 'Estado'}</th>
              <th className="p-2">{isPt ? 'Referência de transferência' : 'Referencia de transferencia'}</th>
              <th className="p-2">{isPt ? 'Ação' : 'Acción'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b">
                <td className="p-2 font-medium">{row.partner_name}</td>
                <td className="p-2 font-semibold">{money(row.amount_minor, row.currency)}</td>
                <td className="p-2">
                  {row.status === 'eligible'
                    ? isPt
                      ? 'Pendente de repasse'
                      : 'Pendiente de liquidación'
                    : row.status === 'paid'
                      ? isPt
                        ? 'Liquidada'
                        : 'Liquidada'
                      : isPt
                        ? 'Revertida'
                        : 'Revertida'}
                </td>
                <td className="min-w-56 p-2">
                  {row.status === 'eligible' ? (
                    <input
                      value={references[row.id] ?? ''}
                      onChange={(event) =>
                        setReferences((current) => ({ ...current, [row.id]: event.target.value }))
                      }
                      maxLength={200}
                      placeholder={
                        isPt ? 'ID / comprovante de transferência' : 'ID / comprobante de transferencia'
                      }
                      className="w-full rounded border border-slate-300 px-2 py-1"
                    />
                  ) : (
                    <span className="font-mono">{row.payment_reference ?? '—'}</span>
                  )}
                </td>
                <td className="p-2">
                  {row.status === 'eligible' ? (
                    <button
                      type="button"
                      disabled={busyId === row.id}
                      onClick={() => void settle(row.id)}
                      className="rounded bg-[#0EA5E9] px-3 py-1.5 font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
                    >
                      {busyId === row.id
                        ? isPt
                          ? 'Registrando…'
                          : 'Registrando…'
                        : isPt
                          ? 'Marcar paga'
                          : 'Marcar pagada'}
                    </button>
                  ) : (
                    <span className="text-slate-400">
                      <AdminTimestamp
                        value={row.paid_at}
                        recordCountry={
                          row.currency === 'BRL' ? 'BR' : row.currency === 'ARS' ? 'AR' : null
                        }
                        initialLocale={locale}
                      />
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="p-3 text-slate-500">
                  {isPt
                    ? 'Nenhuma comissão de canal elegível registrada (somente primeira aquisição indicada gera comissão de parceiro).'
                    : 'No hay comisiones de canal elegibles registradas (solo la primera adquisición referida genera comisión de partner).'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
