import { type AuthContext, getCorsHeaders, jsonResponse, requireAuth } from '../_shared/auth-helpers.ts';
import { withEdgeSentry } from '../_shared/sentry.ts';
import {
  type ActiveIngredientRow,
  type AdverseReactionRow,
  type ContextRuleRow,
  type GuardiaInputs,
  type GuardiaRpcPayload,
  type PatientContextOverrides,
  type PatientTreatmentContextRpcPayload,
  type RegimenDrugInputPayload,
  buildCatalogItemFromIngredient,
  buildClinicalSheetFromIngredient,
  decodeSearchCursor,
  encodeSearchCursor,
  evaluateGuardiaAlternatives,
  extractPatientRegimenContext,
  hasReplacementHistory,
  isApprovedValidatedIngredient,
  isPublishedInteractionSubstance,
  isValidUuid,
  mapTreatmentGuardiaToCandidateResponse,
  mapTreatmentGuardiaToPrescriptionSafety,
  normalizePopulationScope,
  normalizeVademecumSearchQuery,
  resolveCanonicalSubstanceAlias,
} from '../_shared/vademecum-clinical-contract.ts';

type JsonObject = Record<string, unknown>;

const ALLOWED_ROLES = new Set(['doctor', 'admin', 'platform_admin', 'organization_admin']);
const ALLOWED_OVERALL_DECISIONS = new Set([
  'clear',
  'moderate_monitor',
  'major_action_required',
  'contraindicated',
  'incomplete_coverage',
  'pending_clinical_approval',
]);
const SAFE_ID_RE = /^[A-Z0-9_-]{2,80}$/i;
const CATALOG_CODE_QUERY_RE = /^(?:DRG-[A-Z0-9_-]{2,80}|[A-Z][0-9]{2}[A-Z]{2}[0-9]{2})$/i;
const MAX_BODY_BYTES = 32_768;
const NO_STORE = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
};

function reply(payload: object, status: number, cors: Record<string, string>): Response {
  const response = jsonResponse(payload as Record<string, unknown>, status, cors);
  for (const [k, v] of Object.entries(NO_STORE)) response.headers.set(k, v);
  return response;
}

function errorResponse(code: string, status: number, cors: Record<string, string>, message?: string): Response {
  return reply({ success: false, code, error: message ?? code }, status, cors);
}

function parsePatientContextOverrides(raw: unknown): { ok: true; value: PatientContextOverrides | null } | { ok: false; reason: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'patientContext must be an object' };
  }
  const obj = raw as JsonObject;
  const parseNum = (v: unknown, min: number, max: number, label: string): number | null | 'INVALID' => {
    if (v === undefined || v === null) return null;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      return 'INVALID';
    }
    return v;
  };
  const ageYears = parseNum(obj.ageYears ?? obj.age_years, 0, 130, 'ageYears');
  const weightKg = parseNum(obj.weightKg ?? obj.weight_kg, 0.2, 500, 'weightKg');
  const egfrMlMin = parseNum(obj.egfrMlMin ?? obj.egfr_ml_min, 0, 300, 'egfrMlMin');
  const crclMlMin = parseNum(obj.crclMlMin ?? obj.crcl_ml_min, 0, 300, 'crclMlMin');
  const gestationalWeeks = parseNum(obj.gestationalWeeks ?? obj.gestational_weeks, 0, 46, 'gestationalWeeks');
  if (
    ageYears === 'INVALID' ||
    weightKg === 'INVALID' ||
    egfrMlMin === 'INVALID' ||
    crclMlMin === 'INVALID' ||
    gestationalWeeks === 'INVALID'
  ) {
    return { ok: false, reason: 'Numeric clinical parameter out of valid physiological bounds' };
  }

  const parseStrArray = (v: unknown): string[] | 'INVALID' => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v) || v.length > 50 || v.some((x) => typeof x !== 'string')) return 'INVALID';
    return v.map((x) => (x as string).trim()).filter(Boolean);
  };
  const allergyClasses = parseStrArray(obj.allergyClasses ?? obj.allergy_classes);
  const cie10Codes = parseStrArray(obj.cie10Codes ?? obj.cie10_codes);
  const clinicalFlags = parseStrArray(obj.clinicalFlags ?? obj.clinical_flags);
  const conditionKeys = parseStrArray(obj.conditionKeys ?? obj.condition_keys);
  if (
    allergyClasses === 'INVALID' ||
    cie10Codes === 'INVALID' ||
    clinicalFlags === 'INVALID' ||
    conditionKeys === 'INVALID'
  ) {
    return { ok: false, reason: 'Context list fields must be string arrays of at most 50 items' };
  }

  const rawHepatic = obj.hepaticChildPugh ?? obj.hepatic_child_pugh;
  let hepaticChildPugh: string | null = null;
  if (typeof rawHepatic === 'string' && rawHepatic.trim()) {
    const clean = rawHepatic.trim().toLowerCase();
    if (!['a', 'b', 'c', 'mild', 'moderate', 'severe', 'none', 'normal'].includes(clean)) {
      return { ok: false, reason: 'Invalid hepaticChildPugh stage' };
    }
    hepaticChildPugh = clean;
  }

  return {
    ok: true,
    value: {
      ageYears,
      weightKg,
      egfrMlMin,
      crclMlMin,
      hepaticChildPugh,
      isPregnant: Boolean(obj.isPregnant ?? obj.is_pregnant),
      gestationalWeeks,
      isLactating: Boolean(obj.isLactating ?? obj.is_lactating),
      allergyClasses,
      cie10Codes,
      clinicalFlags,
      conditionKeys,
    },
  };
}

function parseManualComedications(raw: unknown): RegimenDrugInputPayload[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 40) return null;
  const out: RegimenDrugInputPayload[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = item.trim();
      if (clean) {
        const alias = resolveCanonicalSubstanceAlias(clean);
        out.push({
          ...(clean.toUpperCase().startsWith('DRG-')
            ? { drug_id: clean }
            : alias
            ? { drug_id: alias.drugId }
            : {}),
          raw_name: alias?.canonicalName ?? clean,
          source: 'manual_comedication',
        });
      }
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      const obj = item as JsonObject;
      const rawName = String(obj.rawName ?? obj.raw_name ?? obj.medicationName ?? obj.drugId ?? obj.drug_id ?? '').trim();
      const rawDrugId = typeof (obj.drugId ?? obj.drug_id) === 'string'
        ? String(obj.drugId ?? obj.drug_id).trim()
        : null;
      const alias = rawName ? resolveCanonicalSubstanceAlias(rawName) : null;
      const drugId = rawDrugId || alias?.drugId || null;
      const dosage = typeof obj.dosage === 'string' ? obj.dosage.trim() : null;
      if (!rawName && !drugId) continue;
      out.push({
        ...(drugId ? { drug_id: drugId } : {}),
        raw_name: (drugId === alias?.drugId && alias ? alias.canonicalName : rawName) || drugId || '',
        ...(dosage ? { dosage } : {}),
        source: typeof obj.source === 'string' && obj.source.trim() ? obj.source.trim() : 'manual_comedication',
      });
    } else {
      return null;
    }
  }
  return out;
}

function mergeComedicationDrugs(
  base: RegimenDrugInputPayload[],
  manual: RegimenDrugInputPayload[],
): RegimenDrugInputPayload[] {
  const merged: RegimenDrugInputPayload[] = [...base];
  const seenKeys = new Set(
    merged.map((entry) => (entry.drug_id ?? entry.raw_name).trim().toLowerCase()),
  );
  for (const entry of manual) {
    const key = (entry.drug_id ?? entry.raw_name).trim().toLowerCase();
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(entry);
  }
  return merged;
}

async function checkedAlternatives(
  client: AuthContext['userClient'],
  payload: GuardiaRpcPayload,
  inputs: GuardiaInputs,
  history: PatientTreatmentContextRpcPayload,
  context: unknown,
) {
  if (!hasReplacementHistory(history, context)) return [];
  return evaluateGuardiaAlternatives(payload, inputs, async (proposal) => {
    const { data, error } = await client.rpc('evaluate_treatment_guardia', proposal);
    return error ? null : data as GuardiaRpcPayload | null;
  });
}

function isRpcPermissionError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42501' || String(err.message ?? '').toLowerCase().includes('not authorized');
}

export async function arVademecumClinicalHandler(req: Request): Promise<Response> {
  const cors = getCorsHeaders(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return errorResponse('METHOD_NOT_ALLOWED', 405, cors);

  try {
    const auth = await requireAuth(req, cors);
    const { user, userClient, serviceClient } = auth;

    const rawText = await req.text();
    if (!rawText || rawText.length > MAX_BODY_BYTES) {
      return errorResponse('INVALID_REQUEST_SIZE', 400, cors);
    }

    let body: JsonObject;
    try {
      const parsed: unknown = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return errorResponse('INVALID_JSON', 400, cors);
      }
      body = parsed as JsonObject;
    } catch {
      return errorResponse('INVALID_JSON', 400, cors);
    }

    const countryCode = String(body.countryCode ?? body.country_code ?? '').trim().toUpperCase();
    if (countryCode !== 'AR') {
      return errorResponse('COUNTRY_REQUIRED', 422, cors, 'El servicio clínico solo admite jurisdicción AR.');
    }

    const { data: profile, error: profileError } = await serviceClient
      .from('profiles')
      .select('role, active')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profileError) throw profileError;
    if (!profile || profile.active !== true || !ALLOWED_ROLES.has(String(profile.role ?? ''))) {
      return errorResponse('FORBIDDEN_ROLE', 403, cors);
    }

    if (profile.role === 'doctor') {
      const { data: doctor, error: doctorError } = await serviceClient
        .from('doctors')
        .select('id, active, care_country')
        .eq('user_id', user.id)
        .maybeSingle();

      if (doctorError) throw doctorError;
      if (!doctor || doctor.active !== true) {
        return errorResponse('DOCTOR_INACTIVE', 403, cors);
      }
      const doctorCareCountry = typeof doctor.care_country === 'string'
        ? doctor.care_country.trim().toUpperCase()
        : '';
      if (doctorCareCountry !== 'AR') {
        return errorResponse('DOCTOR_COUNTRY_MISMATCH', 403, cors);
      }
    }

    const action = String(body.action ?? '').trim();

    if (action === 'search') {
      const rawQuery = String(body.query ?? '').trim();
      const query = CATALOG_CODE_QUERY_RE.test(rawQuery)
        ? rawQuery.toUpperCase()
        : normalizeVademecumSearchQuery(rawQuery) || rawQuery;
      if (rawQuery.length < 2 || rawQuery.length > 160) {
        return errorResponse('INVALID_QUERY', 400, cors, 'La búsqueda requiere entre 2 y 160 caracteres.');
      }
      const includeInteractionTriggers = body.includeInteractionTriggers === true;
      const populationScope = normalizePopulationScope(body.populationScope);
      const rawPageSize = body.pageSize;
      const pageSize = typeof rawPageSize === 'number' && Number.isInteger(rawPageSize)
        ? Math.min(Math.max(rawPageSize, 1), 50)
        : 20;

      let offset = 0;
      if (body.cursor !== undefined && body.cursor !== null) {
        if (typeof body.cursor !== 'string') {
          return errorResponse('INVALID_CURSOR', 400, cors);
        }
        const decodedOffset = decodeSearchCursor(body.cursor, { query, populationScope, pageSize });
        if (decodedOffset === null) {
          return errorResponse('INVALID_CURSOR', 400, cors, 'Cursor de paginación inválido o incompatible.');
        }
        offset = decodedOffset;
      }

      const { data, error } = includeInteractionTriggers
        ? await userClient.rpc('search_vademecum_interaction_substances', {
            search_query: query,
            max_results: 100,
          })
        : await userClient.rpc('search_vademecum_ingredients', {
            search_query: query,
            max_results: 100,
            p_include_unapproved: false,
          });

      if (error) {
        return errorResponse('VADEMECUM_SEARCH_FAILED', 502, cors, error.message);
      }

      // Fail-closed: only approved_published validated monographs (or published triggers when opted in for interactions) enter.
      const rows = (Array.isArray(data) ? data : []) as ActiveIngredientRow[];
      const approvedRows = rows.filter((row) =>
        includeInteractionTriggers
          ? isPublishedInteractionSubstance(row)
          : isApprovedValidatedIngredient(row));
      const slice = approvedRows.slice(offset, offset + pageSize);
      const hasMore = approvedRows.length > offset + pageSize && offset + pageSize < 100;
      const nextCursor = hasMore
        ? encodeSearchCursor({ query, populationScope, pageSize, offset: offset + pageSize })
        : null;

      return reply(
        {
          queryEcho: rawQuery,
          normalizedQuery: query,
          items: slice.map((row) => buildCatalogItemFromIngredient(row, populationScope)),
          nextCursor,
          hasMore,
        },
        200,
        cors,
      );
    }

    if (action === 'clinical_sheet') {
      const medicationId = String(body.medicationId ?? '').trim();
      if (!medicationId || !SAFE_ID_RE.test(medicationId)) {
        return errorResponse('INVALID_MEDICATION_ID', 400, cors);
      }
      const populationScope = normalizePopulationScope(body.populationScope);

      const { data: searchData, error: searchErr } = await userClient.rpc('search_vademecum_ingredients', {
        search_query: medicationId,
        max_results: 10,
        p_include_unapproved: false,
      });
      if (searchErr) {
        return errorResponse('CLINICAL_SHEET_QUERY_FAILED', 502, cors, searchErr.message);
      }

      const candidates = (Array.isArray(searchData) ? searchData : []) as ActiveIngredientRow[];
      const row = candidates.find((item) => String(item.id ?? '').toUpperCase() === medicationId.toUpperCase()) ?? null;

      if (!row) {
        return reply(
          {
            medicationId,
            status: 'NOT_FOUND',
            clinicalSheet: null,
          },
          200,
          cors,
        );
      }

      let contextRules: ContextRuleRow[] = [];
      let adverseReactions: AdverseReactionRow[] = [];

      if (isApprovedValidatedIngredient(row)) {
        const safeDrugId = row.id.trim();
        const safeFamilyId = row.family_id && SAFE_ID_RE.test(row.family_id.trim())
          ? row.family_id.trim()
          : null;
        const targetFilter = safeFamilyId
          ? `drug_id.eq.${safeDrugId},family_id.eq.${safeFamilyId}`
          : `drug_id.eq.${safeDrugId}`;

        const [rulesRes, adrRes] = await Promise.all([
          userClient
            .from('vademecum_patient_context_rules')
            .select('id, severity_tier, condition_label_es, clinical_consequence, dose_adjustment_rule, action_now, publication_status')
            .eq('publication_status', 'approved_published')
            .or(targetFilter)
            .limit(30),
          userClient
            .from('vademecum_adverse_reactions')
            .select('id, reaction_name_es, guardia_alert_tier, clinical_presentation, action_now, publication_status')
            .eq('publication_status', 'approved_published')
            .or(targetFilter)
            .limit(30),
        ]);

        if (rulesRes.error || adrRes.error) {
          return errorResponse('CLINICAL_SHEET_ENRICHMENT_FAILED', 502, cors);
        }
        contextRules = (rulesRes.data ?? []) as ContextRuleRow[];
        adverseReactions = (adrRes.data ?? []) as AdverseReactionRow[];
      }

      const built = buildClinicalSheetFromIngredient(row, {
        populationScope,
        contextRules,
        adverseReactions,
      });

      return reply(
        {
          medicationId: row.id,
          status: built.status,
          clinicalSheet: built.clinicalSheet,
        },
        200,
        cors,
      );
    }

    if (action === 'evaluate_candidate') {
      const patientId = String(body.patientId ?? '').trim();
      const candidateMedicationId = String(body.candidateMedicationId ?? '').trim();
      const includeHistory = body.includePatientActiveMedicationHistory === true;
      const prescriptionMedicationIds = Array.isArray(body.prescriptionMedicationIds)
        ? body.prescriptionMedicationIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const manualComedications = parseManualComedications(body.manualComedications);
      const parsedOverrides = parsePatientContextOverrides(body.patientContext);
      const overrideReason = typeof body.overrideReason === 'string' ? body.overrideReason.trim() : null;

      if (!isValidUuid(patientId)) {
        return errorResponse('INVALID_PATIENT_ID', 400, cors);
      }
      if (!candidateMedicationId || !SAFE_ID_RE.test(candidateMedicationId)) {
        return errorResponse('INVALID_MEDICATION_ID', 400, cors);
      }
      if (manualComedications === null || !parsedOverrides.ok) {
        return errorResponse('INVALID_CLINICAL_CONTEXT', 400, cors, parsedOverrides.ok ? undefined : parsedOverrides.reason);
      }

      if (!includeHistory) {
        return reply(
          mapTreatmentGuardiaToCandidateResponse({
            patientId,
            candidateMedicationId,
            includePatientActiveMedicationHistory: false,
            treatmentContextLoaded: false,
            guardiaPayload: null,
          }),
          200,
          cors,
        );
      }

      const { data: ctxData, error: ctxErr } = await userClient.rpc('get_patient_active_treatment_context', {
        p_patient_id: patientId,
      });

      if (ctxErr) {
        if (isRpcPermissionError(ctxErr)) {
          return errorResponse('PATIENT_ACCESS_DENIED', 403, cors);
        }
        return reply(
          mapTreatmentGuardiaToCandidateResponse({
            patientId,
            candidateMedicationId,
            includePatientActiveMedicationHistory: true,
            treatmentContextLoaded: false,
            guardiaPayload: null,
          }),
          200,
          cors,
        );
      }

      const extracted = extractPatientRegimenContext(
        patientId,
        ctxData as PatientTreatmentContextRpcPayload,
        prescriptionMedicationIds,
        parsedOverrides.value,
      );

      if (!extracted) {
        return reply(
          mapTreatmentGuardiaToCandidateResponse({
            patientId,
            candidateMedicationId,
            includePatientActiveMedicationHistory: true,
            treatmentContextLoaded: false,
            guardiaPayload: null,
          }),
          200,
          cors,
        );
      }

      const comedicationDrugs = mergeComedicationDrugs(
        extracted.comedicationDrugs,
        manualComedications,
      );

      const candidateDrugs: RegimenDrugInputPayload[] = [
        {
          drug_id: candidateMedicationId,
          raw_name: candidateMedicationId,
          source: 'candidate_evaluation',
        },
      ];

      const inputs: GuardiaInputs = {
        p_candidate_drugs: candidateDrugs,
        p_comedication_drugs: comedicationDrugs,
        p_patient_context: extracted.patientContext,
        p_include_unapproved: false,
      };
      const { data: guardiaData, error: guardiaErr } = await userClient.rpc('evaluate_treatment_guardia', inputs);

      if (guardiaErr || !guardiaData || typeof guardiaData !== 'object' || Array.isArray(guardiaData)) {
        return reply(
          mapTreatmentGuardiaToCandidateResponse({
            patientId,
            candidateMedicationId,
            includePatientActiveMedicationHistory: true,
            treatmentContextLoaded: true,
            guardiaPayload: null,
          }),
          200,
          cors,
        );
      }

      const guardiaPayload = guardiaData as GuardiaRpcPayload;
      const mapped = mapTreatmentGuardiaToCandidateResponse({
        patientId,
        candidateMedicationId,
        includePatientActiveMedicationHistory: true,
        treatmentContextLoaded: true,
        guardiaPayload,
        verifiedAlternatives: await checkedAlternatives(userClient, guardiaPayload, inputs, ctxData, body.patientContext),
      });

      const decisionForAudit = String(guardiaPayload.overall_decision ?? '').trim().toLowerCase();
      if (!ALLOWED_OVERALL_DECISIONS.has(decisionForAudit) || guardiaPayload.published_only !== true) {
        return errorResponse('INVALID_GUARDIA_ENGINE_RESPONSE', 502, cors);
      }

      const { error: logErr } = await userClient.rpc('log_vademecum_regimen_evaluation', {
        p_patient_id: patientId,
        p_overall_decision: decisionForAudit,
        p_candidate_drugs: candidateDrugs,
        p_comedication_drugs: comedicationDrugs,
        p_patient_context: extracted.patientContext,
        p_evaluation_snapshot: {
          overall_decision: decisionForAudit,
          published_only: guardiaPayload.published_only,
          evaluation_status: mapped.evaluationStatus,
          evaluation_scope: mapped.evaluationScope,
          patient_medication_list_reconciled: mapped.patientMedicationListReconciled,
          source_coverage_complete: mapped.sourceCoverageComplete,
          interactions_count: mapped.interactions.length,
        },
        p_override_reason: overrideReason || null,
        p_prescription_id: null,
      });

      if (logErr) {
        if (isRpcPermissionError(logErr)) {
          return errorResponse('PATIENT_ACCESS_DENIED', 403, cors);
        }
        return errorResponse('EVALUATION_AUDIT_FAILED', 502, cors);
      }

      return reply(mapped as unknown as Record<string, unknown>, 200, cors);
    }

    if (action === 'validate_prescription') {
      const patientId = String(body.patientId ?? '').trim();
      const plannedRaw = Array.isArray(body.plannedRegimens) ? body.plannedRegimens : null;
      const manualComedications = parseManualComedications(body.manualComedications);
      const parsedOverrides = parsePatientContextOverrides(body.patientContext);
      const overrideReason = typeof body.overrideReason === 'string' ? body.overrideReason.trim() : null;
      const prescriptionId = isValidUuid(body.prescriptionId) ? String(body.prescriptionId).trim() : null;

      if (!isValidUuid(patientId)) {
        return errorResponse('INVALID_PATIENT_ID', 400, cors);
      }
      if (!plannedRaw || plannedRaw.length === 0 || plannedRaw.length > 20) {
        return errorResponse('INVALID_PLANNED_REGIMENS', 400, cors);
      }
      if (manualComedications === null || !parsedOverrides.ok) {
        return errorResponse('INVALID_CLINICAL_CONTEXT', 400, cors);
      }

      const candidateDrugs: RegimenDrugInputPayload[] = [];
      const plannedMedicationIds: string[] = [];
      for (const regRaw of plannedRaw) {
        if (!regRaw || typeof regRaw !== 'object' || Array.isArray(regRaw)) {
          return errorResponse('INVALID_PLANNED_REGIMENS', 400, cors);
        }
        const reg = regRaw as JsonObject;
        const medicationId = String(reg.medicationId ?? '').trim();
        if (!medicationId || !SAFE_ID_RE.test(medicationId)) {
          return errorResponse('INVALID_MEDICATION_ID', 400, cors);
        }
        plannedMedicationIds.push(medicationId);
        candidateDrugs.push({
          drug_id: medicationId,
          raw_name: medicationId,
          dosage: typeof reg.doseText === 'string' && reg.doseText.trim() ? reg.doseText.trim() : null,
          source: 'prescription_item',
        });
      }

      const { data: ctxData, error: ctxErr } = await userClient.rpc('get_patient_active_treatment_context', {
        p_patient_id: patientId,
      });

      if (ctxErr) {
        if (isRpcPermissionError(ctxErr)) {
          return errorResponse('PATIENT_ACCESS_DENIED', 403, cors);
        }
        return errorResponse('PATIENT_CONTEXT_FAILED', 502, cors);
      }

      const extracted = extractPatientRegimenContext(
        patientId,
        ctxData as PatientTreatmentContextRpcPayload,
        [],
        parsedOverrides.value,
      );
      if (!extracted) {
        return errorResponse('INVALID_PATIENT_CONTEXT', 502, cors);
      }

      const comedicationDrugs = mergeComedicationDrugs(
        extracted.comedicationDrugs,
        manualComedications,
      );
      const inputs: GuardiaInputs = {
        p_candidate_drugs: candidateDrugs,
        p_comedication_drugs: comedicationDrugs,
        p_patient_context: extracted.patientContext,
        p_include_unapproved: false,
      };
      const { data: guardiaData, error: guardiaErr } = await userClient.rpc('evaluate_treatment_guardia', inputs);

      if (guardiaErr || !guardiaData || typeof guardiaData !== 'object' || Array.isArray(guardiaData)) {
        return reply(
          {
            evaluation: mapTreatmentGuardiaToPrescriptionSafety({
              guardiaPayload: null,
              plannedMedicationIds,
            }),
          },
          200,
          cors,
        );
      }

      const guardiaPayload = guardiaData as GuardiaRpcPayload;
      const decisionForAudit = String(guardiaPayload.overall_decision ?? '').trim().toLowerCase();
      if (!ALLOWED_OVERALL_DECISIONS.has(decisionForAudit) || guardiaPayload.published_only !== true) {
        return errorResponse('INVALID_GUARDIA_ENGINE_RESPONSE', 502, cors);
      }

      const evaluation = mapTreatmentGuardiaToPrescriptionSafety({
        guardiaPayload,
        verifiedAlternatives: await checkedAlternatives(userClient, guardiaPayload, inputs, ctxData, body.patientContext),
        plannedMedicationIds,
      });

      const { error: logErr } = await userClient.rpc('log_vademecum_regimen_evaluation', {
        p_patient_id: patientId,
        p_overall_decision: decisionForAudit,
        p_candidate_drugs: candidateDrugs,
        p_comedication_drugs: comedicationDrugs,
        p_patient_context: extracted.patientContext,
        p_evaluation_snapshot: {
          overall_decision: decisionForAudit,
          published_only: guardiaPayload.published_only,
          evaluation_status: evaluation.evaluationStatus,
          can_emit: evaluation.canEmit,
          findings_count: evaluation.findings.length,
        },
        p_override_reason: overrideReason || null,
        p_prescription_id: prescriptionId,
      });

      if (logErr) {
        if (isRpcPermissionError(logErr)) {
          return errorResponse('PATIENT_ACCESS_DENIED', 403, cors);
        }
        return errorResponse('EVALUATION_AUDIT_FAILED', 502, cors);
      }

      return reply({ evaluation }, 200, cors);
    }

    return errorResponse('INVALID_ACTION', 400, cors);
  } catch (error) {
    if (error instanceof Response) return error;
    console.error('[ar-vademecum-clinical] unexpected failure', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return errorResponse('INTERNAL_ERROR', 500, cors);
  }
}

export const handler = withEdgeSentry('ar-vademecum-clinical', arVademecumClinicalHandler);

if (import.meta.main) {
  Deno.serve(handler);
}
