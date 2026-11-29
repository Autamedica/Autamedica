import type { SupabaseClient } from '@supabase/supabase-js'
import { getRuntimeEnvValue } from '@/lib/runtime-env'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type JordanPaymentEventSource = 'webhook' | 'poll' | 'admin_reconcile'
export interface JordanMercadoPagoPayment {
  id: string | number
  status: string
  status_detail?: string | null
  transaction_amount: number
  currency_id: string
  external_reference?: string | null
  date_approved?: string | null
  date_last_updated?: string | null
  collector_id?: string | number | null
  metadata?: Record<string, unknown> | null
  fee_details?: Array<{ amount?: number | null }> | null
  transaction_details?: { net_received_amount?: number | null } | null
}
interface MercadoPagoAccount { id?: string | number; country_id?: string; site_id?: string }
export interface JordanPaymentApplyResult {
  handled: boolean; isJordanDispatch?: boolean; status?: string; review_required?: boolean;
  duplicate?: boolean; reason?: string; payment_event_id?: string;
  doctor_fee_reserved_minor?: number; commission_generated_minor?: number;
  platform_gross_margin_minor?: number; processor_fee_minor?: number | null
}
export function normalizeJordanProviderStatus(status: string): string {
  switch (status.toLowerCase()) {
    case 'approved': return 'approved'
    case 'pending': case 'in_process': case 'authorized': case 'pending_contingency': return 'pending'
    case 'rejected': return 'rejected'
    case 'cancelled': case 'canceled': return 'cancelled'
    case 'expired': return 'expired'
    case 'refunded': return 'under_review'
    case 'charged_back': case 'in_mediation': return 'under_review'
    default: return 'under_review'
  }
}
export function getJordanProviderFeeMinor(payment: JordanMercadoPagoPayment): number | null {
  const fees = payment.fee_details
  if (Array.isArray(fees) && fees.length > 0) {
    const amounts = fees.map((fee) => fee.amount)
    if (amounts.every((amount) => typeof amount === 'number' && Number.isFinite(amount) && amount >= 0)) {
      return Math.round(amounts.reduce((sum, amount) => sum + Number(amount), 0) * 100)
    }
  }
  const received = payment.transaction_details?.net_received_amount
  if (typeof received === 'number' && Number.isFinite(received) && received >= 0
      && Number.isFinite(payment.transaction_amount) && payment.transaction_amount >= received) {
    return Math.round((payment.transaction_amount - received) * 100)
  }
  return null
}
function resolveAccessToken(override?: string): string {
  const token = override ?? getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN')
  if (!token) throw new Error('jordan_mercadopago_access_token_missing')
  return token
}
export async function applyVerifiedJordanMercadoPagoPayment(
  admin: SupabaseClient,
  payment: JordanMercadoPagoPayment,
  options: { source: JordanPaymentEventSource; eventId?: string | null; accessToken?: string; dispatchId?: string },
): Promise<JordanPaymentApplyResult> {
  const externalReference = typeof payment.external_reference === 'string' ? payment.external_reference : ''
  const referenceMatch = /^pharm:([0-9a-f-]{36})$/i.exec(externalReference)
  const metadataDispatchId = typeof payment.metadata?.dispatch_id === 'string' ? payment.metadata.dispatch_id : ''
  const dispatchId = options.dispatchId ?? referenceMatch?.[1] ?? metadataDispatchId
  if (!UUID.test(dispatchId)) return { handled: false, reason: 'pharmacy_dispatch_reference_missing' }

  const { data: dispatch, error: dispatchError } = await admin.from('pharmacy_dispatch_requests')
    .select('id,care_country,tier_requested,referral_partner_id').eq('id', dispatchId).maybeSingle()
  if (dispatchError) throw dispatchError
  if (!dispatch?.referral_partner_id) return { handled: false, reason: 'not_a_commercial_jordan_dispatch' }
  const { data: partner, error: partnerError } = await admin.from('commercial_referral_partners')
    .select('code,active').eq('id', dispatch.referral_partner_id).maybeSingle()
  if (partnerError) throw partnerError
  if (partner?.code !== 'JORDAN') return { handled: false, reason: 'not_a_jordan_dispatch' }
  if (dispatch.care_country !== 'BR') {
    // A Jordan referral outside Brazil is an integrity violation. Do not
    // return "unhandled": the caller must not fall through to generic payment
    // reconciliation for a misattributed Jordan transaction.
    throw new Error('jordan_dispatch_country_mismatch')
  }
  if (dispatch.tier_requested !== 'general' || partner.active !== true) {
    // Do not fall through to the legacy generic reconciler for a BR Jordan
    // request whose eligibility/beneficiary state is inconsistent.
    throw new Error('jordan_dispatch_country_tier_or_partner_mismatch')
  }

  const token = resolveAccessToken(options.accessToken)
  const accountResponse = await fetch('https://api.mercadopago.com/users/me', {
    headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000),
  })
  if (!accountResponse.ok) throw new Error('jordan_mercadopago_seller_account_lookup_failed')
  const account = await accountResponse.json() as MercadoPagoAccount
  const paymentId = String(payment.id)
  const amountMinor = Number.isFinite(payment.transaction_amount) ? Math.round(payment.transaction_amount * 100) : -1
  const collectorId = payment.collector_id == null ? null : String(payment.collector_id)
  const sellerId = account.id == null ? null : String(account.id)
  const status = payment.status.toLowerCase()
  const lastUpdated = payment.date_last_updated ?? payment.date_approved ?? 'unknown'
  const idempotencyKey = `mp:${paymentId}:${status}:${lastUpdated}:${amountMinor}`
  const approvedAt = payment.date_approved && Number.isFinite(Date.parse(payment.date_approved))
    ? new Date(payment.date_approved).toISOString() : null
  const providerFeeMinor = getJordanProviderFeeMinor(payment)
  const netReceived = payment.transaction_details?.net_received_amount
  const netReceivedMinor = typeof netReceived === 'number' && Number.isFinite(netReceived) && netReceived >= 0
    ? Math.round(netReceived * 100) : null

  const { data, error } = await (admin as any).rpc('apply_jordan_payment_evidence', {
    p_dispatch_request_id: dispatchId,
    p_provider_payment_id: paymentId,
    p_provider_status: status,
    p_status_detail: payment.status_detail ?? null,
    p_amount_minor: amountMinor,
    p_currency: payment.currency_id,
    p_external_reference: externalReference,
    p_metadata_dispatch_id: metadataDispatchId,
    p_payment_type: typeof payment.metadata?.payment_type === 'string' ? payment.metadata.payment_type : null,
    p_provider_event_id: options.eventId ?? null,
    p_idempotency_key: idempotencyKey,
    p_event_source: options.source,
    p_date_approved: approvedAt,
    p_collector_id: collectorId,
    p_seller_id: sellerId,
    p_provider_country: account.country_id ?? null,
    p_provider_site: account.site_id ?? null,
    p_provider_fee_minor: providerFeeMinor,
    p_provider_net_received_minor: netReceivedMinor,
  })
  if (error) throw error
  const result = (Array.isArray(data) ? data[0] : data) as JordanPaymentApplyResult | null
  return result ?? { handled: false, reason: 'jordan_payment_evidence_result_missing' }
}
