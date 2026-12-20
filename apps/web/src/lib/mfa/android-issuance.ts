import { verifyAuthenticationResponse, type AuthenticationResponseJSON } from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import { z } from 'zod'
import { relyingParty, type CeremonyStore } from './ceremony'
import { issueScopePattern } from './issuance'

// SHA-256 of the Play and release certificates for com.autamedica.android.
// Check the signed clientDataJSON origin, never an HTTP assertion of app identity.
export const androidOrigins = [
  'android:apk-key-hash:394yvfSclgnnYPSNhOhQ6VMIIeYM9A2H26sRxhvS-jk',
  'android:apk-key-hash:1JzTh2CerXVJCWHUFMB4LQfgMqxXh5QXbH9RXFy3Qk4',
]

const input = z.object({ action: z.literal('verifyAndroid'), id: z.string().uuid(), credential: z.unknown() })

// Reuse the web begin/passkey challenge. Only the server-stored document
// scope can select this verifier. Enrollment and admin login remain web-only.
export async function verifyAndroidIssue(body: unknown, origin: string, store: CeremonyStore) {
  const parsed = input.safeParse(body)
  const denied = { error: 'denied' }
  const rpID = relyingParty(origin)
  if (!parsed.success || rpID !== 'autamedica.com') return denied
  const { id, credential } = parsed.data
  const claim = await store('claim', { id })
  if (claim.error) return { error: claim.error }
  const fail = async () => {
    await store('fail', { id })
    return denied
  }
  const { material, passkey } = claim
  const scope = material && 'scope' in material ? material.scope : null
  const response = credential as AuthenticationResponseJSON
  if (claim.op !== 'passkey' || material?.origin !== origin || !material.challenge ||
    typeof scope !== 'string' || !issueScopePattern.test(scope) ||
    !/^(edge_prescription|edge_order|certificate):/.test(scope) ||
    !passkey?.id || response?.id !== passkey.id) return fail()
  let counter: number
  try {
    const assertion = await verifyAuthenticationResponse({
      response, expectedChallenge: material.challenge, expectedRPID: rpID,
      expectedOrigin: androidOrigins, requireUserVerification: true,
      credential: { ...passkey, publicKey: isoBase64URL.toBuffer(passkey.publicKey) },
    })
    if (!assertion.verified) return fail()
    counter = assertion.authenticationInfo.newCounter
  } catch {
    return fail()
  }
  const result = await store('finish', { id, counter })
  return result.ok && result.proof ? { ok: true, proof: result.proof } : denied
}
