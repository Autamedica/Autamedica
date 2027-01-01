import { getServerEnvOrDefault } from '@autamedica/shared';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { getRuntimeEnvValue, resolvePublicSupabaseEnv } from '@/lib/runtime-env';
import { resolveDocumentDemoPolicy } from '@/lib/admin/country-qa-governance';
import {
  assertCertificateImage,
  certificateAssetPath,
  certificateSha256,
} from './certificate-electronic-assets';

export const A4_PAGE_WIDTH = 210;
export const A4_PAGE_HEIGHT = 297;
export const A4_MARGIN_X = 16;
export const A4_CONTENT_WIDTH = A4_PAGE_WIDTH - A4_MARGIN_X * 2; // 178mm
export const A4_SAFE_BOTTOM_Y = 282;
export const OFFICIAL_RENAPDIS_RL_NUMBER = 'RL-2026-47574120-APN-SSVEIYES#MS';

export type PdfImageFormat = 'PNG' | 'JPEG' | 'WEBP';

export interface MedicalDocumentsStorageClient {
  from: (bucket: string) => {
    download: (path: string) => Promise<{ data: Blob | null; error: unknown }>;
  };
}

export interface LoadedDoctorVisualAssets {
  signatureBytes?: Uint8Array;
  stampBytes?: Uint8Array;
  signatureSha256?: string;
  stampSha256?: string;
  signaturePath?: string;
  stampPath?: string;
}

export interface LoadDoctorVisualAssetsInput {
  adminStorage: MedicalDocumentsStorageClient;
  storageOrigin?: string;
  userId: string;
  doctorId: string;
  signatureUrl?: string | null;
  stampUrl?: string | null;
  requireSignature?: boolean;
  requireStamp?: boolean;
}

export function sanitizeClinicalPdfText<T extends string | null | undefined>(
  text: T,
): T extends string ? string : undefined {
  if (text === undefined || text === null) {
    return undefined as T extends string ? string : undefined;
  }
  const normalized = text
    .replace(/[\u201c\u201d\u201e\u201f\u00ab\u00bb]/g, '"')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u00a0/g, ' ');

  return normalized
    .split('')
    .filter((char) => char.charCodeAt(0) <= 255)
    .join('') as T extends string ? string : undefined;
}

export function formatClinicalDate(iso: string): string {
  const dateOnly = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return sanitizeClinicalPdfText(iso);
  }
  return parsed.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatPatientSex(value?: string): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (['female', 'f', 'femenino', 'mujer'].includes(normalized)) return 'Femenino';
  if (['male', 'm', 'masculino', 'hombre'].includes(normalized)) return 'Masculino';
  if (['other', 'otro', 'otra', 'no_binario', 'no binario'].includes(normalized)) return 'Otro';
  if (['prefer_not_to_say', 'prefiero_no_decir'].includes(normalized)) return 'No especificado';
  return sanitizeClinicalPdfText(value);
}

export function isDemoCredentialValue(value?: string | null): boolean {
  if (!value) return false;
  const normalized = value.trim().toUpperCase();
  if (!normalized) return false;
  return normalized.startsWith('DEMO') || /(^|[-_\s/])DEMO($|[-_\s/0-9])/i.test(normalized);
}

export function sanitizeProductionRefeps(value?: string | null): string | undefined {
  const cleaned = sanitizeClinicalPdfText(value)?.trim();
  if (!cleaned || isDemoCredentialValue(cleaned)) {
    return undefined;
  }
  return cleaned;
}

export const CANONICAL_VERIFY_ORIGIN = 'https://www.autamedica.com';
export const CANONICAL_VERIFY_PATH_PREFIX = '/verify/';
const VERIFICATION_IDENTIFIER_RE = /^[A-Za-z0-9._-]{1,128}$/;

export function isValidVerificationIdentifier(identifier: string): boolean {
  if (typeof identifier !== 'string') return false;
  if (identifier === '.' || identifier === '..') return false;
  return VERIFICATION_IDENTIFIER_RE.test(identifier);
}

export function buildCanonicalVerifyUrl(identifier: string): string {
  const trimmed = typeof identifier === 'string' ? identifier.trim() : '';
  if (!isValidVerificationIdentifier(trimmed)) {
    throw new Error('invalid_verification_identifier');
  }
  return `${CANONICAL_VERIFY_ORIGIN}${CANONICAL_VERIFY_PATH_PREFIX}${encodeURIComponent(trimmed)}`;
}

export function parseCanonicalVerifyUrl(
  value: string,
): { url: string; identifier: string } | null {
  if (typeof value !== 'string' || !value?.trim() || value.trim() !== value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:'
    || parsed.origin !== CANONICAL_VERIFY_ORIGIN
    || parsed.username
    || parsed.password
    || parsed.search
    || parsed.hash
    || !parsed.pathname.startsWith(CANONICAL_VERIFY_PATH_PREFIX)
  ) {
    return null;
  }
  const rawSegment = parsed.pathname.slice(CANONICAL_VERIFY_PATH_PREFIX.length);
  if (!rawSegment || rawSegment.includes('/')) return null;
  let identifier: string;
  try {
    identifier = decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
  if (!isValidVerificationIdentifier(identifier)) return null;
  const canonicalUrl = buildCanonicalVerifyUrl(identifier);
  if (value !== canonicalUrl) return null;
  return { url: canonicalUrl, identifier };
}

export function assertCanonicalVerifyUrl(value: string): { url: string; identifier: string } {
  const parsed = parseCanonicalVerifyUrl(value);
  if (!parsed) {
    throw new Error('invalid_canonical_verify_qr_url');
  }
  return parsed;
}

export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function detectPdfImageFormat(
  buffer: ArrayBuffer | Uint8Array,
  contentType = '',
): PdfImageFormat | null {
  const normalizedContentType = contentType.toLowerCase();
  if (normalizedContentType.includes('png')) return 'PNG';
  if (normalizedContentType.includes('jpeg') || normalizedContentType.includes('jpg')) return 'JPEG';
  if (normalizedContentType.includes('webp')) return 'WEBP';

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'PNG';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'JPEG';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'WEBP';
  }
  return null;
}

export function mimeForPdfImageFormat(format: PdfImageFormat): string {
  if (format === 'JPEG') return 'image/jpeg';
  if (format === 'WEBP') return 'image/webp';
  return 'image/png';
}

export async function loadAutamedicaLogoImage(): Promise<{ dataUrl: string; format: PdfImageFormat } | null> {
  const appUrl =
    getRuntimeEnvValue('PUBLIC_APP_URL') ??
    import.meta.env?.PUBLIC_APP_URL ??
    'https://www.autamedica.com';
  const logoUrl = new URL('/logo.png', appUrl).toString();

  try {
    const response = await fetch(logoUrl);
    if (!response.ok) return null;

    const buffer = await response.arrayBuffer();
    const format = detectPdfImageFormat(buffer, response.headers.get('content-type') ?? '');
    if (!format) return null;

    const base64 = arrayBufferToBase64(buffer);
    return { dataUrl: `data:${mimeForPdfImageFormat(format)};base64,${base64}`, format };
  } catch {
    return null;
  }
}

export function safeAddPdfImage(
  doc: jsPDF,
  imageData: string | Uint8Array,
  format: string,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  try {
    doc.addImage(imageData, format, x, y, width, height);
    return true;
  } catch {
    return false;
  }
}

export function embedPdfVisualAsset(
  doc: jsPDF,
  bytes: Uint8Array,
  box: { x: number; y: number; width: number; height: number },
): boolean {
  if (!bytes || bytes.length < 12) return false;
  try {
    const props = doc.getImageProperties(bytes);
    if (props.width > 0 && props.height > 0) {
      const scale = Math.min(box.width / props.width, box.height / props.height);
      const drawWidth = props.width * scale;
      const drawHeight = props.height * scale;
      const offsetX = box.x + (box.width - drawWidth) / 2;
      const offsetY = box.y + (box.height - drawHeight) / 2;
      doc.addImage(bytes, props.fileType, offsetX, offsetY, drawWidth, drawHeight);
      return true;
    }
  } catch {
    // Fallback below for codecs where jsPDF.getImageProperties fails on raw Uint8Array
  }

  const format = detectPdfImageFormat(bytes);
  if (!format) return false;
  const dataUrl = `data:${mimeForPdfImageFormat(format)};base64,${arrayBufferToBase64(bytes)}`;
  return safeAddPdfImage(doc, dataUrl, format, box.x, box.y, box.width, box.height);
}

export function resolveOwnedDoctorAssetPath(
  value: string,
  storageOrigin: string,
  userId: string,
  doctorId: string,
  type: 'signature' | 'stamp',
): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(type === 'signature' ? 'missing_doctor_signature' : 'missing_doctor_stamp');
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return certificateAssetPath(trimmed, storageOrigin, userId, doctorId, type);
  }
  const normalized = trimmed.replace(/^\/+/, '').replace(/^medical-documents\//, '');
  const expected = `${userId}/signatures/${doctorId}/${type}.`;
  if (
    !normalized.startsWith(expected) ||
    !/\.(png|jpg|jpeg|webp)$/i.test(normalized) ||
    normalized.includes('..') ||
    normalized.slice(expected.length).includes('/')
  ) {
    throw new Error('certificate_asset_not_owned');
  }
  return normalized;
}

export async function loadDoctorVisualAssets(
  input: LoadDoctorVisualAssetsInput,
): Promise<LoadedDoctorVisualAssets> {
  const requireSignature = input.requireSignature !== false;
  const requireStamp = input.requireStamp !== false;
  const storageOrigin = input.storageOrigin?.trim() || resolvePublicSupabaseEnv().publicSupabaseUrl;

  const loadSingleAsset = async (
    value: string | null | undefined,
    type: 'signature' | 'stamp',
    required: boolean,
  ): Promise<{ bytes: Uint8Array; sha256: string; path: string } | null> => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed) {
      if (required) {
        throw new Error(type === 'signature' ? 'missing_doctor_signature' : 'missing_doctor_stamp');
      }
      return null;
    }

    let path: string;
    try {
      path = resolveOwnedDoctorAssetPath(trimmed, storageOrigin, input.userId, input.doctorId, type);
    } catch {
      throw new Error(type === 'signature' ? 'doctor_signature_asset_unavailable' : 'doctor_stamp_asset_unavailable');
    }

    const { data, error } = await input.adminStorage.from('medical-documents').download(path);
    if (error || !data) {
      throw new Error(type === 'signature' ? 'doctor_signature_asset_unavailable' : 'doctor_stamp_asset_unavailable');
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    try {
      assertCertificateImage(bytes);
    } catch {
      throw new Error(type === 'signature' ? 'doctor_signature_asset_unavailable' : 'doctor_stamp_asset_unavailable');
    }
    return {
      bytes,
      sha256: await certificateSha256(bytes),
      path,
    };
  };

  const [signature, stamp] = await Promise.all([
    loadSingleAsset(input.signatureUrl, 'signature', requireSignature),
    loadSingleAsset(input.stampUrl, 'stamp', requireStamp),
  ]);

  return {
    signatureBytes: signature?.bytes,
    stampBytes: stamp?.bytes,
    signatureSha256: signature?.sha256,
    stampSha256: stamp?.sha256,
    signaturePath: signature?.path,
    stampPath: stamp?.path,
  };
}

const QR_QUIET_ZONE_MODULES = 4;

export function drawCanonicalQrCode(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  size: number,
): void {
  const { url } = assertCanonicalVerifyUrl(text);
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const numModules = qr.modules.size;
  const totalModules = numModules + QR_QUIET_ZONE_MODULES * 2;
  const moduleSize = size / totalModules;
  const qrOriginX = x + QR_QUIET_ZONE_MODULES * moduleSize;
  const qrOriginY = y + QR_QUIET_ZONE_MODULES * moduleSize;

  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, size, size, 'F');

  doc.setFillColor(0, 0, 0);
  const marginOffset = 0.005;
  for (let row = 0; row < numModules; row += 1) {
    for (let col = 0; col < numModules; col += 1) {
      if (qr.modules.data[row * numModules + col]) {
        doc.rect(
          qrOriginX + col * moduleSize - marginOffset,
          qrOriginY + row * moduleSize - marginOffset,
          moduleSize + 2 * marginOffset,
          moduleSize + 2 * marginOffset,
          'F',
        );
      }
    }
  }
}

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

export function buildCode128BValues(value: string): number[] {
  const sanitized = value.replace(/[^\x20-\x7e]/g, '').slice(0, 48);
  const dataValues = Array.from(sanitized).map((char) => char.charCodeAt(0) - 32);
  const checksum = dataValues.reduce((sum, code, index) => sum + code * (index + 1), 104) % 103;
  return [104, ...dataValues, checksum, 106];
}

export function drawCode128Barcode(
  doc: jsPDF,
  value: string,
  x: number,
  y: number,
  width: number,
  height: number,
  color: [number, number, number] = [15, 23, 42],
): void {
  const codes = buildCode128BValues(value);
  const moduleCount = codes.reduce(
    (sum, code) =>
      sum +
      CODE128_PATTERNS[code]
        .split('')
        .reduce((inner, digit) => inner + Number(digit), 0),
    0,
  );
  const moduleWidth = width / moduleCount;
  let cursor = x;

  doc.setFillColor(color[0], color[1], color[2]);
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let i = 0; i < pattern.length; i += 1) {
      const segmentWidth = Number(pattern[i]) * moduleWidth;
      if (i % 2 === 0) {
        doc.rect(cursor, y, segmentWidth, height, 'F');
      }
      cursor += segmentWidth;
    }
  }
}

export function ensureClinicalSpace(
  doc: jsPDF,
  currentY: number,
  requiredHeight: number,
  topMargin = 20,
  bottomLimit = 266,
): number {
  if (currentY + requiredHeight <= bottomLimit) {
    return currentY;
  }
  doc.addPage();
  return topMargin;
}

export function getRenapdisLegajo(): string {
  return (
    getRuntimeEnvValue('RENAPDIS_RL_NUMBER') ??
    getServerEnvOrDefault('RENAPDIS_RL_NUMBER', OFFICIAL_RENAPDIS_RL_NUMBER) ??
    OFFICIAL_RENAPDIS_RL_NUMBER
  );
}

export interface ClinicalSignatureSectionOptions {
  marginLeft?: number;
  contentWidth?: number;
  y: number;
  signatureBytes?: Uint8Array;
  stampBytes?: Uint8Array;
  signatureImageUrl?: string;
  stampImageUrl?: string;
  requireVisualSignatureAssets?: boolean;
  allowStampPlaceholder?: boolean;
  boxTitle: string;
  lines: string[];
  accentColor?: [number, number, number];
  blockBgColor?: [number, number, number];
  borderColor?: [number, number, number];
  darkTextColor?: [number, number, number];
  infoTextColor?: [number, number, number];
  labelTextColor?: [number, number, number];
  /** Optional legibility overrides; defaults preserve the historical layout of other documents. */
  titleFontSize?: number;
  lineFontSize?: number;
  lineStep?: number;
}

async function resolveOptionalImageBytes(url?: string): Promise<Uint8Array | undefined> {
  if (!url?.trim()) return undefined;
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    return detectPdfImageFormat(bytes, response.headers.get('content-type') ?? '') ? bytes : undefined;
  } catch {
    return undefined;
  }
}

export async function drawClinicalSignatureAndStampSection(
  doc: jsPDF,
  opts: ClinicalSignatureSectionOptions,
): Promise<number> {
  const marginLeft = opts.marginLeft ?? A4_MARGIN_X;
  const contentWidth = opts.contentWidth ?? A4_CONTENT_WIDTH;
  const y = opts.y;
  const boxBg = opts.blockBgColor ?? [248, 250, 252];
  const border = opts.borderColor ?? [15, 23, 42];
  const darkText = opts.darkTextColor ?? [15, 23, 42];
  const infoText = opts.infoTextColor ?? [71, 85, 105];
  const labelText = opts.labelTextColor ?? [100, 116, 139];

  const signatureBytes = opts.signatureBytes ?? (await resolveOptionalImageBytes(opts.signatureImageUrl));
  const stampBytes = opts.stampBytes ?? (await resolveOptionalImageBytes(opts.stampImageUrl));

  if (opts.requireVisualSignatureAssets) {
    if (!signatureBytes) {
      throw new Error(opts.signatureImageUrl ? 'doctor_signature_asset_unavailable' : 'missing_doctor_signature');
    }
    if (!stampBytes) {
      throw new Error(opts.stampImageUrl ? 'doctor_stamp_asset_unavailable' : 'missing_doctor_stamp');
    }
  }

  const assetWidth = 36;
  const assetHeight = 20;
  if (signatureBytes) {
    const drawn = embedPdfVisualAsset(doc, signatureBytes, {
      x: marginLeft,
      y,
      width: assetWidth,
      height: assetHeight,
    });
    if (!drawn && opts.requireVisualSignatureAssets) {
      throw new Error('doctor_signature_asset_unavailable');
    }
  }

  const stampX = marginLeft + 40;
  if (stampBytes) {
    const drawn = embedPdfVisualAsset(doc, stampBytes, {
      x: stampX,
      y,
      width: assetWidth,
      height: assetHeight,
    });
    if (!drawn && opts.requireVisualSignatureAssets) {
      throw new Error('doctor_stamp_asset_unavailable');
    }
  } else if (opts.allowStampPlaceholder && !opts.requireVisualSignatureAssets) {
    doc.setFillColor(boxBg[0], boxBg[1], boxBg[2]);
    doc.rect(stampX, y, assetWidth, assetHeight, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(stampX, y, assetWidth, assetHeight, 'S');
    doc.setFontSize(5.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(labelText[0], labelText[1], labelText[2]);
    doc.text('SELLO PROFESIONAL', stampX + assetWidth / 2, y + 10, {
      align: 'center',
      maxWidth: assetWidth - 4,
    });
  }

  const infoBoxX = marginLeft + 80;
  const infoBoxWidth = marginLeft + contentWidth - infoBoxX;
  const infoBoxHeight = 26;
  const textOffset = opts.accentColor ? 5 : 3;
  const innerWidth = infoBoxWidth - textOffset - 3;

  doc.setFillColor(boxBg[0], boxBg[1], boxBg[2]);
  doc.rect(infoBoxX, y, infoBoxWidth, infoBoxHeight, 'F');
  doc.setDrawColor(border[0], border[1], border[2]);
  doc.setLineWidth(0.3);
  doc.rect(infoBoxX, y, infoBoxWidth, infoBoxHeight, 'S');
  if (opts.accentColor) {
    doc.setFillColor(opts.accentColor[0], opts.accentColor[1], opts.accentColor[2]);
    doc.rect(infoBoxX, y, 2.5, infoBoxHeight, 'F');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(opts.titleFontSize ?? 7);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text(opts.boxTitle, infoBoxX + textOffset, y + 5, { maxWidth: innerWidth });

  let textY = y + 9.5;
  doc.setFont('helvetica', 'normal');
  const lineFontSize = opts.lineFontSize ?? 6;
  const lineStep = opts.lineStep ?? 3.2;
  doc.setFontSize(lineFontSize);
  doc.setTextColor(infoText[0], infoText[1], infoText[2]);
  for (const line of opts.lines) {
    const wrapped = doc.splitTextToSize(line, innerWidth) as string[];
    for (const part of wrapped) {
      if (textY <= y + infoBoxHeight - 2) {
        doc.text(part, infoBoxX + textOffset, textY);
        textY += lineStep;
      }
    }
  }

  return y + infoBoxHeight;
}

export function drawClinicalComplianceFooter(
  doc: jsPDF,
  options: {
    marginLeft?: number;
    maxWidth?: number;
    primaryLegalLine: string;
    privacyLine?: string;
    renapdisPrefix?: string;
    renapdisPlatformId?: string;
    footerY?: number;
    textColor?: [number, number, number];
  },
): void {
  const marginLeft = options.marginLeft ?? A4_MARGIN_X;
  const maxWidth = options.maxWidth ?? A4_CONTENT_WIDTH;
  const footerY = options.footerY ?? 272;
  const renapdisLegajo = getRenapdisLegajo();
  const renapdisPrefix =
    options.renapdisPrefix ??
    'Sistema de registros médicos electrónicos habilitado por el Ministerio de Salud de la Nación';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  const footerTextColor = options.textColor ?? [100, 116, 139];
  doc.setTextColor(footerTextColor[0], footerTextColor[1], footerTextColor[2]);
  doc.text(options.primaryLegalLine, marginLeft, footerY, { maxWidth });
  doc.text(
    options.privacyLine ??
      'AutaMedica garantiza la confidencialidad y el cumplimiento de la Ley 25.326 de Protección de Datos Personales.',
    marginLeft,
    footerY + 4,
    { maxWidth },
  );
  if (options.renapdisPlatformId) {
    doc.text(`${renapdisPrefix}.`, marginLeft, footerY + 8.5, { maxWidth });
    doc.text(
      `ReNaPDiS ID ${options.renapdisPlatformId} - ${renapdisLegajo}.`,
      marginLeft,
      footerY + 12.2,
      { maxWidth },
    );
    return;
  }
  doc.text(`${renapdisPrefix} - ${renapdisLegajo}.`, marginLeft, footerY + 9, { maxWidth });
}

/**
 * Stamps an unmistakable QA/DEMO banner on every page ONLY when the document
 * belongs to a QA/test account. Real account documents never receive DEMO text.
 */
export function drawQaDemoWatermark(
  doc: jsPDF,
  options: { isQaAccount: boolean; countryCode?: 'AR' | 'BR' },
): void {
  const policy = resolveDocumentDemoPolicy(options);
  if (!policy.allowDemoWatermark || !policy.watermarkText) return;

  const totalPages = doc.getNumberOfPages();
  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    doc.setPage(pageNumber);
    doc.setFillColor(240, 249, 255);
    doc.setDrawColor(2, 132, 199);
    doc.setLineWidth(0.4);
    doc.rect(A4_MARGIN_X, 3.5, A4_CONTENT_WIDTH, 7.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(2, 132, 199);
    doc.text(policy.watermarkText, A4_PAGE_WIDTH / 2, 8.5, { align: 'center' });
  }
}
