import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANDROID_APPROVED_VALIDATION_STATUS,
  ANDROID_PENDING_VALIDATION_STATUS,
  buildCatalogItemFromIngredient,
  buildClinicalSheetFromIngredient,
  canonicalizeSubstanceAlias,
  decodeSearchCursor,
  encodeSearchCursor,
  extractPatientRegimenContext,
  isApprovedValidatedIngredient,
  isPublishedInteractionSubstance,
  mapPublicationStatusToAndroidValidation,
  mapTreatmentGuardiaToCandidateResponse,
  mapTreatmentGuardiaToPrescriptionSafety,
  normalizeVademecumSearchQuery,
  resolveCanonicalSubstanceAlias,
} from './vademecum-clinical-contract.ts';

const PATIENT_ID = '11111111-2222-4333-8444-555555555555';
const OTHER_PATIENT_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const approvedIngredient = {
  id: 'DRG-ENALAPRIL',
  inn_es: 'Enalapril',
  inn_en: 'Enalapril',
  family_id: 'FAM-IECA',
  primary_chapter_id: 'CH-29',
  monograph_status: 'validated_monograph',
  guardia_clinical_indications: ['Hipertensión arterial', 'Insuficiencia cardíaca'],
  mechanism_of_action: 'Inhibidor de la enzima convertidora de angiotensina.',
  guardia_adult_dosing: '5-20 mg VO c/12-24h',
  renal_adjustment_summary: 'Ajustar si eGFR < 30 mL/min.',
  hepatic_adjustment_summary: 'Profármaco; vigilar en insuficiencia hepática severa.',
  pregnancy_lactation_summary: 'Contraindicado en embarazo.',
  bibliographic_ref: 'Goodman & Gilman 14e Cap. 29',
  publication_status: 'approved_published',
  approved_at: '2026-12-01T12:00:00Z',
};

test('solo approved_published se convierte en APPROVED_FOR_PUBLICATION; cualquier otro estado falla cerrado', () => {
  assert.equal(mapPublicationStatusToAndroidValidation('approved_published'), ANDROID_APPROVED_VALIDATION_STATUS);
  for (const status of [
    'pending_clinical_approval',
    'draft_extracted',
    'archived',
    'APPROVED_FOR_PUBLICATION',
    '',
    null,
    undefined,
  ]) {
    assert.equal(mapPublicationStatusToAndroidValidation(status), ANDROID_PENDING_VALIDATION_STATUS);
    assert.equal(
      isApprovedValidatedIngredient({ ...approvedIngredient, publication_status: status }),
      false,
    );
    const built = buildClinicalSheetFromIngredient({ ...approvedIngredient, publication_status: status });
    assert.equal(built.status, 'NOT_EVALUATED');
    assert.equal(built.clinicalSheet, null);
  }
});

test('stub_from_cross_reference o ficha sin trazabilidad nunca se aprueba para publicación', () => {
  const stub = { ...approvedIngredient, monograph_status: 'stub_from_cross_reference' };
  assert.equal(isApprovedValidatedIngredient(stub), false);
  const builtStub = buildClinicalSheetFromIngredient(stub);
  assert.equal(builtStub.status, 'INSUFFICIENT_DATA');
  assert.equal(builtStub.clinicalSheet, null);

  const missingRef = { ...approvedIngredient, bibliographic_ref: ' ' };
  assert.equal(buildClinicalSheetFromIngredient(missingRef).status, 'INSUFFICIENT_DATA');

  const ok = buildCatalogItemFromIngredient(approvedIngredient);
  assert.equal(ok.clinicalSheetStatus, 'AVAILABLE');
  assert.equal(ok.clinicalSheet?.evidenceTrace?.validationStatus, 'APPROVED_FOR_PUBLICATION');
  assert.equal(ok.clinicalSheet?.evidenceTrace?.sourceId, 'CH-29');
});

test('cursores de búsqueda rechazan manipulación, cambios de consulta o pageSize', () => {
  const cursor = encodeSearchCursor({
    query: 'Enalapril',
    populationScope: 'ADULT',
    pageSize: 20,
    offset: 20,
  });
  assert.equal(decodeSearchCursor(cursor, { query: 'enalapril', populationScope: 'ADULT', pageSize: 20 }), 20);
  assert.equal(decodeSearchCursor(cursor, { query: 'losartan', populationScope: 'ADULT', pageSize: 20 }), null);
  assert.equal(decodeSearchCursor(cursor, { query: 'enalapril', populationScope: 'PEDIATRIC', pageSize: 20 }), null);
  assert.equal(decodeSearchCursor(cursor, { query: 'enalapril', populationScope: 'ADULT', pageSize: 10 }), null);
  assert.equal(decodeSearchCursor('not-valid-base64!!!', { query: 'enalapril', populationScope: 'ADULT', pageSize: 20 }), null);
});

test('extractPatientRegimenContext exige coincidencia de paciente y extrae prescripciones activas + anamnesis', () => {
  assert.equal(
    extractPatientRegimenContext(PATIENT_ID, { patient_id: OTHER_PATIENT_ID }),
    null,
  );
  const extracted = extractPatientRegimenContext(
    PATIENT_ID,
    {
      patient_id: PATIENT_ID,
      age_years: 71,
      allergies: ['Alergia a AINEs', 'Sulfonamidas', 'Alergia a Paracetamol'],
      chronic_conditions: ['Enfermedad renal crónica', 'Úlcera péptica previa', 'Insuficiencia hepática'],
      anamnesis_medications_text: 'Sin medicación previa; Ibuprofeno 400 mg',
      active_prescriptions: [
        {
          prescription_id: 'rx-1',
          items: [{ medication_name: 'Furosemida 40 mg', generic_name: 'Furosemida', vademecum_drug_id: 'DRG-FUROSEMIDA' }],
        },
      ],
    },
    ['DRG-ESPIRONOLACTONA'],
    { egfrMlMin: 28, isPregnant: false },
  );
  assert.ok(extracted);
  assert.equal(extracted.comedicationDrugs.length, 3);
  assert.equal(extracted.hasUnstructuredAnamnesisMeds, true);
  assert.equal(extracted.patientContext.egfr_ml_min, 28);
  assert.deepEqual(extracted.patientContext.allergy_classes, ['nsaid', 'salicylate', 'sulfonamide']);
  assert.ok(Array.isArray(extracted.patientContext.clinical_flags));
  assert.ok(extracted.patientContext.clinical_flags.includes('ckd'));
  assert.ok(extracted.patientContext.clinical_flags.includes('gi_ulcer_history'));
  assert.ok(extracted.patientContext.clinical_flags.includes('hepatic_impairment'));
});

test('evaluate_candidate bloquea fail-closed cuando published_only es false, falta historial o hay pendientes', () => {
  const unapprovedMode = mapTreatmentGuardiaToCandidateResponse({
    patientId: PATIENT_ID,
    candidateMedicationId: 'DRG-ENALAPRIL',
    includePatientActiveMedicationHistory: true,
    treatmentContextLoaded: true,
    guardiaPayload: {
      published_only: false,
      overall_decision: 'clear',
    },
  });
  assert.equal(unapprovedMode.evaluationStatus, 'QUERY_ERROR');
  assert.notEqual(unapprovedMode.evidenceTrace?.validationStatus, 'APPROVED_FOR_PUBLICATION');
  assert.equal(unapprovedMode.sourceCoverageComplete, false);

  const withoutHistory = mapTreatmentGuardiaToCandidateResponse({
    patientId: PATIENT_ID,
    candidateMedicationId: 'DRG-ENALAPRIL',
    includePatientActiveMedicationHistory: false,
    treatmentContextLoaded: true,
    guardiaPayload: { published_only: true, overall_decision: 'clear' },
  });
  assert.equal(withoutHistory.evaluationStatus, 'NOT_EVALUATED');
  assert.equal(withoutHistory.evaluationScope, 'CANDIDATE_ONLY');
  assert.equal(withoutHistory.patientMedicationListReconciled, false);

  const pendingRow = mapTreatmentGuardiaToCandidateResponse({
    patientId: PATIENT_ID,
    candidateMedicationId: 'DRG-ENALAPRIL',
    includePatientActiveMedicationHistory: true,
    treatmentContextLoaded: true,
    guardiaPayload: {
      published_only: true,
      pending_approval_count: 1,
      overall_decision: 'pending_clinical_approval',
      resolved_regimen: [],
      unresolved_items: [{ regimen_role: 'candidate', raw_name: 'DRG-ENALAPRIL', reason: 'pending_clinical_approval' }],
      interactions: [],
      duplication_alerts: [],
      patient_context_alerts: [],
    },
  });
  assert.equal(pendingRow.evaluationStatus, 'NOT_EVALUATED');
  assert.equal(pendingRow.patientMedicationListReconciled, false);
  assert.equal(pendingRow.sourceCoverageComplete, false);
  assert.equal(pendingRow.evidenceTrace?.validationStatus, 'PENDING_CLINICAL_APPROVAL');
});

test('evaluate_candidate habilita APPROVED_FOR_PUBLICATION únicamente con regimen completo aprobado y clear', () => {
  const ok = mapTreatmentGuardiaToCandidateResponse({
    patientId: PATIENT_ID,
    candidateMedicationId: 'DRG-ENALAPRIL',
    includePatientActiveMedicationHistory: true,
    treatmentContextLoaded: true,
    guardiaPayload: {
      published_only: true,
      pending_approval_count: 0,
      overall_decision: 'clear',
      requires_override_reason: false,
      resolved_regimen: [
        {
          regimen_role: 'candidate',
          drug_id: 'DRG-ENALAPRIL',
          inn_es: 'Enalapril',
          monograph_status: 'validated_monograph',
          publication_status: 'approved_published',
          resolution_state: 'resolved_validated',
        },
        {
          regimen_role: 'comedication',
          drug_id: 'DRG-PARACETAMOL',
          inn_es: 'Paracetamol',
          monograph_status: 'validated_monograph',
          publication_status: 'approved_published',
          resolution_state: 'resolved_validated',
        },
      ],
      unresolved_items: [],
      interactions: [],
      duplication_alerts: [],
      patient_context_alerts: [],
    },
  });
  assert.equal(ok.evaluationStatus, 'NO_KNOWN_INTERACTION_IN_SOURCE');
  assert.equal(ok.evaluationScope, 'FULL_PATIENT_REGIMEN');
  assert.equal(ok.patientMedicationListReconciled, true);
  assert.equal(ok.sourceCoverageComplete, true);
  assert.deepEqual(ok.evaluatedMedicationIds, ['DRG-ENALAPRIL', 'DRG-PARACETAMOL']);
  assert.equal(ok.evidenceTrace?.validationStatus, 'APPROVED_FOR_PUBLICATION');
});

test('validate_prescription bloquea canEmit ante interacciones, pendientes o cobertura incompleta', () => {
  const blockedByInteraction = mapTreatmentGuardiaToPrescriptionSafety({
    plannedMedicationIds: ['DRG-ENALAPRIL'],
    guardiaPayload: {
      published_only: true,
      pending_approval_count: 0,
      overall_decision: 'contraindicated',
      requires_override_reason: true,
      resolved_regimen: [
        {
          regimen_role: 'candidate',
          drug_id: 'DRG-ENALAPRIL',
          monograph_status: 'validated_monograph',
          publication_status: 'approved_published',
          resolution_state: 'resolved_validated',
        },
      ],
      unresolved_items: [],
      interactions: [
        {
          interaction_id: 'INT-1',
          interaction_scope: 'candidate_vs_comedication',
          left_drug_id: 'DRG-ENALAPRIL',
          right_drug_id: 'DRG-ESPIRONOLACTONA',
          severity_tier: 'contraindicated',
          clinical_consequence: 'Hiperpotasemia grave',
          action_now: 'Evitar combinación',
        },
      ],
      duplication_alerts: [],
      patient_context_alerts: [],
    },
  });
  assert.equal(blockedByInteraction.canEmit, false);
  assert.equal(blockedByInteraction.evaluationStatus, 'INTERACTION_DETECTED');
  assert.equal(blockedByInteraction.highestSeverity, 'CONTRAINDICATED');
  assert.equal(blockedByInteraction.requiresExplicitOverride, true);
  assert.equal(blockedByInteraction.findings.length, 1);

  const allowed = mapTreatmentGuardiaToPrescriptionSafety({
    plannedMedicationIds: ['DRG-ENALAPRIL'],
    guardiaPayload: {
      published_only: true,
      pending_approval_count: 0,
      overall_decision: 'clear',
      requires_override_reason: false,
      resolved_regimen: [
        {
          regimen_role: 'candidate',
          drug_id: 'DRG-ENALAPRIL',
          monograph_status: 'validated_monograph',
          publication_status: 'approved_published',
          resolution_state: 'resolved_validated',
        },
      ],
      unresolved_items: [],
      interactions: [],
      duplication_alerts: [],
      patient_context_alerts: [],
    },
  });
  assert.equal(allowed.canEmit, true);
  assert.equal(allowed.evaluationStatus, 'NO_KNOWN_INTERACTION_IN_SOURCE');
});

test('interaction_trigger no se aprueba como fármaco prescribible pero dispara alerta como comedicación', () => {
  const ethanolTrigger = {
    ...approvedIngredient,
    id: 'DRG-ETANOL',
    inn_es: 'Etanol',
    inn_en: 'Ethanol',
    family_id: null,
    monograph_status: 'interaction_trigger',
    guardia_adult_dosing: null,
  };
  assert.equal(isApprovedValidatedIngredient(ethanolTrigger), false);
  const sheet = buildClinicalSheetFromIngredient(ethanolTrigger);
  assert.equal(sheet.status, 'INSUFFICIENT_DATA');
  assert.equal(sheet.clinicalSheet, null);

  const res = mapTreatmentGuardiaToCandidateResponse({
    patientId: PATIENT_ID,
    candidateMedicationId: 'DRG-PARACETAMOL',
    includePatientActiveMedicationHistory: true,
    treatmentContextLoaded: true,
    guardiaPayload: {
      published_only: true,
      pending_approval_count: 0,
      overall_decision: 'major_action_required',
      requires_override_reason: true,
      resolved_regimen: [
        {
          regimen_role: 'candidate',
          drug_id: 'DRG-PARACETAMOL',
          monograph_status: 'validated_monograph',
          publication_status: 'approved_published',
          resolution_state: 'resolved_validated',
        },
        {
          regimen_role: 'comedication',
          drug_id: 'DRG-ETANOL',
          monograph_status: 'interaction_trigger',
          publication_status: 'approved_published',
          resolution_state: 'resolved_validated',
        },
      ],
      unresolved_items: [],
      interactions: [
        {
          interaction_id: 'INT-CH42-018',
          left_drug_id: 'DRG-PARACETAMOL',
          right_drug_id: 'DRG-ETANOL',
          severity_tier: 'major_action_required',
          clinical_consequence: 'Mayor riesgo de hepatotoxicidad por inducción de CYP2E1.',
          action_now: 'Limitar dosis de paracetamol y evitar alcohol.',
        },
      ],
      duplication_alerts: [],
      patient_context_alerts: [],
    },
  });
  assert.equal(res.evaluationStatus, 'INTERACTION_DETECTED');
  assert.equal(res.highestSeverity, 'HIGH');
  assert.equal(res.sourceCoverageComplete, true);
  assert.equal(res.interactions.length, 1);
});

test('normalizes ES/PT/EN ethanol variants and resolves canonical DRG-ETANOL without duplicates', () => {
  for (const term of ['Etanol', 'ethanol', 'ÁLCOOL ETÍLICO', 'Alcool etilico', 'Alcohol etílico', 'Ethyl Alcohol']) {
    assert.equal(canonicalizeSubstanceAlias(term), 'Etanol');
    assert.deepEqual(resolveCanonicalSubstanceAlias(term), { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' });
  }
  assert.equal(normalizeVademecumSearchQuery('  ÁLCOOL-ETÍLICO  '), 'alcool etilico');
  assert.equal(canonicalizeSubstanceAlias('Metoprolol'), 'Metoprolol');
  assert.equal(resolveCanonicalSubstanceAlias('Amoxicilina'), null);

  const triggerRow = {
    ...approvedIngredient,
    id: 'DRG-ETANOL',
    inn_es: 'Etanol',
    monograph_status: 'interaction_trigger',
    guardia_adult_dosing: null,
  };
  assert.equal(isApprovedValidatedIngredient(triggerRow), false);
  assert.equal(isPublishedInteractionSubstance(triggerRow), true);

  const extracted = extractPatientRegimenContext(
    PATIENT_ID,
    {
      patient_id: PATIENT_ID,
      age_years: 60,
      allergies: [],
      chronic_conditions: [],
      anamnesis_medications_text: 'Álcool etílico, Ethyl alcohol, Etanol',
      active_prescriptions: [],
    },
    [],
    { clinicalFlags: ['alcohol_use'] },
  );
  assert.ok(extracted);
  const etanolEntries = extracted.comedicationDrugs.filter((d) => d.drug_id === 'DRG-ETANOL');
  assert.equal(etanolEntries.length, 1);
  assert.equal(etanolEntries[0].raw_name, 'Etanol');
});

test('no añade DRG-ETANOL ante condiciones negadas de consumo de alcohol, pero sí ante etilismo afirmativo', () => {
  const abstinent = extractPatientRegimenContext(
    PATIENT_ID,
    {
      patient_id: PATIENT_ID,
      age_years: 55,
      allergies: [],
      chronic_conditions: ['Sin consumo de alcohol', 'No consume etanol'],
      anamnesis_medications_text: null,
      active_prescriptions: [],
    },
  );
  assert.ok(abstinent);
  assert.equal(abstinent.comedicationDrugs.filter((d) => d.drug_id === 'DRG-ETANOL').length, 0);

  const affirmative = extractPatientRegimenContext(
    PATIENT_ID,
    {
      patient_id: PATIENT_ID,
      age_years: 55,
      allergies: [],
      chronic_conditions: ['Consumo habitual de alcohol'],
      anamnesis_medications_text: null,
      active_prescriptions: [],
    },
  );
  assert.ok(affirmative);
  assert.equal(affirmative.comedicationDrugs.filter((d) => d.drug_id === 'DRG-ETANOL').length, 1);
});
