import { jsPDF } from 'jspdf';
import { describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_VERIFY_ORIGIN,
  assertCanonicalVerifyUrl,
  buildCanonicalVerifyUrl,
  drawCanonicalQrCode,
  isDemoCredentialValue,
  loadDoctorVisualAssets,
  parseCanonicalVerifyUrl,
  sanitizeProductionRefeps,
} from './clinical-pdf-pipeline';
import { generateMedicalCertificatePdf } from './pdf-medical-certificate.service';
import { generateMedicalOrderPdf } from './pdf-medical-order.service';
import { generatePrescriptionPdf } from '../../prescriptions/pdf-prescription.service';

const PNG_BYTES = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAHgAAAAeCAIAAABoq03CAAAC4klEQVR4nO2Yz0syQRjHxzdB9FIXzfQf6Ba4BC0ruutuewk6BNUtIgi6FB36A7qFCN28aOwShHiQwkuoRWBkduqYgbc2guygF7OG8umwtLy4uhL0Tsk7n9PM+J3nGT7sD1YbACDKv+fPTx/gf4GKJgQVTQgqmhBUNCGoaEJ0ET0yMtKxoqoqwzAsyzIMs7+/ry8mk8lAIBAOh2dmZjRNM8J7e3sOh+Px8bFXNYTQ0dERz/M8z9vtdn2QyWRcLhf/ye7uLkLo+vpalmVBEKanpzVN67rrGxyQAUwMDw//Pc3lchzH1et1AKjX6xzHnZycFAoFQRCen58B4Pj4OBKJGPnZ2dmtrS1FUbpWs+hlTk5MTGiaBgCZTGZhYcEi+fvpL1oUxcvLS2NaKpUkSZJluVwuG4urq6sYYwBoNpuiKN7e3s7NzXWtZtHLnBwbG6tWqwCAMT4/P7dI/n76i/b5fK1Wy5i2Wi2fz+f3+19eXsx7Dw8PY7EYAAQCgdfXV3M1i17mpKqqXq93ZWXl7OzM4oQDwZdfhgBgs9ne39+7/prNZg8ODqamph4eHorF4pcqY4yNZ3S5XEYILS8v39zcBIPBzc3N7e3trx71d2F233G9SJJUKpWM6cXFhSzLoVDo6upKX2m320tLSwDw9vbGsqy+mMvlNjY2zNUsenUka7Wa0bdWq42OjvZKDgT9RefzeY7jGo0GfL4MT09P0+m0JEn60yOVSi0uLgJAsVhcW1vTdzWbzfHxcXM1i14dyaenJ7/ff3d3BwCVSmVycrJXciCwm69xjHEwGNTHHMdFo9H7+3tBEBwOB8Z4fX1dFEWEULVaZRjG7XZ7PJ54PI4QymazkUhE3+hyuTweT6VSMVfrdW/pjw59zLLszs5OIpGYn593Op1DQ0OKonzbXfwT2ID+TUoE+mVICCqaEFQ0IahoQlDRhKCiCUFFE4KKJgQVTQgqmhBUNCGoaEJQ0YSgognxAe6iy0k3B59dAAAAAElFTkSuQmCC',
    'base64',
  ),
);

describe('clinical-pdf-pipeline & unified AR artifacts', () => {
  it('filters DEMO REFEPS credentials without rejecting real numeric REFEPS', () => {
    expect(isDemoCredentialValue('DEMO-REFEPS-AR-840033824')).toBe(true);
    expect(isDemoCredentialValue('REFEPS-DEMO')).toBe(true);
    expect(sanitizeProductionRefeps('DEMO-REFEPS-AR-840033824')).toBeUndefined();
    expect(sanitizeProductionRefeps('54123456789')).toBe('54123456789');
    expect(buildCanonicalVerifyUrl('O-ABC12345')).toBe(
      'https://www.autamedica.com/verify/O-ABC12345',
    );
  });

  it('enforces canonical HTTPS verification URLs in buildCanonicalVerifyUrl, parseCanonicalVerifyUrl, and drawCanonicalQrCode', () => {
    const validUrl = buildCanonicalVerifyUrl('O-ABC12345');
    expect(validUrl).toBe(`${CANONICAL_VERIFY_ORIGIN}/verify/O-ABC12345`);
    expect(parseCanonicalVerifyUrl(validUrl)).toEqual({
      url: validUrl,
      identifier: 'O-ABC12345',
    });
    expect(() => buildCanonicalVerifyUrl('')).toThrow('invalid_verification_identifier');
    expect(() => buildCanonicalVerifyUrl('   ')).toThrow('invalid_verification_identifier');
    expect(() => buildCanonicalVerifyUrl('../escape')).toThrow('invalid_verification_identifier');
    expect(() => assertCanonicalVerifyUrl('02680042020102000000000000000000000010101')).toThrow(
      'invalid_canonical_verify_qr_url',
    );
    expect(() =>
      drawCanonicalQrCode(new jsPDF(), '9600000421228', 10, 10, 25),
    ).toThrow('invalid_canonical_verify_qr_url');
  });

  it('loads doctor signature and stamp bytes from private medical-documents bucket and fails closed when missing', async () => {
    const download = vi.fn().mockResolvedValue({
      data: { arrayBuffer: async () => PNG_BYTES.buffer },
      error: null,
    });
    const adminStorage = { from: vi.fn(() => ({ download })) };

    const assets = await loadDoctorVisualAssets({
      adminStorage,
      storageOrigin: 'https://project.supabase.co',
      userId: 'user-1',
      doctorId: 'doc-1',
      signatureUrl:
        'https://project.supabase.co/storage/v1/object/sign/medical-documents/user-1/signatures/doc-1/signature.png?token=abc',
      stampUrl: 'user-1/signatures/doc-1/stamp.png',
    });

    expect(assets.signatureBytes).toBeInstanceOf(Uint8Array);
    expect(assets.stampBytes).toBeInstanceOf(Uint8Array);
    expect(assets.signatureSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(assets.stampSha256).toMatch(/^[a-f0-9]{64}$/);

    await expect(
      loadDoctorVisualAssets({
        adminStorage,
        storageOrigin: 'https://project.supabase.co',
        userId: 'user-1',
        doctorId: 'doc-1',
        signatureUrl: null,
        stampUrl: 'user-1/signatures/doc-1/stamp.png',
      }),
    ).rejects.toThrow('missing_doctor_signature');

    await expect(
      loadDoctorVisualAssets({
        adminStorage,
        storageOrigin: 'https://project.supabase.co',
        userId: 'user-1',
        doctorId: 'doc-1',
        signatureUrl: 'https://evil.invalid/storage/v1/object/sign/medical-documents/user-1/signatures/doc-1/signature.png',
        stampUrl: 'user-1/signatures/doc-1/stamp.png',
      }),
    ).rejects.toThrow('doctor_signature_asset_unavailable');
  });

  it('embeds real signature & stamp images, removes DEMO REFEPS, and uses canonical verify QR across Exam, Rx, and Certificate', async () => {
    const orderArtifacts = await generateMedicalOrderPdf({
      orderId: 'ord-1',
      studyType: 'laboratory',
      practices: [{ name: 'Hemograma completo' }],
      diagnosis: 'Control clinico',
      patient: { name: 'Juan Perez', dni: '30111222' },
      prescriber: {
        name: 'Dra. Laura Gomez',
        license: 'MN 154321',
        licenseJurisdiction: 'CABA',
        refeps: 'DEMO-REFEPS-AR-840033824',
        signatureBytes: PNG_BYTES,
        stampBytes: PNG_BYTES,
      },
      issuedAt: '2026-12-13T10:00:00.000Z',
      existingCuir: 'O-UNIFIED1',
      requireVisualSignatureAssets: true,
    });
    const orderPdfText = Buffer.from(orderArtifacts.pdfBuffer).toString('latin1');
    expect(orderArtifacts.qrContent).toBe('https://www.autamedica.com/verify/O-UNIFIED1');
    expect(orderPdfText).toContain('/Subtype /Image');
    expect(orderPdfText).not.toContain('DEMO-REFEPS');

    const rxArtifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-1',
      existingCuir: '02680042020102000000000000000000000010101',
      medication: {
        genericName: 'IBUPROFENO',
        dosage: '400 mg',
        presentation: 'Comprimidos',
        quantity: 10,
        instructions: '1 comp cada 8 horas',
      },
      diagnosis: 'Dolor agudo',
      patient: { name: 'Juan Perez', dni: '30111222' },
      prescriber: {
        name: 'Dra. Laura Gomez',
        license: 'MN 154321',
        licenseJurisdiction: 'CABA',
        refeps: 'DEMO-REFEPS-AR-840033824',
        signatureBytes: PNG_BYTES,
        stampBytes: PNG_BYTES,
      },
      issuedAt: '2026-12-13T10:00:00.000Z',
      requireVisualSignatureAssets: true,
    });
    const rxPdfText = Buffer.from(rxArtifacts.pdfBuffer).toString('latin1');
    expect(rxArtifacts.qrContent).toBe(
      'https://www.autamedica.com/verify/02680042020102000000000000000000000010101',
    );
    expect(rxPdfText).toContain('/Subtype /Image');
    expect(rxPdfText).not.toContain('DEMO-REFEPS');
    expect(rxPdfText).not.toContain('SELLO PROFESIONAL');

    const certPdf = generateMedicalCertificatePdf(
      {
        reference: 'AR-CERT-999',
        type: 'reposo_laboral',
        patientName: 'Juan Perez',
        patientDni: '30111222',
        doctorName: 'Dra. Laura Gomez',
        doctorLicense: 'MN 154321',
        jurisdiction: 'CABA',
        refeps: 'DEMO-REFEPS-AR-840033824',
        diagnosis: 'Lumbalgia aguda',
        daysOfRest: 2,
        startDate: '2026-12-13',
        endDate: '2026-12-14',
        createdAt: '2026-12-13T10:00:00.000Z',
        electronicSignature: {
          signature: PNG_BYTES,
          stamp: PNG_BYTES,
          confirmedAt: '2026-12-13T10:05:00.000Z',
        },
      },
      'electronic',
    );
    const certPdfText = Buffer.from(certPdf).toString('latin1');
    expect(certPdfText).toContain('/Subtype /Image');
    expect(certPdfText).not.toContain('DEMO-REFEPS');
  });

  it('fails closed on prescription and exam PDF generation when required visual assets are absent', async () => {
    await expect(
      generateMedicalOrderPdf({
        orderId: 'ord-missing',
        studyType: 'laboratory',
        practices: [{ name: 'Hemograma' }],
        diagnosis: 'Control',
        patient: { name: 'Juan Perez' },
        prescriber: { name: 'Dr. Test', license: 'MN 1' },
        issuedAt: '2026-12-13T10:00:00.000Z',
        existingCuir: 'O-MISSING1',
        requireVisualSignatureAssets: true,
      }),
    ).rejects.toThrow('missing_doctor_signature');

    await expect(
      generatePrescriptionPdf({
        prescriptionId: 'rx-missing',
        existingCuir: '02680042020102000000000000000000000010101',
        medication: {
          genericName: 'IBUPROFENO',
          dosage: '400 mg',
          presentation: 'Comprimidos',
          quantity: 10,
          instructions: '1 cada 8h',
        },
        diagnosis: 'Control',
        patient: { name: 'Juan Perez' },
        prescriber: {
          name: 'Dr. Test',
          license: 'MN 1',
          signatureBytes: PNG_BYTES,
        },
        issuedAt: '2026-12-13T10:00:00.000Z',
        requireVisualSignatureAssets: true,
      }),
    ).rejects.toThrow('missing_doctor_stamp');
  });
});
