import type { PatientProfileUpdateInput } from '@/lib/patients/lib/zod/patients';
import type { ProfileUpdateInput } from '@/lib/patients/lib/zod/profiles';

type FormGender = '' | 'male' | 'female' | 'other' | 'prefer_not_to_say';
type FormBloodType = '' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export interface PatientProfileFormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  nationalityCountryCode: string;
  residenceCountryCode: string;
  timezone: string;
  dni: string;
  birthDate: string;
  gender: FormGender;
  identityStatus: 'unverified' | 'pending' | 'verified_renaper' | 'mismatch' | 'not_applicable';
  officialFullName: string;
  officialFirstName: string;
  officialLastName: string;
  officialCuil: string;
  officialBirthDate: string;
  officialGender: string;
  pucoCoverageName: string;
  pucoCoverageCode: string;
  bloodType: FormBloodType;
  heightCm: string;
  weightKg: string;
  cuil: string;
  address: string;
  insuranceInfo: unknown | null;
  emergencyContactName: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
  emergencyContactEmail: string;
}

export interface MissingProfileField {
  id: string;
  label: string;
  reason: string;
}

export const EMPTY_FORM: PatientProfileFormState = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  nationalityCountryCode: '',
  residenceCountryCode: '',
  timezone: '',
  dni: '',
  birthDate: '',
  gender: '',
  identityStatus: 'unverified',
  officialFullName: '',
  officialFirstName: '',
  officialLastName: '',
  officialCuil: '',
  officialBirthDate: '',
  officialGender: '',
  pucoCoverageName: '',
  pucoCoverageCode: '',
  bloodType: '',
  heightCm: '',
  weightKg: '',
  cuil: '',
  address: '',
  insuranceInfo: null,
  emergencyContactName: '',
  emergencyContactRelationship: '',
  emergencyContactPhone: '',
  emergencyContactEmail: '',
};

export function asText(value: string | null | undefined): string {
  return typeof value === 'string' ? value : '';
}

export function asMetric(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

export function splitFullName(fullName: string | null | undefined): { firstName: string; lastName: string } {
  if (!fullName) {
    return { firstName: '', lastName: '' };
  }

  const tokens = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { firstName: '', lastName: '' };
  }

  if (tokens.length === 1) {
    return { firstName: tokens[0] ?? '', lastName: '' };
  }

  return {
    firstName: tokens.slice(0, -1).join(' '),
    lastName: tokens.slice(-1).join(' '),
  };
}

export function buildFormState(input: {
  email?: string | null;
  accountFullName?: string | null;
  anamnesisBirthDate?: string | null;
  profile?: {
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
    nationalityCountryCode?: string | null;
    residenceCountryCode?: string | null;
  } | null;
  patient?: {
    timezone?: string | null;
    dni?: string | null;
    birthDate?: string | null;
    gender?: string | null;
    identityStatus?: PatientProfileFormState['identityStatus'] | null;
    officialFullName?: string | null;
    officialFirstName?: string | null;
    officialLastName?: string | null;
    officialCuil?: string | null;
    officialBirthDate?: string | null;
    officialGender?: string | null;
    pucoCoverageName?: string | null;
    pucoCoverageCode?: string | null;
    bloodType?: string | null;
    heightCm?: number | null;
    weightKg?: number | null;
    cuil?: string | null;
    address?: string | null;
    insuranceInfo?: unknown | null;
    emergencyContact?: {
      name?: string | null;
      relationship?: string | null;
      phone?: string | null;
      email?: string | null;
    } | null;
  } | null;
}): PatientProfileFormState {
  const verified = input.patient?.identityStatus === 'verified_renaper';
  const emergency = input.patient?.emergencyContact ?? null;
  const derivedName = splitFullName(input.accountFullName);
  const firstName = verified && input.patient?.officialFirstName ? input.patient.officialFirstName : (asText(input.profile?.firstName) || derivedName.firstName);
  const lastName = verified && input.patient?.officialLastName ? input.patient.officialLastName : (asText(input.profile?.lastName) || derivedName.lastName);
  const birthDate = verified ? (asText(input.patient?.officialBirthDate) || asText(input.patient?.birthDate)) : (asText(input.patient?.birthDate) || asText(input.anamnesisBirthDate));
  const rawGender = verified ? input.patient?.officialGender : input.patient?.gender;
  const formGender = rawGender === 'F' || rawGender?.toLowerCase() === 'female' ? 'female'
    : rawGender === 'M' || rawGender?.toLowerCase() === 'male' ? 'male'
      : rawGender === 'X' || rawGender === 'other' ? 'other' : rawGender;

  return {
    firstName,
    lastName,
    email: asText(input.email ?? input.profile?.email),
    phone: asText(input.profile?.phone),
    nationalityCountryCode: asText(input.profile?.nationalityCountryCode),
    residenceCountryCode: asText(input.profile?.residenceCountryCode),
    timezone: asText(input.patient?.timezone),
    dni: asText(input.patient?.dni),
    birthDate,
    gender: formGender === 'male' || formGender === 'female' || formGender === 'other' || formGender === 'prefer_not_to_say' ? formGender : '',
    identityStatus: input.patient?.identityStatus ?? 'unverified',
    officialFullName: asText(input.patient?.officialFullName),
    officialFirstName: asText(input.patient?.officialFirstName),
    officialLastName: asText(input.patient?.officialLastName),
    officialCuil: asText(input.patient?.officialCuil),
    officialBirthDate: asText(input.patient?.officialBirthDate),
    officialGender: asText(input.patient?.officialGender),
    pucoCoverageName: asText(input.patient?.pucoCoverageName),
    pucoCoverageCode: asText(input.patient?.pucoCoverageCode),
    bloodType:
      input.patient?.bloodType === 'A+' ||
      input.patient?.bloodType === 'A-' ||
      input.patient?.bloodType === 'B+' ||
      input.patient?.bloodType === 'B-' ||
      input.patient?.bloodType === 'AB+' ||
      input.patient?.bloodType === 'AB-' ||
      input.patient?.bloodType === 'O+' ||
      input.patient?.bloodType === 'O-'
        ? input.patient.bloodType
        : '',
    heightCm: asMetric(input.patient?.heightCm),
    weightKg: asMetric(input.patient?.weightKg),
    cuil: verified ? asText(input.patient?.officialCuil) : asText(input.patient?.cuil),
    address: asText(input.patient?.address),
    insuranceInfo: input.patient?.insuranceInfo ?? null,
    emergencyContactName: asText(emergency?.name),
    emergencyContactRelationship: asText(emergency?.relationship),
    emergencyContactPhone: asText(emergency?.phone),
    emergencyContactEmail: asText(emergency?.email),
  };
}

export function toNullableString(value: string): string | null | undefined {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function toNullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function toNullableDigits(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
}

export function computeBmi(heightCm: string, weightKg: string): number | null {
  const height = toNullableNumber(heightCm);
  const weight = toNullableNumber(weightKg);

  if (!height || !weight || height <= 0) {
    return null;
  }

  const bmi = weight / Math.pow(height / 100, 2);
  if (!Number.isFinite(bmi)) {
    return null;
  }

  return Number(bmi.toFixed(1));
}

export function getGenderLabel(
  value: PatientProfileFormState['gender'],
  locale: 'es' | 'pt' = 'es',
): string {
  const isPt = locale === 'pt';
  switch (value) {
    case 'male':
      return 'Masculino';
    case 'female':
      return isPt ? 'Feminino' : 'Femenino';
    case 'other':
      return isPt ? 'Outro' : 'Otro';
    case 'prefer_not_to_say':
      return isPt ? 'Prefiro não informar' : 'Prefiero no decirlo';
    default:
      return isPt ? 'Não informado' : 'Sin especificar';
  }
}

function hasOfficialIdentityData(form: PatientProfileFormState): boolean {
  return form.identityStatus === 'verified_renaper'
    && form.officialFullName.trim().length > 0
    && form.officialCuil.replace(/\D/g, '').length === 11;
}

export function buildMissingFields(
  form: PatientProfileFormState,
  locale: 'es' | 'pt' = 'es',
): MissingProfileField[] {
  const isPt = locale === 'pt';
  const requiredReason = isPt ? 'obrigatório' : 'requerido';
  const pendingReason = isPt ? 'pendente' : 'pendiente';
  const checks: MissingProfileField[] = [];
  const hasIdentitySeed = form.dni.trim().length > 0 && form.gender.trim().length > 0;
  const hasOfficialIdentity = hasIdentitySeed && hasOfficialIdentityData(form);

  if (!form.dni.trim()) {
    checks.push({
      id: 'dni',
      label: 'DNI',
      reason: requiredReason,
    });
  }

  if (!form.gender.trim()) {
    checks.push({
      id: 'gender',
      label: 'Sexo',
      reason: requiredReason,
    });
  }

  if (hasIdentitySeed && !hasOfficialIdentity) {
    checks.push({
      id: 'officialIdentity',
      label: isPt ? 'Identidade oficial' : 'Identidad oficial',
      reason: pendingReason,
    });
  }

  if (!form.phone.trim()) {
    checks.push({
      id: 'phone',
      label: isPt ? 'Telefone' : 'Teléfono',
      reason: requiredReason,
    });
  }

  if (!form.emergencyContactPhone.trim()) {
    checks.push({
      id: 'emergencyContactPhone',
      label: isPt ? 'Telefone de emergência' : 'Teléfono de emergencia',
      reason: requiredReason,
    });
  }

  return checks;
}

export function buildProfileCompletion(form: PatientProfileFormState): number {
  const identitySeedComplete = form.dni.trim().length > 0 && form.gender.trim().length > 0;
  const officialIdentityComplete = identitySeedComplete && hasOfficialIdentityData(form);

  const checks = [
    officialIdentityComplete,
    form.email.trim().length > 0,
    form.phone.trim().length > 0,
    form.bloodType.trim().length > 0,
    form.heightCm.trim().length > 0 && form.weightKg.trim().length > 0,
    form.emergencyContactPhone.trim().length > 0,
  ];

  const completed = checks.filter(Boolean).length;
  return Math.round((completed / checks.length) * 100);
}

export function buildPayload(form: PatientProfileFormState): {
  profile: ProfileUpdateInput;
  patient: PatientProfileUpdateInput;
} {
  return {
    profile: {
      firstName: hasOfficialIdentityData(form) ? form.officialFirstName : toNullableString(form.firstName),
      lastName: hasOfficialIdentityData(form) ? form.officialLastName : toNullableString(form.lastName),
      phone: toNullableString(form.phone),
      nationalityCountryCode: toNullableString(form.nationalityCountryCode) ?? null,
      residenceCountryCode: toNullableString(form.residenceCountryCode) ?? null,
    },
    patient: {
      dni: toNullableDigits(form.dni),
      birthDate: form.birthDate.trim() ? form.birthDate.trim() : null,
      gender: form.gender || null,
      bloodType: form.bloodType || null,
      heightCm: toNullableNumber(form.heightCm),
      weightKg: toNullableNumber(form.weightKg),
      cuil: hasOfficialIdentityData(form) ? form.officialCuil : toNullableString(form.cuil),
      address: toNullableString(form.address),
      timezone: form.timezone.trim() || undefined,
      insuranceInfo: form.insuranceInfo ?? undefined,
      emergencyContact: {
        name: toNullableString(form.emergencyContactName) ?? null,
        relationship: toNullableString(form.emergencyContactRelationship) ?? null,
        phone: toNullableString(form.emergencyContactPhone) ?? null,
        email: toNullableString(form.emergencyContactEmail) ?? null,
      },
    },
  };
}

export function formatSectionName(sectionId: string): string {
  return sectionId
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

export function extractAnamnesisBirthDate(
  sections: Array<{ section: string; data?: Record<string, unknown> | null }>,
): string | null {
  const ageSection = sections.find((section) => section.section === 'edad');
  const rawValue = ageSection?.data?.['fecha_nacimiento'];
  return typeof rawValue === 'string' && rawValue.trim().length > 0 ? rawValue : null;
}
