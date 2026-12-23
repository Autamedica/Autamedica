import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { internalError, jsonOk } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  classifyAccountQa,
  isUndefinedColumnError,
  resolveDoctorDimensions,
  resolvePatientDimensions,
} from '@/lib/admin/country-qa-governance';

export const prerender = false;

interface ProfileRow {
  user_id: string;
  email: string | null;
  role: string | null;
  base_country_code?: string | null;
  residence_country_code?: string | null;
  is_qa?: boolean | null;
  qa_marked_at?: string | null;
  qa_expires_at?: string | null;
}

interface PatientRow {
  id: string;
  user_id: string | null;
  care_country: string | null;
  active: boolean | null;
}

interface DoctorRow {
  id: string;
  user_id: string | null;
  care_country: string | null;
  license_type: string | null;
  license_number: string | null;
  uf_brazil: string | null;
  enrollment_jurisdiction: string | null;
  refeps_id: string | null;
  active: boolean | null;
}

/**
 * GET /api/admin/sanitation-report
 * Zero-PII operational report quantifying:
 * - Legacy patients/doctors missing a valid base/care country
 * - QA/test accounts and derived records mixed into appointments, documents, payments, and dispatches
 * - Expired QA accounts awaiting review/cleanup
 */
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  try {
    const db = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;

    const initialProfilesRes = await db
      .from('profiles')
      .select('user_id, email, role, base_country_code, residence_country_code, is_qa, qa_marked_at, qa_expires_at')
      .limit(5000);

    const profilesRes: { data: ProfileRow[] | null; error: unknown } =
      initialProfilesRes.error && isUndefinedColumnError(initialProfilesRes.error)
        ? await db
            .from('profiles')
            .select('user_id, email, role, residence_country_code')
            .limit(5000)
        : initialProfilesRes;

    const [patientsRes, doctorsRes, appointmentsRes, prescriptionsRes, certificatesRes, paymentsRes, dispatchesRes] =
      await Promise.all([
        db.from('patients').select('id, user_id, care_country, active').limit(5000),
        db
          .from('doctors')
          .select('id, user_id, care_country, license_type, license_number, uf_brazil, enrollment_jurisdiction, refeps_id, active')
          .limit(2000),
        db.from('appointments').select('id, patient_id, doctor_id').is('deleted_at', null).limit(5000),
        db.from('prescriptions').select('id, patient_id, doctor_id, cuir, vendor_id').limit(5000),
        db.from('medical_certificates').select('id, patient_id, doctor_id, cuir').limit(5000),
        db.from('appointment_payments').select('id, patient_id, doctor_id').limit(5000),
        db.from('pharmacy_dispatch_requests').select('id, patient_id, assigned_doctor_id, care_country').limit(5000),
      ]);

    if (profilesRes.error || patientsRes.error || doctorsRes.error) {
      const details = [profilesRes.error, patientsRes.error, doctorsRes.error]
        .filter(Boolean)
        .map((e) => (e as { message?: string }).message ?? String(e))
        .join('; ');
      return internalError('sanitation_report_unavailable', details);
    }

    const profiles = (profilesRes.data ?? []) as ProfileRow[];
    const patients = (patientsRes.data ?? []) as PatientRow[];
    const doctors = (doctorsRes.data ?? []) as DoctorRow[];

    const profileByUserId = new Map(profiles.map((p) => [p.user_id, p]));
    const qaPatientIds = new Set<string>();
    const qaDoctorIds = new Set<string>();

    let patientsRealTotal = 0;
    let patientsRealMissingCountry = 0;
    let patientsQaTotal = 0;
    const patientsByCountry: Record<string, number> = {};

    for (const pat of patients) {
      const prof = pat.user_id ? profileByUserId.get(pat.user_id) : undefined;
      const qa = classifyAccountQa({
        isQaFlag: prof?.is_qa,
        qaMarkedAt: prof?.qa_marked_at,
        qaExpiresAt: prof?.qa_expires_at,
        email: prof?.email,
      });
      if (qa.isQa) {
        patientsQaTotal += 1;
        qaPatientIds.add(pat.id);
        continue;
      }
      patientsRealTotal += 1;
      const dims = resolvePatientDimensions({
        baseCountryCode: prof?.base_country_code,
        careCountry: pat.care_country,
        residenceCountryCode: prof?.residence_country_code,
      });
      const key = dims.careCountry ?? dims.baseCountry ?? 'UNKNOWN';
      if (key === 'UNKNOWN') patientsRealMissingCountry += 1;
      patientsByCountry[key] = (patientsByCountry[key] ?? 0) + 1;
    }

    let doctorsRealTotal = 0;
    let doctorsRealMissingCountry = 0;
    let doctorsQaTotal = 0;
    const doctorsByCountry: Record<string, number> = {};

    for (const doc of doctors) {
      const prof = doc.user_id ? profileByUserId.get(doc.user_id) : undefined;
      const qa = classifyAccountQa({
        isQaFlag: prof?.is_qa,
        qaMarkedAt: prof?.qa_marked_at,
        qaExpiresAt: prof?.qa_expires_at,
        email: prof?.email,
        refepsId: doc.refeps_id,
        licenseNumber: doc.license_number,
      });
      if (qa.isQa) {
        doctorsQaTotal += 1;
        qaDoctorIds.add(doc.id);
        continue;
      }
      doctorsRealTotal += 1;
      const dims = resolveDoctorDimensions({
        care_country: doc.care_country,
        license_type: doc.license_type,
        uf_brazil: doc.uf_brazil,
        enrollment_jurisdiction: doc.enrollment_jurisdiction,
        baseCountryCode: prof?.base_country_code,
        residenceCountryCode: prof?.residence_country_code,
      });
      const key = dims.careCountry ?? dims.baseCountry ?? 'UNKNOWN';
      if (key === 'UNKNOWN') doctorsRealMissingCountry += 1;
      doctorsByCountry[key] = (doctorsByCountry[key] ?? 0) + 1;
    }

    const nowMs = Date.now();
    const qaExpiredAccounts = profiles.filter((prof) => {
      const qa = classifyAccountQa(
        {
          isQaFlag: prof.is_qa,
          qaMarkedAt: prof.qa_marked_at,
          qaExpiresAt: prof.qa_expires_at,
          email: prof.email,
        },
        nowMs,
      );
      return qa.isQa && qa.isExpired;
    }).length;

    const appointments = (appointmentsRes.data ?? []) as Array<{ patient_id?: string | null; doctor_id?: string | null }>;
    const prescriptions = (prescriptionsRes.data ?? []) as Array<{
      patient_id?: string | null;
      doctor_id?: string | null;
      cuir?: string | null;
      vendor_id?: string | null;
    }>;
    const certificates = (certificatesRes.data ?? []) as Array<{
      patient_id?: string | null;
      doctor_id?: string | null;
      cuir?: string | null;
    }>;
    const payments = (paymentsRes.data ?? []) as Array<{ patient_id?: string | null; doctor_id?: string | null }>;
    const dispatches = (dispatchesRes.data ?? []) as Array<{
      patient_id?: string | null;
      assigned_doctor_id?: string | null;
      care_country?: string | null;
    }>;

    const qaMixed = {
      appointments: appointments.filter(
        (a) => (a.patient_id && qaPatientIds.has(a.patient_id)) || (a.doctor_id && qaDoctorIds.has(a.doctor_id)),
      ).length,
      prescriptions: prescriptions.filter(
        (r) =>
          (r.patient_id && qaPatientIds.has(r.patient_id)) ||
          (r.doctor_id && qaDoctorIds.has(r.doctor_id)) ||
          classifyAccountQa({ cuir: r.cuir, vendorId: r.vendor_id }).isQa,
      ).length,
      certificates: certificates.filter(
        (c) =>
          (c.patient_id && qaPatientIds.has(c.patient_id)) ||
          (c.doctor_id && qaDoctorIds.has(c.doctor_id)) ||
          classifyAccountQa({ cuir: c.cuir }).isQa,
      ).length,
      appointment_payments: payments.filter(
        (p) => (p.patient_id && qaPatientIds.has(p.patient_id)) || (p.doctor_id && qaDoctorIds.has(p.doctor_id)),
      ).length,
      pharmacy_dispatches: dispatches.filter(
        (d) =>
          (d.patient_id && qaPatientIds.has(d.patient_id)) ||
          (d.assigned_doctor_id && qaDoctorIds.has(d.assigned_doctor_id)),
      ).length,
    };

    const response = jsonOk({
      generated_at: new Date().toISOString(),
      patients: {
        real_total: patientsRealTotal,
        real_missing_country: patientsRealMissingCountry,
        qa_total: patientsQaTotal,
        by_country: patientsByCountry,
      },
      doctors: {
        real_total: doctorsRealTotal,
        real_missing_country: doctorsRealMissingCountry,
        qa_total: doctorsQaTotal,
        by_country: doctorsByCountry,
      },
      qa_isolation: {
        qa_expired_accounts: qaExpiredAccounts,
        derived_records_excluded_from_production: qaMixed,
        total_derived_qa_records:
          qaMixed.appointments +
          qaMixed.prescriptions +
          qaMixed.certificates +
          qaMixed.appointment_payments +
          qaMixed.pharmacy_dispatches,
      },
      sanitation_actions: [
        'prompt_user_country_selection_on_login',
        'restrict_sensitive_clinical_actions_until_base_country_confirmed',
        'audited_admin_override_with_mandatory_reason',
      ],
    });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error('[api/admin/sanitation-report] GET failed', { details });
    return internalError('sanitation_report_failed', details);
  }
};
