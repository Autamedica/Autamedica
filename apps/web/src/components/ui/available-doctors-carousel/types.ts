import type { BillingCurrencyCode, CareCountryCode } from '@/i18n/patient-localization';

export interface Doctor {
  id: string;
  name: string;
  photoUrl?: string;
  specialty: string;
  city?: string;
  matricula?: string;
  careCountry?: CareCountryCode | null;
  currency?: BillingCurrencyCode | null;
  price?: number;
  rating?: number;
  languages?: string[];
  experienceYears?: number;
  hospital?: string;
  university?: string;
  availability?: 'available' | 'today' | 'tomorrow' | 'full';
  verified?: boolean;
}
