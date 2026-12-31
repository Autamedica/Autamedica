import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RENAPDIS_PLATFORM_ID, isCanonicalCuir } from '@autamedica/prescriptions';
import QRCode from 'qrcode';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import {
  A4_MARGIN_X,
  A4_PAGE_WIDTH,
  OFFICIAL_RENAPDIS_RL_NUMBER,
  buildCanonicalVerifyUrl,
} from '../doctors/services/clinical-pdf-pipeline';
import { issuePrescription } from './issue-prescription.service';
import { generatePrescriptionPdf, type PrescriptionPdfInput } from './pdf-prescription.service';

const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
] as const;

const PATTERN_TO_CODE = new Map<string, number>(
  CODE128_PATTERNS.map((pattern, index) => [pattern, index]),
);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    const entry = CRC_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = entry ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

function createSyntheticPng(
  width: number,
  height: number,
  pixelAt: (x: number, y: number) => [number, number, number],
): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 3));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixelAt(x, y);
      const offset = rowStart + 1 + x * 3;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
    }
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', new Uint8Array(deflateSync(raw)));
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let offset = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// Distinct synthetic signature (120x40) and stamp (88x56) PNGs — no real biometric or PII data.
const SYNTHETIC_SIGNATURE_PNG = createSyntheticPng(120, 40, (x, y) => {
  const waveY = Math.round(20 + Math.sin(x / 10) * 10);
  const isStroke = Math.abs(y - waveY) <= 1 || (y === 32 && x >= 10 && x <= 110);
  return isStroke ? [15, 58, 128] : [255, 255, 255];
});

const SYNTHETIC_STAMP_PNG = createSyntheticPng(88, 56, (x, y) => {
  const isBorder = x < 3 || x >= 85 || y < 3 || y >= 53;
  const isBand = (y >= 16 && y <= 19) || (y >= 36 && y <= 39);
  const isInnerText = isBand && x >= 12 && x <= 76 && x % 4 !== 0;
  return isBorder || isInnerText ? [30, 41, 59] : [255, 255, 255];
});

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

interface DrawnRect {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  style?: string;
}

// jsPDF >= 4 define sus métodos (rect, etc.) por instancia, no en jsPDF.prototype, por lo que
// vi.spyOn(jsPDF.prototype, 'rect') falla en CI. Se intercepta rect() en cada instancia creada.
const rectSpy = vi.hoisted(() => ({ calls: [] as DrawnRect[] }));

vi.mock('jspdf', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jspdf')>();
  const OriginalJsPDF = actual.jsPDF;
  function SpyJsPDF(...args: ConstructorParameters<typeof OriginalJsPDF>) {
    const doc = new OriginalJsPDF(...args);
    const originalRect = doc.rect.bind(doc);
    doc.rect = ((x: number, y: number, w: number, h: number, style?: string) => {
      rectSpy.calls.push({ page: doc.getNumberOfPages(), x, y, w, h, style });
      return originalRect(x, y, w, h, style);
    }) as typeof doc.rect;
    return doc;
  }
  SpyJsPDF.prototype = OriginalJsPDF.prototype;
  Object.assign(SpyJsPDF, OriginalJsPDF);
  return { ...actual, jsPDF: SpyJsPDF };
});

function assertQrVectorMatrixWithQuietZone(
  drawnRects: DrawnRect[],
  box: { page: number; x: number; y: number; size: number },
  expectedContent: string,
): void {
  const expectedQr = QRCode.create(expectedContent, { errorCorrectionLevel: 'M' });
  const numModules = expectedQr.modules.size;
  const quietZoneModules = 4;
  const moduleSize = box.size / (numModules + quietZoneModules * 2);
  const qrOriginX = box.x + quietZoneModules * moduleSize;
  const qrOriginY = box.y + quietZoneModules * moduleSize;

  const qrModules = drawnRects.filter(
    (r) =>
      r.page === box.page &&
      r.style === 'F' &&
      r.w > 0 &&
      r.w < 2 &&
      r.h > 0 &&
      r.h < 2 &&
      r.x >= box.x &&
      r.x + r.w <= box.x + box.size &&
      r.y >= box.y &&
      r.y + r.h <= box.y + box.size,
  );
  expect(qrModules.length).toBeGreaterThan(200);
  for (const mod of qrModules) {
    expect(mod.x).toBeGreaterThanOrEqual(box.x + 3.9 * moduleSize);
    expect(mod.x + mod.w).toBeLessThanOrEqual(box.x + box.size - 3.9 * moduleSize);
    expect(mod.y).toBeGreaterThanOrEqual(box.y + 3.9 * moduleSize);
    expect(mod.y + mod.h).toBeLessThanOrEqual(box.y + box.size - 3.9 * moduleSize);
  }

  const reconstructed = new Set(
    qrModules.map((mod) => {
      const col = Math.round((mod.x + 0.005 - qrOriginX) / moduleSize);
      const row = Math.round((mod.y + 0.005 - qrOriginY) / moduleSize);
      return `${row}:${col}`;
    }),
  );
  let expectedDarkModules = 0;
  for (let row = 0; row < numModules; row += 1) {
    for (let col = 0; col < numModules; col += 1) {
      const dark = Boolean(expectedQr.modules.data[row * numModules + col]);
      if (dark) expectedDarkModules += 1;
      expect(reconstructed.has(`${row}:${col}`)).toBe(dark);
    }
  }
  expect(reconstructed.size).toBe(expectedDarkModules);
}

function decodeCode128FromDrawnBars(bars: DrawnRect[]): string {
  const sorted = [...bars].sort((a, b) => a.x - b.x);
  const firstBar = sorted[0];
  const lastBar = sorted[sorted.length - 1];
  if (!firstBar || !lastBar || sorted.length < 7) {
    throw new Error(`insufficient_code128_bars:${sorted.length}`);
  }

  const segments: number[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const current = sorted[i];
    if (!current) continue;
    segments.push(current.w);
    const next = sorted[i + 1];
    if (next) {
      segments.push(next.x - (current.x + current.w));
    }
  }

  if ((segments.length - 7) % 6 !== 0) {
    throw new Error(`invalid_code128_segment_count:${segments.length}`);
  }

  const nonStopSymbols = (segments.length - 7) / 6;
  const totalModules = nonStopSymbols * 11 + 13;
  const totalWidth = lastBar.x + lastBar.w - firstBar.x;
  const moduleWidth = totalWidth / totalModules;

  const widths = segments.map((segment) => String(Math.round(segment / moduleWidth)));
  const stopPattern = widths.slice(widths.length - 7).join('');
  if (stopPattern !== '2331112') {
    throw new Error(`invalid_code128_stop:${stopPattern}`);
  }

  const codes: number[] = [];
  for (let i = 0; i < nonStopSymbols; i += 1) {
    const pattern = widths.slice(i * 6, i * 6 + 6).join('');
    const code = PATTERN_TO_CODE.get(pattern);
    if (code === undefined) {
      throw new Error(`unknown_code128_pattern:${pattern}`);
    }
    codes.push(code);
  }

  if (codes[0] !== 104) {
    throw new Error(`unexpected_code128_start:${codes[0]}`);
  }

  const dataValues = codes.slice(1, -1);
  const checksum = codes[codes.length - 1];
  const expectedChecksum =
    dataValues.reduce((sum, value, idx) => sum + value * (idx + 1), 104) % 103;
  if (checksum !== expectedChecksum) {
    throw new Error(`code128_checksum_mismatch:${checksum}!=${expectedChecksum}`);
  }

  return String.fromCharCode(...dataValues.map((value) => value + 32));
}

const SYNTHETIC_CUIR = '02680042020102000000000000000000000015410';
const SYNTHETIC_FARMALINK_RECEIPT = '9600000991541';
const SYNTHETIC_PAN = '20999888777';
const RX_ID = 'bdbfd64b-4280-41b6-bb8c-630b09a01541';
const DOCTOR_USER_ID = 'cac6f6b3-dc8a-4f4f-8833-45207e061541';
const DOCTOR_ID = 'a50aac2f-6090-428f-8377-b9613d511541';
const PATIENT_ID = 'd9320a7d-2f02-4cc7-b73e-8d0a4d091541';
const ATTEMPT_ID = '55bb9df3-e203-42a7-bef4-8a0f9cfb1541';

function buildFixturePdfInput(overrides: Partial<PrescriptionPdfInput> = {}): PrescriptionPdfInput {
  return {
    prescriptionId: RX_ID,
    existingCuir: SYNTHETIC_CUIR,
    issuedAt: '2026-12-31',
    expiresAt: '2027-01-30',
    diagnosis: 'Faringitis aguda sintetica (fixture anonimizado)',
    requireVisualSignatureAssets: true,
    signatureMethodLabel: 'FIRMA ELECTRÓNICA ATRIBUTIVA',
    externalPrescription: {
      provider: 'farmalink',
      number: SYNTHETIC_FARMALINK_RECEIPT,
      displayLabel: 'RECETA FARMALINK',
      legend: 'Número de receta para validación online en farmacia',
    },
    medication: {
      genericName: 'AMOXICILINA',
      dosage: '500 mg',
      presentation: 'Comprimidos x 16',
      quantity: 1,
      instructions: 'Tomar 1 comprimido cada 8 horas durante 7 dias',
    },
    patient: {
      name: 'Paciente Anonimizado Uno',
      dni: '30999888',
      cuil: '27309998881',
      dateOfBirth: '1991-04-12',
      sex: 'Femenino',
      affiliateCredential: SYNTHETIC_PAN,
      insuranceEntityCode: 7110,
      insurancePlan: 'NO POSEE',
      address: 'Calle Ficticia 1541, CABA',
    },
    prescriber: {
      name: 'Dra. Medica Sintetica',
      profession: 'Medica',
      license: 'MN 991541',
      licenseJurisdiction: 'CABA',
      licenseEntity: 'Ministerio de Salud',
      refeps: '54991541000',
      specialty: 'Clinica Medica',
      professionalAddress: 'Consultorio Ficticio 456, CABA',
      signatureBytes: SYNTHETIC_SIGNATURE_PNG,
      stampBytes: SYNTHETIC_STAMP_PNG,
    },
    ...overrides,
  };
}

describe('issue #1541: validación real del PDF de receta (firma, sello, QR, barras y bloqueo)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  it('genera PDF real con firma/sello propios distintos, quiet zone QR en ambas páginas, barras Code 128 decodificables y datos exactos sin inventos', async () => {
    primeRuntimeEnv({ RENAPDIS_RL_NUMBER: OFFICIAL_RENAPDIS_RL_NUMBER });
    rectSpy.calls.length = 0;
    const drawnRects = rectSpy.calls;

    const artifacts = await generatePrescriptionPdf(buildFixturePdfInput());
    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');
    writeFileSync('/tmp/autamedica-receta-real-1541.pdf', new Uint8Array(artifacts.pdfBuffer));

    // 1. Firma y sello gráficos reales y distintos (sin placeholder)
    expect(sha256Hex(SYNTHETIC_SIGNATURE_PNG)).not.toBe(sha256Hex(SYNTHETIC_STAMP_PNG));
    expect(pdfText.slice(0, 5)).toBe('%PDF-');
    expect(pdfText).toContain('/Subtype /Image');
    expect(pdfText).toContain('/Width 120');
    expect(pdfText).toContain('/Height 40');
    expect(pdfText).toContain('/Width 88');
    expect(pdfText).toContain('/Height 56');
    expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
    expect(pdfText).not.toContain('SELLO PROFESIONAL');
    expect(pdfText).not.toContain('DEMO');

    // 2. QR en página 1 (30 mm) y página 2 (28 mm) con quiet zone blanca de 4 módulos
    const expectedVerifyUrl = buildCanonicalVerifyUrl(SYNTHETIC_CUIR);
    expect(artifacts.qrContent).toBe(expectedVerifyUrl);
    assertQrVectorMatrixWithQuietZone(
      drawnRects,
      { page: 1, x: A4_PAGE_WIDTH - A4_MARGIN_X - 30, y: 7, size: 30 },
      expectedVerifyUrl,
    );
    assertQrVectorMatrixWithQuietZone(
      drawnRects,
      { page: 2, x: A4_PAGE_WIDTH - A4_MARGIN_X - 28, y: 6, size: 28 },
      expectedVerifyUrl,
    );

    // 3. Decodificación geométrica de ambos códigos de barras Code 128B (Receta + PAN)
    const dualBarcodeBars = drawnRects.filter(
      (r) => r.page === 1 && r.style === 'F' && Math.abs(r.h - 6.5) < 0.01,
    );
    const receiptBars = dualBarcodeBars.filter((r) => r.x < A4_MARGIN_X + 91);
    const panBars = dualBarcodeBars.filter((r) => r.x >= A4_MARGIN_X + 91);
    expect(decodeCode128FromDrawnBars(receiptBars)).toBe(SYNTHETIC_FARMALINK_RECEIPT);
    expect(decodeCode128FromDrawnBars(panBars)).toBe(SYNTHETIC_PAN);

    // 4. Vigencia, entidad/plan, medicamento, presentación, dosis, paciente y médico exactos
    expect(pdfText).toContain(`CUIR: ${SYNTHETIC_CUIR}`);
    expect(pdfText).toContain('Emitida: 31/12/2026  |  Vence: 30/01/2027');
    expect(pdfText).toContain('Paciente Anonimizado Uno');
    expect(pdfText).toContain('DNI: 30999888');
    expect(pdfText).toContain('Entidad: 7110');
    expect(pdfText).toContain(`Nro. afiliado / Credencial: ${SYNTHETIC_PAN}`);
    expect(pdfText).toContain('Plan: NO POSEE');
    expect(pdfText).toContain('AMOXICILINA');
    expect(pdfText).toContain('500 mg');
    expect(pdfText).toContain('Comprimidos x 16');
    expect(pdfText).toContain('Cantidad: 1 unidades');
    expect(pdfText).toContain('Tomar 1 comprimido cada 8 horas durante 7 dias');
    expect(pdfText).toContain('Dra. Medica Sintetica');
    expect(pdfText).toContain('Matrícula: MN 991541 \\(CABA\\)');
    expect(pdfText).toContain('REFEPS: 54991541000');
    expect(pdfText).toContain('Consultorio Ficticio 456, CABA');
    expect(pdfText).toContain(`RECETA FARMALINK: ${SYNTHETIC_FARMALINK_RECEIPT}`);
    expect(pdfText).toContain(`PAN: ${SYNTHETIC_PAN}`);
    expect(pdfText).not.toContain('CUIL: 27309998881');
    expect(pdfText).not.toContain('Sugerido:');
  });

  it('asocia firma y sello del médico emisor cargado en issuePrescription y verifica hashes distintos en el commit', async () => {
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
              recElectronica: { nroRecElectronica: SYNTHETIC_FARMALINK_RECEIPT },
            },
          });
        }
        return new Response(null, { status: 404 });
      }),
    );

    const downloadedPaths: string[] = [];
    let uploadedPdf = new Uint8Array();
    let finalizePayload: Record<string, unknown> | undefined;

    const rows: Record<string, unknown> = {
      doctors: {
        id: DOCTOR_ID,
        care_country: 'AR',
        license_type: 'MN',
        license_number: '991541',
        specialty: 'Clinica Medica',
        refeps_id: '54991541000',
        enrollment_entity: 'MN',
        enrollment_jurisdiction: 'C',
        professional_address: 'Consultorio Ficticio 456, CABA',
        signature_image_url: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
        stamp_image_url: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
        dni: '22333444',
        official_cuil: '20-22333444-5',
        official_birth_date: '1980-01-01',
        official_gender: 'female',
      },
      prescriptions: {
        id: RX_ID,
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        status: 'draft',
        cuir: null,
        country_code: 'AR',
        clinical_data: {
          diagnosis: 'Faringitis aguda sintetica',
          items: [
            {
              generic_name: 'AMOXICILINA',
              dosage: '500 mg',
              presentation: 'Comprimidos x 16',
              quantity: 1,
              instructions: 'Tomar 1 cada 8 horas',
              farmalink: { codProducto: '00123', codDroga: '00001', generic: true },
            },
          ],
        },
      },
      profiles: {
        first_name: 'Medica',
        last_name: 'Sintetica',
        sss_validation_status: 'valid',
      },
      patients: {
        user_id: null,
        care_country: 'AR',
        dni: '30999888',
        cuil: '27-30999888-1',
        address: null,
        birth_date: '1991-04-12',
        gender: 'female',
        identity_status: 'verified_renaper',
        official_full_name: 'Paciente Anonimizado Uno',
        official_cuil: '27309998881',
        official_birth_date: '1991-04-12',
        official_gender: 'F',
        puco_coverage_name: null,
        insurance_info: {
          farmalink: { codEntidad: 7110, pan: SYNTHETIC_PAN, plan: 'NO POSEE' },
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
            download: vi.fn(async (assetPath: string) => {
              downloadedPaths.push(assetPath);
              const bytes = assetPath.includes('/signature.')
                ? SYNTHETIC_SIGNATURE_PNG
                : SYNTHETIC_STAMP_PNG;
              return { data: new Blob([Uint8Array.from(bytes)]), error: null };
            }),
          };
        }
        return {
          upload: vi.fn(async (_path: string, bytes: Uint8Array) => {
            uploadedPdf = Uint8Array.from(bytes);
            return { error: null };
          }),
          download: vi.fn(async () => ({
            data: new Blob([Uint8Array.from(uploadedPdf)]),
            error: null,
          })),
        };
      }),
    };

    const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === 'license_evidence_status') return { data: 'verified', error: null };
      if (name === 'claim_farmalink_issue') {
        return { data: { claimed: true, attempt_id: ATTEMPT_ID, state: 'reserved' }, error: null };
      }
      if (name === 'record_farmalink_issue') return { data: true, error: null };
      if (name === 'finalize_prescription_pdf') {
        finalizePayload = args.p_artifact as Record<string, unknown>;
        return { data: (args.p_artifact as { path: string }).path, error: null };
      }
      throw new Error(`unexpected_rpc:${name}`);
    });

    const db = { from, rpc, storage } as unknown as SupabaseClient;
    const result = await issuePrescription(db, RX_ID, DOCTOR_USER_ID, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      FARMALINK_ENABLED: 'true',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected_ok');
    expect(isCanonicalCuir(result.data.cuir, { requiredPlatformId: RENAPDIS_PLATFORM_ID })).toBe(
      true,
    );
    expect(downloadedPaths).toHaveLength(2);
    expect(downloadedPaths).toEqual(
      expect.arrayContaining([
        `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
        `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
      ]),
    );

    const signatureMeta = finalizePayload?.signature as Record<string, unknown> | undefined;
    expect(signatureMeta?.signature_image_sha256).toBe(sha256Hex(SYNTHETIC_SIGNATURE_PNG));
    expect(signatureMeta?.stamp_image_sha256).toBe(sha256Hex(SYNTHETIC_STAMP_PNG));

    const pdfText = Buffer.from(uploadedPdf).toString('latin1');
    expect(pdfText).toContain('/Width 120');
    expect(pdfText).toContain('/Height 40');
    expect(pdfText).toContain('/Width 88');
    expect(pdfText).toContain('/Height 56');
    expect(pdfText).not.toContain('SELLO PROFESIONAL');
    expect(pdfText).not.toContain('Domicilio:');
  });

  it.each([
    {
      name: 'sin firma cargada',
      signatureUrl: null,
      stampUrl: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
      expectedCode: 'missing_doctor_signature',
    },
    {
      name: 'sin sello cargado',
      signatureUrl: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
      stampUrl: null,
      expectedCode: 'missing_doctor_stamp',
    },
    {
      name: 'firma perteneciente a otro médico (asset no propio)',
      signatureUrl: `other-user/signatures/other-doctor/signature.png`,
      stampUrl: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
      expectedCode: 'doctor_signature_asset_unavailable',
    },
    {
      name: 'sello perteneciente a otro médico (asset no propio)',
      signatureUrl: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
      stampUrl: `other-user/signatures/other-doctor/stamp.png`,
      expectedCode: 'doctor_stamp_asset_unavailable',
    },
    {
      name: 'archivo de sello corrupto (no imagen válida)',
      signatureUrl: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
      stampUrl: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
      corruptStamp: true,
      expectedCode: 'doctor_stamp_asset_unavailable',
    },
  ])(
    'bloquea antes de emitir y sin generar PDF ni escrituras cuando el médico está $name',
    async ({ signatureUrl, stampUrl, corruptStamp, expectedCode }) => {
      const rpc = vi.fn();
      const upload = vi.fn();
      const rows: Record<string, unknown> = {
        doctors: {
          id: DOCTOR_ID,
          care_country: 'AR',
          license_type: 'MN',
          license_number: '991541',
          professional_address: 'Consultorio Ficticio 456, CABA',
          refeps_id: '54991541000',
          signature_image_url: signatureUrl,
          stamp_image_url: stampUrl,
        },
        prescriptions: {
          id: RX_ID,
          doctor_id: DOCTOR_ID,
          patient_id: PATIENT_ID,
          status: 'draft',
          cuir: null,
          country_code: 'AR',
          clinical_data: {
            diagnosis: 'Control',
            items: [{ generic_name: 'AMOXICILINA', dosage: '500 mg' }],
          },
        },
        profiles: { sss_validation_status: 'valid' },
        patients: { user_id: null, care_country: 'AR', dni: '30999888' },
        patient_private_identities: null,
      };

      const from = (table: string) => {
        const resolveRow = async () => ({ data: rows[table] ?? null, error: null });
        const q = {
          select: () => q,
          eq: () => q,
          single: resolveRow,
          maybeSingle: resolveRow,
        };
        return q;
      };

      const storage = {
        from: vi.fn((bucket: string) => {
          if (bucket === 'medical-documents') {
            return {
              download: vi.fn(async (assetPath: string) => {
                if (corruptStamp && assetPath.includes('/stamp.')) {
                  return {
                    data: new Blob([new TextEncoder().encode('not-a-valid-image')]),
                    error: null,
                  };
                }
                const bytes = assetPath.includes('/signature.')
                  ? SYNTHETIC_SIGNATURE_PNG
                  : SYNTHETIC_STAMP_PNG;
                return { data: new Blob([Uint8Array.from(bytes)]), error: null };
              }),
            };
          }
          return { upload };
        }),
      };

      const db = { from, rpc, storage } as unknown as SupabaseClient;
      const result = await issuePrescription(db, RX_ID, DOCTOR_USER_ID, {
        PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      });

      expect(result).toEqual({ ok: false, error: { code: expectedCode } });
      expect(rpc).not.toHaveBeenCalled();
      expect(upload).not.toHaveBeenCalled();
    },
  );

  it('dirige el error accionable de firma/sello faltante a la ruta real /doctors/perfil', () => {
    const modalSource = readFileSync(
      resolve(__dirname, '../../components/doctors/medical/PrescriptionCreateModal.tsx'),
      'utf-8',
    );
    expect(modalSource).toContain('href: "/doctors/perfil"');
    expect(modalSource).not.toContain('href: "/doctors/profile"');
  });
});
