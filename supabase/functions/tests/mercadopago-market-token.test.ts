import { assertEquals, assertRejects } from 'jsr:@std/assert'
import {
  ARGENTINA_MERCADOPAGO_BROKER_BASE_URL,
  ARGENTINA_MERCADOPAGO_BROKER_PATH,
  ARGENTINA_MERCADOPAGO_BROKER_URL,
  createArgentinaBrokerPreference,
  createMercadoPagoBrokerHeaders,
  getMercadoPagoMarketToken,
  resolveMercadoPagoMarketExecution,
  type MercadoPagoMarketExecution,
} from '../_shared/mercadopago-market-token.ts'

const TEST_BROKER_SECRET = 'ab'.repeat(32)

Deno.test('resolveMercadoPagoMarketExecution maps AR and ARS identically to companies broker (GUEST_TOKEN_SECRET)', () => {
  const byCountry = resolveMercadoPagoMarketExecution('AR')
  const byCurrency = resolveMercadoPagoMarketExecution('ars')
  const expected: MercadoPagoMarketExecution = {
    ok: true,
    market: 'AR',
    currency: 'ARS',
    boundary: 'argentina_company_broker_mla',
    credentialOwner: 'autamedica-companies',
    secretName: 'GUEST_TOKEN_SECRET',
    brokerBaseUrl: ARGENTINA_MERCADOPAGO_BROKER_BASE_URL,
    brokerPath: ARGENTINA_MERCADOPAGO_BROKER_PATH,
    brokerUrl: ARGENTINA_MERCADOPAGO_BROKER_URL,
  }

  assertEquals(byCountry, expected)
  assertEquals(byCurrency, expected)
})

Deno.test('resolveMercadoPagoMarketExecution maps BR and BRL identically to MERCADOPAGO_ACCESS_TOKEN_BR', () => {
  const byCountry = resolveMercadoPagoMarketExecution('BR')
  const byCurrency = resolveMercadoPagoMarketExecution('brl')
  const expected: MercadoPagoMarketExecution = {
    ok: true,
    market: 'BR',
    currency: 'BRL',
    boundary: 'brazil_web_mlb',
    credentialOwner: 'autamedica-web',
    secretName: 'MERCADOPAGO_ACCESS_TOKEN_BR',
  }

  assertEquals(byCountry, expected)
  assertEquals(byCurrency, expected)
})

Deno.test('resolveMercadoPagoMarketExecution fails closed on unknown market or currency', () => {
  for (const market of ['UY', 'USD', 'CLP', '', '   ', null, undefined]) {
    assertEquals(resolveMercadoPagoMarketExecution(market), {
      ok: false,
      error: 'mercadopago_market_unsupported',
    })
  }
})

Deno.test('createMercadoPagoBrokerHeaders signs using the exact HMAC-SHA256 manifest verified by empresa.autamedica.com', async () => {
  const rawBody = JSON.stringify({ action: 'create_appointment_preference', amountMinor: 1500000 })
  const headers = await createMercadoPagoBrokerHeaders(
    'POST',
    ARGENTINA_MERCADOPAGO_BROKER_PATH,
    rawBody,
    (name) => name === 'GUEST_TOKEN_SECRET' ? TEST_BROKER_SECRET : undefined,
  )

  const timestamp = headers['x-autamedica-broker-timestamp']
  const signature = headers['x-autamedica-broker-signature']
  assertEquals(/^\d{10}$/.test(timestamp), true)
  assertEquals(/^[0-9a-f]{64}$/.test(signature), true)

  const manifest = ['POST', ARGENTINA_MERCADOPAGO_BROKER_PATH, timestamp, rawBody].join('\n')
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(TEST_BROKER_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const expectedBytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest))
  const expectedHex = Array.from(new Uint8Array(expectedBytes), (b) => b.toString(16).padStart(2, '0')).join('')
  assertEquals(signature, expectedHex)
})

Deno.test('createMercadoPagoBrokerHeaders rejects missing or malformed GUEST_TOKEN_SECRET', async () => {
  await assertRejects(
    () => createMercadoPagoBrokerHeaders('POST', ARGENTINA_MERCADOPAGO_BROKER_PATH, '{}', () => undefined),
    Error,
    'mercadopago_broker_signing_secret_missing',
  )
  await assertRejects(
    () => createMercadoPagoBrokerHeaders('POST', ARGENTINA_MERCADOPAGO_BROKER_PATH, '{}', () => 'not-hex'),
    Error,
    'mercadopago_broker_signing_secret_missing',
  )
})

Deno.test('createArgentinaBrokerPreference returns actionable missing-secret failure without network calls', async () => {
  let calledFetch = false
  const result = await createArgentinaBrokerPreference(
    {
      action: 'create_appointment_preference',
      appointmentId: '11111111-1111-4111-8111-111111111111',
      patientId: '22222222-2222-4222-8222-222222222222',
      doctorId: '33333333-3333-4333-8333-333333333333',
      amountMinor: 1500000,
    },
    () => undefined,
    () => {
      calledFetch = true
      throw new Error('fetch must not be called when signing secret is missing')
    },
  )

  assertEquals(calledFetch, false)
  assertEquals(result, {
    ok: false,
    code: 'mercadopago_broker_signing_secret_missing',
  })
})

Deno.test('MercadoPago direct market token helper never mixes ARS with BRL and fails closed on generic token', () => {
  const keys: Record<string, string> = {
    MERCADOPAGO_ACCESS_TOKEN_BR: 'br-only',
    MERCADOPAGO_ACCESS_TOKEN_AR: 'ar-only',
    MERCADOPAGO_ACCESS_TOKEN: 'old-unsafe-generic',
  }
  const read = (key: string) => keys[key]
  assertEquals(getMercadoPagoMarketToken('BRL', read), 'br-only')
  assertEquals(getMercadoPagoMarketToken('ARS', read), 'ar-only')

  const readOnlyGeneric = (key: string) => key === 'MERCADOPAGO_ACCESS_TOKEN'
    ? 'generic-must-not-be-used'
    : undefined
  assertEquals(getMercadoPagoMarketToken('BRL', readOnlyGeneric), null)
  assertEquals(getMercadoPagoMarketToken('ARS', readOnlyGeneric), null)
})
