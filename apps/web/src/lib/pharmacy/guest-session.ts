import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AstroCookies } from 'astro'
import { resolveGuestSecret } from '@/lib/runtime-env'

// Bind the public handle to the RPC credential, including while the older RPC
// still accepts row IDs. A cookie name alone is under the caller's control.
function signature(handle: string, session: string, secret: string) {
  return createHmac('sha256', secret).update(`pharmacy-session:${handle}:${session}`).digest()
}

export function issuePharmacySession(cookies: AstroCookies, session: string, secret: string): string {
  const handle = crypto.randomUUID()
  const mac = signature(handle, session, secret).toString('hex')
  cookies.set(`pharmacy_session_${handle}`, `${session}.${mac}`, {
    path: '/api/pharmacy/on-demand/',
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    // Explicit serializer defaults keep this a host-only session cookie.
    domain: undefined,
    expires: undefined,
    maxAge: undefined,
    encode: encodeURIComponent,
    partitioned: false,
  })
  return handle
}

export function readPharmacySession(
  cookies: AstroCookies, handle: string, env?: Record<string, unknown>,
): string | null | undefined {
  const cookie = cookies.get(`pharmacy_session_${handle}`)
  if (!cookie) return undefined

  // An invalid cookie must not fall through to the separate dispatch flow.
  const secret = resolveGuestSecret(env)
  const match = /^([0-9a-f-]{36})\.([0-9a-f]{64})$/i.exec(cookie.value)
  if (!secret || !match) return null
  const [, session, mac] = match
  return timingSafeEqual(signature(handle, session, secret), Buffer.from(mac, 'hex')) ? session : null
}
