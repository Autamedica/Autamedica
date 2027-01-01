import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import {
  A4_MARGIN_X,
  A4_PAGE_HEIGHT,
  A4_PAGE_WIDTH,
  OFFICIAL_RENAPDIS_RL_NUMBER,
  buildCanonicalVerifyUrl,
} from '../doctors/services/clinical-pdf-pipeline';
import { generateBrazilPrescriptionPdf } from './brazil/brazil-pdf-prescription.service';
import { PDF_DS } from './pdf-prescription-design-system';
import { generatePrescriptionPdf, type PrescriptionPdfInput } from './pdf-prescription.service';

/**
 * Issue #1539: design system (white + sky blue) applied to the real prescription PDF generators.
 * Everything here is 100% synthetic / anonymised: no real patient, doctor or CUIR data.
 */

interface TextCall {
  page: number;
  lines: string[];
  x: number;
  y: number;
  width: number;
  hasMaxWidth: boolean;
}

const textSpy = vi.hoisted(() => ({ calls: [] as TextCall[] }));

vi.mock('jspdf', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jspdf')>();
  const OriginalJsPDF = actual.jsPDF;
  function SpyJsPDF(...args: ConstructorParameters<typeof OriginalJsPDF>) {
    const doc = new OriginalJsPDF(...args);
    const originalText = doc.text.bind(doc);
    doc.text = ((text: string | string[], x: number, y: number, options?: { maxWidth?: number; align?: string }) => {
      const lines = Array.isArray(text) ? text : [text];
      const width = Math.max(0, ...lines.map((line) => doc.getTextWidth(String(line))));
      textSpy.calls.push({
        page: doc.getNumberOfPages(),
        lines: lines.map(String),
        x,
        y,
        width,
        hasMaxWidth: typeof options?.maxWidth === 'number' || options?.align === 'center',
      });
      return originalText(text as never, x, y, options as never);
    }) as unknown as typeof doc.text;
    return doc;
  }
  SpyJsPDF.prototype = OriginalJsPDF.prototype;
  Object.assign(SpyJsPDF, OriginalJsPDF);
  return { ...actual, jsPDF: SpyJsPDF };
});

// 1x1 transparent PNG: synthetic stand-in for signature and stamp (no biometric data).
const SYNTHETIC_PNG = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
);

const SYNTHETIC_CUIR = '02680042020102000000000000000000000015390';
const SYNTHETIC_RECEIPT = '9600000991539';
const SYNTHETIC_PAN = '20999888539';

function farmalinkInput(overrides: Partial<PrescriptionPdfInput> = {}): PrescriptionPdfInput {
  return {
    prescriptionId: 'rx-1539-fixture',
    existingCuir: SYNTHETIC_CUIR,
    issuedAt: '2026-12-31',
    expiresAt: '2027-01-30',
    diagnosis: 'Faringitis aguda sintetica (fixture anonimizado)',
    requireVisualSignatureAssets: true,
    signatureMethodLabel: 'FIRMA ELECTRÓNICA ATRIBUTIVA',
    externalPrescription: {
      provider: 'farmalink',
      number: SYNTHETIC_RECEIPT,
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
      dateOfBirth: '1991-04-12',
      sex: 'Femenino',
      affiliateCredential: SYNTHETIC_PAN,
      insuranceEntityCode: 7110,
      insurancePlan: 'NO POSEE',
      address: 'Calle Ficticia 1539, CABA',
    },
    prescriber: {
      name: 'Dra. Medica Sintetica',
      profession: 'Medica',
      license: 'MN 991539',
      licenseJurisdiction: 'CABA',
      licenseEntity: 'Ministerio de Salud',
      refeps: '54991539000',
      specialty: 'Clinica Medica',
      professionalAddress: 'Consultorio Ficticio 456, CABA',
      signatureBytes: SYNTHETIC_PNG,
      stampBytes: SYNTHETIC_PNG,
    },
    ...overrides,
  };
}

function pdfAsText(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('latin1');
}

/** Every fill/stroke/text colour operator written by jsPDF, as 0-255 triplets. */
function extractColors(pdfText: string): Array<[number, number, number]> {
  const colors: Array<[number, number, number]> = [];
  for (const rawLine of pdfText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const rgb = /^([\d.]+) ([\d.]+) ([\d.]+) (?:rg|RG)$/.exec(line);
    if (rgb) {
      colors.push([Number(rgb[1]) * 255, Number(rgb[2]) * 255, Number(rgb[3]) * 255]);
      continue;
    }
    const gray = /^([\d.]+) (?:g|G)$/.exec(line);
    if (gray) {
      const v = Number(gray[1]) * 255;
      colors.push([v, v, v]);
    }
  }
  return colors;
}

const ALLOWED_PALETTE: Array<readonly [number, number, number]> = [
  ...Object.values(PDF_DS),
  [255, 255, 255],
  [0, 0, 0],
];

const FORBIDDEN: Record<string, [number, number, number]> = {
  cyan: [8, 145, 178],
  navy: [15, 23, 42],
  slateNavy: [30, 41, 59],
  amberBg: [254, 243, 199],
  amberBorder: [251, 191, 36],
  amberText: [180, 83, 9],
  teal: [13, 148, 136],
  tealBg: [240, 253, 250],
};

/**
 * jsPDF writes colours with 2 decimals (value / 255), so rounding can move a channel by up to 1.275
 * on the 0-255 scale. 1.3 absorbs that; no FORBIDDEN colour is within 1.3 of any palette colour.
 */
const COLOR_TOLERANCE = 1.3;

function isAllowed(color: [number, number, number]): boolean {
  return ALLOWED_PALETTE.some(
    (allowed) => allowed.every((channel, index) => Math.abs(channel - (color[index] ?? -999)) <= COLOR_TOLERANCE),
  );
}

function expectOnlyDesignSystemColors(pdfText: string): void {
  const colors = extractColors(pdfText);
  expect(colors.length).toBeGreaterThan(10);
  const offenders = colors.filter((color) => !isAllowed(color)).map((c) => c.map((v) => Math.round(v)).join(','));
  expect([...new Set(offenders)]).toEqual([]);
  for (const [name, forbidden] of Object.entries(FORBIDDEN)) {
    const hit = colors.some((color) => forbidden.every((channel, i) => Math.abs(channel - (color[i] ?? -1)) <= COLOR_TOLERANCE));
    expect(hit, `forbidden colour ${name}`).toBe(false);
  }
}

function expectNoOverflow(calls: TextCall[]): void {
  const rightLimit = A4_PAGE_WIDTH - A4_MARGIN_X + 0.5;
  for (const call of calls) {
    expect(call.y, `y of ${call.lines.join(' | ')}`).toBeLessThanOrEqual(A4_PAGE_HEIGHT - 5);
    if (call.hasMaxWidth) continue;
    expect(call.x + call.width, `right edge of ${call.lines.join(' | ')}`).toBeLessThanOrEqual(rightLimit);
  }
}

describe('issue #1539: design system aplicado al PDF de receta de producción', () => {
  beforeEach(() => {
    primeRuntimeEnv({ RENAPDIS_RL_NUMBER: OFFICIAL_RENAPDIS_RL_NUMBER });
    textSpy.calls.length = 0;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  it('AR (ES): usa solo blanco + azul celeste cielo y tintas neutras en receta y guía del paciente', async () => {
    const artifacts = await generatePrescriptionPdf(farmalinkInput());
    const pdfText = pdfAsText(artifacts.pdfBuffer);
    writeFileSync(join(tmpdir(), 'autamedica-receta-1539-ar.pdf'), artifacts.pdfBuffer);

    expectOnlyDesignSystemColors(pdfText);
    expect(Math.max(...textSpy.calls.map((c) => c.page))).toBe(2);
    // The primary sky accent must really be used (not a plain unstyled document).
    const sky = PDF_DS.sky;
    expect(
      extractColors(pdfText).some((color) => sky.every((channel, i) => Math.abs(channel - (color[i] ?? -1)) <= 0.6)),
    ).toBe(true);
    // Machine readable codes stay pure black on pure white.
    expect(extractColors(pdfText).some(([r, g, b]) => r < 0.6 && g < 0.6 && b < 0.6)).toBe(true);
  });

  it('AR (ES): paciente y medicamento dominan; dosis/presentación segunda; contenido clínico y legal intacto', async () => {
    const artifacts = await generatePrescriptionPdf(farmalinkInput());
    const pdfText = pdfAsText(artifacts.pdfBuffer);

    const sizeOf = (needle: string): number => {
      const call = textSpy.calls.find((c) => c.page === 1 && c.lines.some((line) => line.includes(needle)));
      expect(call, `text ${needle}`).toBeDefined();
      const index = pdfText.indexOf(`(${needle}`);
      expect(index).toBeGreaterThan(-1);
      const before = pdfText.slice(0, index);
      const tf = [...before.matchAll(/\/F\d+ ([\d.]+) Tf/g)].pop();
      return Number(tf?.[1]);
    };
    const patientSize = sizeOf('Paciente Anonimizado Uno');
    const medicationSize = sizeOf('AMOXICILINA');
    const doseSize = sizeOf('500 mg');
    const prescriberSize = sizeOf('Dra. Medica Sintetica');
    const validitySize = sizeOf('Emitida: 31/12/2026');
    expect(medicationSize).toBeGreaterThan(patientSize);
    expect(patientSize).toBeGreaterThan(doseSize);
    expect(doseSize).toBeGreaterThan(validitySize);
    expect(patientSize).toBeGreaterThan(prescriberSize);
    expect(validitySize).toBeGreaterThanOrEqual(8.5);

    for (const required of [
      'RECETA MÉDICA ELECTRÓNICA',
      `CUIR: ${SYNTHETIC_CUIR}`,
      'Emitida: 31/12/2026  |  Vence: 30/01/2027',
      'DNI: 30999888',
      'Entidad: 7110',
      `Nro. afiliado / Credencial: ${SYNTHETIC_PAN}`,
      'Plan: NO POSEE',
      'Comprimidos x 16',
      'Cantidad: 1 unidades',
      'Tomar 1 comprimido cada 8 horas durante 7 dias',
      'Matrícula: MN 991539 \\(CABA\\)',
      'REFEPS: 54991539000',
      `RECETA FARMALINK: ${SYNTHETIC_RECEIPT}`,
      `PAN: ${SYNTHETIC_PAN}`,
      'FIRMA ELECTRÓNICA ATRIBUTIVA',
      'Esta prescripción tiene validez de documento público electrónico según Ley 27.553.',
      OFFICIAL_RENAPDIS_RL_NUMBER,
      'GUÍA DE ACOMPAÑAMIENTO AL PACIENTE',
    ]) {
      expect(pdfText, required).toContain(required);
    }
    expect(artifacts.qrContent).toBe(buildCanonicalVerifyUrl(SYNTHETIC_CUIR));
    expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('AR (ES): textos largos sin desborde horizontal ni cortes (nombres, medicamento, instrucciones, domicilios)', async () => {
    const long = 'María de los Ángeles Fernández Rodríguez de la Vega y Ortiz de Zárate';
    const artifacts = await generatePrescriptionPdf(
      farmalinkInput({
        patient: {
          ...farmalinkInput().patient,
          name: long,
          address: 'Avenida del Libertador General San Martín 12345 piso 14 departamento B, Vicente López, Buenos Aires',
        },
        medication: {
          genericName: 'Amoxicilina + ácido clavulánico asociación fija',
          commercialName: 'Marca sintética de prueba para presentación extensa',
          dosage: '875 mg + 125 mg',
          presentation: 'Comprimidos recubiertos ranurados envase hospitalario x 100',
          quantity: 2,
          instructions:
            'Tomar 1 comprimido cada 12 horas con las comidas durante 7 días completos, aun si los síntomas desaparecen antes. Suspender y consultar ante erupción cutánea, diarrea persistente o dificultad para respirar.',
        },
        prescriber: {
          ...farmalinkInput().prescriber,
          name: 'Dra. Ana Sofía Fernández de la Cruz y Montes de Oca',
          professionalAddress: 'Consultorio Ficticio de Prueba 4567, piso 3 oficina 12, Ciudad Autónoma de Buenos Aires',
        },
        externalPrescription: undefined,
      }),
    );
    const pdfText = pdfAsText(artifacts.pdfBuffer);
    writeFileSync(join(tmpdir(), 'autamedica-receta-1539-ar-largo.pdf'), artifacts.pdfBuffer);

    expectNoOverflow(textSpy.calls);
    expectOnlyDesignSystemColors(pdfText);
    // Name is wrapped, not truncated: every word is still printed.
    for (const word of long.split(' ')) {
      expect(textSpy.calls.some((c) => c.lines.some((line) => line.includes(word))), word).toBe(true);
    }
    // Guide page is still emitted (>= 2 pages) and overflow, if any, moves to continuation pages.
    expect(Math.max(...textSpy.calls.map((c) => c.page))).toBeGreaterThanOrEqual(2);
  });

  it('PT-BR: receita digital con la misma identidad visual, sin desborde y con contenido intacto', () => {
    const verificationUrl = buildCanonicalVerifyUrl('BR-AUTA-FIXTURE-00001539');
    const pdf = generateBrazilPrescriptionPdf({
      prescriptionId: 'rx-br-1539-fixture',
      model: 'controle_especial',
      patient: {
        name: 'Paciente Sintético Brasileiro de Sobrenome Muito Comprido da Silva Pereira Albuquerque',
        cpf: '000.000.000-00',
        cns: '000000000000000',
      },
      prescriber: {
        name: 'Dra. Médica Sintética',
        crm: '0000',
        uf: 'RS',
        rqe: '0000',
        cpf: '000.000.000-00',
        signatureBytes: SYNTHETIC_PNG,
        stampBytes: SYNTHETIC_PNG,
      },
      medications: [
        {
          genericName: 'Amoxicilina com clavulanato de potássio associação',
          commercialName: 'Marca Sintética',
          dosage: '875 mg + 125 mg',
          presentation: 'comprimidos revestidos',
          quantity: 14,
          instructions:
            'Tomar 1 comprimido a cada 12 horas, junto às refeições, durante 7 dias. Não interromper o tratamento sem orientação médica.',
        },
      ],
      issuedAt: '2026-12-31T10:00:00.000Z',
      expiresAt: '2027-01-30T10:00:00.000Z',
      verificationUrl,
    });
    const pdfText = pdfAsText(pdf);
    writeFileSync(join(tmpdir(), 'autamedica-receta-1539-br.pdf'), pdf);

    expectOnlyDesignSystemColors(pdfText);
    expectNoOverflow(textSpy.calls);
    for (const required of [
      'RECEITUÁRIO DE CONTROLE ESPECIAL',
      'DADOS DO PACIENTE',
      'PRESCRIÇÃO TERAPÊUTICA',
      'MÉDICO PRESCRITOR \\(CRM/UF\\)',
      'CRM/RS: 0000',
      'Qtd: 14 comprimidos revestidos',
      'Posologia: ',
      'O código AutaMedica não substitui o registro SNCR exigido para receituários sujeitos a controle especial.',
    ]) {
      expect(pdfText, required).toContain(required);
    }
    expect(pdfText.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
