import {
  RENAPDIS_PLATFORM_ID,
  RENAPDIS_REPOSITORY_DEFAULT,
  classifyCuirForRead,
  generateCanonicalCuir,
  isCanonicalCuir,
} from '@autamedica/prescriptions';
import { getRuntimeEnvValue } from '@/lib/runtime-env';

export interface RCTARegistrationResult {
  cuir: string;
  registrationId: string;
  timestamp: string;
  evidenceHash: string;
}

export interface RCTAExtraOptions {
  jurisdiction?: string;
  prescriptionType?: string; // Default: '01' (medicamento)
  expendioType?: string;     // Default: '02' (bajo receta común)
  groupId?: string;          // Para los 25 caracteres del grupo
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * RCTA (Registro Central de Trazabilidad de Actos) Service
 * Encapsulates canonical ReNaPDiS 0268 CUIR generation & verification
 * using the shared domain implementation from @autamedica/prescriptions.
 * As per Ley 27.553 & Disposición 1/2025, all AR prescriptions use a single 41-digit numeric CUIR.
 */
export class RCTAService {
  private static readonly PLATFORM_DEFAULT = RENAPDIS_PLATFORM_ID; // ID ReNaPDiS de AutaMedica (0268)
  private static readonly REPOSITORY_DEFAULT = RENAPDIS_REPOSITORY_DEFAULT; // Código interno de repositorio RCTA (0042)

  /**
   * Registers a clinical act (prescription) and generates a strictly compliant
   * 41-digit numeric CUIR carrying AutaMedica platform ID 0268.
   */
  async registerPrescription(
    doctorId: string,
    patientId: string,
    medicationIFA: string,
    options?: RCTAExtraOptions
  ): Promise<RCTARegistrationResult> {
    const timestamp = new Date().toISOString();

    const configuredPlatform =
      getRuntimeEnvValue('RENAPDIS_PLATFORM_CODE') ??
      getRuntimeEnvValue('FARMALINK_RENAPDIS_PLATFORM_CODE');

    const trimmedPlatform = configuredPlatform?.trim();
    if (trimmedPlatform) {
      if (!/^\d{1,4}$/.test(trimmedPlatform) || trimmedPlatform.padStart(4, '0') !== RCTAService.PLATFORM_DEFAULT) {
        throw new Error(`renapdis_invalid_platform_code:${configuredPlatform}`);
      }
    }

    const repositoryId =
      getRuntimeEnvValue('RENAPDIS_REPOSITORY_CODE') ??
      getRuntimeEnvValue('FARMALINK_RENAPDIS_REPOSITORY_CODE') ??
      RCTAService.REPOSITORY_DEFAULT;

    const seedId = options?.groupId ?? `${doctorId}:${patientId}:${medicationIFA}:${timestamp}:${crypto.randomUUID()}`;

    const cuir = await generateCanonicalCuir({
      groupSeed: seedId,
      jurisdiction: options?.jurisdiction,
      platformId: RCTAService.PLATFORM_DEFAULT,
      repositoryId,
      prescriptionType: options?.prescriptionType ?? '01',
      expendioType: options?.expendioType ?? '02',
      itemNumber: '01',
    });

    if (!isCanonicalCuir(cuir, { requiredPlatformId: RCTAService.PLATFORM_DEFAULT })) {
      throw new Error(`renapdis_invalid_cuir_format:${cuir}`);
    }

    const nonce = crypto.randomUUID();
    const evidenceHash = await sha256Hex(`${cuir}${timestamp}${nonce}`);

    return {
      cuir,
      registrationId: `AR-RCTA-${cuir}`,
      timestamp,
      evidenceHash,
    };
  }

  /**
   * Validates a CUIR against the shared ReNaPDiS 0268 canonical specification.
   * Pass `allowHistoricalRead: true` to recognize historical legacy CUIRs in read-only mode.
   */
  async verifyCUIR(
    cuir: string,
    options?: { allowHistoricalRead?: boolean },
  ): Promise<boolean> {
    if (isCanonicalCuir(cuir, { requiredPlatformId: RCTAService.PLATFORM_DEFAULT })) {
      return true;
    }
    if (options?.allowHistoricalRead) {
      const classification = classifyCuirForRead(cuir);
      return classification.kind === 'historical_legacy' && classification.format === 'ar_legacy';
    }
    return false;
  }
}

export const rctaService = new RCTAService();
