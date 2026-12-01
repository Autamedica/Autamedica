import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { badRequest, forbidden, internalError, jsonOk } from '@/lib/api-helpers';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { createAstroAdminClient } from '@/lib/supabase';

type PatientSearchRow = {
  patient_id: string;
  full_name: string | null;
  dni: string | null;
  birth_date: string | null;
  avatar_url: string | null;
  contact: string | null;
  coverage_name: string | null;
  care_country: string | null;
};

type PrivateIdentityRow = {
  patient_id: string | null;
  full_name: string | null;
  document_number: string | null;
  birth_date: string | null;
  phone: string | null;
  email: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 50;
const MIN_SEARCH_LENGTH = 3;
const MAX_SEARCH_LENGTH = 100;

function doctorCareCountry(doctor: {
  license_type?: string | null;
  care_country?: string | null;
  uf_brazil?: string | null;
}): 'AR' | 'BR' | null {
  const license = doctor.license_type?.trim().toUpperCase();
  const configured = doctor.care_country?.trim().toUpperCase() || null;
  if (configured !== null && configured !== 'AR' && configured !== 'BR') return null;
  if (license === 'CRM') {
    if (configured !== null && configured !== 'BR') return null;
    return doctor.uf_brazil?.trim() ? 'BR' : null;
  }
  if (license === 'MN' || license === 'MP') {
    if (configured !== null && configured !== 'AR') return null;
    return 'AR';
  }
  return null;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const url = new URL(request.url);
  const query = (url.searchParams.get('q') ?? '').trim().replace(/\\s+/g, ' ');
  const cursor = url.searchParams.get('cursor');
  const patientId = url.searchParams.get('patientId');
  const rawPageSize = url.searchParams.get('pageSize');
  const pageSize = rawPageSize === null ? DEFAULT_PAGE_SIZE : Number(rawPageSize);

  if (query.length > MAX_SEARCH_LENGTH) return badRequest('search_query_too_long');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return badRequest('page_size_must_be_between_1_and_50');
  }
  if (cursor && !UUID_PATTERN.test(cursor)) return badRequest('invalid_patient_cursor');
  if (patientId && !UUID_PATTERN.test(patientId)) return badRequest('invalid_patient_id');

  // Avoid executing unindexable one- or two-character substring searches.
  if (query.length > 0 && query.length < MIN_SEARCH_LENGTH && !patientId) {
    return jsonOk({
      patients: [],
      nextCursor: null,
      hasMore: false,
      pageSize,
      minQueryLength: MIN_SEARCH_LENGTH,
    });
  }

  try {
    const admin = createAstroAdminClient(locals?.runtime?.env);
    const { data: doctor, error: doctorError } = await admin
      .from('doctors')
      .select('id, active, license_type, care_country, uf_brazil')
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (doctorError) return internalError('doctor_profile_lookup_failed');
    if (!doctor?.id || doctor.active !== true) return forbidden('doctor_profile_required');

    const careCountry = doctorCareCountry(doctor);
    if (!careCountry) return forbidden('doctor_clinical_jurisdiction_invalid');

    const privateIdentityPatientIds = new Set<string>();
    const pattern = query ? `%${escapeLikePattern(query)}%` : null;

    // This PII table intentionally remains service-role-only. Scope every read
    // to the authenticated doctor's own private records and the doctor's country.
    if (pattern && !patientId) {
      const [nameMatches, documentMatches] = await Promise.all([
        admin
          .from('patient_private_identities')
          .select('patient_id')
          .eq('doctor_id', doctor.id)
          .eq('care_country', careCountry)
          .ilike('full_name', pattern)
          .not('patient_id', 'is', null)
          .limit(200),
        admin
          .from('patient_private_identities')
          .select('patient_id')
          .eq('doctor_id', doctor.id)
          .eq('care_country', careCountry)
          .ilike('document_number', pattern)
          .not('patient_id', 'is', null)
          .limit(200),
      ]);

      if (nameMatches.error || documentMatches.error) {
        return internalError('private_patient_search_failed');
      }
      for (const row of [...(nameMatches.data ?? []), ...(documentMatches.data ?? [])]) {
        if (row.patient_id) privateIdentityPatientIds.add(row.patient_id);
      }
    }

    // auth.supabase is the verified JWT/cookie-bound client returned by withAuthRole.
    // The RPC is SECURITY INVOKER and independently resolves auth.uid(); no
    // doctor ID supplied by Android participates in authorization.
    const userDb = auth.supabase as unknown as SupabaseClient;
    const { data: rawRows, error: searchError } = await userDb.rpc('search_doctor_eligible_patients', {
      p_query: query || null,
      p_after_id: patientId ? null : cursor || null,
      p_limit: pageSize + 1,
      p_private_patient_ids: Array.from(privateIdentityPatientIds),
      p_patient_id: patientId || null,
    });

    if (searchError) return internalError('eligible_patient_search_failed');

    const rows = (rawRows ?? []) as PatientSearchRow[];
    const hasMore = rows.length > pageSize;
    const pageRows = rows.slice(0, pageSize);
    const patientIds = pageRows.map((row) => row.patient_id);

    let privateIdentityByPatient = new Map<string, PrivateIdentityRow>();
    if (patientIds.length > 0) {
      const { data: privateRows, error: privateError } = await admin
        .from('patient_private_identities')
        .select('patient_id, full_name, document_number, birth_date, phone, email')
        .eq('doctor_id', doctor.id)
        .eq('care_country', careCountry)
        .in('patient_id', patientIds)
        .order('updated_at', { ascending: false })
        .limit(MAX_PAGE_SIZE * 2);

      if (privateError) return internalError('private_patient_enrichment_failed');
      privateIdentityByPatient = new Map<string, PrivateIdentityRow>();
      for (const row of (privateRows ?? []) as PrivateIdentityRow[]) {
        if (row.patient_id && !privateIdentityByPatient.has(row.patient_id)) {
          privateIdentityByPatient.set(row.patient_id, row);
        }
      }
    }

    const patients = pageRows.map((row) => {
      const privateIdentity = privateIdentityByPatient.get(row.patient_id);
      return {
        patientId: row.patient_id,
        fullName: privateIdentity?.full_name?.trim() || row.full_name || '',
        dni: privateIdentity?.document_number || row.dni || null,
        birthDate: privateIdentity?.birth_date || row.birth_date || null,
        avatarUrl: row.avatar_url || null,
        contact: privateIdentity?.phone || privateIdentity?.email || row.contact || null,
        coverageName: row.coverage_name || null,
      };
    });

    return jsonOk({
      patients,
      nextCursor: hasMore ? pageRows[pageRows.length - 1]?.patient_id ?? null : null,
      hasMore,
      pageSize,
      minQueryLength: MIN_SEARCH_LENGTH,
    });
  } catch {
    return internalError('eligible_patient_search_failed');
  }
};
