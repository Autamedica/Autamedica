import { jsPDF } from 'jspdf';
import {
  A4_CONTENT_WIDTH,
  A4_MARGIN_X,
  A4_PAGE_WIDTH,
  buildCanonicalVerifyUrl,
  drawCanonicalQrCode,
  drawClinicalComplianceFooter,
  drawQaDemoWatermark,
  drawClinicalSignatureAndStampSection,
  drawCode128Barcode,
  ensureClinicalSpace,
  formatClinicalDate,
  formatPatientSex,
  loadAutamedicaLogoImage,
  safeAddPdfImage,
  sanitizeClinicalPdfText,
  sanitizeProductionRefeps,
} from './clinical-pdf-pipeline';

export interface MedicalOrderPdfInput {
  orderId: string;
  studyType: 'laboratory' | 'imaging' | 'cardiology' | 'other';
  practices: Array<{ name: string }>;
  diagnosis: string;
  notes?: string;
  patient: {
    name: string;
    dni?: string;
    cuil?: string;
    dateOfBirth?: string;
    sex?: string;
    insurancePlan?: string;
    address?: string;
  };
  prescriber: {
    name: string;
    profession?: string;
    license: string;
    licenseJurisdiction?: string;
    licenseEntity?: string;
    refeps?: string;
    specialty?: string;
    professionalAddress?: string;
    signatureImageUrl?: string;
    stampImageUrl?: string;
    signatureBytes?: Uint8Array;
    stampBytes?: Uint8Array;
  };
  issuedAt: string;
  existingCuir?: string;
  requireVisualSignatureAssets?: boolean;
  signatureMethodLabel?: string;
  /** True ONLY for QA/test accounts; real accounts never render DEMO markings. */
  isQaDocument?: boolean;
}

export interface MedicalOrderArtifacts {
  cuir: string;
  pdfBuffer: Uint8Array;
  pdfFilename: string;
  qrDataUrl: string;
  qrContent: string;
}

const STUDY_TYPE_LABELS: Record<MedicalOrderPdfInput['studyType'], string> = {
  laboratory: 'Laboratorio / Bioquímica',
  imaging: 'Imágenes / Radiología / Ecografía / Resonancia',
  cardiology: 'Prácticas Cardiológicas',
  other: 'Otras Prácticas Médicas Especiales',
};

export async function generateMedicalOrderPdf(
  originalInput: MedicalOrderPdfInput,
): Promise<MedicalOrderArtifacts> {
  const safeRefeps = sanitizeProductionRefeps(originalInput.prescriber.refeps);
  const input: MedicalOrderPdfInput = {
    ...originalInput,
    practices: originalInput.practices.map((p) => ({ name: sanitizeClinicalPdfText(p.name) })),
    diagnosis: sanitizeClinicalPdfText(originalInput.diagnosis),
    notes: sanitizeClinicalPdfText(originalInput.notes),
    patient: {
      ...originalInput.patient,
      name: sanitizeClinicalPdfText(originalInput.patient.name),
      insurancePlan: sanitizeClinicalPdfText(originalInput.patient.insurancePlan),
      address: sanitizeClinicalPdfText(originalInput.patient.address),
    },
    prescriber: {
      ...originalInput.prescriber,
      name: sanitizeClinicalPdfText(originalInput.prescriber.name),
      profession: sanitizeClinicalPdfText(originalInput.prescriber.profession),
      license: sanitizeClinicalPdfText(originalInput.prescriber.license),
      licenseJurisdiction: sanitizeClinicalPdfText(originalInput.prescriber.licenseJurisdiction),
      licenseEntity: sanitizeClinicalPdfText(originalInput.prescriber.licenseEntity),
      refeps: safeRefeps,
      specialty: sanitizeClinicalPdfText(originalInput.prescriber.specialty),
      professionalAddress: sanitizeClinicalPdfText(originalInput.prescriber.professionalAddress),
    },
  };

  const cuir =
    input.existingCuir ||
    `O-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
  const qrContent = buildCanonicalVerifyUrl(cuir);
  const barcodeValue = cuir;
  const barcodeTitle = 'CÓDIGO DE SOLICITUD';
  const barcodeDisplayLabel = 'CUIR';
  const barcodeLegend = 'Identificador único de orden médica / examen complementario';
  const qrDataUrl = '';

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const marginLeft = A4_MARGIN_X;
  const contentWidth = A4_CONTENT_WIDTH;

  const headerBgColor: [number, number, number] = [15, 23, 42];
  const headerAccentColor: [number, number, number] = [13, 148, 136];
  const blockBgColor: [number, number, number] = [248, 250, 252];
  const labelTextColor: [number, number, number] = [100, 116, 139];
  const darkTextColor: [number, number, number] = [15, 23, 42];
  const mediumTextColor: [number, number, number] = [51, 65, 85];
  const infoTextColor: [number, number, number] = [71, 85, 105];

  // Header
  doc.setFillColor(headerBgColor[0], headerBgColor[1], headerBgColor[2]);
  doc.rect(0, 0, A4_PAGE_WIDTH, 44, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15.5);
  doc.setFont('helvetica', 'bold');
  doc.text('SOLICITUD DE ESTUDIO MÉDICO', marginLeft, 17, { maxWidth: 122 });

  const logoImage = await loadAutamedicaLogoImage();
  if (logoImage) {
    safeAddPdfImage(doc, logoImage.dataUrl, logoImage.format, marginLeft + 124, 10, 9, 9);
  }

  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.text('Exámenes Complementarios y Prácticas Diagnósticas', marginLeft, 25, { maxWidth: 124 });
  doc.setTextColor(headerAccentColor[0], headerAccentColor[1], headerAccentColor[2]);
  doc.setFont('helvetica', 'bold');
  doc.text(`CUIR: ${cuir}`, marginLeft, 32, { maxWidth: 124 });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.text(`Fecha de Emisión: ${formatClinicalDate(input.issuedAt)}`, marginLeft, 38, {
    maxWidth: 124,
  });

  drawCanonicalQrCode(doc, qrContent, A4_PAGE_WIDTH - marginLeft - 30, 7, 30);

  let y = 52;

  // Patient block
  const patientSex = formatPatientSex(input.patient.sex);
  const patientMeta = [
    input.patient.dni ? `DNI: ${input.patient.dni}` : null,
    input.patient.cuil ? `CUIL: ${input.patient.cuil}` : null,
    patientSex ? `Sexo: ${patientSex}` : null,
    input.patient.dateOfBirth ? `Fecha de Nacimiento: ${formatClinicalDate(input.patient.dateOfBirth)}` : null,
  ]
    .filter(Boolean)
    .join('  |  ');

  doc.setFontSize(8);
  const patientMetaLines = patientMeta ? (doc.splitTextToSize(patientMeta, contentWidth - 8) as string[]) : [];
  const addressLines = input.patient.address
    ? (doc.splitTextToSize(`Domicilio: ${input.patient.address}`, contentWidth - 8) as string[])
    : [];
  const insuranceLines = input.patient.insurancePlan
    ? (doc.splitTextToSize(`OOSS / Plan: ${input.patient.insurancePlan}`, contentWidth - 8) as string[])
    : [];
  const patientBlockHeight =
    18 + (patientMetaLines.length + addressLines.length + insuranceLines.length) * 4.2;

  doc.setFillColor(blockBgColor[0], blockBgColor[1], blockBgColor[2]);
  doc.rect(marginLeft, y, contentWidth, patientBlockHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(marginLeft, y, contentWidth, patientBlockHeight, 'S');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
  doc.text('DATOS DEL PACIENTE', marginLeft + 4, y + 6);

  doc.setFontSize(11);
  doc.setTextColor(darkTextColor[0], darkTextColor[1], darkTextColor[2]);
  doc.text(input.patient.name, marginLeft + 4, y + 13, { maxWidth: contentWidth - 8 });

  let py = y + 18.5;
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  for (const line of patientMetaLines) {
    doc.text(line, marginLeft + 4, py);
    py += 4.2;
  }
  doc.setTextColor(infoTextColor[0], infoTextColor[1], infoTextColor[2]);
  for (const line of [...addressLines, ...insuranceLines]) {
    doc.text(line, marginLeft + 4, py);
    py += 4.2;
  }
  y += patientBlockHeight + 6;

  // Practices block
  const studyTypeLabel = STUDY_TYPE_LABELS[input.studyType] ?? STUDY_TYPE_LABELS.other;
  doc.setFontSize(9.5);
  const practiceLineGroups = input.practices.map(
    (practice) => doc.splitTextToSize(`•  ${practice.name}`, contentWidth - 12) as string[],
  );
  const totalPracticeLines = Math.max(1, practiceLineGroups.reduce((sum, lines) => sum + lines.length, 0));
  const medBlockHeight = 18 + totalPracticeLines * 4.8;
  y = ensureClinicalSpace(doc, y, medBlockHeight + 6);

  doc.setFillColor(blockBgColor[0], blockBgColor[1], blockBgColor[2]);
  doc.rect(marginLeft, y, contentWidth, medBlockHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(marginLeft, y, contentWidth, medBlockHeight, 'S');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
  doc.text('ESTUDIOS / PRÁCTICAS SOLICITADAS', marginLeft + 4, y + 6);

  doc.setFontSize(10);
  doc.setTextColor(headerAccentColor[0], headerAccentColor[1], headerAccentColor[2]);
  doc.text(studyTypeLabel, marginLeft + 4, y + 12.5, { maxWidth: contentWidth - 8 });

  let pracY = y + 18.5;
  doc.setFontSize(9.5);
  doc.setTextColor(darkTextColor[0], darkTextColor[1], darkTextColor[2]);
  doc.setFont('helvetica', 'normal');
  for (const lines of practiceLineGroups) {
    for (const line of lines) {
      doc.text(line, marginLeft + 6, pracY);
      pracY += 4.8;
    }
  }
  y += medBlockHeight + 6;

  // Diagnosis block
  doc.setFontSize(9.5);
  const diagLines = doc.splitTextToSize(
    input.diagnosis || 'Control clínico / Sin diagnóstico específico',
    contentWidth - 8,
  ) as string[];
  const diagnosisHeight = Math.max(15, 11 + diagLines.length * 4.5);
  y = ensureClinicalSpace(doc, y, diagnosisHeight + 6);

  doc.setFillColor(blockBgColor[0], blockBgColor[1], blockBgColor[2]);
  doc.rect(marginLeft, y, contentWidth, diagnosisHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(marginLeft, y, contentWidth, diagnosisHeight, 'S');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
  doc.text('DIAGNÓSTICO PRESUNTIVO (CIE-10 / CLÍNICO)', marginLeft + 4, y + 5.5);

  doc.setFontSize(9.5);
  doc.setTextColor(darkTextColor[0], darkTextColor[1], darkTextColor[2]);
  doc.setFont('helvetica', 'normal');
  diagLines.forEach((line, idx) => {
    doc.text(line, marginLeft + 4, y + 11 + idx * 4.5);
  });
  y += diagnosisHeight + 6;

  // Notes block
  if (input.notes) {
    doc.setFontSize(9);
    const noteLines = doc.splitTextToSize(input.notes, contentWidth - 8) as string[];
    const notesHeight = Math.max(15, 11 + noteLines.length * 4.4);
    y = ensureClinicalSpace(doc, y, notesHeight + 6);

    doc.setFillColor(blockBgColor[0], blockBgColor[1], blockBgColor[2]);
    doc.rect(marginLeft, y, contentWidth, notesHeight, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginLeft, y, contentWidth, notesHeight, 'S');

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
    doc.text('INDICACIONES DE PREPARACIÓN / INSTRUCCIONES', marginLeft + 4, y + 5.5);

    doc.setFontSize(9);
    doc.setTextColor(mediumTextColor[0], mediumTextColor[1], mediumTextColor[2]);
    doc.setFont('helvetica', 'italic');
    noteLines.forEach((line, idx) => {
      doc.text(line, marginLeft + 4, y + 11 + idx * 4.4);
    });
    y += notesHeight + 6;
  }

  // Barcode + Prescriber + Signature block (keep cohesive)
  const prescriberInfo = [
    input.prescriber.profession || 'Médico/a',
    input.prescriber.specialty ? `Esp: ${input.prescriber.specialty}` : null,
  ]
    .filter(Boolean)
    .join('  |  ');
  const licenseInfo = [
    `Matrícula: ${input.prescriber.license} (${input.prescriber.licenseJurisdiction || 'MN'})`,
    input.prescriber.refeps ? `REFEPS: ${input.prescriber.refeps}` : null,
    input.prescriber.licenseEntity ? `Entidad: ${input.prescriber.licenseEntity}` : null,
  ]
    .filter(Boolean)
    .join('  —  ');

  doc.setFontSize(8);
  const licenseLines = doc.splitTextToSize(licenseInfo, contentWidth - 8) as string[];
  const profAddressLines = input.prescriber.professionalAddress
    ? (doc.splitTextToSize(`Domicilio profesional: ${input.prescriber.professionalAddress}`, contentWidth - 8) as string[])
    : [];
  const prescriberBlockHeight = 20 + licenseLines.length * 4 + profAddressLines.length * 3.8;
  const totalClosingHeight = 16 + 4 + prescriberBlockHeight + 4 + 26;

  let closingY = Math.max(y, 182);
  closingY = ensureClinicalSpace(doc, closingY, totalClosingHeight, 20, 266);

  // Barcode box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.rect(marginLeft, closingY, contentWidth, 16, 'FD');

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
  doc.text(barcodeTitle, marginLeft + 4, closingY + 5);
  drawCode128Barcode(doc, barcodeValue, marginLeft + 44, closingY + 2.8, 76, 8);
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(darkTextColor[0], darkTextColor[1], darkTextColor[2]);
  doc.text(`${barcodeDisplayLabel}: ${barcodeValue}`, marginLeft + 44, closingY + 13.8);
  doc.setFontSize(6.5);
  doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
  doc.text(barcodeLegend, marginLeft + 124, closingY + 6.5, {
    maxWidth: marginLeft + contentWidth - (marginLeft + 124) - 3,
  });

  // Prescriber block
  const presY = closingY + 20;
  doc.setFillColor(blockBgColor[0], blockBgColor[1], blockBgColor[2]);
  doc.rect(marginLeft, presY, contentWidth, prescriberBlockHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(marginLeft, presY, contentWidth, prescriberBlockHeight, 'S');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(labelTextColor[0], labelTextColor[1], labelTextColor[2]);
  doc.text('PROFESIONAL SOLICITANTE', marginLeft + 4, presY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(darkTextColor[0], darkTextColor[1], darkTextColor[2]);
  doc.text(input.prescriber.name, marginLeft + 4, presY + 11.5, { maxWidth: contentWidth - 8 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(infoTextColor[0], infoTextColor[1], infoTextColor[2]);
  doc.text(prescriberInfo, marginLeft + 4, presY + 16.5, { maxWidth: contentWidth - 8 });

  let licY = presY + 21;
  doc.setFontSize(8);
  for (const line of licenseLines) {
    doc.text(line, marginLeft + 4, licY);
    licY += 4;
  }
  doc.setFontSize(7.2);
  for (const line of profAddressLines) {
    doc.text(line, marginLeft + 4, licY);
    licY += 3.8;
  }

  // Signature + Stamp section
  const signatureY = presY + prescriberBlockHeight + 4;
  await drawClinicalSignatureAndStampSection(doc, {
    marginLeft,
    contentWidth,
    y: signatureY,
    signatureBytes: input.prescriber.signatureBytes,
    stampBytes: input.prescriber.stampBytes,
    signatureImageUrl: input.prescriber.signatureImageUrl,
    stampImageUrl: input.prescriber.stampImageUrl,
    requireVisualSignatureAssets: input.requireVisualSignatureAssets,
    allowStampPlaceholder: false,
    boxTitle: input.signatureMethodLabel ?? 'FIRMA ELECTRÓNICA',
    lines: [
      `Solicitud de estudios complementarios firmada electrónicamente por ${input.prescriber.name}`,
      `Matrícula: ${input.prescriber.license}${input.prescriber.licenseJurisdiction ? ` (${input.prescriber.licenseJurisdiction})` : ''}`,
      `CUIR: ${cuir}  |  Emisión: ${formatClinicalDate(input.issuedAt)}`,
      'Autenticidad verificable vía código QR en autamedica.com/verify',
    ],
    accentColor: headerAccentColor,
    blockBgColor,
    darkTextColor,
    infoTextColor,
    labelTextColor,
  });

  // Compliance footer
  drawClinicalComplianceFooter(doc, {
    marginLeft,
    maxWidth: contentWidth,
    primaryLegalLine:
      'Esta orden médica de prácticas tiene validez de documento público electrónico según Ley 27.553.',
    renapdisPrefix:
      'Orden emitida por sistema de registros médicos habilitado por el Ministerio de Salud de la Nación - Legajo',
  });

  drawQaDemoWatermark(doc, {
    isQaAccount: input.isQaDocument === true,
    countryCode: 'AR',
  });

  return {
    cuir,
    pdfBuffer: new Uint8Array(doc.output('arraybuffer')),
    pdfFilename: `orden-estudio-ar-${cuir}.pdf`,
    qrDataUrl,
    qrContent,
  };
}
