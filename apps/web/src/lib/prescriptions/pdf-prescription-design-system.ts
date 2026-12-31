import type { jsPDF } from 'jspdf';

/**
 * AutaMedica prescription PDF design system (Ref #1539).
 *
 * White paper + sky-blue ("azul celeste cielo") accents only. Never cyan, navy or amber.
 * Ink is neutral near-black so the document stays legible when printed in black & white;
 * sky blue is only used for tints, rules, accents and small labels (never for clinical data).
 * Presentation only: no clinical, legal or verification content is defined here.
 */
export type PdfRgb = [number, number, number];

export const PDF_DS = {
  white: [255, 255, 255] as PdfRgb,
  /** sky-600: top band, accent bars, rules. */
  sky: [2, 132, 199] as PdfRgb,
  /** sky-700: small labels / CUIR (>= 5:1 on white and on the sky tint). */
  skyStrong: [3, 105, 161] as PdfRgb,
  /** sky-50: surfaces for primary information. */
  skyTint: [240, 249, 255] as PdfRgb,
  /** sky-100: secondary surfaces. */
  skyTintStrong: [224, 242, 254] as PdfRgb,
  /** sky-200: hairline borders. */
  skyBorder: [186, 230, 253] as PdfRgb,
  /** sky-300: stronger borders. */
  skyBorderStrong: [125, 211, 252] as PdfRgb,
  /** Neutral inks (zinc) for B/W legibility. */
  ink: [24, 24, 27] as PdfRgb,
  inkMedium: [39, 39, 42] as PdfRgb,
  inkSoft: [63, 63, 70] as PdfRgb,
  /** Pure black for machine-readable codes (QR modules / Code 128). */
  codeBlack: [0, 0, 0] as PdfRgb,
} as const;

export const PDF_DS_HEADER_HEIGHT = 45;
export const PDF_DS_BAND_HEIGHT = 3;

/**
 * Draws the shared top identity of a page: sky tint surface, a sky band at the very top
 * and a sky rule at the bottom edge. Callers draw QR/text on top afterwards.
 */
export function drawDesignSystemHeader(doc: jsPDF, pageWidth: number, height: number): void {
  doc.setFillColor(...PDF_DS.skyTint);
  doc.rect(0, 0, pageWidth, height, 'F');
  doc.setFillColor(...PDF_DS.sky);
  doc.rect(0, 0, pageWidth, PDF_DS_BAND_HEIGHT, 'F');
  doc.setFillColor(...PDF_DS.sky);
  doc.rect(0, height - 0.6, pageWidth, 0.6, 'F');
}

/** Hairline sky border around a QR white box (stroke only, never alters the quiet zone). */
export function drawQrFrame(doc: jsPDF, x: number, y: number, size: number): void {
  doc.setDrawColor(...PDF_DS.skyBorder);
  doc.setLineWidth(0.3);
  doc.rect(x - 0.4, y - 0.4, size + 0.8, size + 0.8, 'S');
}

/**
 * Card surface. `primary` cards (patient, medication) get a sky tint plus a strong accent bar;
 * `secondary` cards stay white with a hairline sky border so they never compete.
 * Returns the horizontal text offset inside the card.
 */
export function drawDesignSystemCard(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  emphasis: 'primary' | 'secondary',
): number {
  if (emphasis === 'primary') {
    doc.setFillColor(...PDF_DS.skyTint);
    doc.rect(x, y, width, height, 'F');
    doc.setDrawColor(...PDF_DS.skyBorderStrong);
    doc.setLineWidth(0.3);
    doc.rect(x, y, width, height, 'S');
    doc.setFillColor(...PDF_DS.sky);
    doc.rect(x, y, 2.2, height, 'F');
    return 6;
  }
  doc.setFillColor(...PDF_DS.white);
  doc.rect(x, y, width, height, 'F');
  doc.setDrawColor(...PDF_DS.skyBorder);
  doc.setLineWidth(0.3);
  doc.rect(x, y, width, height, 'S');
  doc.setFillColor(...PDF_DS.skyBorderStrong);
  doc.rect(x, y, 0.9, height, 'F');
  return 4;
}
