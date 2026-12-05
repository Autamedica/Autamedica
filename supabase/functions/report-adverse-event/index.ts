import {
  getCorsHeaders,
  jsonResponse,
  requireAuth,
} from '../_shared/auth-helpers.ts';
import { captureEdgeException, initEdgeSentry, withEdgeSentry } from '../_shared/sentry.ts';

type AdrSeverity = 'mild' | 'moderate' | 'severe';

function textValue(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const valueTrimmed = value.trim();
  return valueTrimmed.length > 0 && valueTrimmed.length <= maxLength ? valueTrimmed : null;
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function severityValue(value: unknown): AdrSeverity | null {
  return value === 'mild' || value === 'moderate' || value === 'severe' ? value : null;
}

initEdgeSentry('report-adverse-event');

Deno.serve(withEdgeSentry('report-adverse-event', async (req) => {
  const cors = getCorsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405, cors);
  }

  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (contentLength > 16_384) {
    return jsonResponse({ error: 'Payload too large', code: 'PAYLOAD_TOO_LARGE' }, 413, cors);
  }

  try {
    const { user, serviceClient } = await requireAuth(req, cors);
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return jsonResponse({ error: 'Invalid JSON payload', code: 'VALIDATION_ERROR' }, 400, cors);
    }

    const suspectedDrug = textValue(body.suspectedDrug, 160);
    const onsetDate = body.onsetDate;
    const severity = severityValue(body.severity);
    const symptomDescription = textValue(body.symptomsDescription, 3_000);
    if (!suspectedDrug || !validDate(onsetDate) || !severity || !symptomDescription) {
      return jsonResponse({
        error: 'suspectedDrug, onsetDate (YYYY-MM-DD), severity and symptomsDescription are required',
        code: 'VALIDATION_ERROR',
      }, 400, cors);
    }

    // The client cannot select patient_id or reported_by. Resolve the single active
    // patient profile from the verified JWT subject before using the service role.
    const { data: patient, error: patientError } = await serviceClient
      .from('patients')
      .select('id')
      .eq('user_id', user.id)
      .eq('active', true)
      .maybeSingle();

    if (patientError) throw patientError;
    if (!patient?.id) {
      return jsonResponse({ error: 'Active patient profile not found', code: 'PATIENT_NOT_FOUND' }, 404, cors);
    }

    const { data: inserted, error: insertError } = await serviceClient
      .from('adverse_drug_reactions')
      .insert({
        patient_id: patient.id,
        reported_by: 'patient',
        onset_date: onsetDate,
        suspected_drug: suspectedDrug,
        symptoms: [{
          label: symptomDescription,
          onsetDate,
          intensity: severity,
        }],
        severity,
        narrative: symptomDescription,
        status: 'submitted',
      })
      .select('id,status')
      .single();

    if (insertError || !inserted) throw insertError ?? new Error('ADR insert returned no row');

    return jsonResponse({
      ok: true,
      reportId: inserted.id,
      status: inserted.status,
      message: 'Report submitted for clinical review; no causality assessment has been made.',
    }, 201, cors);
  } catch (error) {
    if (error instanceof Response) return error;
    await captureEdgeException(error, {
      layer: 'data-platform',
      surface: 'supabase-edge:report-adverse-event',
      owner: 'Clinical Ops',
    });
    return jsonResponse({ error: 'Unable to submit adverse event report', code: 'ADR_SUBMIT_FAILED' }, 500, cors);
  }
}));
