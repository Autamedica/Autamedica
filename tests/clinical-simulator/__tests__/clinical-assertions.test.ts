import { describe, expect, it } from 'vitest'
import { evaluateClinicalAssertions } from '../assertions/clinical-assertions'
import type { ClinicalVerificationSnapshot } from '../assertions/supabase-verifier'
import { EventCoordinator } from '../engine/event-coordinator'

function buildHealthySnapshot(
  overrides: Partial<ClinicalVerificationSnapshot> = {},
): ClinicalVerificationSnapshot {
  return {
    scenarioId: 'SIM-2026-000123',
    correlationId: 'corr-0001',
    country: 'AR',
    expectedPatientId: 'patient-1',
    dispatchRequest: {
      id: 'req-1',
      scenarioId: 'SIM-2026-000123',
      correlationId: 'corr-0001',
      patientId: 'patient-1',
      patientDocument: '90123456',
      patientPhone: '+5491155000001',
      careCountry: 'AR',
      status: 'completed',
      assignedDoctorId: 'doctor-1',
      assignedDoctorIdsHistory: ['doctor-1'],
      cloudflareRoomId: 'cf-room-1',
      hasRecoverySessionToken: true,
      recoveryAttemptsSucceeded: 0,
    },
    payments: [
      {
        id: 'pay-1',
        dispatchRequestId: 'req-1',
        providerPaymentId: 'mp-1',
        status: 'approved',
        amount: 15000,
        currency: 'ARS',
        webhookDeliveries: 1,
      },
    ],
    documents: [
      {
        id: 'doc-1',
        patientId: 'patient-1',
        doctorId: 'doctor-1',
        careCountry: 'AR',
        documentKind: 'prescription',
        storedTable: 'prescriptions',
        provider: 'farmalink',
        cuir: 'CUIR-AR-000123',
        rawCategory: 'receta',
        signatureStatus: 'signed',
        registeredAsSigned: true,
        publiclyVerifiable: true,
      },
    ],
    webHistory: {
      channel: 'web',
      consultationIds: ['req-1'],
      documentIds: ['doc-1'],
      documentStatuses: { 'doc-1': 'signed' },
    },
    androidHistory: {
      channel: 'android',
      consultationIds: ['req-1'],
      documentIds: ['doc-1'],
      documentStatuses: { 'doc-1': 'signed' },
    },
    pharmacyValidation: {
      pharmacyCode: 'FARM-AR-01',
      receivedDocumentId: 'doc-1',
      receivedCuir: 'CUIR-AR-000123',
      receivedPatientId: 'patient-1',
      verificationValid: true,
      country: 'AR',
    },
    providersUsed: ['mercadopago', 'farmalink'],
    doctorLicenseTypesUsed: ['MN'],
    patientDocumentTypesUsed: ['DNI'],
    sessionLostAndRecovered: false,
    ...overrides,
  }
}

function buildHealthyTimeline() {
  const coord = new EventCoordinator('SIM-2026-000123', 'corr-0001')
  coord.emit({
    actorId: 'patient-1',
    role: 'patient',
    channel: 'android',
    phase: 'intake',
    action: 'requested',
    status: 'completed',
  })
  coord.emit({
    actorId: 'doctor-1',
    role: 'doctor',
    channel: 'web',
    phase: 'assignment',
    action: 'claimed',
    status: 'completed',
  })
  return coord.getTimeline()
}

describe('10 Automatic Clinical Integrity Assertions', () => {
  it('passes all 10 controls on a consistent clinical consultation snapshot', () => {
    const results = evaluateClinicalAssertions(buildHealthySnapshot(), buildHealthyTimeline())
    expect(results).toHaveLength(10)
    for (const r of results) {
      expect(r.passed).toBe(true)
      expect(r.skipped).toBe(false)
    }
  })

  it('catches identity leak when a document belongs to a different patient', () => {
    const base = buildHealthySnapshot()
    const firstDoc = base.documents[0]
    if (!firstDoc) throw new Error('Expected fixture document')
    const snapshot = buildHealthySnapshot({
      documents: [{ ...firstDoc, patientId: 'other-patient-999' }],
    })
    const control = evaluateClinicalAssertions(snapshot, buildHealthyTimeline()).find(
      (r) => r.control === 'identity',
    )
    expect(control?.passed).toBe(false)
  })

  it('catches double doctor assignment on the same consultation', () => {
    const base = buildHealthySnapshot()
    const baseReq = base.dispatchRequest
    if (!baseReq) throw new Error('Expected fixture dispatchRequest')
    const snapshot = buildHealthySnapshot({
      dispatchRequest: {
        ...baseReq,
        assignedDoctorIdsHistory: ['doctor-1', 'doctor-2'],
      },
    })
    const control = evaluateClinicalAssertions(snapshot, buildHealthyTimeline()).find(
      (r) => r.control === 'assignment',
    )
    expect(control?.passed).toBe(false)
  })

  it('catches double payment charge and cross-country currency mismatch', () => {
    const base = buildHealthySnapshot()
    const firstPay = base.payments[0]
    if (!firstPay) throw new Error('Expected fixture payment')
    const doubleCharge = buildHealthySnapshot({
      payments: [firstPay, { ...firstPay, id: 'pay-2', providerPaymentId: 'mp-2' }],
    })
    expect(
      evaluateClinicalAssertions(doubleCharge, buildHealthyTimeline()).find(
        (r) => r.control === 'payments',
      )?.passed,
    ).toBe(false)

    const wrongCurrency = buildHealthySnapshot({
      payments: [{ ...firstPay, currency: 'BRL' }],
    })
    expect(
      evaluateClinicalAssertions(wrongCurrency, buildHealthyTimeline()).find(
        (r) => r.control === 'payments',
      )?.passed,
    ).toBe(false)
  })

  it('catches lost patient from queue when session loss was not recovered', () => {
    const base = buildHealthySnapshot()
    const baseReq = base.dispatchRequest
    if (!baseReq) throw new Error('Expected fixture dispatchRequest')
    const snapshot = buildHealthySnapshot({
      sessionLostAndRecovered: true,
      dispatchRequest: {
        ...baseReq,
        hasRecoverySessionToken: false,
        recoveryAttemptsSucceeded: 0,
      },
    })
    const control = evaluateClinicalAssertions(snapshot, buildHealthyTimeline()).find(
      (r) => r.control === 'queue',
    )
    expect(control?.passed).toBe(false)
  })

  it('catches Brazilian atestado misclassified as a prescription', () => {
    const snapshot = buildHealthySnapshot({
      country: 'BR',
      providersUsed: ['mercadopago', 'memed', 'vidaas'],
      doctorLicenseTypesUsed: ['CRM'],
      patientDocumentTypesUsed: ['CPF'],
      documents: [
        {
          id: 'doc-atestado-bad',
          patientId: 'patient-1',
          doctorId: 'doctor-1',
          careCountry: 'BR',
          documentKind: 'prescription',
          storedTable: 'memed_prescriptions',
          provider: 'memed',
          rawCategory: 'atestado',
          signatureStatus: 'signed',
          registeredAsSigned: true,
          publiclyVerifiable: true,
        },
      ],
    })
    const control = evaluateClinicalAssertions(snapshot, buildHealthyTimeline()).find(
      (r) => r.control === 'prescriptions',
    )
    expect(control?.passed).toBe(false)
  })

  it('catches rejected signature improperly registered as signed or publicly verifiable', () => {
    const base = buildHealthySnapshot()
    const firstDoc = base.documents[0]
    if (!firstDoc) throw new Error('Expected fixture document')
    const snapshot = buildHealthySnapshot({
      documents: [
        {
          ...firstDoc,
          signatureStatus: 'rejected',
          registeredAsSigned: true,
          publiclyVerifiable: false,
        },
      ],
    })
    const control = evaluateClinicalAssertions(snapshot, buildHealthyTimeline()).find(
      (r) => r.control === 'signature',
    )
    expect(control?.passed).toBe(false)
  })

  it('catches AR/BR jurisdiction cross-contamination in both directions', () => {
    const arWithMemed = buildHealthySnapshot({
      country: 'AR',
      providersUsed: ['mercadopago', 'memed'],
      patientDocumentTypesUsed: ['CPF'],
    })
    expect(
      evaluateClinicalAssertions(arWithMemed, buildHealthyTimeline()).find(
        (r) => r.control === 'jurisdiction',
      )?.passed,
    ).toBe(false)

    const brWithFarmalink = buildHealthySnapshot({
      country: 'BR',
      providersUsed: ['mercadopago', 'farmalink'],
      doctorLicenseTypesUsed: ['MN'],
    })
    expect(
      evaluateClinicalAssertions(brWithFarmalink, buildHealthyTimeline()).find(
        (r) => r.control === 'jurisdiction',
      )?.passed,
    ).toBe(false)
  })

  it('catches Web vs Android history state divergence', () => {
    const snapshot = buildHealthySnapshot({
      androidHistory: {
        channel: 'android',
        consultationIds: ['req-1'],
        documentIds: ['doc-1'],
        documentStatuses: { 'doc-1': 'pending' },
      },
    })
    const control = evaluateClinicalAssertions(snapshot, buildHealthyTimeline()).find(
      (r) => r.control === 'history_parity',
    )
    expect(control?.passed).toBe(false)
  })

  it('catches pharmacy receiving wrong document or broken audit correlation', () => {
    const base = buildHealthySnapshot()
    const basePharmacy = base.pharmacyValidation
    if (!basePharmacy) throw new Error('Expected fixture pharmacyValidation')
    const wrongPharmacy = buildHealthySnapshot({
      pharmacyValidation: {
        ...basePharmacy,
        receivedDocumentId: 'doc-other-999',
        receivedCuir: 'CUIR-OTHER',
        verificationValid: false,
      },
    })
    expect(
      evaluateClinicalAssertions(wrongPharmacy, buildHealthyTimeline()).find(
        (r) => r.control === 'pharmacy',
      )?.passed,
    ).toBe(false)

    // Empty timeline fails audit control
    expect(
      evaluateClinicalAssertions(base, []).find((r) => r.control === 'audit')?.passed,
    ).toBe(false)
  })
})
