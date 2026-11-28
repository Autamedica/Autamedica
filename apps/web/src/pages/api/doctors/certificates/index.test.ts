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
  dispatchRow: null as Record<string, unknown> | null,
  insertError: null as { code?: string; message?: string; hint?: string } | null,
  insertedPayloads: [] as Array<Record<string, unknown>>,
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
        return {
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

      throw new Error(`Unexpected table: ${table}`);
    },
  })),
}));

import { POST } from "./index";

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
  mocks.dispatchRow = null;
  mocks.insertError = null;
  mocks.insertedPayloads = [];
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
    expect(json.error.details).toBeUndefined();

    expect(mocks.loggerError).toHaveBeenCalledWith(
      "[api/doctors/certificates] POST error",
      expect.objectContaining({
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
