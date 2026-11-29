import type { SupabaseClient } from '@supabase/supabase-js'

type RateLimitResult = {
  allowed: boolean
  retryAfterSeconds: number
}

type RateLimitClient = Pick<SupabaseClient, 'rpc'>

/**
 * HMAC the dimension identifier before it reaches PostgreSQL.
 * The database stores neither IP addresses nor CPF/DNI/phone/request IDs.
 */
async function hashScope(secret: string, scope: string, identifier: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const message = new TextEncoder().encode(`autamedica:guest-recovery:v1:${scope}:${identifier}`)
  const signature = await crypto.subtle.sign('HMAC', key, message)
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function consumeGuestRecoveryRateLimit(
  client: RateLimitClient,
  secret: string,
  scope: 'ip' | 'identity' | 'request' | 'session',
  identifier: string,
  maxAttempts: number,
  windowSeconds: number,
  blockSeconds: number,
): Promise<RateLimitResult> {
  const scopeHash = await hashScope(secret, scope, identifier)
  const { data, error } = await client.rpc('consume_guest_recovery_rate_limit', {
    p_scope_hash: scopeHash,
    p_max_attempts: maxAttempts,
    p_window_seconds: windowSeconds,
    p_block_seconds: blockSeconds,
  })
  if (error) throw new Error('guest_recovery_rate_limit_unavailable')

  const row = Array.isArray(data) ? data[0] : data
  if (!row || typeof row !== 'object') throw new Error('guest_recovery_rate_limit_invalid_response')
  const result = row as { allowed?: unknown; retry_after_seconds?: unknown }
  if (typeof result.allowed !== 'boolean') throw new Error('guest_recovery_rate_limit_invalid_response')

  return {
    allowed: result.allowed,
    retryAfterSeconds: Number.isFinite(Number(result.retry_after_seconds))
      ? Math.max(1, Math.ceil(Number(result.retry_after_seconds)))
      : windowSeconds,
  }
}

/** Only trust Cloudflare's edge-populated client IP header. */
export function guestRecoveryClientIp(request: Request): string {
  const ip = request.headers.get('cf-connecting-ip')?.trim()
  return ip && ip.length <= 64 ? ip : 'unknown'
}
