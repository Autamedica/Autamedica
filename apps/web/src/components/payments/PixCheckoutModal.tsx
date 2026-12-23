import { patientErrorMessage } from '@/i18n/patient-errors'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { QrCode, Copy, Check, Clock, ShieldCheck, CheckCircle2, Loader2, AlertCircle, RefreshCw } from 'lucide-react'
import { createBrowserClient } from '@autamedica/auth'
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { formatMoneyFromCents } from '@/lib/payments/money'

export interface PixCheckoutModalProps {
  isOpen: boolean
  onClose: () => void
  type: 'appointment' | 'subscription' | 'wallet_topup'
  appointmentId?: string
  patientCpf?: string
  amountCents?: number
  onSuccess?: () => void
  locale?: Locale
}

interface PixData {
  paymentId: number
  status: string
  qrCode: string
  qrCodeBase64: string
  ticketUrl: string
  expiresAt: string
  amountCents: number
  currency: string
}

export const PixCheckoutModal: React.FC<PixCheckoutModalProps> = ({
  isOpen,
  onClose,
  type,
  appointmentId,
  patientCpf,
  amountCents,
  onSuccess,
  locale,
}) => {
  const effectiveLocale = resolveClientLocale(locale)
  const copy = getClientI18n(effectiveLocale).dict.patientPortal.pixCheckout
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pixData, setPixData] = useState<PixData | null>(null)
  const [copied, setCopied] = useState(false)
  const [isApproved, setIsApproved] = useState(false)
  const [timeLeft, setTimeLeft] = useState<string>('')
  const isPollingRef = useRef(false)

  // 1. Generar cobro Pix al abrir el modal
  const generatePix = useCallback(async () => {
    setLoading(true)
    setError(null)
    setPixData(null)
    setIsApproved(false)
    try {
      const res = await fetch('/api/payments/pix/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, appointmentId, patientCpf, amountCents }),
      })

      const resJson = await res.json()
      if (!res.ok) {
        setError(patientErrorMessage(resJson.error?.message ?? resJson.message, effectiveLocale, copy.generateErrorFallback))
        return
      }

      const payload = resJson.data ?? resJson
      setPixData(payload)
    } catch (err: unknown) {
      setError(patientErrorMessage(err, effectiveLocale, copy.unexpectedError))
    } finally {
      setLoading(false)
    }
  }, [type, appointmentId, patientCpf, amountCents, effectiveLocale, copy.generateErrorFallback, copy.unexpectedError])

  useEffect(() => {
    if (isOpen) {
      generatePix()
    } else {
      setPixData(null)
      setIsApproved(false)
      setError(null)
    }
  }, [isOpen, generatePix])

  // 2. Temporizador de cuenta regresiva
  useEffect(() => {
    if (!pixData?.expiresAt) return
    const interval = setInterval(() => {
      const remaining = new Date(pixData.expiresAt).getTime() - Date.now()
      if (remaining <= 0) {
        setTimeLeft(copy.expired)
        clearInterval(interval)
      } else {
        const totalSecs = Math.floor(remaining / 1000)
        const hours = Math.floor(totalSecs / 3600)
        const mins = Math.floor((totalSecs % 3600) / 60)
        const secs = totalSecs % 60

        if (hours > 0) {
          setTimeLeft(`${hours}h ${mins < 10 ? '0' : ''}${mins}m`)
        } else {
          setTimeLeft(`${mins}:${secs < 10 ? '0' : ''}${secs}`)
        }
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [pixData?.expiresAt, copy.expired])

  // 3. Escucha en Tiempo Real con Supabase Realtime + Polling Fallback
  useEffect(() => {
    if (!isOpen || !pixData || isApproved) return

    let isMounted = true
    let realtimeChannel: ReturnType<ReturnType<typeof createBrowserClient>['channel']> | null = null

    try {
      const supabase = createBrowserClient()
      const tableToListen = type === 'appointment' ? 'appointment_payments' : 'patient_subscriptions'
      const filterClause = type === 'appointment' && appointmentId
        ? `appointment_id=eq.${appointmentId}`
        : undefined

      const channelBuilder = supabase
        .channel(`pix_realtime_${pixData.paymentId}`)

      if (filterClause) {
        realtimeChannel = channelBuilder
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: tableToListen, filter: filterClause },
            (payload: { new?: { status?: string } }) => {
              const status = payload.new?.status
              if (status === 'approved' || status === 'active') {
                if (isMounted) {
                  setIsApproved(true)
                  setTimeout(() => {
                    onSuccess?.()
                  }, 1800)
                }
              }
            },
          )
          .subscribe()
      } else {
        // Para suscripciones el polling garantiza la consulta segura autenticada
        realtimeChannel = null
      }
    } catch (realtimeErr) {
      console.warn('[PixCheckoutModal] Realtime subscription fallback to polling', realtimeErr)
    }

    // Polling de respaldo cada 3.5 segundos
    const pollInterval = setInterval(async () => {
      if (isPollingRef.current || isApproved) return
      isPollingRef.current = true

      try {
        const statusRes = await fetch(`/api/payments/pix/${pixData.paymentId}/status`)
        if (statusRes.ok) {
          const statusJson = await statusRes.json()
          if (statusJson.status === 'approved' || statusJson.status === 'active') {
            if (isMounted) {
              setIsApproved(true)
              clearInterval(pollInterval)
              setTimeout(() => {
                onSuccess?.()
              }, 1800)
            }
          }
        }
      } catch (pollErr) {
        console.warn('[PixCheckoutModal] Polling error', pollErr)
      } finally {
        isPollingRef.current = false
      }
    }, 3500)

    return () => {
      isMounted = false
      clearInterval(pollInterval)
      if (realtimeChannel) {
        try {
          const supabase = createBrowserClient()
          supabase.removeChannel(realtimeChannel)
        } catch {
          // ignore channel removal error on unmount
        }
      }
    }
  }, [isOpen, pixData, isApproved, type, appointmentId, onSuccess])

  const copyToClipboard = () => {
    if (!pixData?.qrCode) return
    navigator.clipboard.writeText(pixData.qrCode)
    setCopied(true)
    setTimeout(() => setCopied(false), 3000)
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-3xl bg-[var(--au-bg)] p-6 md:p-7 shadow-2xl border border-[var(--au-sky-border,#bae6fd)] overflow-hidden text-[var(--au-text-primary)]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--au-sky-border,#bae6fd)]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)] border border-[var(--au-sky-border,#bae6fd)]">
              <QrCode className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--au-text-primary)]">{copy.title}</h3>
              <p className="text-xs text-[var(--au-text-muted)] font-medium">{copy.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--au-text-secondary)] hover:text-[var(--au-text-primary)] text-sm font-bold p-2 rounded-full hover:bg-[var(--au-sky-subtle,#f0f9ff)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
            aria-label={copy.closeAria}
          >
            ✕
          </button>
        </div>

        {/* Contenido Principal */}
        <div className="py-4">
          {loading && (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-8 h-8 text-[var(--au-brand-primary,#0ea5e9)] animate-spin" />
              <p className="text-sm font-medium text-[var(--au-text-secondary)]">{copy.generating}</p>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-2xl bg-[var(--au-danger-surface)] border border-[var(--au-danger-border)] text-[var(--au-danger-text)] space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{copy.errorTitle}</span>
              </div>
              <p className="text-xs leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={generatePix}
                className="w-full py-2.5 bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {copy.retryBtn}
              </button>
            </div>
          )}

          {isApproved && (
            <div className="flex flex-col items-center justify-center py-8 gap-3 text-center animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-[var(--au-success-surface)] text-[var(--au-success-text)] flex items-center justify-center border border-[var(--au-success-border)] shadow-xs">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h4 className="text-xl font-bold text-[var(--au-text-primary)]">{copy.approvedTitle}</h4>
              <p className="text-xs text-[var(--au-text-secondary)] max-w-xs leading-relaxed">
                {type === 'subscription'
                  ? copy.approvedSubscriptionDesc
                  : copy.approvedAppointmentDesc}
              </p>
              <span className="text-xs text-[var(--au-text-primary)] font-semibold mt-1">{copy.updatingAccount}</span>
            </div>
          )}

          {!loading && !error && !isApproved && pixData && (
            <div className="space-y-4">
              {/* Valor e Timer */}
              <div className="flex items-center justify-between bg-[var(--au-surface)] px-4 py-3 rounded-2xl border border-[var(--au-sky-border,#bae6fd)]">
                <div>
                  <span className="text-[10px] font-bold text-[var(--au-text-muted)] uppercase tracking-wider block">
                    {type === 'subscription' ? copy.subscriptionLabel : copy.appointmentLabel}
                  </span>
                  <p className="text-xl font-bold tabular-nums text-[var(--au-text-primary)]">
                    {formatMoneyFromCents(pixData.amountCents, pixData.currency || 'BRL', effectiveLocale)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--au-text-secondary)] bg-[var(--au-bg)] px-3 py-1.5 rounded-xl border border-[var(--au-sky-border,#bae6fd)] shadow-xs">
                  <Clock className="w-3.5 h-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
                  <span>{copy.expiresIn} <strong className="text-[var(--au-text-primary)]">{timeLeft}</strong></span>
                </div>
              </div>

              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center p-4 bg-[var(--au-surface)] rounded-2xl border border-[var(--au-sky-border,#bae6fd)] shadow-2xs">
                {pixData.qrCodeBase64 ? (
                  <img
                    src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                    alt="QR Code Pix"
                    className="w-44 h-44 object-contain rounded-lg bg-white p-1 shadow-2xs"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center bg-[var(--au-sky-subtle,#f0f9ff)] rounded-lg text-[var(--au-text-muted)]">
                    <QrCode className="w-16 h-16" />
                  </div>
                )}
                <span className="text-[11px] text-[var(--au-text-secondary)] mt-2.5 font-medium">
                  {copy.scanInstruction}
                </span>
              </div>

              {/* Pix Copia e Cola */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--au-text-primary)]">{copy.copyPasteLabel}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={pixData.qrCode}
                    className="w-full text-xs font-mono bg-[var(--au-surface)] border border-[var(--au-sky-border,#bae6fd)] rounded-xl px-3 py-2.5 text-[var(--au-text-primary)] select-all truncate focus:outline-none focus:border-[var(--au-focus-ring)]"
                  />
                  <button
                    type="button"
                    onClick={copyToClipboard}
                    className={`shrink-0 px-4 py-2.5 rounded-xl font-semibold text-xs transition flex items-center gap-1.5 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      copied
                        ? 'bg-[var(--au-success-surface)] border border-[var(--au-success-border)] text-[var(--au-success-text)]'
                        : 'bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)] active:scale-[0.98]'
                    }`}
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? copy.copied : copy.copy}
                  </button>
                </div>
              </div>

              {/* Status de aguardo em tempo real */}
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-[var(--au-text-secondary)] pt-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--au-brand-primary,#0ea5e9)]" />
                <span>{copy.waitingStatus}</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[var(--au-text-muted)] border-t border-[var(--au-sky-border,#bae6fd)] pt-3">
          <ShieldCheck className="w-4 h-4 text-[var(--au-icon-rx,#0ea5e9)]" />
          <span>{copy.footerSecure}</span>
        </div>
      </div>
    </div>
  )
}
