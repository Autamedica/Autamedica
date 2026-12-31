import type {
  FarmalinkAltaRecetaRequest,
  FarmalinkBajaRecetaRequest,
  FarmalinkBooleanFlag,
  FarmalinkConsultaRecetaRequest,
  FarmalinkDiagnosticoRq,
  FarmalinkDocumentType,
  FarmalinkItemRq,
  FarmalinkMatriculaRq,
  FarmalinkParticularAltaInput,
  FarmalinkParticularConfig,
  FarmalinkPrescriptionMapInput,
  FarmalinkRecetaReferenceRequest,
  FarmalinkSex,
} from './farmalink.types';

export const FARMALINK_ASSIGNED_ORG_ID = '182';
/**
 * Non-empty fallback for `infoCabeceraRq.ipOrigen` when `FARMALINK_IP_ORIGIN` is unset.
 * Decision propia de AutaMedica (Ref #1536); aceptacion por Farmalink en produccion
 * sigue no probada hasta una emision real.
 */
export const FARMALINK_DEFAULT_IP_ORIGIN = '127.0.0.1';
export const FARMALINK_PARTICULAR_PLANS = ['NO POSEE', 'No Posee'] as const;
export const FARMALINK_DEFAULT_PARTICULAR_PLAN = 'NO POSEE';
const ARGENTINE_CUIL_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

const FARMALINK_PROVINCE_ALIASES: Record<string, string> = {
  a: 'A',
  salta: 'A',
  b: 'B',
  'buenos aires': 'B',
  'provincia de buenos aires': 'B',
  'prov de buenos aires': 'B',
  'bs as': 'B',
  bsas: 'B',
  pba: 'B',
  c: 'C',
  caba: 'C',
  'ciudad autonoma de buenos aires': 'C',
  'ciudad de buenos aires': 'C',
  'capital federal': 'C',
  capital: 'C',
  d: 'D',
  'san luis': 'D',
  e: 'E',
  'entre rios': 'E',
  f: 'F',
  'la rioja': 'F',
  g: 'G',
  'santiago del estero': 'G',
  'sgo del estero': 'G',
  h: 'H',
  chaco: 'H',
  j: 'J',
  'san juan': 'J',
  k: 'K',
  catamarca: 'K',
  l: 'L',
  'la pampa': 'L',
  m: 'M',
  mendoza: 'M',
  n: 'N',
  misiones: 'N',
  p: 'P',
  formosa: 'P',
  q: 'Q',
  neuquen: 'Q',
  r: 'R',
  'rio negro': 'R',
  s: 'S',
  'santa fe': 'S',
  t: 'T',
  tucuman: 'T',
  u: 'U',
  chubut: 'U',
  v: 'V',
  'tierra del fuego': 'V',
  'tierra del fuego antartida e islas del atlantico sur': 'V',
  w: 'W',
  corrientes: 'W',
  x: 'X',
  cordoba: 'X',
  y: 'Y',
  jujuy: 'Y',
  z: 'Z',
  'santa cruz': 'Z',
};

const FARMALINK_FIELD_ERROR_MESSAGES: Record<string, string> = {
  'organization.id': `idOrganizacion inválido: AutaMedica requiere FARMALINK_ORG_ID=${FARMALINK_ASSIGNED_ORG_ID} (organization.id)`,
  'organization.type': 'Falta el tipo de organización para Farmalink (FARMALINK_ORG_TYPE) (organization.type)',
  'organization.ipOrigin': 'Falta la IP de origen para Farmalink (FARMALINK_IP_ORIGIN) (organization.ipOrigin)',
  'validity.from': 'Falta o es inválida la fecha de vigencia desde en formato YYYY-MM-DD (validity.from)',
  'validity.to': 'La fecha de vigencia hasta es inválida o anterior a la fecha de emisión (validity.to)',
  treatmentType: 'El tipo de tratamiento Farmalink debe ser N (normal) o P (prolongado) (treatmentType)',
  'affiliate.fullName': 'Falta el nombre completo del paciente/afiliado (affiliate.fullName)',
  'affiliate.lastName': 'Falta el apellido del paciente/afiliado (affiliate.lastName)',
  'affiliate.birthDate': 'Falta o es inválida la fecha de nacimiento del paciente en formato YYYY-MM-DD (affiliate.birthDate)',
  'affiliate.documentNumber': 'Falta o es inválido el número de documento del paciente (affiliate.documentNumber)',
  'affiliate.passportNumber': 'Falta el número de pasaporte del paciente (affiliate.passportNumber)',
  'affiliate.cuil': 'Falta o es inválido el CUIL del paciente de 11 dígitos (affiliate.cuil)',
  'affiliate.credential.codEntidad':
    'Falta o es inválido el código de entidad Farmalink (codEntidad); para receta particular sin cobertura configurá FARMALINK_PARTICULAR_COD_ENTIDAD (affiliate.credential.codEntidad)',
  'affiliate.credential.pan':
    'Falta o es inválido el PAN / credencial Farmalink del paciente (pan); cargá una credencial explícita del paciente o, en receta particular, un DNI argentino (7 u 8 dígitos) y sexo (M/F) válidos (affiliate.credential.pan)',
  'affiliate.credential.plan':
    'Falta o es inválido el plan Farmalink; para receta particular sin cobertura debe ser "NO POSEE" o "No Posee" (affiliate.credential.plan)',
  'prescriber.fullName': 'Falta el nombre completo del médico prescriptor (prescriber.fullName)',
  'prescriber.lastName': 'Falta el apellido del médico prescriptor (prescriber.lastName)',
  'prescriber.birthDate': 'Falta o es inválida la fecha de nacimiento del médico prescriptor en formato YYYY-MM-DD (prescriber.birthDate)',
  'prescriber.documentNumber': 'Falta o es inválido el DNI del médico prescriptor (prescriber.documentNumber)',
  'prescriber.cuil': 'El CUIL del médico prescriptor es inválido (prescriber.cuil)',
  'prescriber.address': 'Falta el domicilio de atención del médico prescriptor (prescriber.address)',
  'prescriber.refeps': 'El código REFEPS del médico prescriptor es inválido (prescriber.refeps)',
  'prescriber.license.tipo': 'Tipo de matrícula inválido o faltante para Farmalink: debe ser MN o MP (prescriber.license.tipo)',
  'prescriber.license.provincia':
    'Provincia de matrícula inválida o faltante para Farmalink: usar código de jurisdicción AR o nombre de provincia argentina (prescriber.license.provincia)',
  'prescriber.license.numero': 'Falta o es inválido el número de matrícula del médico (prescriber.license.numero)',
  'prescriber.license.especialidad': 'Falta la especialidad médica requerida por Farmalink v3 (prescriber.license.especialidad)',
  items: 'La receta debe incluir al menos un medicamento válido para Farmalink (items)',
  external_patient: 'Los pacientes eventuales requieren resolución de identidad antes de emitir en Farmalink (external_patient)',
};

export function formatFarmalinkFieldError(field: string): string {
  const staticMessage = FARMALINK_FIELD_ERROR_MESSAGES[field];
  if (staticMessage) return staticMessage;

  const itemMatch = field.match(/^items\.\d+\.([a-zA-Z]+)$/);
  if (itemMatch) {
    switch (itemMatch[1]) {
      case 'quantity':
        return `Falta o es inválida la cantidad del medicamento (${field})`;
      case 'productCode':
        return `Falta o es inválido el código de producto Farmalink del medicamento (${field})`;
      case 'drugCode':
        return `Falta o es inválido el código de droga Farmalink del medicamento (${field})`;
      case 'genericText':
        return `Falta el texto genérico del medicamento (${field})`;
      case 'commercialName':
        return `Falta la marca comercial sugerida cuando generico=N (${field})`;
    }
  }

  return `Falta o es inválido el campo requerido para Farmalink (${field})`;
}

export class FarmalinkMappingError extends Error {
  public readonly missingFields: string[];

  constructor(
    public readonly field: string,
    message = formatFarmalinkFieldError(field),
    missingFields: string[] = [field],
  ) {
    super(message);
    this.name = 'FarmalinkMappingError';
    this.missingFields = missingFields;
  }
}

export function isValidFarmalinkParticularPlan(plan: string | undefined): boolean {
  const normalized = plan?.trim();
  return normalized === 'NO POSEE' || normalized === 'No Posee';
}

export function normalizeFarmalinkLicenseType(value: string | undefined): 'MN' | 'MP' | undefined {
  const normalized = value
    ?.trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\s]+/g, ' ')
    .trim();
  if (!normalized) return undefined;
  const compact = normalized.replace(/\s+/g, '');
  if (compact === 'MN' || normalized === 'MATRICULA NACIONAL') return 'MN';
  if (compact === 'MP' || normalized === 'MATRICULA PROVINCIAL') return 'MP';
  return undefined;
}

export function normalizeFarmalinkProvince(value: string | undefined): string | undefined {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return undefined;

  const isoMatch = normalized.match(/^ar\s+([a-z])$/);
  if (isoMatch) {
    return FARMALINK_PROVINCE_ALIASES[isoMatch[1]];
  }

  return FARMALINK_PROVINCE_ALIASES[normalized];
}

function assertText(value: string | undefined, field: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new FarmalinkMappingError(field);
  return normalized;
}

function optionalText(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}

function digitsOnly(value: string | number | undefined): string | undefined {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
  if (value && !/^[0-9][0-9.\s-]*$/.test(value.trim())) return undefined;
  const digits = value?.replace(/\D/g, '');
  return digits || undefined;
}

function medicationCode(value: string, field: string): string {
  const code = assertText(value, field);
  if (!/^\d+$/.test(code) || /^0+$/.test(code)) throw new FarmalinkMappingError(field);
  return code.padStart(5, '0');
}

function numberFromDigits(value: string | number | undefined, field: string): number {
  const digits = digitsOnly(value);
  if (!digits) throw new FarmalinkMappingError(field);
  const parsed = Number(digits);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new FarmalinkMappingError(field);
  return parsed;
}

function optionalNumberFromDigits(
  value: string | number | undefined,
  field: string,
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const digits = digitsOnly(value);
  if (!digits) {
    throw new FarmalinkMappingError(field);
  }
  const parsed = Number(digits);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new FarmalinkMappingError(field);
  }
  return parsed;
}

function positiveNumber(value: number | undefined, field: string): number {
  if (value === undefined || !Number.isSafeInteger(value) || value <= 0) {
    throw new FarmalinkMappingError(field);
  }
  return value;
}

function dateOnly(value: string, field: string): string {
  const normalized = assertText(value, field);
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    throw new FarmalinkMappingError(
      field,
      `${formatFarmalinkFieldError(field)} (formato requerido YYYY-MM-DD)`,
    );
  }
  const day = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new FarmalinkMappingError(field);
  }
  return day;
}

function boolFlag(value: boolean | undefined, defaultValue: FarmalinkBooleanFlag): FarmalinkBooleanFlag {
  if (value === undefined) return defaultValue;
  return value ? 'S' : 'N';
}

export function normalizeFarmalinkSex(value: string | undefined): FarmalinkSex {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!normalized) return 'X';
  if (['m', 'male', 'masculino', 'hombre', 'varon'].includes(normalized)) return 'M';
  if (['f', 'female', 'femenino', 'mujer'].includes(normalized)) return 'F';
  return 'X';
}

/**
 * Derives a patient-specific 11-digit particular PAN in Argentine CUIL format
 * from DNI (7-8 non-zero digits) and sex (`M` -> 20, `F` -> 27, with standard
 * AFIP/ANSES mod-11 check digit and `23` collision rule: `9` for `M`, `4` for `F`).
 *
 * Consistent with the PDF criterion approved by Farmalink on 2026-11-25 (Ref #1536).
 * Returns `undefined` when documentType is passport (`PA`), DNI is invalid, or sex
 * is not `M`/`F`.
 */
export function deriveFarmalinkParticularPan(
  documentNumber: string | number | undefined,
  sex: string | undefined,
  documentType?: FarmalinkDocumentType,
): string | undefined {
  if (documentType === 'PA') return undefined;

  const normalizedSex = normalizeFarmalinkSex(sex);
  if (normalizedSex !== 'M' && normalizedSex !== 'F') return undefined;

  const digits = digitsOnly(documentNumber);
  if (!digits || !/^\d{7,8}$/.test(digits) || /^0+$/.test(digits)) return undefined;

  const paddedDni = digits.padStart(8, '0');
  const initialPrefix = normalizedSex === 'M' ? '20' : '27';
  const base10 = `${initialPrefix}${paddedDni}`;
  const sum = ARGENTINE_CUIL_WEIGHTS.reduce(
    (acc, weight, index) => acc + Number(base10.charAt(index)) * weight,
    0,
  );
  const remainder = sum % 11;
  if (remainder === 0) {
    return `${base10}0`;
  }
  if (remainder === 1) {
    const collisionCheckDigit = normalizedSex === 'M' ? '9' : '4';
    return `23${paddedDni}${collisionCheckDigit}`;
  }
  return `${base10}${11 - remainder}`;
}

function describeParticularPanDerivationError(
  documentNumber: string | number | undefined,
  sex: string | undefined,
  documentType?: FarmalinkDocumentType,
): string {
  if (documentType === 'PA') {
    return 'No se puede derivar el PAN particular del paciente con pasaporte (PA): cargá una credencial explícita del paciente (affiliate.credential.pan)';
  }
  const normalizedSex = normalizeFarmalinkSex(sex);
  const hasValidSex = normalizedSex === 'M' || normalizedSex === 'F';
  const dniDigits = digitsOnly(documentNumber);
  const hasValidDni = Boolean(dniDigits && /^\d{7,8}$/.test(dniDigits) && !/^0+$/.test(dniDigits));

  if (!hasValidDni && !hasValidSex) {
    return 'No se puede derivar el PAN particular del paciente: cargá una credencial explícita o completá DNI argentino (7 u 8 dígitos) y sexo registral (M o F) del paciente (affiliate.credential.pan)';
  }
  if (!hasValidDni) {
    return 'No se puede derivar el PAN particular del paciente: falta o es inválido el DNI argentino (7 u 8 dígitos); cargá un DNI válido o una credencial explícita del paciente (affiliate.credential.pan)';
  }
  return 'No se puede derivar el PAN particular del paciente: falta el sexo registral (M o F) del paciente para calcular el prefijo y dígito verificador; completá el sexo del paciente o cargá una credencial explícita (affiliate.credential.pan)';
}

function resolveName(
  input: { firstName?: string; lastName?: string; fullName?: string },
  fieldPrefix: string,
): { firstName: string; lastName: string } {
  const explicitFirstName = optionalText(input.firstName);
  const explicitLastName = optionalText(input.lastName);

  if (explicitFirstName && explicitLastName) {
    return { firstName: explicitFirstName, lastName: explicitLastName };
  }

  const fullName = assertText(input.fullName, `${fieldPrefix}.fullName`);
  const parts = fullName.replace(/^Dr\.?\s+/i, '').trim().split(/\s+/);
  if (parts.length < 2) {
    throw new FarmalinkMappingError(`${fieldPrefix}.lastName`);
  }

  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts.at(-1) ?? '',
  };
}

function documentFields(
  documentType: FarmalinkDocumentType | undefined,
  documentNumber: string | undefined,
  passportNumber: string | undefined,
  fieldPrefix: string,
): { tipoDocumento: FarmalinkDocumentType; numeroDocumento?: number; numeroPasaporte?: string } {
  const tipoDocumento = documentType ?? 'DN';
  if (tipoDocumento === 'PA') {
    return {
      tipoDocumento,
      numeroPasaporte: assertText(passportNumber, `${fieldPrefix}.passportNumber`),
    };
  }

  return {
    tipoDocumento,
    numeroDocumento: numberFromDigits(documentNumber, `${fieldPrefix}.documentNumber`),
  };
}

function diagnostic(text: string | undefined): FarmalinkDiagnosticoRq | undefined {
  const normalized = optionalText(text);
  return normalized ? { textoLibre: normalized.slice(0, 250) } : undefined;
}

function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => withoutUndefined(entry)) as T;
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, withoutUndefined(entry)]),
    ) as T;
  }

  return value;
}

interface MappingValidationIssue {
  field: string;
  message: string;
}

function captureIssue<T>(
  issues: MappingValidationIssue[],
  fn: () => T,
): T | undefined {
  try {
    return fn();
  } catch (error) {
    if (error instanceof FarmalinkMappingError) {
      issues.push({ field: error.field, message: error.message });
      return undefined;
    }
    throw error;
  }
}

export function buildFarmalinkAltaRecetaRequest(
  input: FarmalinkPrescriptionMapInput,
): FarmalinkAltaRecetaRequest {
  const issues: MappingValidationIssue[] = [];

  const validFrom = captureIssue(issues, () => dateOnly(input.validity.from, 'validity.from'));
  const validTo = captureIssue(issues, () => dateOnly(input.validity.to, 'validity.to'));
  if (validFrom && validTo && validTo < validFrom) {
    issues.push({ field: 'validity.to', message: formatFarmalinkFieldError('validity.to') });
  }

  // Farmalink confirmed that AutaMedica's assigned organization is 182 (2026-11-03).
  // Default to 182 when omitted (the only valid value enforced in code), while still
  // failing closed on stale explicit values such as 100.
  const organizationId = optionalText(input.organization.id) ?? FARMALINK_ASSIGNED_ORG_ID;
  if (organizationId !== FARMALINK_ASSIGNED_ORG_ID) {
    issues.push({ field: 'organization.id', message: formatFarmalinkFieldError('organization.id') });
  }
  const organizationType = captureIssue(issues, () => assertText(input.organization.type, 'organization.type'));
  const ipOrigin = optionalText(input.organization.ipOrigin) ?? FARMALINK_DEFAULT_IP_ORIGIN;

  if (input.treatmentType !== undefined && !['N', 'P'].includes(input.treatmentType)) {
    issues.push({ field: 'treatmentType', message: formatFarmalinkFieldError('treatmentType') });
  }

  const affiliateName = captureIssue(issues, () => resolveName(input.affiliate, 'affiliate'));
  const affiliateBirthDate = captureIssue(issues, () => dateOnly(input.affiliate.birthDate, 'affiliate.birthDate'));
  const affiliateCuil = captureIssue(issues, () => optionalNumberFromDigits(input.affiliate.cuil, 'affiliate.cuil'));
  const affiliateDoc = captureIssue(issues, () => documentFields(
    input.affiliate.documentType,
    input.affiliate.documentNumber,
    input.affiliate.passportNumber,
    'affiliate',
  ));
  const codEntidad = captureIssue(issues, () => positiveNumber(
    input.affiliate.credential?.codEntidad,
    'affiliate.credential.codEntidad',
  ));
  const explicitRawPan = optionalText(input.affiliate.credential?.pan);
  let pan: string | undefined;
  if (explicitRawPan) {
    pan = captureIssue(issues, () => assertText(
      digitsOnly(explicitRawPan),
      'affiliate.credential.pan',
    ));
  } else if (input.affiliate.coverageMode === 'particular') {
    pan = deriveFarmalinkParticularPan(
      input.affiliate.documentNumber,
      input.affiliate.sex,
      input.affiliate.documentType,
    );
    if (!pan) {
      issues.push({
        field: 'affiliate.credential.pan',
        message: describeParticularPanDerivationError(
          input.affiliate.documentNumber,
          input.affiliate.sex,
          input.affiliate.documentType,
        ),
      });
    }
  } else {
    issues.push({
      field: 'affiliate.credential.pan',
      message: formatFarmalinkFieldError('affiliate.credential.pan'),
    });
  }
  const plan = captureIssue(issues, () => assertText(
    input.affiliate.credential?.plan,
    'affiliate.credential.plan',
  ));
  if (plan && input.affiliate.coverageMode === 'particular' && !isValidFarmalinkParticularPlan(plan)) {
    issues.push({
      field: 'affiliate.credential.plan',
      message: formatFarmalinkFieldError('affiliate.credential.plan'),
    });
  }

  const prescriberName = captureIssue(issues, () => resolveName(input.prescriber, 'prescriber'));
  const prescriberBirthDate = captureIssue(issues, () => dateOnly(input.prescriber.birthDate, 'prescriber.birthDate'));
  const prescriberCuil = captureIssue(issues, () => optionalNumberFromDigits(input.prescriber.cuil, 'prescriber.cuil'));
  const prescriberAddress = captureIssue(issues, () => assertText(input.prescriber.address, 'prescriber.address'));
  const prescriberRefeps = captureIssue(issues, () => optionalNumberFromDigits(input.prescriber.refeps, 'prescriber.refeps'));
  const prescriberDoc = captureIssue(issues, () => documentFields(
    input.prescriber.documentType,
    input.prescriber.documentNumber,
    undefined,
    'prescriber',
  ));

  const rawLicenseType = captureIssue(issues, () => assertText(input.prescriber.license?.tipo, 'prescriber.license.tipo'));
  const licenseType = rawLicenseType ? normalizeFarmalinkLicenseType(rawLicenseType) : undefined;
  if (rawLicenseType && !licenseType) {
    issues.push({
      field: 'prescriber.license.tipo',
      message: formatFarmalinkFieldError('prescriber.license.tipo'),
    });
  }

  const rawLicenseProvince = captureIssue(
    issues,
    () => assertText(input.prescriber.license?.provincia, 'prescriber.license.provincia'),
  );
  const licenseProvince = rawLicenseProvince ? normalizeFarmalinkProvince(rawLicenseProvince) : undefined;
  if (rawLicenseProvince && !licenseProvince) {
    issues.push({
      field: 'prescriber.license.provincia',
      message: formatFarmalinkFieldError('prescriber.license.provincia'),
    });
  }

  const licenseNumber = captureIssue(
    issues,
    () => numberFromDigits(input.prescriber.license?.numero, 'prescriber.license.numero'),
  );

  // The Farmalink v3 OpenAPI marks matricula.especialidad as required.
  // Do not send a prescription that will predictably fail schema validation.
  const specialty = input.prescriber.license?.especialidad;
  let resolvedSpecialty: FarmalinkMatriculaRq['especialidad'];
  if (
    !specialty
    || (typeof specialty === 'string' && !specialty.trim())
    || (typeof specialty === 'object' && !specialty.codigo && !specialty.textoLibre?.trim())
  ) {
    issues.push({
      field: 'prescriber.license.especialidad',
      message: formatFarmalinkFieldError('prescriber.license.especialidad'),
    });
  } else {
    resolvedSpecialty = typeof specialty === 'object'
      ? specialty
      : { textoLibre: specialty.trim() };
  }

  const mappedItems: FarmalinkItemRq[] = [];
  if (!input.items?.length) {
    issues.push({ field: 'items', message: formatFarmalinkFieldError('items') });
  } else {
    input.items.forEach((item, index) => {
      const cantidad = captureIssue(issues, () => positiveNumber(item.quantity, `items.${index}.quantity`));
      const codProducto = captureIssue(issues, () => medicationCode(item.productCode, `items.${index}.productCode`));
      const codDroga = captureIssue(issues, () => medicationCode(item.drugCode, `items.${index}.drugCode`));
      const textoGenerico = captureIssue(issues, () => assertText(item.genericText, `items.${index}.genericText`));
      const itemDiagnosis = input.diagnosisText ? undefined : diagnostic(item.diagnosisText);

      if (cantidad !== undefined && codProducto && codDroga && textoGenerico) {
        mappedItems.push(withoutUndefined({
          cantidad,
          codProducto,
          codDroga,
          textoGenerico,
          generico: boolFlag(item.generic, 'S'),
          recomendacionMedica: boolFlag(item.brandRecommended, 'N'),
          diagnostico: itemDiagnosis,
        }));
      }
    });
  }

  if (
    issues.length > 0
    || !validFrom || !validTo || !organizationId || !organizationType || !ipOrigin
    || !affiliateName || !affiliateBirthDate || !affiliateDoc
    || codEntidad === undefined || !pan || !plan
    || !prescriberName || !prescriberBirthDate || !prescriberAddress || !prescriberDoc
    || !licenseType || !licenseProvince || licenseNumber === undefined
    || mappedItems.length === 0
  ) {
    const seen = new Set<string>();
    const deduped = issues.filter((issue) => {
      if (seen.has(issue.field)) return false;
      seen.add(issue.field);
      return true;
    });
    const uniqueFields = deduped.map((issue) => issue.field);
    const firstIssue = deduped[0];
    if (!firstIssue) {
      throw new FarmalinkMappingError('items');
    }
    const combinedMessage = deduped.length === 1
      ? firstIssue.message
      : `Faltan datos obligatorios o válidos para Farmalink: ${deduped.map((issue) => issue.message).join('; ')}`;
    throw new FarmalinkMappingError(firstIssue.field, combinedMessage, uniqueFields);
  }

  const request: FarmalinkAltaRecetaRequest = {
    altaRecetaElectRq: {
      infoCabeceraRq: {
        idOrganizacion: organizationId,
        tipoOrganizacion: organizationType,
        ipOrigen: ipOrigin,
        infoBrowser: optionalText(input.organization.browserInfo) ?? '',
      },
      recElectronica: {
        tipoReceta: optionalText(input.prescriptionType),
        fechaVigenciaDesde: validFrom,
        fechaVigenciaHasta: validTo,
        tipoTratamiento: input.treatmentType ?? 'N',
        diagnostico: diagnostic(input.diagnosisText),
        afiliado: {
          nombre: affiliateName.firstName,
          apellido: affiliateName.lastName,
          sexo: normalizeFarmalinkSex(input.affiliate.sex),
          fechaNacimiento: affiliateBirthDate,
          cuil: affiliateCuil,
          mail: optionalText(input.affiliate.email),
          datosOfuscado: boolFlag(input.affiliate.dataObfuscated, 'N'),
          credencial: {
            codEntidad,
            pan,
            plan,
          },
          ...affiliateDoc,
        },
        medico: {
          nombre: prescriberName.firstName,
          apellido: prescriberName.lastName,
          sexo: normalizeFarmalinkSex(input.prescriber.sex),
          fechaNacimiento: prescriberBirthDate,
          cuil: prescriberCuil,
          mail: optionalText(input.prescriber.email),
          domicilioAtencion: prescriberAddress,
          codigoReFeps: prescriberRefeps,
          matricula: {
            tipo: licenseType,
            provincia: licenseProvince,
            numero: licenseNumber,
            especialidad: resolvedSpecialty,
          },
          ...prescriberDoc,
        },
        detalleRecElectronica: {
          item: mappedItems,
        },
      },
    },
  };

  return withoutUndefined(request);
}

export function buildFarmalinkParticularAltaRecetaRequest(
  input: FarmalinkParticularAltaInput,
  particularConfig?: Partial<FarmalinkParticularConfig>,
): FarmalinkAltaRecetaRequest {
  const explicitPlan = optionalText(input.affiliate.credential?.plan);
  const configuredPlan = optionalText(particularConfig?.plan);
  const plan = explicitPlan ?? configuredPlan ?? FARMALINK_DEFAULT_PARTICULAR_PLAN;

  return buildFarmalinkAltaRecetaRequest({
    ...input,
    organization: {
      id: optionalText(input.organization?.id)
        ?? optionalText(particularConfig?.organizationId)
        ?? FARMALINK_ASSIGNED_ORG_ID,
      type: optionalText(input.organization?.type)
        ?? optionalText(particularConfig?.organizationType)
        ?? 'NMD',
      ipOrigin: optionalText(input.organization?.ipOrigin)
        ?? optionalText(particularConfig?.ipOrigin)
        ?? FARMALINK_DEFAULT_IP_ORIGIN,
      browserInfo: optionalText(input.organization?.browserInfo)
        ?? optionalText(particularConfig?.browserInfo)
        ?? 'AutaMedica',
    },
    affiliate: {
      ...input.affiliate,
      coverageMode: 'particular',
      credential: {
        codEntidad: input.affiliate.credential?.codEntidad
          ?? particularConfig?.codEntidad
          ?? Number.NaN,
        // Priority: explicit patient credential > per-patient derived PAN (handled in
        // buildFarmalinkAltaRecetaRequest). Never share a fixed env PAN across patients.
        pan: optionalText(input.affiliate.credential?.pan) ?? '',
        plan,
      },
    },
  });
}

function recetaReferenceRequest(input: {
  idOrganizacion: string;
  tipoOrganizacion: string;
  codEntidad: number;
  pan: string;
  nroRecElectronica: string;
}): FarmalinkRecetaReferenceRequest {
  const nroRecElectronica = assertText(input.nroRecElectronica, 'nroRecElectronica');
  if (!/^[0-9]{1,32}$/.test(nroRecElectronica)) {
    throw new FarmalinkMappingError('nroRecElectronica');
  }
  return {
    infoCabeceraRq: {
      idOrganizacion: assertText(input.idOrganizacion, 'idOrganizacion'),
      tipoOrganizacion: assertText(input.tipoOrganizacion, 'tipoOrganizacion'),
    },
    recElectronica: {
      afiliado: {
        codEntidad: positiveNumber(input.codEntidad, 'codEntidad'),
        pan: assertText(digitsOnly(input.pan), 'pan'),
      },
      receta: {
        nroRecElectronica,
      },
    },
  };
}

export function buildFarmalinkConsultaRecetaRequest(
  input: Parameters<typeof recetaReferenceRequest>[0],
): FarmalinkConsultaRecetaRequest {
  return { consultaRecetaElectRq: recetaReferenceRequest(input) };
}

export function buildFarmalinkBajaRecetaRequest(
  input: Parameters<typeof recetaReferenceRequest>[0],
): FarmalinkBajaRecetaRequest {
  return { bajaRecetaElectRq: recetaReferenceRequest(input) };
}

