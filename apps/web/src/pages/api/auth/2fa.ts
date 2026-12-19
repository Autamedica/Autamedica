import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { withAuth, isAuthed } from '@/lib/api-auth'
import { createAstroAdminClient } from '@/lib/supabase'
import { ceremony, type CeremonyStore } from '@/lib/mfa/ceremony'
import { verifyAndroidIssue } from '@/lib/mfa/android-issuance'
import { sessionId } from '@/lib/mfa/session'

export const prerender = false

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  } })
}

export const POST: APIRoute = async ({ request, locals }) => {
  const origin = new URL(request.url).origin
  const source = request.headers.get('origin')
  if ((source !== origin && (source || !/^Bearer \S+$/i.test(request.headers.get('authorization') ?? ''))) ||
      !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) {
    return reply({ error: 'denied' }, 403)
  }
  try {
    const auth = await withAuth(request, locals)
    if (!isAuthed(auth)) return auth
    const session = await sessionId(auth.supabase, false)
    if (!session) return reply({ error: 'expired' }, 401)
    const raw = await request.text()
    if (raw.length > 65536) return reply({ error: 'invalid' }, 400)
    const db = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const store: CeremonyStore = async (action, payload = {}) => {
      const { data, error } = await db.rpc('mfa_action', {
        p_user: auth.user.id, p_session: session, p_action: action, p_data: payload,
      })
      if (error || !data) throw new Error('unavailable')
      return data
    }
    const body = JSON.parse(raw)
    const result = body?.action === 'verifyAndroid'
      ? await verifyAndroidIssue(body, origin, store)
      : await ceremony(body, auth.user.id, origin, store)
    if ('error' in result) return reply(result, result.error === 'limited' ? 429 : 403)
    return reply(result)
  } catch {
    // Do not forward authenticator payloads or provider errors to logs or telemetry.
    return reply({ error: 'unavailable' }, 503)
  }
}
