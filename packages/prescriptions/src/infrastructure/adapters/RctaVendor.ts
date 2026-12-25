import type { SupabaseClient } from '@supabase/supabase-js';
import type { IPrescriptionVendor, PrescriptionDraft, CUIR, PrescriptionStatus, VendorIssuanceResult } from '../../domain/ports';
import { generateCanonicalCuir, RENAPDIS_PLATFORM_ID } from '../../domain/cuir';
import { logger } from '@autamedica/shared';

const EXPIRY_DAYS_DEFAULT = 30;
const EXPIRY_DAYS_PSYCHOTROPIC = 10;
const EXPIRY_DAYS_NARCOTIC = 5;

const PSYCHOTROPIC_KEYWORDS = [
  'clonazepam', 'diazepam', 'lorazepam', 'alprazolam', 'midazolam',
  'zolpidem', 'zopiclona', 'pregabalina', 'gabapentina',
  'tramadol', 'codeína', 'codeina',
];

const NARCOTIC_KEYWORDS = [
  'morfina', 'fentanilo', 'fentanyl', 'metadona', 'oxicodona',
  'buprenorfina', 'metilfenidato', 'methylphenidate',
  'lisdexanfetamina', 'lisdexamfetamine', 'anfetamina', 'amphetamine',
];

function computeExpiryDays(items: PrescriptionDraft['items']): number {
  const allNames = items
    .map((i) => `${i.genericName} ${i.commercialName ?? ''}`.toLowerCase())
    .join(' ');

  if (NARCOTIC_KEYWORDS.some((kw) => allNames.includes(kw))) {
    return EXPIRY_DAYS_NARCOTIC;
  }
  if (PSYCHOTROPIC_KEYWORDS.some((kw) => allNames.includes(kw))) {
    return EXPIRY_DAYS_PSYCHOTROPIC;
  }
  return EXPIRY_DAYS_DEFAULT;
}

async function generateCuir(prescription: PrescriptionDraft, issuedAtIso: string): Promise<CUIR> {
  const firstItemIfa = prescription.items[0]?.genericName ?? 'unknown';
  const nonce = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
  const groupSeed = [
    prescription.prescriber.doctorId,
    prescription.patient.patientId,
    firstItemIfa,
    issuedAtIso,
    nonce,
  ].join(':');

  return generateCanonicalCuir({
    groupSeed,
    jurisdiction: prescription.prescriber.matriculaProvince ?? prescription.prescriber.matriculaType,
    platformId: RENAPDIS_PLATFORM_ID,
    prescriptionType: '01',
    expendioType: '02',
    itemNumber: '01',
  });
}

export class RctaVendorAdapter implements IPrescriptionVendor {
  constructor(private readonly supabase: SupabaseClient) {}

  async submit(prescription: PrescriptionDraft): Promise<VendorIssuanceResult> {
    try {
      const now = new Date();
      const issuedAt = now.toISOString();
      const cuir = await generateCuir(prescription, issuedAt);
      const expiryDays = computeExpiryDays(prescription.items);
      const expiresAt = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000);

      const vendorPrescriptionId = `AR-RCTA-${cuir}`;
      const qrCodeContent = `https://www.autamedica.com/verify/${cuir}`;

      logger.info(
        `[RctaVendor] Prescription issued — cuir=${cuir} patient=${prescription.patient.cuil} ` +
        `expiry=${expiryDays}d vendor=${vendorPrescriptionId}`
      );

      return {
        cuir,
        vendorPrescriptionId,
        qrCodeContent,
        signedPdfUrl: undefined,
        issuedAt,
        expiresAt: expiresAt.toISOString(),
      };
    } catch (error) {
      logger.error('[RctaVendor] Failed to submit prescription', error);
      throw error;
    }
  }

  async cancel(cuir: CUIR, reason: string): Promise<boolean> {
    try {
      const { data: prescription, error: findError } = await this.supabase
        .from('prescriptions')
        .select('id, status')
        .eq('cuir', cuir)
        .maybeSingle();

      if (findError) {
        logger.error(`[RctaVendor] Failed to find prescription for cancellation: ${cuir}`, findError);
        throw findError;
      }

      if (!prescription) {
        logger.warn(`[RctaVendor] Prescription not found for cancellation: ${cuir}`);
        return false;
      }

      const { error: updateError } = await this.supabase
        .from('prescriptions')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('cuir', cuir);

      if (updateError) {
        logger.error(`[RctaVendor] Failed to cancel prescription: ${cuir}`, updateError);
        throw updateError;
      }

      const { error: auditError } = await this.supabase
        .from('prescription_audit_events')
        .insert({
          prescription_id: prescription.id,
          event_type: 'cancelled',
          user_id: 'system',
          metadata: { reason, cuir, cancelled_at: new Date().toISOString() },
        });

      if (auditError) {
        logger.error(`[RctaVendor] Failed to log cancellation audit event for ${cuir}`, auditError);
      }

      logger.info(`[RctaVendor] Prescription cancelled — cuir=${cuir} reason="${reason}"`);
      return true;
    } catch (error) {
      logger.error(`[RctaVendor] cancel failed for ${cuir}`, error);
      throw error;
    }
  }

  async checkStatus(cuir: CUIR): Promise<PrescriptionStatus> {
    try {
      const { data, error } = await this.supabase
        .from('prescriptions')
        .select('status')
        .eq('cuir', cuir)
        .maybeSingle();

      if (error) {
        logger.error(`[RctaVendor] Failed to check status for ${cuir}`, error);
        throw error;
      }

      if (!data) {
        logger.warn(`[RctaVendor] Prescription not found: ${cuir}`);
        return 'expired';
      }

      logger.info(`[RctaVendor] Status check — cuir=${cuir} status=${data.status}`);
      return data.status as PrescriptionStatus;
    } catch (error) {
      logger.error(`[RctaVendor] checkStatus failed for ${cuir}`, error);
      throw error;
    }
  }
}
