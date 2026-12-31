import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RENAPDIS_PLATFORM_ID, isCanonicalCuir } from '@autamedica/prescriptions';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import {
  OFFICIAL_RENAPDIS_RL_NUMBER,
  buildCanonicalVerifyUrl,
  buildCode128BValues,
} from '../doctors/services/clinical-pdf-pipeline';
import * as certificates from '../doctors/services/certificate-query.service';
import * as pdfSigner from './pdf-signer.service';
import { issuePrescription } from './issue-prescription.service';
import { generatePrescriptionPdf, type PrescriptionPdfInput } from './pdf-prescription.service';
import {
  recoverFarmalinkPrescription,
  type FarmalinkSnapshot,
} from './farmalink.recovery.service';
import { rctaService } from './rcta.service';

// Synthetic valid PNG fixture (no real signatures, stamps, PII, or network access).
const SYNTHETIC_PNG_BYTES = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAHgAAAAeCAIAAABoq03CAAAC4klEQVR4nO2Yz0syQRjHxzdB9FIXzfQf6Ba4BC0ruutuewk6BNUtIgi6FB36A7qFCN28aOwShHiQwkuoRWBkduqYgbc2guygF7OG8umwtLy4uhL0Tsk7n9PM+J3nGT7sD1YbACDKv+fPTx/gf4GKJgQVTQgqmhBUNCGoaEJ0ET0yMtKxoqoqwzAsyzIMs7+/ry8mk8lAIBAOh2dmZjRNM8J7e3sOh+Px8bFXNYTQ0dERz/M8z9vtdn2QyWRcLhf/ye7uLkLo+vpalmVBEKanpzVN67rrGxyQAUwMDw//Pc3lchzH1et1AKjX6xzHnZycFAoFQRCen58B4Pj4OBKJGPnZ2dmtrS1FUbpWs+hlTk5MTGiaBgCZTGZhYcEi+fvpL1oUxcvLS2NaKpUkSZJluVwuG4urq6sYYwBoNpuiKN7e3s7NzXWtZtHLnBwbG6tWqwCAMT4/P7dI/n76i/b5fK1Wy5i2Wi2fz+f3+19eXsx7Dw8PY7EYAAQCgdfXV3M1i17mpKqqXq93ZWXl7OzM4oQDwZdfhgBgs9ne39+7/prNZg8ODqamph4eHorF4pcqY4yNZ3S5XEYILS8v39zcBIPBzc3N7e3trx71d2F233G9SJJUKpWM6cXFhSzLoVDo6upKX2m320tLSwDw9vbGsqy+mMvlNjY2zNUsenUka7Wa0bdWq42OjvZKDgT9RefzeY7jGo0GfL4MT09P0+m0JEn60yOVSi0uLgJAsVhcW1vTdzWbzfHxcXM1i14dyaenJ7/ff3d3BwCVSmVycrJXciCwm69xjHEwGNTHHMdFo9H7+3tBEBwOB8Z4fX1dFEWEULVaZRjG7XZ7PJ54PI4QymazkUhE3+hyuTweT6VSMVfrdW/pjw59zLLszs5OIpGYn593Op1DQ0OKonzbXfwT2ID+TUoE+mVICCqaEFQ0IahoQlDRhKCiCUFFE4KKJgQVTQgqmhBUNCGoaEJQ0YSgognxAe6iy0k3B59dAAAAAElFTkSuQmCC',
    'base64',
  ),
);

const CANONICAL_CUIR = '02680042020102000000000000000000000010101';
const RX_ID = 'bdbfd64b-4280-41b6-bb8c-630b09a0b9a5';
const USER_ID = 'cac6f6b3-dc8a-4f4f-8833-45207e063f65';
const DOCTOR_ID = 'a50aac2f-6090-428f-8377-b9613d5105bb';
const PATIENT_ID = 'd9320a7d-2f02-4cc7-b73e-8d0a4d09142c';
const ATTEMPT_ID = '55bb9df3-e203-42a7-bef4-8a0f9cfb53e2';

const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function makeFarmalinkPdfInput(overrides: Partial<PrescriptionPdfInput> = {}): PrescriptionPdfInput {
  return {
    prescriptionId: RX_ID,
    existingCuir: CANONICAL_CUIR,
    issuedAt: '2026-12-28T10:00:00.000Z',
    expiresAt: '2027-01-27T10:00:00.000Z',
    diagnosis: 'Faringitis aguda sintetica',
    requireVisualSignatureAssets: true,
    signatureMethodLabel: 'FIRMA ELECTRÓNICA ATRIBUTIVA',
    externalPrescription: {
      provider: 'farmalink',
      number: '9600000421228',
      displayLabel: 'RECETA FARMALINK',
      legend: 'Número de receta para validación online en farmacia',
    },
    medication: {
      genericName: 'AMOXICILINA',
      dosage: '500 MG',
      presentation: 'Comprimidos',
      quantity: 1,
      instructions: 'Tomar 1 comprimido cada 8 horas',
    },
    patient: {
      name: 'Paciente Sintetico',
      dni: '30123456',
      cuil: '27301234568',
      dateOfBirth: '1990-06-14',
      sex: 'Femenino',
      affiliateCredential: '20123456786',
      insuranceEntityCode: 7110,
      insurancePlan: 'NO POSEE',
      address: 'Calle Ficticia 123, CABA',
    },
    prescriber: {
      name: 'Dr. Medico Sintetico',
      license: 'MN 123456',
      licenseJurisdiction: 'MN',
      licenseEntity: 'Ministerio de Salud',
      refeps: '54122333444',
      specialty: 'Clinica Medica',
      professionalAddress: 'Consultorio Ficticio 456, CABA',
      signatureBytes: SYNTHETIC_PNG_BYTES,
      stampBytes: SYNTHETIC_PNG_BYTES,
    },
    ...overrides,
  };
}

describe('Farmalink 3/6: CUIR 0268, PDF final ReNaPDiS, QR/barras y firma/sello (offline)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  describe('CUIR 0268 conservation in RCTAService', () => {
    it('always emits a canonical 41-digit 0268 CUIR and accepts explicit 0268/268 env config', async () => {
      const defaultRes = await rctaService.registerPrescription('123456', '30123456', 'AMOXICILINA', {
        jurisdiction: 'CABA',
        groupId: RX_ID,
      });
      expect(defaultRes.cuir.startsWith(RENAPDIS_PLATFORM_ID)).toBe(true);
      expect(isCanonicalCuir(defaultRes.cuir, { requiredPlatformId: RENAPDIS_PLATFORM_ID })).toBe(true);
      expect(await rctaService.verifyCUIR(defaultRes.cuir)).toBe(true);

      primeRuntimeEnv({ RENAPDIS_PLATFORM_CODE: '268' });
      const normalizedRes = await rctaService.registerPrescription('123456', '30123456', 'AMOXICILINA', {
        jurisdiction: 'BUENOS AIRES',
        groupId: RX_ID,
      });
      expect(normalizedRes.cuir.startsWith('0268')).toBe(true);
      expect(isCanonicalCuir(normalizedRes.cuir, { requiredPlatformId: '0268' })).toBe(true);
    });

    it.each(['0182', '182', '9999', '0000'])(
      'fails closed when runtime env attempts to override platform ID to %s instead of 0268',
      async (badPlatform) => {
        primeRuntimeEnv({ RENAPDIS_PLATFORM_CODE: badPlatform });
        await expect(
          rctaService.registerPrescription('123456', '30123456', 'AMOXICILINA', { groupId: RX_ID }),
        ).rejects.toThrow(`renapdis_invalid_platform_code:${badPlatform}`);
      },
    );
  });

  describe('Final Farmalink PDF contract (CUIR 0268, ReNaPDiS legend, QR, Code 128, signature & stamp)', () => {
    it('renders canonical CUIR 0268, ReNaPDiS legend, verify QR, dual Code 128 barcodes, and owned visual signature/stamp', async () => {
      const artifacts = await generatePrescriptionPdf(makeFarmalinkPdfInput());
      const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

      // 1. CUIR 0268 preserved verbatim (never replaced by Farmalink receipt number)
      expect(artifacts.cuir).toBe(CANONICAL_CUIR);
      expect(artifacts.pdfFilename).toBe('farmalink-9600000421228.pdf');
      expect(pdfText.slice(0, 5)).toBe('%PDF-');
      expect(pdfText).toContain(`CUIR: ${CANONICAL_CUIR}`);

      // 2. Canonical verify QR code content and vector geometry
      expect(artifacts.qrContent).toBe(buildCanonicalVerifyUrl(CANONICAL_CUIR));
      expect(pdfText.match(/\bre\b/g)?.length ?? 0).toBeGreaterThan(200);

      // 3. Dual Code 128 barcodes (Farmalink recipe number + PAN, never patient CUIL)
      const receiptCode128 = buildCode128BValues('9600000421228');
      expect(receiptCode128[0]).toBe(104);
      expect(receiptCode128[receiptCode128.length - 1]).toBe(106);
      expect(pdfText).toContain('RECETA FARMALINK');
      expect(pdfText).toContain('RECETA FARMALINK: 9600000421228');
      expect(pdfText).toContain('PAN / CREDENCIAL');
      expect(pdfText).toContain('PAN: 20123456786');
      expect(pdfText).not.toContain('CUIL: 27301234568');

      // 4. ReNaPDiS compliance legend with explicit ID 0268 and MSAL legajo
      expect(pdfText).toContain(
        'Esta prescripción tiene validez de documento público electrónico según Ley 27.553.',
      );
      expect(pdfText).toContain(
        'Esta receta fue creada por un emisor inscripto y validado en el Registro de Recetarios Electrónicos del Ministerio de Salud de la Nación.',
      );
      expect(pdfText).toContain(`ReNaPDiS ID 0268 - ${OFFICIAL_RENAPDIS_RL_NUMBER}.`);

      // 5. Real signature and stamp images embedded, no placeholder, no DEMO credentials
      expect(pdfText).toContain('FIRMA ELECTRÓNICA ATRIBUTIVA');
      expect(pdfText).toContain('/Subtype /Image');
      expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
      expect(pdfText).not.toContain('SELLO PROFESIONAL');
    });

    it('renders single Farmalink barcode cleanly for particular prescriptions without numeric PAN (NO POSEE)', async () => {
      const artifacts = await generatePrescriptionPdf(
        makeFarmalinkPdfInput({
          patient: {
            name: 'Paciente Particular Sintetico',
            dni: '30123456',
            dateOfBirth: '1990-06-14',
            sex: 'Masculino',
            affiliateCredential: 'NO POSEE',
            insurancePlan: 'NO POSEE',
            address: 'Calle Ficticia 123, CABA',
          },
        }),
      );
      const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

      expect(artifacts.cuir).toBe(CANONICAL_CUIR);
      expect(artifacts.qrContent).toBe(buildCanonicalVerifyUrl(CANONICAL_CUIR));
      expect(pdfText).toContain('Nro. afiliado / Credencial: NO POSEE');
      expect(pdfText).toContain('Plan: NO POSEE');
      expect(pdfText).toContain('RECETA FARMALINK: 9600000421228');
      expect(pdfText).toContain('Número de receta para validación online en farmacia');
      expect(pdfText).not.toContain('PAN / CREDENCIAL');
      expect(pdfText).toContain(`ReNaPDiS ID 0268 - ${OFFICIAL_RENAPDIS_RL_NUMBER}.`);
      expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
    });

    it('accepts and prints an anonymized Farmalink CUIR alongside internal CUIR 0268 with clear labels and intact QR/barcodes', async () => {
      const anonymizedFarmalinkCuir = '0182-2026-00009600000421228';
      const artifacts = await generatePrescriptionPdf(
        makeFarmalinkPdfInput({
          externalPrescription: {
            provider: 'farmalink',
            number: '9600000421228',
            cuir: anonymizedFarmalinkCuir,
            displayLabel: 'RECETA FARMALINK',
            legend: 'Número de receta para validación online en farmacia',
          },
        }),
      );
      const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

      expect(artifacts.cuir).toBe(CANONICAL_CUIR);
      expect(artifacts.farmalinkCuir).toBe(anonymizedFarmalinkCuir);
      expect(artifacts.qrContent).toBe(buildCanonicalVerifyUrl(CANONICAL_CUIR));
      expect(pdfText).toContain(`CUIR Farmalink: ${anonymizedFarmalinkCuir}`);
      expect(pdfText).toContain(`CUIR interno 0268: ${CANONICAL_CUIR}`);
      expect(pdfText).toContain(`CUIR: ${CANONICAL_CUIR}`);
      expect(pdfText).toContain('RECETA FARMALINK: 9600000421228');
      expect(pdfText).toContain('PAN: 20123456786');
    });

    it('rejects invalid external Farmalink CUIR formats explicitly without generating an incomplete PDF', async () => {
      for (const [invalidCuir, expectedReason] of [
        ['', 'empty'],
        ['12345', 'invalid_length'],
        ['FL 2026 00001234', 'invalid_characters'],
        ['INVALID-CUIR', 'missing_digits'],
        ['0'.repeat(41), 'all_zeros'],
        ['9600000421228', 'matches_receipt_number'],
        ['AR-20250401-A1B2C3D4', 'historical_legacy_format'],
      ] as const) {
        await expect(
          generatePrescriptionPdf(
            makeFarmalinkPdfInput({
              externalPrescription: {
                provider: 'farmalink',
                number: '9600000421228',
                cuir: invalidCuir,
              },
            }),
          ),
        ).rejects.toThrow(`farmalink_cuir_format_invalid:${expectedReason}`);
      }
    });

    it('rejects non-0268 CUIR, Farmalink number substituted as CUIR, legacy CUIR, or non-numeric Farmalink receipt', async () => {
      await expect(
        generatePrescriptionPdf(
          makeFarmalinkPdfInput({
            existingCuir: '99990042020102000000000000000000000010101',
          }),
        ),
      ).rejects.toThrow('farmalink_canonical_cuir_0268_required');

      await expect(
        generatePrescriptionPdf(
          makeFarmalinkPdfInput({
            existingCuir: '9600000421228',
          }),
        ),
      ).rejects.toThrow('farmalink_canonical_cuir_0268_required');

      await expect(
        generatePrescriptionPdf(
          makeFarmalinkPdfInput({
            existingCuir: 'AR-20250401-A1B2C3D4',
          }),
        ),
      ).rejects.toThrow('farmalink_canonical_cuir_0268_required');

      await expect(
        generatePrescriptionPdf(
          makeFarmalinkPdfInput({
            externalPrescription: {
              provider: 'farmalink',
              number: 'FL-NOT-NUMERIC',
            },
          }),
        ),
      ).rejects.toThrow('farmalink_receipt_number_invalid');
    });

    it('fails closed when visual signature or stamp is missing on a final Farmalink PDF', async () => {
      const base = makeFarmalinkPdfInput();
      await expect(
        generatePrescriptionPdf({
          ...base,
          prescriber: { ...base.prescriber, signatureBytes: undefined },
        }),
      ).rejects.toThrow('missing_doctor_signature');

      await expect(
        generatePrescriptionPdf({
          ...base,
          prescriber: { ...base.prescriber, stampBytes: undefined },
        }),
      ).rejects.toThrow('missing_doctor_stamp');
    });
  });

  describe('Offline end-to-end issuance & recovery CUIR 0268 / PDF / QR integration', () => {
    it('preserves canonical CUIR 0268 across Farmalink alta mock, real PDF generation, snapshot, and atomic commit', async () => {
      primeRuntimeEnv({
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://synthetic.invalid',
        FARMALINK_OAUTH_USERNAME: 'synthetic-oid-user',
        FARMALINK_OAUTH_PASSWORD: 'synthetic-oid-password',
        FARMALINK_BASIC_USER: 'synthetic-oauth-client',
        FARMALINK_BASIC_PASSWORD: 'synthetic-oauth-secret',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '22333444',
        FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
      });

      const fetchMock = vi.fn(async (input: string | URL | Request) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (url.endsWith('/api/oauth/token/generate')) {
          return Response.json({ access_token: 'synthetic-token', expires_in: 3600 });
        }
        if (url.endsWith('/api/recetaElect/v3/altaReceta')) {
          return Response.json({
            altaRecetaElectRs: {
              respuesta: { codigo: '00', descripcion: 'OK' },
              recElectronica: {
                nroRecElectronica: '9600000421228',
                cuir: '99990000020102000000000000000000000099999',
              },
            },
          });
        }
        return new Response(null, { status: 404 });
      });
      vi.stubGlobal('fetch', fetchMock);

      let uploadedPdf = new Uint8Array();
      let capturedSnapshot: Record<string, unknown> | undefined;

      const clinicalData = {
        diagnosis: 'Faringitis aguda sintetica',
        items: [
          {
            generic_name: 'AMOXICILINA',
            commercial_name: 'Amoxidal',
            dosage: '500 MG',
            presentation: 'Comprimidos',
            quantity: 1,
            instructions: 'Tomar 1 cada 8 horas',
            farmalink: { codProducto: '00123', codDroga: '00001', generic: true },
          },
        ],
      };

      const rows: Record<string, unknown> = {
        doctors: {
          id: DOCTOR_ID,
          care_country: 'AR',
          license_type: 'MN',
          license_number: '123456',
          specialty: 'Clinica Medica',
          refeps_id: '54122333444',
          enrollment_entity: 'MN',
          enrollment_jurisdiction: 'C',
          professional_address: 'Consultorio Ficticio 456, CABA',
          signature_image_url: `${USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
          stamp_image_url: `${USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
          dni: '22333444',
          official_cuil: '20-22333444-5',
          official_birth_date: '1980-01-01',
          official_gender: 'male',
        },
        prescriptions: {
          id: RX_ID,
          doctor_id: DOCTOR_ID,
          patient_id: PATIENT_ID,
          status: 'draft',
          cuir: null,
          country_code: 'AR',
          clinical_data: clinicalData,
        },
        profiles: { first_name: 'Medico', last_name: 'Sintetico', sss_validation_status: 'valid' },
        patients: {
          user_id: null,
          care_country: 'AR',
          dni: '30123456',
          cuil: '27-30123456-8',
          address: 'Calle Ficticia 123, CABA',
          birth_date: '1990-06-14',
          gender: 'female',
          identity_status: 'verified_renaper',
          official_full_name: 'Paciente Sintetico',
          official_cuil: '27301234568',
          official_birth_date: '1990-06-14',
          official_gender: 'F',
          puco_coverage_name: null,
          insurance_info: {
            farmalink: { codEntidad: 7110, pan: '20123456786', plan: 'NO POSEE' },
          },
        },
      };

      const from = (table: string) => {
        const resolveRow = async () => ({ data: rows[table] ?? null, error: null });
        const q = {
          select: () => q,
          eq: () => q,
          not: () => q,
          order: () => q,
          limit: () => q,
          single: resolveRow,
          maybeSingle: resolveRow,
        };
        return q;
      };

      const storage = {
        from: vi.fn((bucket: string) => {
          if (bucket === 'medical-documents') {
            return {
              download: vi.fn(async () => ({
                data: new Blob([SYNTHETIC_PNG_BYTES.buffer]),
                error: null,
              })),
            };
          }
          return {
            upload: vi.fn(async (_path: string, bytes: Uint8Array) => {
              uploadedPdf = Uint8Array.from(bytes);
              return { error: null };
            }),
            download: vi.fn(async () => ({
              data: new Blob([uploadedPdf.buffer]),
              error: null,
            })),
          };
        }),
      };

      const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
        if (name === 'license_evidence_status') return { data: 'verified', error: null };
        if (name === 'claim_farmalink_issue') {
          capturedSnapshot = args.p_issue_snapshot as Record<string, unknown> | undefined;
          return { data: { claimed: true, attempt_id: ATTEMPT_ID, state: 'reserved' }, error: null };
        }
        if (name === 'record_farmalink_issue') return { data: true, error: null };
        if (name === 'finalize_prescription_pdf') {
          const artifact = args.p_artifact as { path: string };
          return { data: artifact.path, error: null };
        }
        throw new Error(`unexpected_rpc:${name}`);
      });

      const db = { from, rpc, storage } as unknown as SupabaseClient;
      const result = await issuePrescription(db, RX_ID, USER_ID, {
        PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
        FARMALINK_ENABLED: 'true',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected_ok');

      // CUIR 0268 conserved and never overwritten by Farmalink external cuir or receipt number;
      // Farmalink's returned CUIR is also accepted, persisted, and printed with clear labeling.
      expect(isCanonicalCuir(result.data.cuir, { requiredPlatformId: '0268' })).toBe(true);
      expect(result.data.cuir).not.toBe('9600000421228');
      expect(result.data.cuir).not.toBe('99990000020102000000000000000000000099999');
      expect(result.data.farmalinkCuir).toBe('99990000020102000000000000000000000099999');
      expect(result.data.vendorName).toBe('farmalink');
      expect(result.data.vendorId).toBe('9600000421228');
      expect(result.data.qrContent).toBe(buildCanonicalVerifyUrl(result.data.cuir));
      expect(result.data.farmalinkDispatchStatus).toBe('farmalink_confirmed');

      expect(rpc).toHaveBeenCalledWith(
        'finalize_prescription_pdf',
        expect.objectContaining({
          p_artifact: expect.objectContaining({
            cuir: result.data.cuir,
            vendorId: '9600000421228',
            signature: expect.objectContaining({
              farmalink_cuir: '99990000020102000000000000000000000099999',
            }),
          }),
        }),
      );

      // Durable snapshot retains exact Farmalink patient credential & canonical 0268 CUIR
      const snapshotPdfInput = capturedSnapshot?.pdfInput as PrescriptionPdfInput | undefined;
      expect(snapshotPdfInput?.existingCuir).toBe(result.data.cuir);
      expect(snapshotPdfInput?.patient).toMatchObject({
        cuil: '27301234568',
        affiliateCredential: '20123456786',
        insuranceEntityCode: 7110,
        insurancePlan: 'NO POSEE',
      });

      // Committed PDF bytes contain both CUIR Farmalink and internal CUIR 0268, ReNaPDiS legend, dual barcodes, signature & stamp
      const pdfText = Buffer.from(uploadedPdf).toString('latin1');
      expect(pdfText.slice(0, 5)).toBe('%PDF-');
      expect(pdfText).toContain('CUIR Farmalink: 99990000020102000000000000000000000099999');
      expect(pdfText).toContain(`CUIR interno 0268: ${result.data.cuir}`);
      expect(pdfText).toContain(`CUIR: ${result.data.cuir}`);
      expect(pdfText).toContain('RECETA FARMALINK: 9600000421228');
      expect(pdfText).toContain('PAN / CREDENCIAL');
      expect(pdfText).toContain('PAN: 20123456786');
      expect(pdfText).toContain('Plan: NO POSEE');
      expect(pdfText).toContain(`ReNaPDiS ID 0268 - ${OFFICIAL_RENAPDIS_RL_NUMBER}.`);
      expect(pdfText).toContain('FIRMA ELECTRÓNICA ATRIBUTIVA');
      expect(pdfText).toContain('/Subtype /Image');
      expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
      expect(pdfText).not.toContain('SELLO PROFESIONAL');
      expect(pdfText).not.toContain('Amoxidal');
    });

    it('fails explicitly without uploading an incomplete PDF when Farmalink returns an invalid CUIR format', async () => {
      primeRuntimeEnv({
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://synthetic.invalid',
        FARMALINK_OAUTH_USERNAME: 'synthetic-oid-user',
        FARMALINK_OAUTH_PASSWORD: 'synthetic-oid-password',
        FARMALINK_BASIC_USER: 'synthetic-oauth-client',
        FARMALINK_BASIC_PASSWORD: 'synthetic-oauth-secret',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '22333444',
        FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
      });

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: string | URL | Request) => {
          const url =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.toString()
                : input.url;
          if (url.endsWith('/api/oauth/token/generate')) {
            return Response.json({ access_token: 'synthetic-token', expires_in: 3600 });
          }
          if (url.endsWith('/api/recetaElect/v3/altaReceta')) {
            return Response.json({
              altaRecetaElectRs: {
                respuesta: { codigo: '00', descripcion: 'OK' },
                recElectronica: {
                  nroRecElectronica: '9600000421228',
                  cuir: 'BAD CUIR FORMAT!',
                },
              },
            });
          }
          return new Response(null, { status: 404 });
        }),
      );

      const uploadSpy = vi.fn();
      const clinicalData = {
        diagnosis: 'Faringitis aguda sintetica',
        items: [
          {
            generic_name: 'AMOXICILINA',
            dosage: '500 MG',
            presentation: 'Comprimidos',
            quantity: 1,
            instructions: 'Tomar 1 cada 8 horas',
            farmalink: { codProducto: '00123', codDroga: '00001', generic: true },
          },
        ],
      };
      const rows: Record<string, unknown> = {
        doctors: {
          id: DOCTOR_ID,
          care_country: 'AR',
          license_type: 'MN',
          license_number: '123456',
          specialty: 'Clinica Medica',
          refeps_id: '54122333444',
          enrollment_entity: 'MN',
          enrollment_jurisdiction: 'C',
          professional_address: 'Consultorio Ficticio 456, CABA',
          signature_image_url: `${USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
          stamp_image_url: `${USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
          dni: '22333444',
          official_cuil: '20-22333444-5',
          official_birth_date: '1980-01-01',
          official_gender: 'male',
        },
        prescriptions: {
          id: RX_ID,
          doctor_id: DOCTOR_ID,
          patient_id: PATIENT_ID,
          status: 'draft',
          cuir: null,
          country_code: 'AR',
          clinical_data: clinicalData,
        },
        profiles: { first_name: 'Medico', last_name: 'Sintetico', sss_validation_status: 'valid' },
        patients: {
          user_id: null,
          care_country: 'AR',
          dni: '30123456',
          cuil: '27-30123456-8',
          address: 'Calle Ficticia 123, CABA',
          birth_date: '1990-06-14',
          gender: 'female',
          identity_status: 'verified_renaper',
          official_full_name: 'Paciente Sintetico',
          official_cuil: '27301234568',
          official_birth_date: '1990-06-14',
          official_gender: 'F',
          puco_coverage_name: null,
          insurance_info: {
            farmalink: { codEntidad: 7110, pan: '20123456786', plan: 'NO POSEE' },
          },
        },
      };

      const from = (table: string) => {
        const resolveRow = async () => ({ data: rows[table] ?? null, error: null });
        const q = {
          select: () => q,
          eq: () => q,
          not: () => q,
          order: () => q,
          limit: () => q,
          single: resolveRow,
          maybeSingle: resolveRow,
        };
        return q;
      };
      const storage = {
        from: vi.fn((bucket: string) => {
          if (bucket === 'medical-documents') {
            return {
              download: vi.fn(async () => ({
                data: new Blob([SYNTHETIC_PNG_BYTES.buffer]),
                error: null,
              })),
            };
          }
          return { upload: uploadSpy, download: vi.fn() };
        }),
      };
      const rpc = vi.fn(async (name: string) => {
        if (name === 'license_evidence_status') return { data: 'verified', error: null };
        if (name === 'claim_farmalink_issue') {
          return { data: { claimed: true, attempt_id: ATTEMPT_ID, state: 'reserved' }, error: null };
        }
        if (name === 'record_farmalink_issue') return { data: true, error: null };
        throw new Error(`unexpected_rpc:${name}`);
      });

      const db = { from, rpc, storage } as unknown as SupabaseClient;
      const result = await issuePrescription(db, RX_ID, USER_ID, {
        PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
        FARMALINK_ENABLED: 'true',
      });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'farmalink_cuir_format_invalid',
          details: 'el CUIR devuelto por Farmalink contiene caracteres o espacios no permitidos',
        },
      });
      expect(rpc).toHaveBeenCalledWith(
        'record_farmalink_issue',
        expect.objectContaining({
          p_state: 'confirmed',
          p_vendor_id: '9600000421228',
        }),
      );
      expect(rpc).not.toHaveBeenCalledWith('finalize_prescription_pdf', expect.anything());
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('preserves REFEPS metadata and canonical CUIR 0268 + QR during PAdES Farmalink recovery', async () => {
      const visualHash = sha256Hex(SYNTHETIC_PNG_BYTES);
      const snapshot: FarmalinkSnapshot = {
        version: 1,
        prescriptionId: RX_ID,
        actorUserId: USER_ID,
        doctorId: DOCTOR_ID,
        signatureSha256: visualHash,
        stampSha256: visualHash,
        clinicalData: { diagnosis: 'Control' },
        request: { fixture: true },
        dispensationOrder: { patient_id: PATIENT_ID },
        pdfInput: {
          ...makeFarmalinkPdfInput(),
          existingCuir: CANONICAL_CUIR,
          expiresAt: '2027-01-27T10:00:00.000Z',
          prescriber: {
            name: 'Dr. Medico Sintetico',
            license: 'MN 123456',
            licenseJurisdiction: 'MN',
            refeps: '54122333444',
            signatureImageUrl: `${USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
            stampImageUrl: `${USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
          },
        },
      };

      let savedPdf = new Uint8Array();
      const rpc = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            attempt_id: ATTEMPT_ID,
            vendor_id: '9600000421228',
            response_code: '00',
            snapshot,
            artifact_path: null,
          },
          error: null,
        })
        .mockImplementationOnce(async (_name: string, args: { p_artifact: { path: string } }) => ({
          data: args.p_artifact.path,
          error: null,
        }));

      const storage = {
        from: vi.fn((bucket: string) => {
          if (bucket === 'medical-documents') {
            return {
              download: vi.fn(async () => ({
                data: new Blob([SYNTHETIC_PNG_BYTES.buffer]),
                error: null,
              })),
            };
          }
          return {
            upload: vi.fn(async (_path: string, bytes: Uint8Array) => {
              savedPdf = Uint8Array.from(bytes);
              return { error: null };
            }),
            download: vi.fn(async () => ({
              data: new Blob([savedPdf.buffer]),
              error: null,
            })),
          };
        }),
      };

      vi.spyOn(certificates, 'getActiveCertificate').mockResolvedValue({
        id: 'cert-synthetic',
        doctorId: DOCTOR_ID,
        acProvider: 'encode_sa',
        signatureMethod: 'ac_external',
        certFingerprint: 'a'.repeat(64),
        certValidUntil: '2029-12-31T00:00:00Z',
        storagePath: 'certs/synthetic.p12',
      } as unknown as Awaited<ReturnType<typeof certificates.getActiveCertificate>>);
      vi.spyOn(certificates, 'loadSigningCredentials').mockResolvedValue({
        p12Buffer: Buffer.from([1, 2, 3]),
        password: 'synthetic-password',
      });
      vi.spyOn(pdfSigner, 'signPdfWithP12').mockImplementation(async ({ pdfBuffer }) => ({
        signedPdfBuffer: pdfBuffer,
      }) as Awaited<ReturnType<typeof pdfSigner.signPdfWithP12>>);

      const db = { rpc, storage } as unknown as SupabaseClient;
      const result = await recoverFarmalinkPrescription(db, RX_ID, USER_ID);

      expect(result).toMatchObject({
        ok: true,
        data: {
          id: RX_ID,
          cuir: CANONICAL_CUIR,
          qrContent: buildCanonicalVerifyUrl(CANONICAL_CUIR),
          vendorName: 'farmalink',
          vendorId: '9600000421228',
          signatureMethod: 'ac_external',
        },
      });
      expect(rpc.mock.calls[1]?.[1]).toMatchObject({
        p_artifact: expect.objectContaining({
          cuir: CANONICAL_CUIR,
          vendorId: '9600000421228',
          signature: expect.objectContaining({
            refeps_id: '54122333444',
            farmalink_dispatch_status: 'farmalink_confirmed',
            emission_mode: 'farmalink_provider_live',
          }),
        }),
      });

      const pdfText = Buffer.from(savedPdf).toString('latin1');
      expect(pdfText).toContain(`CUIR: ${CANONICAL_CUIR}`);
      expect(pdfText).toContain('RECETA FARMALINK: 9600000421228');
      expect(pdfText).toContain(`ReNaPDiS ID 0268 - ${OFFICIAL_RENAPDIS_RL_NUMBER}.`);
      expect(pdfText).toContain('FIRMA DIGITAL');
      expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
    });
  });
});
