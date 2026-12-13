import { z } from 'zod';

export interface IsoCountrySpec {
  readonly code: string;
  readonly nameEs: string;
  readonly namePt: string;
  readonly isCareCountry: boolean;
}

export const ISO_COUNTRIES: readonly IsoCountrySpec[] = [
  { code: 'AR', nameEs: 'Argentina', namePt: 'Argentina', isCareCountry: true },
  { code: 'BR', nameEs: 'Brasil', namePt: 'Brasil', isCareCountry: true },
  { code: 'UY', nameEs: 'Uruguay', namePt: 'Uruguai', isCareCountry: false },
  { code: 'CL', nameEs: 'Chile', namePt: 'Chile', isCareCountry: false },
  { code: 'PY', nameEs: 'Paraguay', namePt: 'Paraguai', isCareCountry: false },
  { code: 'BO', nameEs: 'Bolivia', namePt: 'Bolívia', isCareCountry: false },
  { code: 'PE', nameEs: 'Perú', namePt: 'Peru', isCareCountry: false },
  { code: 'CO', nameEs: 'Colombia', namePt: 'Colômbia', isCareCountry: false },
  { code: 'EC', nameEs: 'Ecuador', namePt: 'Equador', isCareCountry: false },
  { code: 'VE', nameEs: 'Venezuela', namePt: 'Venezuela', isCareCountry: false },
  { code: 'MX', nameEs: 'México', namePt: 'México', isCareCountry: false },
  { code: 'US', nameEs: 'Estados Unidos', namePt: 'Estados Unidos', isCareCountry: false },
  { code: 'CA', nameEs: 'Canadá', namePt: 'Canadá', isCareCountry: false },
  { code: 'ES', nameEs: 'España', namePt: 'Espanha', isCareCountry: false },
  { code: 'PT', nameEs: 'Portugal', namePt: 'Portugal', isCareCountry: false },
  { code: 'IT', nameEs: 'Italia', namePt: 'Itália', isCareCountry: false },
  { code: 'FR', nameEs: 'Francia', namePt: 'França', isCareCountry: false },
  { code: 'DE', nameEs: 'Alemania', namePt: 'Alemanha', isCareCountry: false },
  { code: 'GB', nameEs: 'Reino Unido', namePt: 'Reino Unido', isCareCountry: false },
  { code: 'CH', nameEs: 'Suiza', namePt: 'Suíça', isCareCountry: false },
  { code: 'NL', nameEs: 'Países Bajos', namePt: 'Países Baixos', isCareCountry: false },
  { code: 'BE', nameEs: 'Bélgica', namePt: 'Bélgica', isCareCountry: false },
  { code: 'IE', nameEs: 'Irlanda', namePt: 'Irlanda', isCareCountry: false },
  { code: 'IL', nameEs: 'Israel', namePt: 'Israel', isCareCountry: false },
  { code: 'JP', nameEs: 'Japón', namePt: 'Japão', isCareCountry: false },
  { code: 'CN', nameEs: 'China', namePt: 'China', isCareCountry: false },
  { code: 'KR', nameEs: 'Corea del Sur', namePt: 'Coreia do Sul', isCareCountry: false },
  { code: 'AU', nameEs: 'Australia', namePt: 'Austrália', isCareCountry: false },
  { code: 'NZ', nameEs: 'Nueva Zelanda', namePt: 'Nova Zelândia', isCareCountry: false },
  { code: 'ZA', nameEs: 'Sudáfrica', namePt: 'África do Sul', isCareCountry: false },
  { code: 'PA', nameEs: 'Panamá', namePt: 'Panamá', isCareCountry: false },
  { code: 'CR', nameEs: 'Costa Rica', namePt: 'Costa Rica', isCareCountry: false },
  { code: 'DO', nameEs: 'República Dominicana', namePt: 'República Dominicana', isCareCountry: false },
  { code: 'GT', nameEs: 'Guatemala', namePt: 'Guatemala', isCareCountry: false },
  { code: 'HN', nameEs: 'Honduras', namePt: 'Honduras', isCareCountry: false },
  { code: 'NI', nameEs: 'Nicaragua', namePt: 'Nicarágua', isCareCountry: false },
  { code: 'SV', nameEs: 'El Salvador', namePt: 'El Salvador', isCareCountry: false },
  { code: 'CU', nameEs: 'Cuba', namePt: 'Cuba', isCareCountry: false },
  { code: 'PR', nameEs: 'Puerto Rico', namePt: 'Porto Rico', isCareCountry: false },
] as const;

export type IsoCountryCode = (typeof ISO_COUNTRIES)[number]['code'];

const COUNTRY_BY_CODE = new Map<string, IsoCountrySpec>(
  ISO_COUNTRIES.map((entry) => [entry.code, entry]),
);

export const ISO_COUNTRY_CODE_SET: ReadonlySet<string> = new Set(
  ISO_COUNTRIES.map((entry) => entry.code),
);

const STRICT_ISO_ALPHA2_RE = /^[A-Z]{2}$/;

export type CountryValidationResult =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

/**
 * Strictly validates an ISO 3166-1 alpha-2 country code.
 * Rejects lowercase codes (e.g. "ar"), free-text names (e.g. "Argentina"),
 * and unsupported country codes without silent guessing.
 */
export function validateStrictIsoCountryCode(
  value: unknown,
  locale: 'es' | 'pt' = 'es',
): CountryValidationResult {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }

  if (typeof value !== 'string') {
    return {
      ok: false,
      error:
        locale === 'pt'
          ? 'O código do país deve ser uma string ISO 3166-1 alpha-2 válida.'
          : 'El código de país debe ser un string ISO 3166-1 alpha-2 válido.',
    };
  }

  const trimmed = value.trim();
  if (trimmed === '') {
    return { ok: true, value: null };
  }

  if (!STRICT_ISO_ALPHA2_RE.test(trimmed)) {
    return {
      ok: false,
      error:
        locale === 'pt'
          ? 'Informe um código de país ISO 3166-1 alpha-2 em maiúsculas (ex.: AR, BR, UY). Texto livre ou minúsculas são rejeitados.'
          : 'Ingresá un código de país ISO 3166-1 alpha-2 en mayúsculas (ej.: AR, BR, UY). No se acepta texto libre ni minúsculas.',
    };
  }

  if (!ISO_COUNTRY_CODE_SET.has(trimmed)) {
    return {
      ok: false,
      error:
        locale === 'pt'
          ? `Código de país não suportado (${trimmed}). Selecione um país da lista oficial.`
          : `Código de país no soportado (${trimmed}). Seleccioná un país de la lista oficial.`,
    };
  }

  return { ok: true, value: trimmed };
}

export function getCountryLabel(
  code: string | null | undefined,
  locale: 'es' | 'pt' = 'es',
): string {
  if (!code) return '';
  const entry = COUNTRY_BY_CODE.get(code);
  if (!entry) return code;
  return locale === 'pt' ? entry.namePt : entry.nameEs;
}

export function getCountrySelectOptions(locale: 'es' | 'pt' = 'es'): Array<{
  value: string;
  label: string;
}> {
  const placeholder = locale === 'pt' ? 'Selecionar país (ISO)' : 'Seleccionar país (ISO)';
  const sorted = [...ISO_COUNTRIES].sort((a, b) => {
    const labelA = locale === 'pt' ? a.namePt : a.nameEs;
    const labelB = locale === 'pt' ? b.namePt : b.nameEs;
    return labelA.localeCompare(labelB, locale);
  });

  return [
    { value: '', label: placeholder },
    ...sorted.map((entry) => ({
      value: entry.code,
      label: `${locale === 'pt' ? entry.namePt : entry.nameEs} (${entry.code})`,
    })),
  ];
}

export function createStrictIsoCountryZodSchema(locale: 'es' | 'pt' = 'es') {
  return z
    .string()
    .transform((raw, ctx) => {
      const checked = validateStrictIsoCountryCode(raw, locale);
      if (!checked.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: checked.error,
        });
        return z.NEVER;
      }
      return checked.value;
    })
    .nullable()
    .optional();
}
