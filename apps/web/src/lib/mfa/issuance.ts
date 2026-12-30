// A scope identifies a single document/action. For requests without a draft
// ID use the SHA-256 of the exact UTF-8 POST body, never clinical data.
export const issueScopePattern = /^(?:(?:recovery|firmar|order):[a-f0-9-]{36}|(?:certificate|order_update):[a-f0-9-]{36}:[a-f0-9]{64}|(?:order_create|edge_order|external_launch|external_issue):[a-f0-9]{64})$/

// Memed shares token and event endpoints with certificates and medical orders.
export function isExternalPrescription(payload: Record<string, unknown>, event: boolean): boolean {
  return typeof payload?.patientId === 'string'
    && payload.certificateId === undefined && payload.medicalOrderId === undefined
    && (!event || payload.action === 'issued')
}

export async function bodyDigest(body: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
