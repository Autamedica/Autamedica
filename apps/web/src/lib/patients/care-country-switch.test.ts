import { describe, it, expect } from 'vitest'
import {
  getCareCountryCurrencyNotice,
  getCareCountrySwitchErrorCopy,
  getCareCountrySwitchSuccessMessage,
  isCareCountrySwitchBlockReason,
  parseCareCountrySwitchError,
  resolveCareCountryMarketLocale,
  type CareCountrySwitchBlockReason,
} from './care-country-switch'

describe('care-country-switch mapping and localized copy (#1277)', () => {
  it('maps every RPC blocking error code to its specific reason', () => {
    expect(parseCareCountrySwitchError('care_country_dispatch_pending_payment')).toBe(
      'dispatch_pending_payment',
    )
    expect(parseCareCountrySwitchError('care_country_appointment_payment_pending')).toBe(
      'appointment_payment_pending',
    )
    expect(parseCareCountrySwitchError('care_country_appointment_in_progress')).toBe(
      'appointment_in_progress',
    )
    expect(parseCareCountrySwitchError('care_country_visit_active')).toBe('guardia_in_progress')
    expect(parseCareCountrySwitchError('care_country_changed')).toBe('country_changed_concurrently')
    expect(parseCareCountrySwitchError('unexpected_network_error')).toBe('unknown')
    expect(parseCareCountrySwitchError(null)).toBe('unknown')
  })

  it('validates canonical block reasons strictly', () => {
    expect(isCareCountrySwitchBlockReason('dispatch_pending_payment')).toBe(true)
    expect(isCareCountrySwitchBlockReason('guardia_in_progress')).toBe(true)
    expect(isCareCountrySwitchBlockReason('random_reason')).toBe(false)
    expect(isCareCountrySwitchBlockReason(null)).toBe(false)
  })

  it('locks market locale to Spanish for AR and Portuguese for BR regardless of UI fallback', () => {
    expect(resolveCareCountryMarketLocale('AR', 'pt')).toBe('es')
    expect(resolveCareCountryMarketLocale('BR', 'es')).toBe('pt')
    expect(resolveCareCountryMarketLocale(null, 'pt')).toBe('pt')
    expect(resolveCareCountryMarketLocale(undefined, 'es')).toBe('es')
  })

  it('returns distinct non-generic messages for every blocking cause in ES (AR) and PT (BR)', () => {
    const reasons: CareCountrySwitchBlockReason[] = [
      'dispatch_pending_payment',
      'appointment_payment_pending',
      'appointment_in_progress',
      'guardia_in_progress',
      'country_changed_concurrently',
      'unknown',
    ]

    const esTitles = new Set<string>()
    const ptTitles = new Set<string>()

    for (const reason of reasons) {
      const es = getCareCountrySwitchErrorCopy(reason, 'es')
      const pt = getCareCountrySwitchErrorCopy(reason, 'pt')

      expect(es.title.length).toBeGreaterThan(10)
      expect(es.message.length).toBeGreaterThan(20)
      expect(pt.title.length).toBeGreaterThan(10)
      expect(pt.message.length).toBeGreaterThan(20)

      // Never leak Portuguese into AR Spanish copy or Spanish into BR Portuguese copy.
      expect(es.title).not.toMatch(/Não foi possível|Você tem|plantão/i)
      expect(es.message).not.toMatch(/Você|plantão|conclua/i)
      expect(pt.title).not.toMatch(/Tenés|guardia|turno/i)
      expect(pt.message).not.toMatch(/Podés|Finalizá|Completá/i)

      const expectCancel = reason === 'dispatch_pending_payment'
      expect(es.canCancelPendingDispatch).toBe(expectCancel)
      expect(pt.canCancelPendingDispatch).toBe(expectCancel)
      expect(Boolean(es.cancelActionLabel)).toBe(expectCancel)
      expect(Boolean(pt.cancelActionLabel)).toBe(expectCancel)

      esTitles.add(es.title)
      ptTitles.add(pt.title)
    }

    expect(esTitles.size).toBe(reasons.length)
    expect(ptTitles.size).toBe(reasons.length)
  })

  it('explains that credits and wallet remain in origin currency without conversion on AR->BR and BR->AR', () => {
    const noticeArEs = getCareCountryCurrencyNotice('AR', 'es')
    expect(noticeArEs).toContain('ARS')
    expect(noticeArEs).toContain('sin conversión')
    expect(noticeArEs).toContain('Argentina')

    const noticeBrPt = getCareCountryCurrencyNotice('BR', 'pt')
    expect(noticeBrPt).toContain('BRL')
    expect(noticeBrPt).toContain('sem conversão')
    expect(noticeBrPt).toContain('Brasil')

    const successArToBr = getCareCountrySwitchSuccessMessage('AR', 'BR', 'pt')
    expect(successArToBr).toContain('Brasil (BRL)')
    expect(successArToBr).toContain('ARS')
    expect(successArToBr).toContain('sem conversão')
    expect(successArToBr).toContain('Argentina')

    const successBrToAr = getCareCountrySwitchSuccessMessage('BR', 'AR', 'es')
    expect(successBrToAr).toContain('Argentina (ARS)')
    expect(successBrToAr).toContain('BRL')
    expect(successBrToAr).toContain('sin conversión')
    expect(successBrToAr).toContain('Brasil')
  })
})
