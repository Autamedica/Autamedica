const QR_TOKEN_PATTERN = /^[0-9a-f]{64}$/i
const PARTNER_CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/

export const CANONICAL_SOLICITAR_URL = 'https://paciente.autamedica.com/farmacia/solicitar'

export type JordanCareCountry = 'AR' | 'BR'
export type PayoutRail = 'pix' | 'cbu' | 'alias' | 'bank_transfer'
export type PayoutVerificationMethod =
  | 'bank_microdeposit'
  | 'signed_payout_mandate'
  | 'provider_account_readback'

export interface CountryPayoutConfig {
  country: JordanCareCountry
  label: string
  currency: 'ARS' | 'BRL'
  rails: readonly { value: PayoutRail; label: string }[]
}

/** Country-scoped currency and payout rails enforced by DB constraints. */
export const PAYOUT_COUNTRY_CONFIG: Record<JordanCareCountry, CountryPayoutConfig> = {
  BR: {
    country: 'BR',
    label: 'Brasil (MLB)',
    currency: 'BRL',
    rails: [
      { value: 'pix', label: 'PIX (chave CPF/CNPJ/email/evp)' },
      { value: 'bank_transfer', label: 'Transferência bancária (TED/DOC)' },
    ],
  },
  AR: {
    country: 'AR',
    label: 'Argentina (MLA)',
    currency: 'ARS',
    rails: [
      { value: 'cbu', label: 'CBU / CVU' },
      { value: 'alias', label: 'Alias bancario' },
      { value: 'bank_transfer', label: 'Transferencia bancaria' },
    ],
  },
}

/** Build a canonical patient solicitation link matching parsePharmacyQrAttribution(). */
export function buildPharmacyQrSolicitudUrl(input: {
  token: string
  careCountry: JordanCareCountry
  partnerCode?: string | null
  baseUrl?: string
}): string {
  const token = input.token.trim().toLowerCase()
  if (!QR_TOKEN_PATTERN.test(token)) {
    throw new Error('invalid_qr_token_format')
  }
  if (input.careCountry !== 'AR' && input.careCountry !== 'BR') {
    throw new Error('invalid_care_country')
  }
  const url = new URL(input.baseUrl ?? CANONICAL_SOLICITAR_URL)
  url.searchParams.set('qr', token)

  const partner = input.partnerCode?.trim().toUpperCase() ?? ''
  if (partner) {
    if (!PARTNER_CODE_PATTERN.test(partner)) {
      throw new Error('invalid_partner_code')
    }
    url.searchParams.set('ref', partner)
  }

  url.searchParams.set('careCountry', input.careCountry)
  return url.toString()
}

/** Mask bank identifiers, tax IDs, and keys before exposing readback summaries in UI/API. */
export function maskSensitiveIdentifier(value: string | null | undefined, visibleTail = 4): string {
  const normalized = typeof value === 'string' ? value.trim() : ''
  if (!normalized) return '—'
  if (normalized.length <= visibleTail) {
    return '•'.repeat(Math.max(4, normalized.length))
  }
  const tail = normalized.slice(-visibleTail)
  return `••••${tail}`
}

/** Format minor-unit integers (cents/centavos) consistently across AR/BR admin views. */
export function formatMinorAmount(amountMinor: number | null | undefined, currency: string): string {
  if (typeof amountMinor !== 'number' || !Number.isFinite(amountMinor)) return '—'
  const normalized = currency.trim().toUpperCase()
  const locale = normalized === 'BRL' ? 'pt-BR' : 'es-AR'
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: normalized || 'BRL',
  }).format(amountMinor / 100)
}

/** Escape untrusted text before interpolating into standalone printable HTML documents. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Build a standalone printable stand-card HTML document containing QR SVG and escaped metadata. */
export function buildAcrylicQrPrintDocument(input: {
  pharmacyName: string
  label: string
  careCountry: JordanCareCountry
  partnerCode: string | null
  url: string
  svgMarkup: string
}): string {
  const safePharmacy = escapeHtml(input.pharmacyName)
  const safeLabel = escapeHtml(input.label)
  const safePartner = escapeHtml(input.partnerCode ? `Partner ${input.partnerCode}` : 'Acceso directo Farmacia Express')
  const safeUrl = escapeHtml(input.url)
  const countryLabel = input.careCountry === 'BR' ? 'Brasil · Atendimentos 24h' : 'Argentina · Guardia médica 24h'
  const headline = input.careCountry === 'BR' ? 'Consulte um médico agora pelo celular' : 'Consultá a un médico ahora desde tu celular'
  const sanitizedSvg = input.svgMarkup.trim().startsWith('<svg') ? input.svgMarkup : ''

  return `<!doctype html>
<html lang="${input.careCountry === 'BR' ? 'pt-BR' : 'es-AR'}">
<head>
  <meta charset="utf-8" />
  <title>QR Acrílico · ${safePharmacy} · ${safeLabel}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 32px; background: #f8fafc; color: #0f172a; }
    .card { max-width: 420px; margin: 0 auto; background: #fff; border: 2px solid #0f172a; border-radius: 20px; padding: 28px; text-align: center; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #0f172a; color: #fff; font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
    h1 { font-size: 20px; margin: 14px 0 6px; }
    .sub { font-size: 13px; color: #475569; margin: 0 0 18px; }
    .qr { width: 260px; height: 260px; margin: 0 auto 16px; }
    .qr svg { width: 100%; height: 100%; display: block; }
    .meta { font-size: 12px; color: #334155; border-top: 1px solid #e2e8f0; padding-top: 12px; margin-top: 12px; }
    .url { font-family: monospace; font-size: 10px; color: #64748b; word-break: break-all; margin-top: 8px; }
    @media print { body { background: #fff; padding: 0; } .card { border-width: 1px; } }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">${escapeHtml(countryLabel)}</span>
    <h1>${escapeHtml(headline)}</h1>
    <p class="sub">${safePharmacy} · ${safeLabel}</p>
    <div class="qr">${sanitizedSvg}</div>
    <div class="meta"><strong>${safePartner}</strong></div>
    <div class="url">${safeUrl}</div>
  </main>
</body>
</html>`
}
