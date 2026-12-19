import type { APIRoute } from 'astro';
import { badRequest, internalError, notFound } from '@/lib/api-helpers';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { resolvePatientContext } from '@/lib/patients/api/patient-context';
import { PDF_COLUMNS, prescriptionPdfResponse } from '@/lib/prescriptions/prescription-integrity';
import { createAstroAdminClient } from '@/lib/supabase';

export { supportsSignedPrescriptionDownload } from '@/lib/prescriptions/prescription-integrity';

/** Android patients also use this URL. Resolve the actor before querying the document. */
export const GET: APIRoute = async ({ request, params, locals }) => {
  const id = params.id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return badRequest('invalid_prescription_id');
  try {
    const patient = await resolvePatientContext(request, locals);
    const admin = createAstroAdminClient(locals.runtime?.env);
    let owner: 'doctor_id' | 'patient_id';
    let ownerId: string;
    let country: string;
    if (patient) {
      if (!patient.careCountry) return notFound();
      owner = 'patient_id';
      ownerId = patient.patientId;
      country = patient.careCountry;
    } else {
      const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
      if (!isAuthed(auth)) return auth;
      const { data: doctor, error } = await admin.from('doctors')
        .select('id,care_country').eq('user_id', auth.user.id).eq('active', true).maybeSingle();
      if (error) return internalError();
      if (!doctor?.care_country) return notFound();
      owner = 'doctor_id';
      ownerId = doctor.id;
      country = doctor.care_country;
    }
    const { data: rx, error } = await admin.from('prescriptions').select(PDF_COLUMNS)
      .eq('id', id).eq(owner, ownerId).eq('country_code', country).maybeSingle();
    if (error) return internalError();
    if (!rx || rx[owner] !== ownerId || rx.country_code !== country) return notFound();
    return await prescriptionPdfResponse(admin, rx, request);
  } catch {
    return internalError('prescription_pdf_failed');
  }
};
