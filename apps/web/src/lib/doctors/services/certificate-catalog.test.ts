import { describe, expect, it } from 'vitest';
import {
  CERTIFICATE_TYPES_BY_COUNTRY,
  DEFAULT_CERTIFICATE_TIMEZONE,
  formatCertificateErrorMessage,
  generateCertificateVerificationCode,
  getCertificateLegalGuidance,
  getCertificateStatusLabel,
  getCertificateTypeLabel,
} from './certificate-catalog';
import { isPublicCertificateReference } from '@/lib/documents/public-document-verification';

describe('certificate-catalog (#1066)', () => {
  it('provides localized PT/ES types and default timezones per country', () => {
    expect(CERTIFICATE_TYPES_BY_COUNTRY.AR.length).toBeGreaterThanOrEqual(5);
    expect(CERTIFICATE_TYPES_BY_COUNTRY.BR.length).toBeGreaterThanOrEqual(5);
    expect(getCertificateTypeLabel('reposo_laboral', 'AR')).toBe('Reposo laboral');
    expect(getCertificateTypeLabel('reposo_laboral', 'BR')).toBe('Afastamento laboral');
    expect(DEFAULT_CERTIFICATE_TIMEZONE.AR).toBe('America/Argentina/Buenos_Aires');
    expect(DEFAULT_CERTIFICATE_TIMEZONE.BR).toBe('America/Sao_Paulo');
  });

  it('documents that AR certificates do not require Farmalink or personal PAdES while BR states ICP-Brasil rule upfront', () => {
    const ar = getCertificateLegalGuidance('AR');
    expect(ar.requiresExternalProvider).toBe(false);
    expect(ar.body).toMatch(/sin requerir Farmalink/i);

    const br = getCertificateLegalGuidance('BR');
    expect(br.requiresExternalProvider).toBe(true);
    expect(br.body).toMatch(/ICP-Brasil/i);
    expect(br.body).toMatch(/CID-10/i);
  });

  it('formats accurate human-readable status labels without misleading unverified copy for electronic_verified', () => {
    expect(getCertificateStatusLabel('signed', 'AR', 'electronic_verified')).toBe(
      'Emitido · Firma electrónica verificada',
    );
    expect(getCertificateStatusLabel('cancelled', 'AR')).toBe('Anulado');
    expect(getCertificateStatusLabel('superseded', 'BR')).toBe('Substituído');
    expect(getCertificateStatusLabel('draft', 'BR')).toContain('não visível');
  });

  it('formats localized errors with correlation IDs', () => {
    expect(formatCertificateErrorMessage('revocation_reason_invalid', 'ES', 'ABCD1234')).toBe(
      'Ingresá un motivo claro (entre 5 y 500 caracteres) para anular o sustituir el certificado. (Ref: ABCD1234)',
    );
    expect(formatCertificateErrorMessage('revocation_reason_invalid', 'BR', 'EFGH5678')).toBe(
      'Informe um motivo claro (entre 5 e 500 caracteres) para anular ou substituir o atestado. (Ref: EFGH5678)',
    );
  });

  it('generates unpredictable 64-bit hex verification codes accepted by public document verification', () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateCertificateVerificationCode('AR')));
    expect(codes.size).toBe(20);
    for (const code of codes) {
      expect(code).toMatch(/^AR-CERT-[A-F0-9]+-[A-F0-9]{16}$/);
      expect(isPublicCertificateReference(code)).toBe(true);
    }
    const brCode = generateCertificateVerificationCode('BR');
    expect(brCode).toMatch(/^BR-CERT-[A-F0-9]+-[A-F0-9]{16}$/);
    expect(isPublicCertificateReference(brCode)).toBe(true);
  });
});
