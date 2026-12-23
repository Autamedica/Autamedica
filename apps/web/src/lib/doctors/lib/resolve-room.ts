import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveCurrentDoctor } from '@/lib/doctors/api/current-doctor-resolver';

type AdminClient = SupabaseClient;

// A room identifier is never an authorization credential. Check the assigned
// professional before using a service-role client to read clinical material.
export function isDoctorAssignedToRoom(
  participants: ResolvedRoomParticipants | null,
  doctorId: string,
  doctorUserId?: string,
): participants is ResolvedRoomParticipants {
  // Legacy calls may store doctors.id or auth.users.id as doctor_id.
  // Both identities must come from the authenticated caller, never the URL.
  return Boolean(
    participants && doctorId &&
    (participants.doctorId === doctorId ||
      (doctorUserId && participants.doctorId === doctorUserId)),
  );
}

export function isClinicalPatientId(value: string | null | undefined): boolean {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function resolveDoctorId(admin: AdminClient, userId: string): Promise<string | null> {
  const resolved = await resolveCurrentDoctor(admin, userId, {
    surface: 'resolve-room:resolveDoctorId',
  });
  if (resolved.ok === false) {
    if (resolved.reason === 'lookup_failed') {
      throw new Error('doctor_lookup_failed');
    }
    return null;
  }
  return resolved.doctorId;
}

/**
 * Resolve pharmacy dispatch provenance first for pharmacy rooms, then calls and
 * telemedicine_sessions. Legacy nonstandard room IDs use a final dispatch fallback.
 * Some call rows are created for guest/bootstrap flows before patient_id is present;
 * those must not short-circuit richer sources that can still link the room to a patient.
 */
export interface ResolvedRoomParticipants {
  patientId: string;
  doctorId: string | null;
  appointmentId: string | null;
  /** Present only for on-demand pharmacy/kiosk dispatch flows */
  triage?: {
    patientId: string | null;
    patientDni: string | null;
    patientCpf: string | null;
    patientName: string | null;
    patientPhone: string | null;
    careCountry: string | null;
    symptomSummary: string | null;
    dispatchRequestId: string;
    identityStatus: 'verified_renaper' | 'unverified' | 'mismatch' | null;
    officialFullName: string | null; officialCuil: string | null; officialBirthDate: string | null;
    officialGender: string | null; pucoCoverageName: string | null; pucoCoverageCode: string | null;
    patientGenderCode: 'F' | 'M' | 'X' | null;
  };
}

async function resolvePharmacyDispatchRoom(
  admin: AdminClient,
  roomId: string,
): Promise<ResolvedRoomParticipants | null> {
  // 3. Pharmacy dispatch: a document number is NOT patient identity verification.
  const { data: dispatchRow, error: dispatchError } = await admin
    .from('pharmacy_dispatch_requests')
    .select('id, patient_id, patient_dni, patient_cpf, patient_name, patient_phone, care_country, assigned_doctor_id, symptom_summary, patient_gender_code, identity_status, official_full_name, official_cuil, official_birth_date, official_gender, puco_coverage_name, puco_coverage_code')
    .eq('cloudflare_room_id', roomId)
    .in('status', ['matched', 'in_call', 'transferring', 'transferred', 'completed'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!dispatchError && dispatchRow) {
    const dispatch = dispatchRow as {
      id: string;
      patient_id: string | null;
      patient_dni: string | null;
      patient_cpf: string | null;
      patient_name: string | null;
      patient_phone: string | null;
      care_country: string | null;
      patient_gender_code: 'F' | 'M' | 'X' | null;
      identity_status: 'verified_renaper' | 'unverified' | 'mismatch' | null;
      official_full_name: string | null; official_cuil: string | null; official_birth_date: string | null;
      official_gender: string | null; puco_coverage_name: string | null; puco_coverage_code: string | null;
      assigned_doctor_id: string | null;
      symptom_summary: string | null;
    };

    // New dispatches have a visit-scoped UUID. Legacy requests without a
    // linked record remain triage-only and must never be used for documents.
    const patientId = isClinicalPatientId(dispatch.patient_id) && dispatch.patient_id
      ? dispatch.patient_id
      : `dispatch:${dispatch.id}`;
    return {
      patientId,
      doctorId: dispatch.assigned_doctor_id,
      appointmentId: null,
      triage: {
        patientId: dispatch.patient_id,
        patientDni: dispatch.patient_dni,
        patientCpf: dispatch.patient_cpf,
        patientName: dispatch.patient_name,
        patientPhone: dispatch.patient_phone,
        careCountry: dispatch.care_country,
        symptomSummary: dispatch.symptom_summary,
        dispatchRequestId: dispatch.id,
        identityStatus: dispatch.identity_status, officialFullName: dispatch.official_full_name,
        officialCuil: dispatch.official_cuil, officialBirthDate: dispatch.official_birth_date,
        officialGender: dispatch.official_gender, pucoCoverageName: dispatch.puco_coverage_name,
        pucoCoverageCode: dispatch.puco_coverage_code, patientGenderCode: dispatch.patient_gender_code,
      },
    };
  }

  return null;
}

export async function resolveRoomParticipants(
  admin: AdminClient,
  roomId: string,
): Promise<ResolvedRoomParticipants | null> {
  const isPharmacyRoom = roomId.startsWith('cf-room') ||
    roomId.startsWith('room_pharm');

  // Resolve dispatch provenance BEFORE calls. A call row may have a patient
  // UUID, but that does not transform a pharmacy guest into a verified
  // patient allowed to receive official prescriptions or certificates.
  if (isPharmacyRoom) {
    const pharmacy = await resolvePharmacyDispatchRoom(admin, roomId);
    if (pharmacy) return pharmacy;
  }

  // 1. Try calls table first (has doctor_id for P2P calls)
  const { data: callRow, error: callError } = await admin
    .from('calls')
    .select('patient_id, doctor_id, appointment_id')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!callError && callRow) {
    const call = callRow as { patient_id: string | null; doctor_id: string | null; appointment_id?: string | null };
    if (call.patient_id) {
      return { patientId: call.patient_id, doctorId: call.doctor_id, appointmentId: call.appointment_id ?? null };
    }

    if (call.appointment_id) {
      const { data: appointmentRow, error: appointmentError } = await admin
        .from('appointments')
        .select('patient_id, doctor_id')
        .eq('id', call.appointment_id)
        .maybeSingle();

      if (appointmentError) throw appointmentError;
      const appointment = appointmentRow as { patient_id: string | null; doctor_id: string | null } | null;
      if (appointment?.patient_id) {
        return {
          patientId: appointment.patient_id,
          doctorId: call.doctor_id ?? appointment.doctor_id,
          appointmentId: call.appointment_id,
        };
      }
    }
  }

  // 2. Fallback to telemedicine_sessions (has appointment_id for richer context)
  const { data: sessionRow } = await admin
    .from('telemedicine_sessions')
    .select('patient_id, doctor_id, appointment_id')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (sessionRow) {
    const session = sessionRow as { patient_id: string; doctor_id: string; appointment_id: string | null };
    return { patientId: session.patient_id, doctorId: session.doctor_id, appointmentId: session.appointment_id };
  }

  // Nonstandard historic room names may still have a dispatch row.
  if (!isPharmacyRoom) {
    return resolvePharmacyDispatchRoom(admin, roomId);
  }

  return null;
}

/**
 * Resolve patient profile (name, date of birth, gender) from patient record ID.
 */
export async function resolvePatientProfile(
  admin: AdminClient,
  patientId: string | null,
): Promise<{ name: string; dateOfBirth: string | null; gender: string | null }> {
  if (!patientId) {
    return { name: 'Paciente', dateOfBirth: null, gender: null };
  }

  const { data: patientRow, error } = await admin
    .from('patients')
    .select('user_id, birth_date, gender')
    .eq('id', patientId)
    .maybeSingle();

  if (error) throw error;

  const patient = patientRow as { user_id: string | null; birth_date: string | null; gender: string | null } | null;
  const userId = patient?.user_id;
  if (!userId) {
    return {
      name: 'Paciente',
      dateOfBirth: patient?.birth_date ?? null,
      gender: patient?.gender ?? null,
    };
  }

  const { data: profileRow } = await admin
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', userId)
    .maybeSingle();

  const profile = profileRow as { first_name: string | null; last_name: string | null } | null;
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();

  return {
    name: fullName || 'Paciente',
    dateOfBirth: patient?.birth_date ?? null,
    gender: patient?.gender ?? null,
  };
}

/**
 * Check if a doctor has access to a patient (via care team or past appointment).
 */
export async function doctorHasPatientAccess(
  admin: AdminClient,
  doctorId: string,
  patientId: string,
): Promise<boolean> {
  const [
    { data: careTeam, error: careTeamError },
    { data: appointment, error: appointmentError },
    { data: doctorPatient, error: doctorPatientError },
    { data: dispatch, error: dispatchError },
    { data: privateIdentity, error: privateIdentityError },
  ] = await Promise.all([
    admin
      .from('patient_care_team')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', patientId)
      .eq('active', true)
      .limit(1)
      .maybeSingle(),
    admin
      .from('appointments')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', patientId)
      .in('status', ['payment_pending', 'scheduled', 'confirmed', 'in_progress', 'completed', 'no_show'])
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle(),
    admin
      .from('doctor_patient')
      .select('patient_id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', patientId)
      .eq('status', 'active')
      .is('ended_at', null)
      .limit(1)
      .maybeSingle(),
    admin
      .from('pharmacy_dispatch_requests')
      .select('id')
      .eq('assigned_doctor_id', doctorId)
      .eq('patient_id', patientId)
      .in('status', ['matched', 'in_call', 'transferring', 'transferred', 'completed'])
      .limit(1)
      .maybeSingle(),
    admin
      .from('patient_private_identities')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', patientId)
      .limit(1)
      .maybeSingle(),
  ]);

  if (careTeamError) throw careTeamError;
  if (appointmentError) throw appointmentError;
  if (doctorPatientError) throw doctorPatientError;
  if (dispatchError) throw dispatchError;
  if (privateIdentityError) throw privateIdentityError;

  return Boolean(
    (careTeam as { id: string } | null)?.id
      || (appointment as { id: string } | null)?.id
      || (doctorPatient as { patient_id: string } | null)?.patient_id
      || (dispatch as { id: string } | null)?.id
      || (privateIdentity as { id: string } | null)?.id,
  );
}
