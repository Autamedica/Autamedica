import { assertEquals } from "jsr:@std/assert";
import { handler as issueMedicalOrder } from "../issue-medical-order/index.ts";

Deno.test("issue-prescription - Brazilian CPF validation never calls the Argentine SISA verifier", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requestedUrls.push(url);
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "br-doctor-user" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({
        role: "doctor", active: true, sss_validation_status: "pending_review",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({
        id: "br-doctor", user_id: "br-doctor-user", active: true,
        license_type: "CRM", license_number: "123456", uf_brazil: "RS",
        care_country: "BR", cpf: "11111111111",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(input, init);
  };
  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        patientId: "123e4567-e89b-42d3-a456-426614174000",
        countryCode: "BR",
        diagnosis: "Synthetic test",
        items: [{ generic_name: "Synthetic test" }],
        clinicalData: {
          diagnosis: "Synthetic test",
          items: [{ generic_name: "Synthetic test" }],
        },
      }),
    });
    const response = await handler(req);
    assertEquals(response.status, 422);
    assertEquals((await response.json()).code, "BR_DOCTOR_CPF_REQUIRED");
    assertEquals(requestedUrls.some((url) => url.includes("verify-doctor-license")), false);
    assertEquals(requestedUrls.some((url) => url.includes("/rest/v1/prescriptions")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import { handler } from "../issue-prescription/index.ts";

const DUMMY_ENV = () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
};

Deno.test("issue-prescription - OPTIONS preflight", async () => {
  const req = new Request("http://localhost/issue-prescription", {
    method: "OPTIONS",
  });
  const res = await handler(req);
  assertEquals(res.status, 200);
});

Deno.test("issue-prescription - Method Not Allowed", async () => {
  const req = new Request("http://localhost/issue-prescription", {
    method: "GET",
  });
  const res = await handler(req);
  assertEquals(res.status, 405);
  const data = await res.json();
  assertEquals(data.code, "METHOD_NOT_ALLOWED");
});

Deno.test("issue-prescription - Missing Authorization Header", async () => {
  DUMMY_ENV();
  const req = new Request("http://localhost/issue-prescription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ patientId: "pat-123" }),
  });
  const res = await handler(req);
  assertEquals(res.status, 401);
  const data = await res.json();
  assertEquals(data.code, "AUTH_REQUIRED");
});

Deno.test("issue-prescription - Doctor role check fails if role is not doctor", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "user-123" }), { status: 200 });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(
        JSON.stringify({
          first_name: "Juan",
          last_name: "Pérez",
          role: "patient",
          active: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        Authorization: "Bearer token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ patientId: "pat-123", countryCode: "AR" }),
    });
    const res = await handler(req);
    assertEquals(res.status, 403);
    const data = await res.json();
    assertEquals(data.code, "FORBIDDEN_ROLE");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("issue-prescription - Argentina REFEPS required validation", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "doc-user-123" }), { status: 200 });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(
        JSON.stringify({
          first_name: "Martín",
          last_name: "González",
          role: "doctor",
          active: true,
          sss_validation_status: "valid",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(
        JSON.stringify({
          id: "doc-rec-123",
          user_id: "doc-user-123",
          active: true,
          license_number: "12345",
          license_type: "MN",
          care_country: "AR",
          refeps_id: null, // Missing REFEPS
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        Authorization: "Bearer token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        patientId: "pat-123",
        countryCode: "AR",
        items: [{ name: "Ibuprofeno", dosage: "400mg", frequency: "8h" }],
      }),
    });
    const res = await handler(req);
    assertEquals(res.status, 422);
    const data = await res.json();
    assertEquals(data.code, "REFEPS_REQUIRED");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("issue-prescription - Argentina SSS validation required", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "doc-user-123" }), { status: 200 });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(
        JSON.stringify({
          first_name: "Martín",
          last_name: "González",
          role: "doctor",
          active: true,
          sss_validation_status: "pending_review", // Not valid or exempt
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(
        JSON.stringify({
          id: "doc-rec-123",
          user_id: "doc-user-123",
          active: true,
          license_number: "12345",
          license_type: "MN",
          care_country: "AR",
          refeps_id: "REF-12345",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        Authorization: "Bearer token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        patientId: "pat-123",
        countryCode: "AR",
        items: [{ name: "Ibuprofeno", dosage: "400mg", frequency: "8h" }],
      }),
    });
    const res = await handler(req);
    assertEquals(res.status, 422);
    const data = await res.json();
    assertEquals(data.code, "SSS_VALIDATION_REQUIRED");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("issue-prescription - legacy AR and BR issuance never fabricate signed artifacts", async () => {
  DUMMY_ENV();
  const originalFetch = globalThis.fetch;
  const mutations: string[] = [];

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "doctor-demo-user" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({
        role: "doctor", active: true, sss_validation_status: "valid",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({
        id: "doctor-demo", active: true, refeps_id: "REFEPS-DEMO",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (["POST", "PUT", "PATCH", "DELETE"].includes((init?.method || "GET").toUpperCase())) {
      mutations.push(url);
    }
    return originalFetch(input, init);
  };

  try {
    for (const countryCode of ["AR", "BR"]) {
      const req = new Request("http://localhost/issue-prescription", {
        method: "POST",
        headers: {
          Authorization: "Bearer synthetic-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          patientId: "synthetic-patient",
          countryCode,
          items: [{ generic_name: "SYNTHETIC ONLY" }],
        }),
      });
      const res = await handler(req);
      assertEquals(res.status, 422);
      const body = await res.json();
      assertEquals(body.code, countryCode === "AR" ? "ARGENTINE_LICENSE_REQUIRED" : "CRM_UF_REQUIRED");
      assertEquals(body.success, false);
      assertEquals(body.data, undefined);
    }

    const unknownCountryReq = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ patientId: "synthetic-patient", items: [{ generic_name: "TEST" }] }),
    });
    const response = await handler(unknownCountryReq);
    assertEquals(response.status, 422);
    assertEquals((await response.json()).code, "COUNTRY_REQUIRED");
    assertEquals(mutations, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

type IssuanceCase = "verified-error" | "missing-codes" | "legacy-null" | "legacy-old" | "BR";

async function exerciseIssuer(scenario: IssuanceCase) {
  DUMMY_ENV();
  Deno.env.set("AUTAMEDICA_WEB_URL", "https://web.example.com");
  const originalFetch = globalThis.fetch;
  let draftDeleted = false;
  let evidenceCalls = 0;
  const countryCode = scenario === "BR" ? "BR" : "AR";
  const cpf = "0".repeat(8) + "191";
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "ar-doctor-user" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({
        role: "doctor",
        active: true,
        sss_validation_status: "valid",
        sss_last_checked_at: scenario === "legacy-old" ? "2000-01-01T00:00:00Z" : null,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/doctors")) {
      return new Response(JSON.stringify({
        id: "ar-doctor",
        user_id: "ar-doctor-user",
        active: true,
        license_type: countryCode === "BR" ? "CRM" : "MN",
        license_number: "123456",
        care_country: countryCode,
        enrollment_jurisdiction: null,
        uf_brazil: countryCode === "BR" ? "RS" : null,
        cpf,
        refeps_id: "REFEPS-123",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/rpc/mfa_verified_session")) return Response.json("10000000-0000-4000-8000-000000000011");
    if (url.includes("/rest/v1/rpc/mfa_action")) {
      const request = JSON.parse(String(init?.body));
      assertEquals(request.p_action, "bind_draft");
      assertEquals(request.p_data.proof, "10000000-0000-4000-8000-000000000012");
      return Response.json({ proof: "10000000-0000-4000-8000-000000000013" });
    }
    if (url.includes("/rest/v1/doctor_licenses")) {
      return Response.json([{
        license_type: "CRM", license_number: "123456", uf_brazil: "RS", status: "active",
        cfm_validation_status: "valid", cfm_evidence_path: "synthetic", cfm_review_notes: "Synthetic review",
        cfm_reviewed_by: "reviewer", cfm_reviewed_at: "2026-01-01", cfm_last_checked_at: "2026-01-01",
      }]);
    }
    if (url.includes("/rest/v1/rpc/license_evidence_status")) {
      evidenceCalls++;
      return Response.json(scenario === "verified-error" ? "verified" : "legacy_transition");
    }
    if (url.includes("/rest/v1/rpc/can_issue_doctor_document")) {
      return Response.json(true);
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(JSON.stringify({
        id: "123e4567-e89b-42d3-a456-426614174000",
        user_id: "pat-user",
        care_country: countryCode,
        cpf,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/doctor_patient")) {
      return new Response(JSON.stringify({ patient_id: "123e4567-e89b-42d3-a456-426614174000" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (
      url.includes("/rest/v1/patient_care_team") ||
      url.includes("/rest/v1/appointments") ||
      url.includes("/rest/v1/pharmacy_dispatch_requests")
    ) {
      return new Response(JSON.stringify(null), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/prescriptions") && init?.method === "POST") {
      return new Response(JSON.stringify({ id: "draft-rx-1" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/prescriptions") && init?.method === "DELETE") {
      draftDeleted = true;
      return new Response(null, { status: 204 });
    }
    if (url === "https://web.example.com/api/doctors/prescriptions/draft-rx-1/issue") {
      assertEquals(new Headers(init?.headers).get("x-issuance-proof"), "10000000-0000-4000-8000-000000000013");
      if (scenario === "missing-codes") {
        return Response.json({
          success: false, error: {
            code: "VALIDATION", message: "Faltan códigos de Farmalink.",
            details: { errorCode: "farmalink_codes_missing" },
          },
        }, { status: 400 });
      }
      if (scenario !== "verified-error") {
        return Response.json({ success: true, data: {
          id: "draft-rx-1", status: "active", signedPdfUrl: "https://synthetic.invalid/signed",
          cuir: "synthetic", qrContent: "synthetic",
        } });
      }
      return new Response(JSON.stringify({
        success: false,
        error: {
          code: "VALIDATION",
          message: "farmalink_mapping_failed",
          details: "prescriber.documentNumber",
        },
      }), { status: 400, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Unexpected issuer request");
  };

  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        "x-issuance-proof": "10000000-0000-4000-8000-000000000012",
        Authorization: "Bearer synthetic-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        patientId: "123e4567-e89b-42d3-a456-426614174000",
        countryCode,
        diagnosis: "Hipertensión esencial",
        items: [{ generic_name: "Enalapril 10 mg" }],
        clinicalData: {
          diagnosis: "Hipertensión esencial",
          items: [{ generic_name: "Enalapril 10 mg" }],
        },
      }),
    });
    const res = await handler(req);
    assertEquals(evidenceCalls, countryCode === "AR" ? 1 : 0);
    if (scenario !== "verified-error" && scenario !== "missing-codes") {
      assertEquals(res.status, 200);
      const issued = await res.json();
      assertEquals(issued.data.status, "active");
      assertEquals(issued.data.country_code, countryCode);
      assertEquals(draftDeleted, false);
      return;
    }
    assertEquals(res.status, 400);
    const body = await res.json();
    assertEquals(body.success, false);
    assertEquals(body.code, "farmalink_mapping_failed");
    assertEquals(body.details, scenario === "missing-codes"
      ? "codProducto y codDroga de la presentación AR" : "prescriber.documentNumber");
    assertEquals(body.prescriptionId, "draft-rx-1");
    assertEquals(draftDeleted, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

Deno.test("issue-prescription - surfaces missing Farmalink codes with the mobile mapping error contract",
  () => exerciseIssuer("missing-codes"));
Deno.test("issue-prescription - forwards nested Astro jsonFail error code and details cleanly",
  () => exerciseIssuer("verified-error"));
for (const scenario of ["legacy-null", "legacy-old", "BR"] as const) {
  Deno.test(`issue-prescription - ${scenario} reaches issuance without reading the recheck schedule`,
    () => exerciseIssuer(scenario));
}

async function exerciseFarmalinkConflict(errorCode: string) {
  DUMMY_ENV();
  Deno.env.set("AUTAMEDICA_WEB_URL", "https://web.example.com");
  const originalFetch = globalThis.fetch;
  let draftDeleted = false;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return Response.json({ id: "ar-doctor-user" });
    }
    if (url.includes("/rest/v1/profiles")) {
      return Response.json({ role: "doctor", active: true, sss_validation_status: "valid" });
    }
    if (url.includes("/rest/v1/doctors")) {
      return Response.json({
        id: "ar-doctor",
        user_id: "ar-doctor-user",
        active: true,
        license_type: "MN",
        license_number: "123456",
        care_country: "AR",
        refeps_id: "REFEPS-123",
      });
    }
    if (url.includes("/rest/v1/rpc/mfa_verified_session")) return Response.json("10000000-0000-4000-8000-000000000011");
    if (url.includes("/rest/v1/rpc/mfa_action")) {
      return Response.json({ proof: "10000000-0000-4000-8000-000000000013" });
    }
    if (url.includes("/rest/v1/rpc/license_evidence_status")) return Response.json("verified");
    if (url.includes("/rest/v1/rpc/can_issue_doctor_document")) return Response.json(true);
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: "123e4567-e89b-42d3-a456-426614174000", user_id: "pat-user", care_country: "AR" });
    }
    if (url.includes("/rest/v1/doctor_patient")) {
      return Response.json({ patient_id: "123e4567-e89b-42d3-a456-426614174000" });
    }
    if (
      url.includes("/rest/v1/patient_care_team") ||
      url.includes("/rest/v1/appointments") ||
      url.includes("/rest/v1/pharmacy_dispatch_requests")
    ) {
      return Response.json(null);
    }
    if (url.includes("/rest/v1/prescriptions") && init?.method === "POST") {
      return Response.json({ id: "draft-rx-reconcile" }, { status: 201 });
    }
    if (url.includes("/rest/v1/prescriptions") && init?.method === "DELETE") {
      draftDeleted = true;
      return new Response(null, { status: 204 });
    }
    if (url === "https://web.example.com/api/doctors/prescriptions/draft-rx-reconcile/issue") {
      return new Response(JSON.stringify({
        success: false,
        error: {
          code: "CONFLICT",
          message: "Farmalink no pudo confirmar la emisión. No vuelvas a emitirla todavía; verifica su estado antes de reintentar.",
          details: { errorCode },
        },
      }), { status: 409, headers: { "Content-Type": "application/json" } });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        "x-issuance-proof": "10000000-0000-4000-8000-000000000012",
        Authorization: "Bearer synthetic-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        patientId: "123e4567-e89b-42d3-a456-426614174000",
        countryCode: "AR",
        diagnosis: "Hipertensión esencial",
        items: [{ generic_name: "Enalapril 10 mg" }],
        clinicalData: {
          diagnosis: "Hipertensión esencial",
          items: [{ generic_name: "Enalapril 10 mg" }],
        },
      }),
    });
    const res = await handler(req);
    assertEquals(res.status, 409);
    const body = await res.json();
    assertEquals(body.success, false);
    assertEquals(body.code, errorCode);
    assertEquals(body.prescriptionId, "draft-rx-reconcile");
    assertEquals(draftDeleted, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

for (const code of ["farmalink_pending_reconciliation", "farmalink_rejected"]) {
  Deno.test(`issue-prescription - preserves draft and machine code on ${code}`,
    () => exerciseFarmalinkConflict(code));
}

Deno.test("issue-prescription - forwards Farmalink credentials pending status and ReNaPDiS 0268 provenance on AR success", async () => {
  DUMMY_ENV();
  Deno.env.set("AUTAMEDICA_WEB_URL", "https://web.example.com");
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) return Response.json({ id: "ar-doctor-user" });
    if (url.includes("/rest/v1/profiles")) return Response.json({ role: "doctor", active: true, sss_validation_status: "valid" });
    if (url.includes("/rest/v1/doctors")) {
      return Response.json({
        id: "ar-doctor", user_id: "ar-doctor-user", active: true,
        license_type: "MN", license_number: "123456", care_country: "AR", refeps_id: "REFEPS-123",
      });
    }
    if (url.includes("/rest/v1/rpc/mfa_verified_session")) return Response.json("10000000-0000-4000-8000-000000000011");
    if (url.includes("/rest/v1/rpc/mfa_action")) return Response.json({ proof: "10000000-0000-4000-8000-000000000013" });
    if (url.includes("/rest/v1/rpc/license_evidence_status")) return Response.json("verified");
    if (url.includes("/rest/v1/rpc/can_issue_doctor_document")) return Response.json(true);
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: "123e4567-e89b-42d3-a456-426614174000", user_id: "pat-user", care_country: "AR" });
    }
    if (url.includes("/rest/v1/doctor_patient")) return Response.json({ patient_id: "123e4567-e89b-42d3-a456-426614174000" });
    if (
      url.includes("/rest/v1/patient_care_team") ||
      url.includes("/rest/v1/appointments") ||
      url.includes("/rest/v1/pharmacy_dispatch_requests")
    ) return Response.json(null);
    if (url.includes("/rest/v1/prescriptions") && init?.method === "POST") {
      return Response.json({ id: "draft-rx-0268" }, { status: 201 });
    }
    if (url === "https://web.example.com/api/doctors/prescriptions/draft-rx-0268/issue") {
      return Response.json({
        success: true,
        data: {
          id: "draft-rx-0268",
          status: "active",
          cuir: "02680042020102000000000000000000000010101",
          signedPdfUrl: "https://www.autamedica.com/api/doctors/prescriptions/draft-rx-0268/pdf",
          qrContent: "https://www.autamedica.com/verify/02680042020102000000000000000000000010101",
          expiresAt: "2027-01-25T00:00:00.000Z",
          vendorName: "autamedica_renapdis",
          signatureMethod: "electronic_verified",
          farmalinkDispatchStatus: "farmalink_credentials_pending",
          farmalinkDispatchNote: "Receta emitida en AutaMedica (ReNaPDiS 0268). Farmalink prod pendiente.",
        },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const req = new Request("http://localhost/issue-prescription", {
      method: "POST",
      headers: {
        "x-issuance-proof": "10000000-0000-4000-8000-000000000012",
        Authorization: "Bearer synthetic-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        patientId: "123e4567-e89b-42d3-a456-426614174000",
        countryCode: "AR",
        diagnosis: "Faringitis aguda",
        items: [{ generic_name: "Amoxicilina 500 mg" }],
        clinicalData: {
          diagnosis: "Faringitis aguda",
          items: [{ generic_name: "Amoxicilina 500 mg" }],
        },
      }),
    });
    const res = await handler(req);
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.data.cuir, "02680042020102000000000000000000000010101");
    assertEquals(body.data.vendor_name, "autamedica_renapdis");
    assertEquals(body.data.signature_method, "electronic_verified");
    assertEquals(body.data.farmalink_dispatch_status, "farmalink_credentials_pending");
    assertEquals(body.data.expires_at, "2027-01-25T00:00:00.000Z");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

for (const [kind, issueDocument] of [["prescription", handler], ["medical_order", issueMedicalOrder]] as const) {
  for (const denied of [false, null, "refeps", "expired", "changed", "missing", "br", "unknown", "legacy_manual_sisa_review"] as const) {
    const denyEvidence = typeof denied === "string" && denied !== "refeps";
    if (kind === "medical_order" && denyEvidence) continue;
    Deno.test(`${kind} - ${denied ?? "RPC error"} stops a service write before reading a patient`, async () => {
      DUMMY_ENV();
      const originalFetch = globalThis.fetch;
      const attempted: string[] = [];
      let checked: unknown;
      globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/auth/v1/user")) return Response.json({ id: "actor" });
        if (url.includes("/rest/v1/profiles")) {
          return Response.json({ role: "doctor", active: true, sss_validation_status: "valid" });
        }
        if (url.includes("/rest/v1/doctors")) {
          return Response.json({
            id: "doctor", user_id: "actor", active: true, license_type: "MN",
            license_number: "synthetic", care_country: "AR", refeps_id: "synthetic",
          });
        }
        if (url.includes("/rest/v1/rpc/can_issue_doctor_document")) {
          checked = JSON.parse(String(init?.body ?? "{}"));
          return denied !== null ? Response.json(denyEvidence) : Response.json({ code: "42501" }, { status: 403 });
        }
        if (url.includes("/rest/v1/rpc/license_evidence_status")) {
          assertEquals(JSON.parse(String(init?.body)), { p_doctor_id: "doctor" });
          return Response.json(denied === "refeps" ? "irregular" : denyEvidence ? denied : "legacy_transition");
        }
        if (url.includes("/rest/v1/rpc/refeps_issue_blocked")) {
          assertEquals(JSON.parse(String(init?.body)), { p_doctor_id: "doctor" });
          return Response.json(denied === "refeps");
        }
        attempted.push(url);
        return Response.json(null, { status: 403 });
      };
      try {
        const response = await issueDocument(new Request("https://synthetic.invalid/issue", {
          method: "POST",
          headers: { "Authorization": "Bearer synthetic", "Content-Type": "application/json" },
          body: JSON.stringify({
            patientId: "123e4567-e89b-42d3-a456-426614174000", countryCode: "AR", diagnosis: "synthetic",
            studyType: "laboratory", practices: [{ name: "fixture" }], items: [{ generic_name: "fixture" }],
          }),
        }));
        assertEquals(response.status, 403);
        const body = await response.json();
        if (denied === "refeps") {
          assertEquals(body.code, "REFEPS_LICENSE_IRREGULAR");
          assertEquals(body.error.includes("administración"), true);
        } else if (denyEvidence) {
          assertEquals(body.code, "OFFICIAL_LICENSE_VERIFICATION_REQUIRED");
          assertEquals(body.error.includes("verificación oficial vigente"), true);
        } else {
          assertEquals(body.code, "DOCTOR_CREDENTIALS_REQUIRED");
        }
        assertEquals(checked, { p_kind: kind, p_doctor_id: "doctor" });
        assertEquals(attempted, []);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }
}
