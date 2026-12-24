import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signGuestToken, verifyGuestToken } from './calls/lib/guest-token'
import {
  getRuntimeEnvValue,
  isWellFormedGuestSigningSecret,
  primeRuntimeEnv,
  resetRuntimeEnvCache,
  resolveGuestSecret,
} from './runtime-env'

const runtimeKey = 'ab'.repeat(32)
const claims = { callId: 'dispatch', roomId: 'room', guestName: 'Synthetic' }

describe('guest token signing key requirements', () => {
  beforeEach(() => {
    resetRuntimeEnvCache()
    vi.stubEnv('GUEST_TOKEN_SECRET', 'cd'.repeat(32))
  })

  afterEach(() => {
    resetRuntimeEnvCache()
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('never borrows a key from the build, process or an earlier request', () => {
    const env = { GUEST_TOKEN_SECRET: runtimeKey }
    primeRuntimeEnv(env)
    expect(resolveGuestSecret(env)).toBe(runtimeKey)
    expect(getRuntimeEnvValue('GUEST_TOKEN_SECRET')).toBeUndefined()
    expect(resolveGuestSecret()).toBeUndefined()
    expect(resolveGuestSecret(null)).toBeUndefined()
    expect(resolveGuestSecret({})).toBeUndefined()
    expect(resolveGuestSecret({ GUEST_TOKEN_SECRET: 123 })).toBeUndefined()
  })

  it.each([
    '', ' '.repeat(64), 'am-guest-default-fallback-secret-2026',
    'change_me'.repeat(10), 'ab'.repeat(31), 'a'.repeat(65), 'ab'.repeat(65),
  ])('rejects invalid key material at resolution, signing and verification (case %#)', async key => {
    expect(resolveGuestSecret({ GUEST_TOKEN_SECRET: key })).toBeUndefined()
    await expect(signGuestToken(claims, key)).rejects.toThrow('GUEST_TOKEN_SECRET')
    const token = await signGuestToken(claims, runtimeKey)
    expect(await verifyGuestToken(token, key)).toBeNull()
  })

  it('accepts the documented hex boundaries and expires tokens at two hours', async () => {
    vi.useFakeTimers()
    expect(isWellFormedGuestSigningSecret('CD'.repeat(64))).toBe(true)
    const token = await signGuestToken(claims, runtimeKey)
    expect(await verifyGuestToken(token, runtimeKey)).toMatchObject(claims)
    vi.advanceTimersByTime(7200_000)
    expect(await verifyGuestToken(token, runtimeKey)).toBeNull()
  })

  it('rejects tampering, malformed signatures and tokens issued before rotation', async () => {
    const token = await signGuestToken(claims, runtimeKey)
    const [header, body, signature] = token.split('.')
    expect(await verifyGuestToken(`${header}.x${body}.${signature}`, runtimeKey)).toBeNull()
    expect(await verifyGuestToken(`${header}.${body}.!`, runtimeKey)).toBeNull()
    expect(await verifyGuestToken(token, 'ef'.repeat(32))).toBeNull()
  })
})
