'use client'

import { patientCatalogText } from '@/i18n/patient-catalog'
import { patientErrorMessage } from '@/i18n/patient-errors'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Shield, 
  Coins, 
  Sparkles, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  ArrowRight, 
  Stethoscope, 
  FlaskConical, 
  Pill, 
  Ticket,
  ChevronRight,
  Copy,
  Check
} from 'lucide-react'
import {
  BadgeAM,
  ButtonAM,
  CardAM,
  MotionProvider,
  MotionStatePanel,
  StateFeedback,
} from '@/components/ui'
import { PixCheckoutModal } from '@/components/payments/PixCheckoutModal'
import { RESERVA_SAUDE, formatReservaMonthlyPrice } from '@/config/reserva-saude'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'
import { getClientBrowserTimeZone, resolvePatientLocalization } from '@/i18n/patient-localization'
import { formatMoneyFromCents } from '@/lib/payments/money'

interface HealthReserveData {
  patient_id: string
  benefit_balance: number
  max_cap_credits: number
  status: string
  subscription_tier: 'free' | 'cuidado'
  subscription_status: string
}

interface LedgerMovement {
  id: string
  amount_credits: number
  kind: string
  ref: string
  balance_after: number
  voucher_id?: string
  appointment_id?: string
  metadata: {
    reason?: string
    item_name?: string
    category?: string
    market_reference_price_cents?: number
  }
  created_at: string
}

interface BenefitVoucher {
  id: string
  voucher_code: string
  credits_spent: number
  copay_amount_cents: number
  status: 'issued' | 'redeemed' | 'settled' | 'cancelled' | 'expired'
  expires_at: string
  redeemed_at?: string
  created_at: string
  metadata: {
    item_name?: string
    partner_name?: string
  }
  catalog_item_id: string
}

interface CatalogItem {
  id: string
  category: 'consultation' | 'lab_exam' | 'imaging' | 'medication'
  name: string
  description?: string
  market_reference_price_cents: number
  redemption_credits: number
  partner_name: string
}

export default function ReservaSaudePage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es')
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale))
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [propLocale])
  const copy = getClientI18n(activeLocale).dict.patientPortal.reservaSaude
  const { patient } = usePatientSession()
  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale: activeLocale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
        browserTimeZone,
      }),
    [activeLocale, patient?.careCountry, patient?.timezone, browserTimeZone],
  )
  const [reserve, setReserve] = useState<HealthReserveData | null>(null)
  const [movements, setMovements] = useState<LedgerMovement[]>([])
  const [vouchers, setVouchers] = useState<BenefitVoucher[]>([])
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  
  // Redeem state
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null)
  const [redeeming, setRedeeming] = useState(false)
  const [redeemSuccessVoucher, setRedeemSuccessVoucher] = useState<{ voucher_code: string; credits_spent: number } | null>(null)
  const [redeemError, setRedeemError] = useState<string | null>(null)
  const [copiedVoucherCode, setCopiedVoucherCode] = useState<string | null>(null)
  const [selectedLedgerFilter, setSelectedLedgerFilter] = useState<'all' | 'accrual' | 'redemption'>('all')
  const [showPixModal, setShowPixModal] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [reserveRes, catalogRes] = await Promise.all([
        fetch('/api/patients/reserva-saude'),
        fetch('/api/patients/reserva-saude/catalog'),
      ])

      if (!reserveRes.ok || !catalogRes.ok) {
        setError(copy.loadError)
        return
      }

      const reserveJson = await reserveRes.json()
      const catalogJson = await catalogRes.json()

      setReserve(reserveJson.reserve)
      setMovements(reserveJson.movements || [])
      setVouchers(reserveJson.vouchers || [])
      setCatalog(catalogJson.catalog || [])
    } catch (err) {
      setError(patientErrorMessage(err, activeLocale, copy.unknownError))
    } finally {
      setLoading(false)
    }
  }, [activeLocale, copy.loadError, copy.unknownError])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code)
    setCopiedVoucherCode(code)
    setTimeout(() => setCopiedVoucherCode(null), 2500)
  }

  const handleRedeem = async () => {
    if (!selectedItem || !reserve) return
    setRedeeming(true)
    setRedeemError(null)

    try {
      const idempotencyKey = `${selectedItem.id}_${Date.now()}`
      const res = await fetch('/api/patients/reserva-saude/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ catalogItemId: selectedItem.id, idempotencyKey }),
      })

      const data = await res.json()
      if (!res.ok) {
        setRedeemError(patientErrorMessage(data.error?.message ?? data.message, activeLocale, copy.redeemError))
        return
      }

      setRedeemSuccessVoucher({
        voucher_code: data.data.voucher_code,
        credits_spent: data.data.credits_spent,
      })
      
      await fetchData()
    } catch (err) {
      setRedeemError(patientErrorMessage(err, activeLocale, copy.redeemProcessError))
    } finally {
      setRedeeming(false)
    }
  }

  const filteredMovements = useMemo(() => {
    if (selectedLedgerFilter === 'all') return movements
    if (selectedLedgerFilter === 'accrual') {
      return movements.filter(m => m.kind === 'monthly_benefit_accrual' || m.kind === 'benefit_consumed')
    }
    return movements.filter(m => m.kind.startsWith('redeem_'))
  }, [movements, selectedLedgerFilter])

  const formatBrl = (cents: number) =>
    formatMoneyFromCents(cents, 'BRL', activeLocale, { allowZero: true })

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'consultation':
        return {
          icon: <Stethoscope className="w-5 h-5 text-[var(--au-icon-rx,#0ea5e9)]" strokeWidth={1.75} />,
          wrapClass: 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]',
        }
      case 'lab_exam':
        return {
          icon: <FlaskConical className="w-5 h-5 text-[var(--au-icon-orders,#6d28d9)]" strokeWidth={1.75} />,
          wrapClass: 'border-[#ddd6fe] bg-[#f5f3ff]',
        }
      case 'medication':
        return {
          icon: <Pill className="w-5 h-5 text-[var(--au-icon-success,#00a846)]" strokeWidth={1.75} />,
          wrapClass: 'border-[var(--au-success-border)] bg-[var(--au-success-surface)]',
        }
      default:
        return {
          icon: <Shield className="w-5 h-5 text-[var(--au-icon-rx,#0ea5e9)]" strokeWidth={1.75} />,
          wrapClass: 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]',
        }
    }
  }

  if (loading && !reserve) {
    return (
      <MotionProvider>
        <div className="flex min-h-[60vh] items-center justify-center px-4">
          <div className="w-full max-w-md">
            <StateFeedback
              kind="loading"
              locale={activeLocale}
              title={copy.loading}
            />
          </div>
        </div>
      </MotionProvider>
    )
  }

  const balance = reserve?.benefit_balance ?? 0
  const maxCap = reserve?.max_cap_credits ?? RESERVA_SAUDE.maxCapCredits
  const progressPercent = Math.min(Math.round((balance / maxCap) * 100), 100)
  const isCuidado = reserve?.subscription_tier === 'cuidado'
  const monthlyPrice = formatReservaMonthlyPrice(activeLocale)

  return (
    <MotionProvider>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-8">
        {error && <StateFeedback kind="error" locale={activeLocale} description={error} />}
        {/* ── HEADER CARD ──────────────────────────────────────────────────────── */}
        <CardAM
          variant="elevated"
          padding="lg"
          className="relative overflow-hidden rounded-3xl"
        >
          <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-3">
              <BadgeAM
                variant={
                  isCuidado
                    ? reserve?.subscription_status === 'past_due'
                      ? 'danger'
                      : 'primary'
                    : 'default'
                }
                dot
              >
                {isCuidado ? (
                  reserve?.subscription_status === 'past_due' ? (
                    <>
                      <AlertCircle className="h-3.5 w-3.5 text-[var(--au-icon-danger,#e5002b)]" />
                      {copy.planCuidadoPastDue}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
                      {copy.planCuidadoLabel} ({monthlyPrice}{copy.perMonth})
                    </>
                  )
                ) : (
                  <>
                    <Coins className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
                    {copy.planFreeLabel}
                  </>
                )}
              </BadgeAM>
              <h1 className="text-3xl font-semibold tracking-tight text-[var(--au-text-primary)] md:text-4xl">
                {copy.title}
              </h1>
              <p className="max-w-xl text-sm font-normal leading-relaxed text-[var(--au-text-secondary)] md:text-base">
                {copy.benefitIntro}{' '}
                <strong className="font-semibold text-[var(--au-text-primary)]">{copy.benefitUse} </strong>
                <strong className="font-semibold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2">
                  {copy.benefitAccumulatePrefix}{RESERVA_SAUDE.monthlyCredits} {copy.benefitAccumulateSuffix}
                </strong>{' '}
                {copy.benefitTail}
              </p>
            </div>

            {/* BALANCE DISPLAY CARD */}
            <div className="w-full min-w-[280px] space-y-3 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-5 shadow-sm md:w-auto">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--au-text-muted)]">{copy.balanceAvailable}</span>
                <Coins className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-semibold tracking-tight text-[var(--au-text-primary)]">{balance}</span>
                <span className="text-sm font-semibold text-[var(--au-text-secondary)]">{copy.creditsUnit}</span>
              </div>
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-xs text-[var(--au-text-muted)]">
                  <span>{copy.capacityLabel}</span>
                  <span className="font-medium text-[var(--au-text-primary)]">{balance} / {maxCap} {copy.pointsUnit}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--au-sky-tint,#e0f2fe)]">
                  <div
                    className="h-full rounded-full bg-[var(--au-brand-primary,#0ea5e9)] transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </CardAM>

        {/* ── PAST DUE WARNING BANNER ───────────────────────────────────────────── */}
        {isCuidado && reserve?.subscription_status === 'past_due' && (
          <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-6 shadow-sm md:flex-row">
            <div className="flex items-start gap-4">
              <div className="rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-bg)] p-3 text-[var(--au-icon-danger,#e5002b)]">
                <AlertCircle className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[var(--au-danger-text)]">{copy.pastDueTitle}</h3>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--au-text-secondary)]">
                  {copy.pastDueDescPrefix}{RESERVA_SAUDE.monthlyCredits} {copy.pastDueDescSuffix}
                </p>
              </div>
            </div>
            <div className="w-full shrink-0 md:w-auto">
              <ButtonAM
                variant="primary"
                size="md"
                fullWidth
                onClick={() => setShowPixModal(true)}
                icon={<Sparkles className="h-4 w-4" />}
              >
                {copy.regularizePix}
              </ButtonAM>
            </div>
          </div>
        )}

        {/* ── NOT CUIDADO ALERT (UPSELL) ────────────────────────────────────────── */}
        {!isCuidado && (
          <CardAM variant="default" padding="md" className="flex flex-col items-center justify-between gap-4 p-6 md:flex-row">
            <div className="flex items-start gap-4">
              <div className="rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-3 text-[var(--au-icon-rx,#0ea5e9)]">
                <Shield className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold text-[var(--au-text-primary)]">{copy.upsellTitlePrefix} {monthlyPrice}{copy.perMonth}</h3>
                  <BadgeAM variant="success" size="sm">
                    {copy.paymentMethodsBadge}
                  </BadgeAM>
                </div>
                <p className="mt-0.5 text-sm text-[var(--au-text-muted)]">
                  {copy.upsellDescPrefix} {RESERVA_SAUDE.monthlyCredits} {copy.upsellDescSuffix}
                </p>
              </div>
            </div>
            <div className="w-full shrink-0 md:w-auto">
              <ButtonAM
                variant="primary"
                size="md"
                fullWidth
                onClick={() => setShowPixModal(true)}
              >
                <span>{copy.subscribePixPrefix} ({monthlyPrice})</span>
                <ArrowRight className="h-4 w-4" />
              </ButtonAM>
            </div>
          </CardAM>
        )}

        {/* ── SECCIÓN: VOUCHERS ATIVOS ─────────────────────────────────────────── */}
        {vouchers.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xl font-semibold text-[var(--au-text-primary)]">
                <Ticket className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
                {copy.activeVouchersTitle}
              </h2>
              <BadgeAM variant="primary" size="sm">
                {formatPlural(
                  activeLocale,
                  vouchers.length,
                  activeLocale === 'pt'
                    ? { one: '{n} disponível', other: '{n} disponíveis' }
                    : { one: '{n} disponible', other: '{n} disponibles' },
                )}
              </BadgeAM>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {vouchers.map((v) => (
                <CardAM
                  key={v.id}
                  variant="default"
                  padding="md"
                  className="relative space-y-3 overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--au-success-text)]">
                        {copy.voucherTag}
                      </span>
                      <h4 className="mt-0.5 text-base font-semibold text-[var(--au-text-primary)]">
                        {patientCatalogText(v.metadata.item_name, activeLocale) || copy.voucherDefaultService}
                      </h4>
                      <p className="text-xs text-[var(--au-text-muted)]">{patientCatalogText(v.metadata.partner_name, activeLocale)}</p>
                    </div>
                    <BadgeAM variant="success" size="sm" dot>
                      {v.status === 'issued' ? copy.voucherReady : v.status}
                    </BadgeAM>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-dashed border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-3.5">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-[var(--au-text-muted)]">{copy.voucherCodeLabel}</span>
                      <span className="font-mono text-lg font-bold tracking-wider text-[var(--au-text-primary)]">
                        {v.voucher_code}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(v.voucher_code)}
                      className="flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-3 py-2 text-xs font-semibold text-[var(--au-text-primary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                    >
                      {copiedVoucherCode === v.voucher_code ? (
                        <>
                          <Check className="h-4 w-4 text-[var(--au-icon-success,#00a846)]" />
                          <span className="text-[var(--au-success-text)]">{copy.copied}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
                          <span>{copy.copy}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between pt-1 text-xs text-[var(--au-text-muted)]">
                    <span>
                      {copy.validUntil}{' '}
                      {formatLocalDate(
                        activeLocale,
                        v.expires_at,
                        { day: '2-digit', month: '2-digit', year: 'numeric' },
                        localization.timeZone,
                      )}
                    </span>
                    <span>{v.credits_spent} {copy.creditsRedeemed}</span>
                  </div>
                </CardAM>
              ))}
            </div>
          </div>
        )}

        {/* ── SECCIÓN: CATÁLOGO DE RESGATE ─────────────────────────────────────── */}
        <div className="space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold text-[var(--au-text-primary)]">
              <Coins className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
              {copy.catalogTitle}
            </h2>
            <p className="text-sm text-[var(--au-text-muted)]">
              {copy.catalogDesc}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {catalog.map((item) => {
              const canAfford = balance >= item.redemption_credits
              const categoryVisual = getCategoryIcon(item.category)
              return (
                <CardAM
                  key={item.id}
                  variant={canAfford ? 'default' : 'ghost'}
                  padding="md"
                  interactive={canAfford}
                  className={`flex flex-col justify-between p-6 ${!canAfford ? 'opacity-80' : ''}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className={`rounded-xl border p-2.5 ${categoryVisual.wrapClass}`}>
                        {categoryVisual.icon}
                      </div>
                      <div className="text-right">
                        <span className="block text-xs text-[var(--au-text-muted)] line-through">
                          {formatBrl(item.market_reference_price_cents)}
                        </span>
                        <span className="text-[11px] font-semibold uppercase text-[var(--au-text-muted)]">{copy.marketPrice}</span>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-base font-semibold leading-snug text-[var(--au-text-primary)]">{patientCatalogText(item.name, activeLocale)}</h3>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--au-text-muted)]">{patientCatalogText(item.description, activeLocale)}</p>
                      )}
                    </div>
                    <p className="text-xs font-medium text-[var(--au-text-secondary)]">📍 {patientCatalogText(item.partner_name, activeLocale)}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--au-border)] pt-4">
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--au-text-muted)]">{copy.redemptionCost}</span>
                      <div className="flex items-baseline gap-1">
                        <span className="text-xl font-semibold text-[var(--au-text-primary)]">{item.redemption_credits}</span>
                        <span className="text-xs font-semibold text-[var(--au-text-muted)]">{copy.creditsSmall}</span>
                      </div>
                    </div>

                    <ButtonAM
                      variant={canAfford ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={!canAfford}
                      onClick={() => {
                        setSelectedItem(item)
                        setRedeemError(null)
                        setRedeemSuccessVoucher(null)
                      }}
                    >
                      <span>{canAfford ? copy.redeemBtn : copy.insufficientBalance}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </ButtonAM>
                  </div>
                </CardAM>
              )
            })}
          </div>
        </div>

        {/* ── SECCIÓN: LEDGER INMUTABLE (EXTRATO) ──────────────────────────────── */}
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="flex items-center gap-2 text-xl font-semibold text-[var(--au-text-primary)]">
              <Clock className="h-5 w-5 text-[var(--au-icon-orders,#6d28d9)]" />
              {copy.ledgerTitle}
            </h2>

            <div
              role="tablist"
              className="flex items-center gap-1.5 rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-1"
            >
              {[
                { id: 'all', label: copy.filterAll },
                { id: 'accrual', label: copy.filterAccrual },
                { id: 'redemption', label: copy.filterRedemption },
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedLedgerFilter === tab.id}
                  onClick={() => setSelectedLedgerFilter(tab.id as 'all' | 'accrual' | 'redemption')}
                  className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                    selectedLedgerFilter === tab.id
                      ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-xs'
                      : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-bg)] hover:text-[var(--au-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <MotionStatePanel stateKey={selectedLedgerFilter} role="tabpanel">
            <CardAM variant="default" padding="none" className="overflow-hidden">
              {filteredMovements.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--au-text-muted)]">
                  {copy.emptyLedger}
                </div>
              ) : (
                <div className="divide-y divide-[var(--au-border)]">
                  {filteredMovements.map((m) => {
                    const isPositive = m.amount_credits > 0
                    const isZero = m.amount_credits === 0
                    return (
                      <div key={m.id} className="flex items-center justify-between gap-4 p-4 transition-colors hover:bg-[var(--au-sky-subtle,#f0f9ff)]/60">
                        <div className="flex items-center gap-3">
                          <div className={`rounded-xl border p-2 ${
                            isPositive
                              ? 'border-[var(--au-success-border)] bg-[var(--au-success-surface)] text-[var(--au-icon-success,#00a846)]'
                              : isZero
                                ? 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)]'
                                : 'border-[#ddd6fe] bg-[#f5f3ff] text-[var(--au-icon-orders,#6d28d9)]'
                          }`}>
                            {isPositive ? <Sparkles className="h-4 w-4" /> : isZero ? <CheckCircle2 className="h-4 w-4" /> : <Ticket className="h-4 w-4" />}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-[var(--au-text-primary)]">
                              {m.kind === 'monthly_benefit_accrual' && `${copy.kindAccrualPrefix}${RESERVA_SAUDE.monthlyCredits})`}
                              {m.kind === 'benefit_consumed' && copy.kindConsumed}
                              {m.kind === 'redeem_specialist' && `${copy.kindRedeemSpecialistPrefix}${patientCatalogText(m.metadata.item_name, activeLocale) || copy.kindRedeemDefaultConsult})`}
                              {m.kind === 'redeem_laboratory' && copy.kindRedeemLab}
                              {m.kind === 'redeem_pharmacy' && copy.kindRedeemPharmacy}
                              {!['monthly_benefit_accrual', 'benefit_consumed', 'redeem_specialist', 'redeem_laboratory', 'redeem_pharmacy'].includes(m.kind) && m.kind}
                            </p>
                            <p className="text-xs text-[var(--au-text-muted)]">
                              {formatLocalDate(
                                activeLocale,
                                m.created_at,
                                {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                },
                                localization.timeZone,
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className={`text-sm font-semibold ${
                            isPositive
                              ? 'text-[var(--au-success-text)]'
                              : isZero
                                ? 'text-[var(--au-text-muted)]'
                                : 'text-[var(--au-text-primary)]'
                          }`}>
                            {isPositive ? `+${m.amount_credits}` : isZero ? '0' : m.amount_credits} {copy.pointsUnit}
                          </span>
                          <span className="block text-xs font-normal text-[var(--au-text-muted)]">
                            {copy.balancePrefix} {m.balance_after} {copy.pointsUnit}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardAM>
          </MotionStatePanel>
        </div>

        {/* ── MODAL DE RESGATE ─────────────────────────────────────────────────── */}
        <AnimatePresence>
          {selectedItem && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
              <motion.div
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-md space-y-5 rounded-3xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-6 shadow-2xl"
              >
                {!redeemSuccessVoucher ? (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <BadgeAM variant="primary" size="sm">{copy.confirmRedeemBadge}</BadgeAM>
                        <h3 className="mt-2 text-xl font-semibold text-[var(--au-text-primary)]">{patientCatalogText(selectedItem.name, activeLocale)}</h3>
                        <p className="text-xs text-[var(--au-text-muted)]">{patientCatalogText(selectedItem.partner_name, activeLocale)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedItem(null)}
                        aria-label={copy.closeAria}
                        className="rounded-full border border-[var(--au-border)] px-2.5 py-1 text-sm font-bold text-[var(--au-text-secondary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:text-[var(--au-text-primary)]"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="space-y-2 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4">
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--au-text-secondary)]">{copy.benefitCostLabel}</span>
                        <span className="font-semibold text-[var(--au-text-primary)]">{selectedItem.redemption_credits} {copy.creditsUnit}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--au-text-secondary)]">{copy.currentBalanceLabel}</span>
                        <span className="font-semibold text-[var(--au-text-primary)]">{balance} {copy.creditsSmall}</span>
                      </div>
                      <div className="flex justify-between border-t border-[var(--au-sky-border,#bae6fd)] pt-2 text-sm">
                        <span className="text-[var(--au-text-secondary)]">{copy.balanceAfterLabel}</span>
                        <span className="font-bold text-[var(--au-text-primary)]">{balance - selectedItem.redemption_credits} {copy.creditsSmall}</span>
                      </div>
                    </div>

                    {redeemError && (
                      <StateFeedback
                        kind="error"
                        locale={activeLocale}
                        compact
                        description={redeemError}
                      />
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <ButtonAM
                        variant="secondary"
                        size="md"
                        fullWidth
                        onClick={() => setSelectedItem(null)}
                      >
                        {copy.cancel}
                      </ButtonAM>
                      <ButtonAM
                        variant="primary"
                        size="md"
                        fullWidth
                        loading={redeeming}
                        loadingLabel={copy.processing}
                        locale={activeLocale}
                        onClick={handleRedeem}
                      >
                        {copy.confirmRedeemBtn}
                      </ButtonAM>
                    </div>
                  </>
                ) : (
                  <div className="space-y-4 py-2 text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--au-success-border)] bg-[var(--au-success-surface)] text-[var(--au-icon-success,#00a846)]">
                      <CheckCircle2 className="h-8 w-8" />
                    </div>
                    <div>
                      <h3 className="text-xl font-semibold text-[var(--au-text-primary)]">{copy.voucherIssuedTitle}</h3>
                      <p className="mt-1 text-xs text-[var(--au-text-muted)]">
                        {copy.voucherIssuedDesc}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-dashed border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--au-text-muted)]">{copy.voucherCodeLabel}</span>
                      <span className="mt-1 block font-mono text-2xl font-bold tracking-widest text-[var(--au-text-primary)]">
                        {redeemSuccessVoucher.voucher_code}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--au-text-muted)]">
                      {copy.voucherValidityNote}
                    </p>

                    <ButtonAM
                      variant="primary"
                      size="md"
                      fullWidth
                      onClick={() => {
                        setSelectedItem(null)
                        setRedeemSuccessVoucher(null)
                      }}
                    >
                      {copy.doneBtn}
                    </ButtonAM>
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ── PIX CHECKOUT MODAL ──────────────────────────────────────────────── */}
        <PixCheckoutModal
          isOpen={showPixModal}
          onClose={() => setShowPixModal(false)}
          type="subscription"
          locale={activeLocale}
          onSuccess={() => {
            setShowPixModal(false)
            fetchData()
          }}
        />
      </div>
    </MotionProvider>
  )
}
