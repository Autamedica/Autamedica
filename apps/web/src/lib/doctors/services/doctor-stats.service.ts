/**
 * Frontend Service: Doctor Dashboard Statistics
 * Business logic for aggregating appointments, care-linked patients, and ledger earnings.
 * Layer 3 of 7-layer architecture.
 * Pure functions, no React imports.
 */
import { getBrowserSupabaseClient } from '@/lib/supabase-browser';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import {
  DEFAULT_TIMEZONE_BY_COUNTRY,
  getDateKeyInTimeZone,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization';
import {
  reconcileDoctorEarningsLedger,
  type DoctorEarningLedgerRow,
} from '@/lib/doctors/services/doctor-coherence';

export interface DoctorStats {
  activeCount: number;
  todayCount: number;
  todayCompletedCount: number;
  patientsCount: number;
  historyCount: number;
  pendingClarifications: number;
  pendingTriageMandates: number;
  qualityScore?: number | null;
  qualityMessage?: string | null;
  rankingPosition?: number | null;
  unreadCommunityCount?: number;
  satisfactionRate?: number | null;
  avgRating?: number | null;
  avgConsultationTimeMins?: number | null;
  pharmacyDispatchCount: number;
  todayPharmacyCount: number;
  pharmacyEarningsByCurrency: { BRL: number; ARS: number };
  nextAppointment: {
    time: string;
    patientName: string;
  } | null;
}

interface AppointmentRow {
  id: string;
  start_time: string;
  end_time: string | null;
  status: string;
  patient_id: string | null;
}

interface ProfileRow {
  first_name: string | null;
  last_name: string | null;
}

async function resolvePatientName(patientId: string): Promise<string> {
  const supabase = getBrowserSupabaseClient();

  const { data: patient, error: patientError } = await supabase
    .from('patients')
    .select('user_id')
    .eq('id', patientId)
    .maybeSingle();

  if (patientError) {
    logger.warn('[doctor-stats] resolvePatientName patient lookup degraded', patientError);
    return 'Paciente';
  }

  if (!patient?.user_id) return 'Paciente';

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', patient.user_id)
    .maybeSingle();

  if (profileError) {
    logger.warn('[doctor-stats] resolvePatientName profile lookup degraded', profileError);
    return 'Paciente';
  }

  const prof = profile as ProfileRow | null;
  if (!prof) return 'Paciente';

  return `${prof.first_name ?? ''} ${prof.last_name ?? ''}`.trim() || 'Paciente';
}

function getQualityMessage(score: number | null | undefined, isPt = false): string {
  if (score == null) {
    return isPt
      ? 'Ainda não há avaliações suficientes para calcular sua pontuação de qualidade.'
      : 'Aún no tienes suficientes calificaciones para calcular tu puntuación de calidad.';
  }
  const normalizedScore = score > 10 ? score / 10 : score;
  if (normalizedScore >= 9.0) {
    return isPt
      ? 'Desempenho excelente. Mantenha a qualidade do cuidado e o tempo de resposta.'
      : 'Excelente desempeño. Mantén la calidad de atención y el tiempo de respuesta.';
  }
  if (normalizedScore >= 8.0) {
    return isPt
      ? 'Ótimo desempenho. Você está entre os melhores especialistas da plataforma.'
      : 'Muy buen desempeño. Estás entre los mejores especialistas de la plataforma.';
  }
  if (normalizedScore >= 7.0) {
    return isPt
      ? 'Bom desempenho. Reduzir tempos de espera ajuda a elevar sua pontuação.'
      : 'Buen desempeño. Considera reducir los tiempos de espera para mejorar tu puntuación.';
  }
  return isPt
    ? 'Oportunidade de melhoria. Revise os comentários dos pacientes e tempos de resposta.'
    : 'Oportunidad de mejora. Revisa los comentarios de los pacientes y tus tiempos de respuesta.';
}

/**
 * Get doctor stats reconciled with the canonical agenda, care-linked patients,
 * and earnings ledger (excluding cancelled/refunded entries).
 */
export async function getDoctorStats(doctorId: string, userId?: string): Promise<DoctorStats> {
  const supabase = getBrowserSupabaseClient();

  const now = new Date();
  const nowIso = now.toISOString();
  // Query a ±36h window around today so timezone offsets never clip today's appointments
  const queryStartIso = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();

  const { data: doctorMeta } = await (supabase as unknown as SupabaseClient)
    .from('doctors')
    .select('care_country, timezone')
    .eq('id', doctorId)
    .maybeSingle();

  const docMeta = doctorMeta as { care_country?: string | null; timezone?: string | null } | null;
  const isBr = docMeta?.care_country === 'BR';
  const doctorTimeZone = isValidIanaTimeZone(docMeta?.timezone)
    ? docMeta.timezone
    : isBr
      ? DEFAULT_TIMEZONE_BY_COUNTRY.BR
      : DEFAULT_TIMEZONE_BY_COUNTRY.AR;
  const todayKey = getDateKeyInTimeZone(now, doctorTimeZone);

  const [
    apptResult,
    patientsResult,
    recordsResult,
    rankingResult,
    notificationsResult,
    clarificationsResult,
    triageMandatesResult,
    earningsResult,
    pharmacyDispatchesResult,
  ] = await Promise.all([
    supabase
      .from('appointments')
      .select('id, start_time, end_time, status, patient_id')
      .eq('doctor_id', doctorId)
      .is('deleted_at', null)
      .gte('start_time', queryStartIso)
      .order('start_time', { ascending: true }),
    // Count unique patients across all canonical care relationships
    Promise.all([
      supabase
        .from('patient_care_team')
        .select('patient_id')
        .eq('doctor_id', doctorId)
        .eq('active', true),
      supabase
        .from('appointments')
        .select('patient_id')
        .eq('doctor_id', doctorId)
        .neq('status', 'cancelled')
        .is('deleted_at', null),
      supabase
        .from('doctor_patient')
        .select('patient_id')
        .eq('doctor_id', doctorId)
        .eq('status', 'active')
        .is('ended_at', null),
      (supabase as unknown as SupabaseClient)
        .from('pharmacy_dispatch_requests')
        .select('patient_id')
        .eq('assigned_doctor_id', doctorId)
        .in('status', ['matched', 'in_call', 'transferring', 'transferred', 'completed']),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('patient_private_identities')
        .select('patient_id')
        .eq('doctor_id', doctorId),
    ]).then(([careResult, apptRes, docPatRes, dispatchRes, privateRes]) => {
      const ids = [
        ...(careResult.data ?? []),
        ...(apptRes.data ?? []),
        ...(docPatRes.data ?? []),
        ...(dispatchRes.data ?? []),
        ...(privateRes.data ?? []),
      ]
        .map((r: { patient_id?: string | null }) => r.patient_id)
        .filter((id): id is string => Boolean(id));
      return { count: new Set(ids).size, error: careResult.error || apptRes.error };
    }),
    supabase
      .from('medical_records')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId),
    supabase
      .from('doctor_ranking_metrics')
      .select('rank_position, overall_score, avg_rating')
      .eq('doctor_id', doctorId)
      .maybeSingle(),
    userId
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any)
          .from('portal_notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('audience', 'doctor')
          .eq('category', 'community')
          .is('read_at', null)
      : Promise.resolve({ data: null, error: null, count: 0 }),
    supabase
      .from('dispensation_orders')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'clarification_requested'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('clinical_case_states')
      .select('id', { count: 'exact', head: true })
      .eq('assigned_doctor_id', doctorId)
      .neq('triage_priority', 'routine')
      .in('triage_status', ['pending', 'acknowledged', 'in_progress']),
    // Read all earnings from the same ledger as Financeiro/Contabilidad
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('doctor_earnings')
      .select('id, gross_amount, platform_fee_amount, processor_fee_amount, net_amount, currency, status, created_at, paid_at, dispatch_request_id, appointment_id')
      .eq('doctor_id', doctorId),
    (supabase as unknown as SupabaseClient)
      .from('pharmacy_dispatch_requests')
      .select('id, call_ended_at')
      .eq('assigned_doctor_id', doctorId)
      .eq('status', 'completed')
      .gte('call_ended_at', queryStartIso),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ]) as any[];

  if (apptResult.error) {
    logger.error('[doctor-stats] getDoctorStats failed', apptResult.error);
    throw apptResult.error;
  }

  const appointments = (apptResult.data ?? []) as AppointmentRow[];

  const activeAppointments = appointments.filter(
    (apt) => apt.status === 'scheduled' || apt.status === 'confirmed' || apt.status === 'in_progress',
  );

  const todayAppointments = appointments.filter(
    (apt) =>
      apt.status !== 'cancelled' &&
      apt.status !== 'no_show' &&
      getDateKeyInTimeZone(apt.start_time, doctorTimeZone) === todayKey,
  );

  const nextAppt = appointments.find(
    (apt) =>
      apt.start_time >= nowIso &&
      (apt.status === 'scheduled' || apt.status === 'confirmed' || apt.status === 'in_progress'),
  ) as AppointmentRow | undefined;

  const patientName = nextAppt?.patient_id ? await resolvePatientName(nextAppt.patient_id) : 'Paciente';

  const qualityScoreRaw = rankingResult?.data?.overall_score;
  const qualityScore =
    qualityScoreRaw != null ? (qualityScoreRaw > 10 ? qualityScoreRaw / 10 : qualityScoreRaw) : null;

  const earningsRows = (earningsResult?.data ?? []) as DoctorEarningLedgerRow[];
  const reconciled = reconcileDoctorEarningsLedger(earningsRows);
  const pharmacyEarningsByCurrency = {
    BRL: reconciled.byCurrency.BRL.accrued,
    ARS: reconciled.byCurrency.ARS.accrued,
  };

  const todayPharmacyDispatches = ((pharmacyDispatchesResult?.data ?? []) as Array<{ call_ended_at?: string | null }>).filter(
    (d) => d.call_ended_at && getDateKeyInTimeZone(d.call_ended_at, doctorTimeZone) === todayKey,
  );

  const avgRatingRaw = rankingResult?.data?.avg_rating;
  const avgRating = avgRatingRaw != null ? (avgRatingRaw > 5 ? avgRatingRaw / 20 : avgRatingRaw) : null;
  const satisfactionRate = avgRating != null ? Math.round((avgRating / 5) * 100) : null;

  const completedAppointments = appointments.filter(
    (apt) => apt.status === 'ended' || apt.status === 'completed',
  );
  const todayCompletedAppointments = completedAppointments.filter(
    (apt) => getDateKeyInTimeZone(apt.start_time, doctorTimeZone) === todayKey,
  );

  let avgConsultationTimeMins: number | null = null;
  if (completedAppointments.length > 0) {
    let totalMinutes = 0;
    let validCount = 0;
    for (const apt of completedAppointments) {
      if (apt.start_time && apt.end_time) {
        const startMs = new Date(apt.start_time).getTime();
        const endMs = new Date(apt.end_time).getTime();
        const mins = (endMs - startMs) / 1000 / 60;
        if (mins > 0 && mins < 180) {
          totalMinutes += mins;
          validCount++;
        }
      }
    }
    if (validCount > 0) {
      avgConsultationTimeMins = Math.round(totalMinutes / validCount);
    }
  }

  return {
    activeCount: activeAppointments.length,
    todayCount: todayAppointments.length,
    todayCompletedCount: todayCompletedAppointments.length + todayPharmacyDispatches.length,
    todayPharmacyCount: todayPharmacyDispatches.length,
    patientsCount: patientsResult.count ?? 0,
    historyCount: recordsResult.count ?? 0,
    pendingClarifications: clarificationsResult?.count ?? 0,
    pendingTriageMandates: triageMandatesResult?.count ?? 0,
    qualityScore,
    qualityMessage: getQualityMessage(qualityScoreRaw, isBr),
    rankingPosition: rankingResult?.data?.rank_position ?? null,
    unreadCommunityCount: notificationsResult?.count ?? 0,
    satisfactionRate,
    avgRating,
    avgConsultationTimeMins,
    pharmacyDispatchCount: reconciled.completedDispatchCount,
    pharmacyEarningsByCurrency,
    nextAppointment: nextAppt
      ? {
          time: new Date(nextAppt.start_time).toLocaleTimeString(isBr ? 'pt-BR' : 'es-AR', {
            timeZone: doctorTimeZone,
            hour: '2-digit',
            minute: '2-digit',
          }),
          patientName,
        }
      : null,
  };
}
