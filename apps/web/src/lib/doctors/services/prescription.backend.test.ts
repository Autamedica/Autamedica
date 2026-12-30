import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { __testables, doctorPrescriptionBackendService } from "./prescription.backend";

describe("doctor prescription backend mappings", () => {
  it("preserves issuance state when a signed, active, or sent prescription remains clinically active", () => {
    expect(__testables.mapClinicalStatusToCoreStatus("activa", "signed")).toBe("signed");
    expect(__testables.mapClinicalStatusToCoreStatus("activa", "active" as never)).toBe("active");
    expect(__testables.mapClinicalStatusToCoreStatus("activa", "sent")).toBe("sent");
  });

  it("maps clinical completion and cancellation to core issuance states", () => {
    expect(__testables.mapClinicalStatusToCoreStatus("completada", "draft")).toBe("expired");
    expect(__testables.mapClinicalStatusToCoreStatus("cancelada", "sent")).toBe("cancelled");
  });

  it("maps core rows into doctor prescriptions using clinical metadata and hides pending vendor", () => {
    const prescription = __testables.mapCoreRowToPrescription({
      id: "rx-1",
      created_at: "2026-04-08T12:00:00.000Z",
      updated_at: "2026-04-08T13:00:00.000Z",
      doctor_id: "doc-1",
      patient_id: "pat-1",
      cuir: "CUIR-1",
      status: "sent",
      vendor_name: "pending",
      vendor_id: null,
      qr_code_content: "qr-value",
      signed_pdf_url: null,
      clinical_data: {
        medication_name: "Metilfenidato",
        dosage: "10 mg",
        frequency: "Cada 12 horas",
        duration: "30 dias",
        instructions: "Tomar por la manana",
        diagnosis: "TDAH",
        notes: "Control en 30 dias",
        clinical_status: "pausada",
        prescribed_date: "2026-04-01T10:00:00.000Z",
        start_date: "2026-04-02T10:00:00.000Z",
        end_date: "2026-05-02T10:00:00.000Z",
      },
    } as never);

    expect(prescription.status).toBe("pausada");
    expect(prescription.prescribed_date).toBe("2026-04-01T10:00:00.000Z");
    expect(prescription.start_date).toBe("2026-04-02T10:00:00.000Z");
    expect(prescription.end_date).toBe("2026-05-02T10:00:00.000Z");
    expect(prescription.vendor_name).toBeNull();
    expect(prescription.is_digital_artifact_ready).toBe(true);
    expect(prescription.diagnosis).toBe("TDAH");
    expect(prescription.requires_strict_validation).toBe(true);
    expect(prescription.artifact_warning).toBeNull();
  });

  it("passes the selected AR presentation to issuance and clears stale references on correction", () => {
    const ref = {
      country: "AR", catalog_item_id: "farmalink:00246", catalog_version: "2026.12-AR", catalog_source: "Farmalink AR",
      effective_date: "2026-12-01", active_ingredient: "Fixture", presentation: "Tabletas",
      commercial_name: "Marca Fixture", laboratory: "Lab Fixture", farmalink_cod_producto: "00246",
      sale_condition: null, atc_code: null, display_text: "Fixture · Marca Fixture · Tabletas", free_text_exception: false,
    } as const;
    const current = { medication_name: "Fixture", dosage: "500 MG", vademecum_ref: ref };
    expect(__testables.buildClinicalDataFromPayload(current)).toMatchObject({
      items: [expect.objectContaining({
        catalog_country: "AR",
        catalog_item_id: "farmalink:00246",
        catalog_version: "2026.12-AR",
        presentation: "Tabletas",
        commercial_name: "Marca Fixture",
        farmalink_cod_producto: "00246",
      })],
    });
    const changed = __testables.buildClinicalDataFromPayload({ medication_name: "Other" }, current);
    expect(changed).toMatchObject({ vademecum_ref: null, items: [expect.objectContaining({ generic_name: "Other" })] });
    expect(changed).not.toHaveProperty("items.0.catalog_item_id");
    expect(changed).not.toHaveProperty("items.0.farmalink_cod_producto");
  });

  it("requires diagnosis and dosage before saving strict-validation medications", () => {
    expect(() =>
      __testables.assertStrictPrescriptionRequirements({
        medication_name: "Vyvanse 30 mg",
        diagnosis: null,
        dosage: "",
      }),
    ).toThrow("strict_prescription_missing_required_fields");

    expect(() =>
      __testables.assertStrictPrescriptionRequirements({
        medication_name: "Metilfenidato",
        diagnosis: "TDAH",
        dosage: "10 mg",
      }),
    ).not.toThrow();
  });

  it("replays existing prescription on duplicate idempotency_key without inserting twice", async () => {
    const insertSpy = vi.fn();
    const existingRow = {
      id: "rx-existing-idem",
      idempotency_key: "idem-12345678",
      created_at: "2026-12-13T08:00:00.000Z",
      updated_at: "2026-12-13T08:00:00.000Z",
      doctor_id: "doc-1",
      patient_id: "pat-1",
      country_code: "AR",
      cuir: null,
      status: "draft",
      vendor_name: "pending",
      vendor_id: null,
      qr_code_content: null,
      signed_pdf_url: null,
      clinical_data: {
        medication_name: "Ibuprofeno",
        dosage: "400 mg",
        external_patient: { name: "Ana Perez", dni: "30111222" },
      },
    };

    const db = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: table === "prescriptions" ? existingRow : null,
                error: null,
              }),
            }),
          }),
          in: async () => ({ data: [], error: null }),
        }),
        insert: insertSpy,
      }),
    } as unknown as SupabaseClient;

    const result = await doctorPrescriptionBackendService.create(
      db as never,
      { userId: "u-doc-1", doctorId: "doc-1" },
      {
        patient_id: "pat-1" as never,
        medication_name: "Ibuprofeno",
        dosage: "400 mg",
        idempotency_key: "idem-12345678",
      },
    );

    expect(insertSpy).not.toHaveBeenCalled();
    expect(result.id).toBe("rx-existing-idem");
    expect(result.idempotency_key).toBe("idem-12345678");
    expect(result.patient_name).toBe("Ana Perez");
  });

  it("rejects mismatched payload when reusing an existing idempotency_key", async () => {
    const existingRow = {
      id: "rx-existing-idem",
      idempotency_key: "idem-12345678",
      created_at: "2026-12-13T08:00:00.000Z",
      updated_at: "2026-12-13T08:00:00.000Z",
      doctor_id: "doc-1",
      patient_id: "pat-1",
      country_code: "AR",
      cuir: null,
      status: "draft",
      vendor_name: "pending",
      vendor_id: null,
      qr_code_content: null,
      signed_pdf_url: null,
      clinical_data: {
        medication_name: "Ibuprofeno",
        dosage: "400 mg",
      },
    };

    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: existingRow,
                error: null,
              }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    await expect(
      doctorPrescriptionBackendService.create(
        db as never,
        { userId: "u-doc-1", doctorId: "doc-1" },
        {
          patient_id: "pat-1" as never,
          medication_name: "Ibuprofeno",
          dosage: "600 mg",
          idempotency_key: "idem-12345678",
        },
      ),
    ).rejects.toThrow("idempotency_key_payload_mismatch");
  });

  it("lists doctor prescriptions enriched with linked patient name and document", async () => {
    const row = {
      id: "rx-list-1",
      idempotency_key: null,
      created_at: "2026-12-13T08:10:00.000Z",
      updated_at: "2026-12-13T08:10:00.000Z",
      doctor_id: "doc-1",
      patient_id: "pat-99",
      country_code: "AR",
      cuir: "CUIR-99",
      status: "active",
      vendor_name: "autamedica_renapdis",
      vendor_id: "CUIR-99",
      qr_code_content: "https://autamedica.test/verify/CUIR-99",
      signed_pdf_url: null,
      clinical_data: {
        medication_name: "Enalapril",
        dosage: "10 mg",
        diagnosis: "Hipertension",
      },
    };

    const db = {
      from: (table: string) => {
        if (table === "prescriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({ data: [row], error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "patients") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  {
                    id: "pat-99",
                    user_id: "u-pat-99",
                    dni: "32999888",
                    cuil: null,
                    cpf: null,
                    official_full_name: null,
                    medical_history: null,
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "profiles") {
          return {
            select: () => ({
              in: async () => ({
                data: [{ user_id: "u-pat-99", first_name: "Carlos", last_name: "Gomez" }],
                error: null,
              }),
            }),
          };
        }
        if (table === "patient_private_identities") {
          return {
            select: () => ({
              eq: () => ({
                in: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    } as unknown as SupabaseClient;

    const items = await doctorPrescriptionBackendService.listByDoctor(
      db as never,
      { userId: "u-doc-1", doctorId: "doc-1" },
    );

    expect(items).toHaveLength(1);
    expect(items[0].patient_id).toBe("pat-99");
    expect(items[0].patient_name).toBe("Carlos Gomez");
    expect(items[0].patient_document).toBe("32999888");
  });
});
