import {
  drawCanonicalQrCode,
  embedPdfVisualAsset,
  parseCanonicalVerifyUrl,
} from '../../doctors/services/clinical-pdf-pipeline';
import { jsPDF } from 'jspdf';
import {
  PDF_DS,
  drawDesignSystemCard,
  drawDesignSystemHeader,
  drawQrFrame,
} from '../pdf-prescription-design-system';
import type { BrazilPrescriptionInput } from './types';

function formatDateBr(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function generateBrazilPrescriptionPdf(input: BrazilPrescriptionInput): Uint8Array {
  const parsedQr = parseCanonicalVerifyUrl(input.verificationUrl ?? '');
  if (!parsedQr) {
    throw new Error('prescription_qr_url_invalid');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginLeft = 15;
  const contentWidth = pageWidth - 30;

  // Header: white paper + sky identity band (design system, Ref #1539). Dark ink for B/W print.
  drawDesignSystemHeader(doc, pageWidth, 42);

  doc.setTextColor(...PDF_DS.ink);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');

  const title = input.model === 'controle_especial'
    ? 'RECEITUÁRIO DE CONTROLE ESPECIAL'
    : input.model === 'antimicrobiano'
      ? 'RECEITA DE ANTIMICROBIANOS'
      : 'RECEITA MÉDICA DIGITAL';

  doc.text(title, marginLeft, 16, { maxWidth: 140 });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_DS.inkSoft);
  doc.text('Documento médico eletrônico · CFM Resolução nº 2.381/2024', marginLeft, 23, { maxWidth: 140 });
  doc.setTextColor(...PDF_DS.ink);
  doc.text(`Emitida em: ${formatDateBr(input.issuedAt)}  |  Validade até: ${formatDateBr(input.expiresAt)}`, marginLeft, 30, { maxWidth: 140 });
  doc.setTextColor(...PDF_DS.skyStrong);
  doc.setFont('helvetica', 'bold');
  doc.text(`ID: ${input.prescriptionId}`, marginLeft, 36, { maxWidth: 140 });

  drawCanonicalQrCode(doc, parsedQr.url, pageWidth - 45, 6, 30);
  drawQrFrame(doc, pageWidth - 45, 6, 30);

  let y = 50;
  const textWidth = contentWidth - 12;

  // Paciente (primary card): patient name dominates.
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const patientNameLines = doc.splitTextToSize(input.patient.name, textWidth) as string[];
  const patientDocLine = `CPF: ${input.patient.cpf} ${input.patient.cns ? ` | CNS: ${input.patient.cns}` : ''}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const patientDocLines = doc.splitTextToSize(patientDocLine, textWidth) as string[];
  const patientHeight = 20 + (patientNameLines.length - 1) * 6 + patientDocLines.length * 4.3;

  const patientOffset = drawDesignSystemCard(doc, marginLeft, y, contentWidth, patientHeight, 'primary');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...PDF_DS.skyStrong);
  doc.text('DADOS DO PACIENTE', marginLeft + patientOffset, y + 6);

  doc.setFontSize(14);
  doc.setTextColor(...PDF_DS.ink);
  patientNameLines.forEach((line, idx) => {
    doc.text(line, marginLeft + patientOffset, y + 14 + idx * 6);
  });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_DS.inkMedium);
  patientDocLines.forEach((line, idx) => {
    doc.text(line, marginLeft + patientOffset, y + 19.8 + (patientNameLines.length - 1) * 6 + idx * 4.3);
  });

  y += patientHeight + 6;

  // Medicamentos
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...PDF_DS.skyStrong);
  doc.text('PRESCRIÇÃO TERAPÊUTICA', marginLeft, y);
  y += 6;

  input.medications.forEach((med, idx) => {
    // Medication name dominates; dose/presentation second; posology readable.
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    const nameLines = doc.splitTextToSize(
      `${idx + 1}. ${med.genericName.toUpperCase()} ${med.dosage}`,
      textWidth,
    ) as string[];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const commercialLines = med.commercialName
      ? (doc.splitTextToSize(`(Nome Comercial: ${med.commercialName})`, textWidth) as string[])
      : [];
    const qtyLines = doc.splitTextToSize(`Qtd: ${med.quantity} ${med.presentation}`, textWidth) as string[];
    doc.setFontSize(9.5);
    const posologyLines = doc.splitTextToSize(`Posologia: ${med.instructions}`, textWidth) as string[];

    const nameFirst = 8;
    const commercialFirst = nameFirst + (nameLines.length - 1) * 5.4 + 5.5;
    const qtyFirst =
      (commercialLines.length ? commercialFirst + (commercialLines.length - 1) * 4.4 : nameFirst + (nameLines.length - 1) * 5.4) + 5.5;
    const posologyFirst = qtyFirst + (qtyLines.length - 1) * 4.4 + 6;
    const medHeight = posologyFirst + (posologyLines.length - 1) * 4.4 + 5;

    const medOffset = drawDesignSystemCard(doc, marginLeft, y, contentWidth, medHeight, 'primary');

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...PDF_DS.ink);
    nameLines.forEach((line, i) => doc.text(line, marginLeft + medOffset, y + nameFirst + i * 5.4));

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...PDF_DS.inkMedium);
    commercialLines.forEach((line, i) => doc.text(line, marginLeft + medOffset, y + commercialFirst + i * 4.4));
    doc.setFont('helvetica', 'bold');
    qtyLines.forEach((line, i) => doc.text(line, marginLeft + medOffset, y + qtyFirst + i * 4.4));

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...PDF_DS.ink);
    posologyLines.forEach((line, i) => doc.text(line, marginLeft + medOffset, y + posologyFirst + i * 4.4));

    y += medHeight + 4;
  });

  // Prescritor e Firma (secondary card): legible without competing with patient/medication.
  const footerY = 225;
  const footerOffset = drawDesignSystemCard(doc, marginLeft, footerY, contentWidth, 32, 'secondary');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...PDF_DS.skyStrong);
  doc.text('MÉDICO PRESCRITOR (CRM/UF)', marginLeft + footerOffset, footerY + 6);

  doc.setFontSize(10.5);
  doc.setTextColor(...PDF_DS.ink);
  doc.text(input.prescriber.name, marginLeft + footerOffset, footerY + 13, { maxWidth: 88 });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_DS.inkMedium);
  doc.text(`CRM/${input.prescriber.uf}: ${input.prescriber.crm} ${input.prescriber.rqe ? ` | RQE: ${input.prescriber.rqe}` : ''}`, marginLeft + footerOffset, footerY + 19, { maxWidth: 88 });
  doc.text(`CPF: ${input.prescriber.cpf}`, marginLeft + footerOffset, footerY + 25, { maxWidth: 88 });

  const { signatureBytes, stampBytes } = input.prescriber;
  const box = { y: footerY + 5, width: 36, height: 22 };
  if (!signatureBytes || !embedPdfVisualAsset(doc, signatureBytes, { ...box, x: marginLeft + 98 })) {
    throw new Error('doctor_signature_asset_unavailable');
  }
  if (!stampBytes || !embedPdfVisualAsset(doc, stampBytes, { ...box, x: marginLeft + 138 })) {
    throw new Error('doctor_stamp_asset_unavailable');
  }

  // The AutaMedica validation QR is not represented as an ITI/SNCR registration.
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_DS.inkSoft);
  doc.text(
    'PDF com assinatura criptográfica incorporada. Consulte a autenticidade pelo código de validação AutaMedica.',
    marginLeft,
    268,
    { maxWidth: contentWidth },
  );
  doc.text(
    'O código AutaMedica não substitui o registro SNCR exigido para receituários sujeitos a controle especial.',
    marginLeft,
    273,
    { maxWidth: contentWidth },
  );

  return new Uint8Array(doc.output('arraybuffer'));
}
