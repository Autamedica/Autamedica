import { validCpf } from '@/lib/prescriptions/brazil/cpf';
import { isValidEventualPatientBirthDate } from '@/lib/prescriptions/eventual-patient';

export type InlineIdentityTarget = 'patient' | 'doctor';

export type InlinePatientFieldName =
  | 'dni'
  | 'cuil'
  | 'cpf'
  | 'birth_date'
  | 'gender'
  | 'address'
  | 'full_name';

export type InlineDoctorFieldName =
  | 'professional_address'
  | 'dni'
  | 'cuil'
  | 'birth_date'
  | 'gender'
  | 'refeps_id'
  | 'specialty'
  | 'enrollment_jurisdiction'
  | 'license_type'
  | 'cpf';

export type InlineIdentityFieldKey =
  | `patient.${InlinePatientFieldName}`
  | `doctor.${InlineDoctorFieldName}`;

export interface InlineIdentityFieldOption {
  value: string;
  labelEs: string;
  labelPt: string;
}

export interface InlineIdentityFieldDescriptor {
  key: InlineIdentityFieldKey;
  target: InlineIdentityTarget;
  field: InlinePatientFieldName | InlineDoctorFieldName;
  inputType: 'text' | 'numeric' | 'date' | 'select';
  labelEs: string;
  labelPt: string;
  placeholderEs: string;
  placeholderPt: string;
  hintEs?: string;
  hintPt?: string;
  options?: InlineIdentityFieldOption[];
}

const GENDER_OPTIONS: InlineIdentityFieldOption[] = [
  { value: 'female', labelEs: 'Femenino', labelPt: 'Feminino' },
  { value: 'male', labelEs: 'Masculino', labelPt: 'Masculino' },
  { value: 'other', labelEs: 'Otro / No binario', labelPt: 'Outro' },
];

const LICENSE_TYPE_OPTIONS: InlineIdentityFieldOption[] = [
  { value: 'MN', labelEs: 'MN (Matrícula Nacional)', labelPt: 'MN (Registro Nacional)' },
  { value: 'MP', labelEs: 'MP (Matrícula Provincial)', labelPt: 'MP (Registro Provincial)' },
];

const AR_PROVINCE_OPTIONS: InlineIdentityFieldOption[] = [
  { value: 'CABA', labelEs: 'CABA (Ciudad Autónoma de Buenos Aires)', labelPt: 'CABA' },
  { value: 'Buenos Aires', labelEs: 'Provincia de Buenos Aires', labelPt: 'Buenos Aires' },
  { value: 'Catamarca', labelEs: 'Catamarca', labelPt: 'Catamarca' },
  { value: 'Chaco', labelEs: 'Chaco', labelPt: 'Chaco' },
  { value: 'Chubut', labelEs: 'Chubut', labelPt: 'Chubut' },
  { value: 'Cordoba', labelEs: 'Córdoba', labelPt: 'Córdoba' },
  { value: 'Corrientes', labelEs: 'Corrientes', labelPt: 'Corrientes' },
  { value: 'Entre Rios', labelEs: 'Entre Ríos', labelPt: 'Entre Ríos' },
  { value: 'Formosa', labelEs: 'Formosa', labelPt: 'Formosa' },
  { value: 'Jujuy', labelEs: 'Jujuy', labelPt: 'Jujuy' },
  { value: 'La Pampa', labelEs: 'La Pampa', labelPt: 'La Pampa' },
  { value: 'La Rioja', labelEs: 'La Rioja', labelPt: 'La Rioja' },
  { value: 'Mendoza', labelEs: 'Mendoza', labelPt: 'Mendoza' },
  { value: 'Misiones', labelEs: 'Misiones', labelPt: 'Misiones' },
  { value: 'Neuquen', labelEs: 'Neuquén', labelPt: 'Neuquén' },
  { value: 'Rio Negro', labelEs: 'Río Negro', labelPt: 'Río Negro' },
  { value: 'Salta', labelEs: 'Salta', labelPt: 'Salta' },
  { value: 'San Juan', labelEs: 'San Juan', labelPt: 'San Juan' },
  { value: 'San Luis', labelEs: 'San Luis', labelPt: 'San Luis' },
  { value: 'Santa Cruz', labelEs: 'Santa Cruz', labelPt: 'Santa Cruz' },
  { value: 'Santa Fe', labelEs: 'Santa Fe', labelPt: 'Santa Fe' },
  { value: 'Santiago del Estero', labelEs: 'Santiago del Estero', labelPt: 'Santiago del Estero' },
  { value: 'Tierra del Fuego', labelEs: 'Tierra del Fuego', labelPt: 'Tierra del Fuego' },
  { value: 'Tucuman', labelEs: 'Tucumán', labelPt: 'Tucumán' },
];

export const INLINE_IDENTITY_FIELD_CATALOG: Record<
  InlineIdentityFieldKey,
  InlineIdentityFieldDescriptor
> = {
  'patient.dni': {
    key: 'patient.dni',
    target: 'patient',
    field: 'dni',
    inputType: 'numeric',
    labelEs: 'DNI del paciente',
    labelPt: 'DNI do paciente',
    placeholderEs: 'Ej.: 30123456',
    placeholderPt: 'Ex.: 30123456',
    hintEs: 'Se guarda en la ficha del paciente para futuras emisiones.',
    hintPt: 'Salvo no cadastro do paciente para próximas emissões.',
  },
  'patient.cuil': {
    key: 'patient.cuil',
    target: 'patient',
    field: 'cuil',
    inputType: 'numeric',
    labelEs: 'CUIL del paciente (11 dígitos)',
    labelPt: 'CUIL do paciente (11 dígitos)',
    placeholderEs: 'Ej.: 27301234568',
    placeholderPt: 'Ex.: 27301234568',
    hintEs: 'Se guarda en el perfil del paciente para Farmalink.',
    hintPt: 'Salvo no perfil do paciente para futuras emissões.',
  },
  'patient.cpf': {
    key: 'patient.cpf',
    target: 'patient',
    field: 'cpf',
    inputType: 'numeric',
    labelEs: 'CPF del paciente (11 dígitos)',
    labelPt: 'CPF do paciente (11 dígitos)',
    placeholderEs: '000.000.000-00',
    placeholderPt: '000.000.000-00',
    hintEs: 'Se guarda en la ficha del paciente para futuras emisiones.',
    hintPt: 'Salvo no cadastro do paciente para futuras emissões.',
  },
  'patient.birth_date': {
    key: 'patient.birth_date',
    target: 'patient',
    field: 'birth_date',
    inputType: 'date',
    labelEs: 'Fecha de nacimiento del paciente',
    labelPt: 'Data de nascimento do paciente',
    placeholderEs: 'AAAA-MM-DD',
    placeholderPt: 'AAAA-MM-DD',
    hintEs: 'Se guarda en el perfil del paciente para futuras emisiones.',
    hintPt: 'Salvo no perfil do paciente para próximas emissões.',
  },
  'patient.gender': {
    key: 'patient.gender',
    target: 'patient',
    field: 'gender',
    inputType: 'select',
    labelEs: 'Sexo del paciente',
    labelPt: 'Sexo do paciente',
    placeholderEs: 'Seleccionar',
    placeholderPt: 'Selecionar',
    options: GENDER_OPTIONS,
  },
  'patient.address': {
    key: 'patient.address',
    target: 'patient',
    field: 'address',
    inputType: 'text',
    labelEs: 'Domicilio del paciente (opcional)',
    labelPt: 'Endereço do paciente (opcional)',
    placeholderEs: 'Calle, número, localidad',
    placeholderPt: 'Rua, número, cidade',
  },
  'patient.full_name': {
    key: 'patient.full_name',
    target: 'patient',
    field: 'full_name',
    inputType: 'text',
    labelEs: 'Nombre y apellido del paciente',
    labelPt: 'Nome completo do paciente',
    placeholderEs: 'Ej.: María González',
    placeholderPt: 'Ex.: Maria Silva',
  },
  'doctor.professional_address': {
    key: 'doctor.professional_address',
    target: 'doctor',
    field: 'professional_address',
    inputType: 'text',
    labelEs: 'Tu domicilio profesional de atención',
    labelPt: 'Seu endereço profissional de atendimento',
    placeholderEs: 'Ej.: Av. Santa Fe 1500, CABA',
    placeholderPt: 'Ex.: Av. Paulista 1000, São Paulo',
    hintEs: 'Se guarda en tu perfil médico para todas tus próximas recetas.',
    hintPt: 'Salvo no seu perfil médico para todas as próximas receitas.',
  },
  'doctor.dni': {
    key: 'doctor.dni',
    target: 'doctor',
    field: 'dni',
    inputType: 'numeric',
    labelEs: 'Tu DNI profesional',
    labelPt: 'Seu documento (DNI)',
    placeholderEs: 'Ej.: 22333444',
    placeholderPt: 'Ex.: 22333444',
    hintEs: 'Se guarda en tu perfil médico para futuras emisiones.',
    hintPt: 'Salvo no seu perfil médico para próximas emissões.',
  },
  'doctor.cuil': {
    key: 'doctor.cuil',
    target: 'doctor',
    field: 'cuil',
    inputType: 'numeric',
    labelEs: 'Tu CUIL profesional (11 dígitos)',
    labelPt: 'Seu CUIL profissional (11 dígitos)',
    placeholderEs: 'Ej.: 20223334445',
    placeholderPt: 'Ex.: 20223334445',
    hintEs: 'Se guarda en tu perfil médico para futuras emisiones.',
    hintPt: 'Salvo no seu perfil médico para próximas emissões.',
  },
  'doctor.birth_date': {
    key: 'doctor.birth_date',
    target: 'doctor',
    field: 'birth_date',
    inputType: 'date',
    labelEs: 'Tu fecha de nacimiento',
    labelPt: 'Sua data de nascimento',
    placeholderEs: 'AAAA-MM-DD',
    placeholderPt: 'AAAA-MM-DD',
    hintEs: 'Requerida por Farmalink. Se guarda en tu perfil médico.',
    hintPt: 'Salva no seu perfil médico para próximas emissões.',
  },
  'doctor.gender': {
    key: 'doctor.gender',
    target: 'doctor',
    field: 'gender',
    inputType: 'select',
    labelEs: 'Tu sexo',
    labelPt: 'Seu sexo',
    placeholderEs: 'Seleccionar',
    placeholderPt: 'Selecionar',
    options: GENDER_OPTIONS,
  },
  'doctor.refeps_id': {
    key: 'doctor.refeps_id',
    target: 'doctor',
    field: 'refeps_id',
    inputType: 'numeric',
    labelEs: 'Tu código REFEPS',
    labelPt: 'Seu código REFEPS',
    placeholderEs: 'Ej.: 54122333444',
    placeholderPt: 'Ex.: 54122333444',
    hintEs: 'Se guarda en tu perfil médico para próximas recetas.',
    hintPt: 'Salvo no seu perfil médico para próximas receitas.',
  },
  'doctor.specialty': {
    key: 'doctor.specialty',
    target: 'doctor',
    field: 'specialty',
    inputType: 'text',
    labelEs: 'Tu especialidad médica',
    labelPt: 'Sua especialidade médica',
    placeholderEs: 'Ej.: Clínica Médica',
    placeholderPt: 'Ex.: Clínica Médica',
    hintEs: 'Se guarda en tu perfil médico para futuras emisiones.',
    hintPt: 'Salvo no seu perfil médico para próximas emissões.',
  },
  'doctor.enrollment_jurisdiction': {
    key: 'doctor.enrollment_jurisdiction',
    target: 'doctor',
    field: 'enrollment_jurisdiction',
    inputType: 'select',
    labelEs: 'Provincia / jurisdicción de matrícula',
    labelPt: 'Jurisdição do registro profissional',
    placeholderEs: 'Seleccionar provincia',
    placeholderPt: 'Selecionar jurisdição',
    options: AR_PROVINCE_OPTIONS,
  },
  'doctor.license_type': {
    key: 'doctor.license_type',
    target: 'doctor',
    field: 'license_type',
    inputType: 'select',
    labelEs: 'Tipo de matrícula',
    labelPt: 'Tipo de registro',
    placeholderEs: 'Seleccionar',
    placeholderPt: 'Selecionar',
    options: LICENSE_TYPE_OPTIONS,
  },
  'doctor.cpf': {
    key: 'doctor.cpf',
    target: 'doctor',
    field: 'cpf',
    inputType: 'numeric',
    labelEs: 'Tu CPF profesional (11 dígitos)',
    labelPt: 'Seu CPF profissional (11 dígitos)',
    placeholderEs: '000.000.000-00',
    placeholderPt: '000.000.000-00',
  },
};

const FARMALINK_FIELD_TO_INLINE_KEY: Record<string, InlineIdentityFieldKey> = {
  'affiliate.documentNumber': 'patient.dni',
  'affiliate.cuil': 'patient.cuil',
  'affiliate.birthDate': 'patient.birth_date',
  'affiliate.sex': 'patient.gender',
  'affiliate.fullName': 'patient.full_name',
  'affiliate.lastName': 'patient.full_name',
  'prescriber.address': 'doctor.professional_address',
  'prescriber.documentNumber': 'doctor.dni',
  'prescriber.cuil': 'doctor.cuil',
  'prescriber.birthDate': 'doctor.birth_date',
  'prescriber.sex': 'doctor.gender',
  'prescriber.refeps': 'doctor.refeps_id',
  'prescriber.license.especialidad': 'doctor.specialty',
  'prescriber.license.provincia': 'doctor.enrollment_jurisdiction',
  'prescriber.license.tipo': 'doctor.license_type',
};

const ERROR_CODE_TO_INLINE_KEY: Record<string, InlineIdentityFieldKey> = {
  missing_professional_address: 'doctor.professional_address',
  missing_patient_identification: 'patient.dni',
  br_patient_cpf_required: 'patient.cpf',
  br_doctor_cpf_required: 'doctor.cpf',
  missing_refeps_id: 'doctor.refeps_id',
  invalid_demo_refeps: 'doctor.refeps_id',
};

function extractFarmalinkFieldKeys(
  details?: Record<string, unknown> | null,
): InlineIdentityFieldKey[] {
  const keys: InlineIdentityFieldKey[] = [];
  const pushKey = (key: InlineIdentityFieldKey | undefined) => {
    if (key && !keys.includes(key)) keys.push(key);
  };

  if (Array.isArray(details?.missingFields)) {
    for (const raw of details.missingFields) {
      if (typeof raw === 'string') {
        pushKey(FARMALINK_FIELD_TO_INLINE_KEY[raw.trim()]);
      }
    }
  }

  const detailText = typeof details?.detail === 'string' ? details.detail : '';
  if (detailText) {
    for (const [farmalinkField, inlineKey] of Object.entries(FARMALINK_FIELD_TO_INLINE_KEY)) {
      if (detailText.includes(farmalinkField)) {
        pushKey(inlineKey);
      }
    }
  }

  return keys;
}

/**
 * Resolves single missing patient/doctor identity fields that can be completed
 * inline in the prescription modal and persisted to the corresponding profile.
 * Never returns patient address as a blocking requirement.
 */
export function resolveInlineIdentityFieldsFromError(
  errorCode: string,
  details?: Record<string, unknown> | null,
): InlineIdentityFieldDescriptor[] {
  const normalizedCode = errorCode.trim();
  const keys: InlineIdentityFieldKey[] = [];

  const directKey = ERROR_CODE_TO_INLINE_KEY[normalizedCode];
  if (directKey) {
    keys.push(directKey);
  }

  if (normalizedCode === 'farmalink_mapping_failed') {
    for (const key of extractFarmalinkFieldKeys(details)) {
      if (!keys.includes(key)) keys.push(key);
    }
  }

  return keys.map((key) => INLINE_IDENTITY_FIELD_CATALOG[key]);
}

export function validateInlineIdentityFieldValue(
  descriptor: InlineIdentityFieldDescriptor,
  rawValue: string,
  isPt = false,
): { ok: true; normalized: string } | { ok: false; error: string } {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: isPt ? 'Preencha este campo para continuar.' : 'Completá este campo para continuar.',
    };
  }

  switch (descriptor.field) {
    case 'dni': {
      const digits = trimmed.replace(/\D/g, '');
      if (!/^\d{7,8}$/.test(digits)) {
        return {
          ok: false,
          error: isPt
            ? 'Informe um DNI válido com 7 ou 8 dígitos.'
            : 'Ingresá un DNI válido de 7 u 8 dígitos.',
        };
      }
      return { ok: true, normalized: digits };
    }
    case 'cuil': {
      const digits = trimmed.replace(/\D/g, '');
      if (!/^\d{11}$/.test(digits)) {
        return {
          ok: false,
          error: isPt
            ? 'Informe um CUIL válido de 11 dígitos.'
            : 'Ingresá un CUIL válido de 11 dígitos.',
        };
      }
      return { ok: true, normalized: digits };
    }
    case 'cpf': {
      const digits = trimmed.replace(/\D/g, '');
      if (!validCpf(digits)) {
        return {
          ok: false,
          error: isPt ? 'Informe um CPF válido de 11 dígitos.' : 'Ingresá un CPF válido de 11 dígitos.',
        };
      }
      return { ok: true, normalized: digits };
    }
    case 'birth_date': {
      if (!isValidEventualPatientBirthDate(trimmed)) {
        return {
          ok: false,
          error: isPt
            ? 'Informe uma data de nascimento válida (AAAA-MM-DD).'
            : 'Ingresá una fecha de nacimiento válida (AAAA-MM-DD).',
        };
      }
      return { ok: true, normalized: trimmed };
    }
    case 'gender': {
      if (!['male', 'female', 'other', 'prefer_not_to_say'].includes(trimmed)) {
        return {
          ok: false,
          error: isPt ? 'Selecione uma opção válida.' : 'Seleccioná una opción válida.',
        };
      }
      return { ok: true, normalized: trimmed };
    }
    case 'professional_address': {
      if (trimmed.length < 5 || trimmed.length > 300) {
        return {
          ok: false,
          error: isPt
            ? 'Informe um endereço profissional válido (mínimo 5 caracteres).'
            : 'Ingresá un domicilio profesional válido (mínimo 5 caracteres).',
        };
      }
      return { ok: true, normalized: trimmed };
    }
    case 'address': {
      if (trimmed.length > 300) {
        return {
          ok: false,
          error: isPt ? 'Endereço muito longo (máximo 300 caracteres).' : 'Domicilio demasiado largo (máximo 300 caracteres).',
        };
      }
      return { ok: true, normalized: trimmed };
    }
    case 'full_name': {
      const collapsed = trimmed.replace(/\s+/g, ' ');
      if (collapsed.length < 3 || collapsed.length > 200 || collapsed.split(' ').length < 2) {
        return {
          ok: false,
          error: isPt ? 'Informe nome e sobrenome completos.' : 'Ingresá nombre y apellido completos.',
        };
      }
      return { ok: true, normalized: collapsed };
    }
    case 'refeps_id': {
      const digits = trimmed.replace(/\D/g, '');
      if (!/^[0-9\s-]+$/.test(trimmed) || !/^\d{4,20}$/.test(digits)) {
        return {
          ok: false,
          error: isPt ? 'Informe um código REFEPS numérico válido.' : 'Ingresá un código REFEPS numérico válido.',
        };
      }
      return { ok: true, normalized: digits };
    }
    case 'specialty': {
      if (trimmed.length < 2 || trimmed.length > 120) {
        return {
          ok: false,
          error: isPt ? 'Informe uma especialidade válida.' : 'Ingresá una especialidad médica válida.',
        };
      }
      return { ok: true, normalized: trimmed };
    }
    case 'enrollment_jurisdiction': {
      if (trimmed.length < 1 || trimmed.length > 80) {
        return {
          ok: false,
          error: isPt ? 'Selecione uma jurisdição válida.' : 'Seleccioná una provincia o jurisdicción válida.',
        };
      }
      return { ok: true, normalized: trimmed };
    }
    case 'license_type': {
      const upper = trimmed.toUpperCase();
      if (upper !== 'MN' && upper !== 'MP') {
        return {
          ok: false,
          error: isPt ? 'Selecione MN ou MP.' : 'Seleccioná MN o MP.',
        };
      }
      return { ok: true, normalized: upper };
    }
  }
}
