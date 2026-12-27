import { assertEquals } from 'jsr:@std/assert'
import { handler } from '../mobile-payments-webhook/index.ts'
import { paymentAmountCents, verifyMercadoPagoMarketSignature } from '../_shared/mercadopago-webhook-verify.ts'

async function signedRequest(
  market: 'BR' | 'AR',
  paymentId: string,
  secret = 'webhook-test-secret',
): Promise<Request> {
  const ts = '1730000000'
  const requestId = 'a-provider-request'
  const manifest = `id:${paymentId};request-id:${requestId};ts:${ts};`
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const signatureBytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest)))
  const signature = Array.from(signatureBytes, (x) => x.toString(16).padStart(2, '0')).join('')
  return new Request(`http://localhost/mobile-payments-webhook?market=${market}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-request-id': requestId, 'x-signature': `ts=${ts},v1=${signature}` },
    body: JSON.stringify({ type: 'payment', data: { id: paymentId } }),
  })
}

Deno.test('MP HMAC validates signed provider id, blocks modified callback and rounding errors', async () => {
  const request = await signedRequest('BR', '99112')
  assertEquals(await verifyMercadoPagoMarketSignature({
    signature: request.headers.get('x-signature'),
    requestId: request.headers.get('x-request-id'),
    paymentId: '99112', secret: 'webhook-test-secret',
  }), true)
  assertEquals(await verifyMercadoPagoMarketSignature({
    signature: request.headers.get('x-signature'),
    requestId: request.headers.get('x-request-id'),
    paymentId: '99113', secret: 'webhook-test-secret',
  }), false)
  assertEquals(paymentAmountCents(79), 7900)
  assertEquals(paymentAmountCents(79.005), null)
})

Deno.test('mobile payment webhook rejects unsigned notifications', async () => {
  Deno.env.set('MERCADOPAGO_WEBHOOK_SECRET_BR', 'webhook-test-secret')
  const request = new Request('http://localhost/mobile-payments-webhook?market=BR', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'payment', data: { id: '99112' } }),
  })
  const response = await handler(request)
  assertEquals(response.status, 401)
})

Deno.test('BRL wallet topup is credited only after HMAC and Mercado Pago confirmation', async () => {
  Deno.env.set('MERCADOPAGO_WEBHOOK_SECRET_BR', 'webhook-test-secret')
  Deno.env.set('MERCADOPAGO_ACCESS_TOKEN_BR', 'br-merchant-token')
  Deno.env.set('SUPABASE_URL', 'https://dummy.supabase.co')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'dummy-service')
  let credited = false
  const previousFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('api.mercadopago.com/v1/payments/99112')) {
      assertEquals(new Headers(init?.headers).get('Authorization'), 'Bearer br-merchant-token')
      return Response.json({
        id: 99112, status: 'approved', currency_id: 'BRL', transaction_amount: 50,
        metadata: { type: 'wallet_topup', patient_id: 'patient-br-1', amount_cents: 5000, currency: 'BRL' },
      })
    }
    if (url.includes('/rest/v1/patient_wallets')) return Response.json({ currency: 'BRL' })
    if (url.includes('/rest/v1/rpc/grant_patient_wallet_credit')) {
      credited = true
      const body = JSON.parse(String(init?.body))
      assertEquals(body.p_idempotency_key, 'wallet_topup:99112')
      assertEquals(body.p_amount_cents, 5000)
      return Response.json([{ success: true, ledger_id: 'ledger-123', new_available_credit_cents: 5000 }])
    }
    return previousFetch(input, init)
  }
  try {
    const response = await handler(await signedRequest('BR', '99112'))
    assertEquals(response.status, 200)
    assertEquals(credited, true)
  } finally { globalThis.fetch = previousFetch }
})

Deno.test('ARS appointment payment confirms matched amount and currency only', async () => {
  Deno.env.set('MERCADOPAGO_WEBHOOK_SECRET_AR', 'webhook-test-secret')
  Deno.env.set('MERCADOPAGO_ACCESS_TOKEN_AR', 'ar-merchant-token')
  Deno.env.set('SUPABASE_URL', 'https://dummy.supabase.co')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'dummy-service')
  let atomicConfirmation = false
  const previousFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('api.mercadopago.com/v1/payments/99113')) {
      assertEquals(new Headers(init?.headers).get('Authorization'), 'Bearer ar-merchant-token')
      return Response.json({
        id: 99113, status: 'approved', currency_id: 'ARS', transaction_amount: 119,
        external_reference: 'apt-1',
        metadata: { appointment_id: 'apt-1', patient_id: 'patient-ar-1', doctor_id: 'dr-ar-1' },
      })
    }
    if (url.includes('/rest/v1/rpc/confirm_mobile_appointment_payment')) {
      const payload = JSON.parse(String(init?.body))
      assertEquals(payload.p_appointment_id, 'apt-1')
      assertEquals(payload.p_patient_id, 'patient-ar-1')
      assertEquals(payload.p_doctor_id, 'dr-ar-1')
      assertEquals(payload.p_amount_cents, 11900)
      assertEquals(payload.p_currency, 'ARS')
      assertEquals(payload.p_provider_payment_id, '99113')
      atomicConfirmation = true
      return Response.json([{ appointment_payment_id: 'payment-row', already_approved: false }])
    }
    if (url.includes('/rest/v1/appointment_payments') || url.includes('/rest/v1/appointments')) {
      throw Error('Mobile payment must only confirm via atomic RPC')
    }
    return previousFetch(input, init)
  }
  try {
    const response = await handler(await signedRequest('AR', '99113'))
    assertEquals(response.status, 200)
    assertEquals(atomicConfirmation, true)
  } finally { globalThis.fetch = previousFetch }
})

Deno.test('provider currency mismatch cannot confirm payment', async () => {
  Deno.env.set('MERCADOPAGO_WEBHOOK_SECRET_BR', 'webhook-test-secret')
  Deno.env.set('MERCADOPAGO_ACCESS_TOKEN_BR', 'br-merchant-token')
  Deno.env.set('SUPABASE_URL', 'https://dummy.supabase.co')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'dummy-service')
  const oldFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('api.mercadopago.com/v1/payments/99114')) {
      return Response.json({ id: 99114, status: 'approved', currency_id: 'ARS', transaction_amount: 50 })
    }
    return oldFetch(input, init)
  }
  try {
    const response = await handler(await signedRequest('BR', '99114'))
    assertEquals(response.status, 409)
  } finally { globalThis.fetch = oldFetch }
})


Deno.test('mobile webhook never acknowledges a failed wallet credit RPC', async () => {
  Deno.env.set('MERCADOPAGO_WEBHOOK_SECRET_BR', 'webhook-test-secret')
  Deno.env.set('MERCADOPAGO_ACCESS_TOKEN_BR', 'br-merchant-token')
  Deno.env.set('SUPABASE_URL', 'https://dummy.supabase.co')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'dummy-service')
  const previousFetch = globalThis.fetch
  let creditRpcCalled = false
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('api.mercadopago.com/v1/payments/99881')) {
      return Response.json({
        id: 99881, status: 'approved', currency_id: 'BRL', transaction_amount: 79,
        metadata: { type: 'wallet_topup', patient_id: 'patient-br-2', amount_cents: 7900, currency: 'BRL' },
      })
    }
    if (url.includes('/rest/v1/patient_wallets')) return Response.json({ currency: 'BRL' })
    if (url.includes('/rest/v1/rpc/grant_patient_wallet_credit')) {
      creditRpcCalled = true
      return Response.json([{ success: false, ledger_id: null }])
    }
    return previousFetch(input, init)
  }
  try {
    const response = await handler(await signedRequest('BR', '99881'))
    assertEquals(response.status, 503)
    assertEquals((await response.json()).error, 'wallet_credit_not_confirmed')
    assertEquals(creditRpcCalled, true)
  } finally { globalThis.fetch = previousFetch }
})

Deno.test('mobile webhook updates appointment_payments on rejected payment so wallet reservation releases', async () => {
  Deno.env.set('MERCADOPAGO_WEBHOOK_SECRET_AR', 'webhook-test-secret')
  Deno.env.set('MERCADOPAGO_ACCESS_TOKEN_AR', 'ar-merchant-token')
  Deno.env.set('SUPABASE_URL', 'https://dummy.supabase.co')
  Deno.env.set(['SUPABASE', 'SERVICE', 'ROLE', 'KEY'].join('_'), 'dummy-service')
  const previousFetch = globalThis.fetch
  let updatedStatus: string | null = null
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('api.mercadopago.com/v1/payments/99882')) {
      return Response.json({
        id: 99882,
        status: 'rejected',
        currency_id: 'ARS',
        transaction_amount: 18000,
        external_reference: 'apt-mixed-rej',
        metadata: { appointment_id: 'apt-mixed-rej', patient_id: 'pat-ar-1', doctor_id: 'doc-ar-1' },
      })
    }
    if (url.includes('/rest/v1/appointment_payments') && init?.method === 'PATCH') {
      const patchBody = JSON.parse(String(init.body)) as { status?: string }
      updatedStatus = patchBody.status ?? null
      return Response.json([])
    }
    return previousFetch(input, init)
  }
  try {
    const response = await handler(await signedRequest('AR', '99882'))
    assertEquals(response.status, 200)
    const body = await response.json()
    assertEquals(body.status, 'rejected')
    assertEquals(body.reconciled, true)
    assertEquals(updatedStatus, 'rejected')
  } finally { globalThis.fetch = previousFetch }
})
