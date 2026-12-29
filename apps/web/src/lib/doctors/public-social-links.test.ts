import { describe, expect, it } from 'vitest';
import {
  formatSocialUrlErrorMessage,
  getConsentedSameAsSocialUrls,
  readDoctorSocialLinksRecord,
  resolveConsentedPublicSocialLinks,
  validateAndNormalizeDoctorSocialUrl,
  validateDoctorSocialLinksInput,
} from './public-social-links';

describe('doctor social links validation, normalization, and consent (#1407)', () => {
  it('validates and normalizes Facebook, LinkedIn, and Instagram profile URLs', () => {
    expect(
      validateAndNormalizeDoctorSocialUrl(
        'facebook',
        'https://m.facebook.com/dr.juan.perez/?fbclid=abc123&utm_source=ig#top',
      ),
    ).toEqual({
      ok: true,
      url: 'https://www.facebook.com/dr.juan.perez',
    });

    expect(
      validateAndNormalizeDoctorSocialUrl(
        'facebook',
        'https://www.facebook.com/profile.php?id=100012345678901&fbclid=xyz',
      ),
    ).toEqual({
      ok: true,
      url: 'https://www.facebook.com/profile.php?id=100012345678901',
    });

    expect(
      validateAndNormalizeDoctorSocialUrl(
        'linkedin',
        'ar.linkedin.com/in/dra-ana-lopez/?utm_source=share&trk=public',
      ),
    ).toEqual({
      ok: true,
      url: 'https://www.linkedin.com/in/dra-ana-lopez',
    });

    expect(
      validateAndNormalizeDoctorSocialUrl(
        'instagram',
        'https://www.instagram.com/Dra.Ana.Lopez/?igsh=xyz999&hl=es',
      ),
    ).toEqual({
      ok: true,
      url: 'https://www.instagram.com/dra.ana.lopez',
    });
  });

  it('allows clearing each social link with empty string, whitespace, or null', () => {
    expect(validateAndNormalizeDoctorSocialUrl('facebook', '')).toEqual({ ok: true, url: null });
    expect(validateAndNormalizeDoctorSocialUrl('linkedin', '   ')).toEqual({ ok: true, url: null });
    expect(validateAndNormalizeDoctorSocialUrl('instagram', null)).toEqual({ ok: true, url: null });
    expect(validateAndNormalizeDoctorSocialUrl('instagram', undefined)).toEqual({ ok: true, url: null });
  });

  it('rejects foreign domains, cross-network URLs, insecure protocols, and non-profile paths with clear errors', () => {
    expect(
      validateAndNormalizeDoctorSocialUrl('linkedin', 'https://www.instagram.com/dra.ana.lopez'),
    ).toEqual({ ok: false, code: 'domain_mismatch', network: 'linkedin' });

    expect(
      validateAndNormalizeDoctorSocialUrl('facebook', 'https://facebook.com.evil.com/dr.perez'),
    ).toEqual({ ok: false, code: 'domain_mismatch', network: 'facebook' });

    expect(
      validateAndNormalizeDoctorSocialUrl('instagram', 'https://www.autamedica.com/ar/medicos/juan-perez'),
    ).toEqual({ ok: false, code: 'domain_mismatch', network: 'instagram' });

    expect(
      validateAndNormalizeDoctorSocialUrl('linkedin', 'http://www.linkedin.com/in/dra-ana-lopez'),
    ).toEqual({ ok: false, code: 'https_required', network: 'linkedin' });

    expect(
      validateAndNormalizeDoctorSocialUrl('facebook', 'javascript:alert(1)'),
    ).toEqual({ ok: false, code: 'invalid_url_format', network: 'facebook' });

    expect(
      validateAndNormalizeDoctorSocialUrl('instagram', 'mailto:doctor@example.com'),
    ).toEqual({ ok: false, code: 'invalid_url_format', network: 'instagram' });

    expect(
      validateAndNormalizeDoctorSocialUrl('linkedin', 'tel:+5491112345678'),
    ).toEqual({ ok: false, code: 'invalid_url_format', network: 'linkedin' });

    expect(
      validateAndNormalizeDoctorSocialUrl('instagram', 'https://www.instagram.com/p/C12345678/'),
    ).toEqual({ ok: false, code: 'invalid_profile_path', network: 'instagram' });

    expect(
      validateAndNormalizeDoctorSocialUrl('facebook', 'https://www.facebook.com/sharer/sharer.php?u=https://example.com'),
    ).toEqual({ ok: false, code: 'invalid_profile_path', network: 'facebook' });

    expect(
      validateAndNormalizeDoctorSocialUrl('linkedin', 'https://www.linkedin.com/in/me'),
    ).toEqual({ ok: false, code: 'invalid_profile_path', network: 'linkedin' });

    expect(formatSocialUrlErrorMessage('linkedin', 'domain_mismatch', false)).toContain('LinkedIn');
    expect(formatSocialUrlErrorMessage('instagram', 'https_required', true)).toContain('https://');
  });

  it('validates multi-network payloads and reports per-network errors', () => {
    const failed = validateDoctorSocialLinksInput({
      facebook: 'https://www.facebook.com/dr.valido',
      linkedin: 'https://example.com/in/falso',
      instagram: 'http://www.instagram.com/inseguro',
    });

    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.firstError).toEqual({ network: 'linkedin', code: 'domain_mismatch' });
      expect(failed.errors).toEqual({
        linkedin: 'domain_mismatch',
        instagram: 'https_required',
      });
    }
  });

  it('enforces explicit publication consent before exposing any social links publicly or in sameAs', () => {
    const unconsentedMetadata = {
      public_social_links: {
        facebook: 'https://www.facebook.com/dr.juan.perez',
        linkedin: 'https://www.linkedin.com/in/dr-juan-perez',
        instagram: 'https://www.instagram.com/dr.juan.perez',
        public_consent: false,
      },
      email: 'private@example.com',
      phone: '+5491112345678',
    };

    const stored = readDoctorSocialLinksRecord(unconsentedMetadata);
    expect(stored.linkedin).toBe('https://www.linkedin.com/in/dr-juan-perez');
    expect(stored.public_consent).toBe(false);
    expect(
      resolveConsentedPublicSocialLinks(unconsentedMetadata, {
        doctorName: 'Dr. Juan Pérez',
        isPortuguese: false,
      }),
    ).toEqual([]);
    expect(getConsentedSameAsSocialUrls(unconsentedMetadata)).toEqual([]);

    const truthyStringConsent = {
      public_social_links: {
        linkedin: 'https://www.linkedin.com/in/dr-juan-perez',
        public_consent: 'true',
      },
    };
    expect(
      resolveConsentedPublicSocialLinks(truthyStringConsent, {
        doctorName: 'Dr. Juan Pérez',
        isPortuguese: false,
      }),
    ).toEqual([]);

    const consentedMetadata = {
      public_social_links: {
        facebook: 'https://www.facebook.com/dr.juan.perez',
        linkedin: 'https://www.linkedin.com/in/dr-juan-perez',
        instagram: 'https://www.instagram.com/dr.juan.perez',
        public_consent: true,
      },
    };

    const visibleLinks = resolveConsentedPublicSocialLinks(consentedMetadata, {
      doctorName: 'Dr. Juan Pérez',
      isPortuguese: false,
    });
    expect(visibleLinks).toEqual([
      {
        network: 'facebook',
        label: 'Facebook',
        url: 'https://www.facebook.com/dr.juan.perez',
        handleLabel: '/dr.juan.perez',
        ariaLabel: 'Abrir perfil de Facebook de Dr. Juan Pérez (se abre en una nueva pestaña)',
      },
      {
        network: 'linkedin',
        label: 'LinkedIn',
        url: 'https://www.linkedin.com/in/dr-juan-perez',
        handleLabel: 'in/dr-juan-perez',
        ariaLabel: 'Abrir perfil de LinkedIn de Dr. Juan Pérez (se abre en una nueva pestaña)',
      },
      {
        network: 'instagram',
        label: 'Instagram',
        url: 'https://www.instagram.com/dr.juan.perez',
        handleLabel: '@dr.juan.perez',
        ariaLabel: 'Abrir perfil de Instagram de Dr. Juan Pérez (se abre en una nueva pestaña)',
      },
    ]);
    expect(getConsentedSameAsSocialUrls(consentedMetadata)).toEqual([
      'https://www.facebook.com/dr.juan.perez',
      'https://www.linkedin.com/in/dr-juan-perez',
      'https://www.instagram.com/dr.juan.perez',
    ]);
  });
});
