import { beforeEach, describe, expect, it, vi } from "vitest";

const DOCTOR_USER_ID = "11111111-1111-4111-8111-111111111111";
const DOCTOR_ID = "22222222-2222-4222-8222-222222222222";
const PATIENT_ID = "33333333-3333-4333-8333-333333333333";
const DISPATCH_ID = "44444444-4444-4444-8444-444444444444";

const mocks = vi.hoisted(() => ({
  doctorCountry: "BR" as "AR" | "BR",
  doctorLicenseType: "CRM" as string | null,
  doctorUfBrazil: "SP" as string | null,
  hasPatientAccess: true,
  activeLinkedPatientIds: [] as string[],
  doctorPatientUpserts: [] as Array<Record<string, unknown>>,
  dispatchRow: null as Record<string, unknown> | null,
  insertError: null as { code?: string; message?: string; hint?: string } | null,
  insertedPayloads: [] as Array<Record<string, unknown>>,
  certificateRows: [] as Array<Record<string, unknown>>,
  existingByIdempotencyKey: null as Record<string, unknown> | null,
  linkedCertificateRows: [] as Array<Record<string, unknown>>,
  memedRows: [] as Array<Record<string, unknown>>,
  patientRows: null as Array<Record<string, unknown>> | null,
  privateIdentityRows: [] as Array<Record<string, unknown>>,
  queriedTables: [] as string[],
  loggerError: vi.fn(),
  loggerInfo: vi.fn(),
}));

vi.mock("@autamedica/shared", async (importOriginal) => {
  const original = await importOriginal<typeof import("@autamedica/shared")>();
  return {
    ...original,
    logger: {
      info: mocks.loggerInfo,
      warn: vi.fn(),
      error: mocks.loggerError,
      debug: vi.fn(),
    },
  };
});

vi.mock("@/lib/api-auth", () => ({
  DOCTOR_ROLES: ["doctor"],
  withAuthRole: vi.fn(async () => ({
    user: { id: DOCTOR_USER_ID },
    supabase: {
      rpc: async (fn: string) => ({
        data: fn === "license_evidence_status" ? (mocks.doctorCountry === "BR" ? "br" : "verified") : true,
        error: null,
      }),
    },
    role: "doctor",
  })),
  isAuthed: (val: unknown) => !(val instanceof Response),
}));

vi.mock("@/lib/doctors/lib/resolve-room", () => ({
  doctorHasPatientAccess: vi.fn(async () => mocks.hasPatientAccess),
}));

vi.mock("@/lib/supabase", () => ({
  createAstroAdminClient: vi.fn(() => ({
    from: (table: string) => {
      mocks.queriedTables.push(table);
      if (table === "doctors") {
        const chain = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => ({
            data: {
              id: DOCTOR_ID,
              active: true,
              user_id: DOCTOR_USER_ID,
              license_type: mocks.doctorLicenseType,
              uf_brazil: mocks.doctorUfBrazil,
              care_country: mocks.doctorCountry,
            },
            error: null,
          })),
        };
        return chain;
      }

      if (table === "pharmacy_dispatch_requests") {
        const chain = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          in: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => ({
            data: mocks.dispatchRow,
            error: null,
          })),
        };
        return chain;
      }

      if (table === "medical_certificates") {
        const selectChain = {
          eq: vi.fn(() => selectChain),
          in: vi.fn(async () => ({ data: mocks.linkedCertificateRows, error: null })),
          maybeSingle: vi.fn(async () => ({ data: mocks.existingByIdempotencyKey, error: null })),
          order: vi.fn(async () => ({
            data: mocks.certificateRows,
            error: null,
          })),
        };
        return {
          select: vi.fn(() => selectChain),
          insert: (payload: Record<string, unknown>) => {
            mocks.insertedPayloads.push(payload);
            return {
              select: () => ({
                single: async () => {
                  if (mocks.insertError) {
                    return { data: null, error: mocks.insertError };
                  }
                  return {
                    data: {
                      id: "55555555-5555-4555-8555-555555555555",
                      ...payload,
                      created_at: "2026-11-28T13:40:00Z",
                    },
                    error: null,
                  };
                },
              }),
            };
          },
        };
      }

      if (table === "memed_prescriptions") {
        const memedChain = {
          select: vi.fn(() => memedChain),
          eq: vi.fn(() => memedChain),
          neq: vi.fn(() => memedChain),
          order: vi.fn(() => memedChain),
          limit: vi.fn(async () => ({
            data: mocks.memedRows,
            error: null,
          })),
        };
        return memedChain;
      }

      if (table === "patients") {
        const patientsChain = {
          select: vi.fn(() => patientsChain),
          in: vi.fn(async () => ({
            data: mocks.patientRows ?? [{ id: PATIENT_ID, user_id: null, dni: "" }],
            error: null,
          })),
        };
        return patientsChain;
      }

      if (table === "doctor_patient") {
        let eqPatientId: string | null = null;
        let inPatientIds: string[] | null = null;
        const rowsForQuery = () =>
          mocks.activeLinkedPatientIds
            .filter((id) => (!eqPatientId || id === eqPatientId) && (!inPatientIds || inPatientIds.includes(id)))
            .map((patient_id) => ({ patient_id }));
        const dpChain = {
          select: vi.fn(() => dpChain),
          eq: vi.fn((col: string, val: unknown) => {
            if (col === "patient_id" && typeof val === "string") eqPatientId = val;
            return dpChain;
          }),
          in: vi.fn((col: string, vals: string[]) => {
            if (col === "patient_id") inPatientIds = vals;
            return dpChain;
          }),
          is: vi.fn(() => dpChain),
          limit: vi.fn(() => dpChain),
          upsert: vi.fn(async (payload: Record<string, unknown>) => {
            mocks.doctorPatientUpserts.push(payload);
            return { error: null };
          }),
          maybeSingle: vi.fn(async () => ({
            data: rowsForQuery()[0] ?? null,
            error: null,
          })),
          then: (resolve: (val: unknown) => void) =>
            Promise.resolve({ data: rowsForQuery(), error: null }).then(resolve),
        };
        return dpChain;
      }

      if (table === "patient_private_identities") {
        const privChain = {
          select: vi.fn(() => privChain),
          eq: vi.fn(() => privChain),
          in: vi.fn(async () => ({
            data: mocks.privateIdentityRows,
            error: null,
          })),
        };
        return privChain;
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  })),
}));

import { GET, POST } from "./index";

function makeLocals() {
  return {
    runtime: {
      env: {},
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.doctorCountry = "BR";
  mocks.doctorLicenseType = "CRM";
  mocks.doctorUfBrazil = "SP";
  mocks.hasPatientAccess = true;
  mocks.activeLinkedPatientIds = [PATIENT_ID];
  mocks.doctorPatientUpserts = [];
  mocks.dispatchRow = null;
  mocks.insertError = null;
  mocks.insertedPayloads = [];
  mocks.certificateRows = [];
  mocks.existingByIdempotencyKey = null;
  mocks.linkedCertificateRows = [];
  mocks.memedRows = [];
  mocks.patientRows = null;
  mocks.privateIdentityRows = [];
  mocks.queriedTables = [];
});

describe("POST /api/doctors/certificates", () => {
  it("omits dispatch_request_id from INSERT when payload sends dispatch_request_id: null", async () => {
    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patient_id: PATIENT_ID,
        dispatch_request_id: null,
        certificate_type: "reposo_laboral",
        days_of_rest: 2,
        start_date: "2026-11-28",
        end_date: "2026-11-29",
        diagnosis: "Infecção viral aguda",
        country_code: "BR",
      }),
    });

    const res = await POST({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof POST>[0]);

    expect(res.status).toBe(201);
    expect(mocks.insertedPayloads).toHaveLength(1);
    expect("dispatch_request_id" in mocks.insertedPayloads[0]).toBe(false);
    expect(mocks.insertedPayloads[0].status).toBe("draft");
    expect(mocks.insertedPayloads[0].hide_diagnosis).toBe(true);
  });

  it("includes dispatch_request_id in INSERT when a valid authorized dispatch is provided", async () => {
    mocks.dispatchRow = {
      id: DISPATCH_ID,
      patient_id: PATIENT_ID,
      assigned_doctor_id: DOCTOR_ID,
      care_country: "BR",
      status: "in_call",
    };

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patient_id: PATIENT_ID,
        dispatch_request_id: DISPATCH_ID,
        certificate_type: "reposo_laboral",
        days_of_rest: 1,
        start_date: "2026-11-28",
        end_date: "2026-11-28",
        diagnosis: "Cefaleia intensa",
        country_code: "BR",
      }),
    });

    const res = await POST({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof POST>[0]);

    expect(res.status).toBe(201);
    expect(mocks.insertedPayloads).toHaveLength(1);
    expect(mocks.insertedPayloads[0].dispatch_request_id).toBe(DISPATCH_ID);
    expect(mocks.insertedPayloads[0].status).toBe("draft");
    expect(mocks.doctorPatientUpserts).toContainEqual({
      doctor_id: DOCTOR_ID,
      patient_id: PATIENT_ID,
      status: "active",
      ended_at: null,
    });
  });

  it("logs PostgreSQL error code and message on server without leaking details to the client", async () => {
    mocks.insertError = {
      code: "42703",
      message: 'column "dispatch_request_id" of relation "medical_certificates" does not exist',
      hint: "Apply migration 20261116110000",
    };

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patient_id: PATIENT_ID,
        dispatch_request_id: null,
        certificate_type: "constancia_atencion",
        days_of_rest: 0,
        start_date: "2026-11-28",
        country_code: "BR",
      }),
    });

    const res = await POST({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof POST>[0]);

    expect(res.status).toBe(500);
    const json = (await res.json()) as {
      success: boolean;
      error: { message: string; details?: unknown };
    };
    expect(json.success).toBe(false);
    expect(json.error.message).toBe("medical_certificates_post_failed");
    expect(json.error.details).toEqual({
      correlationId: expect.stringMatching(/^[A-F0-9]{8}$/),
    });
    expect(JSON.stringify(json.error)).not.toContain("dispatch_request_id");
    expect(JSON.stringify(json.error)).not.toContain("42703");

    expect(mocks.loggerError).toHaveBeenCalledWith(
      "[api/doctors/certificates] POST error",
      expect.objectContaining({
        correlationId: expect.stringMatching(/^[A-F0-9]{8}$/),
        code: "42703",
        message: 'column "dispatch_request_id" of relation "medical_certificates" does not exist',
        hint: "Apply migration 20261116110000",
        doctorId: DOCTOR_ID,
        countryCode: "BR",
        hasDispatchRequestId: false,
      }),
    );
  });

  it("keeps Argentina certificate draft creation intact", async () => {
    mocks.doctorCountry = "AR";
    mocks.doctorLicenseType = "MN";
    mocks.doctorUfBrazil = null;

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        days_of_rest: 2,
        start_date: "2026-11-28",
        end_date: "2026-11-29",
        diagnosis: "Lumbalgia aguda",
        hide_diagnosis: false,
        country_code: "AR",
      }),
    });

    const res = await POST({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof POST>[0]);

    expect(res.status).toBe(201);
    expect(mocks.insertedPayloads).toHaveLength(1);
    expect(mocks.insertedPayloads[0].country_code).toBe("AR");
    expect(mocks.insertedPayloads[0].hide_diagnosis).toBe(false);
    expect(mocks.insertedPayloads[0].status).toBe("draft");
    expect("dispatch_request_id" in mocks.insertedPayloads[0]).toBe(false);
  });
});

describe("GET /api/doctors/certificates", () => {
  it("merges Memed-issued BR atestados into the Web certificates list while keeping internal drafts intact", async () => {
    mocks.certificateRows = [
      {
        id: "draft-cert-1",
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "draft",
        country_code: "BR",
        cuir: "BR-DRAFT-001",
        days_of_rest: 2,
        start_date: "2026-11-28",
        created_at: "2026-11-28T14:00:00Z",
      },
    ];
    mocks.memedRows = [
      {
        id: "memed-row-1",
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        memed_id: "memed-doc-777",
        status: "verified_at_provider",
        provider_data: {
          document_type: "atestado",
          has_atestado: true,
          provider_reported_signed: true,
          medication_name: "Atestado médico Memed",
        },
        digital_link_data: {
          pdf_url: "https://receita.memed.com.br/pdf/memed-doc-777",
          unlock_code: "9876",
        },
        pdf_signature_verified: false,
        created_at: "2026-11-28T14:15:00Z",
      },
      {
        id: "memed-row-rx",
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        memed_id: "memed-rx-888",
        status: "verified_at_provider",
        provider_data: { document_type: "prescription", has_atestado: false },
        digital_link_data: { pdf_url: "https://receita.memed.com.br/pdf/rx-888" },
        created_at: "2026-11-28T14:20:00Z",
      },
    ];

    const req = new Request(
      `https://doctor.autamedica.com/api/doctors/certificates?patientId=${PATIENT_ID}`,
      { method: "GET" },
    );

    const res = await GET({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: Array<Record<string, unknown>>;
    };
    expect(json.success).toBe(true);
    expect(json.data).toHaveLength(2);
    expect(json.data[0]).toMatchObject({
      id: "memed:memed-doc-777",
      source: "memed",
      status: "patient_delivery_enabled",
      signature_verified: false,
      cuir: null,
      signed_pdf_url: "https://receita.memed.com.br/pdf/memed-doc-777",
      memed_unlock_code: "9876",
    });
    expect(json.data[1]).toMatchObject({
      id: "draft-cert-1",
      source: "internal",
      status: "draft",
    });
  });

  it("never queries memed_prescriptions for Argentina doctors", async () => {
    mocks.doctorCountry = "AR";
    mocks.doctorLicenseType = "MN";
    mocks.doctorUfBrazil = null;
    mocks.certificateRows = [];

    const req = new Request(
      `https://doctor.autamedica.com/api/doctors/certificates?patientId=${PATIENT_ID}`,
      { method: "GET" },
    );

    const res = await GET({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(200);
    expect(mocks.queriedTables).not.toContain("memed_prescriptions");
  });

  it("enriches eventual BR patients from patient_private_identities and registered BR patients from cpf/official_full_name", async () => {
    const EVENTUAL_PATIENT_ID = "66666666-6666-4666-8666-666666666666";
    mocks.activeLinkedPatientIds = [EVENTUAL_PATIENT_ID, PATIENT_ID];
    mocks.certificateRows = [
      {
        id: "cert-eventual-1",
        doctor_id: DOCTOR_ID,
        patient_id: EVENTUAL_PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "draft",
        country_code: "BR",
        cuir: "BR-EVT-001",
        days_of_rest: 1,
        start_date: "2026-11-28",
        created_at: "2026-11-28T15:00:00Z",
      },
      {
        id: "cert-registered-br",
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "draft",
        country_code: "BR",
        cuir: "BR-REG-002",
        days_of_rest: 2,
        start_date: "2026-11-28",
        created_at: "2026-11-28T14:00:00Z",
      },
    ];
    mocks.patientRows = [
      { id: EVENTUAL_PATIENT_ID, user_id: null, dni: null, cpf: null, official_full_name: null },
      { id: PATIENT_ID, user_id: null, dni: "OLD-DNI", cpf: "12345678909", official_full_name: "Maria Silva" },
    ];
    mocks.privateIdentityRows = [
      { patient_id: EVENTUAL_PATIENT_ID, full_name: "João Eventual", document_number: "98765432100" },
    ];

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "GET",
    });

    const res = await GET({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: Array<Record<string, unknown>>;
    };
    expect(json.success).toBe(true);
    expect(json.data[0]).toMatchObject({
      id: "cert-eventual-1",
      patientName: "João Eventual",
      patientDni: "98765432100",
    });
    expect(json.data[1]).toMatchObject({
      id: "cert-registered-br",
      patientName: "Maria Silva",
      patientDni: "12345678909",
    });
  });

  it("returns 403 when querying certificates for a patient without an active doctor_patient link", async () => {
    mocks.activeLinkedPatientIds = [];
    const req = new Request(
      `https://doctor.autamedica.com/api/doctors/certificates?patientId=${PATIENT_ID}`,
      { method: "GET" },
    );

    const res = await GET({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(403);
    const json = (await res.json()) as { code?: string; error?: { message?: string } };
    expect(json.code ?? json.error?.message).toBe("forbidden_patient_access");
  });

  it("filters out certificates of patients whose doctor_patient link is inactive when listing all certificates", async () => {
    const REVOKED_PATIENT_ID = "77777777-7777-4777-8777-777777777777";
    mocks.activeLinkedPatientIds = [PATIENT_ID];
    mocks.certificateRows = [
      {
        id: "cert-linked-1",
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "signed",
        country_code: "AR",
        cuir: "AR-LINKED-001",
        days_of_rest: 1,
        start_date: "2026-11-28",
        created_at: "2026-11-28T15:00:00Z",
      },
      {
        id: "cert-revoked-link",
        doctor_id: DOCTOR_ID,
        patient_id: REVOKED_PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "signed",
        country_code: "AR",
        cuir: "AR-REVOKED-002",
        days_of_rest: 2,
        start_date: "2026-11-28",
        created_at: "2026-11-28T14:00:00Z",
      },
    ];
    mocks.patientRows = [
      { id: PATIENT_ID, user_id: null, dni: "30111222", cpf: null, official_full_name: "Ana Linked" },
    ];

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "GET",
    });

    const res = await GET({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: Array<Record<string, unknown>>;
    };
    expect(json.success).toBe(true);
    expect(json.data).toHaveLength(1);
    expect(json.data[0].id).toBe("cert-linked-1");
  });

  it("does not report Farmalink as an external gate for Argentina certificates", async () => {
    mocks.doctorCountry = "AR";
    mocks.doctorLicenseType = "MN";
    mocks.doctorUfBrazil = null;

    const req = new Request(
      "https://doctor.autamedica.com/api/doctors/certificates?context=country",
      { method: "GET" },
    );

    const res = await GET({
      request: req,
      locals: { runtime: { env: { FARMALINK_ENABLED: "false" } } },
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: { countryCode: string; externalProvider: string | null; externalProviderEnabled: boolean; signatureMode: string };
    };
    expect(json.data).toEqual({
      countryCode: "AR",
      externalProvider: null,
      externalProviderEnabled: false,
      signatureMode: "electronic_verified",
    });
  });

  it("replays existing draft on duplicate idempotency_key without inserting twice", async () => {
    mocks.doctorCountry = "AR";
    mocks.doctorLicenseType = "MN";
    mocks.doctorUfBrazil = null;
    mocks.existingByIdempotencyKey = {
      id: "88888888-8888-4888-8888-888888888888",
      doctor_id: DOCTOR_ID,
      patient_id: PATIENT_ID,
      certificate_type: "reposo_laboral",
      days_of_rest: 2,
      start_date: "2026-12-20",
      status: "draft",
      cuir: "AR-CERT-19A8B2-0123456789ABCDEF",
    };

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "idem-key-123456",
      },
      body: JSON.stringify({
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        days_of_rest: 2,
        start_date: "2026-12-20",
        end_date: "2026-12-21",
        diagnosis: "Cuadro gripal",
        country_code: "AR",
      }),
    });

    const res = await POST({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof POST>[0]);

    expect(res.status).toBe(200);
    expect(mocks.insertedPayloads).toHaveLength(0);
    const json = (await res.json()) as { data: { id: string } };
    expect(json.data.id).toBe("88888888-8888-4888-8888-888888888888");
  });

  it("rejects mismatched payload on duplicate idempotency_key", async () => {
    mocks.doctorCountry = "AR";
    mocks.doctorLicenseType = "MN";
    mocks.doctorUfBrazil = null;
    mocks.existingByIdempotencyKey = {
      id: "88888888-8888-4888-8888-888888888888",
      doctor_id: DOCTOR_ID,
      patient_id: PATIENT_ID,
      certificate_type: "reposo_laboral",
      days_of_rest: 5,
      start_date: "2026-12-20",
      status: "draft",
    };

    const req = new Request("https://doctor.autamedica.com/api/doctors/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotency_key: "idem-key-123456",
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        days_of_rest: 2,
        start_date: "2026-12-20",
        end_date: "2026-12-21",
        diagnosis: "Cuadro gripal",
        country_code: "AR",
      }),
    });

    const res = await POST({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof POST>[0]);

    expect(res.status).toBe(403);
    expect(mocks.insertedPayloads).toHaveLength(0);
  });

  it("keeps issuing doctor own cancelled certificate visible for audit trail", async () => {
    mocks.certificateRows = [
      {
        id: "cert-cancelled-own",
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "cancelled",
        revoked_at: "2026-12-20T09:00:00Z",
        country_code: "AR",
        cuir: "AR-CERT-19A8B2-ABCDEF0123456789",
        days_of_rest: 2,
        start_date: "2026-12-20",
        created_at: "2026-12-20T08:00:00Z",
      },
      {
        id: "cert-cancelled-other",
        doctor_id: "other-doctor-id",
        patient_id: PATIENT_ID,
        certificate_type: "reposo_laboral",
        status: "cancelled",
        revoked_at: "2026-12-20T09:00:00Z",
        country_code: "AR",
        cuir: "AR-CERT-19A8B2-1111111111111111",
        days_of_rest: 2,
        start_date: "2026-12-20",
        created_at: "2026-12-20T08:00:00Z",
      },
    ];
    mocks.patientRows = [
      { id: PATIENT_ID, user_id: null, dni: "30111222", cpf: null, official_full_name: "Ana Linked" },
    ];

    const req = new Request(
      `https://doctor.autamedica.com/api/doctors/certificates?patientId=${PATIENT_ID}`,
      { method: "GET" },
    );

    const res = await GET({
      request: req,
      locals: makeLocals(),
    } as unknown as Parameters<typeof GET>[0]);

    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: Array<{ id: string }> };
    expect(json.data.map((row) => row.id)).toEqual(["cert-cancelled-own"]);
  });
});
