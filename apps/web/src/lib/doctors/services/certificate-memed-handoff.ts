export interface WebBrCertificateMemedEventInput {
  action: 'issued' | 'deleted';
  patientId: string;
  prescriptionId: string;
  certificateId?: string;
  medicalOrderId?: string;
  dispatchRequestId?: string;
}

export interface WebBrCertificateMemedConfirmation {
  prescriptionId: string;
  atestadoDetected: boolean;
  issuanceState: 'recorded_pending_signature_and_delivery' | 'provider_signed' | 'patient_delivery_enabled';
  providerReportedSigned: boolean;
  pdfAvailable: boolean;
  confirmed: boolean;
  patientDeliveryEligible: boolean;
  deliveryUrl: string | null;
  accessCode: string | null;
}

export interface MemedAtestadoRow {
  id: string;
  doctor_id: string;
  patient_id: string;
  memed_id: string;
  status?: string | null;
  provider_data?: unknown;
  digital_link_data?: unknown;
  pdf_signature_verified?: boolean | null;
  created_at: string;
  linked_certificate?: {
    id: string; cuir: string | null; certificate_type: string; days_of_rest: number;
    rest_hours?: number | null; start_date: string; end_date: string | null;
    diagnosis: string | null; hide_diagnosis: boolean; observations: string | null;
    treatment?: string | null; cid10_code?: string | null; cid_requested_by_patient?: boolean;
  } | null;
}

export interface ProjectedMemedAtestadoItem {
  id: string;
  source: 'memed';
  memed_id: string;
  doctor_id: string;
  patient_id: string;
  certificate_type: string;
  country_code: 'BR';
  status: 'recorded_pending_signature_and_delivery' | 'provider_signed' | 'patient_delivery_enabled';
  provider_reported_signed: boolean;
  signature_verified: boolean;
  cuir: string | null;
  days_of_rest: number;
  rest_hours: number;
  start_date: string;
  end_date: string | null;
  diagnosis: string | null;
  hide_diagnosis: boolean;
  observations: string;
  signed_pdf_url: string | null;
  memed_unlock_code: string | null;
  qr_code_content: string | null;
  created_at: string;
  patientName: string;
  patientDni: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeMemedHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'memed.com.br' && !host.endsWith('.memed.com.br')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isMemedAtestadoRow(row: MemedAtestadoRow): boolean {
  if (row.status === 'deleted') return false;
  const providerData = asRecord(row.provider_data);
  return providerData.document_type === 'atestado' || providerData.has_atestado === true;
}

/**
 * Projects verified Memed atestado rows into Web certificate history items
 * without ever misrepresenting provider attestation as local cryptographic verification.
 */
export function projectMemedAtestadosToCertificateHistory(
  rows: ReadonlyArray<MemedAtestadoRow>,
  patientMap: Record<string, { fullName: string; dni: string }>,
): ProjectedMemedAtestadoItem[] {
  return rows.filter(isMemedAtestadoRow).map((row) => {
    const providerData = asRecord(row.provider_data);
    const linkData = asRecord(row.digital_link_data);
  const providerReportedSigned =
      providerData.provider_reported_signed === true ||
      providerData.signature_status === 'provider_reported_signed';
    const pdfUrl =
      safeMemedHttpsUrl(linkData.pdf_url) ??
      safeMemedHttpsUrl(linkData.document_url) ??
      safeMemedHttpsUrl(linkData.url) ??
      safeMemedHttpsUrl(linkData.link);
    const unlockCode =
      typeof linkData.unlock_code === 'string' && linkData.unlock_code.trim()
        ? linkData.unlock_code.trim()
        : null;
    const qrCodeContent =
      typeof linkData.qr_code_content === 'string' && linkData.qr_code_content.trim()
        ? linkData.qr_code_content.trim()
        : typeof linkData.qr_code === 'string' && linkData.qr_code.trim()
          ? linkData.qr_code.trim()
          : null;
    const draft = row.linked_certificate;
    const patientDeliveryEligible = providerReportedSigned && Boolean(pdfUrl);
    const label =
      typeof providerData.medication_name === 'string' && providerData.medication_name.trim()
        ? providerData.medication_name.trim()
        : 'Atestado médico digital (ICP-Brasil)';

    return {
      id: draft?.id ?? `memed:${row.memed_id}`,
      source: 'memed',
      memed_id: row.memed_id,
      doctor_id: row.doctor_id,
      patient_id: row.patient_id,
      certificate_type: draft?.certificate_type ?? 'otro',
      country_code: 'BR',
      status: patientDeliveryEligible ? 'patient_delivery_enabled'
        : providerReportedSigned ? 'provider_signed' : 'recorded_pending_signature_and_delivery',
      provider_reported_signed: providerReportedSigned,
      signature_verified: row.pdf_signature_verified === true,
      cuir: draft?.cuir ?? null,
      days_of_rest: draft?.days_of_rest ?? 0,
      rest_hours: draft?.rest_hours ?? 0,
      start_date: draft?.start_date ?? '',
      end_date: draft?.end_date ?? null,
      diagnosis: draft?.diagnosis ?? null,
      hide_diagnosis: draft?.hide_diagnosis ?? true,
      observations: draft?.observations ?? label,
      signed_pdf_url: patientDeliveryEligible ? pdfUrl : null,
      memed_unlock_code: patientDeliveryEligible ? unlockCode : null,
      qr_code_content: patientDeliveryEligible ? qrCodeContent : null,
      created_at: row.created_at,
      patientName: patientMap[row.patient_id]?.fullName ?? 'Paciente',
      patientDni: patientMap[row.patient_id]?.dni ?? '',
    };
  });
}

export function mergeCertificateHistoryWithMemedAtestados<
  T extends { created_at: string },
>(certificates: ReadonlyArray<T>, memedAtestados: ReadonlyArray<ProjectedMemedAtestadoItem>): Array<T | ProjectedMemedAtestadoItem> {
  return [...certificates, ...memedAtestados].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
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
      ...(input.certificateId ? { certificateId: input.certificateId } : {}),
      ...(input.medicalOrderId ? { medicalOrderId: input.medicalOrderId } : {}),
    }),
  });

  const envelope = (await response.json().catch(() => null)) as {
    success?: boolean;
    error?: { message?: string };
    data?: {
      digitalLinkUrl?: string | null;
      fullDocumentUrl?: string | null;
      digitalUnlockCode?: string | null;
      issuanceState?: WebBrCertificateMemedConfirmation['issuanceState'];
      providerReportedSigned?: boolean;
      patientDeliveryEligible?: boolean;
      hasAtestado?: boolean;
    };
  } | null;

  if (!response.ok || envelope?.success !== true) {
    throw new Error(
      envelope?.error?.message || 'Não foi possível confirmar o evento do atestado digital.',
    );
  }

  const atestadoDetected = envelope.data?.hasAtestado === true;
  const providerReportedSigned = envelope.data?.providerReportedSigned === true;
  const patientDeliveryEligible = envelope.data?.patientDeliveryEligible === true;
  const pdfAvailable = patientDeliveryEligible && Boolean(envelope.data?.fullDocumentUrl);
  const confirmed = atestadoDetected && providerReportedSigned && pdfAvailable;
  return {
    prescriptionId: input.prescriptionId,
    atestadoDetected,
    issuanceState: patientDeliveryEligible ? 'patient_delivery_enabled'
      : providerReportedSigned ? 'provider_signed' : 'recorded_pending_signature_and_delivery',
    providerReportedSigned,
    patientDeliveryEligible,
    pdfAvailable,
    confirmed,
    deliveryUrl: confirmed ? envelope.data?.fullDocumentUrl ?? null : null,
    accessCode: confirmed ? envelope.data?.digitalUnlockCode ?? null : null,
  };
}
