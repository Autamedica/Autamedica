import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAstroAdminClient } from '@/lib/supabase';
import { resolveAdminRole } from '@/lib/admin/auth';
import {
  classifyAccountQa,
  isUndefinedColumnError,
  matchesQaScope,
  normalizeQaScope,
} from '@/lib/admin/country-qa-governance';
import {
  computeAdminPeriodRange,
  resolveAdminOperatorPreferences,
  type AdminPeriodPreset,
} from '@/lib/admin/operator-context';
import { isValidIanaTimeZone } from '@/i18n/patient-localization';

export const prerender = false;

type Country = 'AR' | 'BR' | 'UNKNOWN';
type RowError = { message: string; code?: string } | null;
type PageResult = { data: unknown[] | null; error: RowError };
type PageQuery = (from: number, to: number) => PromiseLike<PageResult>;

type Profile = { user_id: string; email?: string | null; is_qa?: boolean | null; qa_marked_at?: string | null };
type Doctor = { id: string; user_id?: string | null; refeps_id?: string | null; license_number?: string | null };
type Appointment = { id: string; patient_id: string | null; doctor_id?: string | null; status: string; created_at: string; deleted_at: string | null };
type Patient = { id: string; user_id?: string | null; care_country: string | null };
type Dispatch = {
  id: string; patient_id: string | null; assigned_doctor_id?: string | null; care_country: string | null; status: string;
  created_at: string; call_started_at: string | null; referral_partner_id: string | null;
};
type Pay = {
  id: string; appointment_id?: string | null; patient_id?: string | null; doctor_id?: string | null;
  dispatch_request_id?: string | null; status: string; currency: string;
  gross_amount?: number | null; amount_minor?: number | null;
  created_at: string; paid_at: string | null;
};
type Prescription = { id: string; appointment_id: string | null; patient_id?: string | null; doctor_id?: string | null; cuir?: string | null; vendor_id?: string | null; country_code: string | null; status: string; created_at: string };
type Certificate = { id: string; appointment_id: string | null; patient_id?: string | null; doctor_id?: string | null; cuir?: string | null; country_code: string | null; status: string; created_at: string };
type Commission = { id: string; referral_partner_id: string; dispatch_request_id: string; status: string; amount_minor: number; currency: string; created_at: string };
type Partner = { id: string; code: string; display_name: string; active: boolean };

const PAGE_SIZE = 1000;
const APPROVED = new Set(['approved']);
const ISSUED = new Set(['signed', 'sent', 'dispensed_total', 'dispensed_partial']);

async function readAll<T>(query: PageQuery): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; start < 100_000; start += PAGE_SIZE) {
    const { data, error } = await query(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data) throw new Error('Missing query data');
    rows.push(...data as T[]);
    if (data.length < PAGE_SIZE) return rows;
  }
  throw new Error('Executive metrics exceeded safe pagination bound');
}

async function readProfilesCompat(db: SupabaseClient): Promise<Profile[]> {
  try {
    return await readAll<Profile>((a, b) =>
      db.from('profiles').select('user_id,email,is_qa,qa_marked_at').order('user_id').range(a, b),
    );
  } catch (err) {
    if (isUndefinedColumnError(err)) {
      return await readAll<Profile>((a, b) =>
        db.from('profiles').select('user_id,email').order('user_id').range(a, b),
      );
    }
    throw err;
  }
}

function countryOf(value: string | null | undefined): Country {
  return value === 'AR' || value === 'BR' ? value : 'UNKNOWN';
}

function ms(timestamp: string | null | undefined): number | null {
  if (!timestamp) return null;
  const value = Date.parse(timestamp);
  return Number.isFinite(value) ? value : null;
}

function percentile(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null;
  return Math.round(sorted[Math.ceil(fraction * sorted.length) - 1] * 10) / 10;
}

function totalsByCurrency(rows: Pay[]): Record<string, { count: number; amount: number }> {
  const result: Record<string, { count: number; amount: number }> = {};
  for (const row of rows) {
    const code = row.currency?.toUpperCase() || 'UNKNOWN';
    const raw = row.amount_minor ?? row.gross_amount;
    if (!Number.isFinite(Number(raw)) || raw == null) continue;
    if (!result[code]) result[code] = { count: 0, amount: 0 };
    result[code].count += 1;
    result[code].amount += Number(raw) / 100;
  }
  for (const entry of Object.values(result)) entry.amount = Math.round(entry.amount * 100) / 100;
  return result;
}

export const GET: APIRoute = async ({ request, locals }) => {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const fail = (status: number, error: string) =>
    new Response(JSON.stringify({ error }), { status, headers });

  const adminRole = await resolveAdminRole(locals.session, locals.supabase);
  if (adminRole !== 'platform_admin' && adminRole !== 'admin') return fail(403, 'forbidden');

  const url = new URL(request.url);
  const countryParam = url.searchParams.get('country') ?? 'BR';
  const periodParam = url.searchParams.get('period');
  const fromParam = url.searchParams.get('from');
  const toParam = url.searchParams.get('to');
  const tzParam = url.searchParams.get('tz') ?? request.headers.get('x-admin-timezone');
  const daysParam = Number(url.searchParams.get('days') ?? 30);
  const qaScopeParam = url.searchParams.get('qaScope');
  if (qaScopeParam !== null && !['real_only', 'all', 'qa_only'].includes(qaScopeParam)) {
    return fail(400, 'invalid_filters');
  }
  const qaScope = normalizeQaScope(qaScopeParam);

  if (!['AR', 'BR', 'UNKNOWN'].includes(countryParam)) {
    return fail(400, 'invalid_filters');
  }
  if (tzParam && !isValidIanaTimeZone(tzParam)) {
    return fail(400, 'invalid_timezone');
  }

  const allowedPeriods = new Set<AdminPeriodPreset>(['today', 'yesterday', 'this_week', '7d', '30d', '90d', 'custom']);
  if (periodParam) {
    if (!allowedPeriods.has(periodParam as AdminPeriodPreset)) {
      return fail(400, 'invalid_filters');
    }
  } else if (![7, 30, 90].includes(daysParam)) {
    return fail(400, 'invalid_filters');
  }

  const operatorPrefs = resolveAdminOperatorPreferences({
    locale: locals.locale,
    timeZone: tzParam,
    cookieHeader: request.headers.get('cookie'),
    savedMetadata: (locals.session?.user?.user_metadata ?? null) as Record<string, unknown> | null,
  });

  const country = countryParam as Country;
  const now = new Date();
  const currentTimestamp = now.toISOString();
  const resolvedPreset: AdminPeriodPreset = periodParam
    ? (periodParam as AdminPeriodPreset)
    : daysParam === 7
      ? '7d'
      : daysParam === 90
        ? '90d'
        : '30d';

  const periodRange = periodParam
    ? computeAdminPeriodRange({
        preset: resolvedPreset,
        timeZone: operatorPrefs.timeZone,
        fromDate: fromParam,
        toDate: toParam,
        now,
      })
    : tzParam
      ? computeAdminPeriodRange({
          preset: resolvedPreset,
          timeZone: operatorPrefs.timeZone,
          now,
        })
      : null;

  const since = periodRange?.startUtcIso ?? new Date(now.getTime() - daysParam * 86_400_000).toISOString();
  const until = periodRange?.endUtcIso ?? null;
  const inWindow = (timestamp: string | null | undefined): boolean => {
    if (!timestamp) return false;
    if (timestamp < since) return false;
    if (until && timestamp >= until) return false;
    return true;
  };

  try {
    const db = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;

    const [
      profiles,
      doctors,
      patients,
      appointments,
      dispatches,
      appointmentPayments,
      dispatchPayments,
      prescriptions,
      certificates,
      commissions,
      partners,
    ] = await Promise.all([
      readProfilesCompat(db),
      readAll<Doctor>((a, b) => db.from('doctors').select('id,user_id,refeps_id,license_number').order('id').range(a, b)),
      readAll<Patient>((a, b) => db.from('patients').select('id,user_id,care_country').order('id').range(a, b)),
      readAll<Appointment>((a, b) => db.from('appointments').select('id,patient_id,doctor_id,status,created_at,deleted_at').order('created_at').order('id').range(a, b)),
      readAll<Dispatch>((a, b) => db.from('pharmacy_dispatch_requests').select('id,patient_id,assigned_doctor_id,care_country,status,created_at,call_started_at,referral_partner_id').order('created_at').order('id').range(a, b)),
      readAll<Pay>((a, b) => db.from('appointment_payments').select('id,appointment_id,patient_id,doctor_id,status,currency,gross_amount,created_at,paid_at').order('created_at').order('id').range(a, b)),
      readAll<Pay>((a, b) => db.from('pharmacy_dispatch_payments').select('id,dispatch_request_id,status,currency,amount_minor,created_at,paid_at').order('created_at').order('id').range(a, b)),
      readAll<Prescription>((a, b) => db.from('prescriptions').select('id,appointment_id,patient_id,doctor_id,cuir,vendor_id,country_code,status,created_at').gte('created_at', since).order('created_at').order('id').range(a, b)),
      readAll<Certificate>((a, b) => db.from('medical_certificates').select('id,appointment_id,patient_id,doctor_id,cuir,country_code,status,created_at').gte('created_at', since).order('created_at').order('id').range(a, b)),
      readAll<Commission>((a, b) => db.from('commercial_referral_commissions').select('id,referral_partner_id,dispatch_request_id,status,amount_minor,currency,created_at').gte('created_at', since).order('created_at').order('id').range(a, b)),
      readAll<Partner>((a, b) => db.from('commercial_referral_partners').select('id,code,display_name,active').order('id').range(a, b)),
    ]);

    const profileByUserId = new Map(profiles.map((p) => [p.user_id, p]));
    const qaPatientIds = new Set<string>();
    for (const pat of patients) {
      const prof = pat.user_id ? profileByUserId.get(pat.user_id) : undefined;
      if (classifyAccountQa({ isQaFlag: prof?.is_qa, qaMarkedAt: prof?.qa_marked_at, email: prof?.email }).isQa) {
        qaPatientIds.add(pat.id);
      }
    }
    const qaDoctorIds = new Set<string>();
    for (const doc of doctors) {
      const prof = doc.user_id ? profileByUserId.get(doc.user_id) : undefined;
      if (
        classifyAccountQa({
          isQaFlag: prof?.is_qa,
          qaMarkedAt: prof?.qa_marked_at,
          email: prof?.email,
          refepsId: doc.refeps_id,
          licenseNumber: doc.license_number,
        }).isQa
      ) {
        qaDoctorIds.add(doc.id);
      }
    }

    const patientCountry = new Map(patients.map((p) => [p.id, countryOf(p.care_country)]));
    const appointmentMap = new Map(appointments.filter((a) => !a.deleted_at).map((a) => [a.id, a]));
    const dispatchMap = new Map(dispatches.map((d) => [d.id, d]));

    const isAppointmentQa = (row: Appointment): boolean =>
      Boolean((row.patient_id && qaPatientIds.has(row.patient_id)) || (row.doctor_id && qaDoctorIds.has(row.doctor_id)));
    const isDispatchQa = (row: Dispatch): boolean =>
      Boolean((row.patient_id && qaPatientIds.has(row.patient_id)) || (row.assigned_doctor_id && qaDoctorIds.has(row.assigned_doctor_id)));
    const isAppointmentPaymentQa = (row: Pay): boolean => {
      const appt = row.appointment_id ? appointmentMap.get(row.appointment_id) : undefined;
      const patientId = row.patient_id ?? appt?.patient_id;
      const doctorId = row.doctor_id ?? appt?.doctor_id;
      return Boolean((patientId && qaPatientIds.has(patientId)) || (doctorId && qaDoctorIds.has(doctorId)));
    };
    const isDispatchPaymentQa = (row: Pay): boolean => {
      const dispatch = row.dispatch_request_id ? dispatchMap.get(row.dispatch_request_id) : undefined;
      return dispatch ? isDispatchQa(dispatch) : false;
    };
    const isPrescriptionQa = (row: Prescription): boolean => {
      const appt = row.appointment_id ? appointmentMap.get(row.appointment_id) : undefined;
      return Boolean(
        (row.patient_id && qaPatientIds.has(row.patient_id)) ||
        (row.doctor_id && qaDoctorIds.has(row.doctor_id)) ||
        (appt && isAppointmentQa(appt)) ||
        classifyAccountQa({ cuir: row.cuir, vendorId: row.vendor_id }).isQa,
      );
    };
    const isCertificateQa = (row: Certificate): boolean => {
      const appt = row.appointment_id ? appointmentMap.get(row.appointment_id) : undefined;
      return Boolean(
        (row.patient_id && qaPatientIds.has(row.patient_id)) ||
        (row.doctor_id && qaDoctorIds.has(row.doctor_id)) ||
        (appt && isAppointmentQa(appt)) ||
        classifyAccountQa({ cuir: row.cuir }).isQa,
      );
    };

    const appointmentCountry = (row: Appointment): Country => patientCountry.get(row.patient_id ?? '') ?? 'UNKNOWN';
    const appointmentPaymentCountry = (row: Pay): Country => {
      const appt = row.appointment_id ? appointmentMap.get(row.appointment_id) : undefined;
      const patientId = row.patient_id ?? appt?.patient_id;
      return patientCountry.get(patientId ?? '') ?? 'UNKNOWN';
    };
    const dispatchPaymentCountry = (row: Pay): Country =>
      countryOf(dispatchMap.get(row.dispatch_request_id ?? '')?.care_country);

    const countryAppointments = [...appointmentMap.values()].filter((a) => inWindow(a.created_at) && appointmentCountry(a) === country);
    const countryDispatches = dispatches.filter((d) => inWindow(d.created_at) && countryOf(d.care_country) === country);
    const countryPrescriptions = prescriptions.filter((r) => inWindow(r.created_at) && countryOf(r.country_code) === country);
    const countryCertificates = certificates.filter((c) => inWindow(c.created_at) && countryOf(c.country_code) === country);
    const countryAppointmentPays = appointmentPayments.filter((p) => (inWindow(p.created_at) || inWindow(p.paid_at)) && appointmentPaymentCountry(p) === country);
    const countryDispatchPays = dispatchPayments.filter((p) => (inWindow(p.created_at) || inWindow(p.paid_at)) && dispatchPaymentCountry(p) === country);

    const visibleAppointments = countryAppointments.filter((a) => matchesQaScope(isAppointmentQa(a), qaScope));
    const visibleDispatches = countryDispatches.filter((d) => matchesQaScope(isDispatchQa(d), qaScope));
    const visiblePrescriptions = countryPrescriptions.filter((r) => matchesQaScope(isPrescriptionQa(r), qaScope));
    const visibleCertificates = countryCertificates.filter((c) => matchesQaScope(isCertificateQa(c), qaScope));
    const visibleAppointmentPays = countryAppointmentPays.filter((p) => matchesQaScope(isAppointmentPaymentQa(p), qaScope));
    const visibleDispatchPays = countryDispatchPays.filter((p) => matchesQaScope(isDispatchPaymentQa(p), qaScope));

    const qaExcludedDispatches = qaScope === 'real_only' ? countryDispatches.filter(isDispatchQa).length : 0;
    const qaExcludedAppointments = qaScope === 'real_only' ? countryAppointments.filter(isAppointmentQa).length : 0;
    const qaExcludedPayments =
      qaScope === 'real_only'
        ? countryAppointmentPays.filter(isAppointmentPaymentQa).length +
          countryDispatchPays.filter(isDispatchPaymentQa).length
        : 0;
    const qaExcludedDocuments =
      qaScope === 'real_only'
        ? countryPrescriptions.filter(isPrescriptionQa).length +
          countryCertificates.filter(isCertificateQa).length
        : 0;

    const waitMinutes = visibleDispatches.flatMap((d) => {
      const start = ms(d.created_at);
      const connected = ms(d.call_started_at);
      if (start === null || connected === null || connected < start) return [];
      return [(connected - start) / 60_000];
    }).sort((a, b) => a - b);

    const startedUnderFive = waitMinutes.filter((value) => value <= 5).length;
    const approvedPays = [...visibleAppointmentPays, ...visibleDispatchPays].filter(
      (p) => APPROVED.has(p.status) && p.paid_at && inWindow(p.paid_at),
    );
    const paymentsWithIncompleteDate = [...visibleAppointmentPays, ...visibleDispatchPays]
      .filter((p) => APPROVED.has(p.status) && !p.paid_at).length;

    const completedAppointmentIds = new Set(visibleAppointments.filter((a) => a.status === 'completed').map((a) => a.id));
    const issuedAppointmentIds = new Set(visiblePrescriptions
      .filter((r) => ISSUED.has(r.status) && r.appointment_id && completedAppointmentIds.has(r.appointment_id))
      .map((r) => r.appointment_id as string));
    const completedDispatch = visibleDispatches.filter((d) => d.status === 'completed');
    const partnerRows = partners.filter((p) => visibleDispatches.some((d) => d.referral_partner_id === p.id)).map((p) => {
      const referred = visibleDispatches.filter((d) => d.referral_partner_id === p.id);
      const referredIds = new Set(referred.map((r) => r.id));
      const associatedPayments = visibleDispatchPays.filter((payment) => payment.dispatch_request_id && referredIds.has(payment.dispatch_request_id));
      const payable = commissions.filter((c) => c.referral_partner_id === p.id && referredIds.has(c.dispatch_request_id) && c.status === 'eligible');
      return {
        code: p.code, name: p.display_name, active: p.active,
        requests: referred.length, operationally_completed: referred.filter((d) => d.status === 'completed').length,
        approved_payments: associatedPayments.filter((payment) => payment.status === 'approved' && payment.paid_at).length,
        eligible_commissions: payable.length,
        eligible_commission_by_currency: Object.fromEntries(
          [...new Set(payable.map((c) => c.currency))].map((code) => [code, payable.filter((c) => c.currency === code)
            .reduce((sum, c) => sum + c.amount_minor / 100, 0)]),
        ),
      };
    });

    const unknownCountryDispatches = dispatches.filter((d) => inWindow(d.created_at) && countryOf(d.care_country) === 'UNKNOWN' && matchesQaScope(isDispatchQa(d), qaScope)).length;
    const unknownCountryAppointments = [...appointmentMap.values()].filter((a) => inWindow(a.created_at) && appointmentCountry(a) === 'UNKNOWN' && matchesQaScope(isAppointmentQa(a), qaScope)).length;
    const unknownCountryAppointmentPayments = appointmentPayments.filter((p) => (inWindow(p.created_at) || inWindow(p.paid_at)) && appointmentPaymentCountry(p) === 'UNKNOWN' && matchesQaScope(isAppointmentPaymentQa(p), qaScope)).length;
    const allPaid = [...visibleAppointmentPays, ...visibleDispatchPays];

    return new Response(JSON.stringify({
      generated_at: currentTimestamp,
      days: daysParam,
      country,
      qa_scope: qaScope,
      qa_included: qaScope !== 'real_only',
      period_window: {
        preset: resolvedPreset,
        time_zone: periodRange?.timeZone ?? operatorPrefs.timeZone,
        time_zone_tag: periodRange?.timeZoneTag ?? operatorPrefs.timeZone,
        from_date: periodRange?.fromDate ?? null,
        to_date: periodRange?.toDate ?? null,
        start_utc: since,
        end_utc: until ?? currentTimestamp,
      },
      operational: {
        requests: visibleDispatches.length,
        completed_requests: completedDispatch.length,
        expired_requests: visibleDispatches.filter((d) => d.status === 'expired').length,
        cancelled_requests: visibleDispatches.filter((d) => d.status === 'cancelled').length,
        started_calls_with_timestamp: waitMinutes.length,
        started_within_five_minutes: startedUnderFive,
        wait_p50_minutes: percentile(waitMinutes, 0.5),
        wait_p90_minutes: percentile(waitMinutes, 0.9),
      },
      appointments: {
        total: visibleAppointments.length,
        completed: completedAppointmentIds.size,
        no_show: visibleAppointments.filter((a) => a.status === 'no_show').length,
        cancelled: visibleAppointments.filter((a) => a.status === 'cancelled').length,
      },
      documents: {
        prescriptions_total: visiblePrescriptions.length,
        prescriptions_draft: visiblePrescriptions.filter((r) => r.status === 'draft').length,
        prescriptions_issued: visiblePrescriptions.filter((r) => ISSUED.has(r.status)).length,
        certificates_signed: visibleCertificates.filter((r) => r.status === 'signed').length,
        completed_appointments_with_issued_prescription: issuedAppointmentIds.size,
      },
      payments: {
        approved: approvedPays.length,
        pending: allPaid.filter((p) => p.status === 'pending').length,
        refunded: allPaid.filter((p) => p.status === 'refunded').length,
        approved_without_paid_at: paymentsWithIncompleteDate,
        approved_amount_by_currency: totalsByCurrency(approvedPays),
        amount_method: 'Approved payment rows with paid_at; amounts are minor units divided by 100; not net earnings.',
      },
      referrals: partnerRows,
      quality: {
        unattributed_country_requests: unknownCountryDispatches,
        unattributed_country_appointments: unknownCountryAppointments,
        unattributed_country_appointment_payments: unknownCountryAppointmentPayments,
        qa_excluded_requests: qaExcludedDispatches,
        qa_excluded_appointments: qaExcludedAppointments,
        qa_excluded_payments: qaExcludedPayments,
        qa_excluded_documents: qaExcludedDocuments,
        country_inferred_from_currency: false,
        qr_scan_events_available: false,
        clinical_completion_verified: false,
        acquisition_cost_fully_reconciled: false,
        variable_costs_fully_reconciled: false,
        patient_recurrence_ready: false,
      },
      unavailable: [
        { metric: 'CAC real por paciente que pagó', reason: 'Falta conciliación de costos totales por canal e identificación de primeros pagos.' },
        { metric: 'Embudo QR → pago', reason: 'El QR se atribuye en el despacho, pero no hay un registro validado de impresiones y escaneos.' },
        { metric: 'Margen de contribución neto', reason: 'Faltan costos reales de pasarela, honorarios liquidados y otros costos variables por transacción.' },
        { metric: 'Retención a 90 días / LTV', reason: 'Se necesita enlazar consistentemente paciente, atención, pago y cohorte, separando AR y BR.' },
      ],
    }), { status: 200, headers });
  } catch {
    return fail(500, 'executive_metrics_unavailable');
  }
};
