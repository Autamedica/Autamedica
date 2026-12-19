import {
  generateRegistrationOptions, generateAuthenticationOptions, verifyRegistrationResponse,
  verifyAuthenticationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import { TOTP, Secret } from 'otpauth'
import QRCode from 'qrcode'
import { z } from 'zod'
import { issueScopePattern } from './issuance'

const inputs = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status') }),
  z.object({ action: z.literal('revoke'), target: z.string().uuid() }),
  z.object({ action: z.literal('recover'), code: z.string().max(80) }),
  z.object({ action: z.literal('begin'), op: z.enum(['register','setup','totp','passkey']),
    scope: z.string().regex(issueScopePattern).optional() }),
  z.object({ action: z.literal('verify'), id: z.string().uuid(), code: z.string().max(12).optional(),
    credential: z.unknown().optional() }),
])

type Key = { id: string; publicKey: string; counter: number }
type Result = {
  id?: string
  credentialId?: string
  proof?: string
  error?: string
  op?: string
  passkey?: Key
  material?: { seed?: string; challenge?: string; origin?: string; passkey?: Key }
  seed?: string
  ok?: boolean
  showCodes?: boolean
  verified?: boolean
  canEnroll?: boolean
  revoked?: boolean
  admin?: boolean
  totp?: boolean
}
export type CeremonyStore = (action: string, data?: Record<string, unknown>) => Promise<Result>

function hex(bytes: Uint8Array) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

async function digest(code: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))))
}

export function relyingParty(origin: string) {
  if (['https://autamedica.com','https://www.autamedica.com','https://doctor.autamedica.com',
    'https://admin.autamedica.com','https://paciente.autamedica.com',
    'https://doctors.autamedica.com','https://patients.autamedica.com'].includes(origin)) return 'autamedica.com'
  if (import.meta.env.DEV && /^http:\/\/localhost:\d+$/.test(origin)) return 'localhost'
  return null
}

export function totpStep(seed: string, code: string, timestamp = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null
  const delta = new TOTP({ secret: Secret.fromBase32(seed) }).validate({ token: code, timestamp, window: 1 })
  return delta === null ? null : Math.floor(timestamp / 30000) + delta
}

export async function ceremony(input: unknown, user: string, origin: string, store: CeremonyStore) {
  const rpID = relyingParty(origin)
  const parsed = inputs.safeParse(input)
  const denied = { error: 'denied' }
  if (!parsed.success || !rpID) return denied
  const body = parsed.data
  if (body.action === 'status') {
    const s = await store('status')
    if (s.error) return denied
    return { verified: s.verified, passkey: Boolean(s.passkey), totp: s.totp,
      canEnroll: s.canEnroll, revoked: s.revoked, admin: s.admin }
  }
  if (body.action === 'recover' || body.action === 'revoke') {
    const result = body.action === 'revoke'
      ? await store('revoke', { target: body.target })
      : await store('recover', { hash: await digest(body.code.trim().toLowerCase()) })
    return result.ok ? { ok: true } : { error: result.error ?? 'denied' }
  }
  const authOptions = () => generateAuthenticationOptions({ rpID, userVerification: 'required', timeout: 120000 })
  if (body.action === 'begin') {
    const { op, scope } = body
    if (scope && op !== 'passkey') return denied
    if (op === 'setup' || op === 'totp') {
      const otp = op === 'setup' ? new TOTP({
        issuer: 'AutaMedica', label: user.slice(0, 8), secret: new Secret({ size: 20 }),
      }) : null
      const { id } = await store('begin', { op, material: { seed: otp?.secret.base32, origin } })
      if (!id) return denied
      // Only the one-time provisioning image leaves this handler. Never return
      // a seed, URI or stored credential in JSON, status or errors.
      if (!otp) return { id }
      const svg = await QRCode.toString(otp.toString(), { type: 'svg', margin: 3 })
      return { id, qr: 'data:image/svg+xml;base64,' + btoa(svg) }
    }
    const options = op === 'register' ? await generateRegistrationOptions({
      rpName: 'AutaMedica', rpID, userName: user, userID: new TextEncoder().encode(user),
      attestationType: 'none', timeout: 120000,
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    }) : await authOptions()
    const { id, credentialId } = await store('begin', { op, material: { challenge: options.challenge, origin, scope } })
    if (!id) return denied
    if (op === 'register') return { id, options }
    if (!credentialId) return denied
    return { id, options: { ...options, allowCredentials: [{ type: 'public-key', id: credentialId }] } }
  }

  const { id } = body
  const claim = await store('claim', { id })
  if (claim.error) return { error: claim.error }
  const fail = async () => {
    await store('fail', { id })
    return denied
  }
  const { op, material } = claim
  if (!material || material.origin !== origin) return fail()
  let proof: { step: number } | { counter: number }
  try {
    if (op === 'totp' || op === 'setup') {
      const seed = op === 'setup' ? material.seed : claim.seed
      const step = seed && totpStep(seed, body.code ?? '')
      if (!step) return fail()
      proof = { step }
    } else {
      if (!material.challenge) return fail()
      const checks = { expectedChallenge: material.challenge, expectedRPID: rpID, expectedOrigin: origin,
        requireUserVerification: true }
      if (op === 'register') {
        const registration = await verifyRegistrationResponse({ ...checks,
          response: body.credential as RegistrationResponseJSON })
        if (!registration.verified) return fail()
        const { credential } = registration.registrationInfo
        const passkey = { id: credential.id, counter: credential.counter,
          publicKey: isoBase64URL.fromBuffer(credential.publicKey) }
        const options = await authOptions()
        const next = await store('confirm', { id, material: { origin, challenge: options.challenge, passkey } })
        if (!next.id) return denied
        return { id: next.id, options: { ...options, allowCredentials: [{ type: 'public-key', id: passkey.id }] } }
      }
      const key = op === 'confirm' ? material.passkey : claim.passkey
      const response = body.credential as AuthenticationResponseJSON
      if (!key || response?.id !== key.id) return fail()
      const assertion = await verifyAuthenticationResponse({ ...checks, response,
        credential: { ...key, publicKey: isoBase64URL.toBuffer(key.publicKey) } })
      if (!assertion.verified) return fail()
      proof = { counter: assertion.authenticationInfo.newCounter }
    }
  } catch {
    return fail()
  }
  const codes = op === 'setup' || op === 'confirm'
    ? Array.from({ length: 8 }, () => hex(crypto.getRandomValues(new Uint8Array(16)))) : []
  const backup = op === 'totp' ? hex(crypto.getRandomValues(new Uint8Array(16))) : undefined
  const result = await store('finish', { id, ...proof, hashes: await Promise.all(codes.map(digest)),
    ...(backup ? { backupHash: await digest(backup) } : {}) })
  if (!result.ok) return denied
  return { ok: true, codes: result.showCodes ? codes : undefined, backup, proof: result.proof }
}
