import type { SupabaseClient } from '@supabase/supabase-js';
import { hasOfficialLicenseEvidence } from '../api/clinical-approval';
import { resolvePublicSupabaseEnv } from '@/lib/runtime-env';
import { generateMedicalCertificatePdf } from './pdf-medical-certificate.service';
import { certificateSha256, assertCertificateImage } from './certificate-electronic-assets';
import { isDemoCredentialValue, resolveOwnedDoctorAssetPath } from './clinical-pdf-pipeline';
import { classifyAccountQa } from '@/lib/admin/country-qa-governance';

export function formatCertificateCareModality(appointmentType: unknown): string | null {
  if (typeof appointmentType !== 'string' || !appointmentType.trim()) return null;
  const labels: Record<string, string> = { telemedicine: 'Telemedicina', consultation: 'Consulta', follow_up: 'Seguimiento', emergency: 'Emergencia' };
  return labels[appointmentType] ?? appointmentType.trim();
}

export const ELECTRONIC_CONFIRMATION = 'Confirmo el contenido clínico y autorizo aplicar mi firma y sello a este certificado mediante firma electrónica.';

type Row = Record<string, unknown>;
export interface ElectronicCertificateSource {
  certificate: Row;
  doctor: Row;
  profile: Row;
  patient: Row;
  patientProfile: Row;
  snapshotHash: string;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const name = (row: Row): string => [row.first_name, row.last_name].filter(Boolean).join(' ').trim();

export async function loadElectronicCertificateSource(
  admin: SupabaseClient, id: string, userId: string,
): Promise<ElectronicCertificateSource | null> {
  const { data: doctor, error: doctorError } = await admin.from('doctors')
    .select('id,user_id,active,license_type,license_number,enrollment_jurisdiction,refeps_id,specialty,professional_address,signature_image_url,stamp_image_url,signature_url,stamp_url')
    .eq('user_id', userId).maybeSingle();
  if (doctorError) throw doctorError;
  if (!doctor) return null;
  const { data: certificate, error } = await admin.from('medical_certificates')
    .select('*').eq('id', id).eq('doctor_id', doctor.id).maybeSingle();
  if (error) throw error;
  if (!certificate) return null;
  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('user_id,first_name,last_name,role,active,deleted_at,sss_validation_status')
    .eq('user_id', userId).single();
  if (profileError) throw profileError;
  const { data: rawPatient, error: patientError } = await admin.from('patients')
    .select('id,user_id,dni').eq('id', certificate.patient_id).single();
  if (patientError || !rawPatient) throw patientError ?? new Error('patient_not_found');
  let patient: Row = rawPatient;
  let patientProfile: Row;
  if (rawPatient.user_id) {
    const { data: prof, error: patientProfileError } = await admin.from('profiles')
      .select('user_id,first_name,last_name').eq('user_id', rawPatient.user_id).single();
    if (patientProfileError || !prof) throw patientProfileError ?? new Error('patient_profile_not_found');
    patientProfile = prof;
  } else {
    const { data: priv, error: privError } = await admin.from('patient_private_identities')
      .select('full_name,document_number')
      .eq('patient_id', certificate.patient_id)
      .eq('doctor_id', doctor.id)
      .maybeSingle();
    if (privError || !priv) throw privError ?? new Error('eventual_patient_identity_not_found');
    patient = { ...rawPatient, dni: rawPatient.dni ?? priv.document_number };
    patientProfile = { user_id: null, first_name: priv.full_name, last_name: '' };
  }
  const source = { certificate, doctor, profile, patient, patientProfile };
  const snapshotHash = await certificateSha256(new TextEncoder().encode(canonical(source)));
  return { ...source, snapshotHash };
}

export function assertElectronicCertificateEligible(source: ElectronicCertificateSource): void {
  const { certificate: cert, doctor, profile, patient, patientProfile } = source;
  if (cert.country_code !== 'AR' || !['MN', 'MP'].includes(String(doctor.license_type))) {
    throw new Error('certificate_argentina_only');
  }
  if (cert.status !== 'draft') throw new Error('certificate_not_draft');
  if (doctor.active !== true || profile.active !== true || profile.deleted_at !== null ||
      profile.role !== 'doctor' || !['valid', 'exempt'].includes(String(profile.sss_validation_status ?? ''))) {
    throw new Error('certificate_doctor_not_validated');
  }
  if (isDemoCredentialValue(doctor.refeps_id as string | null | undefined)) {
    throw new Error('certificate_demo_refeps_not_allowed');
  }
  if (!name(profile) || !String(doctor.license_number ?? '').trim() ||
      !name(patientProfile) || !String(patient.dni ?? '').trim()) {
    throw new Error('certificate_identity_incomplete');
  }
  if (!(doctor.signature_image_url || doctor.signature_url) ||
      !(doctor.stamp_image_url || doctor.stamp_url)) {
    throw new Error('certificate_signature_and_stamp_required');
  }
  const start = String(cert.start_date);
  const days = Number(cert.days_of_rest);
  const hours = Number(cert.rest_hours ?? 0);
  const parsed = new Date(`${start}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== start || !Number.isInteger(days) || days < 0 || days > 365 ||
      !Number.isInteger(hours) || hours < 0 || hours > 8760 ||
      (days > 0 && hours > 0) || ((days === 0 || hours > 0) && cert.end_date !== null)) {
    throw new Error('certificate_period_invalid');
  }
  if ((days > 0 || hours > 0) && !String(cert.diagnosis ?? '').trim()) {
    throw new Error('certificate_period_or_diagnosis_invalid');
  }
  if (days > 0) {
    const end = new Date(`${start}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + days - 1);
    if (end.toISOString().slice(0, 10) !== cert.end_date) {
      throw new Error('certificate_period_or_diagnosis_invalid');
    }
  }
}

export async function issueElectronicCertificate(
  admin: SupabaseClient, source: ElectronicCertificateSource, userId: string,
  storageOrigin: string,
): Promise<Row> {
  assertElectronicCertificateEligible(source);
  const { certificate: cert, doctor, profile, patient, patientProfile } = source;
  if (doctor.user_id !== userId) throw new Error('certificate_not_owned');
  if (!await hasOfficialLicenseEvidence(admin, String(doctor.id))) {
    throw new Error('OFFICIAL_LICENSE_VERIFICATION_REQUIRED');
  }
  let careModality: string | null = null;
  if (cert.appointment_id) {
    const { data, error } = await admin.from('appointments').select('id,type')
      .eq('id', cert.appointment_id).eq('doctor_id', doctor.id)
      .eq('patient_id', cert.patient_id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('certificate_appointment_mismatch');
    careModality = formatCertificateCareModality(data.type);
  }
  const loadAsset = async (type: 'signature' | 'stamp'): Promise<Uint8Array> => {
    const value = doctor[`${type}_image_url`] || doctor[`${type}_url`];
    const origin = storageOrigin || resolvePublicSupabaseEnv().publicSupabaseUrl;
    const path = resolveOwnedDoctorAssetPath(String(value), origin, userId, String(doctor.id), type);
    const { data, error } = await admin.storage.from('medical-documents').download(path);
    if (error || !data) throw new Error('certificate_asset_unavailable');
    const bytes = new Uint8Array(await data.arrayBuffer());
    assertCertificateImage(bytes);
    return bytes;
  };
  const [signature, stamp] = await Promise.all([loadAsset('signature'), loadAsset('stamp')]);
  const confirmedAt = new Date().toISOString();
  const doctorQa = classifyAccountQa({
    isQaFlag: typeof profile.is_qa === 'boolean' ? profile.is_qa : null,
    qaMarkedAt: typeof profile.qa_marked_at === 'string' ? profile.qa_marked_at : null,
    email: typeof profile.email === 'string' ? profile.email : null,
    refepsId: typeof doctor.refeps_id === 'string' ? doctor.refeps_id : null,
    licenseNumber: typeof doctor.license_number === 'string' ? doctor.license_number : null,
  });
  const patientQa = classifyAccountQa({
    isQaFlag: typeof patientProfile.is_qa === 'boolean' ? patientProfile.is_qa : null,
    qaMarkedAt: typeof patientProfile.qa_marked_at === 'string' ? patientProfile.qa_marked_at : null,
    email: typeof patientProfile.email === 'string' ? patientProfile.email : null,
  });
  const pdf = generateMedicalCertificatePdf({
    reference: String(cert.cuir), type: String(cert.certificate_type),
    patientName: name(patientProfile), patientDni: String(patient.dni),
    doctorName: name(profile), doctorLicense: String(doctor.license_number),
    jurisdiction: String(doctor.enrollment_jurisdiction ?? ''),
    refeps: doctor.refeps_id ? String(doctor.refeps_id) : null,
    specialty: doctor.specialty ? String(doctor.specialty) : null,
    professionalAddress: doctor.professional_address ? String(doctor.professional_address) : null,
    careModality,
    diagnosis: cert.diagnosis as string | null, hideDiagnosis: cert.hide_diagnosis === true,
    treatment: cert.treatment as string | null, observations: cert.observations as string | null,
    daysOfRest: Number(cert.days_of_rest), startDate: String(cert.start_date),
    restHours: Number(cert.rest_hours ?? 0),
    endDate: cert.end_date as string | null, createdAt: String(cert.created_at),
    electronicSignature: { signature, stamp, confirmedAt },
    isQaDocument: doctorQa.isQa || patientQa.isQa,
  }, 'electronic');
  const hash = await certificateSha256(pdf);
  const path = `certificates/electronic/${cert.id}/${hash}.pdf`;
  const { error: uploadError } = await admin.storage.from('medical-documents')
    .upload(path, pdf, { contentType: 'application/pdf', upsert: false });
  if (uploadError) throw new Error('certificate_pdf_storage_failed');
  const { data, error } = await admin.rpc('issue_electronic_medical_certificate', {
    p_certificate_id: cert.id, p_actor_user_id: userId,
    p_expected_certificate: cert, p_expected_doctor: doctor,
    p_expected_profile: profile, p_expected_patient: patient,
    p_expected_patient_profile: patientProfile, p_snapshot_hash: source.snapshotHash,
    p_pdf_hash: hash, p_signature_hash: await certificateSha256(signature),
    p_stamp_hash: await certificateSha256(stamp), p_confirmed_at: confirmedAt,
  });
  // Never remove an uploaded file on an ambiguous response: a committed issuance
  // may already reference it. A retry reloads the issued record instead.
  if (error?.message === 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED') throw new Error(error.message);
  if (error || !data) throw new Error('certificate_changed_or_issuance_failed');
  return data as Row;
}
