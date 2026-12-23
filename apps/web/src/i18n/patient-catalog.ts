import { formatSpecialtyLabel } from '@/lib/doctors/public-profile-view';
import { getI18n, type Locale } from './index';

type CatalogKey = keyof ReturnType<typeof getI18n>['dict']['patientPortal']['catalog'];

// Only translate known catalog copy. Matching complete values avoids replacing
// customized descriptions, clinical instructions or the names of new partners.
const catalogKeys = new Map<string, CatalogKey>();
for (const locale of ['es', 'pt'] as const) {
  const catalog = getI18n(locale).dict.patientPortal.catalog;
  for (const key of Object.keys(catalog) as CatalogKey[]) {
    catalogKeys.set(catalog[key], key);
  }
}

export function patientCatalogText(value: string | null | undefined, locale: Locale): string {
  if (!value?.trim()) return '';
  const copy = getI18n(locale).dict.patientPortal;
  const key = catalogKeys.get(value.trim());
  return key ? copy.catalog[key] : `${copy.originalCatalog} · ${value}`;
}

export function screeningFrequency(value: string, locale: Locale): string {
  const copy = getI18n(locale).dict.patientPortal;
  const frequencies = copy.screeningFrequency;
  if (Object.prototype.hasOwnProperty.call(frequencies, value)) {
    return frequencies[value as keyof typeof frequencies];
  }
  return value ? `${copy.originalCatalog} · ${value}` : '';
}

// The specialty stored on the doctor remains the search/booking key.
const specialtyLabels: Record<string, Record<Locale, string>> = {
  pneumology: { es: 'Neumonología', pt: 'Pneumologia' },
  gastroenterology: { es: 'Gastroenterología', pt: 'Gastroenterologia' },
  urology: { es: 'Urología', pt: 'Urologia' },
  general: { es: 'Médico general', pt: 'Clínico geral' },
  internal: { es: 'Clínica Médica', pt: 'Clínica Médica' },
  pediatrics: { es: 'Pediatría', pt: 'Pediatria' },
  cardiology: { es: 'Cardiología', pt: 'Cardiologia' },
  psychiatry: { es: 'Psiquiatría', pt: 'Psiquiatria' },
  dermatology: { es: 'Dermatología', pt: 'Dermatologia' },
  gynecology: { es: 'Ginecología', pt: 'Ginecologia' },
  traumatology: { es: 'Traumatología', pt: 'Ortopedia e Traumatologia' },
  neurology: { es: 'Neurología', pt: 'Neurologia' },
  ophthalmology: { es: 'Oftalmología', pt: 'Oftalmologia' },
};

export function patientSpecialty(value: string | null | undefined, locale: Locale): string {
  const name = formatSpecialtyLabel(value, locale === 'pt');
  const matched = Object.values(specialtyLabels).find(
    (labels) => labels.es.toLowerCase() === name.toLowerCase() || labels.pt.toLowerCase() === name.toLowerCase(),
  );
  return matched?.[locale] ?? name;
}
