import { describe, expect, it } from 'vitest';
import { buildProfileUpdatePayload } from './profiles';
import { buildFormState, buildPayload } from '@/lib/patients/services/profile-form';

describe('patient profile ISO nationality and residence country contract', () => {
  it('persists valid normalized ISO nationality and residence codes without touching care_country', () => {
    const snake = buildProfileUpdatePayload({
      nationalityCountryCode: 'UY',
      residenceCountryCode: 'AR',
    });

    expect(snake).toEqual({
      nationality_country_code: 'UY',
      residence_country_code: 'AR',
    });
  });

  it('rejects lowercase, free-text, or unsupported ISO codes on profile updates', () => {
    expect(() =>
      buildProfileUpdatePayload({ nationalityCountryCode: 'uy' }),
    ).toThrow();
    expect(() =>
      buildProfileUpdatePayload({ nationalityCountryCode: 'Uruguay' }),
    ).toThrow();
    expect(() =>
      buildProfileUpdatePayload({ residenceCountryCode: 'ZZ' }),
    ).toThrow();
  });

  it('preserves UY nationality separately from AR careCountry across form state and payload roundtrip', () => {
    const form = buildFormState({
      email: 'patient@example.invalid',
      profile: {
        firstName: 'Lucía',
        lastName: 'Silva',
        phone: '+541155550000',
        nationalityCountryCode: 'UY',
        residenceCountryCode: 'AR',
      },
      patient: {
        careCountry: 'AR',
      } as never,
    });

    expect(form.nationalityCountryCode).toBe('UY');
    expect(form.residenceCountryCode).toBe('AR');

    const payload = buildPayload(form);
    expect(payload.profile.nationalityCountryCode).toBe('UY');
    expect(payload.profile.residenceCountryCode).toBe('AR');
    expect(payload.patient).not.toHaveProperty('careCountry');
  });
});
