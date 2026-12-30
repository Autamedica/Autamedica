import type { SupabaseClient } from '@supabase/supabase-js'
import { badRequest } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { bodyDigest, isExternalPrescription, issueScopePattern } from './issuance'
import type { AuthedRequest } from '@/lib/api-auth'

export const MFA_PATH = '/auth/2fa'
export const AUDITOR_PATH = '/farmalink-auditor'
export const AUDITOR_ROLE = 'farmalink_auditor'

// Only the existing second factor ceremony may POST. The sandbox has no API.
export function allowsAuditorRequest(request: Request): boolean {
  const path = new URL(request.url).pathname.replace(/\/$/, '')
  if (path === '/api/auth/2fa') return request.method === 'POST'
  return (request.method === 'GET' || request.method === 'HEAD')
    && [AUDITOR_PATH, MFA_PATH, '/auth/logout'].includes(path)
}

export const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Call with the user's PostgREST client, never the service client. Only the
// signed JWT's session_id can match, even when two sessions share a user.
export async function sessionId(client: AuthedRequest['supabase'], verified = true): Promise<string | null> {
  try {
    const { data, error } = await client.rpc((verified ? 'mfa_verified_session' : 'mfa_session_id') as never)
    return !error && typeof data === 'string' && sessionPattern.test(data) ? data : null
  } catch {
    return null
  }
}

export function mfaRequired(request: Request): Response {
  const pt = /(?:^|;\s*)au-locale=pt(?:;|$)/.test(request.headers.get('cookie') ?? '') ||
    request.headers.get('accept-language')?.toLowerCase().startsWith('pt')
  const message = pt
    ? 'Confirme sua identidade com a chave de acesso. Se necessário, abra /auth/2fa e escolha “Criar chave de acesso”. Depois, tente novamente.'
    : 'Confirmá tu identidad con la llave de acceso. Si todavía no la tenés, abrí /auth/2fa y elegí “Crear llave de acceso”. Después, volvé a intentarlo.'
  return Response.json({ success: false, code: 'MFA_REQUIRED', error: { code: 'MFA_REQUIRED', message }, verificationUrl: MFA_PATH },
    { status: 403, headers: { 'Cache-Control': 'private, no-store' } })
}

// Reserve before signing or contacting an issuer. The proof is a random
// one-use handle, never a JWT claim or an assertion supplied by the client.
export async function requireIssueGrant(
  auth: AuthedRequest, request: Request, env: Record<string, unknown> | undefined,
  scope: string, document?: string, external?: string,
): Promise<string | Response> {
  const session = await sessionId(auth.supabase)
  const proof = request.headers.get('x-issuance-proof')
  if (!session || !proof || !sessionPattern.test(proof) || !issueScopePattern.test(scope)
    || auth.user.app_metadata?.role === 'farmalink_auditor') return mfaRequired(request)
  try {
    const db = createAstroAdminClient(env) as unknown as SupabaseClient
    const { data, error } = await db.rpc('mfa_action', {
      p_user: auth.user.id, p_session: session, p_action: 'reserve',
      p_data: { proof, scope, document, external },
    })
    if (!error && typeof data?.reservation === 'string' && sessionPattern.test(data.reservation)) {
      return data.reservation
    }
  } catch {
    // Never log the proof or database response.
  }
  return mfaRequired(request)
}

// The token handler authenticates twice on the same Request, including once
// after consuming the body. Cache the decision only for that request.
const authorizedRequests = new WeakMap<Request, string>()
export async function guardExternalIssuance(
  auth: AuthedRequest, request: Request, env: Record<string, unknown> | undefined, event: boolean,
): Promise<Response | null> {
  if (authorizedRequests.get(request) === auth.user.id) return null
  try {
    const raw = request.method === 'GET' ? new URL(request.url).search : await request.clone().text()
    if (raw.length > 4096) return badRequest('request_too_large')
    const payload = request.method === 'GET' ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw)
    if (isExternalPrescription(payload, event)) {
      authorizedRequests.set(request, auth.user.id)
      return null
    }
    if (event && payload?.action === 'deleted') return await sessionId(auth.supabase) ? null : mfaRequired(request)
    const external = event ? payload?.prescriptionId : undefined
    if (event && (typeof external !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(external))) return mfaRequired(request)
    const scope = (event ? 'external_issue:' : 'external_launch:') + await bodyDigest(raw)
    const grant = await requireIssueGrant(auth, request, env, scope,
      event ? payload?.certificateId ?? payload?.medicalOrderId : undefined, external)
    if (grant instanceof Response) return grant
    authorizedRequests.set(request, auth.user.id)
    return null
  } catch (error) {
    return error instanceof SyntaxError ? badRequest('invalid_json') : mfaRequired(request)
  }
}
