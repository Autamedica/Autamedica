export interface WebBrCertificateMemedEventInput {
  action: 'issued' | 'deleted';
  patientId: string;
  prescriptionId: string;
  dispatchRequestId?: string;
}

export interface WebBrCertificateMemedConfirmation {
  prescriptionId: string;
  deliveryUrl: string | null;
  accessCode: string | null;
}

/**
 * Determines whether the Web certificate modal should offer the qualified
 * Memed Brazil signature/issuance action. Only Brazilian drafts may launch
 * Memed; internal drafts stay `status === 'draft'` until Memed confirms.
 */
export function shouldShowWebBrMemedAction(
  certificate: { status: string; country_code?: string } | null,
  countryCode: 'AR' | 'BR',
): boolean {
  if (!certificate) return false;
  const resolvedCountry = certificate.country_code ?? countryCode;
  return resolvedCountry === 'BR' && certificate.status === 'draft';
}

export function buildCertificateCreatePayload(input: {
  patientId: string;
  appointmentId?: string;
  dispatchRequestId?: string;
  certificateType: string;
  daysOfRest: number;
  startDate: string;
  endDate: string | null;
  diagnosis: string;
  treatment: string;
  hideDiagnosis: boolean;
  cid10Code: string;
  cidPatientRequested: boolean;
  observations: string;
  countryCode: 'AR' | 'BR';
}): Record<string, unknown> {
  const trimmedCid = input.cid10Code.trim().toUpperCase();
  return {
    patient_id: input.patientId,
    ...(input.appointmentId ? { appointment_id: input.appointmentId } : {}),
    ...(input.dispatchRequestId ? { dispatch_request_id: input.dispatchRequestId } : {}),
    certificate_type: input.certificateType,
    days_of_rest: input.daysOfRest,
    start_date: input.startDate,
    end_date: input.endDate,
    diagnosis: input.diagnosis.trim() || null,
    treatment: input.treatment.trim() || null,
    hide_diagnosis: input.countryCode === 'BR' ? true : input.hideDiagnosis,
    cid10_code: input.countryCode === 'BR' ? trimmedCid || null : null,
    cid_requested_by_patient:
      input.countryCode === 'BR' && Boolean(trimmedCid) && input.cidPatientRequested,
    observations: input.observations.trim() || null,
    country_code: input.countryCode,
  };
}

/**
 * Syncs a real Memed issuance or deletion event with the existing
 * `/api/doctors/prescriptions/memed-event` endpoint without mutating or
 * falsely marking the internal watermarked draft as locally signed.
 */
export async function syncWebBrCertificateMemedEvent(
  fetchImpl: typeof fetch,
  input: WebBrCertificateMemedEventInput,
): Promise<WebBrCertificateMemedConfirmation> {
  const response = await fetchImpl('/api/doctors/prescriptions/memed-event', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: input.action,
      patientId: input.patientId,
      prescriptionId: input.prescriptionId,
      ...(input.dispatchRequestId ? { requestId: input.dispatchRequestId } : {}),
    }),
  });

  const envelope = (await response.json().catch(() => null)) as {
    success?: boolean;
    error?: { message?: string };
    data?: {
      digitalLinkUrl?: string | null;
      fullDocumentUrl?: string | null;
      digitalUnlockCode?: string | null;
    };
  } | null;

  if (!response.ok || envelope?.success !== true) {
    throw new Error(
      envelope?.error?.message || 'Não foi possível confirmar o evento do atestado na Memed.',
    );
  }

  return {
    prescriptionId: input.prescriptionId,
    deliveryUrl: envelope.data?.fullDocumentUrl ?? envelope.data?.digitalLinkUrl ?? null,
    accessCode: envelope.data?.digitalUnlockCode ?? null,
  };
}
