import { detectQaSignal } from '@/lib/documents/clinical-document-visibility';
import {
  getCountryLabel,
  ISO_COUNTRY_CODE_SET,
  validateStrictIsoCountryCode,
} from '@/lib/identity/country-identity';
import { getDoctorCountry, type DoctorCountrySource } from '@/lib/admin/doctor-country';

export type QaScopeFilter = 'real_only' | 'all' | 'qa_only';

export type BaseCountrySource =
  | 'declared'
  | 'document'
  | 'admin'
  | 'legacy_inferred'
  | 'unknown';

export type AdminLocaleCode = 'es' | 'pt';

export type CareMarketCountry = 'AR' | 'BR';

export type MarketCurrency = 'ARS' | 'BRL';

export type AccountSanitationStatus =
  | 'ok'
  | 'missing_country'
  | 'qa_account'
  | 'qa_expired';

export interface AccountQaInput {
  isQaFlag?: boolean | null;
  qaMarkedAt?: string | null;
  qaReason?: string | null;
  qaExpiresAt?: string | null;
  email?: string | null;
  refepsId?: string | null;
  licenseNumber?: string | null;
  cuir?: string | null;
  vendorId?: string | null;
}

export interface AccountQaClassification {
  isQa: boolean;
  source: 'db_flag' | 'signal' | 'none';
  signal: string | null;
  reason: string | null;
  markedAt: string | null;
  expiresAt: string | null;
  isExpired: boolean;
}

export interface FourDimensionsSnapshot {
  /** ISO 3166-1 alpha-2 country where the person/account is based (never derived from UI locale). */
  baseCountry: string | null;
  /** Operational clinical market ('AR' | 'BR' | null), distinct from nationality & UI locale. */
  careCountry: CareMarketCountry | null;
  /** Provenance of base/care country. */
  countrySource: BaseCountrySource;
  /** UI language preference ('es' | 'pt' | null), never used to infer country, currency, or eligibility. */
  preferredLocale: AdminLocaleCode | null;
  /** Billing currency determined strictly by careCountry / habilitation, never by UI locale. */
  currency: MarketCurrency | null;
  /** IANA timezone persisted on the account or market default when careCountry is known. */
  timezone: string | null;
}

export interface DoctorHabilitationEntry {
  country: CareMarketCountry | 'UNKNOWN';
  licenseType: string;
  licenseNumber: string;
  jurisdiction: string | null;
  status: string;
  validationStatus: string | null;
}

export interface AuditHistoryEntry {
  id: string;
  action: string;
  createdAt: string;
  actorUserId: string | null;
  reason: string | null;
  summary: string;
}

export interface SanitationSummary {
  totalAccounts: number;
  realTotal: number;
  qaTotal: number;
  realMissingCountry: number;
  qaExpired: number;
  byCountry: Record<string, number>;
  resolutionPolicy: {
    missingCountry: 'prompt_user_or_admin_sanitation_restrict_sensitive_flows';
    qaAccounts: 'excluded_by_default_from_production_metrics_and_directory';
  };
}

export const DEFAULT_CURRENCY_BY_CARE_COUNTRY: Readonly<Record<CareMarketCountry, MarketCurrency>> = {
  AR: 'ARS',
  BR: 'BRL',
};

export const DEFAULT_TIMEZONE_BY_CARE_COUNTRY: Readonly<Record<CareMarketCountry, string>> = {
  AR: 'America/Argentina/Buenos_Aires',
  BR: 'America/Sao_Paulo',
};

export const ADMIN_COUNTRY_QA_MUTATION_ROLES = new Set(['admin', 'platform_admin']);

export function canMutateCountryOrQa(role: string | null | undefined): boolean {
  return typeof role === 'string' && ADMIN_COUNTRY_QA_MUTATION_ROLES.has(role);
}

export function normalizeQaScope(raw: string | null | undefined): QaScopeFilter {
  if (raw === 'all' || raw === 'qa_only' || raw === 'real_only') return raw;
  return 'real_only';
}

export function matchesQaScope(isQa: boolean, scope: QaScopeFilter): boolean {
  if (scope === 'real_only') return !isQa;
  if (scope === 'qa_only') return isQa;
  return true;
}

export function normalizePreferredLocale(raw: unknown): AdminLocaleCode | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'pt' || trimmed === 'pt-br' || trimmed.startsWith('pt-')) return 'pt';
  if (trimmed === 'es' || trimmed === 'es-ar' || trimmed.startsWith('es-')) return 'es';
  return null;
}

export function normalizeCareCountry(raw: unknown): CareMarketCountry | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'AR' || upper === 'BR') return upper;
  return null;
}

export function normalizeIsoBaseCountry(raw: unknown): string | null {
  const checked = validateStrictIsoCountryCode(raw);
  if (!checked.ok || !checked.value) return null;
  return checked.value;
}

export function normalizeCountrySource(raw: unknown): BaseCountrySource {
  if (
    raw === 'declared' ||
    raw === 'document' ||
    raw === 'admin' ||
    raw === 'legacy_inferred'
  ) {
    return raw;
  }
  return 'unknown';
}

/**
 * Classifies whether an account is QA/test using DB authority first and deterministic
 * signal detection as a non-destructive safeguard for legacy rows.
 */
export function classifyAccountQa(
  input: AccountQaInput,
  nowMs: number = Date.now(),
): AccountQaClassification {
  const expiresAt = input.qaExpiresAt ?? null;
  const parsedExpiry = expiresAt ? Date.parse(expiresAt) : NaN;
  const isExpired = Number.isFinite(parsedExpiry) && parsedExpiry < nowMs;

  if (input.isQaFlag === true) {
    return {
      isQa: true,
      source: 'db_flag',
      signal: 'db_is_qa_flag',
      reason: input.qaReason?.trim() || null,
      markedAt: input.qaMarkedAt ?? null,
      expiresAt,
      isExpired,
    };
  }

  // If an authorized admin explicitly cleared is_qa with an audit timestamp, honor it.
  if (input.isQaFlag === false && input.qaMarkedAt) {
    return {
      isQa: false,
      source: 'db_flag',
      signal: null,
      reason: input.qaReason?.trim() || null,
      markedAt: input.qaMarkedAt,
      expiresAt: null,
      isExpired: false,
    };
  }

  const detected = detectQaSignal({
    email: input.email,
    refepsId: input.refepsId,
    cuir: input.cuir,
    vendorId: input.vendorId,
  });

  if (detected.isQa) {
    return {
      isQa: true,
      source: 'signal',
      signal: detected.signal,
      reason: input.qaReason?.trim() || null,
      markedAt: input.qaMarkedAt ?? null,
      expiresAt,
      isExpired,
    };
  }

  const license = input.licenseNumber?.trim().toUpperCase() ?? '';
  if (license && (license.startsWith('DEMO') || license.includes('-DEMO-') || license.includes('TEST'))) {
    return {
      isQa: true,
      source: 'signal',
      signal: 'demo_license',
      reason: input.qaReason?.trim() || null,
      markedAt: input.qaMarkedAt ?? null,
      expiresAt,
      isExpired,
    };
  }

  return {
    isQa: false,
    source: 'none',
    signal: null,
    reason: null,
    markedAt: null,
    expiresAt: null,
    isExpired: false,
  };
}

/**
 * Resolves the four orthogonal dimensions for a patient account.
 * Never derives base/care country or currency from UI language (locale).
 */
export function resolvePatientDimensions(input: {
  baseCountryCode?: string | null;
  careCountry?: string | null;
  residenceCountryCode?: string | null;
  countrySource?: string | null;
  careCountrySource?: string | null;
  preferredLocale?: string | null;
  timezone?: string | null;
}): FourDimensionsSnapshot {
  const careCountry = normalizeCareCountry(input.careCountry);
  const explicitBase = normalizeIsoBaseCountry(input.baseCountryCode);
  const residence = normalizeIsoBaseCountry(input.residenceCountryCode);

  const baseCountry = explicitBase ?? careCountry ?? residence ?? null;
  const explicitSource = normalizeCountrySource(input.countrySource ?? input.careCountrySource);
  const countrySource: BaseCountrySource =
    explicitSource !== 'unknown'
      ? explicitSource
      : explicitBase || careCountry
        ? 'declared'
        : residence
          ? 'legacy_inferred'
          : 'unknown';

  const preferredLocale = normalizePreferredLocale(input.preferredLocale);
  const currency = careCountry ? DEFAULT_CURRENCY_BY_CARE_COUNTRY[careCountry] : null;
  const timezone =
    typeof input.timezone === 'string' && input.timezone.trim()
      ? input.timezone.trim()
      : careCountry
        ? DEFAULT_TIMEZONE_BY_CARE_COUNTRY[careCountry]
        : null;

  return {
    baseCountry,
    careCountry,
    countrySource,
    preferredLocale,
    currency,
    timezone,
  };
}

/**
 * Resolves the four orthogonal dimensions for a doctor account.
 * Keeps `baseCountry` (primary operational base) separate from legal habilitations
 * (`doctor_licenses`) and UI language (`preferredLocale` / `languages`).
 */
export function resolveDoctorDimensions(input: DoctorCountrySource & {
  baseCountryCode?: string | null;
  residenceCountryCode?: string | null;
  countrySource?: string | null;
  careCountrySource?: string | null;
  preferredLocale?: string | null;
  languages?: string[] | null;
  timezone?: string | null;
}): FourDimensionsSnapshot {
  const explicitCare = normalizeCareCountry(input.care_country);
  const explicitBase = normalizeIsoBaseCountry(input.baseCountryCode);
  const residence = normalizeIsoBaseCountry(input.residenceCountryCode);
  const inferredDoctorMarket = getDoctorCountry(input);

  const careCountry: CareMarketCountry | null =
    explicitCare ?? (inferredDoctorMarket !== 'UNKNOWN' ? inferredDoctorMarket : null);
  const baseCountry = explicitBase ?? explicitCare ?? residence ?? careCountry ?? null;

  const explicitSource = normalizeCountrySource(input.countrySource ?? input.careCountrySource);
  const countrySource: BaseCountrySource =
    explicitSource !== 'unknown'
      ? explicitSource
      : explicitBase || explicitCare
        ? 'declared'
        : careCountry || residence
          ? 'legacy_inferred'
          : 'unknown';

  const preferredLocale =
    normalizePreferredLocale(input.preferredLocale) ??
    (Array.isArray(input.languages)
      ? input.languages.map(normalizePreferredLocale).find((val): val is AdminLocaleCode => val !== null) ?? null
      : null);

  const currency = careCountry ? DEFAULT_CURRENCY_BY_CARE_COUNTRY[careCountry] : null;
  const timezone =
    typeof input.timezone === 'string' && input.timezone.trim()
      ? input.timezone.trim()
      : careCountry
        ? DEFAULT_TIMEZONE_BY_CARE_COUNTRY[careCountry]
        : null;

  return {
    baseCountry,
    careCountry,
    countrySource,
    preferredLocale,
    currency,
    timezone,
  };
}

/**
 * Resolves a doctor's structured legal habilitations across jurisdictions,
 * distinct from their base operating country and UI language.
 */
export function extractDoctorHabilitations(input: {
  care_country?: string | null;
  license_type?: string | null;
  license_number?: string | null;
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
  sss_validation_status?: string | null;
  doctor_licenses?: Array<{
    license_type?: string | null;
    license_number?: string | null;
    uf_brazil?: string | null;
    province?: string | null;
    status?: string | null;
    cfm_validation_status?: string | null;
  }> | null;
}): DoctorHabilitationEntry[] {
  const entries: DoctorHabilitationEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (entry: DoctorHabilitationEntry) => {
    const key = `${entry.country}:${entry.licenseType}:${entry.licenseNumber}:${entry.jurisdiction ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  for (const lic of input.doctor_licenses ?? []) {
    const type = (lic.license_type ?? '').trim().toUpperCase();
    const num = (lic.license_number ?? '').trim();
    if (!type && !num) continue;
    const country: CareMarketCountry | 'UNKNOWN' =
      type === 'CRM' || Boolean(lic.uf_brazil)
        ? 'BR'
        : type === 'MN' || type === 'MP'
          ? 'AR'
          : normalizeCareCountry(input.care_country) ?? 'UNKNOWN';
    pushEntry({
      country,
      licenseType: type || 'MAT',
      licenseNumber: num || '—',
      jurisdiction: lic.uf_brazil || lic.province || null,
      status: lic.status || 'active',
      validationStatus:
        country === 'BR'
          ? lic.cfm_validation_status ?? 'pending'
          : input.sss_validation_status ?? null,
    });
  }

  if (entries.length === 0 && input.license_number?.trim()) {
    const type = (input.license_type ?? '').trim().toUpperCase();
    const country: CareMarketCountry | 'UNKNOWN' =
      type === 'CRM' || Boolean(input.uf_brazil)
        ? 'BR'
        : type === 'MN' || type === 'MP'
          ? 'AR'
          : normalizeCareCountry(input.care_country) ?? 'UNKNOWN';
    pushEntry({
      country,
      licenseType: type || (country === 'BR' ? 'CRM' : 'MAT'),
      licenseNumber: input.license_number.trim(),
      jurisdiction: country === 'BR' ? input.uf_brazil ?? null : input.enrollment_jurisdiction ?? null,
      status: 'active',
      validationStatus: input.sss_validation_status ?? null,
    });
  }

  return entries;
}

export function classifyAccountSanitation(input: {
  baseCountry: string | null;
  careCountry: CareMarketCountry | null;
  qa: AccountQaClassification;
}): AccountSanitationStatus {
  if (input.qa.isQa) {
    return input.qa.isExpired ? 'qa_expired' : 'qa_account';
  }
  if (!input.baseCountry && !input.careCountry) {
    return 'missing_country';
  }
  return 'ok';
}

export function summarizeSanitation<
  T extends {
    baseCountry: string | null;
    careCountry: CareMarketCountry | null;
    isQa: boolean;
    qaExpired?: boolean;
  },
>(records: readonly T[]): SanitationSummary {
  const byCountry: Record<string, number> = {};
  let realTotal = 0;
  let qaTotal = 0;
  let realMissingCountry = 0;
  let qaExpired = 0;

  for (const record of records) {
    if (record.isQa) {
      qaTotal += 1;
      if (record.qaExpired) qaExpired += 1;
      continue;
    }
    realTotal += 1;
    const countryKey = record.careCountry ?? record.baseCountry ?? 'UNKNOWN';
    if (countryKey === 'UNKNOWN') realMissingCountry += 1;
    byCountry[countryKey] = (byCountry[countryKey] ?? 0) + 1;
  }

  return {
    totalAccounts: records.length,
    realTotal,
    qaTotal,
    realMissingCountry,
    qaExpired,
    byCountry,
    resolutionPolicy: {
      missingCountry: 'prompt_user_or_admin_sanitation_restrict_sensitive_flows',
      qaAccounts: 'excluded_by_default_from_production_metrics_and_directory',
    },
  };
}

/**
 * Validates clinical eligibility between a patient and doctor strictly by persisted
 * base/care country and doctor habilitations — NEVER by UI language.
 */
export function evaluateCountryEligibility(input: {
  patientCareCountry: CareMarketCountry | null;
  patientUiLocale: AdminLocaleCode;
  doctorBaseCountry: CareMarketCountry | null;
  doctorHabilitations: readonly DoctorHabilitationEntry[];
  doctorUiLocale: AdminLocaleCode;
}): {
  eligible: boolean;
  reason: 'ok' | 'patient_country_missing' | 'doctor_not_habilitated_for_patient_country';
  effectiveMarket: CareMarketCountry | null;
  effectiveCurrency: MarketCurrency | null;
  effectiveVademecumCountry: CareMarketCountry | null;
} {
  if (!input.patientCareCountry) {
    return {
      eligible: false,
      reason: 'patient_country_missing',
      effectiveMarket: null,
      effectiveCurrency: null,
      effectiveVademecumCountry: null,
    };
  }

  const habilitatedCountries = new Set<CareMarketCountry>(
    input.doctorHabilitations
      .filter((h) => h.status === 'active' && (h.country === 'AR' || h.country === 'BR'))
      .map((h) => h.country as CareMarketCountry),
  );
  if (habilitatedCountries.size === 0 && input.doctorBaseCountry) {
    habilitatedCountries.add(input.doctorBaseCountry);
  }

  if (!habilitatedCountries.has(input.patientCareCountry)) {
    return {
      eligible: false,
      reason: 'doctor_not_habilitated_for_patient_country',
      effectiveMarket: input.patientCareCountry,
      effectiveCurrency: DEFAULT_CURRENCY_BY_CARE_COUNTRY[input.patientCareCountry],
      effectiveVademecumCountry: input.patientCareCountry,
    };
  }

  return {
    eligible: true,
    reason: 'ok',
    effectiveMarket: input.patientCareCountry,
    effectiveCurrency: DEFAULT_CURRENCY_BY_CARE_COUNTRY[input.patientCareCountry],
    effectiveVademecumCountry: input.patientCareCountry,
  };
}

/**
 * Enforces the PDF DEMO/QA policy (Issue #1069 / #1038):
 * - Documents for REAL accounts NEVER carry a DEMO watermark and always strip DEMO credentials.
 * - Documents for QA accounts carry an explicit, unmistakable QA/DEMO watermark.
 */
export function resolveDocumentDemoPolicy(input: {
  isQaAccount: boolean;
  countryCode?: 'AR' | 'BR';
}): {
  allowDemoWatermark: boolean;
  stripDemoCredentials: boolean;
  watermarkText: string | null;
} {
  if (!input.isQaAccount) {
    return {
      allowDemoWatermark: false,
      stripDemoCredentials: true,
      watermarkText: null,
    };
  }

  return {
    allowDemoWatermark: true,
    stripDemoCredentials: false,
    watermarkText:
      input.countryCode === 'BR'
        ? 'CONTA QA / DEMO - SEM VALIDADE CLINICA'
        : 'CUENTA QA / DEMO - SIN VALIDEZ CLINICA',
  };
}

/**
 * Controls outbound email routing for QA accounts so QA traffic never leaks into
 * production communications and real accounts are never misclassified as QA.
 */
export function resolveQaEmailRouting(input: {
  recipientEmail: string;
  isQaFlag?: boolean | null;
  qaMarkedAt?: string | null;
  qaSinkEmail?: string | null;
}): {
  action: 'deliver_production' | 'reroute_qa_sink' | 'suppress_qa';
  effectiveRecipient: string | null;
  subjectPrefix: string;
  signal: string | null;
} {
  const qa = classifyAccountQa({
    isQaFlag: input.isQaFlag,
    qaMarkedAt: input.qaMarkedAt,
    email: input.recipientEmail,
  });

  if (!qa.isQa) {
    return {
      action: 'deliver_production',
      effectiveRecipient: input.recipientEmail,
      subjectPrefix: '',
      signal: null,
    };
  }

  const sink = input.qaSinkEmail?.trim() ?? '';
  if (sink && sink.includes('@')) {
    return {
      action: 'reroute_qa_sink',
      effectiveRecipient: sink,
      subjectPrefix: '[QA] ',
      signal: qa.signal,
    };
  }

  return {
    action: 'suppress_qa',
    effectiveRecipient: null,
    subjectPrefix: '[QA] ',
    signal: qa.signal,
  };
}

export function validateAdminMutationReason(reason: unknown): {
  ok: boolean;
  value?: string;
  error?: string;
} {
  if (typeof reason !== 'string' || reason.trim().length < 8) {
    return {
      ok: false,
      error: 'audit_reason_required_min_8_chars',
    };
  }
  return { ok: true, value: reason.trim().slice(0, 500) };
}

export function validateAdminCountryInput(value: unknown): {
  ok: boolean;
  value: string | null;
  error?: string;
} {
  if (value === null || value === undefined || value === '') {
    return { ok: true, value: null };
  }
  const checked = validateStrictIsoCountryCode(value);
  if (!checked.ok || !checked.value || !ISO_COUNTRY_CODE_SET.has(checked.value)) {
    return { ok: false, value: null, error: checked.error ?? 'invalid_iso_country_code' };
  }
  return { ok: true, value: checked.value };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export interface ScopedCsvExportOptions {
  dataset: 'patients' | 'doctors' | 'finance_transactions';
  countryFilter: string;
  qaScope: QaScopeFilter;
  localeFilter?: string;
  statusFilter?: string;
  periodLabel?: string;
  generatedAt?: string;
  headers: readonly string[];
  rows: ReadonlyArray<ReadonlyArray<unknown>>;
}

/**
 * Generates an RFC 4180 CSV with an explicit scope declaration header so every
 * admin export self-documents the exact country, QA inclusion/exclusion, and filters applied.
 */
export function buildScopedCsvExport(options: ScopedCsvExportOptions): string {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const metadataLines = [
    `# AutaMedica Admin Export`,
    `# dataset=${options.dataset}`,
    `# country_filter=${options.countryFilter}`,
    `# qa_scope=${options.qaScope}`,
    `# qa_included=${options.qaScope === 'real_only' ? 'false' : 'true'}`,
    ...(options.localeFilter ? [`# locale_filter=${options.localeFilter}`] : []),
    ...(options.statusFilter ? [`# status_filter=${options.statusFilter}`] : []),
    ...(options.periodLabel ? [`# period=${options.periodLabel}`] : []),
    `# generated_at=${generatedAt}`,
    `# exported_rows=${options.rows.length}`,
  ];

  const headerLine = options.headers.map(escapeCsvCell).join(',');
  const dataLines = options.rows.map((row) => row.map(escapeCsvCell).join(','));
  return [...metadataLines, headerLine, ...dataLines].join('\r\n');
}

export function formatCountryDisplay(
  code: string | null | undefined,
  locale: AdminLocaleCode = 'es',
): string {
  if (!code) {
    return locale === 'pt' ? 'Sem país (saneamento)' : 'Sin país (saneamiento)';
  }
  const label = getCountryLabel(code, locale);
  return label && label !== code ? `${label} (${code})` : code;
}

/**
 * Detects Postgres undefined-column error (42703) so APIs work cleanly before
 * and after the #1069 migration is applied to a given environment.
 */
export function isUndefinedColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; message?: unknown };
  if (err.code === '42703') return true;
  if (typeof err.message === 'string' && /column .* does not exist/i.test(err.message)) {
    return true;
  }
  return false;
}
