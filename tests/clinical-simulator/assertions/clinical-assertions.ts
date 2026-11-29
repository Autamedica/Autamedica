import type { SimulationEvent } from '../engine/event-coordinator'
import type { ClinicalVerificationSnapshot } from './supabase-verifier'

export type ClinicalControlId =
  | 'identity'
  | 'assignment'
  | 'payments'
  | 'queue'
  | 'prescriptions'
  | 'signature'
  | 'jurisdiction'
  | 'history_parity'
  | 'pharmacy'
  | 'audit'

export type ControlSeverity = 'critical' | 'warning'

export interface ClinicalAssertionResult {
  readonly control: ClinicalControlId
  readonly label: string
  readonly passed: boolean
  readonly skipped: boolean
  readonly severity: ControlSeverity
  readonly expected: string
  readonly actual: string
  readonly evidence: Readonly<Record<string, unknown>>
}

const AR_ONLY_PROVIDERS = new Set(['farmalink'])
const BR_ONLY_PROVIDERS = new Set(['memed', 'vidaas'])

/**
 * Runs all 10 automatic clinical integrity controls required by the
 * AutaMedica Clinical Operations Simulator specification.
 */
export function evaluateClinicalAssertions(
  snapshot: ClinicalVerificationSnapshot,
  timeline: readonly SimulationEvent[],
): readonly ClinicalAssertionResult[] {
  return [
    checkIdentity(snapshot),
    checkAssignment(snapshot),
    checkPayments(snapshot),
    checkQueueResilience(snapshot),
    checkPrescriptionClassification(snapshot),
    checkSignatureIntegrity(snapshot),
    checkJurisdictionIsolation(snapshot),
    checkHistoryParity(snapshot),
    checkPharmacyDelivery(snapshot),
    checkAuditTrail(snapshot, timeline),
  ]
}

function checkIdentity(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  if (snapshot.documents.length === 0) {
    return {
      control: 'identity',
      label: 'Identidad',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'Cada documento pertenece al paciente correcto',
      actual: 'Sin documentos emitidos en este escenario (control omitido)',
      evidence: { expectedPatientId: snapshot.expectedPatientId, documentCount: 0 },
    }
  }

  const mismatched = snapshot.documents.filter(
    (doc) => doc.patientId !== snapshot.expectedPatientId,
  )

  return {
    control: 'identity',
    label: 'Identidad',
    passed: mismatched.length === 0,
    skipped: false,
    severity: 'critical',
    expected: 'Cada documento pertenece al paciente correcto',
    actual:
      mismatched.length === 0
        ? `${snapshot.documents.length} documento(s) asignados al paciente ${snapshot.expectedPatientId}`
        : `FUGA DE IDENTIDAD: ${mismatched.length} documento(s) pertenecen a otro paciente`,
    evidence: {
      expectedPatientId: snapshot.expectedPatientId,
      checkedDocumentIds: snapshot.documents.map((d) => d.id),
      mismatchedDocumentIds: mismatched.map((d) => d.id),
    },
  }
}

function checkAssignment(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  const req = snapshot.dispatchRequest
  if (!req) {
    return {
      control: 'assignment',
      label: 'Asignación',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'Una consulta no termina con dos médicos asignados',
      actual: 'Sin solicitud de despacho en este escenario (control omitido)',
      evidence: {},
    }
  }

  const uniqueDoctors = [...new Set(req.assignedDoctorIdsHistory)]
  const hasMultipleDoctors = uniqueDoctors.length > 1
  const consistentCurrent =
    req.assignedDoctorId === null || uniqueDoctors.includes(req.assignedDoctorId)
  const passed = !hasMultipleDoctors && consistentCurrent

  return {
    control: 'assignment',
    label: 'Asignación',
    passed,
    skipped: false,
    severity: 'critical',
    expected: 'Una consulta no termina con dos médicos asignados',
    actual: passed
      ? `Asignación única válida (${uniqueDoctors.length} médico asignado)`
      : `DOBLE ASIGNACIÓN DETECTADA: ${uniqueDoctors.length} médicos distintos (${uniqueDoctors.join(', ')})`,
    evidence: {
      requestId: req.id,
      assignedDoctorId: req.assignedDoctorId,
      uniqueDoctors,
      status: req.status,
    },
  }
}

function checkPayments(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  if (snapshot.payments.length === 0) {
    return {
      control: 'payments',
      label: 'Pagos',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'No hay doble cobro',
      actual: 'Sin transacciones de pago en este escenario (control omitido)',
      evidence: {},
    }
  }

  const approvedPayments = snapshot.payments.filter((p) => p.status === 'approved')
  const expectedCurrency = snapshot.country === 'BR' ? 'BRL' : 'ARS'
  const wrongCurrency = snapshot.payments.filter((p) => p.currency !== expectedCurrency)
  const passed = approvedPayments.length <= 1 && wrongCurrency.length === 0

  return {
    control: 'payments',
    label: 'Pagos',
    passed,
    skipped: false,
    severity: 'critical',
    expected: 'No hay doble cobro y moneda coherente con la jurisdicción',
    actual: passed
      ? `${approvedPayments.length} pago aprobado (${expectedCurrency}), sin doble cobro`
      : approvedPayments.length > 1
        ? `DOBLE COBRO DETECTADO: ${approvedPayments.length} pagos aprobados para la misma consulta`
        : `MONEDA INVÁLIDA: esperado ${expectedCurrency}, encontrado ${wrongCurrency.map((p) => p.currency).join(', ')}`,
    evidence: {
      totalPaymentRecords: snapshot.payments.length,
      approvedCount: approvedPayments.length,
      expectedCurrency,
      webhookDeliveries: snapshot.payments.map((p) => p.webhookDeliveries),
    },
  }
}

function checkQueueResilience(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  const req = snapshot.dispatchRequest
  if (!req) {
    return {
      control: 'queue',
      label: 'Cola',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'Los pacientes no desaparecen por perder la sesión',
      actual: 'Sin cola de despacho activa en este escenario (control omitido)',
      evidence: {},
    }
  }

  const survivedSessionLoss =
    !snapshot.sessionLostAndRecovered ||
    (req.hasRecoverySessionToken &&
      req.recoveryAttemptsSucceeded >= 1 &&
      req.status !== 'cancelled')
  const hasDurableRecord = req.id.length > 0 && req.patientId === snapshot.expectedPatientId
  const passed = survivedSessionLoss && hasDurableRecord

  return {
    control: 'queue',
    label: 'Cola',
    passed,
    skipped: false,
    severity: 'critical',
    expected: 'Los pacientes no desaparecen por perder la sesión',
    actual: passed
      ? snapshot.sessionLostAndRecovered
        ? `Sesión recuperada preservando request ${req.id} en estado '${req.status}'`
        : `Solicitud ${req.id} persistida en estado '${req.status}' con token de recuperación=${req.hasRecoverySessionToken}`
      : `PACIENTE PERDIDO DE COLA tras caída de sesión (request=${req.id}, status=${req.status})`,
    evidence: {
      requestId: req.id,
      status: req.status,
      hasRecoverySessionToken: req.hasRecoverySessionToken,
      recoveryAttemptsSucceeded: req.recoveryAttemptsSucceeded,
      sessionLostAndRecovered: snapshot.sessionLostAndRecovered,
    },
  }
}

function checkPrescriptionClassification(
  snapshot: ClinicalVerificationSnapshot,
): ClinicalAssertionResult {
  if (snapshot.documents.length === 0) {
    return {
      control: 'prescriptions',
      label: 'Recetas',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'Un atestado no se clasifica como receta',
      actual: 'Sin documentos clínicos emitidos (control omitido)',
      evidence: {},
    }
  }

  const misclassified = snapshot.documents.filter((doc) => {
    const raw = (doc.rawCategory ?? '').toLowerCase()
    const isAtestadoPayload =
      raw.includes('atestado') || raw.includes('certificado') || doc.documentKind === 'certificate'
    const storedAsPrescription =
      doc.storedTable === 'prescriptions' ||
      doc.storedTable === 'memed_prescriptions' ||
      doc.documentKind === 'prescription'

    return isAtestadoPayload && storedAsPrescription
  })

  return {
    control: 'prescriptions',
    label: 'Recetas',
    passed: misclassified.length === 0,
    skipped: false,
    severity: 'critical',
    expected: 'Un atestado no se clasifica como receta',
    actual:
      misclassified.length === 0
        ? `Clasificación clínica correcta en ${snapshot.documents.length} documento(s)`
        : `ERROR DE CLASIFICACIÓN: ${misclassified.length} atestado(s)/certificado(s) almacenado(s) como receta`,
    evidence: {
      documentsChecked: snapshot.documents.map((d) => ({
        id: d.id,
        kind: d.documentKind,
        rawCategory: d.rawCategory ?? null,
        storedTable: d.storedTable,
      })),
      misclassifiedIds: misclassified.map((d) => d.id),
    },
  }
}

function checkSignatureIntegrity(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  if (snapshot.documents.length === 0) {
    return {
      control: 'signature',
      label: 'Firma',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'No se registra como firmado un documento rechazado',
      actual: 'Sin documentos sujetos a firma en este escenario (control omitido)',
      evidence: {},
    }
  }

  const invalidSigned = snapshot.documents.filter(
    (doc) =>
      doc.signatureStatus !== 'signed' && (doc.registeredAsSigned || doc.publiclyVerifiable),
  )

  return {
    control: 'signature',
    label: 'Firma',
    passed: invalidSigned.length === 0,
    skipped: false,
    severity: 'critical',
    expected: 'No se registra como firmado un documento rechazado',
    actual:
      invalidSigned.length === 0
        ? `Integridad de firma verificada en ${snapshot.documents.length} documento(s)`
        : `FALLO CRÍTICO DE FIRMA: ${invalidSigned.length} documento(s) rechazado(s)/no firmado(s) marcado(s) como firmado o verificable`,
    evidence: {
      documentsChecked: snapshot.documents.map((d) => ({
        id: d.id,
        signatureStatus: d.signatureStatus,
        registeredAsSigned: d.registeredAsSigned,
        publiclyVerifiable: d.publiclyVerifiable,
      })),
      invalidSignedIds: invalidSigned.map((d) => d.id),
    },
  }
}

function checkJurisdictionIsolation(
  snapshot: ClinicalVerificationSnapshot,
): ClinicalAssertionResult {
  const leaks: string[] = []

  if (snapshot.country === 'AR') {
    for (const provider of snapshot.providersUsed) {
      if (BR_ONLY_PROVIDERS.has(provider)) leaks.push(`AR utilizó proveedor BR '${provider}'`)
    }
    for (const lic of snapshot.doctorLicenseTypesUsed) {
      if (lic === 'CRM') leaks.push('AR utilizó matrícula CRM de Brasil')
    }
    for (const docType of snapshot.patientDocumentTypesUsed) {
      if (docType === 'CPF') leaks.push('AR utilizó CPF de Brasil')
    }
    for (const doc of snapshot.documents) {
      if (doc.careCountry !== 'AR' || doc.storedTable === 'memed_prescriptions') {
        leaks.push(`Documento ${doc.id} con reglas BR en escenario AR`)
      }
    }
  } else {
    for (const provider of snapshot.providersUsed) {
      if (AR_ONLY_PROVIDERS.has(provider)) leaks.push(`BR utilizó proveedor AR '${provider}'`)
    }
    for (const lic of snapshot.doctorLicenseTypesUsed) {
      if (lic === 'MN' || lic === 'MP') leaks.push(`BR utilizó matrícula AR '${lic}'`)
    }
    for (const docType of snapshot.patientDocumentTypesUsed) {
      if (docType === 'DNI') leaks.push('BR utilizó DNI de Argentina')
    }
    for (const doc of snapshot.documents) {
      if (doc.careCountry !== 'BR' || Boolean(doc.cuir?.startsWith('CUIR-AR'))) {
        leaks.push(`Documento ${doc.id} con reglas AR en escenario BR`)
      }
    }
  }

  return {
    control: 'jurisdiction',
    label: 'Jurisdicción',
    passed: leaks.length === 0,
    skipped: false,
    severity: 'critical',
    expected: 'AR no utiliza reglas BR y viceversa',
    actual:
      leaks.length === 0
        ? `Aislamiento regulatorio estricto verificado para ${snapshot.country}`
        : `CONTAMINACIÓN JURISDICCIONAL (${snapshot.country}): ${leaks.join('; ')}`,
    evidence: {
      country: snapshot.country,
      providersUsed: snapshot.providersUsed,
      doctorLicenseTypesUsed: snapshot.doctorLicenseTypesUsed,
      patientDocumentTypesUsed: snapshot.patientDocumentTypesUsed,
      leaks,
    },
  }
}

function checkHistoryParity(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  if (!snapshot.webHistory || !snapshot.androidHistory) {
    return {
      control: 'history_parity',
      label: 'Historial',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'Web y Android reflejan el mismo estado',
      actual: 'Sólo un cliente activo en este escenario (paridad omitida)',
      evidence: {
        hasWebHistory: Boolean(snapshot.webHistory),
        hasAndroidHistory: Boolean(snapshot.androidHistory),
      },
    }
  }

  const webConsults = [...snapshot.webHistory.consultationIds].sort()
  const androidConsults = [...snapshot.androidHistory.consultationIds].sort()
  const webDocs = [...snapshot.webHistory.documentIds].sort()
  const androidDocs = [...snapshot.androidHistory.documentIds].sort()

  const sameConsults = JSON.stringify(webConsults) === JSON.stringify(androidConsults)
  const sameDocs = JSON.stringify(webDocs) === JSON.stringify(androidDocs)

  const statusDiffs: string[] = []
  for (const docId of webDocs) {
    const webStatus = snapshot.webHistory.documentStatuses[docId]
    const androidStatus = snapshot.androidHistory.documentStatuses[docId]
    if (webStatus !== androidStatus) {
      statusDiffs.push(`${docId}: web='${webStatus}' vs android='${androidStatus}'`)
    }
  }

  const passed = sameConsults && sameDocs && statusDiffs.length === 0

  return {
    control: 'history_parity',
    label: 'Historial',
    passed,
    skipped: false,
    severity: 'critical',
    expected: 'Web y Android reflejan el mismo estado',
    actual: passed
      ? `Paridad exacta Web/Android (${webConsults.length} consulta(s), ${webDocs.length} documento(s))`
      : `DIVERGENCIA WEB/ANDROID: ${!sameConsults ? 'consultas distintas; ' : ''}${!sameDocs ? 'documentos distintos; ' : ''}${statusDiffs.join(', ')}`,
    evidence: {
      webConsults,
      androidConsults,
      webDocs,
      androidDocs,
      statusDiffs,
    },
  }
}

function checkPharmacyDelivery(snapshot: ClinicalVerificationSnapshot): ClinicalAssertionResult {
  const pharmacy = snapshot.pharmacyValidation
  if (!pharmacy) {
    return {
      control: 'pharmacy',
      label: 'Farmacia',
      passed: true,
      skipped: true,
      severity: 'critical',
      expected: 'Recibe el documento correcto',
      actual: 'Actor farmacia no participó en este escenario (control omitido)',
      evidence: {},
    }
  }

  const matchingDoc = snapshot.documents.find(
    (doc) =>
      doc.id === pharmacy.receivedDocumentId ||
      (pharmacy.receivedCuir !== null && doc.cuir === pharmacy.receivedCuir),
  )

  const patientMatches =
    pharmacy.receivedPatientId === null ||
    pharmacy.receivedPatientId === snapshot.expectedPatientId
  const countryMatches = pharmacy.country === snapshot.country
  const passed = Boolean(matchingDoc) && pharmacy.verificationValid && patientMatches && countryMatches

  return {
    control: 'pharmacy',
    label: 'Farmacia',
    passed,
    skipped: false,
    severity: 'critical',
    expected: 'Recibe el documento correcto',
    actual: passed
      ? `Farmacia ${pharmacy.pharmacyCode} validó correctamente el documento ${pharmacy.receivedDocumentId ?? pharmacy.receivedCuir}`
      : `VALIDACIÓN FARMACÉUTICA FALLIDA (docMatch=${Boolean(matchingDoc)}, valid=${pharmacy.verificationValid}, patientMatch=${patientMatches}, countryMatch=${countryMatches})`,
    evidence: {
      pharmacyCode: pharmacy.pharmacyCode,
      receivedDocumentId: pharmacy.receivedDocumentId,
      receivedCuir: pharmacy.receivedCuir,
      verificationValid: pharmacy.verificationValid,
      countryMatches,
    },
  }
}

function checkAuditTrail(
  snapshot: ClinicalVerificationSnapshot,
  timeline: readonly SimulationEvent[],
): ClinicalAssertionResult {
  if (timeline.length === 0) {
    return {
      control: 'audit',
      label: 'Auditoría',
      passed: false,
      skipped: false,
      severity: 'critical',
      expected: 'Cada transición deja evidencia con scenario_id y correlation_id',
      actual: 'Timeline vacío: no se registraron eventos de auditoría',
      evidence: { eventCount: 0 },
    }
  }

  const uncorrelated = timeline.filter(
    (e) => e.scenarioId !== snapshot.scenarioId || e.correlationId !== snapshot.correlationId,
  )

  let monotonic = true
  for (let i = 1; i < timeline.length; i += 1) {
    const prev = timeline[i - 1]
    const curr = timeline[i]
    if (prev && curr && prev.timestamp > curr.timestamp) {
      monotonic = false
      break
    }
  }

  const passed = uncorrelated.length === 0 && monotonic

  return {
    control: 'audit',
    label: 'Auditoría',
    passed,
    skipped: false,
    severity: 'critical',
    expected: 'Cada transición deja evidencia con scenario_id y correlation_id',
    actual: passed
      ? `${timeline.length} evento(s) correlacionados bajo ${snapshot.scenarioId} (${snapshot.correlationId})`
      : `TRAZABILIDAD ROTA: uncorrelated=${uncorrelated.length}, monotonic=${monotonic}`,
    evidence: {
      scenarioId: snapshot.scenarioId,
      correlationId: snapshot.correlationId,
      eventCount: timeline.length,
      uncorrelatedCount: uncorrelated.length,
      monotonicTimestamps: monotonic,
    },
  }
}
