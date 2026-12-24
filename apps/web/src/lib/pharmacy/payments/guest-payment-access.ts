import type { SupabaseClient } from '@supabase/supabase-js'
import { verifyGuestToken } from '@/lib/calls/lib/guest-token'
import { resolveGuestSecret } from '@/lib/runtime-env'

const REQUEST_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function hasSecureGuestPaymentSecret(runtimeEnv?: Record<string, unknown> | null): boolean {
  return resolveGuestSecret(runtimeEnv) !== undefined
}

export interface AuthorizedPharmacyPaymentRequest {
  id: string
  cloudflare_room_id: string
  care_country: string
  tier_requested: string
  status: string
  payment_funding_source?: string | null
  credit_id?: string | null
  patient_id?: string | null
  requested_by_user_id?: string | null
  authenticatedOwner?: boolean
}

/**
 * Only a cryptographically valid, room-bound token returned during pharmacy
 * intake OR an authenticated Supabase session matching requested_by_user_id
 * authorizes creating/viewing the payment for a particular request.
 * CPF/DNI and guessing a UUID can NEVER authorize access.
 */
export async function authorizePharmacyPaymentRequest(
  admin: SupabaseClient,
  requestId: unknown,
  guestToken: unknown,
  runtimeEnv?: Record<string, unknown> | null,
  authorizationHeader?: string | null,
): Promise<AuthorizedPharmacyPaymentRequest | null> {
  if (typeof requestId !== 'string' || !REQUEST_UUID.test(requestId)) return null

  const hasGuestTokenCandidate = guestToken != null &&
    !(typeof guestToken === 'string' && guestToken.trim() === '')

  if (hasGuestTokenCandidate) {
    if (typeof guestToken !== 'string' || guestToken.length < 20 || guestToken.length > 4096) {
      return null
    }
    const secret = resolveGuestSecret(runtimeEnv)
    if (!secret) return null
    const guest = await verifyGuestToken(guestToken, secret)
    if (guest?.callId !== requestId) return null

    const { data, error } = await admin.from('pharmacy_dispatch_requests')
      .select('id,cloudflare_room_id,care_country,tier_requested,status,payment_funding_source,credit_id,patient_id,requested_by_user_id')
      .eq('id', requestId).maybeSingle()
    if (error) throw error
    if (guest.roomId !== data?.cloudflare_room_id) return null
    return { ...(data as AuthorizedPharmacyPaymentRequest), authenticatedOwner: false }
  }

  const bearerMatch = typeof authorizationHeader === 'string'
    ? /^Bearer\s+([A-Za-z0-9._-]+)$/i.exec(authorizationHeader.trim())
    : null
  if (!bearerMatch) return null

  const { data: identity, error: identityError } = await admin.auth.getUser(bearerMatch[1])
  if (identityError || !identity?.user?.id) return null

  const { data, error } = await admin.from('pharmacy_dispatch_requests')
    .select('id,cloudflare_room_id,care_country,tier_requested,status,requested_by_user_id,payment_funding_source,credit_id,patient_id')
    .eq('id', requestId).maybeSingle()
  if (error) throw error
  if (!data) return null
  if (data.requested_by_user_id !== identity.user.id) return null

  return {
    id: data.id,
    cloudflare_room_id: data.cloudflare_room_id,
    care_country: data.care_country,
    tier_requested: data.tier_requested,
    status: data.status,
    payment_funding_source: data.payment_funding_source ?? null,
    credit_id: data.credit_id ?? null,
    patient_id: data.patient_id ?? null,
    requested_by_user_id: data.requested_by_user_id ?? null,
    authenticatedOwner: true,
  } as AuthorizedPharmacyPaymentRequest
}
