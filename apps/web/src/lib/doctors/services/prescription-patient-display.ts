import type { IssuedPrescription } from '@autamedica/prescriptions';

export interface PrescriptionPatientSummary {
  patientName: string | null;
  patientDocument: string | null;
}

export interface PrescriptionDisplayData {
  medicationName: string;
  dosage: string;
  diagnosis: string;
  notes: string;
  patientName: string | null;
  patientDocument: string | null;
}

export interface PatientNameSources {
  officialFullName?: string | null;
  profileFirstName?: string | null;
  profileLastName?: string | null;
  privateFullName?: string | null;
  medicalHistoryName?: string | null;
  externalPatientName?: string | null;
}

export interface PatientDocumentSources {
  dni?: string | null;
  cuil?: string | null;
  cpf?: string | null;
  privateDocumentNumber?: string | null;
  externalDni?: string | null;
  externalCuil?: string | null;
  externalCpf?: string | null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolvePatientNameFromSources(sources: PatientNameSources): string | null {
  const profileFull = [cleanText(sources.profileFirstName), cleanText(sources.profileLastName)]
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .trim();

  return (
    cleanText(sources.officialFullName) ??
    (profileFull || null) ??
    cleanText(sources.privateFullName) ??
    cleanText(sources.externalPatientName) ??
    cleanText(sources.medicalHistoryName) ??
    null
  );
}

export function resolvePatientDocumentFromSources(sources: PatientDocumentSources): string | null {
  return (
    cleanText(sources.dni) ??
    cleanText(sources.cuil) ??
    cleanText(sources.cpf) ??
    cleanText(sources.privateDocumentNumber) ??
    cleanText(sources.externalDni) ??
    cleanText(sources.externalCuil) ??
    cleanText(sources.externalCpf) ??
    null
  );
}

/**
 * Extracts normalized clinical and linked-patient metadata from either core
 * IssuedPrescription objects or raw legacy API payloads without losing fields.
 */
export function resolvePrescriptionDisplayData(rx: IssuedPrescription): PrescriptionDisplayData {
  const raw = rx as unknown as Record<string, unknown>;
  const clinical = (raw.clinical_data as Record<string, unknown> | undefined) ?? {};
  const clinicalItems = Array.isArray(clinical.items)
    ? (clinical.items as Array<Record<string, unknown>>)
    : [];
  const coreFirst = rx.items?.[0];
  const externalPatient =
    (clinical.external_patient as Record<string, unknown> | undefined) ?? undefined;

  const medicationName =
    cleanText(coreFirst?.genericName) ??
    cleanText(coreFirst?.commercialName) ??
    cleanText(clinicalItems[0]?.generic_name) ??
    cleanText(clinical.medication_name) ??
    'Prescripción';

  const dosage =
    cleanText(coreFirst?.dosage) ??
    cleanText(clinicalItems[0]?.dosage) ??
    cleanText(clinical.dosage) ??
    '';

  const diagnosis =
    cleanText(rx.diagnosisCie10) ??
    cleanText(clinical.diagnosis) ??
    '';

  const notes =
    cleanText(rx.notes) ??
    cleanText(clinical.notes) ??
    '';

  const patientName =
    cleanText(rx.patient?.fullName) ??
    cleanText(raw.patient_name) ??
    cleanText(externalPatient?.name) ??
    null;

  const patientDocument =
    cleanText(rx.patient?.dni) ??
    cleanText(rx.patient?.cuil) ??
    cleanText(raw.patient_document) ??
    cleanText(externalPatient?.dni) ??
    cleanText(externalPatient?.cuil) ??
    cleanText(externalPatient?.cpf) ??
    null;

  return {
    medicationName,
    dosage,
    diagnosis,
    notes,
    patientName,
    patientDocument,
  };
}
