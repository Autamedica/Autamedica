import { describe, expect, it } from "vitest";
import type { Prescription } from "@/lib/doctors/types/medical";
import { mapLegacyToCore } from "@/lib/doctors/types/prescription-core.dto";
import {
  resolvePatientDocumentFromSources,
  resolvePatientNameFromSources,
  resolvePrescriptionDisplayData,
} from "./prescription-patient-display";

describe("prescription-patient-display helpers (#1065)", () => {
  it("resolves medication, dosage, diagnosis, and patient metadata from core IssuedPrescription", () => {
    const legacy = {
      id: "rx-1065",
      patient_id: "pat-1065",
      patient_name: "Lucia Fernandez",
      patient_document: "35111222",
      doctor_id: "doc-1065",
      medical_record_id: null,
      medication_name: "Amoxicilina",
      dosage: "500 mg",
      frequency: "Cada 8 horas",
      duration: "7 dias",
      instructions: "Con agua",
      diagnosis: "Faringitis",
      notes: "Control clinico",
      status: "activa",
      prescribed_date: "2026-12-13T08:00:00.000Z",
      start_date: "2026-12-13T08:00:00.000Z",
      end_date: null,
      side_effects_warning: null,
      created_at: "2026-12-13T08:00:00.000Z",
      updated_at: "2026-12-13T08:00:00.000Z",
    } as unknown as Prescription;

    const core = mapLegacyToCore(legacy);
    const display = resolvePrescriptionDisplayData(core);

    expect(display).toEqual({
      medicationName: "Amoxicilina",
      dosage: "500 mg",
      diagnosis: "Faringitis",
      notes: "Control clinico",
      patientName: "Lucia Fernandez",
      patientDocument: "35111222",
    });
  });

  it("prioritizes official, profile, private identity, external, and medical_history sources deterministically", () => {
    expect(
      resolvePatientNameFromSources({
        officialFullName: "Nombre Oficial",
        profileFirstName: "Juan",
        profileLastName: "Perez",
        privateFullName: "Privado",
      }),
    ).toBe("Nombre Oficial");

    expect(
      resolvePatientNameFromSources({
        profileFirstName: "Maria",
        profileLastName: "Lopez",
        externalPatientName: "Externo",
      }),
    ).toBe("Maria Lopez");

    expect(
      resolvePatientDocumentFromSources({
        dni: null,
        cuil: null,
        cpf: "52998224725",
        privateDocumentNumber: "123",
      }),
    ).toBe("52998224725");
  });
});
