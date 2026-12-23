/**
 * Doctor Portal Coherence Helpers — Single Source of Truth (Issue #1064)
 *
 * Mirrors patient localization, timezone labeling, auditable counters,
 * unambiguous currency formatting, care-relationship patient filters,
 * ledger reconciliation + CSV export, and human-friendly error messages.
 *
 * Pure functions only — zero React or Supabase imports.
 */
import type { Locale } from '@/i18n/index';
import {
  CURRENCY_BY_COUNTRY,
  DEFAULT_FALLBACK_TIMEZONE,
  DEFAULT_TIMEZONE_BY_COUNTRY,
  INTL_LOCALE_MAP,
  formatAppointmentSchedule,
  formatCurrencyFromCents,
  getAppointmentStatusMeta,
  getDateKeyInTimeZone,
  getTimeZoneDisplayTag,
  isValidIanaTimeZone,
  normalizeCareCountry,
  normalizeCurrencyCode,
  type AppointmentStatusMeta,
  type BillingCurrencyCode,
  type CareCountryCode,
  type FormattedAppointmentSchedule,
} from '@/i18n/patient-localization';
import {
  classifyAppointmentBucket,
  computeAppointmentCounters,
  filterAppointmentsByBucket,
  getEffectiveAppointmentStatus,
  selectNextUpcomingAppointment,
  type AppointmentCounters,
  type AppointmentFilterBucket,
  type EffectiveAppointmentStatus,
} from '@/lib/patients/services/patient-counters';
import {
  resolveDoctorCareCountry,
  type DoctorJurisdictionLike,
} from '@/lib/doctors/lib/doctor-jurisdiction';

export type {
  AppointmentCounters,
  AppointmentFilterBucket,
  AppointmentStatusMeta,
  BillingCurrencyCode,
  CareCountryCode,
  EffectiveAppointmentStatus,
  FormattedAppointmentSchedule,
};

export {
  classifyAppointmentBucket,
  computeAppointmentCounters,
  filterAppointmentsByBucket,
  getAppointmentStatusMeta,
  getDateKeyInTimeZone,
  getEffectiveAppointmentStatus,
  getTimeZoneDisplayTag,
  selectNextUpcomingAppointment,
};

export interface DoctorLocalizationInput {
  locale?: Locale | string | null;
  doctor?: (DoctorJurisdictionLike & { timezone?: string | null }) | null;
  browserTimeZone?: string | null;
}

export interface DoctorLocalizationProfile {
  locale: Locale;
  intlLocale: string;
  careCountry: CareCountryCode | null;
  currency: BillingCurrencyCode;
  timeZone: string;
  timeZoneTag: string;
}

export function resolveDoctorLocalization(
  input: DoctorLocalizationInput,
  referenceDate: Date = new Date(),
): DoctorLocalizationProfile {
  const careCountry = resolveDoctorCareCountry(input.doctor);
  const explicitLocale =
    typeof input.locale === 'string' && input.locale.toLowerCase().startsWith('pt')
      ? 'pt'
      : typeof input.locale === 'string' && input.locale.toLowerCase().startsWith('es')
        ? 'es'
        : null;

  const locale: Locale = explicitLocale ?? (careCountry === 'BR' ? 'pt' : 'es');
  const currency: BillingCurrencyCode = careCountry
    ? CURRENCY_BY_COUNTRY[careCountry]
    : locale === 'pt'
      ? 'BRL'
      : 'ARS';

  let timeZone = DEFAULT_FALLBACK_TIMEZONE;
  const persistedTz = input.doctor?.timezone;
  if (isValidIanaTimeZone(persistedTz)) {
    timeZone = persistedTz.trim();
  } else if (careCountry) {
    timeZone = DEFAULT_TIMEZONE_BY_COUNTRY[careCountry];
  } else if (isValidIanaTimeZone(input.browserTimeZone)) {
    timeZone = input.browserTimeZone.trim();
  }

  return {
    locale,
    intlLocale: INTL_LOCALE_MAP[locale],
    careCountry,
    currency,
    timeZone,
    timeZoneTag: getTimeZoneDisplayTag(referenceDate, timeZone),
  };
}

export interface DoctorFormattedAppointmentSchedule extends FormattedAppointmentSchedule {
  patientTimeLabel: string | null;
  patientTimeZoneLabel: string | null;
  patientDateDiffers: boolean;
}

/**
 * Formats an appointment's UTC instant in the doctor's explicit IANA timezone
 * and surfaces the patient's local time when their UTC offsets differ.
 */
export function formatDoctorAppointmentSchedule(
  startIso: string | Date,
  options: {
    locale: Locale;
    doctorTimeZone: string;
    endIso?: string | Date | null;
    patientTimeZone?: string | null;
    now?: Date;
    weekday?: 'long' | 'short';
    month?: 'long' | 'short';
    includeYear?: boolean;
  },
): DoctorFormattedAppointmentSchedule {
  const formatted = formatAppointmentSchedule(startIso, {
    locale: options.locale,
    timeZone: options.doctorTimeZone,
    endIso: options.endIso,
    doctorTimeZone: options.patientTimeZone,
    now: options.now,
    alwaysShowTimeZone: true,
    weekday: options.weekday,
    month: options.month,
    includeYear: options.includeYear,
  });

  return {
    ...formatted,
    patientTimeLabel: formatted.doctorTimeLabel,
    patientTimeZoneLabel: formatted.doctorTimeZoneLabel,
    patientDateDiffers: formatted.doctorDateDiffers,
  };
}

export interface DoctorAgendaCounters extends AppointmentCounters {
  todayActive: number;
  todayCompleted: number;
  todayTotal: number;
  weekActive: number;
}

export interface DoctorAppointmentCounterItem {
  status?: string | null;
  start_time: string;
  end_time?: string | null;
  duration_minutes?: number | null;
}

/**
 * Computes auditable doctor agenda counters strictly in the doctor's timezone,
 * sharing the exact bucket rules used on the patient portal.
 */
export function computeDoctorAgendaCounters(
  appointments: ReadonlyArray<DoctorAppointmentCounterItem>,
  doctorTimeZone: string,
  now: Date = new Date(),
): DoctorAgendaCounters {
  const nowMs = now.getTime();
  const base = computeAppointmentCounters(
    appointments.map((apt) => ({
      status: (apt.status ?? 'scheduled') as Parameters<typeof computeAppointmentCounters>[0][number]['status'],
      start_time: apt.start_time,
      end_time: apt.end_time ?? null,
      duration_minutes: apt.duration_minutes ?? 30,
    })),
    nowMs,
  );

  const todayKey = getDateKeyInTimeZone(now, doctorTimeZone);
  const weekEndMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const dayStartMs = nowMs - 24 * 60 * 60 * 1000;

  let todayActive = 0;
  let todayCompleted = 0;
  let todayTotal = 0;
  let weekActive = 0;

  for (const apt of appointments) {
    const aptKey = getDateKeyInTimeZone(apt.start_time, doctorTimeZone);
    const status = apt.status ?? 'scheduled';
    const startMs = Date.parse(apt.start_time);

    if (aptKey === todayKey && status !== 'cancelled' && status !== 'no_show') {
      todayTotal += 1;
      if (status === 'completed') {
        todayCompleted += 1;
      } else {
        todayActive += 1;
      }
    }

    if (
      status !== 'cancelled' &&
      status !== 'no_show' &&
      status !== 'completed' &&
      Number.isFinite(startMs) &&
      startMs >= dayStartMs &&
      startMs <= weekEndMs
    ) {
      weekActive += 1;
    }
  }

  return {
    ...base,
    todayActive,
    todayCompleted,
    todayTotal,
    weekActive,
  };
}

/**
 * Normalized doctor-patient record that reads seamlessly across both camelCase
 * (from `toCamel()` in `patientsRepo`) and snake_case (from `patient_private_identities`).
 */
export interface NormalizedDoctorPatient {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  document: string | null;
  birthDate: string | null;
  gender: string | null;
  careCountry: CareCountryCode | null;
  timezone: string | null;
  isExternal: boolean;
  hasCompleteIdentity: boolean;
}

export function normalizeDoctorPatient(raw: unknown): NormalizedDoctorPatient {
  const p = (raw ?? {}) as Record<string, unknown>;
  const profile = ((p.profile ?? {}) as Record<string, unknown>) || {};

  const firstName = String(profile.firstName ?? profile.first_name ?? '').trim();
  const lastName = String(profile.lastName ?? profile.last_name ?? '').trim();
  const emailRaw = String(profile.email ?? '').trim();
  const email = emailRaw || null;
  const phoneRaw = String(profile.phone ?? '').trim();
  const phone = phoneRaw || null;
  const docRaw = String(p.dni ?? p.cpf ?? p.documentNumber ?? p.document_number ?? '').trim();
  const document = docRaw || null;
  const birthDateRaw = String(p.birthDate ?? p.birth_date ?? '').trim();
  const birthDate = birthDateRaw || null;
  const genderRaw = String(p.gender ?? '').trim();
  const gender = genderRaw || null;
  const careCountry = normalizeCareCountry(
    String(p.careCountry ?? p.care_country ?? ''),
  );
  const tzRaw = String(p.timezone ?? '').trim();
  const timezone = isValidIanaTimeZone(tzRaw) ? tzRaw : null;
  const isExternal = Boolean(p.isExternal ?? p.is_external);

  const combinedName = [firstName, lastName].filter(Boolean).join(' ').trim();
  const fullName = combinedName || email || 'Paciente';

  return {
    id: String(p.id ?? ''),
    firstName,
    lastName,
    fullName,
    email,
    phone,
    document,
    birthDate,
    gender,
    careCountry,
    timezone,
    isExternal,
    hasCompleteIdentity: Boolean(firstName && lastName),
  };
}

export function normalizeSearchText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatPatientDocument(
  document: string | null | undefined,
  country: CareCountryCode | null | undefined,
): string | null {
  if (!document) return null;
  const digits = document.replace(/\D/g, '');
  if (!digits) return document.trim();

  if (country === 'BR' || digits.length === 11) {
    if (digits.length === 11) {
      return `CPF ${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
    }
    return `CPF ${digits}`;
  }

  if (digits.length >= 7 && digits.length <= 8) {
    const padded = digits.length === 8 ? digits : `0${digits}`;
    return `DNI ${padded.slice(0, 2)}.${padded.slice(2, 5)}.${padded.slice(5)}`.replace(/^DNI 0/, 'DNI ');
  }

  return `DNI ${digits}`;
}

export function translatePatientGender(
  gender: string | null | undefined,
  locale: Locale,
): string | null {
  if (!gender) return null;
  const normalized = gender.trim().toLowerCase();
  const isPt = locale === 'pt';
  if (normalized === 'male' || normalized === 'm') return isPt ? 'Masculino' : 'Masculino';
  if (normalized === 'female' || normalized === 'f') return isPt ? 'Feminino' : 'Femenino';
  if (normalized === 'non_binary' || normalized === 'non-binary') {
    return isPt ? 'Não binário' : 'No binario';
  }
  if (normalized === 'prefer_not_to_say') {
    return isPt ? 'Prefere não informar' : 'Prefiere no informar';
  }
  if (normalized === 'other') return isPt ? 'Outro' : 'Otro';
  return gender;
}

export type DoctorPatientFilter = 'all' | 'today' | 'upcoming' | 'attended' | 'external';
export type DoctorPatientPeriodFilter = 'all' | '7d' | '30d';

export interface DoctorPatientCounters {
  total: number;
  today: number;
  upcoming: number;
  attended: number;
  external: number;
  completeIdentity: number;
}

export interface PatientCareSummary {
  hasTodayAppointment: boolean;
  nextAppointment: { id: string; start_time: string; type: string | null; status: string | null } | null;
  completedCount: number;
  lastInteractionMs: number;
}

export function buildDoctorPatientCareSummaries(
  appointments: ReadonlyArray<{
    id: string;
    patient_id: string | null;
    start_time: string;
    end_time?: string | null;
    duration_minutes?: number | null;
    type?: string | null;
    status?: string | null;
  }>,
  doctorTimeZone: string,
  now: Date = new Date(),
): Map<string, PatientCareSummary> {
  const map = new Map<string, PatientCareSummary>();
  const todayKey = getDateKeyInTimeZone(now, doctorTimeZone);
  const nowMs = now.getTime();

  const sorted = [...appointments].sort(
    (a, b) => Date.parse(a.start_time) - Date.parse(b.start_time),
  );

  for (const apt of sorted) {
    if (!apt.patient_id) continue;
    const status = apt.status ?? 'scheduled';
    const startMs = Date.parse(apt.start_time);
    const current = map.get(apt.patient_id) ?? {
      hasTodayAppointment: false,
      nextAppointment: null,
      completedCount: 0,
      lastInteractionMs: 0,
    };

    if (Number.isFinite(startMs) && startMs > current.lastInteractionMs) {
      current.lastInteractionMs = startMs;
    }

    if (status === 'completed') {
      current.completedCount += 1;
    }

    if (
      status !== 'cancelled' &&
      status !== 'no_show' &&
      getDateKeyInTimeZone(apt.start_time, doctorTimeZone) === todayKey
    ) {
      current.hasTodayAppointment = true;
    }

    const bucket = classifyAppointmentBucket(
      {
        status: status as Parameters<typeof classifyAppointmentBucket>[0]['status'],
        start_time: apt.start_time,
        end_time: apt.end_time ?? null,
        duration_minutes: apt.duration_minutes ?? 30,
      },
      nowMs,
    );

    if ((bucket === 'live' || bucket === 'upcoming') && !current.nextAppointment) {
      current.nextAppointment = {
        id: apt.id,
        start_time: apt.start_time,
        type: apt.type ?? null,
        status: apt.status ?? null,
      };
    }

    map.set(apt.patient_id, current);
  }

  return map;
}

export function computeDoctorPatientCounters(
  patients: ReadonlyArray<NormalizedDoctorPatient>,
  careSummaries: ReadonlyMap<string, PatientCareSummary>,
): DoctorPatientCounters {
  let today = 0;
  let upcoming = 0;
  let attended = 0;
  let external = 0;
  let completeIdentity = 0;

  for (const patient of patients) {
    const summary = careSummaries.get(patient.id);
    if (summary?.hasTodayAppointment) today += 1;
    if (summary?.nextAppointment) upcoming += 1;
    if ((summary?.completedCount ?? 0) > 0) attended += 1;
    if (patient.isExternal) external += 1;
    if (patient.hasCompleteIdentity) completeIdentity += 1;
  }

  return {
    total: patients.length,
    today,
    upcoming,
    attended,
    external,
    completeIdentity,
  };
}

export function matchesDoctorPatientQuery(
  patient: NormalizedDoctorPatient,
  rawSearch: string,
): boolean {
  const term = normalizeSearchText(rawSearch);
  if (!term) return true;

  if (normalizeSearchText(patient.fullName).includes(term)) return true;
  if (patient.email && normalizeSearchText(patient.email).includes(term)) return true;

  const queryDigits = rawSearch.replace(/\D/g, '');
  if (queryDigits.length > 0) {
    if (patient.document && patient.document.replace(/\D/g, '').includes(queryDigits)) {
      return true;
    }
    if (patient.phone && patient.phone.replace(/\D/g, '').includes(queryDigits)) {
      return true;
    }
  }

  return false;
}

export function filterDoctorPatients(
  patients: ReadonlyArray<NormalizedDoctorPatient>,
  careSummaries: ReadonlyMap<string, PatientCareSummary>,
  options: {
    search?: string;
    filter: DoctorPatientFilter;
    period?: DoctorPatientPeriodFilter;
    now?: Date;
  },
): NormalizedDoctorPatient[] {
  const nowMs = (options.now ?? new Date()).getTime();
  const periodWindowMs =
    options.period === '7d'
      ? 7 * 24 * 60 * 60 * 1000
      : options.period === '30d'
        ? 30 * 24 * 60 * 60 * 1000
        : null;

  return patients
    .filter((patient) => {
      const summary = careSummaries.get(patient.id);
      if (options.filter === 'today' && !summary?.hasTodayAppointment) return false;
      if (options.filter === 'upcoming' && !summary?.nextAppointment) return false;
      if (options.filter === 'attended' && (summary?.completedCount ?? 0) === 0) return false;
      if (options.filter === 'external' && !patient.isExternal) return false;

      if (periodWindowMs !== null) {
        const lastMs = summary?.lastInteractionMs ?? 0;
        if (!lastMs || Math.abs(nowMs - lastMs) > periodWindowMs) return false;
      }

      return matchesDoctorPatientQuery(patient, options.search ?? '');
    })
    .sort((left, right) => {
      const sumA = careSummaries.get(left.id);
      const sumB = careSummaries.get(right.id);
      if (sumA?.nextAppointment && sumB?.nextAppointment) {
        return (
          Date.parse(sumA.nextAppointment.start_time) -
          Date.parse(sumB.nextAppointment.start_time)
        );
      }
      if (sumA?.nextAppointment) return -1;
      if (sumB?.nextAppointment) return 1;
      const compDiff = (sumB?.completedCount ?? 0) - (sumA?.completedCount ?? 0);
      if (compDiff !== 0) return compDiff;
      return left.fullName.localeCompare(right.fullName);
    });
}

// ── Earnings / Payments Ledger Reconciliation & Export ───────────────────────

export type DoctorEarningLedgerStatus =
  | 'pending'
  | 'released'
  | 'paid'
  | 'held'
  | 'cancelled'
  | 'refunded';

export interface DoctorEarningLedgerRow {
  id: string;
  gross_amount: number;
  platform_fee_amount?: number | null;
  processor_fee_amount?: number | null;
  net_amount: number;
  currency: string;
  status: string;
  created_at: string;
  paid_at: string | null;
  metadata?: Record<string, unknown> | null;
  dispatch_request_id: string | null;
  appointment_id: string | null;
  appointment_payment_id?: string | null;
  payout_cbu_snapshot?: string | null;
  payout_alias_snapshot?: string | null;
}

export interface CurrencyLedgerReconciliation {
  currency: BillingCurrencyCode;
  rowCount: number;
  grossTotal: number;
  platformFeeTotal: number;
  processorFeeTotal: number;
  pending: number;
  released: number;
  paid: number;
  held: number;
  cancelled: number;
  refunded: number;
  accrued: number;
  appointmentCount: number;
  dispatchCount: number;
}

export interface DoctorEarningsLedgerReconciliation {
  byCurrency: Record<BillingCurrencyCode, CurrencyLedgerReconciliation>;
  activeCurrencies: BillingCurrencyCode[];
  completedDispatchCount: number;
  completedAppointmentCount: number;
  totalCount: number;
}

function emptyCurrencyReconciliation(currency: BillingCurrencyCode): CurrencyLedgerReconciliation {
  return {
    currency,
    rowCount: 0,
    grossTotal: 0,
    platformFeeTotal: 0,
    processorFeeTotal: 0,
    pending: 0,
    released: 0,
    paid: 0,
    held: 0,
    cancelled: 0,
    refunded: 0,
    accrued: 0,
    appointmentCount: 0,
    dispatchCount: 0,
  };
}

/**
 * Reconciles doctor ledger rows strictly in integer minor units (cents).
 * Guarantees that summary totals, breakdown table, and CSV export derive
 * from the exact same calculation.
 */
export function reconcileDoctorEarningsLedger(
  rows: ReadonlyArray<DoctorEarningLedgerRow>,
): DoctorEarningsLedgerReconciliation {
  const byCurrency: Record<BillingCurrencyCode, CurrencyLedgerReconciliation> = {
    BRL: emptyCurrencyReconciliation('BRL'),
    ARS: emptyCurrencyReconciliation('ARS'),
  };
  const dispatchIds = new Set<string>();
  const appointmentIds = new Set<string>();

  for (const row of rows) {
    const code = normalizeCurrencyCode(row.currency);
    if (code !== 'BRL' && code !== 'ARS') continue;

    const bucket = byCurrency[code];
    const gross = Math.round(Number(row.gross_amount) || 0);
    const net = Math.round(Number(row.net_amount) || 0);
    const explicitPlatformFee = row.platform_fee_amount != null
      ? Math.round(Number(row.platform_fee_amount) || 0)
      : Math.max(0, gross - net);
    const processorFee = Math.round(Number(row.processor_fee_amount) || 0);
    const status = String(row.status ?? 'pending').toLowerCase();

    bucket.rowCount += 1;

    if (status === 'pending' || status === 'released' || status === 'paid' || status === 'held') {
      bucket.grossTotal += gross;
      bucket.platformFeeTotal += explicitPlatformFee;
      bucket.processorFeeTotal += processorFee;
    }

    if (status === 'pending') {
      bucket.pending += net;
      bucket.accrued += net;
    } else if (status === 'released') {
      bucket.released += net;
      bucket.accrued += net;
    } else if (status === 'paid') {
      bucket.paid += net;
      bucket.accrued += net;
    } else if (status === 'held') {
      bucket.held += net;
    } else if (status === 'refunded') {
      bucket.refunded += net;
    } else if (status === 'cancelled') {
      bucket.cancelled += net;
    }

    if (row.dispatch_request_id) {
      dispatchIds.add(row.dispatch_request_id);
      if (status !== 'cancelled' && status !== 'refunded') {
        bucket.dispatchCount += 1;
      }
    } else if (row.appointment_id) {
      appointmentIds.add(row.appointment_id);
      if (status !== 'cancelled' && status !== 'refunded') {
        bucket.appointmentCount += 1;
      }
    }
  }

  const activeCurrencies = (['BRL', 'ARS'] as const).filter(
    (code) => byCurrency[code].rowCount > 0,
  );

  return {
    byCurrency,
    activeCurrencies,
    completedDispatchCount: dispatchIds.size,
    completedAppointmentCount: appointmentIds.size,
    totalCount: byCurrency.BRL.rowCount + byCurrency.ARS.rowCount,
  };
}

export function formatDoctorMoney(
  minorCents: number | null | undefined,
  currency: string | null | undefined,
  locale: Locale,
): string {
  return formatCurrencyFromCents(minorCents, currency, locale, {
    allowZero: true,
    alwaysIncludeCode: true,
  });
}

export interface EarningStatusMeta {
  label: string;
  explanation: string;
  badgeClass: string;
}

export function getDoctorEarningStatusMeta(
  earning: Pick<DoctorEarningLedgerRow, 'status' | 'metadata' | 'paid_at'>,
  locale: Locale,
): EarningStatusMeta {
  const isPt = locale === 'pt';
  const status = String(earning.status ?? 'pending').toLowerCase();
  const metadata = (earning.metadata ?? {}) as Record<string, unknown>;
  const retentionReason =
    typeof metadata.retention_reason === 'string' && metadata.retention_reason.trim()
      ? metadata.retention_reason.trim()
      : typeof metadata.refund_reason === 'string' && metadata.refund_reason.trim()
        ? metadata.refund_reason.trim()
        : null;

  switch (status) {
    case 'paid':
      return {
        label: isPt ? 'Pago' : 'Pagado',
        explanation: isPt
          ? 'Repasse liquidado na conta cadastrada.'
          : 'Liquidación acreditada en tu cuenta registrada.',
        badgeClass:
          'border border-[var(--au-success-border,#bbf7d0)] bg-[var(--au-success-surface,#f0fdf4)] text-[var(--au-success-text,#15803d)]',
      };
    case 'released':
      return {
        label: isPt ? 'Liberado' : 'Liberado',
        explanation: isPt
          ? 'Valor liberado para o próximo lote de repasse (até 2 dias úteis).'
          : 'Importe liberado para el próximo lote de liquidación (hasta 2 días hábiles).',
        badgeClass:
          'border border-sky-200 bg-sky-50 text-[#050505]',
      };
    case 'held':
      return {
        label: isPt ? 'Retido' : 'Retenido',
        explanation:
          retentionReason ??
          (isPt
            ? 'Retido para revisão de dados bancários ou validação de atendimento.'
            : 'Retenido por revisión de datos de cobro o validación de atención.'),
        badgeClass:
          'border border-slate-300 bg-slate-100 text-slate-800',
      };
    case 'refunded':
      return {
        label: isPt ? 'Estornado' : 'Reintegrado',
        explanation:
          retentionReason ??
          (isPt
            ? 'Pagamento estornado ao paciente; lançamento preservado no extrato para auditoria.'
            : 'Pago reintegrado al paciente; movimiento conservado en el extracto para auditoría.'),
        badgeClass:
          'border border-[var(--au-danger-border,#fecaca)] bg-[var(--au-danger-surface,#fef2f2)] text-[var(--au-danger-text,#b91c1c)]',
      };
    case 'cancelled':
      return {
        label: isPt ? 'Cancelado' : 'Cancelado',
        explanation:
          retentionReason ??
          (isPt
            ? 'Lançamento anulado sem repasse.'
            : 'Movimiento anulado sin liquidación.'),
        badgeClass:
          'border border-slate-300 bg-slate-100 text-slate-700',
      };
    case 'pending':
    default:
      return {
        label: isPt ? 'Pendente' : 'Pendiente',
        explanation: isPt
          ? 'Aguardando janela de compensação bancária (até 5 dias úteis após a consulta).'
          : 'En ventana de acreditación bancaria (hasta 5 días hábiles tras la consulta).',
        badgeClass:
          'border border-sky-200 bg-sky-50 text-[#050505]',
      };
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates an RFC-4180 CSV statement from the exact ledger rows displayed on screen.
 * Amounts are emitted in decimal major units with explicit ISO currency code so
 * spreadsheet totals reconcile to the exact cent with the UI summary.
 */
export function buildDoctorEarningsCsv(
  rows: ReadonlyArray<DoctorEarningLedgerRow>,
  locale: Locale,
  timeZone: string,
): string {
  const isPt = locale === 'pt';
  const headers = isPt
    ? [
        'ID',
        'Data',
        'Origem',
        'Referencia',
        'Moeda',
        'Bruto',
        'Taxa Plataforma',
        'Taxa Processador',
        'Liquido',
        'Status',
        'Pago em',
        'Observacao',
      ]
    : [
        'ID',
        'Fecha',
        'Origen',
        'Referencia',
        'Moneda',
        'Bruto',
        'Comision Plataforma',
        'Comision Procesador',
        'Neto',
        'Estado',
        'Pagado el',
        'Observacion',
      ];

  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE;
  const intlLocale = INTL_LOCALE_MAP[locale];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const gross = Math.round(Number(row.gross_amount) || 0);
    const net = Math.round(Number(row.net_amount) || 0);
    const platformFee =
      row.platform_fee_amount != null
        ? Math.round(Number(row.platform_fee_amount) || 0)
        : Math.max(0, gross - net);
    const processorFee = Math.round(Number(row.processor_fee_amount) || 0);
    const statusMeta = getDoctorEarningStatusMeta(row, locale);
    const origin = row.dispatch_request_id
      ? isPt
        ? 'Plantão de farmácia'
        : 'Guardia de farmacia'
      : isPt
        ? 'Consulta médica'
        : 'Consulta médica';
    const refId = row.appointment_id ?? row.dispatch_request_id ?? row.id;
    const createdStr = new Date(row.created_at).toLocaleString(intlLocale, {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const paidStr = row.paid_at
      ? new Date(row.paid_at).toLocaleString(intlLocale, {
          timeZone: safeTz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        })
      : '';

    const cells = [
      row.id,
      createdStr,
      origin,
      refId,
      row.currency,
      (gross / 100).toFixed(2),
      (platformFee / 100).toFixed(2),
      (processorFee / 100).toFixed(2),
      (net / 100).toFixed(2),
      statusMeta.label,
      paidStr,
      statusMeta.explanation,
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export interface DoctorPayoutReadiness {
  ready: boolean;
  country: CareCountryCode;
  missingFields: string[];
  message: string | null;
}

export function evaluateDoctorPayoutReadiness(
  doctor: {
    careCountry?: string | null;
    care_country?: string | null;
    payoutCbu?: string | null;
    payout_cbu?: string | null;
    payoutAlias?: string | null;
    payout_alias?: string | null;
    bankCbuCvu?: string | null;
    bank_cbu_cvu?: string | null;
    bankAlias?: string | null;
    bank_alias?: string | null;
  } | null,
  locale: Locale,
): DoctorPayoutReadiness {
  const country = resolveDoctorCareCountry(doctor as DoctorJurisdictionLike | null) ?? (locale === 'pt' ? 'BR' : 'AR');
  const isPt = locale === 'pt';
  const cbu = String(doctor?.payoutCbu ?? doctor?.payout_cbu ?? doctor?.bankCbuCvu ?? doctor?.bank_cbu_cvu ?? '').trim();
  const alias = String(doctor?.payoutAlias ?? doctor?.payout_alias ?? doctor?.bankAlias ?? doctor?.bank_alias ?? '').trim();

  if (country === 'BR') {
    const hasPixOrBank = Boolean(alias || cbu);
    return {
      ready: hasPixOrBank,
      country,
      missingFields: hasPixOrBank ? [] : ['chave_pix'],
      message: hasPixOrBank
        ? null
        : isPt
          ? 'Cadastre sua chave PIX ou conta bancária no seu Perfil para evitar retenção na data do repasse.'
          : 'Registrá tu clave PIX o cuenta bancaria en tu Perfil para evitar demoras en el cobro.',
    };
  }

  const hasCbuOrAlias = Boolean(cbu || alias);
  return {
    ready: hasCbuOrAlias,
    country,
    missingFields: hasCbuOrAlias ? [] : ['cbu_or_alias'],
    message: hasCbuOrAlias
      ? null
      : isPt
        ? 'Cadastre seu CBU/CVU ou Alias no Perfil antes do próximo repasse.'
        : 'Cargá tu CBU/CVU o Alias en tu Perfil profesional para recibir tus liquidaciones sin demoras.',
  };
}

// ── Human-Readable Errors with Correlation ID ────────────────────────────────

export function createSupportCorrelationId(prefix = 'AM'): string {
  const timePart = Date.now().toString(36).slice(-4).toUpperCase();
  const randPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${timePart}-${randPart}`;
}

export function formatDoctorHumanError(
  error: unknown,
  locale: Locale,
  correlationId?: string,
): { message: string; correlationId: string } {
  const isPt = locale === 'pt';
  const ref = correlationId ?? createSupportCorrelationId('DOC');
  const raw =
    error instanceof Error
      ? `${error.message} ${error.cause instanceof Error ? error.cause.message : ''}`
      : typeof error === 'string'
        ? error
        : '';
  const lower = raw.toLowerCase();

  let message: string;
  if (lower.includes('scheduling_conflict') || lower.includes('23p01') || lower.includes('conflicting appointment') || lower.includes('ya tiene una cita')) {
    message = isPt
      ? 'Esse horário já está ocupado na sua agenda. Escolha outro horário disponível.'
      : 'Ese horario ya está ocupado en tu agenda. Elegí otro horario disponible.';
  } else if (lower.includes('doctor_approval_and_availability_required')) {
    message = isPt
      ? 'Para agendar consultas, configure sua disponibilidade semanal e verifique se seu cadastro médico está ativo.'
      : 'Para agendar turnos, configurá tu disponibilidad semanal y verificá que tu perfil médico esté aprobado.';
  } else if (lower.includes('doctor_verification_pending')) {
    message = isPt
      ? 'Seu cadastro profissional ainda está em verificação. Assim que aprovado, você verá seus pacientes vinculados.'
      : 'Tu matrícula profesional todavía está en verificación. Cuando se apruebe vas a ver tus pacientes asignados.';
  } else if (lower.includes('patient_not_assigned') || lower.includes('forbidden_patient_access') || lower.includes('rls_denied')) {
    message = isPt
      ? 'Você não possui vínculo assistencial ativo com este paciente. O acesso ao prontuário exige consulta ou atribuição ativa.'
      : 'No tenés un vínculo de atención activo con este paciente. El acceso al historial requiere turno o asignación vigente.';
  } else if (lower.includes('invalid transition') || lower.includes('transition_not_allowed')) {
    message = isPt
      ? 'Essa mudança de status não é permitida para o estado atual da consulta. Atualize a agenda e tente novamente.'
      : 'Ese cambio de estado no está permitido para el estado actual del turno. Actualizá la agenda e intentá nuevamente.';
  } else if (lower.includes('care_country_mismatch')) {
    message = isPt
      ? 'O país de atendimento do paciente não corresponde à sua jurisdição habilitada.'
      : 'El país de atención del paciente no coincide con tu jurisdicción habilitada.';
  } else if (lower.includes('en el pasado') || lower.includes('past')) {
    message = isPt
      ? 'Não é possível agendar uma consulta em uma data ou horário passado.'
      : 'No se puede programar una cita en una fecha u horario pasado.';
  } else if (lower.includes('patient_not_found') || lower.includes('patient not found')) {
    message = isPt
      ? 'Não encontramos este paciente ativo. Atualize a lista e tente novamente.'
      : 'No encontramos este paciente activo. Actualizá la lista e intentá de nuevo.';
  } else if (lower.includes('doctor_earnings_unavailable')) {
    message = isPt
      ? 'Não foi possível carregar o extrato de honorários agora. Tente novamente em instantes.'
      : 'No pudimos cargar el detalle de honorarios en este momento. Reintentá en unos instantes.';
  } else {
    message = isPt
      ? 'Ocorreu um problema ao concluir a operação. Tente novamente ou informe o código de referência ao suporte.'
      : 'Ocurrió un problema al completar la operación. Intentá de nuevo o compartí el código de referencia con soporte.';
  }

  return { message, correlationId: ref };
}
