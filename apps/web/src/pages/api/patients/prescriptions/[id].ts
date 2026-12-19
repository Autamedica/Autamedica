import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { resolvePatientContext } from '@/lib/patients/api/patient-context';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, forbidden, internalError, jsonOk, notFound, unauthorized } from '@/lib/api-helpers';
import type { PatientPrescriptionDTO } from '@/lib/doctors/types/prescription-core.dto';

import { supportsPatientPdfDownload } from './index';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function hasMemedLink(value: unknown, depth = 0): boolean {
  if (depth > 6 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasMemedLink(item, depth + 1));
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (/(url|link|pdf|document)/i.test(key) && typeof nested === 'string') {
      try {
        const parsed = new URL(nested);
        if (parsed.protocol === 'https:' && /(^|[.])memed[.]com(?:[.]br)?$/i.test(parsed.hostname)) {
          return true;
        }
      } catch {
        // Ignore malformed provider URLs.
      }
    }
    if (nested && typeof nested === 'object' && hasMemedLink(nested, depth + 1)) return true;
  }
  return false;
}

interface ClinicalDataShape {
  medication_name?: string;
  dosage?: string;
  frequency?: string;
  instructions?: string;
  items?: Array<{
    commercialName?: string;
    commercial_name?: string;
    generic_name?: string;
    dosage?: string;
    instructions?: string;
  }>;
  medications?: Array<{
    name?: string;
    dosage?: string;
    frequency?: string;
    instructions?: string;
  }>;
}

interface PrescriptionRow {
  id: string;
  status: string;
  country_code: string | null;
  signature_method: string | null;
  vendor_name: string | null;
  cuir: string | null;
  signed_pdf_url: string | null;
  qr_code_content: string | null;
  clinical_data: unknown;
  doctor_id: string;
  patient_id: string;
  created_at: string;
}

function parseClinicalData(raw: unknown): ClinicalDataShape {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as ClinicalDataShape;
  }
  return {};
}

function mapRowToPatientDTO(row: PrescriptionRow, doctorName: string): PatientPrescriptionDTO {
  const clinical = parseClinicalData(row.clinical_data);
  const primaryMed = clinical.medications?.[0];
  const primaryItem = clinical.items?.[0];
  const isDigitalReady = supportsPatientPdfDownload(row) && Boolean(row.cuir && (row.qr_code_content || row.signed_pdf_url));

  const downloadUrl = supportsPatientPdfDownload(row)
    ? `/api/patients/prescriptions/${encodeURIComponent(row.id)}/pdf`
    : null;

  return {
    id: row.id,
    medicationName:
      asText(clinical.medication_name) ??
      asText(primaryMed?.name) ??
      asText(primaryItem?.commercial_name) ??
      asText(primaryItem?.commercialName) ??
      asText(primaryItem?.generic_name) ??
      'Prescripcion medica',
    dosage: asText(clinical.dosage) ?? asText(primaryMed?.dosage) ?? asText(primaryItem?.dosage) ?? '',
    frequency: asText(clinical.frequency) ?? asText(primaryMed?.frequency) ?? '',
    instructions: asText(clinical.instructions) ?? asText(primaryMed?.instructions) ?? asText(primaryItem?.instructions) ?? '',
    status: row.status,
    cuir: row.cuir,
    signedPdfUrl: downloadUrl,
    prescribedDate: row.created_at,
    expiresAt: null,
    doctorName,
    isDigitalReady,
  };
}

export const GET: APIRoute = async ({ request, params, locals }) => {
  const prescriptionId = params.id;
  if (!prescriptionId) return notFound('prescription_not_found');

  const context = await resolvePatientContext(request, locals);
  if (!context) return unauthorized();

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);

    if (prescriptionId.startsWith('memed-')) {
      const memedRowId = prescriptionId.slice('memed-'.length);
      if (!UUID_REGEX.test(memedRowId)) return badRequest('invalid_prescription_id');

      if (context.careCountry !== 'BR') return forbidden('prescription_country_mismatch');
      const { data: memedRow, error: memedError } = await admin
        .from('memed_prescriptions')
        .select('id, doctor_id, patient_id, memed_id, status, pdf_signature_verified, provider_data, digital_link_data, created_at')
        .eq('id', memedRowId).eq('patient_id', context.patientId)
        .maybeSingle();

      if (memedError) {
        logger.error('[patients/prescriptions/id] memed query failed', memedError);
        return internalError();
      }
      if (!memedRow || memedRow.status === 'deleted') return notFound('prescription_not_found');
      if (memedRow.patient_id !== context.patientId) return notFound('prescription_not_found');

      const provider = asObject(memedRow.provider_data);
      const deliveryEligible = memedRow.pdf_signature_verified === true
        || (provider.provider_reported_signed === true && provider.patient_delivery_eligible === true);
      const hasUrl = hasMemedLink(memedRow.digital_link_data) || hasMemedLink(memedRow.provider_data);
      const patientPdfUrl = deliveryEligible && hasUrl
        ? `/api/patients/prescriptions/${encodeURIComponent(`memed-${memedRow.id}`)}/pdf`
        : null;

      let doctorName = 'Médico';
      if (memedRow.doctor_id) {
        const { data: doctor } = await admin
          .from('doctors')
          .select('id, user_id')
          .eq('id', memedRow.doctor_id)
          .maybeSingle();
        if (doctor?.user_id) {
          const { data: profile } = await admin
            .from('profiles')
            .select('first_name, last_name')
            .eq('user_id', doctor.user_id)
            .maybeSingle();
          if (profile) {
            doctorName = `Dr. ${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim();
          }
        }
      }

      const dto: PatientPrescriptionDTO = {
        id: `memed-${memedRow.id}`,
        medicationName:
          asText(provider.medication_name) ??
          asText(provider.medicationName) ??
          asText(provider.nome) ??
          asText(provider.name) ??
          'Receita digital',
        dosage: asText(provider.dosage) ?? asText(provider.dose) ?? '',
        frequency: asText(provider.frequency) ?? '',
        instructions: asText(provider.instructions) ?? '',
        status: memedRow.status,
        cuir: asText(provider.cuir),
        signedPdfUrl: patientPdfUrl,
        prescribedDate: memedRow.created_at,
        expiresAt: null,
        doctorName,
        isDigitalReady: Boolean(patientPdfUrl),
      };
      return jsonOk(dto);
    }

    if (!UUID_REGEX.test(prescriptionId)) return badRequest('invalid_prescription_id');

    if (!context.careCountry) return notFound('prescription_not_found');
    const { data: row, error: rxError } = await admin
      .from('prescriptions')
      .select('id, status, country_code, signature_method, vendor_name, cuir, signed_pdf_url, qr_code_content, clinical_data, doctor_id, patient_id, created_at')
      .eq('id', prescriptionId).eq('patient_id', context.patientId).eq('country_code', context.careCountry)
      .maybeSingle();

    if (rxError) {
      logger.error('[patients/prescriptions/id] query failed', rxError);
      return internalError();
    }

    if (!row) return notFound('prescription_not_found');
    if (row.patient_id !== context.patientId) return notFound('prescription_not_found');
    if (row.country_code !== context.careCountry) return notFound('prescription_not_found');
    if (row.status === 'draft' && row.vendor_name?.toLowerCase() !== 'memed') {
      return notFound('prescription_not_found');
    }

    const { data: doctor } = await admin
      .from('doctors')
      .select('id, user_id')
      .eq('id', row.doctor_id)
      .maybeSingle();

    let doctorName = 'Medico';
    if (doctor?.user_id) {
      const { data: profile } = await admin
        .from('profiles')
        .select('first_name, last_name')
        .eq('user_id', doctor.user_id)
        .maybeSingle();

      if (profile) {
        doctorName = `Dr. ${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim();
      }
    }

    return jsonOk(mapRowToPatientDTO(row as PrescriptionRow, doctorName));
  } catch (err) {
    logger.error('[patients/prescriptions/id] GET error', err);
    return internalError();
  }
};
