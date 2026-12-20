// A scope identifies a single document/action. For requests without a draft
// ID use the SHA-256 of the exact UTF-8 POST body, never clinical data.
export const issueScopePattern = /^(?:(?:prescription|recovery|firmar|order):[a-f0-9-]{36}|(?:certificate|order_update):[a-f0-9-]{36}:[a-f0-9]{64}|(?:order_create|edge_order|edge_prescription|external_launch|external_issue):[a-f0-9]{64})$/

export async function bodyDigest(body: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
