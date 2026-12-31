import type { jsPDF } from 'jspdf';
import {
  A4_PAGE_WIDTH,
  assertCanonicalVerifyUrl,
  drawCanonicalQrCode,
} from '../doctors/services/clinical-pdf-pipeline';
import type { PrescriptionPdfInput } from './pdf-prescription.service';

export interface PrescriptionPalette {
  headerBg: [number, number, number];
  headerAccent: [number, number, number];
  careHeaderBg: [number, number, number];
  careHeaderText: [number, number, number];
  careWelcomeText: [number, number, number];
  careBannerBg: [number, number, number];
  careBannerText: [number, number, number];
  careBorderLeft: [number, number, number];
  cardBg: [number, number, number];
  border: [number, number, number];
  labelText: [number, number, number];
  darkText: [number, number, number];
  mediumText: [number, number, number];
  infoText: [number, number, number];
}

export function resolvePrescriptionPalette(
  template: 'neutral' | 'female' | 'empathetic',
): PrescriptionPalette {
  if (template === 'empathetic') {
    return {
      headerBg: [2, 132, 199],
      headerAccent: [254, 243, 199],
      careHeaderBg: [8, 145, 178],
      careHeaderText: [224, 242, 254],
      careWelcomeText: [8, 145, 178],
      careBannerBg: [240, 253, 250],
      careBannerText: [15, 118, 110],
      careBorderLeft: [8, 145, 178],
      cardBg: [248, 250, 252],
      border: [241, 245, 249],
      labelText: [100, 116, 139],
      darkText: [15, 23, 42],
      mediumText: [51, 65, 85],
      infoText: [71, 85, 105],
    };
  }
  if (template === 'female') {
    return {
      headerBg: [13, 148, 136],
      headerAccent: [253, 242, 248],
      careHeaderBg: [13, 148, 136],
      careHeaderText: [253, 242, 248],
      careWelcomeText: [13, 148, 136],
      careBannerBg: [253, 242, 248],
      careBannerText: [157, 23, 77],
      careBorderLeft: [13, 148, 136],
      cardBg: [255, 255, 255],
      border: [249, 168, 212],
      labelText: [13, 148, 136],
      darkText: [15, 23, 42],
      mediumText: [13, 148, 136],
      infoText: [71, 85, 105],
    };
  }
  return {
    headerBg: [15, 23, 42],
    headerAccent: [56, 189, 248],
    careHeaderBg: [13, 148, 136],
    careHeaderText: [204, 251, 241],
    careWelcomeText: [13, 148, 136],
    careBannerBg: [240, 253, 250],
    careBannerText: [15, 118, 110],
    careBorderLeft: [13, 148, 136],
    cardBg: [248, 250, 252],
    border: [241, 245, 249],
    labelText: [100, 116, 139],
    darkText: [15, 23, 42],
    mediumText: [51, 65, 85],
    infoText: [71, 85, 105],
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
  doc.setFillColor(palette.careHeaderBg[0], palette.careHeaderBg[1], palette.careHeaderBg[2]);
  doc.rect(0, 0, A4_PAGE_WIDTH, 40, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('GUÍA DE ACOMPAÑAMIENTO AL PACIENTE', marginLeft, 16, { maxWidth: 126 });

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(palette.careHeaderText[0], palette.careHeaderText[1], palette.careHeaderText[2]);
  doc.text(
    'Diseñada con precisión médica y soporte inteligente para ayudarte a cumplir tu tratamiento de forma segura.',
    marginLeft,
    23,
    { maxWidth: 128 },
  );
  doc.text(
    `Paciente: ${input.patient.name}  |  Medicamento: ${input.medication.genericName}`,
    marginLeft,
    31,
    { maxWidth: 128 },
  );

  drawCanonicalQrCode(doc, canonicalQrUrl, A4_PAGE_WIDTH - marginLeft - 28, 6, 28);

  let py = 48;
  const bannerHeight = input.diagnosis ? 28 : 22;
  doc.setFillColor(palette.careBannerBg[0], palette.careBannerBg[1], palette.careBannerBg[2]);
  doc.rect(marginLeft, py, contentWidth, bannerHeight, 'F');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(palette.careBannerText[0], palette.careBannerText[1], palette.careBannerText[2]);
  doc.text(`${input.medication.genericName} ${input.medication.dosage}`, marginLeft + 6, py + 8, {
    maxWidth: contentWidth - 12,
  });

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Esquema prescrito: ${input.medication.instructions}`, marginLeft + 6, py + 14, {
    maxWidth: contentWidth - 12,
  });
  if (input.diagnosis) {
    doc.text(`Diagnóstico asociado: ${input.diagnosis}`, marginLeft + 6, py + 20, {
      maxWidth: contentWidth - 12,
    });
  }

  py += bannerHeight + 8;

  const drawCareBlock = (
    title: string,
    content: string,
    bgColor: [number, number, number],
    borderColor: [number, number, number],
    textColor: [number, number, number],
  ) => {
    doc.setFontSize(7.5);
    const lines = doc.splitTextToSize(content, contentWidth - 12) as string[];
    const blockHeight = Math.max(26, 13 + lines.length * 4);
    doc.setFillColor(...bgColor);
    doc.rect(marginLeft, py, contentWidth, blockHeight, 'F');
    doc.setDrawColor(borderColor[0], borderColor[1], borderColor[2]);
    doc.setLineWidth(0.3);
    doc.line(marginLeft, py, marginLeft, py + blockHeight);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...textColor);
    doc.text(title, marginLeft + 6, py + 6);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(lines, marginLeft + 6, py + 12);

    py += blockHeight + 6;
  };

  drawCareBlock(
    'CÓMO TOMAR TU MEDICACIÓN',
    careTips,
    [248, 250, 252],
    palette.careBorderLeft,
    [15, 23, 42],
  );
  drawCareBlock(
    'QUÉ HACER SI TE OLVIDÁS DE UNA TOMA',
    careForgotten,
    [254, 243, 199],
    [251, 191, 36],
    [180, 83, 9],
  );
  drawCareBlock(
    'SÍNTOMAS COMUNES Y ALERTAS DE URGENCIA',
    careWarnings,
    [254, 242, 242],
    [248, 113, 113],
    [185, 28, 28],
  );
  drawCareBlock(
    'BIENESTAR Y RECOMENDACIONES CLÍNICAS',
    careLifestyle,
    [240, 253, 244],
    palette.careBorderLeft,
    [21, 128, 61],
  );

  doc.setFontSize(8);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(palette.careWelcomeText[0], palette.careWelcomeText[1], palette.careWelcomeText[2]);
  doc.text(
    'Tu médico de cabecera y el equipo de AutaMedica te desean una pronta y excelente recuperación.',
    marginLeft,
    Math.min(py + 4, 284),
    { maxWidth: contentWidth },
  );
}
