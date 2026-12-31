import type { jsPDF } from 'jspdf';
import {
  A4_PAGE_WIDTH,
  assertCanonicalVerifyUrl,
  drawCanonicalQrCode,
} from '../doctors/services/clinical-pdf-pipeline';
import {
  PDF_DS,
  drawDesignSystemHeader,
  drawQrFrame,
  type PdfRgb,
} from './pdf-prescription-design-system';
import type { PrescriptionPdfInput } from './pdf-prescription.service';

export interface PrescriptionPalette {
  /** Sky surface used behind page headers. */
  headerBg: PdfRgb;
  /** Sky band / accent bars. */
  accent: PdfRgb;
  /** CUIR + small emphasised header text. */
  headerAccent: PdfRgb;
  headerText: PdfRgb;
  headerSubText: PdfRgb;
  /** Primary card surface (patient, medication). */
  cardBg: PdfRgb;
  /** Secondary card surface (diagnosis, prescriber). */
  cardBgSecondary: PdfRgb;
  border: PdfRgb;
  borderStrong: PdfRgb;
  labelText: PdfRgb;
  darkText: PdfRgb;
  mediumText: PdfRgb;
  infoText: PdfRgb;
  careBannerBg: PdfRgb;
  careBannerText: PdfRgb;
  careBorderLeft: PdfRgb;
  careWelcomeText: PdfRgb;
}

/**
 * Single design-system palette (white + sky blue, neutral inks). The `template` argument is kept
 * for backwards compatibility with callers; all templates share the same identity (Ref #1539).
 */
export function resolvePrescriptionPalette(
  _template?: 'neutral' | 'female' | 'empathetic',
): PrescriptionPalette {
  void _template;
  return {
    headerBg: PDF_DS.skyTint,
    accent: PDF_DS.sky,
    headerAccent: PDF_DS.skyStrong,
    headerText: PDF_DS.ink,
    headerSubText: PDF_DS.inkSoft,
    cardBg: PDF_DS.skyTint,
    cardBgSecondary: PDF_DS.white,
    border: PDF_DS.skyBorder,
    borderStrong: PDF_DS.skyBorderStrong,
    labelText: PDF_DS.skyStrong,
    darkText: PDF_DS.ink,
    mediumText: PDF_DS.inkMedium,
    infoText: PDF_DS.inkSoft,
    careBannerBg: PDF_DS.skyTint,
    careBannerText: PDF_DS.ink,
    careBorderLeft: PDF_DS.sky,
    careWelcomeText: PDF_DS.skyStrong,
  };
}

export function renderPatientCareGuidePage(
  doc: jsPDF,
  input: PrescriptionPdfInput,
  palette: PrescriptionPalette,
  qrContent: string,
  marginLeft: number,
  contentWidth: number,
): void {
  const { url: canonicalQrUrl } = assertCanonicalVerifyUrl(qrContent);
  const careTips =
    input.careGuide?.tips ||
    `Hola ${input.patient.name}, recordá tomar este medicamento respetando los intervalos de horas indicados por tu médico. Acompañalo con un vaso de agua y consultá las indicaciones de alimentación.`;
  const careForgotten =
    input.careGuide?.forgotten ||
    'Si omitís una dosis, tomala apenas lo recuerdes, a menos que ya falte poco para la siguiente toma. En ese caso, salteá la dosis olvidada. ¡Nunca tomes una dosis doble para compensar!';
  const careWarnings =
    input.careGuide?.warnings ||
    'Prestá atención a cómo responde tu cuerpo. Si presentás sarpullido severo, dificultad al respirar o inflamación, suspendé el tratamiento de inmediato y acudí a urgencias.';
  const careLifestyle =
    input.careGuide?.lifestyle ||
    `Para acompañar tu tratamiento ${input.diagnosis ? `de ${input.diagnosis}` : ''}, te sugerimos priorizar el descanso, mantener una excelente hidratación y llevar una alimentación liviana.`;

  doc.addPage();
  drawDesignSystemHeader(doc, A4_PAGE_WIDTH, 40);

  doc.setTextColor(...palette.headerText);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('GUÍA DE ACOMPAÑAMIENTO AL PACIENTE', marginLeft, 17, { maxWidth: 126 });

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...palette.headerSubText);
  doc.text(
    'Diseñada con precisión médica y soporte inteligente para ayudarte a cumplir tu tratamiento de forma segura.',
    marginLeft,
    24,
    { maxWidth: 128 },
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...palette.headerText);
  doc.text(
    `Paciente: ${input.patient.name}  |  Medicamento: ${input.medication.genericName}`,
    marginLeft,
    32,
    { maxWidth: 128 },
  );

  drawCanonicalQrCode(doc, canonicalQrUrl, A4_PAGE_WIDTH - marginLeft - 28, 6, 28);
  drawQrFrame(doc, A4_PAGE_WIDTH - marginLeft - 28, 6, 28);

  const CARE_PAGE_TOP_Y = 48;
  const CARE_CONTINUATION_TOP_Y = 40;
  const CARE_BOTTOM_LIMIT_Y = 272;
  let py = CARE_PAGE_TOP_Y;

  // Prescription banner: patient-facing summary, medication dominates.
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  const schemeLines = doc.splitTextToSize(
    `Esquema prescrito: ${input.medication.instructions}`,
    contentWidth - 12,
  ) as string[];
  const diagnosisLines = input.diagnosis
    ? (doc.splitTextToSize(`Diagnóstico asociado: ${input.diagnosis}`, contentWidth - 12) as string[])
    : [];
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  const bannerTitleLines = doc.splitTextToSize(
    `${input.medication.genericName} ${input.medication.dosage}`,
    contentWidth - 12,
  ) as string[];
  const bannerHeight =
    11 + bannerTitleLines.length * 5.4 + (schemeLines.length + diagnosisLines.length) * 4 + 3;
  doc.setFillColor(...palette.careBannerBg);
  doc.rect(marginLeft, py, contentWidth, bannerHeight, 'F');
  doc.setDrawColor(...palette.borderStrong);
  doc.setLineWidth(0.3);
  doc.rect(marginLeft, py, contentWidth, bannerHeight, 'S');
  doc.setFillColor(...palette.careBorderLeft);
  doc.rect(marginLeft, py, 2.2, bannerHeight, 'F');

  doc.setTextColor(...palette.careBannerText);
  doc.text(bannerTitleLines, marginLeft + 6, py + 8, { lineHeightFactor: 1.28 });

  let bannerY = py + 8 + (bannerTitleLines.length - 1) * 5.4 + 6;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_DS.inkSoft);
  for (const line of [...schemeLines, ...diagnosisLines]) {
    doc.text(line, marginLeft + 6, bannerY);
    bannerY += 4;
  }

  py += bannerHeight + 8;

  const drawCareBlock = (
    title: string,
    content: string,
    emphasis: 'normal' | 'alert',
  ) => {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(content, contentWidth - 12) as string[];
    const blockHeight = Math.max(26, 14 + lines.length * 4.2);
    if (py + blockHeight > CARE_BOTTOM_LIMIT_Y) {
      // Never clip care content: continue on a new page below the continuation header.
      doc.addPage();
      py = CARE_CONTINUATION_TOP_Y;
    }
    doc.setFillColor(...(emphasis === 'alert' ? PDF_DS.skyTintStrong : PDF_DS.white));
    doc.rect(marginLeft, py, contentWidth, blockHeight, 'F');
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.3);
    doc.rect(marginLeft, py, contentWidth, blockHeight, 'S');
    doc.setFillColor(...(emphasis === 'alert' ? PDF_DS.skyStrong : palette.careBorderLeft));
    doc.rect(marginLeft, py, emphasis === 'alert' ? 2.6 : 1.6, blockHeight, 'F');

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.labelText);
    doc.text(title, marginLeft + 6, py + 6.5);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.darkText);
    doc.text(lines, marginLeft + 6, py + 13);

    py += blockHeight + 6;
  };

  drawCareBlock('CÓMO TOMAR TU MEDICACIÓN', careTips, 'normal');
  drawCareBlock('QUÉ HACER SI TE OLVIDÁS DE UNA TOMA', careForgotten, 'normal');
  drawCareBlock('SÍNTOMAS COMUNES Y ALERTAS DE URGENCIA', careWarnings, 'alert');
  drawCareBlock('BIENESTAR Y RECOMENDACIONES CLÍNICAS', careLifestyle, 'normal');

  if (py + 8 > CARE_BOTTOM_LIMIT_Y + 12) {
    doc.addPage();
    py = CARE_CONTINUATION_TOP_Y;
  }
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...palette.careWelcomeText);
  doc.text(
    'Tu médico de cabecera y el equipo de AutaMedica te desean una pronta y excelente recuperación.',
    marginLeft,
    Math.min(py + 4, 284),
    { maxWidth: contentWidth },
  );
}
