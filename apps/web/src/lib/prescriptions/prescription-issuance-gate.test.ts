import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkDirectPrescriptionIssuance as check,
  hasEligibleProfessionalPadesCertificate as eligibleCertificate,
  resolveDoctorCanonicalCountry,
} from './prescription-issuance-gate';

const approvedAR = {
  prescriptionCountry: 'AR',
  doctorCountry: 'AR',
  patientCountry: 'AR',
  farmalinkGovernanceEnabled: true,
} as const;

describe('proof-of-issuance clinical gate', () => {
  it('does not infer Argentina from a missing or unsupported country', () => {
    expect(check({ ...approvedAR, prescriptionCountry: null })).toEqual({
      ok: false, code: 'prescription_country_required',
    });
    expect(check({ ...approvedAR, prescriptionCountry: 'UY' })).toEqual({
      ok: false, code: 'prescription_country_required',
    });
  });

  it('rejects country mismatches or missing country even with approval enabled', () => {
    expect(check({ ...approvedAR, doctorCountry: 'BR' })).toEqual({
      ok: false, code: 'doctor_country_mismatch',
    });
    expect(check({ ...approvedAR, patientCountry: null })).toEqual({
      ok: false, code: 'patient_country_required_or_mismatched',
    });
  });

  it('blocks Brazilian direct PAdES issuance by default so official BR issuance stays on Memed', () => {
    expect(check({
      prescriptionCountry: 'BR', doctorCountry: 'BR', patientCountry: 'BR',
      farmalinkGovernanceEnabled: false,
    })).toEqual({ ok: false, code: 'br_requires_memed_provider' });
  });

  it('allows Brazilian internal PAdES only when explicitly opted in by owner configuration without Farmalink', () => {
    expect(check({
      prescriptionCountry: 'BR', doctorCountry: 'BR', patientCountry: 'BR',
      farmalinkGovernanceEnabled: false,
      allowBrazilInternalPades: true,
    })).toEqual({ ok: true, country: 'BR' });
  });

  it('keeps Web BR prescription portal free of internal PAdES fallback controls', () => {
    const pageSource = readFileSync(
      resolve(__dirname, '../../components/doctors/DoctorsPrescriptionsPage.tsx'),
      'utf-8',
    );
    expect(pageSource).not.toContain('Receita BR interna');
    expect(pageSource).toContain('certificateCountry === "AR"\n              ? async (id: UUID) => {');
  });

  it('defaults Argentina to disabled until governance enables Farmalink', () => {
    expect(check({ ...approvedAR, farmalinkGovernanceEnabled: false })).toEqual({
      ok: false, code: 'farmalink_governance_disabled',
    });
  });

  it('rejects self-signed and expired certificates before external provider calls', () => {
    const now = Date.parse('2026-11-04T12:00:00Z');
    const base = {
      acProvider: 'accredited_demo_ca',
      signatureMethod: 'ac_external',
      certValidUntil: '2027-11-04T12:00:00Z',
    };
    expect(eligibleCertificate(null, now)).toBe(false);
    expect(eligibleCertificate({ ...base, acProvider: 'self_signed' }, now)).toBe(false);
    expect(eligibleCertificate({ ...base, signatureMethod: 'electronic_simple' }, now)).toBe(false);
    expect(eligibleCertificate({ ...base, signatureMethod: 'electronic_simple' }, now, false)).toBe(true);
    expect(eligibleCertificate({ ...base, certValidUntil: '2025-11-04T12:00:00Z' }, now)).toBe(false);
    expect(eligibleCertificate(base, now)).toBe(true);
  });

  it('only allows matched Argentine clinical country when governance enables Farmalink', () => {
    expect(check(approvedAR)).toEqual({ ok: true, country: 'AR' });
  });

  it('rejects contradictory care_country and license_type combinations symmetrically with Android', () => {
    expect(resolveDoctorCanonicalCountry({ careCountry: 'AR', licenseType: 'MN', ufBrazil: null })).toBe('AR');
    expect(resolveDoctorCanonicalCountry({ careCountry: 'AR', licenseType: 'MP', ufBrazil: null })).toBe('AR');
    expect(resolveDoctorCanonicalCountry({ careCountry: 'BR', licenseType: 'CRM', ufBrazil: 'RS' })).toBe('BR');
    expect(resolveDoctorCanonicalCountry({ careCountry: null, licenseType: 'CRM', ufBrazil: 'SP' })).toBe('BR');
    expect(resolveDoctorCanonicalCountry({ careCountry: null, licenseType: 'MN', ufBrazil: null })).toBe('AR');

    // Contradictions and incomplete CRM credentials must fail closed
    expect(resolveDoctorCanonicalCountry({ careCountry: 'AR', licenseType: 'CRM', ufBrazil: 'RS' })).toBeNull();
    expect(resolveDoctorCanonicalCountry({ careCountry: 'AR', licenseType: 'MN', ufBrazil: 'SP' })).toBeNull();
    expect(resolveDoctorCanonicalCountry({ careCountry: 'BR', licenseType: 'MN', ufBrazil: null })).toBeNull();
    expect(resolveDoctorCanonicalCountry({ careCountry: 'BR', licenseType: 'MP', ufBrazil: 'RS' })).toBeNull();
    expect(resolveDoctorCanonicalCountry({ careCountry: 'BR', licenseType: 'CRM', ufBrazil: null })).toBeNull();
    expect(resolveDoctorCanonicalCountry({ careCountry: null, licenseType: 'CRM', ufBrazil: '' })).toBeNull();
  });
});
