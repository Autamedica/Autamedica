import { assertEquals } from '@std/assert'
import { resolveBillingCurrency } from '../_shared/billing-currency.ts'

Deno.test('care country alone selects currency, independent of the identity document', () => {
  assertEquals(resolveBillingCurrency({ patientCareCountry: 'BR', patientDni: '12345678' }), { ok: true, currency: 'BRL' })
  assertEquals(resolveBillingCurrency({ patientCareCountry: 'AR', patientCpf: '12345678909' }), { ok: true, currency: 'ARS' })
  for (const evidence of [{ patientCpf: '12345678909' }, { walletCurrency: 'ARS' }, { patientDni: '12345678' }, {}]) {
    assertEquals(resolveBillingCurrency(evidence), { ok: false, error: 'billing_currency_unresolved' })
  }
  assertEquals(resolveBillingCurrency({ walletCurrency: 'USD' }), { ok: false, error: 'billing_currency_unsupported' })
})

Deno.test('both markets reject a mismatched doctor, missing doctor jurisdiction or foreign wallet', () => {
  for (const [country, other, currency, foreign] of [['BR', 'AR', 'BRL', 'ARS'], ['AR', 'BR', 'ARS', 'BRL']]) {
    const patient = { patientCareCountry: country }
    const conflict = { ok: false, error: 'billing_currency_conflict' }
    assertEquals(resolveBillingCurrency({ ...patient, doctorCareCountry: country, walletCurrency: currency }), { ok: true, currency })
    assertEquals(resolveBillingCurrency({ ...patient, doctorCareCountry: other }), conflict)
    assertEquals(resolveBillingCurrency({ ...patient, doctorCareCountry: null }), conflict)
    assertEquals(resolveBillingCurrency({ ...patient, walletCurrency: foreign }), conflict)
  }
})
