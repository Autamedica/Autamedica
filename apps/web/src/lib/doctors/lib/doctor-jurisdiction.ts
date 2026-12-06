/**
 * Normalizes doctor jurisdiction and credential fields across both raw snake_case
 * DB rows and camelCase objects produced by `toCamel()` in `doctorsRepo`.
 */

export interface DoctorJurisdictionLike {
  care_country?: string | null;
  careCountry?: string | null;
  license_type?: string | null;
  licenseType?: string | null;
  uf_brazil?: string | null;
  ufBrazil?: string | null;
  license_number?: string | null;
  licenseNumber?: string | null;
}

export function resolveDoctorCareCountry(
  doctor: DoctorJurisdictionLike | null | undefined,
): 'BR' | 'AR' | null {
  if (!doctor) return null;

  const explicit = String(doctor.careCountry ?? doctor.care_country ?? '')
    .trim()
    .toUpperCase();
  if (explicit === 'BR' || explicit === 'AR') {
    return explicit;
  }

  const licenseType = String(doctor.licenseType ?? doctor.license_type ?? '')
    .trim()
    .toUpperCase();
  const ufBrazil = String(doctor.ufBrazil ?? doctor.uf_brazil ?? '')
    .trim()
    .toUpperCase();
  const licenseNumber = String(doctor.licenseNumber ?? doctor.license_number ?? '')
    .trim()
    .toUpperCase();

  if (licenseType === 'CRM' || ufBrazil !== '' || /\bCRM[-\s/]*[A-Z]{2}\b/.test(licenseNumber)) {
    return 'BR';
  }
  if (licenseType === 'MN' || licenseType === 'MP') {
    return 'AR';
  }

  return null;
}

export function isBrazilianDoctorProfile(
  doctor: DoctorJurisdictionLike | null | undefined,
): boolean {
  return resolveDoctorCareCountry(doctor) === 'BR';
}

export function getDoctorPortalLocale(
  doctor: DoctorJurisdictionLike | null | undefined,
): 'pt-BR' | 'es-AR' {
  return isBrazilianDoctorProfile(doctor) ? 'pt-BR' : 'es-AR';
}

export function getDoctorUfBrazil(
  doctor: DoctorJurisdictionLike | null | undefined,
): string | null {
  const value = String(doctor?.ufBrazil ?? doctor?.uf_brazil ?? '')
    .trim()
    .toUpperCase();
  return value || null;
}

export function getDoctorLicenseNumber(
  doctor: DoctorJurisdictionLike | null | undefined,
): string | null {
  const value = String(doctor?.licenseNumber ?? doctor?.license_number ?? '').trim();
  return value || null;
}
