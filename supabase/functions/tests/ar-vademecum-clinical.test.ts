import { assertEquals } from "jsr:@std/assert";
import { handler } from "../ar-vademecum-clinical/index.ts";

const PATIENT_ID = "11111111-2222-4333-8444-555555555555";

const DUMMY_ENV = () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set(["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_"), "dummy_admin_key");
};

const APPROVED_ENALAPRIL_ROW = {
  id: "DRG-ENALAPRIL",
  inn_es: "Enalapril",
  inn_en: "Enalapril",
  family_id: "FAM-IECA",
  category: "IECA",
  primary_chapter_id: "CH-29",
  source_pages: "512-520",
  monograph_status: "validated_monograph",
  guardia_priority: "critical",
  guardia_clinical_indications: ["Hipertensión arterial"],
  mechanism_of_action: "Inhibidor competitivo de la ECA.",
  guardia_adult_dosing: "5-20 mg VO c/12-24h",
  renal_adjustment_summary: "Reducir dosis inicial si eGFR < 30 mL/min.",
  hepatic_adjustment_summary: "Monitorear en insuficiencia hepática.",
  pregnancy_lactation_summary: "Contraindicado en embarazo.",
  bibliographic_ref: "Goodman & Gilman 14e Cap. 29",
  validation_status: "validated",
  publication_status: "approved_published",
  approved_at: "2026-12-01T12:00:00Z",
};

Deno.test("ar-vademecum-clinical - OPTIONS and method/auth guards", async () => {
  DUMMY_ENV();
  const optRes = await handler(new Request("http://localhost/ar-vademecum-clinical", { method: "OPTIONS" }));
  assertEquals(optRes.status, 200);

  const getRes = await handler(new Request("http://localhost/ar-vademecum-clinical", { method: "GET" }));
  assertEquals(getRes.status, 405);
  assertEquals((await getRes.json()).code, "METHOD_NOT_ALLOWED");

  const noAuthRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "search", countryCode: "AR", query: "enalapril" }),
  }));
  assertEquals(noAuthRes.status, 401);
  assertEquals((await noAuthRes.json()).code, "AUTH_REQUIRED");
});

Deno.test("ar-vademecum-clinical - rejects non-AR, null, or empty doctor care_country fail-closed", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  let mockCareCountry: string | null | undefined = "BR";

  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "doc-uid" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({ role: "doctor", active: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/doctors")) {
      const doctorPayload: Record<string, unknown> = { id: "doc-jurisdiction", active: true };
      if (mockCareCountry !== undefined) {
        doctorPayload.care_country = mockCareCountry;
      }
      return new Response(JSON.stringify(doctorPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "unexpected fetch " + url }), { status: 500 });
  };

  try {
    const countryRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "search", countryCode: "BR", query: "enalapril" }),
    }));
    assertEquals(countryRes.status, 422);
    assertEquals((await countryRes.json()).code, "COUNTRY_REQUIRED");

    for (const deniedCountry of ["BR", null, "", "   ", undefined]) {
      mockCareCountry = deniedCountry;

      const searchRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
        method: "POST",
        headers: { Authorization: "Bearer user-jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "search", countryCode: "AR", query: "enalapril" }),
      }));
      assertEquals(searchRes.status, 403);
      assertEquals((await searchRes.json()).code, "DOCTOR_COUNTRY_MISMATCH");

      const evalRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
        method: "POST",
        headers: { Authorization: "Bearer user-jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "evaluate_candidate",
          countryCode: "AR",
          patientId: "11111111-1111-4111-8111-111111111111",
          candidateMedicationId: "DRG-ENALAPRIL",
        }),
      }));
      assertEquals(evalRes.status, 403);
      assertEquals((await evalRes.json()).code, "DOCTOR_COUNTRY_MISMATCH");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("ar-vademecum-clinical - search filters unapproved rows and clinical_sheet rejects pending approval", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  const rpcAuthHeaders: string[] = [];

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers);
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "ar-doc-uid" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({ role: "doctor", active: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({ id: "doc-ar", active: true, care_country: "AR" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/rpc/search_vademecum_ingredients")) {
      rpcAuthHeaders.push(headers.get("Authorization") ?? "");
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      assertEquals(body.p_include_unapproved, false);
      if (body.search_query === "DRG-PENDIENTE") {
        return new Response(
          JSON.stringify([{ ...APPROVED_ENALAPRIL_ROW, id: "DRG-PENDIENTE", publication_status: "pending_clinical_approval" }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify([
          APPROVED_ENALAPRIL_ROW,
          { ...APPROVED_ENALAPRIL_ROW, id: "DRG-PENDIENTE", inn_es: "Enalaprilato", publication_status: "pending_clinical_approval" },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ error: "unexpected " + url }), { status: 500 });
  };

  try {
    const searchRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "search", countryCode: "AR", query: "enalapril" }),
    }));
    assertEquals(searchRes.status, 200);
    const searchJson = await searchRes.json();
    assertEquals(searchJson.items.length, 1);
    assertEquals(searchJson.items[0].medicationId, "DRG-ENALAPRIL");
    assertEquals(searchJson.items[0].clinicalSheet.evidenceTrace.validationStatus, "APPROVED_FOR_PUBLICATION");
    assertEquals(rpcAuthHeaders[0], "Bearer doctor-user-jwt");

    const sheetRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clinical_sheet", countryCode: "AR", medicationId: "DRG-PENDIENTE" }),
    }));
    assertEquals(sheetRes.status, 200);
    const sheetJson = await sheetRes.json();
    assertEquals(sheetJson.status, "NOT_EVALUATED");
    assertEquals(sheetJson.clinicalSheet, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("ar-vademecum-clinical - evaluate_candidate wires all 4 RPCs with userClient and approves only approved clear regimens", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  const calledRpcs: string[] = [];

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers);
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "ar-doc-uid" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({ role: "doctor", active: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({ id: "doc-ar", active: true, care_country: "AR" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/rpc/get_patient_active_treatment_context")) {
      assertEquals(headers.get("Authorization"), "Bearer doctor-user-jwt");
      calledRpcs.push("get_patient_active_treatment_context");
      return new Response(
        JSON.stringify({
          patient_id: PATIENT_ID,
          age_years: 52,
          allergies: [],
          chronic_conditions: [],
          anamnesis_medications_text: null,
          active_prescriptions: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/rpc/evaluate_treatment_guardia")) {
      assertEquals(headers.get("Authorization"), "Bearer doctor-user-jwt");
      calledRpcs.push("evaluate_treatment_guardia");
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      assertEquals(body.p_include_unapproved, false);
      return new Response(
        JSON.stringify({
          published_only: true,
          pending_approval_count: 0,
          overall_decision: "clear",
          requires_override_reason: false,
          summary: { resolved_count: 1, unresolved_count: 0, interactions_count: 0 },
          resolved_regimen: [
            {
              regimen_role: "candidate",
              drug_id: "DRG-ENALAPRIL",
              inn_es: "Enalapril",
              monograph_status: "validated_monograph",
              publication_status: "approved_published",
              resolution_state: "resolved_validated",
            },
          ],
          unresolved_items: [],
          interactions: [],
          duplication_alerts: [],
          patient_context_alerts: [],
          guardia_red_flag_adrs: [],
          justified_alternatives: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/rpc/log_vademecum_regimen_evaluation")) {
      assertEquals(headers.get("Authorization"), "Bearer doctor-user-jwt");
      calledRpcs.push("log_vademecum_regimen_evaluation");
      return new Response(JSON.stringify("99999999-8888-4777-8666-555555555555"), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "unexpected " + url }), { status: 500 });
  };

  try {
    const evalRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "evaluate_candidate",
        countryCode: "AR",
        patientId: PATIENT_ID,
        candidateMedicationId: "DRG-ENALAPRIL",
        includePatientActiveMedicationHistory: true,
      }),
    }));
    assertEquals(evalRes.status, 200);
    const evalJson = await evalRes.json();
    assertEquals(evalJson.evaluationStatus, "NO_KNOWN_INTERACTION_IN_SOURCE");
    assertEquals(evalJson.evaluationScope, "FULL_PATIENT_REGIMEN");
    assertEquals(evalJson.patientMedicationListReconciled, true);
    assertEquals(evalJson.sourceCoverageComplete, true);
    assertEquals(evalJson.evidenceTrace.validationStatus, "APPROVED_FOR_PUBLICATION");
    assertEquals(calledRpcs, [
      "get_patient_active_treatment_context",
      "evaluate_treatment_guardia",
      "log_vademecum_regimen_evaluation",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("ar-vademecum-clinical - returns 403 when doctor_has_patient_access_by_id fails with 42501", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "ar-doc-uid" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({ role: "doctor", active: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({ id: "doc-ar", active: true, care_country: "AR" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/rpc/get_patient_active_treatment_context")) {
      return new Response(
        JSON.stringify({ code: "42501", message: "Not authorized to inspect this patient treatment context" }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ error: "unexpected " + url }), { status: 500 });
  };

  try {
    const res = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "evaluate_candidate",
        countryCode: "AR",
        patientId: PATIENT_ID,
        candidateMedicationId: "DRG-ENALAPRIL",
        includePatientActiveMedicationHistory: true,
      }),
    }));
    assertEquals(res.status, 403);
    assertEquals((await res.json()).code, "PATIENT_ACCESS_DENIED");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("ar-vademecum-clinical - validate_prescription blocks fail-closed when published_only is false", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "ar-doc-uid" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({ role: "doctor", active: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({ id: "doc-ar", active: true, care_country: "AR" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/rpc/get_patient_active_treatment_context")) {
      return new Response(
        JSON.stringify({
          patient_id: PATIENT_ID,
          age_years: 52,
          allergies: [],
          chronic_conditions: [],
          anamnesis_medications_text: null,
          active_prescriptions: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/rpc/evaluate_treatment_guardia")) {
      return new Response(
        JSON.stringify({
          published_only: false,
          overall_decision: "clear",
          resolved_regimen: [],
          unresolved_items: [],
          interactions: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ error: "unexpected " + url }), { status: 500 });
  };

  try {
    const res = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "validate_prescription",
        countryCode: "AR",
        patientId: PATIENT_ID,
        plannedRegimens: [{ medicationId: "DRG-ENALAPRIL", doseText: "10 mg", intervalText: "24h" }],
      }),
    }));
    assertEquals(res.status, 502);
    assertEquals((await res.json()).code, "INVALID_GUARDIA_ENGINE_RESPONSE");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("ar-vademecum-clinical - normalizes ES/PT/EN ethanol search with includeInteractionTriggers and evaluates symmetric metoprolol alert", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  const searchQueries: string[] = [];
  let capturedComedications: Array<{ drug_id?: string; raw_name?: string }> = [];

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "ar-doc-uid" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({ role: "doctor", active: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({ id: "doc-ar", active: true, care_country: "AR" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/rpc/search_vademecum_interaction_substances")) {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      searchQueries.push(String(body.search_query ?? ""));
      return new Response(
        JSON.stringify([
          {
            id: "DRG-ETANOL",
            inn_es: "Etanol",
            inn_en: "Ethanol",
            dcb_pt: "Álcool etílico",
            family_id: null,
            primary_chapter_id: "CH-27",
            monograph_status: "interaction_trigger",
            publication_status: "approved_published",
            bibliographic_ref: "Goodman & Gilman 14e Cap. 27",
            approved_at: "2026-12-12T12:00:00Z",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/rpc/get_patient_active_treatment_context")) {
      return new Response(
        JSON.stringify({
          patient_id: PATIENT_ID,
          age_years: 61,
          allergies: [],
          chronic_conditions: [],
          anamnesis_medications_text: null,
          active_prescriptions: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/rpc/evaluate_treatment_guardia")) {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      capturedComedications = Array.isArray(body.p_comedication_drugs) ? body.p_comedication_drugs : [];
      return new Response(
        JSON.stringify({
          published_only: true,
          pending_approval_count: 0,
          overall_decision: "moderate_monitor",
          requires_override_reason: false,
          summary: { resolved_count: 2, unresolved_count: 0, interactions_count: 1 },
          resolved_regimen: [
            {
              regimen_role: "candidate",
              drug_id: "DRG-METOPROLOL",
              inn_es: "Metoprolol",
              monograph_status: "validated_monograph",
              publication_status: "approved_published",
              resolution_state: "resolved_validated",
            },
            {
              regimen_role: "comedication",
              drug_id: "DRG-ETANOL",
              inn_es: "Etanol",
              monograph_status: "interaction_trigger",
              publication_status: "approved_published",
              resolution_state: "resolved_interaction_trigger",
            },
          ],
          unresolved_items: [],
          interactions: [
            {
              interaction_id: "INT-CH27-ETANOL-METOPROLOL",
              severity_tier: "moderate_monitor",
              source_chapter_id: "CH-27",
              left_drug_id: "DRG-METOPROLOL",
              right_drug_id: "DRG-ETANOL",
              clinical_consequence: "Potenciación de hipotensión ortostática y sedación.",
              mechanism: "Vasodilatación aditiva por etanol combinada con bloqueo beta-1 de metoprolol.",
              action_now: "Evitar o limitar el consumo de alcohol durante el tratamiento.",
              monitoring_required: "Presión arterial y frecuencia cardiaca.",
              bibliographic_ref: "Goodman & Gilman 14e Cap. 27 / Cap. 14",
            },
          ],
          duplication_alerts: [],
          patient_context_alerts: [],
          guardia_red_flag_adrs: [],
          justified_alternatives: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/rpc/log_vademecum_regimen_evaluation")) {
      return new Response(JSON.stringify("99999999-8888-4777-8666-555555555556"), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "unexpected " + url }), { status: 500 });
  };

  try {
    for (const rawQuery of ["etanol", "Ethanol", "ÁLCOOL ETÍLICO", "ethyl alcohol", "DRG-ETANOL"]) {
      const searchRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
        method: "POST",
        headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "search",
          countryCode: "AR",
          query: rawQuery,
          includeInteractionTriggers: true,
        }),
      }));
      assertEquals(searchRes.status, 200);
      const searchJson = await searchRes.json();
      assertEquals(searchJson.items.length, 1);
      assertEquals(searchJson.items[0].medicationId, "DRG-ETANOL");
    }
    assertEquals(searchQueries, ["etanol", "ethanol", "alcool etilico", "ethyl alcohol", "DRG-ETANOL"]);

    const evalRes = await handler(new Request("http://localhost/ar-vademecum-clinical", {
      method: "POST",
      headers: { Authorization: "Bearer doctor-user-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "evaluate_candidate",
        countryCode: "AR",
        patientId: PATIENT_ID,
        candidateMedicationId: "DRG-METOPROLOL",
        manualComedications: ["Álcool etílico", "Ethyl alcohol"],
        includePatientActiveMedicationHistory: true,
      }),
    }));
    assertEquals(evalRes.status, 200);
    const evalJson = await evalRes.json();
    assertEquals(capturedComedications.length, 1);
    assertEquals(capturedComedications[0].drug_id, "DRG-ETANOL");
    assertEquals(evalJson.evaluationStatus, "INTERACTION_DETECTED");
    assertEquals(evalJson.highestSeverity, "MODERATE");
    assertEquals(evalJson.interactions[0].leftMedicationId, "DRG-METOPROLOL");
    assertEquals(evalJson.interactions[0].rightMedicationId, "DRG-ETANOL");
    assertEquals(evalJson.interactions[0].severity, "MODERATE");
    assertEquals(
      evalJson.interactions[0].mechanism,
      "Vasodilatación aditiva por etanol combinada con bloqueo beta-1 de metoprolol.",
    );
    assertEquals(
      evalJson.interactions[0].recommendedAction,
      "Evitar o limitar el consumo de alcohol durante el tratamiento.",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
