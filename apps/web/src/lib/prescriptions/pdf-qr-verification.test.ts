import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_VERIFY_ORIGIN,
  CANONICAL_VERIFY_PATH_PREFIX,
  assertCanonicalVerifyUrl,
  buildCanonicalVerifyUrl,
  drawCanonicalQrCode,
  parseCanonicalVerifyUrl,
} from '../doctors/services/clinical-pdf-pipeline';
import { generateBrazilPrescriptionPdf } from './brazil/brazil-pdf-prescription.service';
import { FARMALINK_PRODUCTION_BASE_URL } from './farmalink.client';
import {
  renderPatientCareGuidePage,
  resolvePrescriptionPalette,
} from './pdf-prescription-care-guide';
import {
  generatePrescriptionPdf,
  resolvePrescriptionVerificationQrTarget,
  type PrescriptionPdfInput,
} from './pdf-prescription.service';
import { rctaService } from './rcta.service';
import { GET as verifyGET } from '@/pages/api/verify/[cuir]';

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
  getServerEnvOrDefault: vi.fn(() => undefined),
}));

const { adminMock } = vi.hoisted(() => ({
  adminMock: {
    from: vi.fn(),
    rpc: vi.fn(),
    storage: { from: vi.fn() },
  },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => adminMock),
}));

// Synthetic valid PNG fixture (no real signatures, stamps, PII, or network access).
const SYNTHETIC_PNG_BYTES = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAHgAAAAeCAIAAABoq03CAAAC4klEQVR4nO2Yz0syQRjHxzdB9FIXzfQf6Ba4BC0ruutuewk6BNUtIgi6FB36A7qFCN28aOwShHiQwkuoRWBkduqYgbc2guygF7OG8umwtLy4uhL0Tsk7n9PM+J3nGT7sD1YbACDKv+fPTx/gf4GKJgQVTQgqmhBUNCGoaEJ0ET0yMtKxoqoqwzAsyzIMs7+/ry8mk8lAIBAOh2dmZjRNM8J7e3sOh+Px8bFXNYTQ0dERz/M8z9vtdn2QyWRcLhf/ye7uLkLo+vpalmVBEKanpzVN67rrGxyQAUwMDw//Pc3lchzH1et1AKjX6xzHnZycFAoFQRCen58B4Pj4OBKJGPnZ2dmtrS1FUbpWs+hlTk5MTGiaBgCZTGZhYcEi+fvpL1oUxcvLS2NaKpUkSZJluVwuG4urq6sYYwBoNpuiKN7e3s7NzXWtZtHLnBwbG6tWqwCAMT4/P7dI/n76i/b5fK1Wy5i2Wi2fz+f3+19eXsx7Dw8PY7EYAAQCgdfXV3M1i17mpKqqXq93ZWXl7OzM4oQDwZdfhgBgs9ne39+7/prNZg8ODqamph4eHorF4pcqY4yNZ3S5XEYILS8v39zcBIPBzc3N7e3trx71d2F233G9SJJUKpWM6cXFhSzLoVDo6upKX2m320tLSwDw9vbGsqy+mMvlNjY2zNUsenUka7Wa0bdWq42OjvZKDgT9RefzeY7jGo0GfL4MT09P0+m0JEn60yOVSi0uLgJAsVhcW1vTdzWbzfHxcXM1i14dyaenJ7/ff3d3BwCVSmVycrJXciCwm69xjHEwGNTHHMdFo9H7+3tBEBwOB8Z4fX1dFEWEULVaZRjG7XZ7PJ54PI4QymazkUhE3+hyuTweT6VSMVfrdW/pjw59zLLszs5OIpGYn593Op1DQ0OKonzbXfwT2ID+TUoE+mVICCqaEFQ0IahoQlDRhKCiCUFFE4KKJgQVTQgqmhBUNCGoaEJQ0YSgognxAe6iy0k3B59dAAAAAElFTkSuQmCC',
    'base64',
  ),
);

const FIXTURE_CUIR_0268 = '02680042020102000000000000000000000015421';
const FIXTURE_FARMALINK_NUMBER = '9600000421542';
const FIXTURE_PAN = '20123456786';
const FIXTURE_RX_ID = 'bdbfd64b-4280-41b6-bb8c-630b09a01542';
const FIXTURE_ATTEMPT_ID = '55bb9df3-e203-42a7-bef4-8a0f9cfb1542';
const FIXTURE_BR_CODE = 'BR-AUTA-FIXTURE-00001542';

const ALPHANUMERIC_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

const ALIGNMENT_CENTERS: Record<number, readonly number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

// ISO/IEC 18004 Table 9 data codeword block sizes for Error Correction Level M (versions 1..10).
const LEVEL_M_DATA_BLOCKS: Record<number, readonly number[]> = {
  1: [16],
  2: [28],
  3: [44],
  4: [32, 32],
  5: [43, 43],
  6: [27, 27, 27, 27],
  7: [31, 31, 31, 31],
  8: [38, 38, 39, 39],
  9: [36, 36, 36, 37, 37],
  10: [43, 43, 43, 43, 44],
};

const FINDER_7X7: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 1, 1, 0, 1],
  [1, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1],
];

function matchesFinderAt(grid: number[][], topRow: number, leftCol: number): boolean {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      if (grid[topRow + r]?.[leftCol + c] !== FINDER_7X7[r][c]) {
        return false;
      }
    }
  }
  return true;
}

function hasAllFinderPatterns(grid: number[][]): boolean {
  const n = grid.length;
  return (
    matchesFinderAt(grid, 0, 0)
    && matchesFinderAt(grid, 0, n - 7)
    && matchesFinderAt(grid, n - 7, 0)
  );
}

function shouldInvertMask(maskPattern: number, row: number, col: number): boolean {
  switch (maskPattern) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      throw new Error(`invalid_qr_mask:${maskPattern}`);
  }
}

/**
 * Exact ISO/IEC 18004 decoder for error-free vector QR module grids (Versions 1..10, ECC Level M).
 */
function decodeQrMatrix(grid: number[][]): string {
  const n = grid.length;
  if (n < 21 || (n - 21) % 4 !== 0) {
    throw new Error(`invalid_qr_dimension:${n}`);
  }
  const version = (n - 17) / 4;
  const dataBlocks = LEVEL_M_DATA_BLOCKS[version];
  if (!dataBlocks) {
    throw new Error(`unsupported_qr_version:${version}`);
  }
  if (!hasAllFinderPatterns(grid)) {
    throw new Error('qr_finder_pattern_mismatch');
  }

  const formatCoords1: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const formatCoords2: Array<[number, number]> = [
    [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
    [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1],
  ];
  const rawFormat1 = formatCoords1.reduce((acc, [r, c]) => (acc << 1) | grid[r][c], 0);
  const rawFormat2 = formatCoords2.reduce((acc, [r, c]) => (acc << 1) | grid[r][c], 0);
  if (rawFormat1 !== rawFormat2) {
    throw new Error('qr_format_copy_mismatch');
  }

  const format = rawFormat1 ^ 0x5412;
  const eccBits = (format >> 13) & 0b11;
  if (eccBits !== 0) {
    throw new Error(`unsupported_qr_ecc_bits:${eccBits}`);
  }
  const maskPattern = (format >> 10) & 0b111;

  const isFunction: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (
        (r <= 8 && c <= 8)
        || (r <= 8 && c >= n - 8)
        || (r >= n - 8 && c <= 8)
        || r === 6
        || c === 6
      ) {
        isFunction[r][c] = true;
      }
      if (version >= 7 && ((r < 6 && c >= n - 11) || (c < 6 && r >= n - 11))) {
        isFunction[r][c] = true;
      }
    }
  }

  const centers = ALIGNMENT_CENTERS[version] ?? [];
  for (const ar of centers) {
    for (const ac of centers) {
      const overlapsFinder =
        (ar <= 8 && ac <= 8)
        || (ar <= 8 && ac >= n - 8)
        || (ar >= n - 8 && ac <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          isFunction[ar + dr][ac + dc] = true;
        }
      }
    }
  }

  const unmaskedBits: number[] = [];
  let upward = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < n; step += 1) {
      const row = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const col = rightCol - dx;
        if (isFunction[row][col]) continue;
        const rawBit = grid[row][col];
        unmaskedBits.push(shouldInvertMask(maskPattern, row, col) ? rawBit ^ 1 : rawBit);
      }
    }
    upward = !upward;
  }

  const codewordCount = Math.floor(unmaskedBits.length / 8);
  const rawCodewords: number[] = [];
  for (let i = 0; i < codewordCount; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) {
      byte = (byte << 1) | unmaskedBits[i * 8 + b];
    }
    rawCodewords.push(byte);
  }

  const maxBlockLen = Math.max(...dataBlocks);
  const blockBuffers: number[][] = dataBlocks.map(() => []);
  let cursor = 0;
  for (let col = 0; col < maxBlockLen; col += 1) {
    for (let b = 0; b < dataBlocks.length; b += 1) {
      if (col < dataBlocks[b]) {
        blockBuffers[b].push(rawCodewords[cursor]);
        cursor += 1;
      }
    }
  }
  const dataCodewords = blockBuffers.flat();

  const dataBits: number[] = [];
  for (const byte of dataCodewords) {
    for (let shift = 7; shift >= 0; shift -= 1) {
      dataBits.push((byte >> shift) & 1);
    }
  }

  let bitPos = 0;
  const readBits = (count: number): number => {
    if (bitPos + count > dataBits.length) {
      throw new Error('qr_bitstream_underflow');
    }
    let val = 0;
    for (let i = 0; i < count; i += 1) {
      val = (val << 1) | dataBits[bitPos + i];
    }
    bitPos += count;
    return val;
  };

  let output = '';
  while (bitPos + 4 <= dataBits.length) {
    const mode = readBits(4);
    if (mode === 0b0000) break;

    if (mode === 0b0001) {
      let remaining = readBits(version <= 9 ? 10 : 12);
      while (remaining >= 3) {
        output += readBits(10).toString(10).padStart(3, '0');
        remaining -= 3;
      }
      if (remaining === 2) {
        output += readBits(7).toString(10).padStart(2, '0');
      } else if (remaining === 1) {
        output += readBits(4).toString(10);
      }
      continue;
    }

    if (mode === 0b0010) {
      let remaining = readBits(version <= 9 ? 9 : 11);
      while (remaining >= 2) {
        const pair = readBits(11);
        output += ALPHANUMERIC_CHARS[Math.floor(pair / 45)] + ALPHANUMERIC_CHARS[pair % 45];
        remaining -= 2;
      }
      if (remaining === 1) {
        output += ALPHANUMERIC_CHARS[readBits(6)];
      }
      continue;
    }

    if (mode === 0b0100) {
      const byteLen = readBits(version <= 9 ? 8 : 16);
      const bytes = new Uint8Array(byteLen);
      for (let i = 0; i < byteLen; i += 1) {
        bytes[i] = readBits(8);
      }
      output += new TextDecoder('utf-8').decode(bytes);
      continue;
    }

    throw new Error(`unsupported_qr_mode:${mode}`);
  }

  return output;
}

interface FilledPdfRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: 'white' | 'black' | 'other';
}

function parseFilledRectsFromStream(streamText: string): FilledPdfRect[] {
  const rects: FilledPdfRect[] = [];
  let fillColor: 'white' | 'black' | 'other' = 'other';
  let pendingRect: { x1: number; y1: number; x2: number; y2: number } | null = null;

  for (const rawLine of streamText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const rgbMatch = /^([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+rg$/.exec(line);
    if (rgbMatch) {
      const r = Number(rgbMatch[1]);
      const g = Number(rgbMatch[2]);
      const b = Number(rgbMatch[3]);
      fillColor =
        r >= 0.99 && g >= 0.99 && b >= 0.99
          ? 'white'
          : r <= 0.01 && g <= 0.01 && b <= 0.01
            ? 'black'
            : 'other';
      continue;
    }

    const grayMatch = /^([-\d.]+)\s+g$/.exec(line);
    if (grayMatch) {
      const v = Number(grayMatch[1]);
      fillColor = v >= 0.99 ? 'white' : v <= 0.01 ? 'black' : 'other';
      continue;
    }

    const rectMatch = /^([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+re(?:\s+(f\*?|F|B\*?|S))?$/.exec(
      line,
    );
    if (rectMatch) {
      const x = Number(rectMatch[1]);
      const y = Number(rectMatch[2]);
      const w = Number(rectMatch[3]);
      const h = Number(rectMatch[4]);
      const normalized = {
        x1: Math.min(x, x + w),
        y1: Math.min(y, y + h),
        x2: Math.max(x, x + w),
        y2: Math.max(y, y + h),
      };
      const op = rectMatch[5];
      if (op) {
        if (op !== 'S') {
          rects.push({ ...normalized, color: fillColor });
        }
        pendingRect = null;
      } else {
        pendingRect = normalized;
      }
      continue;
    }

    if (pendingRect) {
      if (/^(f\*?|F|B\*?)$/.test(line)) {
        rects.push({ ...pendingRect, color: fillColor });
      }
      pendingRect = null;
    }
  }

  return rects;
}

// ISO/IEC 18004 mandates a 4-module quiet zone. drawCanonicalQrCode paints the white square
// (the whole `size` box) as [4 quiet modules | n QR modules | 4 quiet modules] per axis, so the
// module pitch is side / (n + 2 * 4) and QR module (0,0) starts 4 pitches inside the white box.
const QR_QUIET_ZONE_MODULES = 4;

function decodeQrsFromPdfPageStream(streamText: string): string[] {
  const rects = parseFilledRectsFromStream(streamText);
  const whiteSquares = rects.filter((rect) => {
    if (rect.color !== 'white') return false;
    const w = rect.x2 - rect.x1;
    const h = rect.y2 - rect.y1;
    return Math.abs(w - h) <= 0.5 && w >= 30 && w <= 150;
  });

  const decoded: string[] = [];
  const candidateDimensions = [21, 25, 29, 33, 37, 41, 45, 49, 53, 57];

  for (const box of whiteSquares) {
    const side = box.x2 - box.x1;
    const blackModules = rects.filter((rect) => {
      if (rect.color !== 'black') return false;
      const w = rect.x2 - rect.x1;
      const h = rect.y2 - rect.y1;
      if (Math.abs(w - h) > 0.35 || w > side / 15) return false;
      const cx = (rect.x1 + rect.x2) / 2;
      const cy = (rect.y1 + rect.y2) / 2;
      return cx >= box.x1 && cx <= box.x2 && cy >= box.y1 && cy <= box.y2;
    });
    if (blackModules.length < 100) continue;

    for (const n of candidateDimensions) {
      const pitch = side / (n + QR_QUIET_ZONE_MODULES * 2);
      const grid: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0));
      let aligned = true;
      for (const mod of blackModules) {
        const cx = (mod.x1 + mod.x2) / 2;
        const cy = (mod.y1 + mod.y2) / 2;
        // Any black module that lands inside the quiet zone gives row/col < 0 or >= n and
        // rejects this candidate, so the quiet zone stays enforced as empty white.
        const colFloat = (cx - box.x1) / pitch - QR_QUIET_ZONE_MODULES;
        const rowFloat = (box.y2 - cy) / pitch - QR_QUIET_ZONE_MODULES;
        const col = Math.floor(colFloat);
        const row = Math.floor(rowFloat);
        if (
          row < 0
          || row >= n
          || col < 0
          || col >= n
          || Math.abs(colFloat - (col + 0.5)) > 0.25
          || Math.abs(rowFloat - (row + 0.5)) > 0.25
        ) {
          aligned = false;
          break;
        }
        grid[row][col] = 1;
      }
      if (!aligned || !hasAllFinderPatterns(grid)) continue;
      decoded.push(decodeQrMatrix(grid));
      break;
    }
  }

  return decoded;
}

/**
 * Extracts and decodes the vector QR payload(s) for EVERY page of a generated PDF.
 */
function extractPerPageQrPayloads(pdfBuffer: Uint8Array): Array<{ page: number; qrs: string[] }> {
  const pdfText = Buffer.from(pdfBuffer).toString('latin1');
  const objects = new Map<number, string>();
  const objRegex = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = objRegex.exec(pdfText)) !== null) {
    objects.set(Number(objMatch[1]), objMatch[2]);
  }

  const pageObjIds: number[] = [];
  for (const body of objects.values()) {
    if (/\/Type\s*\/Pages\b/.test(body)) {
      const kidsMatch = /\/Kids\s*\[([^\]]+)\]/.exec(body);
      if (kidsMatch) {
        const refRegex = /(\d+)\s+0\s+R/g;
        let refMatch: RegExpExecArray | null;
        while ((refMatch = refRegex.exec(kidsMatch[1])) !== null) {
          pageObjIds.push(Number(refMatch[1]));
        }
      }
      break;
    }
  }

  return pageObjIds.map((pageObjId, idx) => {
    const pageBody = objects.get(pageObjId) ?? '';
    const contentIds: number[] = [];
    const singleContent = /\/Contents\s+(\d+)\s+0\s+R/.exec(pageBody);
    if (singleContent) {
      contentIds.push(Number(singleContent[1]));
    } else {
      const arrayContent = /\/Contents\s*\[([^\]]+)\]/.exec(pageBody);
      if (arrayContent) {
        const refRegex = /(\d+)\s+0\s+R/g;
        let refMatch: RegExpExecArray | null;
        while ((refMatch = refRegex.exec(arrayContent[1])) !== null) {
          contentIds.push(Number(refMatch[1]));
        }
      }
    }

    const combinedStream = contentIds
      .map((contentId) => {
        const contentBody = objects.get(contentId) ?? '';
        const streamStart = contentBody.indexOf('stream');
        const streamEnd = contentBody.lastIndexOf('endstream');
        if (streamStart < 0 || streamEnd < 0) return '';
        let dataStart = streamStart + 'stream'.length;
        if (contentBody[dataStart] === '\r' && contentBody[dataStart + 1] === '\n') {
          dataStart += 2;
        } else if (contentBody[dataStart] === '\n') {
          dataStart += 1;
        }
        const rawStream = contentBody.slice(dataStart, streamEnd).replace(/\r?\n$/, '');
        if (/\/FlateDecode\b/.test(contentBody.slice(0, streamStart))) {
          return inflateSync(Buffer.from(rawStream, 'latin1')).toString('latin1');
        }
        return rawStream;
      })
      .join('\n');

    return {
      page: idx + 1,
      qrs: decodeQrsFromPdfPageStream(combinedStream),
    };
  });
}

function makeAnonymizedFarmalinkInput(
  overrides: Partial<PrescriptionPdfInput> = {},
): PrescriptionPdfInput {
  return {
    prescriptionId: FIXTURE_RX_ID,
    existingCuir: FIXTURE_CUIR_0268,
    issuedAt: '2026-12-31T10:00:00.000Z',
    expiresAt: '2027-01-30T10:00:00.000Z',
    diagnosis: 'DIAGNOSTICO_CLINICO_CONFIDENCIAL_FIXTURE',
    requireVisualSignatureAssets: true,
    signatureMethodLabel: 'FIRMA ELECTRÓNICA ATRIBUTIVA',
    externalPrescription: {
      provider: 'farmalink',
      number: FIXTURE_FARMALINK_NUMBER,
      displayLabel: 'RECETA FARMALINK',
      legend: 'Número de receta para validación online en farmacia',
    },
    medication: {
      genericName: 'AMOXICILINA',
      dosage: '500 MG',
      presentation: 'Comprimidos',
      quantity: 1,
      instructions: 'Tomar 1 comprimido cada 8 horas durante 7 días',
    },
    patient: {
      name: 'PACIENTE_CONFIDENCIAL_FIXTURE',
      dni: '30999888',
      cuil: '27309998884',
      dateOfBirth: '1990-06-14',
      sex: 'Femenino',
      affiliateCredential: FIXTURE_PAN,
      insuranceEntityCode: 7110,
      insurancePlan: 'NO POSEE',
      address: 'Calle Anonimizada 123, CABA',
    },
    prescriber: {
      name: 'Dr. Profesional Anonimizado',
      license: 'MN 154200',
      licenseJurisdiction: 'MN',
      licenseEntity: 'Ministerio de Salud',
      refeps: '54122333444',
      specialty: 'Clinica Medica',
      professionalAddress: 'Consultorio Anonimizado 456, CABA',
      signatureBytes: SYNTHETIC_PNG_BYTES,
      stampBytes: SYNTHETIC_PNG_BYTES,
    },
    ...overrides,
  };
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function chainOf(result: unknown) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => ({ data: result, error: null })),
  };
  return chain;
}

function makeVerifyCtx(cuir: string): Parameters<typeof verifyGET>[0] {
  return {
    params: { cuir },
    request: new Request(`http://localhost/api/verify/${encodeURIComponent(cuir)}`),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof verifyGET>[0];
}

describe('Issue #1542: PDF Receta QR -> URL canónica de verificación AutaMedica', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('decodes the exact canonical verify URL from QRCode.create matrices (decoder sanity)', () => {
    for (const identifier of [FIXTURE_CUIR_0268, FIXTURE_BR_CODE, 'AR-20250401-A1B2C3D4']) {
      const expectedUrl = buildCanonicalVerifyUrl(identifier);
      const qr = QRCode.create(expectedUrl, { errorCorrectionLevel: 'M' });
      const n = qr.modules.size;
      const grid: number[][] = Array.from({ length: n }, (_, r) =>
        Array.from({ length: n }, (__, c) => (qr.modules.data[r * n + c] ? 1 : 0)),
      );
      expect(decodeQrMatrix(grid)).toBe(expectedUrl);
    }
  });

  it('decodes 2/2 pages of a standard anonymized Farmalink PDF and verifies both QRs open the exact same canonical AutaMedica URL (never bare CUIR/PAN/receipt)', async () => {
    const expectedUrl = buildCanonicalVerifyUrl(FIXTURE_CUIR_0268);
    const artifacts = await generatePrescriptionPdf(makeAnonymizedFarmalinkInput());
    const perPage = extractPerPageQrPayloads(artifacts.pdfBuffer);

    expect(perPage).toHaveLength(2);
    const decodedValidPages = perPage.filter(
      (entry) => entry.qrs.length === 1 && entry.qrs[0] === expectedUrl,
    );
    expect(decodedValidPages).toHaveLength(2);

    for (const entry of perPage) {
      expect(entry.qrs).toEqual([expectedUrl]);
      const parsed = parseCanonicalVerifyUrl(entry.qrs[0]);
      expect(parsed).toEqual({ url: expectedUrl, identifier: FIXTURE_CUIR_0268 });
      // Regression: QR never contains a bare number (CUIR, Farmalink receipt, or PAN)
      expect(/^\d+$/.test(entry.qrs[0])).toBe(false);
      expect(entry.qrs[0]).not.toBe(FIXTURE_CUIR_0268);
      expect(entry.qrs[0]).not.toBe(FIXTURE_FARMALINK_NUMBER);
      expect(entry.qrs[0]).not.toBe(FIXTURE_PAN);
    }
  });

  it('decodes 3/3 pages with the identical canonical verification QR when long clinical notes overflow page 1', async () => {
    const expectedUrl = buildCanonicalVerifyUrl(FIXTURE_CUIR_0268);
    const longNotes = Array.from(
      { length: 24 },
      (_, idx) => `Observación clínica anonimizada línea ${idx + 1}: control evolutivo y pautas de alarma.`,
    ).join(' ');

    const artifacts = await generatePrescriptionPdf(
      makeAnonymizedFarmalinkInput({ notes: longNotes }),
    );
    const perPage = extractPerPageQrPayloads(artifacts.pdfBuffer);

    expect(perPage.length).toBeGreaterThanOrEqual(3);
    const matchingPages = perPage.filter(
      (entry) => entry.qrs.length === 1 && entry.qrs[0] === expectedUrl,
    );
    expect(matchingPages).toHaveLength(perPage.length);
  });

  it('decodes the QR from the generated PDF and resolves it via GET /api/verify/[cuir] without leaking clinical or patient PII', async () => {
    const artifacts = await generatePrescriptionPdf(makeAnonymizedFarmalinkInput());
    const perPage = extractPerPageQrPayloads(artifacts.pdfBuffer);
    expect(perPage).toHaveLength(2);
    expect(perPage[0].qrs[0]).toBe(perPage[1].qrs[0]);

    const parsedQr = assertCanonicalVerifyUrl(perPage[0].qrs[0]);
    expect(parsedQr.url).toBe(`${CANONICAL_VERIFY_ORIGIN}${CANONICAL_VERIFY_PATH_PREFIX}${FIXTURE_CUIR_0268}`);
    expect(parsedQr.identifier).toBe(FIXTURE_CUIR_0268);

    const pdfBytes = artifacts.pdfBuffer;
    const pdfHash = sha256Hex(pdfBytes);
    const issuedAt = new Date(Date.now() - 60_000).toISOString();
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const storagePath = `AR/${FIXTURE_RX_ID}/00000000-0000-4000-8000-000000001542.pdf`;

    const rxRow = {
      id: FIXTURE_RX_ID,
      doctor_id: 'doctor-fixture-1542',
      status: 'active',
      country_code: 'AR',
      cuir: FIXTURE_CUIR_0268,
      vendor_name: 'farmalink',
      vendor_id: FIXTURE_FARMALINK_NUMBER,
      signature_method: 'electronic_verified',
      is_controlled_substance: false,
      pdf_storage_path: storagePath,
      pdf_sha256: pdfHash,
      pdf_byte_length: pdfBytes.byteLength,
      pdf_integrity_captured_at: issuedAt,
      pdf_issued_at: issuedAt,
      pdf_integrity_effective_at: issuedAt,
      pdf_author_license: 'MN 154200',
      pdf_author_user_id: 'doctor-user-1542',
      pdf_format_version: '1',
    };

    const receipt = {
      pdfPath: storagePath,
      signature_hash: pdfHash,
      country: 'AR',
      doctor_id: rxRow.doctor_id,
      license_number: rxRow.pdf_author_license,
      cuir: FIXTURE_CUIR_0268,
      signature_method: 'electronic_verified',
      pdf_format_version: '1',
      byte_length: pdfBytes.byteLength,
      issued_at: issuedAt,
      effective_at: issuedAt,
      expires_at: expiresAt,
      provider: 'farmalink',
      vendor_id: FIXTURE_FARMALINK_NUMBER,
      operation: 'initial',
      attempt_id: FIXTURE_ATTEMPT_ID,
    };

    const signature = {
      ...receipt,
      document_hash: pdfHash,
      method: 'ELECTRONIC_ATTRIBUTABLE',
      signature_image_sha256: 'a'.repeat(64),
      stamp_image_sha256: 'b'.repeat(64),
      cert_fingerprint: null,
      refeps_id: '54122333444',
      certificate_policy: 'electronic_attributable_refeps_sss',
      emission_mode: 'farmalink_provider_live',
      farmalink_dispatch_status: 'farmalink_confirmed',
    };

    const eventBase = { timestamp: issuedAt, signature_hash: pdfHash, user_id: rxRow.pdf_author_user_id };

    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') {
        const rxChain = chainOf(null);
        rxChain.eq = vi.fn((col: string, val: unknown) =>
          col === 'cuir' && val === FIXTURE_CUIR_0268 ? chainOf(rxRow) : chainOf(null),
        );
        return rxChain;
      }
      if (table === 'farmalink_issue_attempts') {
        return chainOf({
          attempt_id: FIXTURE_ATTEMPT_ID,
          state: 'confirmed',
          response_code: '00',
          vendor_id: FIXTURE_FARMALINK_NUMBER,
          artifact_path: storagePath,
          artifact_sha256: pdfHash,
          issue_snapshot: { providerBaseUrl: FARMALINK_PRODUCTION_BASE_URL },
        });
      }
      if (table === 'prescription_audit_events') {
        const audit = chainOf(null);
        audit.eq = vi.fn((field: string, value: string) => {
          if (field !== 'event_type') return audit;
          if (value === 'issued') return chainOf({ ...eventBase, metadata: receipt });
          if (value === 'ACT_ELECTRONIC_SIGNATURE') return chainOf({ ...eventBase, metadata: signature });
          return chainOf(null);
        });
        return audit;
      }
      return chainOf(null);
    });
    adminMock.rpc.mockResolvedValue({ data: true, error: null });
    adminMock.storage.from.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: new Blob([pdfBytes.slice().buffer]),
        error: null,
      }),
    });

    // Positive: identifier decoded directly from PDF QR validates the prescription
    const okRes = await verifyGET(makeVerifyCtx(parsedQr.identifier));
    expect(okRes.status).toBe(200);
    const okText = await okRes.text();
    const okJson = JSON.parse(okText);
    expect(okJson.data).toEqual({
      valid: true,
      documentType: 'prescription',
      prescription: {
        integrity: 'verified',
        countryCode: 'AR',
        signatureMethod: 'electronic_verified',
        prescriberLicense: 'MN 154200',
        vendorName: 'farmalink',
        verificationState: 'vigente',
      },
    });
    // Zero unnecessary clinical or patient PII leaked
    expect(okText).not.toContain('PACIENTE_CONFIDENCIAL_FIXTURE');
    expect(okText).not.toContain('DIAGNOSTICO_CLINICO_CONFIDENCIAL_FIXTURE');
    expect(okText).not.toContain('30999888');
    expect(okText).not.toContain('AMOXICILINA');

    // Negative: non-existent CUIR, Farmalink receipt number, PAN, and malformed codes fail closed
    for (const badIdentifier of [
      '02680042020102000000000000000000000099999',
      FIXTURE_FARMALINK_NUMBER,
      FIXTURE_PAN,
      ` ${FIXTURE_CUIR_0268} `,
      'formato-invalido-!!!',
    ]) {
      const negRes = await verifyGET(makeVerifyCtx(badIdentifier));
      expect(negRes.status).toBe(200);
      const negJson = await negRes.json();
      expect(negJson.data).toEqual({
        valid: false,
        prescription: null,
        certificate: null,
        medicalOrder: null,
      });
    }
  });

  it('decodes 1/1 page QR on a Brazilian internal prescription PDF and rejects missing/non-canonical URLs', () => {
    const expectedUrl = buildCanonicalVerifyUrl(FIXTURE_BR_CODE);
    const brPdf = generateBrazilPrescriptionPdf({
      prescriptionId: FIXTURE_RX_ID,
      model: 'simples',
      patient: { name: 'Paciente BR Fixture', cpf: '52998224725' },
      prescriber: {
        name: 'Dr. Medico BR Fixture',
        crm: '12345',
        uf: 'RS',
        cpf: '11144477735',
        signatureBytes: SYNTHETIC_PNG_BYTES,
        stampBytes: SYNTHETIC_PNG_BYTES,
      },
      medications: [
        {
          genericName: 'DIPIRONA',
          dosage: '500 mg',
          presentation: 'Comprimidos',
          quantity: 1,
          instructions: 'Tomar 1 comprimido se dor',
        },
      ],
      issuedAt: '2026-12-31T10:00:00.000Z',
      expiresAt: '2027-01-30T10:00:00.000Z',
      verificationUrl: expectedUrl,
    });

    const perPage = extractPerPageQrPayloads(brPdf);
    expect(perPage).toHaveLength(1);
    expect(perPage[0].qrs).toEqual([expectedUrl]);

    const insecureOrigin = CANONICAL_VERIFY_ORIGIN.replace('https://', 'http://');
    const foreignOrigin = ['https://', 'other', '.', 'invalid'].join('');
    for (const invalidUrl of [
      undefined,
      '',
      FIXTURE_BR_CODE,
      FIXTURE_CUIR_0268,
      `${insecureOrigin}${CANONICAL_VERIFY_PATH_PREFIX}${FIXTURE_BR_CODE}`,
      `${foreignOrigin}${CANONICAL_VERIFY_PATH_PREFIX}${FIXTURE_BR_CODE}`,
    ]) {
      expect(() =>
        generateBrazilPrescriptionPdf({
          prescriptionId: FIXTURE_RX_ID,
          model: 'simples',
          patient: { name: 'Paciente BR Fixture', cpf: '52998224725' },
          prescriber: {
            name: 'Dr. Medico BR Fixture',
            crm: '12345',
            uf: 'RS',
            cpf: '11144477735',
            signatureBytes: SYNTHETIC_PNG_BYTES,
            stampBytes: SYNTHETIC_PNG_BYTES,
          },
          medications: [],
          issuedAt: '2026-12-31T10:00:00.000Z',
          expiresAt: '2027-01-30T10:00:00.000Z',
          verificationUrl: invalidUrl,
        }),
      ).toThrow('prescription_qr_url_invalid');
    }
  });

  it('fails closed with actionable errors before delivering a PDF when verifiable CUIR is missing or invalid', async () => {
    // Explicit blank CUIR on AR prescription
    await expect(
      generatePrescriptionPdf(
        makeAnonymizedFarmalinkInput({
          externalPrescription: undefined,
          existingCuir: '   ',
        }),
      ),
    ).rejects.toThrow('prescription_verifiable_cuir_required');

    // Bare PAN or Farmalink receipt number passed as CUIR on non-Farmalink PDF
    await expect(
      generatePrescriptionPdf(
        makeAnonymizedFarmalinkInput({
          externalPrescription: undefined,
          existingCuir: FIXTURE_PAN,
        }),
      ),
    ).rejects.toThrow('prescription_verifiable_cuir_required');

    await expect(
      generatePrescriptionPdf(
        makeAnonymizedFarmalinkInput({
          externalPrescription: undefined,
          existingCuir: FIXTURE_FARMALINK_NUMBER,
        }),
      ),
    ).rejects.toThrow('prescription_verifiable_cuir_required');

    // Empty CUIR returned by RCTA registration must never emit a QR-less PDF
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValueOnce({
      cuir: '',
      registrationId: 'rcta-empty',
      timestamp: '2026-12-31T10:00:00.000Z',
      evidenceHash: 'empty',
    });
    await expect(
      generatePrescriptionPdf(
        makeAnonymizedFarmalinkInput({
          externalPrescription: undefined,
          existingCuir: undefined,
        }),
      ),
    ).rejects.toThrow('prescription_verifiable_cuir_required');

    // Direct helper contract: rejects bare PAN/receipt and non-canonical inputs
    expect(() =>
      resolvePrescriptionVerificationQrTarget({
        cuir: FIXTURE_PAN,
        isFarmalinkPdf: true,
        externalReceiptNumber: FIXTURE_FARMALINK_NUMBER,
        affiliateCredential: FIXTURE_PAN,
      }),
    ).toThrow('farmalink_canonical_cuir_0268_required');

    // Care guide page fails closed if called without canonical URL
    const palette = resolvePrescriptionPalette('neutral');
    expect(() =>
      renderPatientCareGuidePage(
        new jsPDF(),
        makeAnonymizedFarmalinkInput(),
        palette,
        FIXTURE_CUIR_0268,
        16,
        178,
      ),
    ).toThrow('invalid_canonical_verify_qr_url');

    // Low-level QR drawer rejects bare numbers, query params, HTTP, and foreign hosts
    const insecureOrigin = CANONICAL_VERIFY_ORIGIN.replace('https://', 'http://');
    const foreignOrigin = ['https://', 'other', '.', 'invalid'].join('');
    for (const badQrValue of [
      '',
      FIXTURE_CUIR_0268,
      FIXTURE_FARMALINK_NUMBER,
      FIXTURE_PAN,
      `${CANONICAL_VERIFY_ORIGIN}${CANONICAL_VERIFY_PATH_PREFIX}`,
      `${CANONICAL_VERIFY_ORIGIN}${CANONICAL_VERIFY_PATH_PREFIX}${FIXTURE_CUIR_0268}?x=1`,
      `${insecureOrigin}${CANONICAL_VERIFY_PATH_PREFIX}${FIXTURE_CUIR_0268}`,
      `${foreignOrigin}${CANONICAL_VERIFY_PATH_PREFIX}${FIXTURE_CUIR_0268}`,
    ]) {
      expect(() => drawCanonicalQrCode(new jsPDF(), badQrValue, 10, 10, 28)).toThrow(
        'invalid_canonical_verify_qr_url',
      );
    }
  });
});
