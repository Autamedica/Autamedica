/**
 * GET / POST /api/admin/billing/unattended-appointment-credits
 *
 * Safe, gated, idempotent operational sweep for automated monetary wallet
 * credits on paid scheduled appointments without proven clinical attendance
 * (Ref #1428, consuming #1430 attendance facts).
 *
 * Safety invariants:
 * - Authorized strictly via cron secret (`CRON_SECRET` / `TRIGGER_KEY` /
 *   `RECONCILIATION_CRON_SECRET`) OR active admin session.
 * - `GET` is strictly `dry_run = true` (read-only audit preview).
 * - `POST` defaults to `dry_run = true` AND requires
 *   `UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED=true` to issue real credits.
 * - Lookback is capped to operational window (default 24h, max 72h): no silent
 *   historical backfill.
 */
import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { createAstroAdminClient } from '@/lib/supabase'
import { unattendedAppointmentCreditService } from '@/lib/payments/unattended-appointment-credit.service'
import { DEFAULT_UNATTENDED_CREDIT_POLICY } from '@/lib/payments/unattended-appointment-credit-policy'

export const prerender = false

type RuntimeEnv = Record<string, unknown> | null | undefined

function readSecret(runtimeEnv: RuntimeEnv, key: string): string {
  const fromRuntime = runtimeEnv?.[key]
  if (typeof fromRuntime === 'string' && fromRuntime.trim()) return fromRuntime.trim()
  return getRuntimeEnvValue(key)?.trim() ?? ''
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  }
  return diff === 0
}

function isCronAuthorized(request: Request, runtimeEnv: RuntimeEnv): boolean {
  const candidates = [
    readSecret(runtimeEnv, 'RECONCILIATION_CRON_SECRET'),
    readSecret(runtimeEnv, 'CRON_SECRET'),
    readSecret(runtimeEnv, 'TRIGGER_KEY'),
  ].filter((secret) => secret.length >= 8)

  if (candidates.length === 0) return false

  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? ''
  const triggerKey = request.headers.get('x-trigger-key')?.trim() ?? ''
  const cronKey = request.headers.get('x-reconciliation-cron-secret')?.trim() ?? ''
  const provided = [bearer, triggerKey, cronKey].filter(Boolean)

  return provided.some((token) => candidates.some((secret) => constantTimeEqual(token, secret)))
}

function parseOptionalInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim())
    if (Number.isFinite(parsed)) return Math.trunc(parsed)
  }
  return undefined
}

export const GET: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = locals.runtime?.env as RuntimeEnv
  const cronOk = isCronAuthorized(request, runtimeEnv)

  if (!cronOk) {
    const auth = await withAuthRole(request, ADMIN_ROLES, locals)
    if (!isAuthed(auth)) return auth
  }

  try {
    const url = new URL(request.url)
    const lookbackHours = parseOptionalInt(url.searchParams.get('lookback_hours'))
    const graceMinutes = parseOptionalInt(url.searchParams.get('grace_minutes'))

    if (lookbackHours != null && (lookbackHours < 1 || lookbackHours > DEFAULT_UNATTENDED_CREDIT_POLICY.maxOperationalLookbackHours)) {
      return badRequest('lookback_hours_out_of_operational_range')
    }

    const admin = createAstroAdminClient(runtimeEnv) as unknown as SupabaseClient
    const result = await unattendedAppointmentCreditService.runOperationalSweep(admin, {
      dryRun: true,
      lookbackHours,
      graceMinutes,
      runtimeEnv,
    })

    const res = jsonOk(result)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/billing/unattended-appointment-credits] GET failed', { details })
    return internalError('unattended_appointment_credits_preview_failed', { details })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = locals.runtime?.env as RuntimeEnv
  const cronOk = isCronAuthorized(request, runtimeEnv)
  let actorId: string | null = null

  if (!cronOk) {
    const auth = await withAuthRole(request, ADMIN_ROLES, locals)
    if (!isAuthed(auth)) return auth
    actorId = auth.user.id
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) {
      return forbidden('cross_origin_not_allowed')
    }
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const url = new URL(request.url)

    const dryRunFromQuery = url.searchParams.get('dry_run')
    const dryRun =
      typeof body.dryRun === 'boolean'
        ? body.dryRun
        : dryRunFromQuery === 'false'
          ? false
          : true

    const lookbackHours = parseOptionalInt(body.lookbackHours ?? url.searchParams.get('lookback_hours'))
    const graceMinutes = parseOptionalInt(body.graceMinutes ?? url.searchParams.get('grace_minutes'))

    if (lookbackHours != null && (lookbackHours < 1 || lookbackHours > DEFAULT_UNATTENDED_CREDIT_POLICY.maxOperationalLookbackHours)) {
      return badRequest('lookback_hours_out_of_operational_range')
    }

    const admin = createAstroAdminClient(runtimeEnv) as unknown as SupabaseClient
    const result = await unattendedAppointmentCreditService.runOperationalSweep(admin, {
      dryRun,
      lookbackHours,
      graceMinutes,
      actorId,
      runtimeEnv,
    })

    const res = jsonOk(result)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    logger.error('[api/admin/billing/unattended-appointment-credits] POST failed', { details })
    return internalError('unattended_appointment_credits_sweep_failed', { details })
  }
}
