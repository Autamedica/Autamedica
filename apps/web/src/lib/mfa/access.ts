import { isAdminSurfacePath } from '@/lib/admin/session-timeout'
import { withAuth } from '@/lib/api-auth'
import { allowsAuditorRequest, AUDITOR_PATH, AUDITOR_ROLE, MFA_PATH, mfaRequired, sessionId } from './session'

// These scheduled endpoints authenticate their own non-user credentials.
const jobs = new Set([
  '/api/admin/process-email-jobs', '/api/admin/process-refeps-checks',
  '/api/admin/reserva-saude/process-monthly-accruals',
])
const dualAuth = new Set([
  '/api/admin/appointment-notification-risks', '/api/admin/growth-cac',
  '/api/admin/growth-dashboard', '/api/admin/patient-demographics', '/api/admin/clinical-intelligence',
])

export function needsStepUp(path: string) {
  return isAdminSurfacePath(path) || /^\/(api\/)?(farmalink-auditor|auditor)(\/|$)/.test(path)
}

export async function guardAccess(request: Request, locals: App.Locals, routePattern?: string) {
  const url = new URL(request.url)
  const path = decodeURIComponent(url.pathname).replace(/\/{2,}/g, '/').replace(/\/$/, '')
  const auditor = locals.session?.user.app_metadata?.role === AUDITOR_ROLE
  if (auditor && !allowsAuditorRequest(request)) return new Response(null, { status: 403 })
  const restricted = needsStepUp(path) || (routePattern && needsStepUp(routePattern))
  if (!restricted) return null
  if (jobs.has(path)) return null
  const authorization = request.headers.get('authorization')
  if (dualAuth.has(path)) {
    const env = locals.runtime?.env
    const secret = env?.CRON_SECRET || import.meta.env.CRON_SECRET || env?.TRIGGER_KEY || import.meta.env.TRIGGER_KEY
    if (secret && (request.headers.get('x-trigger-key') === secret || authorization === 'Bearer ' + secret)) return null
  }
  const denied = () => path.startsWith('/api/') ? mfaRequired(request) :
    new Response(null, { status: 303, headers: {
      Location: MFA_PATH + '?returnTo=' + encodeURIComponent(path + url.search), 'Cache-Control': 'no-store',
    } })
  try {
    const auth = await withAuth(request, locals)
    if (auth instanceof Response) return auth
    const isAuditor = auth.user.app_metadata?.role === AUDITOR_ROLE
    if ((isAuditor && !allowsAuditorRequest(request)) ||
        (!isAuditor && (path === AUDITOR_PATH || routePattern === AUDITOR_PATH))) {
      return new Response(null, { status: 403 })
    }
    const proof = await sessionId(auth.supabase)
    if (!proof) return denied()
    // Some legacy handlers prioritize cookies, others Bearer. Neither may
    // borrow the other's verification, even for the same account.
    if (locals.session && (auth.user.id !== locals.session.user.id ||
        (authorization && proof !== await sessionId(locals.supabase as typeof auth.supabase)))) return denied()
    if (isAdminSurfacePath(path) || (routePattern && isAdminSurfacePath(routePattern))) {
      const { data, error } = await auth.supabase.rpc('is_platform_or_org_admin' as never)
      if (error || data !== true) return new Response(null, { status: 403 })
    }
    return null
  } catch {
    return denied()
  }
}
