const PARTNER_CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/;
const QR_TOKEN_PATTERN = /^[0-9a-f]{64}$/i;

export interface PharmacyQrAttribution {
  referralCode: string | null;
  qrToken: string | null;
}

/** The QR query value is a 256-bit opaque bearer token, never a source label. */
export function parsePharmacyQrAttribution(searchParams: URLSearchParams): PharmacyQrAttribution {
  const rawPartner = searchParams.get('ref');
  // Legacy qr_source labels are treated as malformed QR credentials, never as direct access.
  const rawToken = searchParams.get('qr') ?? searchParams.get('qr_source');
  const referralCode = rawPartner?.trim().toUpperCase() ?? null;
  const qrToken = rawToken?.trim() ?? null;

  return {
    referralCode: referralCode && PARTNER_CODE_PATTERN.test(referralCode) ? referralCode : null,
    qrToken: qrToken ? (QR_TOKEN_PATTERN.test(qrToken) ? qrToken.toLowerCase() : qrToken) : null,
  };
}
