import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import { TOTP, Secret } from 'otpauth'
import { describe, expect, it, vi } from 'vitest'
import { androidOrigins, verifyAndroidIssue } from './android-issuance'
import { ceremony, totpStep } from './ceremony'

const id = '96e29eb0-416b-48a7-957f-1f6a76690831'
const user = '03fa6f4c-37fc-4462-9855-974fd51b223d'
const origin = 'https://doctor.autamedica.com'
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest()

describe('issuer second factor', () => {
  it.each([
    [origin, 'prescription:' + id],
    [androidOrigins[0], 'edge_prescription:' + 'a'.repeat(64)],
    [androidOrigins[1], 'edge_order:' + 'b'.repeat(64)],
    [androidOrigins[0], 'certificate:' + id + ':' + 'c'.repeat(64)],
  ])('verifies ES256 origin, challenge and UV for %s and %s', async (clientOrigin, scope) => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const jwk = publicKey.export({ format: 'jwk' })
    if (!jwk.x || !jwk.y) throw new Error('missing EC coordinates')
    const cose = isoCBOR.encode(new Map<number, number | Uint8Array>([
      [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')],
    ]))
    const key = { id: 'Y3JlZGVudGlhbA', publicKey: Buffer.from(cose).toString('base64url'), counter: 1 }
    const android = clientOrigin !== origin
    const start = vi.fn(async () => ({ id, credentialId: key.id }))
    const begin = await ceremony({ action: 'begin', op: 'passkey', scope }, user, origin, start)
    if (!('options' in begin)) throw new Error('no challenge')
    const challenge = begin.options.challenge
    expect(start).toHaveBeenCalledWith('begin', { op: 'passkey', material: { origin, challenge, scope } })
    const store = vi.fn(async (action: string) => action === 'claim'
      ? { op: 'passkey', material: { origin, challenge, scope }, passkey: key } : { ok: true, proof: id })
    async function attempt(site: string, value: string, flags: number) {
      const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', origin: site, challenge: value }))
      const authData = Buffer.concat([hash('autamedica.com'), Buffer.from([flags, 0, 0, 0, 2])])
      const signature = sign('sha256', Buffer.concat([authData, hash(client)]), privateKey)
      const credential = {
        id: key.id, rawId: key.id, type: 'public-key', clientExtensionResults: {},
        response: { clientDataJSON: client.toString('base64url'), signature: signature.toString('base64url'),
          authenticatorData: authData.toString('base64url') },
      }
      return android
        ? verifyAndroidIssue({ action: 'verifyAndroid', id, credential }, origin, store)
        : ceremony({ action: 'verify', id, credential }, user, origin, store)
    }
    expect(await attempt('https://other.invalid', challenge, 5)).toEqual({ error: 'denied' })
    expect(await attempt(android ? origin : androidOrigins[0], challenge, 5)).toEqual({ error: 'denied' })
    expect(await attempt(clientOrigin, challenge + 'x', 5)).toEqual({ error: 'denied' })
    expect(await attempt(clientOrigin, challenge, 1)).toEqual({ error: 'denied' })
    expect(store).not.toHaveBeenCalledWith('finish', expect.anything())
    expect(await attempt(clientOrigin, challenge, 5)).toMatchObject({ ok: true, proof: id })
    expect(store).toHaveBeenCalledWith('finish', android ? { id, counter: 2 } : { id, counter: 2, hashes: [] })
  })

  it('rejects Android verification for an unscoped session or another operation', async () => {
    for (const scope of [undefined, 'recovery:' + id, 'external_launch:' + 'a'.repeat(64)]) {
      const store = vi.fn(async () => ({ op: 'passkey', material: { challenge: 'challenge', origin, scope },
        passkey: { id: 'key', counter: 0, publicKey: 'key' } }))
      const result = await verifyAndroidIssue({ action: 'verifyAndroid', id, credential: { id: 'key' } }, origin, store)
      expect(result).toEqual({ error: 'denied' })
      expect(store).toHaveBeenLastCalledWith('fail', { id })
    }
  })

  it('requires platform UV to register and does not grant a session on options or untrusted input', async () => {
    const store = vi.fn(async () => ({ id }))
    const reg = await ceremony({ action: 'begin', op: 'register' }, user, origin, store)
    expect(reg).toMatchObject({ options: { rp: { id: 'autamedica.com' },
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' } } })
    expect(await ceremony({ action: 'finish', id, counter: 1 }, user, origin, store)).toEqual({ error: 'denied' })
    expect(await ceremony({ action: 'begin', op: 'register' }, user, 'https://autamedica.com.invalid', store)).toEqual({ error: 'denied' })
    expect(store).toHaveBeenCalledTimes(1)
  })

  it('provisions a QR once, verifies TOTP, and persists only recovery digests', async () => {
    const begin = vi.fn(async (_action: string, _payload?: Record<string, unknown>) => ({ id }))
    const result = await ceremony({ action: 'begin', op: 'setup' }, user, origin, begin)
    const { seed } = begin.mock.calls[0][1]?.material as { seed: string }
    expect(result).toMatchObject({ id, qr: expect.stringMatching(/^data:image\/svg/) })
    expect(JSON.stringify(result)).not.toContain(seed)
    const otp = new TOTP({ secret: Secret.fromBase32(seed) })
    const code = otp.generate()
    const store = vi.fn(async (action: string) => action === 'claim'
      ? { op: 'setup', material: { origin, seed } } : { ok: true, showCodes: true })
    expect(totpStep(seed, '123')).toBeNull()
    expect(totpStep(seed, code)).toBeTypeOf('number')
    const verified = await ceremony({ action: 'verify', id, code }, user, origin, store)
    if (!('codes' in verified) || !verified.codes) throw new Error('no recovery codes')
    expect(new Set(verified.codes).size).toBe(8)
    expect(store).toHaveBeenCalledWith('finish', expect.objectContaining({
      hashes: verified.codes.map(value => hash(value).toString('hex')),
    }))
    expect(JSON.stringify(store.mock.calls)).not.toContain(verified.codes[0])
  })

  it('limits TOTP to backup and never accepts a document scope for it', async () => {
    const seed = new Secret({ size: 20 })
    const store = vi.fn(async (action: string) => action === 'claim'
      ? { op: 'totp', material: { origin }, seed: seed.base32 } : { ok: true })
    expect(await ceremony({ action: 'begin', op: 'totp', scope: 'prescription:' + id },
      user, origin, store)).toEqual({ error: 'denied' })
    expect(store).not.toHaveBeenCalled()
    const result = await ceremony({ action: 'verify', id, code: new TOTP({ secret: seed }).generate() },
      user, origin, store)
    if (!('backup' in result) || !result.backup) throw new Error('missing temporary recovery code')
    expect(result.proof).toBeUndefined()
    expect(store).toHaveBeenCalledWith('finish', expect.objectContaining({
      backupHash: hash(result.backup).toString('hex'),
    }))
  })

  it('does not process any proof after rate limiting or elevate a recovery request', async () => {
    const store = vi.fn(async () => ({ error: 'limited' }))
    expect(await ceremony({ action: 'verify', id, code: '000000' }, user, origin, store)).toEqual({ error: 'limited' })
    expect(store).toHaveBeenCalledExactlyOnceWith('claim', { id })
    const recover = vi.fn(async () => ({ ok: true }))
    await ceremony({ action: 'recover', code: 'fixture' }, user, origin, recover)
    expect(recover).toHaveBeenCalledExactlyOnceWith('recover', { hash: hash('fixture').toString('hex') })
  })
})
