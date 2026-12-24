import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import {
  DEFAULT_ESCALATION_COOLDOWN_MINUTES,
  runFundedDispatchEscalationSweep,
} from '@/lib/pharmacy/services/dispatch-escalation-ladder.service'

export const prerender = false

type RuntimeEnv = Record<string, unknown> | null | undefined

function readEnv(runtimeEnv: RuntimeEnv, key: string): string {
  const runtimeValue = runtimeEnv?.[key]
  if (typeof runtimeValue === 'string' && runtimeValue.length > 0) return runtimeValue

  const importValue = (import.meta.env as Record<string, unknown>)[key]
  return typeof importValue === 'string' ? importValue : ''
}

function isAuthorizedCronRequest(request: Request, runtimeEnv: RuntimeEnv): boolean {
  const secret = readEnv(runtimeEnv, 'CRON_SECRET') || readEnv(runtimeEnv, 'TRIGGER_KEY')
  if (!secret) return false

  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? ''
  const triggerKey = request.headers.get('x-trigger-key')?.trim() ?? ''
  return bearer === secret || triggerKey === secret
}

function parseBoundedInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(Math.trunc(parsed), min), max)
}

function resolveTelegramChatId(runtimeEnv: RuntimeEnv): string {
  const explicit =
    readEnv(runtimeEnv, 'EDUARDO_TELEGRAM_CHAT_ID') ||
    readEnv(runtimeEnv, 'OPS_TELEGRAM_CHAT_ID')
  if (explicit) return explicit.trim()

  const adminIds = readEnv(runtimeEnv, 'ADMIN_TELEGRAM_IDS')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
  return adminIds[0] ?? ''
}

async function handleSweep(
  request: Request,
  runtimeEnv: RuntimeEnv,
  dryRunOverride?: boolean,
): Promise<Response> {
  if (!isAuthorizedCronRequest(request, runtimeEnv)) {
    return unauthorized('unauthorized')
  }

  try {
    const url = new URL(request.url)
    const dryRun = dryRunOverride ?? url.searchParams.get('dry_run') === 'true'
    const requestLimit = parseBoundedInt(url.searchParams.get('limit'), 50, 1, 100)
    const candidateLimit = parseBoundedInt(url.searchParams.get('candidate_limit'), 50, 1, 100)
    const cooldownMinutes = parseBoundedInt(
      readEnv(runtimeEnv, 'DISPATCH_ESCALATION_COOLDOWN_MINUTES') || null,
      DEFAULT_ESCALATION_COOLDOWN_MINUTES,
      5,
      120,
    )

    const admin = createAstroAdminClient(runtimeEnv) as unknown as SupabaseClient
    const pushSecret =
      readEnv(runtimeEnv, 'PUSH_DISPATCH_SECRET') ||
      readEnv(runtimeEnv, 'CRON_SECRET')

    const summary = await runFundedDispatchEscalationSweep(admin, {
      dryRun,
      requestLimit,
      candidateLimit,
      defaultCooldownMinutes: cooldownMinutes,
      whatsappEnabled: readEnv(runtimeEnv, 'DISPATCH_ESCALATION_WHATSAPP_ENABLED') === 'true',
      emailEnabled: readEnv(runtimeEnv, 'DISPATCH_ESCALATION_EMAIL_ENABLED') === 'true',
      supabaseUrl: readEnv(runtimeEnv, 'PUBLIC_SUPABASE_URL') || readEnv(runtimeEnv, 'SUPABASE_URL'),
      pushAuthToken: pushSecret,
      openclawUrl: readEnv(runtimeEnv, 'OPENCLAW_URL'),
      openclawToken: readEnv(runtimeEnv, 'OPENCLAW_TOKEN'),
      openclawAccount: readEnv(runtimeEnv, 'OPENCLAW_ACCOUNT') || 'autamedica',
      brevoApiKey: readEnv(runtimeEnv, 'BREVO_API_KEY'),
      resendApiKey: readEnv(runtimeEnv, 'RESEND_API_KEY'),
      fromEmail: readEnv(runtimeEnv, 'FROM_EMAIL'),
      fromName: readEnv(runtimeEnv, 'FROM_NAME'),
      telegramBotToken: readEnv(runtimeEnv, 'TELEGRAM_BOT_TOKEN'),
      telegramChatId: resolveTelegramChatId(runtimeEnv),
    })

    return jsonOk(summary)
  } catch (error) {
    logger.error('[api/pharmacy/dispatch/escalation-sweep] sweep failed', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('dispatch_escalation_sweep_failed')
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  return handleSweep(request, locals.runtime?.env)
}

export const GET: APIRoute = async ({ request, locals }) => {
  const url = new URL(request.url)
  return handleSweep(request, locals.runtime?.env, url.searchParams.get('run') !== 'true')
}
