/**
 * Server-side clinical issuance gate.
 * Saving a draft is NOT equivalent to an officially issued prescription.
 * This gate must run before any vendor, PDF, CUIR, audit or storage mutation.
 */
export type IssuanceGateCode =
  | 'prescription_country_required'
  | 'doctor_country_mismatch'
  | 'patient_country_required_or_mismatched'
  | 'br_requires_memed_provider'
  | 'farmalink_governance_disabled';

export type IssuanceCountry = 'AR' | 'BR';

export function checkDirectPrescriptionIssuance(input: {
  prescriptionCountry: string | null | undefined;
  doctorCountry: string | null | undefined;
  patientCountry: string | null | undefined;
  farmalinkGovernanceEnabled: boolean;
  allowBrazilInternalPades?: boolean;
}): { ok: true; country: IssuanceCountry } | { ok: false; code: IssuanceGateCode } {
  const country = input.prescriptionCountry;
  if (country !== 'AR' && country !== 'BR') {
    return { ok: false, code: 'prescription_country_required' };
  }
  if (input.doctorCountry !== country) {
    return { ok: false, code: 'doctor_country_mismatch' };
  }
  if (input.patientCountry !== country) {
    return { ok: false, code: 'patient_country_required_or_mismatched' };
  }

  // Official Brazilian prescriptions must be emitted through Memed ICP-Brasil.
  // Never fall back to the internal PAdES emitter unless the owner explicitly
  // enables internal fallback via environment configuration.
  if (country === 'BR' && input.allowBrazilInternalPades !== true) {
    return { ok: false, code: 'br_requires_memed_provider' };
  }

  // Argentina follows the runtime Farmalink governance switch; professional
  // REFEPS/SSS validation and actual PAdES signing are checked independently.
  if (country === 'AR' && !input.farmalinkGovernanceEnabled) {
    return { ok: false, code: 'farmalink_governance_disabled' };
  }
  return { ok: true, country };
}

export function hasEligibleProfessionalPadesCertificate(
  certificate: {
    acProvider: string;
    signatureMethod: string;
    certValidUntil: string;
  } | null,
  nowMs: number = Date.now(),
  requireExternalAc = true,
): boolean {
  if (!certificate?.acProvider || certificate.acProvider === 'self_signed') return false;
  if (requireExternalAc && certificate.signatureMethod !== 'ac_external') return false;
  const expiresAt = Date.parse(certificate.certValidUntil);
  return Number.isFinite(expiresAt) && expiresAt > nowMs;
}
