/**
 * Fail-closed clinical mapping and contract helpers for `ar-vademecum-clinical`.
 *
 * Uses erasable TypeScript syntax so both Deno and Node test runners can import it directly.
 */

export const APPROVED_PUBLICATION_STATUS = 'approved_published';
export const VALIDATED_MONOGRAPH_STATUS = 'validated_monograph';
export const INTERACTION_TRIGGER_STATUS = 'interaction_trigger';
export const ANDROID_APPROVED_VALIDATION_STATUS = 'APPROVED_FOR_PUBLICATION';
export const ANDROID_PENDING_VALIDATION_STATUS = 'PENDING_CLINICAL_APPROVAL';

export interface ActiveIngredientRow {
  id: string;
  inn_es: string;
  inn_en?: string | null;
  synonyms?: string[] | null;
  dcb_pt?: string | null;
  family_id?: string | null;
  pk_classifier_families?: string[] | null;
  category?: string | null;
  primary_chapter_id?: string | null;
  source_pages?: string | null;
  monograph_status?: string | null;
  guardia_priority?: string | null;
  guardia_clinical_indications?: string[] | null;
  mechanism_of_action?: string | null;
  guardia_adult_dosing?: string | null;
  renal_adjustment_summary?: string | null;
  hepatic_adjustment_summary?: string | null;
  pregnancy_lactation_summary?: string | null;
  evidence_level?: string | null;
  bibliographic_ref?: string | null;
  validation_status?: string | null;
  publication_status?: string | null;
  approved_at?: string | null;
}

export interface ContextRuleRow {
  id: string;
  severity_tier?: string | null;
  condition_label_es?: string | null;
  clinical_consequence?: string | null;
  dose_adjustment_rule?: string | null;
  action_now?: string | null;
  publication_status?: string | null;
}

export interface AdverseReactionRow {
  id: string;
  reaction_name_es?: string | null;
  guardia_alert_tier?: string | null;
  clinical_presentation?: string | null;
  action_now?: string | null;
  publication_status?: string | null;
}

export interface PatientTreatmentContextRpcPayload {
  patient_id?: string | null;
  age_years?: number | null;
  gender?: string | null;
  allergies?: unknown;
  chronic_conditions?: unknown;
  anamnesis_medications_text?: string | null;
  active_prescriptions?: unknown;
}

export interface RegimenDrugInputPayload {
  drug_id?: string | null;
  raw_name: string;
  dosage?: string | null;
  source: string;
}

export interface PatientContextOverrides {
  ageYears?: number | null;
  weightKg?: number | null;
  egfrMlMin?: number | null;
  crclMlMin?: number | null;
  hepaticChildPugh?: string | null;
  isPregnant?: boolean;
  gestationalWeeks?: number | null;
  isLactating?: boolean;
  allergyClasses?: string[];
  cie10Codes?: string[];
  clinicalFlags?: string[];
  conditionKeys?: string[];
}

export interface ExtractedTreatmentInputs {
  patientId: string;
  comedicationDrugs: RegimenDrugInputPayload[];
  patientContext: Record<string, unknown>;
  hasUnstructuredAnamnesisMeds: boolean;
}

export interface ClinicalEvidenceTrace {
  sourceId: string;
  sourceVersion: string;
  reviewedAt: string | null;
  scope: string;
  validationStatus: string;
}

export interface ClinicalDrugSheet {
  populationScope: string;
  populationNote: string | null;
  indications: string[];
  posology: {
    startingDose: string | null;
    maintenanceDose: string | null;
    maximumDose: string | null;
    adjustmentsAndNotes: string[];
  } | null;
  contraindications: string[];
  precautions: string[];
  evidenceTrace: ClinicalEvidenceTrace | null;
}

export interface VademecumCatalogItem {
  medicationId: string;
  displayName: string;
  activeIngredients: string[];
  strengthText: string | null;
  dosageForm: string | null;
  clinicalSheetStatus: 'AVAILABLE' | 'NOT_EVALUATED' | 'INSUFFICIENT_DATA' | 'QUERY_ERROR' | 'NOT_FOUND';
  clinicalSheet: ClinicalDrugSheet | null;
}

export interface GuardiaRpcPayload {
  published_only?: unknown;
  pending_approval_count?: unknown;
  overall_decision?: unknown;
  requires_override_reason?: unknown;
  summary?: Record<string, unknown> | null;
  resolved_regimen?: unknown;
  unresolved_items?: unknown;
  interactions?: unknown;
  duplication_alerts?: unknown;
  patient_context_alerts?: unknown;
  guardia_red_flag_adrs?: unknown;
  justified_alternatives?: unknown;
}

export interface EvaluateClinicalCandidateResponse {
  evaluationStatus:
    | 'INTERACTION_DETECTED'
    | 'NO_KNOWN_INTERACTION_IN_SOURCE'
    | 'NOT_EVALUATED'
    | 'INSUFFICIENT_PATIENT_DATA'
    | 'QUERY_ERROR';
  highestSeverity: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CONTRAINDICATED';
  missingPatientFactors: string[];
  interactions: Array<{
    leftMedicationId: string;
    rightMedicationId: string;
    status: string;
    severity: string;
    clinicalRisk: string | null;
    mechanism?: string | null;
    recommendedAction: string | null;
    evidenceTrace: ClinicalEvidenceTrace | null;
  }>;
  evaluatedPatientId: string | null;
  evaluatedCandidateMedicationId: string | null;
  evaluationScope: 'CANDIDATE_ONLY' | 'FULL_PATIENT_REGIMEN';
  patientMedicationListReconciled: boolean;
  sourceCoverageComplete: boolean;
  evaluatedMedicationIds: string[];
  evidenceTrace: ClinicalEvidenceTrace | null;
  guardiaSummary: Record<string, unknown> | null;
}

export interface PrescriptionSafetyEvaluation {
  evaluationStatus:
    | 'INTERACTION_DETECTED'
    | 'NO_KNOWN_INTERACTION_IN_SOURCE'
    | 'NOT_EVALUATED'
    | 'INSUFFICIENT_PATIENT_DATA'
    | 'QUERY_ERROR';
  highestSeverity: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CONTRAINDICATED';
  canEmit: boolean;
  requiresExplicitOverride: boolean;
  missingPatientFactors: string[];
  findings: Array<{
    findingId: string;
    kind: string;
    severity: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CONTRAINDICATED';
    involvedMedicationIds: string[];
    clinicalRisk: string;
    recommendedAction: string;
    status: string;
    requiresOverride: boolean;
    isOverridden: boolean;
  }>;
  guardiaSummary: Record<string, unknown> | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function isPublishedClinicalRecord(publicationStatus: unknown): boolean {
  return publicationStatus === APPROVED_PUBLICATION_STATUS;
}

export function isApprovedValidatedIngredient(row: ActiveIngredientRow | null | undefined): boolean {
  if (!row || typeof row !== 'object') return false;
  if (!isPublishedClinicalRecord(row.publication_status)) return false;
  if (row.monograph_status !== VALIDATED_MONOGRAPH_STATUS) return false;
  if (typeof row.id !== 'string' || !row.id.trim()) return false;
  if (typeof row.inn_es !== 'string' || !row.inn_es.trim()) return false;
  return true;
}

export function mapPublicationStatusToAndroidValidation(publicationStatus: unknown): string {
  return isPublishedClinicalRecord(publicationStatus)
    ? ANDROID_APPROVED_VALIDATION_STATUS
    : ANDROID_PENDING_VALIDATION_STATUS;
}

export function buildClinicalSheetFromIngredient(
  row: ActiveIngredientRow | null | undefined,
  options: {
    populationScope?: string;
    contextRules?: ContextRuleRow[];
    adverseReactions?: AdverseReactionRow[];
  } = {},
): { status: VademecumCatalogItem['clinicalSheetStatus']; clinicalSheet: ClinicalDrugSheet | null } {
  if (!row) {
    return { status: 'NOT_FOUND', clinicalSheet: null };
  }
  if (!isPublishedClinicalRecord(row.publication_status)) {
    return { status: 'NOT_EVALUATED', clinicalSheet: null };
  }
  if (row.monograph_status !== VALIDATED_MONOGRAPH_STATUS) {
    return { status: 'INSUFFICIENT_DATA', clinicalSheet: null };
  }

  const chapterId = String(row.primary_chapter_id ?? '').trim();
  const bibliographicRef = String(row.bibliographic_ref ?? '').trim();
  const mechanism = String(row.mechanism_of_action ?? '').trim();
  if (!chapterId || !bibliographicRef || !mechanism) {
    return { status: 'INSUFFICIENT_DATA', clinicalSheet: null };
  }

  const scope = normalizePopulationScope(options.populationScope);
  const indications = cleanStringArray(row.guardia_clinical_indications);
  const adjustmentsAndNotes = cleanStringArray([
    row.renal_adjustment_summary ? `Renal: ${row.renal_adjustment_summary}` : null,
    row.hepatic_adjustment_summary ? `Hepático: ${row.hepatic_adjustment_summary}` : null,
    row.pregnancy_lactation_summary ? `Embarazo/Lactancia: ${row.pregnancy_lactation_summary}` : null,
    mechanism ? `Mecanismo: ${mechanism}` : null,
  ]);

  const approvedRules = (options.contextRules ?? []).filter((r) => isPublishedClinicalRecord(r.publication_status));
  const contraindications: string[] = [];
  const precautions: string[] = [];

  for (const rule of approvedRules) {
    const label = [rule.condition_label_es, rule.clinical_consequence].filter(Boolean).join(': ').trim();
    if (!label) continue;
    if (rule.severity_tier === 'contraindicated' || rule.severity_tier === 'major_action_required') {
      contraindications.push(rule.action_now ? `${label} (${rule.action_now})` : label);
    } else {
      precautions.push(rule.action_now ? `${label} (${rule.action_now})` : label);
    }
  }

  const approvedAdrs = (options.adverseReactions ?? []).filter((a) => isPublishedClinicalRecord(a.publication_status));
  for (const adr of approvedAdrs) {
    const name = String(adr.reaction_name_es ?? '').trim();
    const action = String(adr.action_now ?? '').trim();
    if (!name) continue;
    if (adr.guardia_alert_tier === 'red_flag_stop_immediately' || adr.guardia_alert_tier === 'serious_monitor') {
      precautions.push(action ? `RAM crítica — ${name}: ${action}` : `RAM crítica — ${name}`);
    }
  }

  return {
    status: 'AVAILABLE',
    clinicalSheet: {
      populationScope: scope,
      populationNote:
        scope === 'ADULT'
          ? null
          : 'La monografía base corresponde a referencia clínica general; verificar ajuste por grupo etario.',
      indications,
      posology: {
        startingDose: null,
        maintenanceDose: cleanNullableString(row.guardia_adult_dosing),
        maximumDose: null,
        adjustmentsAndNotes,
      },
      contraindications: dedupeStrings(contraindications),
      precautions: dedupeStrings(precautions),
      evidenceTrace: {
        sourceId: chapterId,
        sourceVersion: bibliographicRef,
        reviewedAt: cleanNullableString(row.approved_at),
        scope,
        validationStatus: mapPublicationStatusToAndroidValidation(row.publication_status),
      },
    },
  };
}

export function buildCatalogItemFromIngredient(
  row: ActiveIngredientRow,
  populationScope = 'ADULT',
): VademecumCatalogItem {
  const sheet = buildClinicalSheetFromIngredient(row, { populationScope });
  const splitIngredients = String(row.inn_es ?? '')
    .split(/\s*(?:\+|\/)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    medicationId: row.id,
    displayName: row.inn_es,
    activeIngredients: splitIngredients.length > 0 ? splitIngredients : [row.inn_es],
    strengthText: null,
    dosageForm: null,
    clinicalSheetStatus: sheet.status,
    clinicalSheet: sheet.clinicalSheet,
  };
}

const ARA_CLASS_PATTERN = /\bara(?:[\s-]*(?:ii|2))?\b/;
const HTA_FLAG_PATTERN = /\bhta\b/;
const IAM_FLAG_PATTERN = /\biam\b/;
const CKD_ABBR_PATTERN = /\b(?:irc|erc)\b/;

const SUBSTANCE_ALIAS_TO_ID: Record<string, { drugId: string; canonicalName: string }> = {
  etanol: { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
  ethanol: { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
  'alcohol etilico': { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
  'alcool etilico': { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
  'ethyl alcohol': { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
  alcohol: { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
  alcool: { drugId: 'DRG-ETANOL', canonicalName: 'Etanol' },
};

const ALCOHOL_CLINICAL_FLAG_KEYS = new Set([
  'alcohol_use',
  'alcohol',
  'alcool',
  'etanol',
  'ethanol',
  'ethyl_alcohol',
  'alcohol_abuse',
  'etilismo',
]);

const ALCOHOL_NEGATION_PATTERN =
  /\b(?:sin|no|niega|negativ[oa]?|sem|nao|n[aã]o|abstin(?:encia|ente)?|abstemio|remision|previo|ex)\b/;
const ALCOHOL_AFFIRMATIVE_PATTERN =
  /\b(?:etilismo|alcoholismo|alcohol\s+use|uso\s+de\s+(?:alcohol|alcool|etanol)|consum[eo]\s+(?:actual|activo|habitual|cronico|diario|frecuente|moderado|severo|alto)?\s*de\s*(?:alcohol|alcool|etanol)|trastorno\s+por\s+uso\s+de\s+alcohol|enolis[mo])\b/;

function isAffirmativeAlcoholCondition(normalizedCondition: string): boolean {
  if (ALCOHOL_NEGATION_PATTERN.test(normalizedCondition)) return false;
  return ALCOHOL_AFFIRMATIVE_PATTERN.test(normalizedCondition);
}

function normalizeClinicalText(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '');
}

export function normalizeVademecumSearchQuery(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function resolveCanonicalSubstanceAlias(
  raw: string,
): { drugId: string; canonicalName: string } | null {
  const normalized = normalizeVademecumSearchQuery(raw);
  return SUBSTANCE_ALIAS_TO_ID[normalized] ?? null;
}

export function canonicalizeSubstanceAlias(raw: string): string {
  return resolveCanonicalSubstanceAlias(raw)?.canonicalName ?? String(raw ?? '').trim();
}

export function isPublishedInteractionSubstance(row: ActiveIngredientRow | null | undefined): boolean {
  if (!row || !isPublishedClinicalRecord(row.publication_status)) return false;
  return row.monograph_status === 'validated_monograph' || row.monograph_status === 'interaction_trigger';
}

export function extractPatientRegimenContext(
  expectedPatientId: string,
  rpcContext: PatientTreatmentContextRpcPayload | null | undefined,
  extraPrescriptionMedicationIds: string[] = [],
  overrides: PatientContextOverrides | null = null,
): ExtractedTreatmentInputs | null {
  if (!isValidUuid(expectedPatientId)) return null;
  if (!rpcContext || typeof rpcContext !== 'object' || Array.isArray(rpcContext)) return null;
  const ctxPatientId = typeof rpcContext.patient_id === 'string' ? rpcContext.patient_id.trim() : '';
  if (!ctxPatientId || ctxPatientId.toLowerCase() !== expectedPatientId.trim().toLowerCase()) {
    return null;
  }

  const comedicationDrugs: RegimenDrugInputPayload[] = [];
  const seenKeys = new Set<string>();

  const pushDrug = (entry: RegimenDrugInputPayload) => {
    const raw = entry.raw_name.trim();
    const alias = resolveCanonicalSubstanceAlias(raw);
    const id = entry.drug_id?.trim() || alias?.drugId || null;
    const normalizedRaw = id === alias?.drugId && alias ? alias.canonicalName : raw;
    if (!normalizedRaw && !id) return;
    const dedupeKey = (id || normalizedRaw).toLowerCase();
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    comedicationDrugs.push({
      ...(id ? { drug_id: id } : {}),
      raw_name: normalizedRaw || id || '',
      ...(entry.dosage?.trim() ? { dosage: entry.dosage.trim() } : {}),
      source: entry.source,
    });
  };

  for (const extraId of extraPrescriptionMedicationIds) {
    const clean = String(extraId ?? '').trim();
    if (clean) {
      pushDrug({
        drug_id: clean.toUpperCase().startsWith('DRG-') ? clean : null,
        raw_name: clean,
        source: 'prescription_item',
      });
    }
  }

  const activeRx = Array.isArray(rpcContext.active_prescriptions) ? rpcContext.active_prescriptions : [];
  for (const rxRaw of activeRx) {
    if (!rxRaw || typeof rxRaw !== 'object') continue;
    const rx = rxRaw as Record<string, unknown>;
    const items = Array.isArray(rx.items) ? rx.items : [];
    let addedFromItems = false;
    for (const itemRaw of items) {
      if (!itemRaw || typeof itemRaw !== 'object') continue;
      const item = itemRaw as Record<string, unknown>;
      const genericName = cleanNullableString(item.generic_name);
      const medName = cleanNullableString(item.medication_name) ?? cleanNullableString(item.name);
      const display = genericName ?? medName;
      const drugId = cleanNullableString(item.vademecum_drug_id) ?? cleanNullableString(item.drug_id);
      if (display || drugId) {
        addedFromItems = true;
        pushDrug({
          drug_id: drugId,
          raw_name: display ?? drugId ?? '',
          dosage: cleanNullableString(item.dosage),
          source: 'active_prescription',
        });
      }
    }
    if (!addedFromItems) {
      const primary = cleanNullableString(rx.primary_medication_name);
      if (primary) {
        pushDrug({
          drug_id: null,
          raw_name: primary,
          dosage: cleanNullableString(rx.primary_dosage),
          source: 'active_prescription',
        });
      }
    }
  }

  const anamnesisText = cleanNullableString(rpcContext.anamnesis_medications_text) ?? '';
  let hasUnstructuredAnamnesisMeds = false;
  if (anamnesisText) {
    const tokens = anamnesisText
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter((t) => {
        if (t.length < 3) return false;
        const low = normalizeClinicalText(t);
        return !low.includes('niega') &&
          !low.includes('ningun') &&
          !low.includes('sin medicacion') &&
          !low.includes('no documentado');
      });
    if (tokens.length > 0) {
      hasUnstructuredAnamnesisMeds = true;
      for (const token of tokens) {
        pushDrug({
          drug_id: null,
          raw_name: token,
          source: 'anamnesis',
        });
      }
    }
  }

  const allergies = cleanStringArray(Array.isArray(rpcContext.allergies) ? rpcContext.allergies : []);
  const chronicConditions = cleanStringArray(
    Array.isArray(rpcContext.chronic_conditions) ? rpcContext.chronic_conditions : [],
  );

  const allergyTokens = new Set<string>(cleanStringArray(overrides?.allergyClasses ?? []));
  for (const a of allergies) {
    const low = normalizeClinicalText(a);
    if (
      low.includes('aine') || low.includes('ibuprof') || low.includes('aspirin') ||
      low.includes('salicil') || low.includes('diclofen') || low.includes('ketorol')
    ) {
      allergyTokens.add('nsaid');
      allergyTokens.add('salicylate');
    }
    if (low.includes('sulfa') || low.includes('sulfon') || low.includes('sulfam')) {
      allergyTokens.add('sulfonamide');
    }
    if (
      low.includes('enalapril') || low.includes('ieca') || low.includes('losart') ||
      low.includes('sartan') || ARA_CLASS_PATTERN.test(low) || low.includes('angioedema')
    ) {
      allergyTokens.add('acei');
      allergyTokens.add('arb');
    }
    if (low.includes('heparin')) allergyTokens.add('heparin');
    if (low.includes('alopurinol')) allergyTokens.add('allopurinol');
  }

  const flags = new Set<string>(cleanStringArray(overrides?.clinicalFlags ?? []));
  let isPregnant = Boolean(overrides?.isPregnant);
  let isLactating = Boolean(overrides?.isLactating);
  for (const cond of chronicConditions) {
    const low = normalizeClinicalText(cond);
    if (low.includes('hipertens') || HTA_FLAG_PATTERN.test(low)) flags.add('hypertension');
    if (low.includes('insuficiencia card')) flags.add('heart_failure');
    if (low.includes('coronari') || low.includes('infarto') || IAM_FLAG_PATTERN.test(low)) {
      flags.add('cardiovascular_disease');
    }
    if (low.includes('renal') || CKD_ABBR_PATTERN.test(low) || low.includes('nefropat')) flags.add('ckd');
    if (low.includes('hepat') || low.includes('cirrosis')) flags.add('hepatic_impairment');
    if (low.includes('ulcera') || low.includes('hemorragia digestiva')) flags.add('gi_ulcer_history');
    if (low.includes('asma')) flags.add('asthma_nasal_polyps');
    if (isAffirmativeAlcoholCondition(low)) {
      flags.add('alcohol_use');
    }
    if (low.includes('embaraz')) isPregnant = true;
    if (low.includes('lactanc')) isLactating = true;
  }

  for (const flag of flags) {
    if (ALCOHOL_CLINICAL_FLAG_KEYS.has(normalizeClinicalText(flag).trim().replace(/\s+/g, '_'))) {
      pushDrug({
        drug_id: 'DRG-ETANOL',
        raw_name: 'Etanol',
        source: 'patient_clinical_context',
      });
    }
  }

  const patientContext: Record<string, unknown> = {
    ...(typeof rpcContext.age_years === 'number' ? { age_years: rpcContext.age_years } : {}),
    ...(typeof overrides?.ageYears === 'number' ? { age_years: overrides.ageYears } : {}),
    ...(typeof overrides?.weightKg === 'number' ? { weight_kg: overrides.weightKg } : {}),
    ...(typeof overrides?.egfrMlMin === 'number' ? { egfr_ml_min: overrides.egfrMlMin } : {}),
    ...(typeof overrides?.crclMlMin === 'number' ? { crcl_ml_min: overrides.crclMlMin } : {}),
    ...(cleanNullableString(overrides?.hepaticChildPugh)
      ? { hepatic_child_pugh: cleanNullableString(overrides?.hepaticChildPugh) }
      : {}),
    is_pregnant: isPregnant,
    ...(typeof overrides?.gestationalWeeks === 'number' ? { gestational_weeks: overrides.gestationalWeeks } : {}),
    is_lactating: isLactating,
    allergy_classes: Array.from(allergyTokens),
    cie10_codes: cleanStringArray(overrides?.cie10Codes ?? []).map((c) => c.toUpperCase()),
    clinical_flags: Array.from(flags).filter((f) => f !== 'pregnancy' && f !== 'lactation'),
    condition_keys: cleanStringArray(overrides?.conditionKeys ?? []),
  };

  return {
    patientId: expectedPatientId.trim(),
    comedicationDrugs,
    patientContext,
    hasUnstructuredAnamnesisMeds,
  };
}

export function mapSeverityTier(raw: unknown): 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CONTRAINDICATED' {
  switch (String(raw ?? '').trim().toLowerCase()) {
    case 'contraindicated':
      return 'CONTRAINDICATED';
    case 'major_action_required':
    case 'high':
      return 'HIGH';
    case 'moderate_monitor':
    case 'moderate':
      return 'MODERATE';
    case 'precaution':
    case 'low':
      return 'LOW';
    case 'clear':
    case 'none':
      return 'NONE';
    default:
      return 'HIGH';
  }
}

export function severityRank(severity: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CONTRAINDICATED'): number {
  switch (severity) {
    case 'CONTRAINDICATED':
      return 4;
    case 'HIGH':
      return 3;
    case 'MODERATE':
      return 2;
    case 'LOW':
      return 1;
    case 'NONE':
    default:
      return 0;
  }
}

function buildFailClosedCandidateResponse(
  status: EvaluateClinicalCandidateResponse['evaluationStatus'],
  patientId: string | null,
  candidateMedicationId: string | null,
  missingPatientFactors: string[],
  validationStatus = ANDROID_PENDING_VALIDATION_STATUS,
): EvaluateClinicalCandidateResponse {
  return {
    evaluationStatus: status,
    highestSeverity: 'NONE',
    missingPatientFactors,
    interactions: [],
    evaluatedPatientId: patientId,
    evaluatedCandidateMedicationId: candidateMedicationId,
    evaluationScope: 'CANDIDATE_ONLY',
    patientMedicationListReconciled: false,
    sourceCoverageComplete: false,
    evaluatedMedicationIds: [],
    evidenceTrace: {
      sourceId: 'guardia_vademecum',
      sourceVersion: 'goodman_14e',
      reviewedAt: null,
      scope: 'CANDIDATE_ONLY',
      validationStatus,
    },
    guardiaSummary: null,
  };
}

type VerifiedAlternative = {
  source: GuardiaRpcPayload;
  alternative: Record<string, unknown> & { trigger_code: string };
};

export type GuardiaInputs = {
  p_candidate_drugs: RegimenDrugInputPayload[];
  p_comedication_drugs: RegimenDrugInputPayload[];
  p_patient_context: Record<string, unknown>;
  p_include_unapproved: false;
};

// The primary evaluation accepts partial history. Substitution cannot silently
// drop a prescription item, infer a negative from an unchecked field or rely
// on a partial translation of free-text allergies into clinical classes.
export function hasReplacementHistory(history: PatientTreatmentContextRpcPayload, context: unknown): boolean {
  if (!context || typeof context !== 'object' || Array.isArray(context)) return false;
  const flags = context as Record<string, unknown>;
  const age = flags.ageYears ?? flags.age_years;
  // get_patient_active_treatment_context caps active prescriptions at 25.
  if (typeof (flags.isPregnant ?? flags.is_pregnant) !== 'boolean' ||
    typeof (flags.isLactating ?? flags.is_lactating) !== 'boolean' ||
    (flags.isPregnant != null && flags.is_pregnant != null && flags.isPregnant !== flags.is_pregnant) ||
    (flags.isLactating != null && flags.is_lactating != null && flags.isLactating !== flags.is_lactating) ||
    (age != null && history.age_years != null && age !== history.age_years) ||
    !Array.isArray(history.allergies) || history.allergies.length !== 0 ||
    !Array.isArray(history.chronic_conditions) || !history.chronic_conditions.every(cleanNullableString) ||
    !Array.isArray(history.active_prescriptions) || history.active_prescriptions.length >= 25) return false;

  return history.active_prescriptions.every((rx) =>
    Array.isArray(rx?.items) && (rx.items.length === 0
      ? !!cleanNullableString(rx.primary_medication_name)
      : rx.items.every((item: Record<string, unknown> | null) =>
        [item?.generic_name, item?.medication_name, item?.name, item?.vademecum_drug_id, item?.drug_id]
          .some(cleanNullableString)))
  );
}

function hasFullCoverage(payload: GuardiaRpcPayload, inputs: GuardiaInputs): boolean {
  const resolved = payload.resolved_regimen;
  const count = inputs.p_candidate_drugs.length + inputs.p_comedication_drugs.length;
  if (payload.published_only !== true || inputs.p_include_unapproved !== false || payload.pending_approval_count !== 0 ||
    !Array.isArray(payload.unresolved_items) || payload.unresolved_items.length !== 0 ||
    !Array.isArray(resolved) || resolved.length !== count || payload.summary?.resolved_count !== count ||
    payload.summary.unresolved_count !== 0 || typeof payload.requires_override_reason !== 'boolean' ||
    !['clear', 'moderate_monitor', 'major_action_required', 'contraindicated'].includes(String(payload.overall_decision)) ||
    !Array.isArray(payload.interactions) || payload.interactions.length !== payload.summary.interactions_count ||
    !Array.isArray(payload.duplication_alerts) || payload.duplication_alerts.length !== payload.summary.duplications_count ||
    !Array.isArray(payload.patient_context_alerts) || payload.patient_context_alerts.length !== payload.summary.context_alerts_count ||
    !Array.isArray(payload.guardia_red_flag_adrs) || payload.guardia_red_flag_adrs.length !== payload.summary.red_flag_adrs_count
  ) return false;

  const covered = (items: RegimenDrugInputPayload[], role: string) => items.every((item, index) =>
    resolved.some((row) => row?.regimen_role === role && row.slot_index === index + 1 &&
      row.resolution_state === 'resolved_validated' && row.publication_status === APPROVED_PUBLICATION_STATUS &&
      (row.monograph_status === VALIDATED_MONOGRAPH_STATUS ||
        (role === 'comedication' && row.monograph_status === INTERACTION_TRIGGER_STATUS)) &&
      (item.drug_id ? row.drug_id === item.drug_id : row.raw_name === item.raw_name && !!row.drug_id))
  );
  return covered(inputs.p_candidate_drugs, 'candidate') && covered(inputs.p_comedication_drugs, 'comedication');
}

function matchesAlert(payload: GuardiaRpcPayload, drugId: string, trigger: string): boolean {
  return (Array.isArray(payload.patient_context_alerts) && payload.patient_context_alerts.some((alert) =>
    alert?.target_drug_id === drugId && alert.condition_key === trigger)) ||
    (Array.isArray(payload.interactions) && payload.interactions.some((alert) =>
      alert?.interaction_id === trigger && (alert.left_drug_id === drugId || alert.right_drug_id === drugId))) ||
    (Array.isArray(payload.guardia_red_flag_adrs) && payload.guardia_red_flag_adrs.some((alert) =>
      alert?.target_drug_id === drugId && alert.adr_id === trigger));
}

// The RPC returns a catalog by drug, not a recommendation. Probe the substituted
// regimen once, without recursing into its own catalog or changing the original decision.
export async function evaluateGuardiaAlternatives(
  payload: GuardiaRpcPayload,
  inputs: GuardiaInputs,
  evaluate: (proposal: GuardiaInputs) => Promise<GuardiaRpcPayload | null>,
): Promise<VerifiedAlternative[]> {
  const ctx = inputs.p_patient_context;
  if (!Array.isArray(payload.justified_alternatives) || !payload.justified_alternatives.length ||
    !hasFullCoverage(payload, inputs) || typeof ctx.is_pregnant !== 'boolean' ||
    typeof ctx.is_lactating !== 'boolean' || !Number.isInteger(ctx.age_years) ||
    !Number.isFinite(ctx.egfr_ml_min ?? ctx.crcl_ml_min) || !Array.isArray(ctx.allergy_classes) ||
    (ctx.is_pregnant ? !Number.isFinite(ctx.gestational_weeks) : ctx.gestational_weeks != null)) return [];

  const verified: VerifiedAlternative[] = [];
  for (const alt of payload.justified_alternatives) {
    if (!alt || typeof alt !== 'object' || Array.isArray(alt)) continue;
    const trigger = 'trigger_code' in alt ? alt.trigger_code : alt.blocking_scenario_key;
    const drugId = alt.problematic_drug_id;
    const replacement = alt.alternative_drug_id;
    if (![trigger, drugId, replacement, alt.problematic_inn_es, alt.alternative_inn_es, alt.alternative_id]
      .every((value) => typeof value === 'string' && value.trim() && value.trim() === value) ||
      ('blocking_scenario_key' in alt && alt.blocking_scenario_key !== trigger) ||
      drugId === replacement || !matchesAlert(payload, drugId, trigger)) continue;

    // Only the planned medication is editable here. Never remove a baseline drug to clear a finding.
    if (inputs.p_candidate_drugs.filter((drug) => drug.drug_id === drugId).length !== 1) continue;
    const proposal = {
      ...inputs,
      p_candidate_drugs: inputs.p_candidate_drugs.map((drug) => drug.drug_id === drugId
        ? { ...drug, drug_id: replacement, raw_name: alt.alternative_inn_es }
        : drug),
    };
    try {
      const check = await evaluate(proposal);
      if (!check || !hasFullCoverage(check, proposal) || check.requires_override_reason !== false ||
        (check.overall_decision !== 'clear' && check.overall_decision !== 'moderate_monitor')) continue;
      // The name shown must belong to the exact candidate that was evaluated.
      // A brand alias or a close spelling cannot establish clinical identity.
      if (!Array.isArray(check.resolved_regimen) || !check.resolved_regimen.some((row) =>
        row.regimen_role === 'candidate' && row.drug_id === replacement && row.inn_es === alt.alternative_inn_es
      )) continue;
      // The RPC reports red flags separately from its overall decision.
      if (!Array.isArray(check.guardia_red_flag_adrs) || !check.guardia_red_flag_adrs.every((alert) =>
        alert?.guardia_alert_tier === 'serious_monitor' &&
        (alert.severity_tier === undefined || severityRank(mapSeverityTier(alert.severity_tier)) < severityRank('HIGH'))
      )) continue;
      const safe = [check.interactions, check.duplication_alerts, check.patient_context_alerts].every((group) =>
        Array.isArray(group) && group.every((alert) => severityRank(mapSeverityTier(alert?.severity_tier)) < severityRank('HIGH'))
      );
      if (safe) verified.push({ source: payload, alternative: { ...alt, trigger_code: trigger } });
    } catch {
      // A failed optional probe cannot suppress the original alerts or authorize a replacement.
    }
  }
  return verified;
}

function buildGuardiaSummary(payload: GuardiaRpcPayload, checks: VerifiedAlternative[] = []) {
  // A check belongs to one evaluation, even if another patient has the same drug and trigger.
  const verified = checks.filter((check) => check.source === payload).map((check) => check.alternative);
  return {
    overallDecision: String(payload.overall_decision ?? '').trim().toLowerCase(),
    publishedOnly: payload.published_only,
    pendingApprovalCount: typeof payload.pending_approval_count === 'number' ? payload.pending_approval_count : 0,
    requiresOverrideReason: Boolean(payload.requires_override_reason),
    summary: payload.summary ? { ...payload.summary, alternatives_count: verified.length } : null,
    unresolvedItems: Array.isArray(payload.unresolved_items) ? payload.unresolved_items : [],
    duplicationAlerts: Array.isArray(payload.duplication_alerts) ? payload.duplication_alerts : [],
    patientContextAlerts: Array.isArray(payload.patient_context_alerts) ? payload.patient_context_alerts : [],
    guardiaRedFlagAdrs: Array.isArray(payload.guardia_red_flag_adrs) ? payload.guardia_red_flag_adrs : [],
    justifiedAlternatives: verified,
  };
}

export function mapTreatmentGuardiaToCandidateResponse(params: {
  patientId: string;
  candidateMedicationId: string;
  includePatientActiveMedicationHistory: boolean;
  treatmentContextLoaded: boolean;
  guardiaPayload: GuardiaRpcPayload | null | undefined;
  verifiedAlternatives?: VerifiedAlternative[];
}): EvaluateClinicalCandidateResponse {
  const {
    patientId,
    candidateMedicationId,
    includePatientActiveMedicationHistory,
    treatmentContextLoaded,
    guardiaPayload,
  } = params;

  if (!includePatientActiveMedicationHistory || !treatmentContextLoaded) {
    return buildFailClosedCandidateResponse(
      'NOT_EVALUATED',
      patientId,
      candidateMedicationId,
      ['patient_active_medication_history_required'],
    );
  }

  if (!guardiaPayload || typeof guardiaPayload !== 'object' || Array.isArray(guardiaPayload)) {
    return buildFailClosedCandidateResponse(
      'QUERY_ERROR',
      patientId,
      candidateMedicationId,
      ['invalid_guardia_response'],
    );
  }

  // Fail-closed: never accept unapproved content as a clinical clearance.
  if (guardiaPayload.published_only !== true) {
    return buildFailClosedCandidateResponse(
      'QUERY_ERROR',
      patientId,
      candidateMedicationId,
      ['unapproved_runtime_mode_rejected'],
    );
  }

  const rawResolved = Array.isArray(guardiaPayload.resolved_regimen) ? guardiaPayload.resolved_regimen : [];
  const rawUnresolved = Array.isArray(guardiaPayload.unresolved_items) ? guardiaPayload.unresolved_items : [];
  const rawInteractions = Array.isArray(guardiaPayload.interactions) ? guardiaPayload.interactions : [];
  const rawDuplications = Array.isArray(guardiaPayload.duplication_alerts) ? guardiaPayload.duplication_alerts : [];
  const rawContextAlerts = Array.isArray(guardiaPayload.patient_context_alerts)
    ? guardiaPayload.patient_context_alerts
    : [];
  const pendingCount = typeof guardiaPayload.pending_approval_count === 'number'
    ? guardiaPayload.pending_approval_count
    : 0;
  const overallDecision = String(guardiaPayload.overall_decision ?? '').trim().toLowerCase();

  const candidateResolved = rawResolved.some((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const item = entry as Record<string, unknown>;
    return item.regimen_role === 'candidate' &&
      String(item.drug_id ?? '') === candidateMedicationId &&
      isPublishedClinicalRecord(item.publication_status) &&
      item.monograph_status === VALIDATED_MONOGRAPH_STATUS &&
      item.resolution_state === 'resolved_validated';
  });

  const allResolvedApproved = rawResolved.every((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const item = entry as Record<string, unknown>;
    return isPublishedClinicalRecord(item.publication_status);
  });

  const evaluatedMedicationIds = dedupeStrings(
    rawResolved
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
      .filter((item) => isPublishedClinicalRecord(item.publication_status))
      .map((item) => String(item.drug_id ?? '').trim()),
  );

  const mappedInteractions: EvaluateClinicalCandidateResponse['interactions'] = [];
  let maxSeverity: EvaluateClinicalCandidateResponse['highestSeverity'] = 'NONE';

  const trackSeverity = (sev: EvaluateClinicalCandidateResponse['highestSeverity']) => {
    if (severityRank(sev) > severityRank(maxSeverity)) {
      maxSeverity = sev;
    }
  };

  for (const interRaw of rawInteractions) {
    if (!interRaw || typeof interRaw !== 'object') continue;
    const inter = interRaw as Record<string, unknown>;
    const sev = mapSeverityTier(inter.severity_tier);
    trackSeverity(sev);
    mappedInteractions.push({
      leftMedicationId: String(inter.left_drug_id ?? ''),
      rightMedicationId: String(inter.right_drug_id ?? ''),
      status: 'INTERACTION_DETECTED',
      severity: sev,
      clinicalRisk: cleanNullableString(inter.clinical_consequence),
      mechanism: cleanNullableString(inter.mechanism),
      recommendedAction: cleanNullableString(inter.action_now),
      evidenceTrace: {
        sourceId: String(inter.source_chapter_id ?? 'guardia_vademecum'),
        sourceVersion: String(inter.source_pages ?? 'goodman_14e'),
        reviewedAt: null,
        scope: 'FULL_PATIENT_REGIMEN',
        validationStatus: ANDROID_APPROVED_VALIDATION_STATUS,
      },
    });
  }

  for (const dupRaw of rawDuplications) {
    if (!dupRaw || typeof dupRaw !== 'object') continue;
    const dup = dupRaw as Record<string, unknown>;
    const sev = mapSeverityTier(dup.severity_tier);
    trackSeverity(sev);
    mappedInteractions.push({
      leftMedicationId: String(dup.drug_a_id ?? dup.shared_code ?? candidateMedicationId),
      rightMedicationId: String(dup.drug_b_id ?? dup.shared_code ?? candidateMedicationId),
      status: 'INTERACTION_DETECTED',
      severity: sev,
      clinicalRisk: cleanNullableString(dup.clinical_message) ?? cleanNullableString(dup.shared_label),
      recommendedAction: 'Verificar duplicidad terapéutica o tríada nefrotóxica antes de prescribir.',
      evidenceTrace: {
        sourceId: 'guardia_vademecum',
        sourceVersion: 'goodman_14e',
        reviewedAt: null,
        scope: 'FULL_PATIENT_REGIMEN',
        validationStatus: ANDROID_APPROVED_VALIDATION_STATUS,
      },
    });
  }

  for (const ctxRaw of rawContextAlerts) {
    if (!ctxRaw || typeof ctxRaw !== 'object') continue;
    const ctxAlert = ctxRaw as Record<string, unknown>;
    const sev = mapSeverityTier(ctxAlert.severity_tier);
    trackSeverity(sev);
    mappedInteractions.push({
      leftMedicationId: String(ctxAlert.target_drug_id ?? candidateMedicationId),
      rightMedicationId: String(ctxAlert.condition_key ?? 'PATIENT_CONTEXT'),
      status: 'INTERACTION_DETECTED',
      severity: sev,
      clinicalRisk: cleanNullableString(ctxAlert.clinical_consequence),
      recommendedAction: [
        cleanNullableString(ctxAlert.dose_adjustment_rule),
        cleanNullableString(ctxAlert.action_now),
      ].filter(Boolean).join(' · ') || null,
      evidenceTrace: {
        sourceId: String(ctxAlert.source_chapter_id ?? 'guardia_vademecum'),
        sourceVersion: String(ctxAlert.source_pages ?? 'goodman_14e'),
        reviewedAt: null,
        scope: 'FULL_PATIENT_REGIMEN',
        validationStatus: ANDROID_APPROVED_VALIDATION_STATUS,
      },
    });
  }

  const missingFactors = dedupeStrings(
    rawUnresolved
      .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
      .map((u) => {
        const name = cleanNullableString(u.raw_name) ?? cleanNullableString(u.matched_drug_id) ?? 'item';
        const reason = cleanNullableString(u.reason) ?? 'unresolved';
        return `${name}:${reason}`;
      }),
  );

  const hasDetectedAlerts = mappedInteractions.length > 0;
  const patientMedicationListReconciled = rawUnresolved.length === 0 && pendingCount === 0 && allResolvedApproved;
  const sourceCoverageComplete =
    candidateResolved &&
    rawUnresolved.length === 0 &&
    pendingCount === 0 &&
    allResolvedApproved;

  const guardiaSummary = buildGuardiaSummary(guardiaPayload, params.verifiedAlternatives);

  if (hasDetectedAlerts) {
    return {
      evaluationStatus: 'INTERACTION_DETECTED',
      highestSeverity: maxSeverity,
      missingPatientFactors: missingFactors,
      interactions: mappedInteractions,
      evaluatedPatientId: patientId,
      evaluatedCandidateMedicationId: candidateMedicationId,
      evaluationScope: 'FULL_PATIENT_REGIMEN',
      patientMedicationListReconciled,
      sourceCoverageComplete,
      evaluatedMedicationIds,
      evidenceTrace: {
        sourceId: 'guardia_vademecum',
        sourceVersion: 'goodman_14e',
        reviewedAt: null,
        scope: 'FULL_PATIENT_REGIMEN',
        validationStatus: sourceCoverageComplete
          ? ANDROID_APPROVED_VALIDATION_STATUS
          : ANDROID_PENDING_VALIDATION_STATUS,
      },
      guardiaSummary,
    };
  }

  if (pendingCount > 0 || overallDecision === 'pending_clinical_approval' || !allResolvedApproved) {
    return {
      evaluationStatus: 'NOT_EVALUATED',
      highestSeverity: 'NONE',
      missingPatientFactors: dedupeStrings(['pending_clinical_approval', ...missingFactors]),
      interactions: [],
      evaluatedPatientId: patientId,
      evaluatedCandidateMedicationId: candidateMedicationId,
      evaluationScope: 'FULL_PATIENT_REGIMEN',
      patientMedicationListReconciled: false,
      sourceCoverageComplete: false,
      evaluatedMedicationIds,
      evidenceTrace: {
        sourceId: 'guardia_vademecum',
        sourceVersion: 'goodman_14e',
        reviewedAt: null,
        scope: 'FULL_PATIENT_REGIMEN',
        validationStatus: ANDROID_PENDING_VALIDATION_STATUS,
      },
      guardiaSummary,
    };
  }

  if (!candidateResolved || rawUnresolved.length > 0 || overallDecision === 'incomplete_coverage') {
    return {
      evaluationStatus: 'INSUFFICIENT_PATIENT_DATA',
      highestSeverity: 'NONE',
      missingPatientFactors: missingFactors.length > 0 ? missingFactors : ['incomplete_source_coverage'],
      interactions: [],
      evaluatedPatientId: patientId,
      evaluatedCandidateMedicationId: candidateMedicationId,
      evaluationScope: 'FULL_PATIENT_REGIMEN',
      patientMedicationListReconciled: false,
      sourceCoverageComplete: false,
      evaluatedMedicationIds,
      evidenceTrace: {
        sourceId: 'guardia_vademecum',
        sourceVersion: 'goodman_14e',
        reviewedAt: null,
        scope: 'FULL_PATIENT_REGIMEN',
        validationStatus: ANDROID_PENDING_VALIDATION_STATUS,
      },
      guardiaSummary,
    };
  }

  if (overallDecision !== 'clear') {
    return {
      ...buildFailClosedCandidateResponse(
        'QUERY_ERROR',
        patientId,
        candidateMedicationId,
        [`unexpected_overall_decision:${overallDecision || 'empty'}`],
      ),
      guardiaSummary,
    };
  }

  return {
    evaluationStatus: 'NO_KNOWN_INTERACTION_IN_SOURCE',
    highestSeverity: 'NONE',
    missingPatientFactors: [],
    interactions: [],
    evaluatedPatientId: patientId,
    evaluatedCandidateMedicationId: candidateMedicationId,
    evaluationScope: 'FULL_PATIENT_REGIMEN',
    patientMedicationListReconciled: true,
    sourceCoverageComplete: true,
    evaluatedMedicationIds,
    evidenceTrace: {
      sourceId: 'guardia_vademecum',
      sourceVersion: 'goodman_14e',
      reviewedAt: null,
      scope: 'FULL_PATIENT_REGIMEN',
      validationStatus: ANDROID_APPROVED_VALIDATION_STATUS,
    },
    guardiaSummary,
  };
}

export function mapTreatmentGuardiaToPrescriptionSafety(params: {
  guardiaPayload: GuardiaRpcPayload | null | undefined;
  verifiedAlternatives?: VerifiedAlternative[];
  plannedMedicationIds: string[];
}): PrescriptionSafetyEvaluation {
  const { guardiaPayload, plannedMedicationIds } = params;
  if (!guardiaPayload || typeof guardiaPayload !== 'object' || Array.isArray(guardiaPayload)) {
    return {
      evaluationStatus: 'QUERY_ERROR',
      highestSeverity: 'NONE',
      canEmit: false,
      requiresExplicitOverride: false,
      missingPatientFactors: ['invalid_guardia_response'],
      findings: [],
      guardiaSummary: null,
    };
  }

  if (guardiaPayload.published_only !== true) {
    return {
      evaluationStatus: 'QUERY_ERROR',
      highestSeverity: 'NONE',
      canEmit: false,
      requiresExplicitOverride: false,
      missingPatientFactors: ['unapproved_runtime_mode_rejected'],
      findings: [],
      guardiaSummary: null,
    };
  }

  const rawResolved = Array.isArray(guardiaPayload.resolved_regimen) ? guardiaPayload.resolved_regimen : [];
  const rawUnresolved = Array.isArray(guardiaPayload.unresolved_items) ? guardiaPayload.unresolved_items : [];
  const rawInteractions = Array.isArray(guardiaPayload.interactions) ? guardiaPayload.interactions : [];
  const rawDuplications = Array.isArray(guardiaPayload.duplication_alerts) ? guardiaPayload.duplication_alerts : [];
  const rawContextAlerts = Array.isArray(guardiaPayload.patient_context_alerts)
    ? guardiaPayload.patient_context_alerts
    : [];
  const pendingCount = typeof guardiaPayload.pending_approval_count === 'number'
    ? guardiaPayload.pending_approval_count
    : 0;
  const overallDecision = String(guardiaPayload.overall_decision ?? '').trim().toLowerCase();

  const resolvedApprovedCandidateIds = new Set(
    rawResolved
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .filter((e) =>
        e.regimen_role === 'candidate' &&
        isPublishedClinicalRecord(e.publication_status) &&
        e.monograph_status === VALIDATED_MONOGRAPH_STATUS &&
        e.resolution_state === 'resolved_validated'
      )
      .map((e) => String(e.drug_id ?? '').trim()),
  );

  const allPlannedResolved = plannedMedicationIds.length > 0 &&
    plannedMedicationIds.every((id) => resolvedApprovedCandidateIds.has(id));

  const findings: PrescriptionSafetyEvaluation['findings'] = [];
  let maxSeverity: PrescriptionSafetyEvaluation['highestSeverity'] = 'NONE';
  const pickHigher = (
    a: PrescriptionSafetyEvaluation['highestSeverity'],
    b: PrescriptionSafetyEvaluation['highestSeverity'],
  ): PrescriptionSafetyEvaluation['highestSeverity'] => (severityRank(b) > severityRank(a) ? b : a);

  for (const interRaw of rawInteractions) {
    if (!interRaw || typeof interRaw !== 'object') continue;
    const inter = interRaw as Record<string, unknown>;
    const sev = mapSeverityTier(inter.severity_tier);
    maxSeverity = pickHigher(maxSeverity, sev);
    findings.push({
      findingId: String(inter.interaction_id ?? 'interaction'),
      kind: String(inter.interaction_scope ?? 'INTERACTION'),
      severity: sev,
      involvedMedicationIds: cleanStringArray([inter.left_drug_id, inter.right_drug_id]),
      clinicalRisk: String(inter.clinical_consequence ?? ''),
      recommendedAction: String(inter.action_now ?? ''),
      status: 'INTERACTION_DETECTED',
      requiresOverride: sev === 'HIGH' || sev === 'CONTRAINDICATED',
      isOverridden: false,
    });
  }

  for (const dupRaw of rawDuplications) {
    if (!dupRaw || typeof dupRaw !== 'object') continue;
    const dup = dupRaw as Record<string, unknown>;
    const sev = mapSeverityTier(dup.severity_tier);
    maxSeverity = pickHigher(maxSeverity, sev);
    findings.push({
      findingId: String(dup.shared_code ?? dup.duplication_type ?? 'duplication'),
      kind: String(dup.duplication_type ?? 'DUPLICATION'),
      severity: sev,
      involvedMedicationIds: cleanStringArray([dup.drug_a_id, dup.drug_b_id]),
      clinicalRisk: String(dup.clinical_message ?? dup.shared_label ?? ''),
      recommendedAction: 'Evitar duplicación o justificar explícitamente antes de emitir.',
      status: 'INTERACTION_DETECTED',
      requiresOverride: sev === 'HIGH' || sev === 'CONTRAINDICATED',
      isOverridden: false,
    });
  }

  for (const ctxRaw of rawContextAlerts) {
    if (!ctxRaw || typeof ctxRaw !== 'object') continue;
    const ctxAlert = ctxRaw as Record<string, unknown>;
    const sev = mapSeverityTier(ctxAlert.severity_tier);
    maxSeverity = pickHigher(maxSeverity, sev);
    findings.push({
      findingId: String(ctxAlert.rule_id ?? 'context_alert'),
      kind: String(ctxAlert.context_domain ?? 'PATIENT_CONTEXT'),
      severity: sev,
      involvedMedicationIds: cleanStringArray([ctxAlert.target_drug_id]),
      clinicalRisk: String(ctxAlert.clinical_consequence ?? ''),
      recommendedAction: [
        cleanNullableString(ctxAlert.dose_adjustment_rule),
        cleanNullableString(ctxAlert.action_now),
      ].filter(Boolean).join(' · '),
      status: 'INTERACTION_DETECTED',
      requiresOverride: sev === 'HIGH' || sev === 'CONTRAINDICATED',
      isOverridden: false,
    });
  }

  const missingFactors = dedupeStrings(
    rawUnresolved
      .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
      .map((u) => {
        const name = cleanNullableString(u.raw_name) ?? cleanNullableString(u.matched_drug_id) ?? 'item';
        const reason = cleanNullableString(u.reason) ?? 'unresolved';
        return `${name}:${reason}`;
      }),
  );

  if (pendingCount > 0) {
    missingFactors.push('pending_clinical_approval');
  }

  const guardiaSummary = buildGuardiaSummary(guardiaPayload, params.verifiedAlternatives);

  if (findings.length > 0) {
    return {
      evaluationStatus: 'INTERACTION_DETECTED',
      highestSeverity: maxSeverity,
      canEmit: false,
      requiresExplicitOverride: Boolean(guardiaPayload.requires_override_reason) ||
        maxSeverity === 'HIGH' ||
        maxSeverity === 'CONTRAINDICATED',
      missingPatientFactors: dedupeStrings(missingFactors),
      findings,
      guardiaSummary,
    };
  }

  if (pendingCount > 0 || overallDecision === 'pending_clinical_approval') {
    return {
      evaluationStatus: 'NOT_EVALUATED',
      highestSeverity: 'NONE',
      canEmit: false,
      requiresExplicitOverride: false,
      missingPatientFactors: dedupeStrings(['pending_clinical_approval', ...missingFactors]),
      findings: [],
      guardiaSummary,
    };
  }

  if (!allPlannedResolved || rawUnresolved.length > 0 || overallDecision === 'incomplete_coverage') {
    return {
      evaluationStatus: 'INSUFFICIENT_PATIENT_DATA',
      highestSeverity: 'NONE',
      canEmit: false,
      requiresExplicitOverride: false,
      missingPatientFactors: missingFactors.length > 0 ? dedupeStrings(missingFactors) : ['incomplete_source_coverage'],
      findings: [],
      guardiaSummary,
    };
  }

  if (overallDecision !== 'clear') {
    return {
      evaluationStatus: 'QUERY_ERROR',
      highestSeverity: 'NONE',
      canEmit: false,
      requiresExplicitOverride: false,
      missingPatientFactors: [`unexpected_overall_decision:${overallDecision || 'empty'}`],
      findings: [],
      guardiaSummary,
    };
  }

  return {
    evaluationStatus: 'NO_KNOWN_INTERACTION_IN_SOURCE',
    highestSeverity: 'NONE',
    canEmit: true,
    requiresExplicitOverride: false,
    missingPatientFactors: [],
    findings: [],
    guardiaSummary,
  };
}

export function encodeSearchCursor(params: {
  query: string;
  populationScope: string;
  pageSize: number;
  offset: number;
}): string {
  const payload = {
    v: 1,
    q: params.query.trim().toLowerCase(),
    scope: normalizePopulationScope(params.populationScope),
    pageSize: params.pageSize,
    offset: params.offset,
  };
  return toBase64Url(JSON.stringify(payload));
}

export function decodeSearchCursor(
  cursor: string,
  expected: { query: string; populationScope: string; pageSize: number },
): number | null {
  if (!cursor || typeof cursor !== 'string' || cursor.length > 512) return null;
  try {
    const raw = fromBase64Url(cursor);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.v !== 1) return null;
    if (parsed.q !== expected.query.trim().toLowerCase()) return null;
    if (parsed.scope !== normalizePopulationScope(expected.populationScope)) return null;
    if (parsed.pageSize !== expected.pageSize) return null;
    if (typeof parsed.offset !== 'number' || !Number.isInteger(parsed.offset) || parsed.offset < 0 || parsed.offset > 100) {
      return null;
    }
    return parsed.offset;
  } catch {
    return null;
  }
}

export function normalizePopulationScope(scope: unknown): string {
  const clean = String(scope ?? 'ADULT').trim().toUpperCase();
  return clean || 'ADULT';
}

function cleanNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanStringArray(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter((v) => v.length > 0);
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const clean = v.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string {
  const pad = '='.repeat((4 - (token.length % 4)) % 4);
  const b64 = token.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
