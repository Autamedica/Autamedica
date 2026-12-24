import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { getClientI18n, type Locale } from '@/i18n/index'
import { ApiError, fetchApi } from '@/lib/api-client'
import { resolvePublicClientEnv } from '@/lib/runtime-env'
import { captureSentryException } from '@/lib/observability/sentry'

type PaymentStatus =
  | 'not_started'
  | 'initializing'
  | 'pending'
  | 'approved'
  | 'refunded'
  | 'cancelled'
  | 'rejected'
  | 'failed'

interface MercadoPagoBrickInstance {
  unmount?: () => void
}

interface MercadoPagoBricksBuilder {
  create: (
    brickType: 'payment',
    containerId: string,
    config: Record<string, unknown>,
  ) => Promise<MercadoPagoBrickInstance>
}

interface MercadoPagoSdkInstance {
  bricks: () => MercadoPagoBricksBuilder
}

declare global {
  interface Window {
    MercadoPago?: new (publicKey: string, options?: { locale?: string }) => MercadoPagoSdkInstance
  }
}

const SAFE_PAYMENT_ERROR_CODE = /^[a-z][a-z0-9_]{2,80}$/

/**
 * Distinguishable, non-sensitive payment error code for the UI.
 * Only snake_case codes from our API/SDK pass through; anything else
 * collapses to the operation fallback so no raw provider text leaks.
 */
export function safePaymentErrorCode(cause: unknown, fallback: string): string {
  if (cause instanceof ApiError) {
    if (cause.code && SAFE_PAYMENT_ERROR_CODE.test(cause.code)) return cause.code
    if (SAFE_PAYMENT_ERROR_CODE.test(cause.message)) return cause.message
    return `checkout_http_${cause.status}`
  }
  if (cause instanceof Error && SAFE_PAYMENT_ERROR_CODE.test(cause.message)) {
    return cause.message
  }
  return fallback
}

export function formatPaymentError(copy: string, code: string): string {
  return `${copy} (Código: ${code})`
}

const MP_SDK_SRC = 'https://sdk.mercadopago.com/js/v2'

function loadMercadoPagoSdk(): Promise<NonNullable<typeof window.MercadoPago>> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('window_unavailable'))
      return
    }
    if (window.MercadoPago) {
      resolve(window.MercadoPago)
      return
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-mp-bricks-sdk="v2"]')
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.MercadoPago) resolve(window.MercadoPago)
        else reject(new Error('mp_sdk_missing'))
      }, { once: true })
      existing.addEventListener('error', () => reject(new Error('mp_sdk_load_failed')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = MP_SDK_SRC
    script.async = true
    script.dataset.mpBricksSdk = 'v2'
    script.onload = () => {
      if (window.MercadoPago) resolve(window.MercadoPago)
      else reject(new Error('mp_sdk_missing'))
    }
    script.onerror = () => reject(new Error('mp_sdk_load_failed'))
    document.head.appendChild(script)
  })
}

/**
 * Commercial-only widget: does not inspect video, diagnoses or documents.
 * For AR consultations, mounts Mercado Pago Checkout Bricks (Payment Brick)
 * using only the public key, while keeping Checkout Pro as fallback.
 * Never requests or collects a phone number.
 */
export function JordanPaymentWidget({
  dispatchId,
  guestToken,
  currency = 'BRL',
  amountMinor = 7900,
  countryCode = 'BR',
  locale,
  onStatusChange,
}: {
  dispatchId: string
  guestToken: string
  currency?: 'BRL' | 'ARS'
  amountMinor?: number
  countryCode?: 'BR' | 'AR'
  locale: Locale
  onStatusChange?: (status: PaymentStatus) => void
}) {
  const copy = getClientI18n(locale).dict.patientPortal.pharmacyPayment
  const brickContainerId = useId().replace(/:/g, '_')
  const amountLabel = new Intl.NumberFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    style: 'currency',
    currencyDisplay: 'code',
    currency,
    minimumFractionDigits: 2,
  }).format(amountMinor / 100)

  const [status, setStatus] = useState<PaymentStatus>('not_started')
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null)
  const [manualApprovalRequired, setManualApprovalRequired] = useState(false)
  const [busy, setBusy] = useState(false)
  const [brickLoading, setBrickLoading] = useState(false)
  const [bricksFallbackActive, setBricksFallbackActive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submittingRef = useRef(false)
  const idempotencyKeyRef = useRef<string | null>(null)
  const brickInstanceRef = useRef<MercadoPagoBrickInstance | null>(null)

  const publicKey = (
    (typeof import.meta !== 'undefined' && import.meta.env.PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY)
    || (typeof import.meta !== 'undefined' && import.meta.env.PUBLIC_MERCADOPAGO_PUBLIC_KEY)
    || (typeof window !== 'undefined' ? window.__ENV?.PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY : undefined)
    || (typeof window !== 'undefined' ? resolvePublicClientEnv().publicMercadoPagoArPublicKey : undefined)
    || ''
  ).trim()

  const bricksConfigErrorCode =
    countryCode === 'AR' && currency === 'ARS' && !publicKey
      ? 'bricks_public_key_missing'
      : null
  const useBricks = countryCode === 'AR' && currency === 'ARS' && Boolean(publicKey) && !bricksFallbackActive

  const refreshStatus = useCallback(async () => {
    try {
      const result = await fetchApi<{ status: PaymentStatus; manualApprovalRequired?: boolean }>(
        '/api/pharmacy/dispatch/payment/status',
        {
          method: 'POST',
          body: { requestId: dispatchId, accessToken: guestToken },
        },
      )
      setStatus(result.status)
      setManualApprovalRequired(result.manualApprovalRequired === true)
      onStatusChange?.(result.status)
      if (result.status === 'approved') {
        setCheckoutUrl(null)
        setError(null)
      }
    } catch {
      onStatusChange?.('not_started')
    }
  }, [dispatchId, guestToken, onStatusChange])

  useEffect(() => {
    void refreshStatus()
    const id = setInterval(() => { void refreshStatus() }, 8000)
    return () => clearInterval(id)
  }, [refreshStatus])

  const beginCheckout = useCallback(async (causeCode?: string) => {
    setBusy(true)
    setError(causeCode ? formatPaymentError(copy.checkoutError, causeCode) : null)
    try {
      const res = await fetchApi<{ status: PaymentStatus; checkoutUrl: string | null; manualApprovalRequired?: boolean }>(
        '/api/pharmacy/dispatch/payment/create',
        {
          method: 'POST',
          body: { requestId: dispatchId, accessToken: guestToken, currency },
        },
      )
      setStatus(res.status)
      setManualApprovalRequired(res.manualApprovalRequired === true)
      onStatusChange?.(res.status)
      setCheckoutUrl(res.checkoutUrl)
    } catch (cause) {
      captureSentryException(cause, {
        surface: 'pharmacy_payment_checkout',
        layer: 'client',
        owner: 'JordanPaymentWidget',
        tags: { country: countryCode, currency, operation: 'create_preference' },
        context: { amountMinor, dispatchIdPresent: Boolean(dispatchId) },
        fingerprint: ['pharmacy-payment-checkout', countryCode, 'create-preference'],
      })
      setError(formatPaymentError(
        copy.checkoutError,
        safePaymentErrorCode(cause, 'checkout_create_failed'),
      ))
    } finally {
      setBusy(false)
    }
  }, [amountMinor, copy.checkoutError, countryCode, currency, dispatchId, guestToken, onStatusChange])

  useEffect(() => {
    if (!useBricks || status === 'approved') return
    let cancelled = false
    setBrickLoading(true)
    setError(null)

    const mountBrick = async () => {
      try {
        const MercadoPagoCtor = await loadMercadoPagoSdk()
        if (cancelled) return
        const mp = new MercadoPagoCtor(publicKey, { locale: locale === 'pt' ? 'pt-BR' : 'es-AR' })
        const bricksBuilder = mp.bricks()
        const instance = await bricksBuilder.create('payment', brickContainerId, {
          initialization: {
            amount: amountMinor / 100,
          },
          customization: {
            paymentMethods: {
              creditCard: 'all',
              debitCard: 'all',
            },
            visual: {
              style: {
                theme: 'default',
              },
            },
          },
          callbacks: {
            onReady: () => {
              if (!cancelled) setBrickLoading(false)
            },
            onSubmit: async ({ formData }: { formData: Record<string, unknown> }) => {
              if (submittingRef.current) return Promise.reject(new Error('duplicate_submit'))
              submittingRef.current = true
              setBusy(true)
              setError(null)
              if (!idempotencyKeyRef.current) {
                idempotencyKeyRef.current = `bricks_${dispatchId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}_${Date.now().toString(36)}`
              }
              try {
                const res = await fetchApi<{ status: PaymentStatus }>(
                  '/api/pharmacy/dispatch/payment/bricks',
                  {
                    method: 'POST',
                    body: {
                      requestId: dispatchId,
                      accessToken: guestToken,
                      currency: 'ARS',
                      idempotencyKey: idempotencyKeyRef.current,
                      formData,
                    },
                  },
                )
                setStatus(res.status)
                onStatusChange?.(res.status)
                if (res.status === 'approved') {
                  idempotencyKeyRef.current = null
                }
                return Promise.resolve()
              } catch (cause) {
                captureSentryException(cause, {
                  surface: 'pharmacy_payment_bricks',
                  layer: 'client',
                  owner: 'JordanPaymentWidget',
                  tags: { country: 'AR', currency: 'ARS', operation: 'bricks_submit' },
                  fingerprint: ['pharmacy-payment-bricks', 'AR', 'bricks-submit'],
                })
                setError(formatPaymentError(
                  copy.checkoutError,
                  safePaymentErrorCode(cause, 'bricks_submit_failed'),
                ))
                return Promise.reject(cause)
              } finally {
                submittingRef.current = false
                setBusy(false)
              }
            },
            onError: (cause: unknown) => {
              if (!cancelled) {
                setBrickLoading(false)
                setBricksFallbackActive(true)
                void beginCheckout(safePaymentErrorCode(cause, 'mp_brick_error'))
              }
            },
          },
        })
        if (cancelled) {
          instance?.unmount?.()
          return
        }
        brickInstanceRef.current = instance
      } catch (cause) {
        if (!cancelled) {
          setBrickLoading(false)
          setBricksFallbackActive(true)
          void beginCheckout(safePaymentErrorCode(cause, 'mp_brick_mount_failed'))
        }
      }
    }

    void mountBrick()
    return () => {
      cancelled = true
      brickInstanceRef.current?.unmount?.()
      brickInstanceRef.current = null
    }
  }, [amountMinor, beginCheckout, brickContainerId, copy.checkoutError, dispatchId, guestToken, locale, onStatusChange, publicKey, status, useBricks])

  return (
    <aside
      className="mx-auto w-full max-w-sm rounded-2xl border border-sky-200 bg-white p-3.5 text-sm text-slate-900 shadow-sm"
      aria-label={copy.title}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-slate-900">Consulta médica</span>
        <strong className="text-base tabular-nums text-slate-900">{amountLabel}</strong>
      </div>
      {status === 'approved' ? (
        <p role="status" className="mt-2 text-sm font-semibold text-sky-600">{copy.confirmed}</p>
      ) : (
        <>
          {useBricks && (
            <div className="mt-3">
              {brickLoading && (
                <p role="status" className="mb-2 text-xs text-sky-600">
                  {locale === 'pt' ? 'Carregando pagamento no cartão…' : 'Cargando pago con tarjeta…'}
                </p>
              )}
              <div id={brickContainerId} data-testid="mercadopago-payment-brick" />
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBricksFallbackActive(true)
                  void beginCheckout()
                }}
                className="mt-2 w-full rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-600 hover:bg-sky-100 disabled:opacity-50"
              >
                {locale === 'pt' ? 'Usar Checkout Pro do Mercado Pago' : 'Usar Checkout Pro de Mercado Pago'}
              </button>
            </div>
          )}
          {bricksConfigErrorCode && !checkoutUrl && !manualApprovalRequired && !error && (
            <p role="alert" className="mt-2 text-xs text-sky-600">
              {formatPaymentError(copy.checkoutError, bricksConfigErrorCode)}
            </p>
          )}
          {!useBricks && (
            manualApprovalRequired ? (
              <p role="status" className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-slate-900">{copy.preparing}</p>
            ) : checkoutUrl ? (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-sky-500 px-4 py-3 font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                {copy.proceed}
              </a>
            ) : (
              <button
                onClick={() => void beginCheckout()}
                disabled={busy}
                type="button"
                className="mt-3 min-h-12 w-full rounded-xl bg-sky-500 px-4 py-3 font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
              >
                {busy ? copy.opening : copy.pay}
              </button>
            )
          )}
          {status === 'pending' && !manualApprovalRequired && (
            <p role="status" className="mt-2 text-xs text-slate-600">{copy.pending}</p>
          )}
          {status === 'refunded' && (
            <p role="status" className="mt-2 text-xs text-slate-600">{copy.refunded}</p>
          )}
          {status === 'rejected' && (
            <p role="status" className="mt-2 text-xs text-sky-600">{copy.rejected}</p>
          )}
          {status === 'cancelled' && (
            <p role="status" className="mt-2 text-xs text-slate-600">{copy.cancelled}</p>
          )}
          {status === 'failed' && (
            <p role="status" className="mt-2 text-xs text-sky-600">{copy.failed}</p>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-sky-600">{error}</p>
          )}
        </>
      )}
    </aside>
  )
}
