import { RENAPDIS_PLATFORM_ID, classifyCuirForRead } from '@autamedica/prescriptions';
import { jsPDF } from 'jspdf';
import {
  A4_CONTENT_WIDTH,
  A4_MARGIN_X,
  A4_PAGE_WIDTH,
  assertCanonicalVerifyUrl,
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
} from '../doctors/services/clinical-pdf-pipeline';
import {
  renderPatientCareGuidePage,
  resolvePrescriptionPalette,
} from './pdf-prescription-care-guide';
import { validateFarmalinkReturnedCuir } from './farmalink-cuir';
import {
  PDF_DS,
  PDF_DS_HEADER_HEIGHT,
  drawDesignSystemCard,
  drawDesignSystemHeader,
  drawQrFrame,
} from './pdf-prescription-design-system';
import { rctaService } from './rcta.service';
import { getValidityPeriodDays } from './strict-validation';

export interface PrescriptionPdfInput {
  prescriptionId: string;
  medication: {
    genericName: string;
    commercialName?: string;
    dosage: string;
    presentation: string;
    quantity: number;
    instructions: string;
  };
  diagnosis: string;
  notes?: string;
  patient: {
    name: string;
    dni?: string;
    cuil?: string;
    dateOfBirth?: string;
    sex?: string;
    insurancePlan?: string;
    // The accepted Farmalink PAN and entity are separate from the patient CUIL.
    affiliateCredential?: string;
    insuranceEntityCode?: number;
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
  expiresAt?: string;
  existingCuir?: string;
  /** Homologation rendering reuses a supplied CUIR and skips external RCTA registration. */
  homologationTest?: boolean;
  homologationMode?: 'S' | 'N';
  requireVisualSignatureAssets?: boolean;
  signatureMethodLabel?: string;
  externalPrescription?: {
    provider: 'farmalink' | string;
    number: string;
    /** CUIR returned by Farmalink (`altaRecetaElectRs.recElectronica.cuir`), kept distinct from internal 0268 CUIR. */
    cuir?: string;
    barcodeTitle?: string;
    displayLabel?: string;
    legend?: string;
  };
  careGuide?: {
    tips?: string | null;
    forgotten?: string | null;
    warnings?: string | null;
    lifestyle?: string | null;
  };
  template?: 'neutral' | 'female' | 'empathetic';
  /** True ONLY for QA/test accounts; real accounts never render DEMO markings. */
  isQaDocument?: boolean;
}

export interface PrescriptionArtifacts {
  cuir: string;
  farmalinkCuir?: string;
  rctaRegistrationId?: string;
  pdfBuffer: Uint8Array;
  pdfFilename: string;
  qrDataUrl: string;
  qrContent: string;
}

export interface PrescriptionQrTarget {
  /** Identifier encoded in the public AutaMedica verification URL (canonical AR 0268 CUIR). */
  identifier: string;
  /** Canonical HTTPS URL encoded in every QR on every page of the PDF. */
  qrContent: string;
}

const CONTINUATION_TOP_Y = 40;

/**
 * Identifier precedence & verification contract for AR prescription PDFs (Ref #1542):
 * - QR (all PDF pages) + AutaMedica public verification (`/verify/<cuir>` -> `/api/verify/<cuir>`):
 *   ALWAYS encodes the canonical HTTPS URL `https://www.autamedica.com/verify/<cuir>` using
 *   AutaMedica's persisted ReNaPDiS 0268 CUIR (41 digits; or read-only historical AR legacy CUIR
 *   for non-Farmalink reconstructions). Never encodes bare CUIR, Farmalink receipt number, or PAN.
 * - Printed header + signature box: prints the same canonical CUIR (`CUIR: <cuir>`).
 * - Pharmacy online validation barcodes (Code 128): print Farmalink's `nroRecElectronica`
 *   (`RECETA FARMALINK`) and affiliate `PAN` when present, kept strictly separate from the QR URL.
 */
export function resolvePrescriptionVerificationQrTarget(input: {
  cuir: string;
  isFarmalinkPdf: boolean;
  externalReceiptNumber?: string;
  affiliateCredential?: string;
}): PrescriptionQrTarget {
  const trimmedCuir = typeof input.cuir === 'string' ? input.cuir.trim() : '';
  if (!trimmedCuir) {
    throw new Error(
      input.isFarmalinkPdf
        ? 'farmalink_canonical_cuir_0268_required'
        : 'prescription_verifiable_cuir_required',
    );
  }

  const normalizedExternalNumber = input.externalReceiptNumber?.trim() ?? '';
  const normalizedPan = input.affiliateCredential?.replace(/\D/g, '') ?? '';
  if (
    (normalizedExternalNumber.length > 0 && trimmedCuir === normalizedExternalNumber)
    || (normalizedPan.length >= 8 && trimmedCuir === normalizedPan)
  ) {
    throw new Error(
      input.isFarmalinkPdf
        ? 'farmalink_canonical_cuir_0268_required'
        : 'prescription_verifiable_cuir_required',
    );
  }

  const classification = classifyCuirForRead(trimmedCuir);
  if (input.isFarmalinkPdf) {
    if (classification.kind !== 'canonical_0268') {
      throw new Error('farmalink_canonical_cuir_0268_required');
    }
  } else {
    const verifiableNonFarmalink =
      classification.kind === 'canonical_0268'
      || (classification.kind === 'historical_legacy' && classification.format === 'ar_legacy');
    if (!verifiableNonFarmalink) {
      throw new Error('prescription_verifiable_cuir_required');
    }
  }

  const qrContent = buildCanonicalVerifyUrl(trimmedCuir);
  const { url } = assertCanonicalVerifyUrl(qrContent);
  return { identifier: trimmedCuir, qrContent: url };
}

function calculateExpiry(issuedAt: string, genericName: string): string {
  const days = getValidityPeriodDays(genericName);
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(issuedAt);
  if (dateOnly) {
    const date = new Date(
      Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]) + days),
    );
    return date.toISOString().slice(0, 10);
  }
  const date = new Date(issuedAt);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

export async function generatePrescriptionPdf(
  originalInput: PrescriptionPdfInput,
): Promise<PrescriptionArtifacts> {
  const safeRefeps = sanitizeProductionRefeps(originalInput.prescriber.refeps);
  const input: PrescriptionPdfInput = {
    ...originalInput,
    medication: {
      ...originalInput.medication,
      genericName: sanitizeClinicalPdfText(originalInput.medication.genericName),
      commercialName: sanitizeClinicalPdfText(originalInput.medication.commercialName),
      dosage: sanitizeClinicalPdfText(originalInput.medication.dosage),
      presentation: sanitizeClinicalPdfText(originalInput.medication.presentation),
      instructions: sanitizeClinicalPdfText(originalInput.medication.instructions),
    },
    diagnosis: sanitizeClinicalPdfText(originalInput.diagnosis),
    notes: sanitizeClinicalPdfText(originalInput.notes),
    patient: {
      ...originalInput.patient,
      name: sanitizeClinicalPdfText(originalInput.patient.name),
      insurancePlan: sanitizeClinicalPdfText(originalInput.patient.insurancePlan),
      cuil: sanitizeClinicalPdfText(originalInput.patient.cuil)?.replace(/\D/g, ''),
      affiliateCredential: sanitizeClinicalPdfText(originalInput.patient.affiliateCredential),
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
    careGuide: originalInput.careGuide
      ? {
          tips: sanitizeClinicalPdfText(originalInput.careGuide.tips),
          forgotten: sanitizeClinicalPdfText(originalInput.careGuide.forgotten),
          warnings: sanitizeClinicalPdfText(originalInput.careGuide.warnings),
          lifestyle: sanitizeClinicalPdfText(originalInput.careGuide.lifestyle),
        }
      : undefined,
  };

  const isHomologationTest = input.homologationTest === true;
  const isFarmalinkPdf = input.externalPrescription?.provider === 'farmalink';
  if (isHomologationTest && input.homologationMode !== 'S' && input.homologationMode !== 'N') {
    throw new Error('farmalink_homologation_mode_required');
  }
  if (isHomologationTest && input.homologationMode === 'S' && input.medication.commercialName) {
    throw new Error('farmalink_generic_pdf_must_not_show_brand');
  }
  if (isHomologationTest && input.homologationMode === 'N' && !input.medication.commercialName) {
    throw new Error('farmalink_brand_pdf_requires_commercial_name');
  }
  if (isHomologationTest && !/^[0-9]+$/.test(input.externalPrescription?.number ?? '')) {
    throw new Error('farmalink_homologation_requires_confirmed_numeric_vendor_id');
  }
  if (isFarmalinkPdf && !isHomologationTest && !/^[0-9]{1,32}$/.test(input.externalPrescription?.number ?? '')) {
    throw new Error('farmalink_receipt_number_invalid');
  }

  let farmalinkCuir: string | undefined;
  const rawFarmalinkCuir = originalInput.externalPrescription?.cuir;
  if (isFarmalinkPdf && rawFarmalinkCuir !== undefined) {
    const validation = validateFarmalinkReturnedCuir(rawFarmalinkCuir, {
      receiptNumber: input.externalPrescription?.number,
    });
    if (!validation.valid) {
      throw new Error(`farmalink_cuir_format_invalid:${validation.reason}`);
    }
    farmalinkCuir = validation.normalized;
  }

  let rctaRegistrationId: string | undefined;
  let cuir = input.existingCuir?.trim() ?? '';
  if (!isHomologationTest && input.existingCuir === undefined) {
    const registration = await rctaService.registerPrescription(
      input.prescriber.license,
      input.patient.dni || 'unknown',
      input.medication.genericName,
      {
        jurisdiction: input.prescriber.licenseJurisdiction ?? input.prescriber.license.split('-')[0],
        groupId: input.prescriptionId,
        expendioType: '02',
      },
    );
    cuir = registration.cuir.trim();
    rctaRegistrationId = registration.registrationId;
  }

  // Farmalink and standard AR prescriptions always encode AutaMedica's verifiable
  // canonical CUIR URL in the QR, strictly separate from Farmalink receipt/PAN barcodes.
  let qrContent = '';
  if (!isHomologationTest || input.existingCuir !== undefined) {
    const qrTarget = resolvePrescriptionVerificationQrTarget({
      cuir,
      isFarmalinkPdf,
      externalReceiptNumber: input.externalPrescription?.number,
      affiliateCredential: input.patient.affiliateCredential,
    });
    cuir = qrTarget.identifier;
    qrContent = qrTarget.qrContent;
  }

  const hasCoexistingFarmalinkCuir = Boolean(farmalinkCuir && cuir && farmalinkCuir !== cuir);
  const expiresAt = input.expiresAt || calculateExpiry(input.issuedAt, input.medication.genericName);
  const barcodeValue = input.externalPrescription?.number || cuir;
  const barcodeTitle = input.externalPrescription?.barcodeTitle || 'CÓDIGO DE BARRAS';
  const barcodeDisplayLabel =
    input.externalPrescription?.displayLabel || (input.externalPrescription ? 'RECETA EXTERNA' : 'CUIR');
  const barcodeLegend =
    input.externalPrescription?.legend ||
    (input.externalPrescription
      ? 'Número de receta para validación online en farmacia'
      : 'Identificador verificable de receta electrónica');
  const qrDataUrl = '';

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const marginLeft = A4_MARGIN_X;
  const contentWidth = A4_CONTENT_WIDTH;
  const template = input.template ?? 'neutral';
  const palette = resolvePrescriptionPalette(template);

  // Header: white paper + sky identity band. Dark ink keeps it legible in black & white.
  drawDesignSystemHeader(doc, A4_PAGE_WIDTH, PDF_DS_HEADER_HEIGHT);

  doc.setTextColor(...palette.headerText);
  doc.setFontSize(16.5);
  doc.setFont('helvetica', 'bold');
  doc.text('RECETA MÉDICA ELECTRÓNICA', marginLeft, 17, { maxWidth: 122 });

  const logoImage = await loadAutamedicaLogoImage();
  if (logoImage) {
    safeAddPdfImage(doc, logoImage.dataUrl, logoImage.format, marginLeft + 122, 10, 9, 9);
  }

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  if (hasCoexistingFarmalinkCuir && farmalinkCuir) {
    doc.setFontSize(8.5);
    doc.setTextColor(...palette.headerSubText);
    doc.text('Sistema Nacional de Trazabilidad de Actos (RCTA)', marginLeft, 23, { maxWidth: 124 });
    doc.setTextColor(...palette.headerAccent);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(`CUIR Farmalink: ${farmalinkCuir}`, marginLeft, 28.8, { maxWidth: 126 });
    doc.setTextColor(...palette.headerText);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`CUIR interno 0268: ${cuir}`, marginLeft, 34, { maxWidth: 126 });
    doc.setFontSize(8.5);
    doc.text(`Emitida: ${formatClinicalDate(input.issuedAt)}  |  Vence: ${formatClinicalDate(expiresAt)}`, marginLeft, 40, {
      maxWidth: 126,
    });
  } else {
    doc.setTextColor(...palette.headerSubText);
    doc.text('Sistema Nacional de Trazabilidad de Actos (RCTA)', marginLeft, 25, { maxWidth: 124 });
    doc.setTextColor(...palette.headerAccent);
    doc.setFont('helvetica', 'bold');
    const singleHeaderCuirLabel =
      farmalinkCuir && !cuir ? `CUIR Farmalink: ${farmalinkCuir}` : `CUIR: ${cuir || '-'}`;
    doc.text(singleHeaderCuirLabel, marginLeft, 32, { maxWidth: 124 });

    doc.setTextColor(...palette.headerText);
    doc.setFont('helvetica', 'normal');
    doc.text(`Emitida: ${formatClinicalDate(input.issuedAt)}  |  Vence: ${formatClinicalDate(expiresAt)}`, marginLeft, 39, {
      maxWidth: 126,
    });
  }

  const pagesWithQr = new Set<number>();
  if (qrContent) {
    drawCanonicalQrCode(doc, qrContent, A4_PAGE_WIDTH - marginLeft - 30, 7, 30);
    drawQrFrame(doc, A4_PAGE_WIDTH - marginLeft - 30, 7, 30);
    pagesWithQr.add(1);
  }

  let y = 52;

  // Patient block (primary): the patient name dominates.
  const patientSex = formatPatientSex(input.patient.sex);
  const patientMeta = [
    input.patient.dni ? `DNI: ${input.patient.dni}` : null,
    !isFarmalinkPdf && input.patient.cuil ? `CUIL: ${input.patient.cuil}` : null,
    patientSex ? `Sexo: ${patientSex}` : null,
    input.patient.dateOfBirth ? `Fecha de Nacimiento: ${formatClinicalDate(input.patient.dateOfBirth)}` : null,
  ]
    .filter(Boolean)
    .join('  |  ');

  const affiliationText = input.patient.affiliateCredential
    ? [
        input.patient.insuranceEntityCode ? `Entidad: ${input.patient.insuranceEntityCode}` : null,
        `Nro. afiliado / Credencial: ${input.patient.affiliateCredential}`,
        (input.patient.insuranceEntityCode === 7110 ? 'NO POSEE' : input.patient.insurancePlan)
          ? `Plan: ${input.patient.insuranceEntityCode === 7110 ? 'NO POSEE' : input.patient.insurancePlan}`
          : null,
      ]
        .filter(Boolean)
        .join('  |  ')
    : input.patient.insurancePlan
      ? `OOSS / Plan: ${input.patient.insurancePlan}`
      : '';

  const PATIENT_NAME_FONT = 14;
  const PATIENT_NAME_STEP = 6;
  const PATIENT_META_FONT = 8.5;
  const PATIENT_META_STEP = 4.3;
  const patientTextWidth = contentWidth - 6 - 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(PATIENT_NAME_FONT);
  const patientNameLines = doc.splitTextToSize(input.patient.name, patientTextWidth) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(PATIENT_META_FONT);
  const patMetaLines = patientMeta ? (doc.splitTextToSize(patientMeta, patientTextWidth) as string[]) : [];
  const trimmedPatientAddress = input.patient.address?.trim();
  const patAddressLines = trimmedPatientAddress
    ? (doc.splitTextToSize(`Domicilio: ${trimmedPatientAddress}`, patientTextWidth) as string[])
    : [];
  const patAffilLines = affiliationText
    ? (doc.splitTextToSize(affiliationText, patientTextWidth) as string[])
    : [];
  const patientMetaLineCount = patMetaLines.length + patAddressLines.length + patAffilLines.length;
  const patientBlockHeight =
    21 + (patientNameLines.length - 1) * PATIENT_NAME_STEP + patientMetaLineCount * PATIENT_META_STEP;

  const textOffset = drawDesignSystemCard(doc, marginLeft, y, contentWidth, patientBlockHeight, 'primary');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...palette.labelText);
  doc.text('DATOS DEL PACIENTE', marginLeft + textOffset, y + 6);

  doc.setFontSize(PATIENT_NAME_FONT);
  doc.setTextColor(...palette.darkText);
  patientNameLines.forEach((line, idx) => {
    doc.text(line, marginLeft + textOffset, y + 14 + idx * PATIENT_NAME_STEP);
  });

  let patY = y + 14 + (patientNameLines.length - 1) * PATIENT_NAME_STEP + 5.8;
  doc.setFontSize(PATIENT_META_FONT);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...palette.mediumText);
  for (const line of patMetaLines) {
    doc.text(line, marginLeft + textOffset, patY);
    patY += PATIENT_META_STEP;
  }
  doc.setTextColor(...palette.infoText);
  for (const line of [...patAddressLines, ...patAffilLines]) {
    doc.text(line, marginLeft + textOffset, patY);
    patY += PATIENT_META_STEP;
  }
  y += patientBlockHeight + 6;

  // Medication block (primary): generic name dominates, dose/presentation second.
  const MED_NAME_FONT = 18;
  const MED_NAME_STEP = 7.6;
  const medTextWidth = contentWidth - 6 - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(MED_NAME_FONT);
  const medNameLines = doc.splitTextToSize(input.medication.genericName.toUpperCase(), medTextWidth) as string[];

  const commercialDisplayName = input.medication.commercialName
    ? input.externalPrescription?.provider === 'farmalink'
      ? input.medication.commercialName
      : `Sugerido: ${input.medication.commercialName}`
    : '';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const commercialLines = commercialDisplayName
    ? (doc.splitTextToSize(commercialDisplayName, medTextWidth) as string[])
    : [];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const doseLines = doc.splitTextToSize(
    `${input.medication.dosage} — ${input.medication.presentation}`,
    medTextWidth,
  ) as string[];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const instLines = doc.splitTextToSize(input.medication.instructions, medTextWidth) as string[];

  const medNameBaseline = 15;
  const medNameBottom = medNameBaseline + (medNameLines.length - 1) * MED_NAME_STEP;
  const commercialFirst = medNameBottom + 6.5;
  const commercialBottom = commercialLines.length
    ? commercialFirst + (commercialLines.length - 1) * 4.8
    : medNameBottom;
  const doseFirst = commercialBottom + 7;
  const doseBottom = doseFirst + (doseLines.length - 1) * 5;
  const quantityBaseline = doseBottom + 6;
  const instructionsFirst = quantityBaseline + 6;
  const instructionsBottom = instructionsFirst + Math.max(instLines.length - 1, 0) * 4.5;
  const medBlockHeight = instructionsBottom + 5;
  y = ensureClinicalSpace(doc, y, medBlockHeight + 6, CONTINUATION_TOP_Y);

  const medTextOffset = drawDesignSystemCard(doc, marginLeft, y, contentWidth, medBlockHeight, 'primary');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...palette.labelText);
  doc.text('PRESCRIPCIÓN (IFA)', marginLeft + medTextOffset, y + 6);

  doc.setFontSize(MED_NAME_FONT);
  doc.setTextColor(...palette.darkText);
  medNameLines.forEach((line, idx) => {
    doc.text(line, marginLeft + medTextOffset, y + medNameBaseline + idx * MED_NAME_STEP);
  });

  if (commercialLines.length) {
    doc.setFontSize(10.5);
    doc.setTextColor(...palette.mediumText);
    doc.setFont('helvetica', 'normal');
    commercialLines.forEach((line, idx) => {
      doc.text(line, marginLeft + medTextOffset, y + commercialFirst + idx * 4.8);
    });
  }

  doc.setFontSize(11);
  doc.setTextColor(...palette.darkText);
  doc.setFont('helvetica', 'bold');
  doseLines.forEach((line, idx) => {
    doc.text(line, marginLeft + medTextOffset, y + doseFirst + idx * 5);
  });
  doc.setFontSize(10);
  doc.text(`Cantidad: ${input.medication.quantity} unidades`, marginLeft + medTextOffset, y + quantityBaseline);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...palette.mediumText);
  instLines.forEach((line, idx) => {
    doc.text(line, marginLeft + medTextOffset, y + instructionsFirst + idx * 4.5);
  });
  y += medBlockHeight + 6;

  // Diagnosis block (secondary)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const diagLines = doc.splitTextToSize(input.diagnosis || 'Criterio clínico', contentWidth - 12) as string[];
  const diagnosisHeight = Math.max(15, 11 + diagLines.length * 4.4);
  y = ensureClinicalSpace(doc, y, diagnosisHeight + 6, CONTINUATION_TOP_Y);

  const diagTextOffset = drawDesignSystemCard(doc, marginLeft, y, contentWidth, diagnosisHeight, 'secondary');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...palette.labelText);
  doc.text('DIAGNÓSTICO / INDICACIONES', marginLeft + diagTextOffset, y + 5.5);

  doc.setFontSize(9.5);
  doc.setTextColor(...palette.darkText);
  doc.setFont('helvetica', 'normal');
  diagLines.forEach((line, idx) => {
    doc.text(line, marginLeft + diagTextOffset, y + 11 + idx * 4.4);
  });
  y += diagnosisHeight + 6;

  // Notes
  if (input.notes) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(input.notes, contentWidth - 8) as string[];
    const notesBlockHeight = 9 + noteLines.length * 4.2;
    y = ensureClinicalSpace(doc, y, notesBlockHeight + 4, CONTINUATION_TOP_Y);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.labelText);
    doc.text('OBSERVACIONES ADICIONALES', marginLeft, y + 3);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.darkText);
    noteLines.forEach((line, idx) => {
      doc.text(line, marginLeft, y + 8 + idx * 4.2);
    });
    y += notesBlockHeight + 4;
  }

  // Cohesive Closing Block: Barcode + Prescriber + Signature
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

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const licenseLines = doc.splitTextToSize(licenseInfo, contentWidth - 10) as string[];
  doc.setFontSize(7.5);
  const profAddressLines = input.prescriber.professionalAddress
    ? (doc.splitTextToSize(`Domicilio profesional: ${input.prescriber.professionalAddress}`, contentWidth - 10) as string[])
    : [];
  const prescriberBlockHeight = 20 + licenseLines.length * 4.2 + profAddressLines.length * 3.9;
  const submittedPan = isFarmalinkPdf
    ? input.patient.affiliateCredential?.replace(/\D/g, '')
    : undefined;
  const renderDualFarmalinkBarcodes =
    isFarmalinkPdf && Boolean(submittedPan && /^\d{8,19}$/.test(submittedPan));
  const barcodeBoxHeight = renderDualFarmalinkBarcodes ? 16 : 19;
  const totalClosingHeight = barcodeBoxHeight + 4 + prescriberBlockHeight + 4 + 26;

  let closingY = Math.max(y, 184);
  closingY = ensureClinicalSpace(doc, closingY, totalClosingHeight, CONTINUATION_TOP_Y, 266);

  // Barcode box (preserving exact Code128 geometry for Farmalink optical decoding):
  // pure white box with pure black bars for the best scan contrast, also in B/W print.
  doc.setFillColor(255, 255, 255);
  doc.rect(marginLeft, closingY, contentWidth, barcodeBoxHeight, 'F');
  doc.setDrawColor(...palette.border);
  doc.setLineWidth(0.3);
  doc.rect(marginLeft, closingY, contentWidth, barcodeBoxHeight, 'S');
  doc.setFillColor(...palette.borderStrong);
  doc.rect(marginLeft, closingY, 0.9, barcodeBoxHeight, 'F');

  const barcodeOffset = 4;
  if (renderDualFarmalinkBarcodes && submittedPan) {
    const leftX = marginLeft + barcodeOffset;
    const rightX = marginLeft + 91;
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.labelText);
    doc.text('RECETA FARMALINK', leftX, closingY + 3.8);
    doc.text('PAN / CREDENCIAL', rightX, closingY + 3.8);
    drawCode128Barcode(doc, barcodeValue, leftX + 2, closingY + 5.2, 69, 6.5, PDF_DS.codeBlack);
    drawCode128Barcode(doc, submittedPan, rightX + 2, closingY + 5.2, 69, 6.5, PDF_DS.codeBlack);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.darkText);
    doc.text(`${barcodeDisplayLabel}: ${barcodeValue}`, leftX + 2, closingY + 14.4);
    doc.text(`PAN: ${submittedPan}`, rightX + 2, closingY + 14.4);
  } else {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.labelText);
    doc.text(barcodeTitle, marginLeft + barcodeOffset, closingY + 5, { maxWidth: 38 });
    drawCode128Barcode(doc, barcodeValue, marginLeft + 44, closingY + 2.5, 78, 8, PDF_DS.codeBlack);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.darkText);
    doc.text(`${barcodeDisplayLabel}: ${barcodeValue}`, marginLeft + 44, closingY + 13.5);
    doc.setFontSize(6.8);
    doc.setTextColor(...palette.infoText);
    // Keep legend on one unbroken PDF string for optical/contract verification while staying inside A4 margins.
    doc.text(barcodeLegend, marginLeft + 44, closingY + 17.2);
  }

  // Prescriber card (secondary): readable, does not compete with patient/medication.
  const presY = closingY + barcodeBoxHeight + 4;
  const presTextOffset = drawDesignSystemCard(
    doc,
    marginLeft,
    presY,
    contentWidth,
    prescriberBlockHeight,
    'secondary',
  );
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...palette.labelText);
  doc.text('PROFESIONAL PRESCRIPTOR', marginLeft + presTextOffset, presY + 5.5);

  doc.setFont(template === 'female' ? 'times' : 'helvetica', template === 'female' ? 'bolditalic' : 'bold');
  doc.setFontSize(template === 'female' ? 13 : 11.5);
  doc.setTextColor(...palette.darkText);
  doc.text(input.prescriber.name, marginLeft + presTextOffset, presY + 11.5, {
    maxWidth: contentWidth - presTextOffset - 4,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...palette.mediumText);
  doc.text(prescriberInfo, marginLeft + presTextOffset, presY + 16.5, {
    maxWidth: contentWidth - presTextOffset - 4,
  });

  let licY = presY + 21.5;
  doc.setFontSize(8.5);
  doc.setTextColor(...palette.infoText);
  for (const line of licenseLines) {
    doc.text(line, marginLeft + presTextOffset, licY);
    licY += 4.2;
  }
  doc.setFontSize(7.5);
  for (const line of profAddressLines) {
    doc.text(line, marginLeft + presTextOffset, licY);
    licY += 3.9;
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
    requireVisualSignatureAssets: input.requireVisualSignatureAssets === true,
    allowStampPlaceholder: input.requireVisualSignatureAssets !== true,
    boxTitle: input.signatureMethodLabel ?? 'EMISOR DE LA RECETA',
    lines: [
      input.prescriber.name,
      `Matrícula: ${input.prescriber.license} (${input.prescriber.licenseJurisdiction || 'MN'})`,
      safeRefeps ? `REFEPS: ${safeRefeps}` : 'Firma electrónica verificable',
      ...(hasCoexistingFarmalinkCuir && farmalinkCuir
        ? [`CUIR Farmalink: ${farmalinkCuir}`, `CUIR: ${cuir}`]
        : [farmalinkCuir && !cuir ? `CUIR Farmalink: ${farmalinkCuir}` : `CUIR: ${cuir || '-'}`]),
    ],
    accentColor: palette.accent,
    blockBgColor: palette.cardBg,
    borderColor: palette.borderStrong,
    darkTextColor: palette.darkText,
    infoTextColor: palette.mediumText,
    labelTextColor: palette.labelText,
    titleFontSize: 7.5,
    lineFontSize: 7,
    lineStep: 3.5,
  });

  drawClinicalComplianceFooter(doc, {
    marginLeft,
    maxWidth: contentWidth,
    primaryLegalLine:
      'Esta prescripción tiene validez de documento público electrónico según Ley 27.553.',
    renapdisPrefix:
      'Esta receta fue creada por un emisor inscripto y validado en el Registro de Recetarios Electrónicos del Ministerio de Salud de la Nación',
    renapdisPlatformId: RENAPDIS_PLATFORM_ID,
    textColor: PDF_DS.inkSoft,
  });

  // Page 2: Patient Care Guide
  if (!isHomologationTest) {
    renderPatientCareGuidePage(doc, input, palette, qrContent, marginLeft, contentWidth);
    pagesWithQr.add(doc.getNumberOfPages());
  }

  // Guarantee 100% of PDF pages carry the exact same canonical verification QR,
  // including any overflow continuation pages added by ensureClinicalSpace.
  if (qrContent) {
    const totalPages = doc.getNumberOfPages();
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      if (pagesWithQr.has(pageNumber)) continue;
      doc.setPage(pageNumber);
      drawDesignSystemHeader(doc, A4_PAGE_WIDTH, 34);
      doc.setTextColor(...palette.headerText);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('RECETA MÉDICA ELECTRÓNICA (CONTINUACIÓN)', marginLeft, 16, { maxWidth: 132 });
      doc.setFontSize(8.5);
      doc.setTextColor(...palette.headerAccent);
      doc.text(`CUIR: ${cuir}`, marginLeft, 25, { maxWidth: 132 });
      drawCanonicalQrCode(doc, qrContent, A4_PAGE_WIDTH - marginLeft - 24, 5, 24);
      drawQrFrame(doc, A4_PAGE_WIDTH - marginLeft - 24, 5, 24);
      pagesWithQr.add(pageNumber);
    }
  }

  // Enforce #1069/#1038 PDF DEMO policy: real accounts NEVER show DEMO; QA accounts ALWAYS show QA/DEMO banner.
  drawQaDemoWatermark(doc, {
    isQaAccount: input.isQaDocument === true,
    countryCode: 'AR',
  });

  const pdfBuffer = new Uint8Array(doc.output('arraybuffer'));
  const pdfFilename =
    input.externalPrescription?.provider === 'farmalink'
      ? `farmalink-${input.externalPrescription.number}.pdf`
      : `receta-ar-${cuir}.pdf`;

  return {
    cuir,
    ...(farmalinkCuir ? { farmalinkCuir } : {}),
    rctaRegistrationId,
    pdfBuffer,
    pdfFilename,
    qrDataUrl,
    qrContent,
  };
}
