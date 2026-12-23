import { describe, expect, it } from 'vitest'
import {
  buildQueueStatusPresentation,
  formatEstimatedWait,
  formatQueuePosition,
  parsePharmacyQueueStatus,
  resolveQueueDisplayMode,
  type PharmacyQueueStatus,
} from './queue-status'

const FORBIDDEN_PLACEHOLDERS = [
  'A confirmar',
  'Por confirmar',
  'Sem estimativa',
  'Sin estimación',
]

function makeSnapshot(overrides: Partial<PharmacyQueueStatus> = {}): PharmacyQueueStatus {
  return {
    found: true,
    request_id: 'req-1',
    status: 'searching',
    care_country: 'BR',
    tier_requested: 'general',
    queue_position: 2,
    requests_ahead: 1,
    position_basis: 'searching_fifo',
    present_doctors_count: 1,
    attending_doctors_count: 1,
    free_doctors_count: 0,
    assumed_avg_minutes: 8,
    estimated_minutes: 16,
    estimate_basis: 'present_doctors_formula',
    computed_at: '2026-12-23T03:00:00.000Z',
    ...overrides,
  }
}

describe('pharmacy queue-status parser and presentation', () => {
  it('parses valid server queueStatus payloads and rejects invalid or not-found payloads', () => {
    const parsed = parsePharmacyQueueStatus(makeSnapshot())
    expect(parsed).toEqual(makeSnapshot())

    expect(parsePharmacyQueueStatus(null)).toBeNull()
    expect(parsePharmacyQueueStatus([])).toBeNull()
    expect(parsePharmacyQueueStatus({ found: false })).toBeNull()
    expect(parsePharmacyQueueStatus({ found: true, request_id: '', status: 'searching', queue_position: 1, estimated_minutes: 2 })).toBeNull()
    expect(parsePharmacyQueueStatus({ found: true, request_id: 'req-1', status: 'searching', queue_position: -1, estimated_minutes: 2 })).toBeNull()
  })

  it('never fabricates #1 or minutes when server values are missing', () => {
    expect(formatQueuePosition(0)).toBe('—')
    expect(formatQueuePosition(3)).toBe('#3')
    expect(formatEstimatedWait(0)).toBe('—')
    expect(formatEstimatedWait(12)).toBe('~12 min')
    expect(resolveQueueDisplayMode(2, false)).toBe('confirmed')
    expect(resolveQueueDisplayMode(0, false)).toBe('calculating')
    expect(resolveQueueDisplayMode(0, true)).toBe('unavailable')
  })

  it('renders confirmed FIFO position and present-doctors estimate basis in PT and ES', () => {
    const pt = buildQueueStatusPresentation({
      queueStatus: makeSnapshot({ care_country: 'BR', queue_position: 2, estimated_minutes: 16 }),
      requestStatus: 'searching',
      careCountry: 'BR',
      onDutyDoctorCount: 1,
      isLoaded: true,
      hasError: false,
      isPortuguese: true,
    })
    expect(pt.stateKind).toBe('searching')
    expect(pt.positionMode).toBe('confirmed')
    expect(pt.positionLabel).toBe('#2')
    expect(pt.positionBasisLabel).toBe('Fila real · Brasil')
    expect(pt.estimateMode).toBe('confirmed')
    expect(pt.estimateLabel).toBe('~16 min')
    expect(pt.estimateBasisLabel).toBe('Base: #2 · 1 em plantão (1 atend.) · ~8 min')
    expect(pt.doctorsSummaryLabel).toBe('1 em plantão · 1 atendendo · 0 livre(s)')

    const es = buildQueueStatusPresentation({
      queueStatus: makeSnapshot({
        care_country: 'AR',
        queue_position: 1,
        requests_ahead: 0,
        present_doctors_count: 2,
        attending_doctors_count: 1,
        free_doctors_count: 1,
        estimated_minutes: 2,
        estimate_basis: 'free_doctor_available',
      }),
      requestStatus: 'searching',
      careCountry: 'AR',
      onDutyDoctorCount: 2,
      isLoaded: true,
      hasError: false,
      isPortuguese: false,
    })
    expect(es.stateKind).toBe('searching')
    expect(es.positionLabel).toBe('#1')
    expect(es.positionBasisLabel).toBe('Fila real · Argentina')
    expect(es.estimateLabel).toBe('~2 min')
    expect(es.estimateBasisLabel).toBe('Base: 1 libre(s) · ~8 min/consulta')
    expect(es.doctorsSummaryLabel).toBe('2 en guardia · 1 atendiendo · 1 libre(s)')
  })

  it('differentiates zero doctors present while still showing transparent baseline estimate', () => {
    const presentation = buildQueueStatusPresentation({
      queueStatus: makeSnapshot({
        care_country: 'AR',
        queue_position: 2,
        present_doctors_count: 0,
        attending_doctors_count: 0,
        free_doctors_count: 0,
        estimated_minutes: 16,
        estimate_basis: 'no_present_doctors_baseline',
      }),
      requestStatus: 'searching',
      careCountry: 'AR',
      onDutyDoctorCount: 0,
      isLoaded: true,
      hasError: false,
      isPortuguese: false,
    })

    expect(presentation.stateKind).toBe('no_doctors')
    expect(presentation.statusLabel).toBe('Sin médicos en guardia ahora')
    expect(presentation.positionLabel).toBe('#2')
    expect(presentation.estimateLabel).toBe('~16 min')
    expect(presentation.estimateBasisLabel).toBe('Base: sin médico en guardia · #2 × 8 min')
  })

  it('differentiates pending_payment projected, matched assigned, expired, calculating, and technical error states', () => {
    const projected = buildQueueStatusPresentation({
      queueStatus: makeSnapshot({
        status: 'pending_payment',
        position_basis: 'pending_payment_projected',
        queue_position: 3,
        estimated_minutes: 24,
      }),
      requestStatus: 'pending_payment',
      careCountry: 'BR',
      onDutyDoctorCount: 1,
      isLoaded: true,
      hasError: false,
      isPortuguese: true,
    })
    expect(projected.stateKind).toBe('pending_payment')
    expect(projected.positionLabel).toBe('#3')
    expect(projected.positionBasisLabel).toBe('Prevista após pagamento · Brasil')

    const assigned = buildQueueStatusPresentation({
      queueStatus: makeSnapshot({
        status: 'matched',
        position_basis: 'matched_assigned',
        estimate_basis: 'matched_connecting',
        queue_position: 1,
        estimated_minutes: 1,
      }),
      requestStatus: 'matched',
      careCountry: 'BR',
      onDutyDoctorCount: 1,
      isLoaded: true,
      hasError: false,
      isPortuguese: true,
    })
    expect(assigned.stateKind).toBe('assigned')
    expect(assigned.statusLabel).toBe('Médico designado')
    expect(assigned.positionBasisLabel).toBe('Médico aceitou')
    expect(assigned.estimateBasisLabel).toBe('Preparando videochamada')

    const expired = buildQueueStatusPresentation({
      queueStatus: null,
      requestStatus: 'expired',
      careCountry: 'AR',
      onDutyDoctorCount: 0,
      isLoaded: true,
      hasError: false,
      isPortuguese: false,
    })
    expect(expired.stateKind).toBe('expired')

    const calculating = buildQueueStatusPresentation({
      queueStatus: null,
      requestStatus: 'searching',
      careCountry: 'BR',
      onDutyDoctorCount: 1,
      isLoaded: false,
      hasError: false,
      isPortuguese: true,
    })
    expect(calculating.positionMode).toBe('calculating')
    expect(calculating.positionLabel).toBe('Calculando…')
    expect(calculating.estimateMode).toBe('calculating')
    expect(calculating.estimateLabel).toBe('Calculando…')

    const unavailable = buildQueueStatusPresentation({
      queueStatus: null,
      requestStatus: 'searching',
      careCountry: 'BR',
      onDutyDoctorCount: 1,
      isLoaded: true,
      hasError: true,
      isPortuguese: true,
    })
    expect(unavailable.stateKind).toBe('error')
    expect(unavailable.positionMode).toBe('unavailable')
    expect(unavailable.positionLabel).toBe('Indisponível')
    expect(unavailable.estimateMode).toBe('unavailable')
    expect(unavailable.estimateLabel).toBe('Indisponível')

    for (const sample of [projected, assigned, expired, calculating, unavailable]) {
      const combined = JSON.stringify(sample)
      for (const forbidden of FORBIDDEN_PLACEHOLDERS) {
        expect(combined).not.toContain(forbidden)
      }
    }
  })
})
