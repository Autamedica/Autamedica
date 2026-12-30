import {
  createMedicalRecordsAdapter,
  type MedicalRecordUpdate,
  type UiMedicalRecord,
} from "@/lib/doctors/lib/repos/medical-records";
import { doctorHasPatientAccess } from "@/lib/doctors/lib/resolve-room";
import type { DoctorContext } from "@/lib/doctors/api/doctor-context";
import {
  resolvePatientDocumentFromSources,
  resolvePatientNameFromSources,
} from "@/lib/doctors/services/prescription-patient-display";
import {
  buildStrictPrescriptionArtifactWarning,
  requiresStrictPrescriptionValidation,
} from "@/lib/prescriptions/strict-validation";
import type {
  Prescription,
  PrescriptionFilters,
  PrescriptionStatus,
  UUID,
} from "@/lib/doctors/types/medical";
import type { Database } from "@autamedica/types";
import { logger } from "@autamedica/shared";
import { prescriptionPdfUrl } from "@/lib/prescriptions/prescription-integrity";
import { FarmalinkClient, resolveFarmalinkConfig } from "@/lib/prescriptions/farmalink.client";
import { buildFarmalinkBajaRecetaRequest } from "@/lib/prescriptions/farmalink.mapper";
import { validCpf } from "@/lib/prescriptions/brazil/memed-patient";
import type { SupabaseClient } from "@supabase/supabase-js";

type Db = SupabaseClient<Database>;
type CorePrescriptionStatus = Database["public"]["Tables"]["prescriptions"]["Row"]["status"];
type CorePrescriptionRow = Pick<
  Database["public"]["Tables"]["prescriptions"]["Row"],
  | "id"
  | "idempotency_key"
  | "created_at"
  | "updated_at"
  | "doctor_id"
  | "patient_id"
  | "country_code"
  | "cuir"
  | "status"
  | "clinical_data"
  | "vendor_name"
  | "vendor_id"
  | "qr_code_content"
  | "signed_pdf_url"
> & Partial<Pick<Database["public"]["Tables"]["prescriptions"]["Row"], "pdf_storage_path" | "supersedes_prescription_id">>;

const DOCTOR_PRESCRIPTION_SELECT = [
  "id",
  "idempotency_key",
  "supersedes_prescription_id",
  "pdf_storage_path",
  "created_at",
  "updated_at",
  "doctor_id",
  "patient_id",
  "country_code",
  "cuir",
  "status",
  "clinical_data",
  "vendor_name",
  "vendor_id",
  "qr_code_content",
  "signed_pdf_url",
].join(", ");

interface PrescriptionContent {
  medication_name?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  status?: PrescriptionStatus;
  clinical_status?: PrescriptionStatus;
  prescribed_date?: string;
  start_date?: string;
  end_date?: string | null;
  notes?: string | null;
  diagnosis?: string | null;
  cancellation_reason?: string | null;
  side_effects_warning?: string | null;
  external_patient?: ExternalPrescriptionPatient;
  medications?: Array<{
    name?: string;
    dosage?: string;
    frequency?: string;
    duration?: string;
    instructions?: string;
  }>;
  care_guide_tips?: string | null;
  care_guide_forgotten?: string | null;
  care_guide_warnings?: string | null;
  care_guide_lifestyle?: string | null;
  [key: string]: unknown;
}

interface LegacyPrescriptionRow {
  id: string;
  patient_id: string | null;
  doctor_id: string | null;
  title: string;
  content: unknown;
  date_recorded: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface DoctorPrescriptionWritePayload {
  patient_id?: UUID;
  external_patient?: ExternalPrescriptionPatient;
  idempotency_key?: string;
  supersedes_prescription_id?: string;
  medication_name: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  status?: PrescriptionStatus;
  prescribed_date?: string;
  start_date?: string;
  end_date?: string | null;
  notes?: string | null;
  diagnosis?: string | null;
  cancellation_reason?: string | null;
  side_effects_warning?: string | null;
  care_guide_tips?: string | null;
  care_guide_forgotten?: string | null;
  care_guide_warnings?: string | null;
  care_guide_lifestyle?: string | null;
  vademecum_ref?: Prescription["vademecum_ref"];
}

export interface ExternalPrescriptionPatient {
  name: string;
  dni?: string;
  cuil?: string;
  cpf?: string;
  care_country?: 'AR' | 'BR';
  care_country_confirmed?: boolean;
  address?: string;
  email?: string;
  phone?: string;
  birth_date?: string;
  gender?: string;
}

function getPrescriptionContent(content: unknown): PrescriptionContent {
  if (content && typeof content === "object" && !Array.isArray(content)) {
    return content as PrescriptionContent;
  }
  return {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function normalizeOptionalText(value: string | undefined): string | null {
  return value?.trim() || null;
}

async function resolveExternalPrescriptionPatient(
  supabase: Db,
  externalPatient: ExternalPrescriptionPatient | undefined,
  doctorCountry: 'AR' | 'BR',
  doctorId: string,
): Promise<UUID> {
  if (!externalPatient) {
    throw new Error("patient_id_required");
  }
  // This is the patient's explicit declaration to the clinician, not a
  // country inferred from CPF/DNI, telephone, IP address or browser locale.
  if (externalPatient.care_country_confirmed !== true
    || externalPatient.care_country !== doctorCountry) {
    throw new Error("external_patient_care_country_confirmation_required");
  }

  const dni = normalizeOptionalText(externalPatient.dni);
  const cuil = normalizeOptionalText(externalPatient.cuil);
  const cpf = normalizeOptionalText(externalPatient.cpf)?.replace(/\D/g, '') || null;
  const address = normalizeOptionalText(externalPatient.address);
  const email = normalizeOptionalText(externalPatient.email);
  const phone = normalizeOptionalText(externalPatient.phone);

  if (doctorCountry === 'AR' && !dni && !cuil) {
    throw new Error("external_patient_identification_required");
  }
  if (doctorCountry === 'BR' && (!cpf || !validCpf(cpf))) {
    throw new Error("external_patient_cpf_required");
  }
  if (!address) {
    throw new Error("external_patient_address_required");
  }

  const existingQueries: Array<PromiseLike<{ data: { id: string; user_id: string | null; care_country: string | null } | null; error: unknown }>> = [];
  if (dni) {
    existingQueries.push(
      supabase.from("patients").select("id, user_id, care_country").eq("dni", dni).maybeSingle(),
    );
  }
  if (cuil) {
    existingQueries.push(
      supabase.from("patients").select("id, user_id, care_country").eq("cuil", cuil).maybeSingle(),
    );
  }

  if (cpf) {
    existingQueries.push(
      supabase.from("patients").select("id, user_id, care_country").eq("cpf", cpf).maybeSingle(),
    );
  }
  for (const query of existingQueries) {
    const { data, error } = await query;
    if (error) {
      logger.error("[doctorPrescriptionBackendService] external patient lookup failed", error);
      throw error;
    }
    if (data?.id) {
      // A document match is NOT authorization to modify a registered
      // patient's record. The doctor must use the normal patient selection
      // and the existing doctor/patient-care authorization checks.
      if (data.user_id !== null) {
        throw new Error("external_patient_registered_account_required");
      }
      if (data.care_country !== null && data.care_country !== doctorCountry) {
        throw new Error("external_patient_country_mismatch_or_unset");
      }
      if (data.care_country === null) {
        // The external patient's declaration is captured in this request and
        // preserved on the new prescription. Write only the first country;
        // never change existing clinical history, address or active status.
        const { data: updated, error: updateError } = await supabase
          .from("patients")
          .update({ care_country: doctorCountry })
          .eq("id", data.id)
          .is("user_id", null)
          .is("care_country", null)
          .select("id")
          .maybeSingle();
        if (updateError) throw updateError;
        if (!updated?.id) throw new Error("external_patient_country_mismatch_or_unset");
      }
      return data.id as UUID;
    }
  }

  const { data, error } = await supabase
    .from("patients")
    .insert({
      active: true,
      care_country: doctorCountry,
      address,
      birth_date: normalizeOptionalText(externalPatient.birth_date),
      cuil,
      dni,
      cpf,
      gender: normalizeOptionalText(externalPatient.gender),
      medical_history: {
        source: "doctor_prescription_external_patient",
        name: externalPatient.name.trim(),
        email,
        phone,
        care_country_provenance: "patient_declared_to_physician",
        care_country_confirmed_at: new Date().toISOString(),
        care_country_attested_by_doctor_id: doctorId,
      },
    })
    .select("id")
    .single();

  if (error) {
    logger.error("[doctorPrescriptionBackendService] external patient create failed", error);
    throw error;
  }

  return data.id as UUID;
}

function normalizeVendorName(value: string | null): string | null {
  if (!value || value === "pending") return null;
  return value;
}

function deriveLegacyStatus(
  content: PrescriptionContent,
  fallbackDate: string,
): PrescriptionStatus {
  if (
    content.status &&
    (["activa", "completada", "cancelada", "pausada"] as PrescriptionStatus[]).includes(
      content.status,
    )
  ) {
    return content.status;
  }

  if (content.end_date) {
    return new Date(content.end_date) < new Date() ? "completada" : "activa";
  }

  return fallbackDate ? "activa" : "pausada";
}

function normalizeDoctorPrescriptionStatus(
  content: PrescriptionContent,
  issuanceStatus: CorePrescriptionStatus,
  fallbackDate: string,
): PrescriptionStatus {
  if (issuanceStatus === "cancelled") return "cancelada";
  const explicitStatus = content.clinical_status ?? content.status;
  if (
    explicitStatus &&
    (["activa", "completada", "cancelada", "pausada"] as PrescriptionStatus[]).includes(
      explicitStatus,
    )
  ) {
    return explicitStatus;
  }

  if (issuanceStatus === "expired" || issuanceStatus === "dispensed_total") return "completada";
  if (content.end_date) {
    return new Date(content.end_date) < new Date() ? "completada" : "activa";
  }

  return fallbackDate ? "activa" : "pausada";
}

function mapLegacyRecordToPrescription(record: UiMedicalRecord): Prescription {
  const content = getPrescriptionContent(record.content);
  const primaryMedication = content.medications?.[0];
  const prescribedDate =
    content.prescribed_date ||
    content.start_date ||
    record.dateRecorded ||
    record.createdAt ||
    new Date().toISOString();
  const startDate = content.start_date || prescribedDate;
  const medicationName =
    content.medication_name ||
    primaryMedication?.name ||
    record.title.replace(/^Prescripci[oó]n:\s*/i, "") ||
    "Prescripción médica";
  const requiresStrictValidation = requiresStrictPrescriptionValidation(medicationName);
  const artifactWarning = buildStrictPrescriptionArtifactWarning(medicationName, false);

  return {
    id: record.id as UUID,
    patient_id: (record.patientId ?? "") as UUID,
    doctor_id: (record.doctorId ?? "") as UUID,
    medical_record_id: record.id as UUID,
    medication_name: medicationName,
    dosage: content.dosage || primaryMedication?.dosage || "",
    frequency: content.frequency || primaryMedication?.frequency || "",
    duration: content.duration || primaryMedication?.duration || "",
    instructions: content.instructions || primaryMedication?.instructions || "",
    diagnosis: asString(content.diagnosis),
    status: deriveLegacyStatus(content, prescribedDate),
    prescribed_date: prescribedDate,
    start_date: startDate,
    end_date: content.end_date ?? null,
    notes: content.notes ?? null,
    side_effects_warning: content.side_effects_warning ?? null,
    source: "legacy",
    issuance_status: null,
    vendor_name: null,
    vendor_id: null,
    cuir: null,
    signed_pdf_url: null,
    is_digital_artifact_ready: false,
    artifact_warning: artifactWarning,
    requires_strict_validation: requiresStrictValidation,
    created_at: record.createdAt || prescribedDate,
    updated_at: record.updatedAt || record.createdAt || prescribedDate,
  };
}

function normalizeLegacyRow(row: LegacyPrescriptionRow): UiMedicalRecord {
  return {
    id: row.id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    title: row.title,
    type: "prescription",
    content: row.content,
    visibility: "patient",
    dateRecorded: row.date_recorded,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapClinicalStatusToCoreStatus(
  status: PrescriptionStatus,
  currentStatus?: CorePrescriptionStatus,
): CorePrescriptionStatus {
  if (status === "cancelada") return "cancelled";
  if (status === "completada") {
    if (
      currentStatus === "sent" ||
      currentStatus === "dispensed_partial" ||
      currentStatus === "dispensed_total"
    ) {
      return currentStatus;
    }
    return "expired";
  }
  if (
    currentStatus === "active" ||
    currentStatus === "sent" ||
    currentStatus === "dispensed_partial" ||
    currentStatus === "dispensed_total"
  ) {
    return currentStatus;
  }
  return currentStatus === "signed" ? "signed" : "draft";
}

async function cancelFarmalinkPrescriptionRemote(
  supabase: Db,
  existingRow: CorePrescriptionRow,
  actorUserId: string,
  runtimeEnv: Record<string, unknown> | undefined,
): Promise<void> {
  const vendorId = existingRow.vendor_id?.trim();
  if (!vendorId) throw new Error("farmalink_baja_failed");
  const [doctor, patientRow] = await Promise.all([
    supabase.from("doctors").select("id").eq("id", existingRow.doctor_id)
      .eq("user_id", actorUserId).eq("active", true).eq("care_country", "AR").maybeSingle(),
    supabase.from("patients").select("id").eq("id", existingRow.patient_id)
      .eq("active", true).eq("care_country", "AR").maybeSingle(),
  ]);
  if (doctor.error || patientRow.error || !doctor.data || !patientRow.data) {
    throw new Error("forbidden_prescription_update");
  }
  // A committed provider acknowledgement survives a failed local cancellation transaction.
  const prior = await supabase.from("prescription_audit_events").select("metadata")
    .eq("prescription_id", existingRow.id).eq("user_id", actorUserId)
    .eq("event_type", "ACT_FARMALINK_BAJA").order("timestamp", { ascending: false }).limit(1).maybeSingle();
  if (prior.error) throw new Error("farmalink_baja_failed");
  const receipt = getPrescriptionContent(prior.data?.metadata);
  if (receipt.vendor_id === vendorId && ["00", "0"].includes(String(receipt.response_code))) return;
  const config = resolveFarmalinkConfig(runtimeEnv);
  if (!config.enabled || config.missing.length > 0) throw new Error("farmalink_baja_failed");

  // Only the accepted request identifies this recipient. Never substitute demo credentials.
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from("farmalink_issue_attempts")
    .select("issue_snapshot")
    .eq("prescription_id", existingRow.id)
    .eq("doctor_user_id", actorUserId)
    .eq("vendor_id", vendorId)
    .eq("state", "confirmed")
    .maybeSingle();
  const snapshot = getPrescriptionContent(data?.issue_snapshot);
  const alta = getPrescriptionContent(getPrescriptionContent(snapshot.request).altaRecetaElectRq);
  const header = getPrescriptionContent(alta.infoCabeceraRq);
  const patient = getPrescriptionContent(getPrescriptionContent(alta.recElectronica).afiliado);
  const credential = getPrescriptionContent(patient.credencial);
  if (error || !data || snapshot.providerBaseUrl !== config.baseUrl
    || !Number.isSafeInteger(Number(credential.codEntidad)) || Number(credential.codEntidad) <= 0) {
    throw new Error("farmalink_baja_failed");
  }

  try {
    const client = FarmalinkClient.fromEnv(runtimeEnv);
    if (!client) throw new Error("farmalink_baja_failed");
    const response = await client.bajaReceta(buildFarmalinkBajaRecetaRequest({
      idOrganizacion: String(header.idOrganizacion ?? ""),
      tipoOrganizacion: String(header.tipoOrganizacion ?? ""),
      codEntidad: Number(credential.codEntidad),
      pan: String(credential.pan ?? ""),
      nroRecElectronica: vendorId,
    }));
    const body = getPrescriptionContent(getPrescriptionContent(response).bajaRecetaElectRs);
    const code = String(getPrescriptionContent(body.respuesta).codigo ?? "");
    if (code !== "00" && code !== "0") throw new Error("farmalink_baja_failed");
    const audit = await supabase.from("prescription_audit_events").insert({
      prescription_id: existingRow.id,
      event_type: "ACT_FARMALINK_BAJA",
      user_id: actorUserId,
      metadata: { provider: "farmalink", vendor_id: vendorId, response_code: code },
    });
    if (audit.error) throw new Error("farmalink_baja_failed");
  } catch {
    throw new Error("farmalink_baja_failed");
  }
}

export function mapCoreRowToPrescription(row: CorePrescriptionRow): Prescription {
  const content = getPrescriptionContent(row.clinical_data);
  const primaryMedication = content.medications?.[0];
  const prescribedDate = content.prescribed_date || content.start_date || row.created_at;
  const startDate = content.start_date || prescribedDate;
  const medicationName =
    content.medication_name || primaryMedication?.name || "Prescripción médica";
  const digitalArtifactReady = row.status !== "cancelled" && Boolean(row.cuir && (row.qr_code_content || row.signed_pdf_url));
  const requiresStrictValidation = requiresStrictPrescriptionValidation(medicationName);
  const artifactWarning = buildStrictPrescriptionArtifactWarning(
    medicationName,
    digitalArtifactReady,
  );

  const externalName = asString(content.external_patient?.name);
  const externalDocument =
    asString(content.external_patient?.dni) ??
    asString(content.external_patient?.cuil) ??
    asString(content.external_patient?.cpf);

  return {
    id: row.id as UUID,
    patient_id: row.patient_id as UUID,
    patient_name: externalName,
    patient_document: externalDocument,
    doctor_id: row.doctor_id as UUID,
    medical_record_id: null,
    idempotency_key: row.idempotency_key ?? null,
    medication_name: medicationName,
    dosage: content.dosage || primaryMedication?.dosage || "",
    frequency: content.frequency || primaryMedication?.frequency || "",
    duration: content.duration || primaryMedication?.duration || "",
    instructions: content.instructions || primaryMedication?.instructions || "",
    diagnosis: asString(content.diagnosis),
    status: normalizeDoctorPrescriptionStatus(content, row.status, prescribedDate),
    prescribed_date: prescribedDate,
    start_date: startDate,
    end_date: content.end_date ?? null,
    notes: content.notes ?? null,
    side_effects_warning: content.side_effects_warning ?? null,
    source: "prescriptions_core",
    issuance_status: row.status as Prescription['issuance_status'],
    vendor_name: normalizeVendorName(row.vendor_name),
    vendor_id: row.vendor_id,
    cuir: row.cuir,
    signed_pdf_url: row.signed_pdf_url && row.status !== "cancelled" ? prescriptionPdfUrl(row.id) : null,
    is_digital_artifact_ready: digitalArtifactReady,
    artifact_warning: artifactWarning,
    requires_strict_validation: requiresStrictValidation,
    care_guide_tips: content.care_guide_tips ?? null,
    care_guide_forgotten: content.care_guide_forgotten ?? null,
    care_guide_warnings: content.care_guide_warnings ?? null,
    care_guide_lifestyle: content.care_guide_lifestyle ?? null,
    vademecum_ref:
      (content.vademecum_ref as Prescription["vademecum_ref"] | undefined) ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function assertStrictPrescriptionRequirements(
  payload: Pick<DoctorPrescriptionWritePayload, "medication_name" | "diagnosis" | "dosage">,
): void {
  if (!requiresStrictPrescriptionValidation(payload.medication_name)) {
    return;
  }

  const hasDiagnosis = Boolean(payload.diagnosis?.trim());
  const hasDosage = Boolean(payload.dosage?.trim());

  if (!hasDiagnosis || !hasDosage) {
    throw new Error("strict_prescription_missing_required_fields");
  }
}

function buildClinicalDataFromPayload(
  payload: DoctorPrescriptionWritePayload,
  current?: PrescriptionContent,
  digitalArtifactReady = false,
): Database["public"]["Tables"]["prescriptions"]["Insert"]["clinical_data"] {
  const prescribedDate =
    payload.prescribed_date ||
    payload.start_date ||
    current?.prescribed_date ||
    current?.start_date ||
    new Date().toISOString();
  const startDate = payload.start_date || current?.start_date || prescribedDate;
  const clinicalStatus = payload.status || current?.clinical_status || current?.status || "activa";
  const requiresStrictValidation = requiresStrictPrescriptionValidation(payload.medication_name);
  const sourceExternalPatient = payload.external_patient ?? current?.external_patient;
  const externalPatient = sourceExternalPatient
    ? {
        name: sourceExternalPatient.name.trim(),
        dni: normalizeOptionalText(sourceExternalPatient.dni),
        cuil: normalizeOptionalText(sourceExternalPatient.cuil),
        address: normalizeOptionalText(sourceExternalPatient.address),
        email: normalizeOptionalText(sourceExternalPatient.email),
        phone: normalizeOptionalText(sourceExternalPatient.phone),
        birth_date: normalizeOptionalText(sourceExternalPatient.birth_date),
        gender: normalizeOptionalText(sourceExternalPatient.gender),
        care_country: sourceExternalPatient.care_country ?? null,
        care_country_confirmed: sourceExternalPatient.care_country_confirmed === true,
      }
    : null;

  // A correction must not reuse a different medication's catalog reference.
  const sameMedication = current?.medication_name === payload.medication_name
    && (current?.dosage ?? "") === (payload.dosage ?? "");
  const resolvedVademecumRef = payload.vademecum_ref === undefined && sameMedication
    ? current?.vademecum_ref as Prescription["vademecum_ref"]
    : payload.vademecum_ref;

  const clinicalData = {
    ...current,
    medication_name: payload.medication_name,
    items: [
      {
        generic_name: resolvedVademecumRef?.active_ingredient ?? payload.medication_name,
        dosage: payload.dosage ?? "",
        presentation:
          resolvedVademecumRef?.presentation ??
          payload.duration ??
          payload.dosage ??
          "No especificada",
        quantity: 1,
        instructions: payload.instructions ?? "",
        ...(resolvedVademecumRef
          ? {
              catalog_item_id: resolvedVademecumRef.catalog_item_id,
              catalog_country: resolvedVademecumRef.country,
              catalog_version: resolvedVademecumRef.catalog_version,
              ...(resolvedVademecumRef.commercial_name
                ? { commercial_name: resolvedVademecumRef.commercial_name }
                : {}),
              ...(resolvedVademecumRef.farmalink_cod_producto
                ? { farmalink_cod_producto: resolvedVademecumRef.farmalink_cod_producto }
                : {}),
              sale_condition: resolvedVademecumRef.sale_condition,
              atc_code: resolvedVademecumRef.atc_code,
              display_text: resolvedVademecumRef.display_text,
              free_text_exception: resolvedVademecumRef.free_text_exception,
            }
          : {}),
      },
    ],
    vademecum_ref: resolvedVademecumRef ?? null,
    dosage: payload.dosage ?? "",
    frequency: payload.frequency ?? "",
    duration: payload.duration ?? "",
    instructions: payload.instructions ?? "",
    diagnosis: payload.diagnosis ?? null,
    ...(externalPatient ? { external_patient: externalPatient } : {}),
    notes: payload.notes ?? null,
    ...(payload.cancellation_reason !== undefined
      ? { cancellation_reason: payload.cancellation_reason }
      : {}),
    side_effects_warning: payload.side_effects_warning ?? null,
    care_guide_tips: payload.care_guide_tips ?? current?.care_guide_tips ?? null,
    care_guide_forgotten: payload.care_guide_forgotten ?? current?.care_guide_forgotten ?? null,
    care_guide_warnings: payload.care_guide_warnings ?? current?.care_guide_warnings ?? null,
    care_guide_lifestyle: payload.care_guide_lifestyle ?? current?.care_guide_lifestyle ?? null,
    status: clinicalStatus,
    clinical_status: clinicalStatus,
    prescribed_date: prescribedDate,
    start_date: startDate,
    end_date: payload.end_date ?? null,
    requires_strict_validation: requiresStrictValidation,
    artifact_warning: buildStrictPrescriptionArtifactWarning(
      payload.medication_name,
      digitalArtifactReady,
    ),
    source: "doctor_portal",
  };

  return clinicalData as unknown as Database["public"]["Tables"]["prescriptions"]["Insert"]["clinical_data"];
}

function buildLegacyRecordUpdate(payload: DoctorPrescriptionWritePayload): MedicalRecordUpdate {
  const prescribedDate = payload.prescribed_date || payload.start_date || new Date().toISOString();

  return {
    title: payload.medication_name
      ? `Prescripción: ${payload.medication_name}`
      : "Prescripción médica",
    dateRecorded: payload.start_date || prescribedDate,
    content: {
      medication_name: payload.medication_name,
      dosage: payload.dosage ?? "",
      frequency: payload.frequency ?? "",
      duration: payload.duration ?? "",
      instructions: payload.instructions ?? "",
      diagnosis: payload.diagnosis ?? null,
      notes: payload.notes ?? null,
      side_effects_warning: payload.side_effects_warning ?? null,
      status: payload.status ?? "activa",
      prescribed_date: prescribedDate,
      start_date: payload.start_date || prescribedDate,
      end_date: payload.end_date ?? null,
    },
  };
}

function applyFilters(prescriptions: Prescription[], filters: PrescriptionFilters): Prescription[] {
  let filtered = prescriptions;

  if (filters.status) {
    filtered = filtered.filter((prescription) => prescription.status === filters.status);
  }

  if (filters.medication_name) {
    const search = filters.medication_name.toLowerCase();
    filtered = filtered.filter((prescription) =>
      prescription.medication_name.toLowerCase().includes(search),
    );
  }

  if (filters.active_only) {
    const now = new Date();
    filtered = filtered.filter(
      (prescription) =>
        prescription.status === "activa" &&
        new Date(prescription.start_date) <= now &&
        (!prescription.end_date || new Date(prescription.end_date) >= now),
    );
  }

  return filtered;
}

function sortByPrescribedDateDesc(prescriptions: Prescription[]): Prescription[] {
  return [...prescriptions].sort(
    (left, right) =>
      new Date(right.prescribed_date).getTime() - new Date(left.prescribed_date).getTime(),
  );
}

function normalizedTextValue(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function matchesIdempotentPayload(
  existing: Prescription,
  payload: DoctorPrescriptionWritePayload,
): boolean {
  if (payload.patient_id && existing.patient_id !== payload.patient_id) {
    return false;
  }
  return (
    normalizedTextValue(existing.medication_name) === normalizedTextValue(payload.medication_name) &&
    normalizedTextValue(existing.dosage) === normalizedTextValue(payload.dosage) &&
    normalizedTextValue(existing.frequency) === normalizedTextValue(payload.frequency) &&
    normalizedTextValue(existing.duration) === normalizedTextValue(payload.duration) &&
    normalizedTextValue(existing.instructions) === normalizedTextValue(payload.instructions) &&
    normalizedTextValue(existing.diagnosis) === normalizedTextValue(payload.diagnosis) &&
    normalizedTextValue(existing.notes) === normalizedTextValue(payload.notes)
  );
}

interface PatientEnrichmentRow {
  id: string;
  user_id: string | null;
  dni: string | null;
  cuil: string | null;
  cpf: string | null;
  official_full_name: string | null;
  medical_history: unknown;
}

interface ProfileEnrichmentRow {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
}

interface PrivateIdentityEnrichmentRow {
  patient_id: string;
  full_name: string | null;
  document_number: string | null;
}

async function enrichPrescriptionsWithPatientMetadata(
  supabase: Db,
  doctorId: string,
  prescriptions: Prescription[],
): Promise<Prescription[]> {
  if (prescriptions.length === 0) return prescriptions;

  const patientIds = Array.from(
    new Set(prescriptions.map((item) => item.patient_id).filter(Boolean)),
  );
  if (patientIds.length === 0) return prescriptions;

  try {
    const untyped = supabase as unknown as SupabaseClient;
    const { data: patientsData, error: patientsError } = await untyped
      .from("patients")
      .select("id, user_id, dni, cuil, cpf, official_full_name, medical_history")
      .in("id", patientIds);

    if (patientsError || !Array.isArray(patientsData)) {
      return prescriptions;
    }

    const patientRows = patientsData as PatientEnrichmentRow[];
    const patientMap = new Map(patientRows.map((row) => [row.id, row]));
    const userIds = Array.from(
      new Set(patientRows.map((row) => row.user_id).filter((id): id is string => Boolean(id))),
    );

    const [profilesResult, privateResult] = await Promise.all([
      userIds.length > 0
        ? untyped.from("profiles").select("user_id, first_name, last_name").in("user_id", userIds)
        : Promise.resolve({ data: [] as ProfileEnrichmentRow[], error: null }),
      untyped
        .from("patient_private_identities")
        .select("patient_id, full_name, document_number")
        .eq("doctor_id", doctorId)
        .in("patient_id", patientIds),
    ]);

    const profileMap = new Map(
      Array.isArray(profilesResult.data)
        ? (profilesResult.data as ProfileEnrichmentRow[]).map((row) => [row.user_id, row])
        : [],
    );
    const privateMap = new Map(
      Array.isArray(privateResult.data)
        ? (privateResult.data as PrivateIdentityEnrichmentRow[]).map((row) => [row.patient_id, row])
        : [],
    );

    return prescriptions.map((item) => {
      const patientRow = patientMap.get(item.patient_id);
      if (!patientRow) return item;
      const profileRow = patientRow.user_id ? profileMap.get(patientRow.user_id) : undefined;
      const privateRow = privateMap.get(item.patient_id);
      const historyObj =
        patientRow.medical_history &&
        typeof patientRow.medical_history === "object" &&
        !Array.isArray(patientRow.medical_history)
          ? (patientRow.medical_history as Record<string, unknown>)
          : undefined;
      const historyName =
        typeof historyObj?.name === "string" ? historyObj.name : null;

      const resolvedName = resolvePatientNameFromSources({
        officialFullName: patientRow.official_full_name,
        profileFirstName: profileRow?.first_name,
        profileLastName: profileRow?.last_name,
        privateFullName: privateRow?.full_name,
        externalPatientName: item.patient_name,
        medicalHistoryName: historyName,
      });
      const resolvedDocument = resolvePatientDocumentFromSources({
        dni: patientRow.dni,
        cuil: patientRow.cuil,
        cpf: patientRow.cpf,
        privateDocumentNumber: privateRow?.document_number,
        externalDni: item.patient_document,
      });

      return {
        ...item,
        patient_name: resolvedName ?? item.patient_name ?? null,
        patient_document: resolvedDocument ?? item.patient_document ?? null,
      };
    });
  } catch (err) {
    logger.warn("[doctorPrescriptionBackendService] patient enrichment skipped", err);
    return prescriptions;
  }
}

export const doctorPrescriptionBackendService = {
  async listByDoctor(
    supabase: Db,
    context: DoctorContext,
    filters: PrescriptionFilters = {},
  ): Promise<Prescription[]> {
    const { data, error } = await supabase
      .from("prescriptions")
      .select(DOCTOR_PRESCRIPTION_SELECT)
      .eq("doctor_id", context.doctorId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    const mapped = ((data ?? []) as unknown as CorePrescriptionRow[]).map(mapCoreRowToPrescription);
    const enriched = await enrichPrescriptionsWithPatientMetadata(
      supabase,
      context.doctorId,
      sortByPrescribedDateDesc(mapped),
    );
    return applyFilters(enriched, filters);
  },

  async listByPatient(
    supabase: Db,
    context: DoctorContext,
    patientId: UUID,
    filters: PrescriptionFilters = {},
  ): Promise<Prescription[]> {
    const canAccess = await doctorHasPatientAccess(supabase, context.doctorId, patientId);
    if (!canAccess) {
      throw new Error("forbidden_patient_access");
    }

    const [coreRows, legacyRows] = await Promise.all([
      supabase
        .from("prescriptions")
        .select(DOCTOR_PRESCRIPTION_SELECT)
        .eq("patient_id", patientId)
        .order("created_at", { ascending: false })
        .then(({ data, error }) => {
          if (error) throw error;
          return (data ?? []) as unknown as CorePrescriptionRow[];
        }),
      createMedicalRecordsAdapter(supabase)
        .findByPatient(patientId, "prescription")
        .catch((error) => {
          logger.warn("[doctorPrescriptionBackendService] legacy fallback failed", error);
          return [];
        }),
    ]);

    const merged = [
      ...coreRows.map(mapCoreRowToPrescription),
      ...legacyRows.map(mapLegacyRecordToPrescription),
    ];

    const filtered = applyFilters(sortByPrescribedDateDesc(merged), filters);
    return enrichPrescriptionsWithPatientMetadata(supabase, context.doctorId, filtered);
  },

  async create(
    supabase: Db,
    context: DoctorContext,
    payload: DoctorPrescriptionWritePayload,
  ): Promise<Prescription> {
    const idempotencyKey = normalizeOptionalText(payload.idempotency_key);
    if (idempotencyKey) {
      const { data: existingByKey, error: existingKeyError } = await supabase
        .from("prescriptions")
        .select(DOCTOR_PRESCRIPTION_SELECT)
        .eq("doctor_id", context.doctorId)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (existingKeyError) throw existingKeyError;
      if (existingByKey) {
        const mappedExisting = mapCoreRowToPrescription(existingByKey as unknown as CorePrescriptionRow);
        if (!matchesIdempotentPayload(mappedExisting, payload)
          || ((existingByKey as unknown as CorePrescriptionRow).supersedes_prescription_id ?? null)
            !== (payload.supersedes_prescription_id ?? null)) {
          throw new Error("idempotency_key_payload_mismatch");
        }
        const [enrichedExisting] = await enrichPrescriptionsWithPatientMetadata(
          supabase,
          context.doctorId,
          [mappedExisting],
        );
        return enrichedExisting;
      }
    }

    const { data: doctorCountryRecord, error: doctorCountryError } = await supabase
      .from("doctors").select("care_country, active").eq("id", context.doctorId).maybeSingle();
    if (doctorCountryError) throw doctorCountryError;
    const country = doctorCountryRecord?.care_country;
    if (!doctorCountryRecord?.active || (country !== "AR" && country !== "BR")) {
      throw new Error("prescription_doctor_country_required");
    }
    const patientId = payload.patient_id ?? await resolveExternalPrescriptionPatient(
      supabase, payload.external_patient, country, context.doctorId,
    );
    const { data: patientCountryRecord, error: patientCountryError } = await supabase
      .from("patients").select("care_country, active").eq("id", patientId).maybeSingle();
    if (patientCountryError) throw patientCountryError;
    if (!patientCountryRecord?.active || patientCountryRecord.care_country !== country) {
      throw new Error("prescription_country_mismatch");
    }
    const isExternalPatient = Boolean(payload.external_patient && !payload.patient_id);
    if (!isExternalPatient) {
      const canAccess = await doctorHasPatientAccess(supabase, context.doctorId, patientId);
      if (!canAccess) {
        throw new Error("forbidden_patient_access");
      }
    } else {
      const { error: linkError } = await supabase
        .from("doctor_patient")
        .upsert(
          {
            doctor_id: context.doctorId,
            patient_id: patientId,
            status: "active",
            ended_at: null,
          },
          { onConflict: "doctor_id,patient_id" },
        );
      if (linkError) {
        logger.error("[doctorPrescriptionBackendService] doctor_patient link upsert failed", {
          doctorId: context.doctorId,
          patientId,
          error: linkError,
        });
        throw linkError;
      }
    }

    assertStrictPrescriptionRequirements(payload);

    const clinicalStatus = payload.status ?? "activa";
    const clinicalData = buildClinicalDataFromPayload({
      ...payload,
      patient_id: patientId,
      status: clinicalStatus,
    });

    const { data, error } = await supabase
      .from("prescriptions")
      .insert({
        doctor_id: context.doctorId,
        patient_id: patientId,
        country_code: country,
        status: mapClinicalStatusToCoreStatus(clinicalStatus),
        vendor_name: "pending",
        idempotency_key: idempotencyKey,
        supersedes_prescription_id: payload.supersedes_prescription_id ?? null,
        clinical_data: clinicalData,
      })
      .select(DOCTOR_PRESCRIPTION_SELECT)
      .single();

    if (error) {
      const pgCode = (error as { code?: string }).code;
      if (pgCode === "23505" && idempotencyKey) {
        const { data: racedExisting, error: racedError } = await supabase
          .from("prescriptions")
          .select(DOCTOR_PRESCRIPTION_SELECT)
          .eq("doctor_id", context.doctorId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();

        if (!racedError && racedExisting) {
          const mappedRaced = mapCoreRowToPrescription(racedExisting as unknown as CorePrescriptionRow);
          if (!matchesIdempotentPayload(mappedRaced, payload)
            || ((racedExisting as unknown as CorePrescriptionRow).supersedes_prescription_id ?? null)
              !== (payload.supersedes_prescription_id ?? null)) {
            throw new Error("idempotency_key_payload_mismatch");
          }
          const [enrichedRaced] = await enrichPrescriptionsWithPatientMetadata(
            supabase,
            context.doctorId,
            [mappedRaced],
          );
          return enrichedRaced;
        }
      }

      logger.error("[doctorPrescriptionBackendService] create failed", {
        doctorId: context.doctorId,
        patientId,
        error,
      });
      throw error;
    }

    const mappedCreated = mapCoreRowToPrescription(data as unknown as CorePrescriptionRow);
    const [enrichedCreated] = await enrichPrescriptionsWithPatientMetadata(
      supabase,
      context.doctorId,
      [mappedCreated],
    );
    return enrichedCreated;
  },

  async update(
    supabase: Db,
    context: DoctorContext,
    prescriptionId: UUID,
    updates: Partial<DoctorPrescriptionWritePayload>,
    runtimeEnv?: Record<string, unknown>,
  ): Promise<Prescription | null> {
    const { data: existing, error: existingError } = await supabase
      .from("prescriptions")
      .select(DOCTOR_PRESCRIPTION_SELECT)
      .eq("id", prescriptionId)
      .maybeSingle();

    if (existingError) {
      logger.error("[doctorPrescriptionBackendService] update fetch failed", {
        prescriptionId,
        error: existingError,
      });
      throw existingError;
    }

    if (!existing) {
      const { data: legacyRow, error: legacyError } = await supabase
        .from("medical_records")
        .select(
          "id, patient_id, doctor_id, title, type, content, visibility, date_recorded, created_at, updated_at",
        )
        .eq("id", prescriptionId)
        .eq("type", "prescription")
        .maybeSingle();

      if (legacyError) {
        logger.error("[doctorPrescriptionBackendService] legacy update fetch failed", {
          prescriptionId,
          error: legacyError,
        });
        throw legacyError;
      }

      if (!legacyRow) {
        return null;
      }

      const legacyRecord = normalizeLegacyRow(legacyRow as LegacyPrescriptionRow);
      const legacyPatientId = (legacyRecord.patientId ?? "") as UUID;
      const canAccessLegacy = await doctorHasPatientAccess(
        supabase,
        context.doctorId,
        legacyPatientId,
      );
      if (!canAccessLegacy) {
        throw new Error("forbidden_patient_access");
      }

      if (legacyRecord.doctorId && legacyRecord.doctorId !== context.doctorId) {
        throw new Error("forbidden_prescription_update");
      }

      const content = getPrescriptionContent(legacyRow.content);
      if (content.cuir || content.signed_pdf_url || content.signature_method || content.pdf_sha256) {
        throw new Error("prescription_immutable");
      }
      const currentLegacyPrescription = mapLegacyRecordToPrescription(legacyRecord);
      const mergedLegacyPayload: DoctorPrescriptionWritePayload = {
        patient_id: currentLegacyPrescription.patient_id,
        medication_name: updates.medication_name ?? currentLegacyPrescription.medication_name,
        dosage: updates.dosage ?? currentLegacyPrescription.dosage,
        frequency: updates.frequency ?? currentLegacyPrescription.frequency,
        duration: updates.duration ?? currentLegacyPrescription.duration,
        instructions: updates.instructions ?? currentLegacyPrescription.instructions,
        status: updates.status ?? currentLegacyPrescription.status,
        prescribed_date: updates.prescribed_date ?? currentLegacyPrescription.prescribed_date,
        start_date: updates.start_date ?? currentLegacyPrescription.start_date,
        end_date: updates.end_date ?? currentLegacyPrescription.end_date,
        notes: updates.notes ?? currentLegacyPrescription.notes,
        diagnosis: updates.diagnosis ?? currentLegacyPrescription.diagnosis ?? null,
        side_effects_warning:
          updates.side_effects_warning ?? currentLegacyPrescription.side_effects_warning,
      };

      assertStrictPrescriptionRequirements(mergedLegacyPayload);

      await createMedicalRecordsAdapter(supabase).update(
        prescriptionId,
        buildLegacyRecordUpdate(mergedLegacyPayload),
      );

      return {
        ...currentLegacyPrescription,
        ...mergedLegacyPayload,
        source: "legacy",
        updated_at: new Date().toISOString(),
      };
    }

    const existingRow = existing as unknown as CorePrescriptionRow;
    const canAccess = await doctorHasPatientAccess(
      supabase,
      context.doctorId,
      existingRow.patient_id,
    );
    if (!canAccess) {
      throw new Error("forbidden_patient_access");
    }

    if (existingRow.doctor_id !== context.doctorId) {
      throw new Error("forbidden_prescription_update");
    }

    if (updates.status === "cancelada") {
      const reason = updates.cancellation_reason?.trim();
      if (!reason || Object.keys(updates).some(key => !["status", "cancellation_reason"].includes(key))) {
        throw new Error("prescription_cancellation_invalid");
      }
      if (!["draft", "signed", "active", "sent", "dispensed_partial"].includes(existingRow.status)
        || existingRow.vendor_name === "memed") throw new Error("prescription_immutable");
      if (existingRow.vendor_name === "farmalink") {
        if (existingRow.country_code !== "AR") throw new Error("forbidden_prescription_update");
        await cancelFarmalinkPrescriptionRemote(supabase, existingRow, context.userId, runtimeEnv);
      }
      const { data, error } = await supabase.rpc("cancel_prescription_original", {
        p_id: prescriptionId, p_actor: context.userId, p_reason: reason,
      });
      if (error || !data) throw new Error("prescription_cancellation_failed");
      return mapCoreRowToPrescription(data);
    }
    if (existingRow.status !== "draft" || existingRow.cuir || existingRow.signed_pdf_url
      || existingRow.pdf_storage_path) {
      throw new Error("prescription_immutable");
    }
    const currentContent = getPrescriptionContent(existingRow.clinical_data);
    const currentPrescription = mapCoreRowToPrescription(existingRow);
    const mergedPayload: DoctorPrescriptionWritePayload = {
      patient_id: currentPrescription.patient_id,
      medication_name: updates.medication_name ?? currentPrescription.medication_name,
      vademecum_ref: updates.vademecum_ref,
      dosage: updates.dosage ?? currentPrescription.dosage,
      frequency: updates.frequency ?? currentPrescription.frequency,
      duration: updates.duration ?? currentPrescription.duration,
      instructions: updates.instructions ?? currentPrescription.instructions,
      status: updates.status ?? currentPrescription.status,
      prescribed_date: updates.prescribed_date ?? currentPrescription.prescribed_date,
      start_date: updates.start_date ?? currentPrescription.start_date,
      end_date: updates.end_date ?? currentPrescription.end_date,
      notes: updates.notes ?? currentPrescription.notes,
      diagnosis: updates.diagnosis ?? currentPrescription.diagnosis ?? null,
      cancellation_reason: updates.cancellation_reason ?? null,
      side_effects_warning:
        updates.side_effects_warning ?? currentPrescription.side_effects_warning,
    };

    assertStrictPrescriptionRequirements(mergedPayload);

    const clinicalData = buildClinicalDataFromPayload(
      mergedPayload,
      currentContent,
      Boolean(existingRow.cuir && (existingRow.qr_code_content || existingRow.signed_pdf_url)),
    );
    const nextCoreStatus = mapClinicalStatusToCoreStatus(
      mergedPayload.status ?? currentPrescription.status,
      existingRow.status,
    );

    const { data, error } = await supabase
      .from("prescriptions")
      .update({ status: nextCoreStatus, clinical_data: clinicalData, updated_at: new Date().toISOString() })
      .eq("id", prescriptionId)
      .eq("doctor_id", context.doctorId)
      .eq("status", "draft")
      .select(DOCTOR_PRESCRIPTION_SELECT)
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("prescription_immutable");
    return mapCoreRowToPrescription(data as unknown as CorePrescriptionRow);
  },
};

export const __testables = {
  buildClinicalDataFromPayload,
  applyFilters,
  mapCoreRowToPrescription,
  mapClinicalStatusToCoreStatus,
  assertStrictPrescriptionRequirements,
};
