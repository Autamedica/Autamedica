/**
 * Service: Prescription issuance orchestrator.
 * Extracts all business logic from the issue route into a testable service.
 *
 * Flow: validate → sign → store and read back → commit issuance, audit and order atomically.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { RENAPDIS_PLATFORM_ID, isCanonicalCuir } from '@autamedica/prescriptions';
import { hasOfficialLicenseEvidence } from '../doctors/api/clinical-approval';
import { fetchAndPersistOfficialIdentity } from '@/lib/patients/services/patient-identity.service';
import { getServerEnvOrDefault, logger } from '@autamedica/shared';
import { getRuntimeEnvValue, resolvePublicSupabaseEnv } from '@/lib/runtime-env';
import {
  buildCanonicalVerifyUrl,
  isDemoCredentialValue,
  loadDoctorVisualAssets,
  type LoadedDoctorVisualAssets,
} from '../doctors/services/clinical-pdf-pipeline';
import {
  checkDirectPrescriptionIssuance,
  hasEligibleProfessionalPadesCertificate,
  resolveDoctorCanonicalCountry,
} from './prescription-issuance-gate';
import {
  FarmalinkClient,
  isFarmalinkEnabled,
  resolveFarmalinkConfig,
  resolveFarmalinkParticularConfig,
} from './farmalink.client';
import { finalizePrescriptionPdf, prescriptionPdfUrl, sha256BytesHex } from './prescription-integrity';
import { claimFarmalinkIssue, recordFarmalinkIssue } from './farmalink.issue-gate';
import { resolvePrescriptionProviderRoute } from './prescription-provider-route';
import {
  FARMALINK_ASSIGNED_ORG_ID,
  FARMALINK_DEFAULT_IP_ORIGIN,
  FARMALINK_DEFAULT_PARTICULAR_PLAN,
  FarmalinkMappingError,
  buildFarmalinkAltaRecetaRequest,
  buildFarmalinkParticularAltaRecetaRequest,
  deriveFarmalinkParticularPan,
  isValidFarmalinkParticularPlan,
  normalizeFarmalinkLicenseType,
} from './farmalink.mapper';
import type {
  FarmalinkAltaRecetaRequest,
  FarmalinkAltaResult,
  FarmalinkPrescriptionMapInput,
} from './farmalink.types';
import { generatePrescriptionPdf, type PrescriptionArtifacts, type PrescriptionPdfInput } from './pdf-prescription.service';
import {
  describeFarmalinkCuirError,
  extractFarmalinkCuirInvalidReason,
  validateFarmalinkReturnedCuir,
} from './farmalink-cuir';
import { generateBrazilPrescriptionPdf } from './brazil/brazil-pdf-prescription.service';
import { rctaService } from './rcta.service';
import { validCpf } from './brazil/memed-patient';
// Certificate queries are Supabase-only (no node-forge dependency)
import { getActiveCertificate, loadSigningCredentials } from '../doctors/services/certificate-query.service';
import {
  extractCodProductoFromCatalogItemId,
  lookupFarmalinkArPresentationByCode,
  lookupFarmalinkArPresentationsBySelection,
  normalizeFarmalinkCode,
  normalizePresentationMatchText,
  type FarmalinkArPresentationRow,
} from './farmalink-ar-presentations.service';
import {
  getSubstanceCategory,
  getValidityPeriodDays,
  requiresStrictPrescriptionValidation,
} from './strict-validation';

interface ClinicalItem {
  catalog_country?: string;
  catalog_item_id?: string | null;
  catalog_version?: string;
  farmalink_cod_producto?: string | null;
  free_text_exception?: boolean;
  generic_name?: string;
  commercial_name?: string;
  dosage?: string;
  presentation?: string;
  quantity?: number;
  instructions?: string;
  farmalink?: Record<string, unknown>;
}

interface ClinicalData {
  items?: ClinicalItem[];
  diagnosis?: string;
  notes?: string;
  farmalink?: Record<string, unknown>;
  external_patient?: {
    name?: string;
    dni?: string;
    cuil?: string;
    address?: string;
    birth_date?: string;
    gender?: string;
  };
  care_guide_tips?: string | null;
  care_guide_forgotten?: string | null;
  care_guide_warnings?: string | null;
  care_guide_lifestyle?: string | null;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function buildControlledSemaphoreReasons(
  medicationName: string,
  category: ReturnType<typeof getSubstanceCategory>,
  validityDays: number,
): string[] | null {
  if (category === 'standard') return null;

  return [
    `Medicacion controlada: ${category}`,
    `Validez operativa: ${validityDays} dias`,
    `Requiere validacion farmaceutica de sustancia controlada`,
    `No repetir sin nueva receta: ${medicationName}`,
  ];
}

function mapDrugCategoryForDatabase(
  category: ReturnType<typeof getSubstanceCategory>,
): 'default' | 'psychotropic' | 'narcotic' {
  if (category === 'estupefaciente') return 'narcotic';
  if (category === 'psicotropico' || category === 'stimulant') return 'psychotropic';
  return 'default';
}

function resolveInsurancePlan(insuranceInfo: unknown): string | undefined {
  if (!insuranceInfo || typeof insuranceInfo !== 'object' || Array.isArray(insuranceInfo)) {
    return undefined;
  }

  const data = insuranceInfo as Record<string, unknown>;
  const pickString = (keys: string[]): string | undefined => {
    const value = keys.map((key) => data[key]).find((entry) => typeof entry === 'string');
    return typeof value === 'string' ? value : undefined;
  };
  const provider = pickString(['provider', 'insurance_provider', 'obraSocial']);
  const plan = pickString(['plan', 'insurance_plan', 'planName']);

  return [provider, plan].filter(Boolean).join(' ').trim() || undefined;
}

export type FarmalinkDispatchStatus =
  | 'farmalink_confirmed'
  | 'farmalink_disabled_local_issued'
  | 'not_applicable';

export interface IssuanceResult {
  id: string;
  status: 'active';
  cuir: string;
  farmalinkCuir?: string;
  qrContent: string;
  signedPdfUrl: string | null;
  issuedAt: string;
  expiresAt: string;
  vendorName: string;
  vendorId: string;
  signatureMethod?: 'ac_external' | 'electronic_simple' | 'electronic_verified';
  farmalinkDispatchStatus?: FarmalinkDispatchStatus;
  farmalinkDispatchNote?: string;
}

function resolveFarmalinkDispatchState(
  country: string | null,
  registration: FarmalinkRegistration | undefined,
): { status: FarmalinkDispatchStatus; note?: string } {
  if (country !== 'AR') return { status: 'not_applicable' };
  if (registration) return { status: 'farmalink_confirmed' };
  return {
    status: 'farmalink_disabled_local_issued',
    note: 'Receta emitida en AutaMedica (ReNaPDiS 0268). Farmalink está deshabilitado. La receta no se envió a esa red.',
  };
}

export type IssuanceError =
  | { code: 'doctor_not_found' }
  | { code: 'missing_license_number' }
  | { code: 'missing_refeps_id' }
  | { code: 'invalid_demo_refeps' }
  | { code: 'prescriber_validation_required' }
  | { code: 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED' }
  | { code: 'prescription_country_mismatch' }
  | { code: 'missing_professional_address' }
  | { code: 'missing_doctor_signature' }
  | { code: 'missing_doctor_stamp' }
  | { code: 'doctor_signature_asset_unavailable' }
  | { code: 'doctor_stamp_asset_unavailable' }
  | { code: 'prescription_not_found' }
  | { code: 'not_your_prescription' }
  | { code: 'already_issued' }
  | { code: 'patient_not_found' }
  | { code: 'patient_identity_lookup_failed' }
  | { code: 'patient_identity_consent_required' }
  | { code: 'missing_patient_identification' }
  | { code: 'no_medication' }
  | { code: 'missing_cuir' }
  | { code: 'prescription_country_required' }
  | { code: 'doctor_country_mismatch' }
  | { code: 'patient_country_required_or_mismatched' }
  | { code: 'br_cfm_license_required' }
  | { code: 'br_doctor_cpf_required' }
  | { code: 'br_patient_cpf_required' }
  | { code: 'br_requires_memed_provider' }
  | { code: 'br_special_prescription_provider_required' }
  | { code: 'farmalink_governance_disabled' }
  | { code: 'provider_governance_unavailable' }
  | { code: 'digital_signature_required' }
  | { code: 'digital_signature_failed' }
  | { code: 'reissue_requires_verified_signature' }
  | { code: 'farmalink_registration_required' }
  | { code: 'pdf_generation_failed'; details?: string }
  | { code: 'pdf_upload_failed'; details?: string }
  | { code: 'update_failed'; details?: string }
  | { code: 'audit_log_failed'; details?: string }
  | { code: 'farmalink_missing_config'; details?: string; missing?: string[] }
  | { code: 'farmalink_codes_missing'; details?: string }
  | { code: 'farmalink_mapping_failed'; details?: string; message?: string; missingFields?: string[] }
  | { code: 'farmalink_registration_failed'; details?: string }
  | { code: 'farmalink_rejected'; responseCode?: string; responseDescription?: string; details?: string }
  | { code: 'farmalink_cuir_format_invalid'; details?: string }
  | { code: 'farmalink_pending_reconciliation' }
  | { code: 'farmalink_idempotency_unavailable' };

type Result = { ok: true; data: IssuanceResult } | { ok: false; error: IssuanceError };

function fail(error: IssuanceError): Result { return { ok: false, error }; }

type UnknownRecord = Record<string, unknown>;

interface IssueDoctor {
  id: string;
  license_type?: string | null;
  license_number: string;
  specialty?: string | null;
  refeps_id?: string | null;
  enrollment_entity?: string | null;
  enrollment_jurisdiction?: string | null;
  professional_address?: string | null;
  signature_image_url?: string | null;
  stamp_image_url?: string | null;
  signature_url?: string | null;
  stamp_url?: string | null;
  dni?: string | null;
  cuil?: string | null;
  gender?: string | null;
  official_birth_date?: string | null;
  official_cuil?: string | null;
  official_gender?: string | null;
}

function extractDniFromCuil(cuil: string | null | undefined): string | undefined {
  const digits = String(cuil ?? '').replace(/\D/g, '');
  return digits.length === 11 ? digits.slice(2, 10) : undefined;
}

interface IssuePatient {
  dni?: string | null;
  cuil?: string | null;
  address?: string | null;
  birth_date?: string | null;
  gender?: string | null;
  insurance_info?: unknown;
}

interface PrivatePatientIdentity {
  full_name: string;
  document_type: 'DNI' | 'CPF' | string;
  document_number: string;
  birth_date: string;
  gender: string | null;
  consent_at: string | null;
  consent_scope: string | null;
}

function resolvePatientAddressForPrescription(input: {
  patientAddress?: string | null;
  externalPatientAddress?: string | null;
  hasPrivateIdentity: boolean;
  dispatch?: {
    id?: string | null;
    kiosk_id?: string | null;
    pharmacy_id?: string | null;
    patient_phone?: string | null;
  } | null;
}): string | undefined {
  const declared =
    input.patientAddress?.trim() || input.externalPatientAddress?.trim() || undefined;
  if (declared) return declared;
  // Eventual patients have no required home-address field. Keep the document
  // truthful instead of inventing a street address when only clinical identity is held.
  if (input.hasPrivateIdentity) return 'No declarado';
  if (input.dispatch?.patient_phone) {
    // QR guests do not necessarily have a residential address. The consultation
    // takes place at the pharmacy counter, so persist that truthful care location
    // rather than blocking issuance for a missing home address.
    const counterId = input.dispatch.pharmacy_id || input.dispatch.kiosk_id || input.dispatch.id;
    return `Atención en mostrador de farmacia (identificador ${counterId})`;
  }
  // Patient home address is not required by Farmalink (FarmalinkAfiliadoRq has no
  // address field). Omit it on the PDF rather than blocking issuance or inventing data.
  return undefined;
}

function resolvePrivatePatientIdentityFields(
  patient: { dni?: string | null; cpf?: string | null; birth_date?: string | null; gender?: string | null },
  identity: PrivatePatientIdentity | null,
) {
  return {
    dni: identity?.document_type === 'DNI' ? identity.document_number : patient.dni,
    cpf: identity?.document_type === 'CPF' ? identity.document_number : patient.cpf,
    birth_date: identity?.birth_date ?? patient.birth_date,
    gender: identity?.gender ?? patient.gender,
  };
}

type PrescriberValidationStatus = 'pending' | 'valid' | 'pending_review' | 'rejected' | 'exempt';

function canIssueWithPrescriberValidationStatus(status?: string | null): boolean {
  return status === 'valid' || status === 'exempt';
}

interface FarmalinkRegistration {
  attemptId: string;
  vendorName: 'farmalink';
  genericMode: 'S' | 'N';
  vendorId: string;
  farmalinkCuir?: string;
  // PAN, CUIL and plan must be taken from the exact accepted Farmalink request.
  affiliateCredential: { codEntidad: number; pan: string; plan: string };
  affiliateCuil: string;
  result: FarmalinkAltaResult;
  externalPrescription: Parameters<typeof generatePrescriptionPdf>[0]['externalPrescription'];
}

function asRecord(value: unknown): UnknownRecord | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : undefined;
}

function readRecord(source: UnknownRecord | undefined, keys: string[]): UnknownRecord | undefined {
  for (const key of keys) {
    const record = asRecord(source?.[key]);
    if (record) return record;
  }
  return undefined;
}

function readString(source: UnknownRecord | undefined, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function readBoolean(source: UnknownRecord | undefined, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['true', '1', 'yes', 'si', 'sí'].includes(normalized)) return true;
      if (['false', '0', 'no'].includes(normalized)) return false;
    }
  }
  return undefined;
}

function readNumber(source: UnknownRecord | undefined, keys: string[]): number | undefined {
  const value = readString(source, keys);
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function readEnv(
  keys: string[],
  defaultValue?: string,
  runtimeEnv?: Record<string, unknown>,
): string | undefined {
  for (const key of keys) {
    const runtimeVal = runtimeEnv?.[key];
    const value = (typeof runtimeVal === 'string' && runtimeVal.trim() ? runtimeVal : undefined)
      ?? getRuntimeEnvValue(key)
      ?? getServerEnvOrDefault(key);
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return defaultValue;
}

const PARTICULAR_COVERAGE_LABELS = new Set([
  'particular',
  'sin cobertura',
  'sin obra social',
  'no posee',
  'ninguna',
  'ninguno',
  'privado',
  'privada',
]);

function normalizeCoverageLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function isParticularWithoutCoverage(
  farmalink: UnknownRecord | undefined,
  insurance: UnknownRecord | undefined,
): boolean {
  const coverageMode = readString(farmalink, ['coverageMode', 'coverage_mode'])?.toLowerCase();
  if (coverageMode === 'particular') return true;
  if (coverageMode === 'obra_social') return false;
  if (readBoolean(farmalink, ['particular', 'sinCobertura', 'sin_cobertura']) === true) return true;

  if (!insurance) return true;
  const provider = readString(insurance, ['provider', 'insurance_provider', 'obraSocial', 'obra_social']);
  const plan = readString(insurance, ['plan', 'insurance_plan', 'planName', 'plan_name']);
  const labels = [provider, plan].filter((entry): entry is string => Boolean(entry));
  if (labels.length === 0) return true;

  return labels.every((label) => PARTICULAR_COVERAGE_LABELS.has(normalizeCoverageLabel(label)));
}

function firstText(...values: Array<string | null | undefined>): string | undefined {
  return values.find((value): value is string => typeof value === 'string' && value.trim().length > 0)?.trim();
}

function resolveFarmalinkItemConfig(
  clinicalData: ClinicalData,
  item: ClinicalItem,
): UnknownRecord | undefined {
  const farmalink = asRecord(clinicalData.farmalink);
  return asRecord(item.farmalink)
    ?? (item.catalog_country ? undefined : readRecord(farmalink, ['item'])
      ?? asRecord(Array.isArray(farmalink?.items) ? farmalink.items[0] : undefined));
}

function rowMatchesCatalogItem(
  item: ClinicalItem,
  row: FarmalinkArPresentationRow,
): boolean {
  if (
    item.generic_name?.trim()
    && normalizePresentationMatchText(row.principio_activo) !== normalizePresentationMatchText(item.generic_name)
  ) {
    return false;
  }
  if (
    item.presentation?.trim()
    && normalizePresentationMatchText(row.presentacion) !== normalizePresentationMatchText(item.presentation)
  ) {
    return false;
  }
  if (
    item.commercial_name?.trim()
    && normalizePresentationMatchText(row.marca) !== normalizePresentationMatchText(item.commercial_name)
  ) {
    return false;
  }
  if (
    item.catalog_version?.trim()
    && row.catalog_version.trim() !== item.catalog_version.trim()
  ) {
    return false;
  }
  return true;
}

async function resolveFarmalinkArCodes(
  supabase: SupabaseClient | null | undefined,
  item: ClinicalItem,
  metadata: UnknownRecord | undefined,
): Promise<{ productCode: string; drugCode: string }> {
  if (item.catalog_country && item.catalog_country !== 'AR') {
    throw new FarmalinkMappingError('items.0.catalogCountry');
  }

  // Never infer Farmalink codes from free text or override a free-text exception.
  if (item.free_text_exception) {
    throw new FarmalinkMappingError('items.0.farmalinkCodes');
  }

  const catalogCodProducto = extractCodProductoFromCatalogItemId(item.catalog_item_id);
  const rawExplicitCodProducto = firstText(
    item.farmalink_cod_producto,
    catalogCodProducto,
    readString(metadata, ['productCode', 'product_code', 'codProducto', 'cod_producto']),
  );
  const rawExplicitCodDroga = readString(metadata, ['drugCode', 'drug_code', 'codDroga', 'cod_droga']);

  // AR catalog selections and explicit farmalink_cod_producto references MUST resolve
  // against the private `public.farmalink_ar_presentations` table via server client.
  if (item.catalog_country === 'AR' || Boolean(item.farmalink_cod_producto?.trim()) || Boolean(catalogCodProducto)) {
    if (rawExplicitCodProducto) {
      const lookup = await lookupFarmalinkArPresentationByCode(supabase, rawExplicitCodProducto);
      if (!lookup.ok || lookup.rows.length !== 1) {
        throw new FarmalinkMappingError('items.0.farmalinkCodes');
      }
      const row = lookup.rows[0];
      if (!row || !rowMatchesCatalogItem(item, row)) {
        throw new FarmalinkMappingError('items.0.farmalinkCodes');
      }
      return { productCode: row.cod_producto, drugCode: row.cod_droga };
    }

    if (!item.catalog_item_id || !item.generic_name?.trim() || !item.presentation?.trim()) {
      throw new FarmalinkMappingError('items.0.farmalinkCodes');
    }

    const lookup = await lookupFarmalinkArPresentationsBySelection(supabase, {
      principioActivo: item.generic_name,
      presentacion: item.presentation,
      marca: item.commercial_name ?? null,
      catalogVersion: item.catalog_version ?? null,
    });
    if (!lookup.ok || lookup.rows.length !== 1) {
      throw new FarmalinkMappingError('items.0.farmalinkCodes');
    }
    const row = lookup.rows[0];
    if (!row || !rowMatchesCatalogItem(item, row)) {
      throw new FarmalinkMappingError('items.0.farmalinkCodes');
    }
    return { productCode: row.cod_producto, drugCode: row.cod_droga };
  }

  if (!item.catalog_item_id && !item.catalog_version) {
    // Explicit codProducto without codDroga: resolve codDroga from the private table.
    if (rawExplicitCodProducto && !rawExplicitCodDroga) {
      const lookup = await lookupFarmalinkArPresentationByCode(supabase, rawExplicitCodProducto);
      if (!lookup.ok || lookup.rows.length !== 1) {
        throw new FarmalinkMappingError('items.0.farmalinkCodes');
      }
      const row = lookup.rows[0];
      if (!row) {
        throw new FarmalinkMappingError('items.0.farmalinkCodes');
      }
      return { productCode: row.cod_producto, drugCode: row.cod_droga };
    }

    // Legacy non-catalog prescriptions carrying both explicit valid identifiers.
    // If the private table has a row for codProducto, require codDroga consistency.
    if (rawExplicitCodProducto && rawExplicitCodDroga) {
      const normalizedProduct = normalizeFarmalinkCode(rawExplicitCodProducto);
      const normalizedDrug = normalizeFarmalinkCode(rawExplicitCodDroga);
      if (!normalizedProduct || !normalizedDrug) {
        throw new FarmalinkMappingError('items.0.farmalinkCodes');
      }
      if (typeof supabase?.from === 'function') {
        const lookup = await lookupFarmalinkArPresentationByCode(supabase, normalizedProduct);
        if (lookup.ok && lookup.rows.length === 1 && lookup.rows[0]) {
          if (lookup.rows[0].cod_droga !== normalizedDrug) {
            throw new FarmalinkMappingError('items.0.farmalinkCodes');
          }
          return { productCode: lookup.rows[0].cod_producto, drugCode: lookup.rows[0].cod_droga };
        }
      }
      return { productCode: normalizedProduct, drugCode: normalizedDrug };
    }
  }

  throw new FarmalinkMappingError('items.0.farmalinkCodes');
}

function resolveSyncLegacyFarmalinkCodes(
  item: ClinicalItem,
  metadata: UnknownRecord | undefined,
): { productCode: string; drugCode: string } {
  if (item.catalog_country && item.catalog_country !== 'AR') {
    throw new FarmalinkMappingError('items.0.catalogCountry');
  }
  if (
    item.free_text_exception
    || item.catalog_country === 'AR'
    || Boolean(item.catalog_item_id)
    || Boolean(item.catalog_version)
    || Boolean(item.farmalink_cod_producto)
  ) {
    throw new FarmalinkMappingError('items.0.farmalinkCodes');
  }
  const productCode = readString(metadata, ['productCode', 'product_code', 'codProducto', 'cod_producto']);
  const drugCode = readString(metadata, ['drugCode', 'drug_code', 'codDroga', 'cod_droga']);
  if (productCode && drugCode) return { productCode, drugCode };
  throw new FarmalinkMappingError('items.0.farmalinkCodes');
}

function buildFarmalinkPrescriptionMapInput(input: {
  clinicalData: ClinicalData;
  doctor: IssueDoctor;
  doctorName: string;
  item: ClinicalItem;
  patient: IssuePatient;
  patientName: string;
  now: string;
  expiresAt: string;
  runtimeEnv?: Record<string, unknown>;
  resolvedCodes?: { productCode: string; drugCode: string };
}): FarmalinkPrescriptionMapInput {
  // Proxy patient records and multi-item PDF support are not yet verified for Farmalink.
  // Refuse rather than submit a different identity or silently drop medications.
  if (input.clinicalData.external_patient) throw new FarmalinkMappingError('external_patient');
  if ((input.clinicalData.items?.length ?? 0) > 1) throw new FarmalinkMappingError('items');
  const farmalink = asRecord(input.clinicalData.farmalink);
  const organization = readRecord(farmalink, ['organization', 'organizacion']);
  const credential = readRecord(farmalink, ['credential', 'credencial', 'affiliate', 'afiliado']);
  const prescriber = readRecord(farmalink, ['prescriber', 'medico']);
  const prescriberLicense = readRecord(prescriber, ['license', 'matricula']);
  const itemConfig = resolveFarmalinkItemConfig(input.clinicalData, input.item);

  const insurance = asRecord(input.patient.insurance_info);
  const insuranceFarmalink = readRecord(insurance, ['farmalink', 'farmalink_credential']);
  const credentialSource = credential ?? insuranceFarmalink ?? insurance;
  const particularConfig = resolveFarmalinkParticularConfig(input.runtimeEnv);
  const explicitCodEntidad = readNumber(credentialSource, ['codEntidad', 'cod_entidad', 'entityCode', 'entity_code']);
  const explicitPan = readString(credentialSource, ['pan', 'credencial', 'credential', 'credentialNumber', 'credential_number']);
  const explicitParticularRequest =
    readString(farmalink, ['coverageMode', 'coverage_mode'])?.toLowerCase() === 'particular'
    || readBoolean(farmalink, ['particular', 'sinCobertura', 'sin_cobertura']) === true;
  const isParticular = explicitParticularRequest
    || (explicitCodEntidad === undefined && isParticularWithoutCoverage(farmalink, insurance));

  const explicitFarmalinkPlan = firstText(
    readString(credential, ['plan', 'planName', 'plan_name']),
    readString(insuranceFarmalink, ['plan', 'planName', 'plan_name']),
  );
  const genericInsurancePlan = readString(insurance, ['plan', 'planName', 'plan_name']);
  const nonProdHomologationPan = !particularConfig.isProductionEndpoint ? particularConfig.pan : undefined;
  const resolvedCredential = isParticular
    ? {
        codEntidad: explicitCodEntidad ?? particularConfig.codEntidad ?? Number.NaN,
        pan: explicitPan
          ?? nonProdHomologationPan
          ?? deriveFarmalinkParticularPan(input.patient.dni ?? undefined, input.patient.gender ?? undefined)
          ?? '',
        plan: explicitFarmalinkPlan
          ?? (isValidFarmalinkParticularPlan(genericInsurancePlan) ? genericInsurancePlan : undefined)
          ?? particularConfig.plan
          ?? FARMALINK_DEFAULT_PARTICULAR_PLAN,
      }
    : {
        codEntidad: explicitCodEntidad ?? Number.NaN,
        pan: explicitPan ?? '',
        plan: firstText(
          readString(credentialSource, ['plan', 'planName', 'plan_name']),
          particularConfig.plan,
        ) ?? FARMALINK_DEFAULT_PARTICULAR_PLAN,
      };

  const explicitLicenseType = firstText(
    readString(prescriberLicense, ['tipo', 'type']),
    input.doctor.license_type,
  );
  const resolvedLicenseType = explicitLicenseType
    ? (normalizeFarmalinkLicenseType(explicitLicenseType) ?? explicitLicenseType)
    : (normalizeFarmalinkLicenseType(input.doctor.enrollment_entity ?? undefined)
        ?? readEnv(['FARMALINK_PRESCRIBER_LICENSE_TYPE'], undefined, input.runtimeEnv)
        ?? firstText(input.doctor.enrollment_entity)
        ?? '');
  const resolvedLicenseProvince = firstText(
    readString(prescriberLicense, ['provincia', 'province', 'jurisdiction']),
    input.doctor.enrollment_jurisdiction,
    readEnv(['FARMALINK_PRESCRIBER_LICENSE_PROVINCE'], undefined, input.runtimeEnv),
  ) ?? '';

  const genericMode = readBoolean(itemConfig, ['generic', 'generico']) ?? true;
  // If a clinician selected brand mode, do not send an alta that cannot render
  // the required commercial product name on the resulting PDF.
  if (!genericMode && !input.item.commercial_name?.trim()) {
    throw new FarmalinkMappingError('items.0.commercialName');
  }

  return {
    organization: {
      // The vendor-assigned organization must come from server-side runtime config,
      // not mutable prescription metadata (which may still contain the old demo ID 100).
      id: particularConfig.organizationId ?? FARMALINK_ASSIGNED_ORG_ID,
      type: firstText(
        readString(organization, ['type', 'tipoOrganizacion', 'tipo_organizacion']),
        particularConfig.organizationType,
      ) ?? 'NMD',
      ipOrigin: firstText(
        readString(organization, ['ipOrigin', 'ip_origen', 'ipOrigen']),
        particularConfig.ipOrigin,
      ) ?? FARMALINK_DEFAULT_IP_ORIGIN,
      browserInfo: firstText(
        readString(organization, ['browserInfo', 'infoBrowser', 'info_browser']),
        particularConfig.browserInfo,
      ),
    },
    validity: {
      from: input.now,
      to: input.expiresAt,
    },
    prescriptionType: firstText(
      readString(farmalink, ['prescriptionType', 'tipoReceta', 'tipo_receta']),
      readEnv(['FARMALINK_PRESCRIPTION_TYPE'], undefined, input.runtimeEnv),
    ),
    treatmentType: readString(farmalink, ['treatmentType', 'tipoTratamiento', 'tipo_tratamiento']) as
      FarmalinkPrescriptionMapInput['treatmentType'],
    diagnosisText: input.clinicalData.diagnosis,
    affiliate: {
      fullName: input.patientName,
      sex: input.patient.gender ?? undefined,
      birthDate: input.patient.birth_date ?? '',
      cuil: input.patient.cuil ?? undefined,
      documentNumber: input.patient.dni ?? undefined,
      coverageMode: isParticular ? 'particular' : 'obra_social',
      credential: resolvedCredential,
    },
    prescriber: {
      fullName: input.doctorName,
      sex: firstText(
        readString(prescriber, ['sex', 'sexo']),
        input.doctor.official_gender ?? undefined,
        input.doctor.gender ?? undefined,
        readEnv(['FARMALINK_PRESCRIBER_SEX'], undefined, input.runtimeEnv),
      ),
      birthDate: firstText(
        readString(prescriber, ['birthDate', 'birth_date', 'fechaNacimiento', 'fecha_nacimiento']),
        input.doctor.official_birth_date ?? undefined,
        readEnv(['FARMALINK_PRESCRIBER_BIRTH_DATE'], undefined, input.runtimeEnv),
      ) ?? '',
      documentNumber: firstText(
        readString(prescriber, ['documentNumber', 'document_number', 'numeroDocumento', 'numero_documento', 'dni']),
        input.doctor.dni ?? undefined,
        extractDniFromCuil(input.doctor.official_cuil),
        extractDniFromCuil(input.doctor.cuil),
        readEnv(['FARMALINK_PRESCRIBER_DOCUMENT_NUMBER'], undefined, input.runtimeEnv),
      ) ?? '',
      cuil: firstText(
        readString(prescriber, ['cuil']),
        input.doctor.official_cuil ?? undefined,
        input.doctor.cuil ?? undefined,
        readEnv(['FARMALINK_PRESCRIBER_CUIL'], undefined, input.runtimeEnv),
      ),
      address: input.doctor.professional_address ?? '',
      refeps: input.doctor.refeps_id ?? undefined,
      license: {
        tipo: resolvedLicenseType,
        provincia: resolvedLicenseProvince,
        numero: input.doctor.license_number,
        especialidad: input.doctor.specialty ?? undefined,
      },
    },
    items: [
      {
        quantity: input.item.quantity ?? 1,
        ...(input.resolvedCodes ?? resolveSyncLegacyFarmalinkCodes(input.item, itemConfig)),
        genericText: firstText(
          readString(itemConfig, ['genericText', 'generic_text', 'textoGenerico', 'texto_generico']),
          [input.item.generic_name, input.item.dosage, input.item.presentation].filter(Boolean).join(' '),
        ) ?? input.item.generic_name ?? '',
        generic: genericMode,
        brandRecommended: readBoolean(itemConfig, ['brandRecommended', 'brand_recommended', 'recomendacionMedica'])
          ?? Boolean(input.item.commercial_name),
      },
    ],
  };
}

async function registerFarmalinkIfEnabled(input: {
  enabled: boolean;
  supabase: SupabaseClient;
  prescriptionId: string;
  actorUserId: string;
  clinicalData: ClinicalData;
  doctor: IssueDoctor;
  doctorName: string;
  item: ClinicalItem;
  patient: IssuePatient;
  patientName: string;
  now: string;
  expiresAt: string;
  runtimeEnv?: Record<string, unknown>;
  pdfInput?: PrescriptionPdfInput;
  visualHashes?: Pick<LoadedDoctorVisualAssets, 'signatureSha256' | 'stampSha256'>;
  registrationId?: string | null;
  dispensationOrder?: Record<string, unknown>;
}): Promise<{ ok: true; registration: FarmalinkRegistration | null } | { ok: false; error: IssuanceError }> {
  // A switch change must not turn an earlier uncertain alta into a local issue.
  if (!input.enabled) {
    try {
      const { data: existing, error } = await input.supabase
        .from('farmalink_issue_attempts')
        .select('prescription_id')
        .eq('prescription_id', input.prescriptionId)
        .maybeSingle();
      if (existing) return { ok: false, error: { code: 'farmalink_pending_reconciliation' } };
      if (error) return { ok: false, error: { code: 'farmalink_idempotency_unavailable' } };
      return { ok: true, registration: null };
    } catch {
      return { ok: false, error: { code: 'farmalink_idempotency_unavailable' } };
    }
  }

  let client: FarmalinkClient | null;
  try {
    client = FarmalinkClient.fromEnv(input.runtimeEnv);
  } catch (error) {
    const missing = resolveFarmalinkConfig(input.runtimeEnv).missing;
    const details = missing.length > 0
      ? `Faltan variables de configuración de Farmalink: ${missing.join(', ')}`
      : undefined;
    logger.error('[issuePrescription] Farmalink config missing', {
      missing,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return {
      ok: false,
      error: missing.length > 0
        ? { code: 'farmalink_missing_config', details, missing }
        : { code: 'farmalink_missing_config' },
    };
  }

  if (!client) return { ok: false, error: { code: 'farmalink_registration_required' } };

  let request: FarmalinkAltaRecetaRequest;
  try {
    const itemConfig = resolveFarmalinkItemConfig(input.clinicalData, input.item);
    const resolvedCodes = await resolveFarmalinkArCodes(input.supabase, input.item, itemConfig);
    const mapInput = buildFarmalinkPrescriptionMapInput({ ...input, resolvedCodes });
    request = mapInput.affiliate.coverageMode === 'particular'
      ? buildFarmalinkParticularAltaRecetaRequest(mapInput)
      : buildFarmalinkAltaRecetaRequest(mapInput);
    // Before creating a durable claim or contacting Farmalink, guarantee that
    // the PDF can show the patient's CUIL in a second scannable barcode.
    const submittedCuil = String(request.altaRecetaElectRq.recElectronica.afiliado.cuil ?? '');
    if (!/^\d{11}$/.test(submittedCuil)) {
      throw new FarmalinkMappingError('affiliate.cuil');
    }
  } catch (error) {
    const field = error instanceof FarmalinkMappingError ? error.field : undefined;
    const missingFields = error instanceof FarmalinkMappingError ? error.missingFields : undefined;
    const message = error instanceof FarmalinkMappingError ? error.message : undefined;
    logger.error('[issuePrescription] Farmalink mapping failed', {
      field,
      missingFields,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    if (field === 'items.0.farmalinkCodes' || field === 'items.0.productCode' || field === 'items.0.drugCode') {
      return { ok: false, error: { code: 'farmalink_codes_missing' } };
    }
    return {
      ok: false,
      error: {
        code: 'farmalink_mapping_failed',
        details: message ?? field,
        message,
        missingFields,
      },
    };
  }

  // Unique, durable claim is COMMITTED before reaching Farmalink.
  // If this RPC fails, do not send a request: avoid duplicate issues after
  // process crashes, multiple tabs, or HTTP 504/timeout ambiguity.
  const requestHash = await sha256BytesHex(new TextEncoder().encode(JSON.stringify(request)));
  const issueSnapshot = input.pdfInput && input.dispensationOrder
    ? {
        version: 1,
        providerBaseUrl: resolveFarmalinkConfig(input.runtimeEnv).baseUrl,
        prescriptionId: input.prescriptionId,
        actorUserId: input.actorUserId,
        doctorId: input.doctor.id,
        registrationId: input.registrationId,
        signatureSha256: input.visualHashes?.signatureSha256,
        stampSha256: input.visualHashes?.stampSha256,
        clinicalData: input.clinicalData,
        request,
        pdfInput: {
          ...input.pdfInput,
          requireVisualSignatureAssets: true,
          medication: {
            ...input.pdfInput.medication,
            commercialName: request.altaRecetaElectRq.recElectronica.detalleRecElectronica.item[0]?.generico === 'S'
              ? undefined : input.pdfInput.medication.commercialName,
          },
          patient: {
            ...input.pdfInput.patient,
            cuil: String(request.altaRecetaElectRq.recElectronica.afiliado.cuil),
            insurancePlan: request.altaRecetaElectRq.recElectronica.afiliado.credencial.plan,
            affiliateCredential: request.altaRecetaElectRq.recElectronica.afiliado.credencial.pan,
            insuranceEntityCode: request.altaRecetaElectRq.recElectronica.afiliado.credencial.codEntidad,
          },
        },
        dispensationOrder: input.dispensationOrder,
      }
    : undefined;
  const claim = await claimFarmalinkIssue(
    input.supabase,
    input.prescriptionId,
    requestHash,
    input.actorUserId,
    input.clinicalData,
    issueSnapshot,
  );
  if (claim.ok === false) {
    logger.error('[issuePrescription] Farmalink once-only claim unavailable', {
      prescriptionId: input.prescriptionId,
      reason: claim.reason,
    });
    return { ok: false, error: { code: 'farmalink_idempotency_unavailable' } };
  }
  if (!claim.value.claimed) {
    logger.warn('[issuePrescription] Farmalink duplicate alta prevented', {
      prescriptionId: input.prescriptionId,
      state: claim.value.state,
    });
    return { ok: false, error: { code: 'farmalink_pending_reconciliation' } };
  }

  const attemptId = claim.value.attempt_id;
  try {
    const result = await client.altaReceta(request);
    if (!result.approved || !result.nroRecElectronica) {
      const explicitRejection = typeof result.responseCode === 'string' && !['00', '0'].includes(result.responseCode);
      const persisted = await recordFarmalinkIssue(
        input.supabase, input.prescriptionId, attemptId, input.actorUserId,
        explicitRejection ? 'rejected' : 'unknown',
        undefined, result.responseCode,
      );
      if (!persisted) return { ok: false, error: { code: 'farmalink_idempotency_unavailable' } };
      if (!explicitRejection) return { ok: false, error: { code: 'farmalink_pending_reconciliation' } };
      const rejectionDetails = [
        result.responseCode,
        result.responseDescription,
        result.responseAdditionalData,
      ]
        .filter((entry): entry is string => Boolean(entry?.trim()))
        .join(' - ');
      logger.warn('[issuePrescription] Farmalink rejected AltaReceta', {
        responseCode: result.responseCode,
      });
      return {
        ok: false,
        error: {
          code: 'farmalink_rejected',
          responseCode: result.responseCode,
          responseDescription: result.responseDescription,
          details: rejectionDetails || undefined,
        },
      };
    }

    // Record the external receipt before any PDF signing/storage can fail.
    // A subsequent invocation must NOT call altaReceta again.
    const persisted = await recordFarmalinkIssue(
      input.supabase, input.prescriptionId, attemptId, input.actorUserId,
      'confirmed', result.nroRecElectronica, result.responseCode,
    );
    if (!persisted) return { ok: false, error: { code: 'farmalink_pending_reconciliation' } };

    let validatedFarmalinkCuir: string | undefined;
    if (result.cuir !== undefined) {
      const cuirValidation = validateFarmalinkReturnedCuir(result.cuir, {
        receiptNumber: result.nroRecElectronica,
      });
      if (!cuirValidation.valid) {
        logger.error('[issuePrescription] Farmalink returned invalid CUIR format', {
          prescriptionId: input.prescriptionId,
          reason: cuirValidation.reason,
        });
        return {
          ok: false,
          error: {
            code: 'farmalink_cuir_format_invalid',
            details: describeFarmalinkCuirError(cuirValidation.reason),
          },
        };
      }
      validatedFarmalinkCuir = cuirValidation.normalized;
    }

    return {
      ok: true,
      registration: {
        attemptId,
        vendorName: 'farmalink',
        genericMode: request.altaRecetaElectRq.recElectronica.detalleRecElectronica.item[0]?.generico ?? 'S',
        vendorId: result.nroRecElectronica,
        ...(validatedFarmalinkCuir ? { farmalinkCuir: validatedFarmalinkCuir } : {}),
        affiliateCredential: request.altaRecetaElectRq.recElectronica.afiliado.credencial,
        affiliateCuil: String(request.altaRecetaElectRq.recElectronica.afiliado.cuil),
        result,
        externalPrescription: {
          provider: 'farmalink',
          number: result.nroRecElectronica,
          ...(validatedFarmalinkCuir ? { cuir: validatedFarmalinkCuir } : {}),
          displayLabel: 'RECETA FARMALINK',
          legend: 'Número de receta para validación online en farmacia',
        },
      },
    };
  } catch (error) {
    // Even an HTTP rejection may be ambiguous at the vendor boundary.
    // This state never releases the claim for automatic retransmission.
    await recordFarmalinkIssue(input.supabase, input.prescriptionId, attemptId, input.actorUserId, 'unknown');
    logger.error('[issuePrescription] Farmalink AltaReceta outcome unknown; retry blocked', {
      prescriptionId: input.prescriptionId,
      name: error instanceof Error ? error.name : undefined,
    });
    return { ok: false, error: { code: 'farmalink_pending_reconciliation' } };
  }
}

async function resolveProfileName(
  supabase: SupabaseClient,
  userId: string,
  prefix: string,
): Promise<string> {
  const { data } = await supabase
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', userId)
    .single();
  if (!data) return prefix === 'Dr.' ? 'Médico' : 'Paciente';
  return `${prefix} ${data.first_name ?? ''} ${data.last_name ?? ''}`.trim() || prefix;
}

export async function issuePrescription(
  supabase: SupabaseClient,
  prescriptionId: string,
  userId: string,
  runtimeEnv?: Record<string, unknown>,
): Promise<Result> {
  // 1. Resolve and validate doctor
  const { data: doctor } = await supabase
    .from('doctors')
    .select('id, care_country, license_number, license_type, uf_brazil, rqe_number, cpf, specialty, refeps_id, enrollment_entity, enrollment_jurisdiction, professional_address, signature_image_url, stamp_image_url, signature_url, stamp_url, care_guide_template, dni, cuil, gender, official_birth_date, official_cuil, official_gender')
    .eq('user_id', userId)
    .maybeSingle();

  if (!doctor) return fail({ code: 'doctor_not_found' });
  if (!doctor.license_number) return fail({ code: 'missing_license_number' });
  if (!doctor.professional_address?.trim()) return fail({ code: 'missing_professional_address' });

  const normalizedDoctorCountry = doctor.care_country?.trim().toUpperCase() || null;
  const normalizedLicenseType = doctor.license_type?.trim().toUpperCase() || null;
  if (
    (normalizedDoctorCountry === 'AR' && (normalizedLicenseType === 'CRM' || Boolean(doctor.uf_brazil?.trim())))
    || (normalizedDoctorCountry === 'BR' && (normalizedLicenseType === 'MN' || normalizedLicenseType === 'MP'))
  ) {
    return fail({ code: 'doctor_country_mismatch' });
  }

  if (doctor.care_country === 'BR' || doctor.license_type === 'CRM') {
    const doctorCpf = String(doctor.cpf ?? '').replace(/\D/g, '');
    if (!validCpf(doctorCpf)) return fail({ code: 'br_doctor_cpf_required' });
    if (doctor.license_type !== 'CRM' || !/^[A-Z]{2}$/.test(doctor.uf_brazil ?? '')) {
      return fail({ code: 'br_cfm_license_required' });
    }
    const { data: cfmLicenses, error: cfmError } = await supabase
      .from('doctor_licenses')
      .select('license_number, uf_brazil, status, cfm_validation_status, cfm_evidence_path, cfm_review_notes, cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at')
      .eq('doctor_id', doctor.id)
      .eq('license_type', 'CRM')
      .eq('status', 'active')
      .eq('cfm_validation_status', 'valid')
      .limit(20);
    if (cfmError) return fail({ code: 'br_cfm_license_required' });
    const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '');
    const cfmVerified = cfmLicenses?.some(license =>
      digits(license.license_number) === digits(doctor.license_number)
      && license.uf_brazil?.toUpperCase() === doctor.uf_brazil?.toUpperCase()
      && Boolean(license.cfm_evidence_path?.trim())
      && (license.cfm_review_notes?.trim().length ?? 0) >= 10
      && Boolean(license.cfm_reviewed_by && license.cfm_reviewed_at && license.cfm_last_checked_at)
    );
    if (!cfmVerified) return fail({ code: 'br_cfm_license_required' });
  }

  // 2. Get and validate prescription
  const { data: rx } = await supabase
    .from('prescriptions')
    .select('id, doctor_id, patient_id, status, clinical_data, cuir, country_code, prescription_model_br')
    .eq('id', prescriptionId)
    .single();

  if (!rx) return fail({ code: 'prescription_not_found' });
  if (rx.doctor_id !== doctor.id) return fail({ code: 'not_your_prescription' });
  if (rx.cuir || rx.status !== 'draft') return fail({ code: 'already_issued' });

  // Explicit country must be set by the actual clinical encounter. Never
  // silently infer Argentina from an unknown doctor/patient/prescription.
  const prescriptionCountry: string | null = rx.country_code ?? null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('sss_validation_status')
    .eq('user_id', userId)
    .single();

  // REFEPS is an Argentine registry. Brazilian care/CRM credentials are
  // validated under CFM and must not be rejected for lacking an Argentine ID.
  const isBrazilianCfmPrescriber = doctor.care_country === 'BR'
    || (doctor.license_type === 'CRM' && Boolean(doctor.uf_brazil));
  if (prescriptionCountry === 'AR' && !isBrazilianCfmPrescriber) {
    if (!doctor.refeps_id) return fail({ code: 'missing_refeps_id' });
    if (isDemoCredentialValue(doctor.refeps_id)) return fail({ code: 'invalid_demo_refeps' });
    if (!canIssueWithPrescriberValidationStatus(
      profile?.sss_validation_status as PrescriberValidationStatus | null | undefined,
    )) {
      return fail({ code: 'prescriber_validation_required' });
    }
  }

  // 3. Get the clinical chart and, when this doctor declared the identity,
  // resolve CPF/DNI and demographics from the backend-only private identity table.
  const { data: patientRecord } = await supabase
    .from('patients')
    .select('user_id, care_country, dni, cuil, cpf, cns, address, birth_date, gender, insurance_info, identity_status, official_full_name, official_cuil, official_birth_date, official_gender, puco_coverage_name, puco_coverage_code')
    .eq('id', rx.patient_id)
    .single();

  if (!patientRecord) return fail({ code: 'patient_not_found' });

  const { data: privateIdentity, error: privateIdentityError } = await supabase
    .from('patient_private_identities')
    .select('full_name, document_type, document_number, birth_date, gender, consent_at, consent_scope')
    .eq('patient_id', rx.patient_id)
    .eq('doctor_id', doctor.id)
    .maybeSingle();

  if (privateIdentityError) {
    logger.error('[issuePrescription] Private patient identity lookup failed', {
      prescriptionId,
      doctorId: doctor.id,
    });
    return fail({ code: 'patient_identity_lookup_failed' });
  }

  if (privateIdentity && (
    !privateIdentity.consent_at
    || privateIdentity.consent_scope !== 'prescription_issuance_and_delivery'
  )) {
    return fail({ code: 'patient_identity_consent_required' });
  }

  const patient = {
    ...patientRecord,
    ...resolvePrivatePatientIdentityFields(
      patientRecord,
      privateIdentity as PrivatePatientIdentity | null,
    ),
  };
  if (rx.country_code === 'BR' && !validCpf(String(patient.cpf ?? '').replace(/\D/g, ''))) {
    return fail({ code: 'br_patient_cpf_required' });
  }

  const doctorCountry = resolveDoctorCanonicalCountry({
    careCountry: doctor.care_country,
    licenseType: doctor.license_type,
    ufBrazil: doctor.uf_brazil,
  });
  
  const farmalinkEnabled = isFarmalinkEnabled(runtimeEnv);
  const allowBrazilInternalPades = runtimeEnv?.BR_ALLOW_INTERNAL_PADES_ISSUANCE === 'true';
  const requireExternalAc = runtimeEnv?.FARMALINK_REQUIRE_EXTERNAL_AC !== 'false';
  const issuanceGate = checkDirectPrescriptionIssuance({
    prescriptionCountry,
    doctorCountry,
    patientCountry: patient.care_country,
    farmalinkGovernanceEnabled: prescriptionCountry !== 'AR' || farmalinkEnabled,
    allowBrazilInternalPades,
  });
  if ('code' in issuanceGate) return fail({ code: issuanceGate.code });

  // Provider routing is canonical and independent from browser locale or mutable UI input.
  // The BR route points to the separate Memed mobile module; the generic BR PDF
  // remains an internal document and never masquerades as a provider issuance.
  const providerRoute = resolvePrescriptionProviderRoute(
    doctorCountry, prescriptionCountry, patient.care_country,
  );
  if (!providerRoute) return fail({ code: 'prescription_country_mismatch' });

  // Both local issuers must embed the owned originals before any provider side effects.
  let visualAssets: LoadedDoctorVisualAssets;
  try {
    const storageOrigin = resolvePublicSupabaseEnv(runtimeEnv).publicSupabaseUrl;
    visualAssets = await loadDoctorVisualAssets({
      adminStorage: supabase.storage,
      storageOrigin,
      userId,
      doctorId: String(doctor.id),
      signatureUrl: doctor.signature_image_url || doctor.signature_url,
      stampUrl: doctor.stamp_image_url || doctor.stamp_url,
      requireSignature: true,
      requireStamp: true,
    });
  } catch (assetError) {
    const code = assetError instanceof Error ? assetError.message : 'doctor_signature_asset_unavailable';
    if (
      code === 'missing_doctor_signature' ||
      code === 'missing_doctor_stamp' ||
      code === 'doctor_signature_asset_unavailable' ||
      code === 'doctor_stamp_asset_unavailable'
    ) {
      return fail({ code });
    }
    return fail({ code: 'doctor_signature_asset_unavailable' });
  }

  if (prescriptionCountry === 'AR' && !await hasOfficialLicenseEvidence(supabase, doctor.id)) {
    return fail({ code: 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED' });
  }

  // 4. Parse clinical data
  const clinicalData = rx.clinical_data as ClinicalData;
  const externalPatient = clinicalData?.external_patient;
  
  const { data: dispatch } = await supabase
    .from('pharmacy_dispatch_requests')
    .select('id, kiosk_id, pharmacy_id, patient_dni, patient_cpf, patient_phone, patient_gender_code, identity_status, official_full_name, official_cuil, official_birth_date, official_gender, puco_coverage_name, puco_coverage_code')
    .eq('patient_id', rx.patient_id)
    .eq('assigned_doctor_id', doctor.id)
    .eq('care_country', issuanceGate.country)
    .eq('status', 'completed')
    .not('patient_phone', 'is', null)
    .limit(1)
    .maybeSingle();
  const dispatchIdentity = prescriptionCountry === 'BR' ? dispatch?.patient_cpf : dispatch?.patient_dni;
  const hasPatientId = patient.dni
    || patient.cuil
    || (patient as { cpf?: string }).cpf
    || (patient as { ci?: string }).ci
    || externalPatient?.dni
    || externalPatient?.cuil
    || (externalPatient as { cpf?: string })?.cpf
    || (externalPatient as { ci?: string })?.ci
    || dispatchIdentity;

  if (!hasPatientId) {
    return fail({ code: 'missing_patient_identification' });
  }

  const patientAddress = resolvePatientAddressForPrescription({
    patientAddress: patient.address,
    externalPatientAddress: externalPatient?.address,
    hasPrivateIdentity: Boolean(privateIdentity),
    dispatch,
  });

  // 5. Resolve names
  const dispatchIdentityRow = dispatch as typeof dispatch & {
    identity_status?: string | null; official_full_name?: string | null; official_cuil?: string | null;
    official_birth_date?: string | null; official_gender?: string | null; puco_coverage_name?: string | null;
    patient_gender_code?: 'F' | 'M' | 'X' | null;
  };
  const storedIdentity = patient as typeof patient & {
    identity_status?: string | null; official_full_name?: string | null; official_cuil?: string | null;
    official_birth_date?: string | null; official_gender?: string | null; puco_coverage_name?: string | null;
  };
  let identitySource: 'declared' | 'msal_bus_renaper' = 'declared';
  let officialIdentity: { fullName?: string | null; cuil?: string | null; birthDate?: string | null; gender?: string | null; pucoCoverage?: string | null } | null = null;
  if (prescriptionCountry === 'AR') {
    const verified = storedIdentity.identity_status === 'verified_renaper' ? storedIdentity
      : dispatchIdentityRow?.identity_status === 'verified_renaper' ? dispatchIdentityRow : null;
    if (verified) {
      identitySource = 'msal_bus_renaper';
      officialIdentity = { fullName: verified.official_full_name, cuil: verified.official_cuil,
        birthDate: verified.official_birth_date, gender: verified.official_gender, pucoCoverage: verified.puco_coverage_name };
    } else {
      const dni = String(patient.dni ?? dispatchIdentityRow?.patient_dni ?? externalPatient?.dni ?? '').replace(/\D/g, '');
      const gender = String(patient.gender ?? externalPatient?.gender ?? '').toUpperCase();
      const sex = gender === 'F' || gender === 'FEMALE' ? 'F' : gender === 'M' || gender === 'MALE' ? 'M'
        : gender === 'X' || gender === 'OTHER' ? 'X' : dispatchIdentityRow?.patient_gender_code ?? null;
      if (dni.length >= 6 && dni.length <= 10 && sex) {
        const resolved = await fetchAndPersistOfficialIdentity({
          supabase, dni, sexId: sex === 'F' ? 1 : sex === 'M' ? 2 : 3, patientId: rx.patient_id,
          dispatchRequestId: dispatch?.id, userId: patient.user_id,
          declaredName: privateIdentity?.full_name ?? externalPatient?.name ?? undefined, runtimeEnv, timeoutMs: 3500,
        }).catch(() => null);
        if (resolved?.identityStatus === 'verified_renaper') {
          identitySource = 'msal_bus_renaper';
          officialIdentity = { fullName: resolved.officialFullName, cuil: resolved.cuil, birthDate: resolved.birthDate,
            gender: resolved.gender, pucoCoverage: resolved.pucoCoverageName };
        }
      }
    }
  }
  const patientName = officialIdentity?.fullName || privateIdentity?.full_name?.trim()
    || externalPatient?.name?.trim()
    || (patient.user_id ? await resolveProfileName(supabase, patient.user_id, '') : 'Paciente');
  const effectivePatient = {
    ...patient, cuil: officialIdentity?.cuil ?? patient.cuil,
    birth_date: officialIdentity?.birthDate ?? patient.birth_date,
    gender: officialIdentity?.gender === 'F' ? 'female' : officialIdentity?.gender === 'M' ? 'male'
      : officialIdentity?.gender === 'X' ? 'other' : patient.gender,
  };
  const doctorName = await resolveProfileName(supabase, userId, 'Dr.');

  const item = clinicalData?.items?.[0];
  if (!item?.generic_name) return fail({ code: 'no_medication' });

  const medicationName = item.generic_name;
  const substanceCategory = getSubstanceCategory(medicationName);
  const databaseDrugCategory = mapDrugCategoryForDatabase(substanceCategory);
  const isControlledSubstance = requiresStrictPrescriptionValidation(medicationName);
  if (prescriptionCountry === 'BR' && (
    isControlledSubstance || (rx.prescription_model_br && rx.prescription_model_br !== 'simples')
  )) {
    return fail({ code: 'br_special_prescription_provider_required' });
  }
  const validityDays = getValidityPeriodDays(medicationName);
  const issuedAtDate = new Date();
  const now = issuedAtDate.toISOString();
  const expiresAt = addDays(issuedAtDate, validityDays).toISOString();
  const controlledSemaphoreReasons = buildControlledSemaphoreReasons(
    medicationName,
    substanceCategory,
    validityDays,
  );

  // PAdES digital signature preflight: mandatory for BR internal fallback,
  // optional for AR (which uses attributable electronic_verified signature).
  let activeSigningCertificate: Awaited<ReturnType<typeof getActiveCertificate>> = null;
  let signingCredentials: Awaited<ReturnType<typeof loadSigningCredentials>> | null = null;
  try {
    const candidateCert = await getActiveCertificate(supabase, doctor.id);
    if (
      candidateCert &&
      hasEligibleProfessionalPadesCertificate(
        candidateCert,
        Date.now(),
        prescriptionCountry !== 'AR' || requireExternalAc,
      )
    ) {
      const creds = await loadSigningCredentials(supabase, doctor.id, candidateCert.certFingerprint);
      await import('./pdf-signer.service');
      activeSigningCertificate = candidateCert;
      signingCredentials = creds;
    }
  } catch (error) {
    logger.warn('[issuePrescription] Digital signing preflight unavailable', {
      prescriptionId,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
  }
  if (prescriptionCountry === 'BR' && (!activeSigningCertificate || !signingCredentials)) {
    return fail({ code: 'digital_signature_required' });
  }

  const dispensationOrder = {
    prescription_id: prescriptionId,
    patient_id: rx.patient_id,
    doctor_id: rx.doctor_id,
    prescription_type: 'standard',
    medication: medicationName,
    formulation: item.presentation || item.dosage || 'No especificada',
    quantity_units: item.quantity ?? 1,
    duration_days: validityDays,
    dispense_window_start: now.split('T')[0],
    dispense_window_end: expiresAt.split('T')[0],
    clinical_semaphore: isControlledSubstance ? 'yellow' : 'green',
    semaphore_reasons: controlledSemaphoreReasons,
    requires_clarification: false,
    internal_notes: isControlledSubstance
      ? `Medicacion controlada (${substanceCategory}). Requiere validacion farmaceutica especifica.`
      : null,
    drug_category: databaseDrugCategory,
    is_controlled_substance: isControlledSubstance,
    controlled_substance_list: isControlledSubstance ? substanceCategory : null,
  };

  let arPdfSnapshotInput: PrescriptionPdfInput | undefined;
  let internalRctaRegistrationId: string | null = null;
  if (prescriptionCountry === 'AR') {
    const internalCuir = await rctaService.registerPrescription(
      doctor.license_number,
      effectivePatient.dni || patient.dni || 'unknown',
      medicationName,
      {
        jurisdiction: doctor.enrollment_jurisdiction ?? undefined,
        groupId: prescriptionId,
        expendioType: '02',
      },
    );
    if (!isCanonicalCuir(internalCuir.cuir, { requiredPlatformId: RENAPDIS_PLATFORM_ID })) {
      return fail({ code: 'missing_cuir' });
    }
    internalRctaRegistrationId = internalCuir.registrationId;
    arPdfSnapshotInput = {
      prescriptionId,
      existingCuir: internalCuir.cuir,
      medication: {
        genericName: medicationName,
        commercialName: item.commercial_name,
        dosage: item.dosage ?? '',
        presentation: item.presentation ?? '',
        quantity: item.quantity ?? 1,
        instructions: item.instructions ?? '',
      },
      diagnosis: clinicalData.diagnosis ?? '',
      notes: [
        clinicalData.notes,
        identitySource === 'msal_bus_renaper' ? 'Filiación contrastada con RENAPER / PUCO.' : null,
      ].filter(Boolean).join('\n') || undefined,
      patient: {
        name: patientName,
        dni: patient.dni ?? externalPatient?.dni ?? (patient as { ci?: string }).ci ?? (externalPatient as { ci?: string })?.ci ?? undefined,
        cuil: officialIdentity?.cuil ?? effectivePatient.cuil ?? externalPatient?.cuil ?? undefined,
        dateOfBirth: effectivePatient.birth_date ?? externalPatient?.birth_date ?? undefined,
        sex: effectivePatient.gender ?? externalPatient?.gender ?? undefined,
        insurancePlan: officialIdentity?.pucoCoverage ?? resolveInsurancePlan(patient.insurance_info),
        address: patientAddress,
      },
      prescriber: {
        name: doctorName,
        license: doctor.license_number,
        licenseJurisdiction: doctor.enrollment_jurisdiction ?? undefined,
        licenseEntity: doctor.enrollment_entity ?? undefined,
        refeps: doctor.refeps_id ?? undefined,
        specialty: doctor.specialty ?? undefined,
        professionalAddress: doctor.professional_address ?? undefined,
        signatureImageUrl: visualAssets.signaturePath,
        stampImageUrl: visualAssets.stampPath,
      },
      issuedAt: now,
      expiresAt,
      careGuide: {
        tips: clinicalData.care_guide_tips,
        forgotten: clinicalData.care_guide_forgotten,
        warnings: clinicalData.care_guide_warnings,
        lifestyle: clinicalData.care_guide_lifestyle,
      },
      template: doctor.care_guide_template ?? 'neutral',
    };
  }

  let externalRegistration: FarmalinkRegistration | undefined;
  if (providerRoute.provider === 'farmalink') {
    const farmalinkRegistration = await registerFarmalinkIfEnabled({
      enabled: farmalinkEnabled,
      supabase,
      prescriptionId,
      actorUserId: userId,
      clinicalData,
      doctor,
      doctorName,
      item,
      patient: effectivePatient,
      patientName,
      now,
      expiresAt,
      runtimeEnv,
      pdfInput: arPdfSnapshotInput,
      visualHashes: { signatureSha256: visualAssets.signatureSha256, stampSha256: visualAssets.stampSha256 },
      registrationId: internalRctaRegistrationId,
      dispensationOrder,
    });
    if (farmalinkRegistration.ok === false) return fail(farmalinkRegistration.error);
    if (farmalinkEnabled && !farmalinkRegistration.registration) {
      return fail({ code: 'farmalink_registration_required' });
    }
    externalRegistration = farmalinkRegistration.registration ?? undefined;
  }

  const farmalinkDispatch = resolveFarmalinkDispatchState(prescriptionCountry, externalRegistration);
  const vendorName =
    externalRegistration?.vendorName ??
    (prescriptionCountry === 'AR' ? 'autamedica_renapdis' : 'autamedica_br_pades');
  const vendorId =
    externalRegistration?.vendorId ??
    (prescriptionCountry === 'AR' && arPdfSnapshotInput?.existingCuir
      ? arPdfSnapshotInput.existingCuir
      : `BR-AUTA-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);

  // 6. Generate artifacts (PDF + QR + CUIR)
  let artifacts: PrescriptionArtifacts;
  let arRenderInput: PrescriptionPdfInput | undefined;
  try {
    if (prescriptionCountry === 'BR') {
      const validationCode = vendorId;
      const verificationUrl = buildCanonicalVerifyUrl(validationCode);
      const brPdf = generateBrazilPrescriptionPdf({
        prescriptionId,
        model: 'simples',
        patient: {
          name: patientName,
          cpf: String(patient.cpf).replace(/\D/g, ''),
          cns: (patient as { cns?: string }).cns,
          birthDate: patient.birth_date || externalPatient?.birth_date,
          address: patientAddress,
        },
        prescriber: {
          name: doctorName,
          crm: doctor.license_number,
          uf: doctor.uf_brazil ?? '',
          rqe: (doctor as { rqe_number?: string }).rqe_number || undefined,
          cpf: String(doctor.cpf).replace(/\D/g, ''),
          specialty: doctor.specialty || undefined,
          address: doctor.professional_address || undefined,
          signatureBytes: visualAssets.signatureBytes,
          stampBytes: visualAssets.stampBytes,
        },
        medications: [{
          genericName: medicationName,
          commercialName: item.commercial_name,
          registroAnvisa: (item as ClinicalItem & { registro_anvisa?: string }).registro_anvisa,
          dosage: item.dosage || '',
          presentation: item.presentation || '',
          quantity: item.quantity || 1,
          instructions: item.instructions || '',
        }],
        diagnosis: clinicalData.diagnosis || '',
        notes: clinicalData.notes,
        issuedAt: now,
        expiresAt,
        verificationUrl,
      });
      artifacts = {
        cuir: validationCode,
        pdfBuffer: brPdf,
        pdfFilename: `Receita_Digital_${doctor.license_number}_${validationCode.slice(-6)}.pdf`,
        qrDataUrl: '',
        qrContent: verificationUrl,
      };
    } else {
      arRenderInput = {
        prescriptionId,
        existingCuir: arPdfSnapshotInput?.existingCuir,
        externalPrescription: externalRegistration?.externalPrescription,
        medication: {
          genericName: medicationName,
          // Farmalink S (generic-only) must not display a commercial brand.
          commercialName: externalRegistration?.genericMode === 'S' ? undefined : item.commercial_name,
          dosage: item.dosage ?? '',
          presentation: item.presentation ?? '',
          quantity: item.quantity ?? 1,
          instructions: item.instructions ?? '',
        },
        diagnosis: clinicalData.diagnosis ?? '',
        notes: [
          clinicalData.notes,
          identitySource === 'msal_bus_renaper' ? 'Filiación contrastada con RENAPER / PUCO.' : null,
        ].filter(Boolean).join('\n') || undefined,
        patient: {
          name: patientName,
          dni: patient.dni ?? externalPatient?.dni ?? (patient as { ci?: string }).ci ?? (externalPatient as { ci?: string })?.ci ?? undefined,
          // Never mix locally modified data with the CUIL accepted by Farmalink.
          cuil: externalRegistration?.affiliateCuil ?? officialIdentity?.cuil ?? effectivePatient.cuil ?? externalPatient?.cuil ?? undefined,
          dateOfBirth: effectivePatient.birth_date ?? externalPatient?.birth_date ?? undefined,
          sex: effectivePatient.gender ?? externalPatient?.gender ?? undefined,
          insurancePlan: externalRegistration?.affiliateCredential.plan ?? officialIdentity?.pucoCoverage ?? resolveInsurancePlan(patient.insurance_info),
          affiliateCredential: externalRegistration?.affiliateCredential.pan,
          insuranceEntityCode: externalRegistration?.affiliateCredential.codEntidad,
          address: patientAddress,
        },
        prescriber: {
          name: doctorName,
          license: doctor.license_number,
          licenseJurisdiction: doctor.enrollment_jurisdiction ?? (prescriptionCountry === 'UY' ? 'Uruguay' : undefined),
          licenseEntity: doctor.enrollment_entity ?? (prescriptionCountry === 'UY' ? 'MSP' : undefined),
          refeps: doctor.refeps_id ?? undefined,
          specialty: doctor.specialty ?? undefined,
          professionalAddress: doctor.professional_address ?? undefined,
          signatureImageUrl: doctor.signature_image_url ?? undefined,
          stampImageUrl: doctor.stamp_image_url ?? undefined,
          signatureBytes: visualAssets.signatureBytes,
          stampBytes: visualAssets.stampBytes,
        },
        issuedAt: now,
        expiresAt,
        requireVisualSignatureAssets: true,
        signatureMethodLabel: signingCredentials ? 'FIRMA DIGITAL' : 'FIRMA ELECTRÓNICA ATRIBUTIVA',
        careGuide: {
          tips: clinicalData.care_guide_tips,
          forgotten: clinicalData.care_guide_forgotten,
          warnings: clinicalData.care_guide_warnings,
          lifestyle: clinicalData.care_guide_lifestyle,
        },
        template: doctor.care_guide_template ?? 'neutral',
      };
      artifacts = await generatePrescriptionPdf(arRenderInput);
      if (
        prescriptionCountry === 'AR' &&
        (!isCanonicalCuir(artifacts.cuir, { requiredPlatformId: RENAPDIS_PLATFORM_ID }) ||
          artifacts.cuir !== arPdfSnapshotInput?.existingCuir ||
          artifacts.qrContent !== buildCanonicalVerifyUrl(artifacts.cuir))
      ) {
        throw new Error('farmalink_canonical_cuir_0268_required');
      }
    }
  } catch (error) {
    logger.error('[issuePrescription] PDF generation failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    const invalidCuirReason = extractFarmalinkCuirInvalidReason(error);
    if (invalidCuirReason) {
      return fail({
        code: 'farmalink_cuir_format_invalid',
        details: describeFarmalinkCuirError(invalidCuirReason),
      });
    }
    if (externalRegistration?.attemptId) return fail({ code: 'farmalink_pending_reconciliation' });
    return fail({ code: 'pdf_generation_failed' });
  }

  // 6b. Apply cryptographic PAdES signature when available; AR uses attributable
  // electronic_verified signature (verified image/stamp hashes + REFEPS/SSS) when
  // personal PAdES is not configured.
  let signatureMethod: 'ac_external' | 'electronic_simple' | 'electronic_verified' = 'electronic_verified';
  const certFingerprint = activeSigningCertificate?.certFingerprint ?? null;
  let finalPdfBuffer: Uint8Array = artifacts.pdfBuffer;

  if (activeSigningCertificate && signingCredentials) {
    try {
      const { signPdfWithP12 } = await import('./pdf-signer.service');
      const signResult = await signPdfWithP12({
        pdfBuffer: artifacts.pdfBuffer,
        p12Buffer: signingCredentials.p12Buffer,
        password: signingCredentials.password,
        signerName: doctorName,
        reason: prescriptionCountry === 'BR'
          ? `Receita médica digital AutaMedica ${artifacts.cuir}`
          : `Receta ${artifacts.cuir} - ${doctorName}`,
        location: prescriptionCountry === 'BR'
          ? `CRM/${doctor.uf_brazil}`
          : doctor.enrollment_jurisdiction ?? 'Argentina',
      });
      if (!signResult.signedPdfBuffer?.byteLength) throw new Error('empty_signed_pdf');
      finalPdfBuffer = signResult.signedPdfBuffer;
      signatureMethod =
        activeSigningCertificate.signatureMethod === 'ac_external' ||
        activeSigningCertificate.signatureMethod === 'electronic_simple' ||
        activeSigningCertificate.signatureMethod === 'electronic_verified'
          ? activeSigningCertificate.signatureMethod
          : 'electronic_verified';

    } catch (signError) {
      if (externalRegistration?.attemptId) {
        logger.error('[issuePrescription] PAdES failed after Farmalink registration', {
          prescriptionId,
          errorName: signError instanceof Error ? signError.name : 'unknown',
        });
        return fail({ code: 'farmalink_pending_reconciliation' });
      }
      if (!arRenderInput) return fail({ code: 'digital_signature_failed' });
      // Preserve AR's attributable fallback without displaying a failed digital signature.
      try {
        artifacts = await generatePrescriptionPdf({
          ...arRenderInput, existingCuir: artifacts.cuir, signatureMethodLabel: 'FIRMA ELECTRÓNICA ATRIBUTIVA',
        });
        signatureMethod = 'electronic_verified';
        finalPdfBuffer = artifacts.pdfBuffer;
      } catch {
        return fail({ code: 'pdf_generation_failed' });
      }
    }
  } else if (prescriptionCountry === 'BR') {
    return fail({ code: 'digital_signature_required' });
  }

  const signedPdfUrl = prescriptionPdfUrl(prescriptionId);
  const result = await finalizePrescriptionPdf(supabase, finalPdfBuffer, {
    id: prescriptionId,
    actor: userId,
    doctorId: doctor.id,
    patientId: rx.patient_id,
    license: doctor.license_number,
    country: issuanceGate.country,
    clinicalData: rx.clinical_data,
    cuir: artifacts.cuir,
    registrationId: internalRctaRegistrationId ?? artifacts.rctaRegistrationId ?? null,
    issuedAt: now,
    expiresAt,
    vendorName,
    vendorId,
    attemptId: externalRegistration?.attemptId,
    operation: 'initial',
    signatureMethod,
    assets: visualAssets,
    signatureMetadata: {
      certificate_policy: signatureMethod === 'electronic_verified'
        ? 'electronic_attributable_refeps_sss'
        : requireExternalAc || prescriptionCountry === 'BR'
          ? 'external_ac_required' : 'external_ac_not_required_by_governance',
      cert_fingerprint: signatureMethod === 'electronic_verified' ? null : certFingerprint,
      refeps_id: prescriptionCountry === 'AR' ? doctor.refeps_id : null,
      emission_mode: externalRegistration ? 'farmalink_provider_live' : vendorName,
      farmalink_dispatch_status: farmalinkDispatch.status,
      ...(externalRegistration?.farmalinkCuir
        ? { farmalink_cuir: externalRegistration.farmalinkCuir }
        : {}),
      governance_source: 'cloudflare_pages_runtime_env',
      governance_flags: {
        FARMALINK_ENABLED: farmalinkEnabled,
        FARMALINK_REQUIRE_EXTERNAL_AC: requireExternalAc,
        MEMED_RX_ENABLED: runtimeEnv?.MEMED_RX_ENABLED === 'true',
        MEMED_MOBILE_ENABLED: runtimeEnv?.MEMED_MOBILE_ENABLED === 'true',
      },
      version: '2.0',
      identity_source: identitySource,
      identity_status: identitySource === 'msal_bus_renaper' ? 'verified_renaper' : 'unverified',
    },
    order: dispensationOrder,
  });
  if (result !== 'committed') {
    if (externalRegistration?.attemptId) return fail({ code: 'farmalink_pending_reconciliation' });
    return fail({ code: result });
  }

  return {
    ok: true,
    data: {
      id: prescriptionId,
      status: 'active',
      cuir: artifacts.cuir,
      ...(externalRegistration?.farmalinkCuir
        ? { farmalinkCuir: externalRegistration.farmalinkCuir }
        : {}),
      qrContent: artifacts.qrContent,
      signedPdfUrl,
      issuedAt: now,
      expiresAt,
      vendorName,
      vendorId,
      signatureMethod,
      farmalinkDispatchStatus: farmalinkDispatch.status,
      ...(farmalinkDispatch.note ? { farmalinkDispatchNote: farmalinkDispatch.note } : {}),
    },
  };
}

/**
 * Corrections use a new draft linked to the cancelled original.
 * The previous implementation overwrote the stored signed_pdf_url target
 * with a newly generated UNSIGNED PDF and retained the original CUIR.
 */
export async function regenerateIssuedPrescriptionPdf(
  _supabase: SupabaseClient,
  _prescriptionRef: string,
  _userId: string,
): Promise<Result> {
  return fail({ code: 'reissue_requires_verified_signature' });
}

export const __testables = {
  registerFarmalinkIfEnabled,
  resolveFarmalinkArCodes,
  resolveFarmalinkDispatchState,
  buildFarmalinkPrescriptionMapInput,
  canIssueWithPrescriberValidationStatus,
  resolvePatientAddressForPrescription,
  resolvePrivatePatientIdentityFields,
};
