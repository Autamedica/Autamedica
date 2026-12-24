import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'

export type EscalationCareCountry = 'AR' | 'BR'
export type EscalationFundingSource = 'direct_payment' | 'consultation_credit'
export type EscalationStep =
  | 'min_0_fresh_duty'
  | 'min_2_push_broadcast'
  | 'min_5_whatsapp'
  | 'min_5_email'
  | 'min_10_ops_telegram'

export type EscalationChannel = 'duty_engine' | 'push' | 'whatsapp' | 'email' | 'telegram'

export type EscalationDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'skipped_cooldown'
  | 'skipped_disabled'
  | 'skipped_cutoff'
  | 'token_invalid'
  | 'failed'

export interface FundedSearchingDispatch {
  dispatch_request_id: string
  care_country: EscalationCareCountry
  funding_source: EscalationFundingSource
  search_started_at: string
  search_timeout_at: string | null
  waiting_seconds: number
  fresh_on_duty_count: number
}

export interface EscalationDoctorCandidate {
  doctor_id: string
  user_id: string
  care_country: EscalationCareCountry
  phone: string | null
  email: string | null
  cooldown_minutes: number
}

export interface PushSendResult {
  status: 'accepted_by_fcm' | 'token_invalid' | 'no_token' | 'transient_error' | 'permanent_error'
  errorCode?: string | null
}

export interface ChannelSendResult {
  ok: boolean
  providerStatus?: string | null
  errorCode?: string | null
}

export interface EscalationTransportAdapters {
  sendPush?: (input: {
    userId: string
    requestId: string
    country: EscalationCareCountry
  }) => Promise<PushSendResult>
  sendWhatsApp?: (input: {
    phone: string
    message: string
    country: EscalationCareCountry
  }) => Promise<ChannelSendResult>
  sendEmail?: (input: {
    email: string
    subject: string
    text: string
    html: string
    country: EscalationCareCountry
  }) => Promise<ChannelSendResult>
  sendTelegram?: (input: {
    text: string
  }) => Promise<ChannelSendResult>
  clearInvalidFcmToken?: (userId: string) => Promise<void>
}

export interface EscalationSweepConfig {
  dryRun?: boolean
  requestLimit?: number
  candidateLimit?: number
  defaultCooldownMinutes?: number
  whatsappEnabled?: boolean
  emailEnabled?: boolean
  supabaseUrl?: string
  pushAuthToken?: string
  openclawUrl?: string
  openclawToken?: string
  openclawAccount?: string
  brevoApiKey?: string
  resendApiKey?: string
  fromEmail?: string
  fromName?: string
  telegramBotToken?: string
  telegramChatId?: string
  now?: () => Date
  adapters?: EscalationTransportAdapters
}

export interface EscalationSweepSummary {
  dryRun: boolean
  evaluated: number
  step0Triggered: number
  step2PushSent: number
  step2TokensInvalidated: number
  step5WhatsappSent: number
  step5EmailSent: number
  step10TelegramSent: number
  step10RecordedWithoutTelegram: number
  skippedDuplicate: number
  skippedCutoff: number
  skippedDisabled: number
  failed: number
  errors: string[]
}

export const ESCALATION_THRESHOLDS_SECONDS = {
  min_0_fresh_duty: 0,
  min_2_push_broadcast: 120,
  min_5_whatsapp: 300,
  min_5_email: 300,
  min_10_ops_telegram: 600,
} as const

export const DEFAULT_ESCALATION_COOLDOWN_MINUTES = 15

export function resolveDueEscalationSteps(
  waitingSeconds: number,
  options: { whatsappEnabled: boolean; emailEnabled: boolean },
): EscalationStep[] {
  const safeSeconds = Number.isFinite(waitingSeconds) ? Math.max(0, waitingSeconds) : 0
  const steps: EscalationStep[] = []
  if (safeSeconds >= ESCALATION_THRESHOLDS_SECONDS.min_0_fresh_duty) {
    steps.push('min_0_fresh_duty')
  }
  if (safeSeconds >= ESCALATION_THRESHOLDS_SECONDS.min_2_push_broadcast) {
    steps.push('min_2_push_broadcast')
  }
  if (safeSeconds >= ESCALATION_THRESHOLDS_SECONDS.min_5_whatsapp && options.whatsappEnabled) {
    steps.push('min_5_whatsapp')
  }
  if (safeSeconds >= ESCALATION_THRESHOLDS_SECONDS.min_5_email && options.emailEnabled) {
    steps.push('min_5_email')
  }
  if (safeSeconds >= ESCALATION_THRESHOLDS_SECONDS.min_10_ops_telegram) {
    steps.push('min_10_ops_telegram')
  }
  return steps
}

export function isRequestStillActiveForEscalation(
  row: {
    status?: string | null
    assigned_doctor_id?: string | null
    search_timeout_at?: string | null
  } | null,
  nowMs: number,
): boolean {
  if (!row) return false
  if (row.status !== 'searching') return false
  if (row.assigned_doctor_id) return false
  if (row.search_timeout_at) {
    const timeoutMs = new Date(row.search_timeout_at).getTime()
    if (Number.isFinite(timeoutMs) && timeoutMs <= nowMs) return false
  }
  return true
}

/**
 * Strictly non-clinical operational copy for queue invitation alerts.
 * Never includes patient names, documents, phone numbers, or symptoms.
 */
export function buildQueueInviteMessage(country: EscalationCareCountry): {
  subject: string
  text: string
  html: string
} {
  if (country === 'BR') {
    const subject = 'AutaMedica: paciente aguardando atendimento no plantão'
    const text =
      'Há um paciente com consulta financiada aguardando atendimento na fila de plantão da AutaMedica (BR). ' +
      'Acesse o painel médico e ative o plantão para assumir a consulta.'
    const html =
      '<p>Há um paciente com consulta financiada aguardando atendimento na fila de plantão da <strong>AutaMedica (BR)</strong>.</p>' +
      '<p>Acesse o painel médico e ative o plantão para assumir a consulta.</p>'
    return { subject, text, html }
  }

  const subject = 'AutaMedica: paciente esperando atención en guardia'
  const text =
    'Hay un paciente con consulta financiada esperando atención en la cola de guardia de AutaMedica (AR). ' +
    'Ingresá al panel médico y activá la guardia para tomar la consulta.'
  const html =
    '<p>Hay un paciente con consulta financiada esperando atención en la cola de guardia de <strong>AutaMedica (AR)</strong>.</p>' +
    '<p>Ingresá al panel médico y activá la guardia para tomar la consulta.</p>'
  return { subject, text, html }
}

/**
 * Live operational status message for Eduardo on Telegram at minute 10.
 * Contains operational counters only — zero clinical data or patient PII.
 */
export function buildEduardoTelegramAlert(input: {
  requestId: string
  country: EscalationCareCountry
  waitingMinutes: number
  fundingSource: EscalationFundingSource
  freshOnDutyCount: number
  pushSentCount: number
  whatsappSentCount: number
  emailSentCount: number
  timestampIso: string
}): string {
  const shortId = input.requestId.slice(0, 8)
  const fundingLabel =
    input.fundingSource === 'consultation_credit' ? 'crédito acreditado' : 'pago aprobado'
  return [
    `[AutaMedica Guardia ${input.country}] Paciente financiado esperando >=10 min`,
    `Solicitud: ${shortId} | Espera: ${input.waitingMinutes} min | Financiación: ${fundingLabel}`,
    `Guardia fresca en país: ${input.freshOnDutyCount}`,
    `Escalera enviada: push=${input.pushSentCount}, whatsapp=${input.whatsappSentCount}, email=${input.emailSentCount}`,
    `Estado vivo registrado: ${input.timestampIso}`,
  ].join('\n')
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  return code === '23505'
}

async function checkRequestStillSearching(
  admin: SupabaseClient,
  requestId: string,
  nowMs: number,
): Promise<boolean> {
  const { data, error } = await admin
    .from('pharmacy_dispatch_requests')
    .select('status, assigned_doctor_id, search_timeout_at')
    .eq('id', requestId)
    .maybeSingle()

  if (error) {
    logger.warn('[dispatch-escalation] Failed live status check before send', {
      requestId: requestId.slice(0, 8),
      code: error.code ?? 'UNKNOWN',
    })
    return false
  }
  return isRequestStillActiveForEscalation(
    data as { status?: string | null; assigned_doctor_id?: string | null; search_timeout_at?: string | null } | null,
    nowMs,
  )
}

async function reserveEscalationLedgerRow(
  admin: SupabaseClient,
  input: {
    dispatchRequestId: string
    step: EscalationStep
    doctorId: string | null
    channel: EscalationChannel
    country: EscalationCareCountry
    fundingSource: EscalationFundingSource
    metadata?: Record<string, unknown>
  },
): Promise<{ reserved: boolean; id: string | null; duplicate: boolean }> {
  const { data, error } = await admin
    .from('dispatch_escalation_notifications')
    .insert({
      dispatch_request_id: input.dispatchRequestId,
      escalation_step: input.step,
      doctor_id: input.doctorId,
      channel: input.channel,
      country_code: input.country,
      funding_source: input.fundingSource,
      status: 'queued',
      metadata: input.metadata ?? {},
    })
    .select('id')
    .maybeSingle()

  if (error) {
    if (isUniqueViolation(error)) {
      return { reserved: false, id: null, duplicate: true }
    }
    throw new Error(error.message || 'escalation_ledger_insert_failed')
  }

  const row = data as { id?: string } | null
  return { reserved: Boolean(row?.id), id: row?.id ?? null, duplicate: !row?.id }
}

async function updateEscalationLedgerRow(
  admin: SupabaseClient,
  id: string,
  patch: {
    status: EscalationDeliveryStatus
    providerStatus?: string | null
    providerErrorCode?: string | null
    sentAt?: string | null
    metadata?: Record<string, unknown>
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    status: patch.status,
    provider_status: patch.providerStatus ? patch.providerStatus.slice(0, 80) : null,
    provider_error_code: patch.providerErrorCode ? patch.providerErrorCode.slice(0, 120) : null,
    updated_at: new Date().toISOString(),
  }
  if (patch.sentAt !== undefined) payload.sent_at = patch.sentAt
  if (patch.metadata !== undefined) payload.metadata = patch.metadata

  await admin
    .from('dispatch_escalation_notifications')
    .update(payload)
    .eq('id', id)
}

function buildDefaultAdapters(config: EscalationSweepConfig): Required<
  Pick<EscalationTransportAdapters, 'sendPush' | 'sendWhatsApp' | 'sendEmail' | 'sendTelegram'>
> {
  const sendPush: NonNullable<EscalationTransportAdapters['sendPush']> = async (input) => {
    const baseUrl = (config.supabaseUrl ?? '').replace(/\/+$/, '')
    const token = config.pushAuthToken ?? ''
    if (!baseUrl || !token) {
      return { status: 'permanent_error', errorCode: 'PUSH_ENDPOINT_NOT_CONFIGURED' }
    }
    try {
      const response = await fetch(`${baseUrl}/functions/v1/send-push-notification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: input.userId,
          title: 'Paciente esperando en guardia',
          body: 'Hay una consulta financiada esperando atención. Ingresá a la cola para tomarla.',
          data: {
            event_type: 'pharmacy_dispatch_queue_invite',
            entity_id: input.requestId,
            recipient_audience: 'doctor',
          },
        }),
        signal: AbortSignal.timeout(15_000),
      })
      const body = (await response.json().catch(() => ({}))) as {
        status?: string
        error?: string
      }
      if (response.ok && body.status === 'accepted_by_fcm') {
        return { status: 'accepted_by_fcm' }
      }
      if (body.status === 'token_invalid') {
        return { status: 'token_invalid', errorCode: body.error ?? 'TOKEN_INVALID' }
      }
      if (body.status === 'no_token') {
        return { status: 'no_token', errorCode: body.error ?? 'NO_TOKEN' }
      }
      return {
        status: response.status >= 500 ? 'transient_error' : 'permanent_error',
        errorCode: body.error ?? `PUSH_HTTP_${response.status}`,
      }
    } catch {
      return { status: 'transient_error', errorCode: 'PUSH_NETWORK_ERROR' }
    }
  }

  const sendWhatsApp: NonNullable<EscalationTransportAdapters['sendWhatsApp']> = async (input) => {
    const url = (config.openclawUrl ?? '').replace(/\/+$/, '')
    const token = config.openclawToken ?? ''
    if (!url || !token) {
      return { ok: false, errorCode: 'WHATSAPP_TRANSPORT_NOT_CONFIGURED' }
    }
    try {
      const response = await fetch(`${url}/hooks/agent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agentId: config.openclawAccount || 'autamedica',
          message: `Envía este mensaje exacto al médico, sin modificar nada:\n\n${input.message}`,
          deliver: true,
          channel: 'whatsapp',
          to: input.phone,
        }),
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) {
        return { ok: false, providerStatus: String(response.status), errorCode: `OPENCLAW_HTTP_${response.status}` }
      }
      return { ok: true, providerStatus: 'accepted_by_openclaw' }
    } catch {
      return { ok: false, errorCode: 'OPENCLAW_NETWORK_ERROR' }
    }
  }

  const sendEmail: NonNullable<EscalationTransportAdapters['sendEmail']> = async (input) => {
    const fromEmail = config.fromEmail || 'contacto@autamedica.com'
    const fromName = config.fromName || 'AutaMedica'

    if (config.brevoApiKey) {
      try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': config.brevoApiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: fromName, email: fromEmail },
            to: [{ email: input.email }],
            subject: input.subject,
            textContent: input.text,
            htmlContent: input.html,
            tags: ['transactional', 'autamedica', 'dispatch_queue_invite'],
          }),
          signal: AbortSignal.timeout(15_000),
        })
        if (!response.ok) {
          return { ok: false, providerStatus: String(response.status), errorCode: `BREVO_HTTP_${response.status}` }
        }
        return { ok: true, providerStatus: 'accepted_by_brevo' }
      } catch {
        return { ok: false, errorCode: 'BREVO_NETWORK_ERROR' }
      }
    }

    if (config.resendApiKey) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `${fromName} <${fromEmail}>`,
            to: [input.email],
            subject: input.subject,
            text: input.text,
            html: input.html,
            tags: [{ name: 'source', value: 'dispatch_queue_invite' }],
          }),
          signal: AbortSignal.timeout(15_000),
        })
        if (!response.ok) {
          return { ok: false, providerStatus: String(response.status), errorCode: `RESEND_HTTP_${response.status}` }
        }
        return { ok: true, providerStatus: 'accepted_by_resend' }
      } catch {
        return { ok: false, errorCode: 'RESEND_NETWORK_ERROR' }
      }
    }

    return { ok: false, errorCode: 'EMAIL_PROVIDER_NOT_CONFIGURED' }
  }

  const sendTelegram: NonNullable<EscalationTransportAdapters['sendTelegram']> = async (input) => {
    if (!config.telegramBotToken || !config.telegramChatId) {
      return { ok: false, errorCode: 'TELEGRAM_NOT_CONFIGURED' }
    }
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: config.telegramChatId,
            text: input.text,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(15_000),
        },
      )
      if (!response.ok) {
        return { ok: false, providerStatus: String(response.status), errorCode: `TELEGRAM_HTTP_${response.status}` }
      }
      return { ok: true, providerStatus: 'accepted_by_telegram' }
    } catch {
      return { ok: false, errorCode: 'TELEGRAM_NETWORK_ERROR' }
    }
  }

  return {
    sendPush: config.adapters?.sendPush ?? sendPush,
    sendWhatsApp: config.adapters?.sendWhatsApp ?? sendWhatsApp,
    sendEmail: config.adapters?.sendEmail ?? sendEmail,
    sendTelegram: config.adapters?.sendTelegram ?? sendTelegram,
  }
}

export async function runFundedDispatchEscalationSweep(
  admin: SupabaseClient,
  config: EscalationSweepConfig = {},
): Promise<EscalationSweepSummary> {
  const nowFn = config.now ?? (() => new Date())
  const dryRun = config.dryRun === true
  const requestLimit = Math.min(Math.max(Math.trunc(config.requestLimit ?? 50), 1), 100)
  const candidateLimit = Math.min(Math.max(Math.trunc(config.candidateLimit ?? 50), 1), 100)
  const cooldownMinutes = Math.min(
    Math.max(Math.trunc(config.defaultCooldownMinutes ?? DEFAULT_ESCALATION_COOLDOWN_MINUTES), 5),
    120,
  )
  const whatsappEnabled = config.whatsappEnabled === true
  const emailEnabled = config.emailEnabled === true

  const summary: EscalationSweepSummary = {
    dryRun,
    evaluated: 0,
    step0Triggered: 0,
    step2PushSent: 0,
    step2TokensInvalidated: 0,
    step5WhatsappSent: 0,
    step5EmailSent: 0,
    step10TelegramSent: 0,
    step10RecordedWithoutTelegram: 0,
    skippedDuplicate: 0,
    skippedCutoff: 0,
    skippedDisabled: 0,
    failed: 0,
    errors: [],
  }

  const adapters = buildDefaultAdapters(config)

  // Step A: Keep the existing Gen-2 engine advancing expired 30s/stale-heartbeat offers first.
  if (!dryRun) {
    const { error: advanceError } = await admin.rpc('advance_expired_dispatch_offers')
    if (advanceError) {
      summary.errors.push(`advance_expired_dispatch_offers: ${advanceError.code ?? 'ERROR'}`)
    }
  }

  // Step B: Load funded 'searching' requests only.
  const { data: fundedRows, error: listError } = await admin.rpc(
    'list_funded_searching_dispatches_for_escalation',
    { p_limit: requestLimit },
  )

  if (listError) {
    summary.errors.push(`list_funded_searching_dispatches: ${listError.code ?? 'ERROR'}`)
    return summary
  }

  const requests = Array.isArray(fundedRows) ? (fundedRows as FundedSearchingDispatch[]) : []
  summary.evaluated = requests.length

  for (const req of requests) {
    const dueSteps = resolveDueEscalationSteps(req.waiting_seconds, {
      whatsappEnabled,
      emailEnabled,
    })
    if (dueSteps.length === 0) continue

    let pushSentForRequest = 0
    let whatsappSentForRequest = 0
    let emailSentForRequest = 0

    // Minute 0: Fresh on-duty engine via existing match_dispatch_doctors
    if (dueSteps.includes('min_0_fresh_duty')) {
      const stillSearching = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
      if (!stillSearching) {
        summary.skippedCutoff += 1
        continue
      }

      if (dryRun) {
        summary.step0Triggered += 1
      } else {
        const reserved = await reserveEscalationLedgerRow(admin, {
          dispatchRequestId: req.dispatch_request_id,
          step: 'min_0_fresh_duty',
          doctorId: null,
          channel: 'duty_engine',
          country: req.care_country,
          fundingSource: req.funding_source,
          metadata: { fresh_on_duty_count: req.fresh_on_duty_count },
        })
        if (reserved.duplicate) {
          summary.skippedDuplicate += 1
        } else if (reserved.id) {
          const { data: matchData, error: matchError } = await admin.rpc('match_dispatch_doctors', {
            p_dispatch_id: req.dispatch_request_id,
          })
          if (matchError) {
            await updateEscalationLedgerRow(admin, reserved.id, {
              status: 'failed',
              providerErrorCode: matchError.code ?? 'MATCH_RPC_ERROR',
            })
            summary.failed += 1
          } else {
            const matchCode =
              matchData && typeof matchData === 'object' && 'code' in matchData
                ? String((matchData as { code?: unknown }).code ?? 'OK')
                : 'OK'
            await updateEscalationLedgerRow(admin, reserved.id, {
              status: 'sent',
              providerStatus: matchCode,
              sentAt: nowFn().toISOString(),
            })
            summary.step0Triggered += 1
          }
        }
      }
    }

    // Minute 2: Broadcast push to validated same-country opt-in doctors with FCM token
    if (dueSteps.includes('min_2_push_broadcast')) {
      const stillSearching = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
      if (!stillSearching) {
        summary.skippedCutoff += 1
        continue
      }

      const { data: candidatesData, error: candError } = await admin.rpc(
        'list_dispatch_escalation_candidates',
        {
          p_care_country: req.care_country,
          p_channel: 'push',
          p_default_cooldown_minutes: cooldownMinutes,
          p_limit: candidateLimit,
        },
      )
      if (candError) {
        summary.errors.push(`candidates_push: ${candError.code ?? 'ERROR'}`)
      } else {
        const candidates = Array.isArray(candidatesData)
          ? (candidatesData as EscalationDoctorCandidate[])
          : []
        for (const doctor of candidates) {
          const activeNow = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
          if (!activeNow) {
            summary.skippedCutoff += 1
            break
          }
          if (dryRun) {
            summary.step2PushSent += 1
            pushSentForRequest += 1
            continue
          }

          const reserved = await reserveEscalationLedgerRow(admin, {
            dispatchRequestId: req.dispatch_request_id,
            step: 'min_2_push_broadcast',
            doctorId: doctor.doctor_id,
            channel: 'push',
            country: req.care_country,
            fundingSource: req.funding_source,
            metadata: { cooldown_minutes: doctor.cooldown_minutes },
          })
          if (reserved.duplicate) {
            summary.skippedDuplicate += 1
            continue
          }
          if (!reserved.id) continue

          const pushOutcome = await adapters.sendPush({
            userId: doctor.user_id,
            requestId: req.dispatch_request_id,
            country: req.care_country,
          })
          if (pushOutcome.status === 'accepted_by_fcm') {
            await updateEscalationLedgerRow(admin, reserved.id, {
              status: 'sent',
              providerStatus: 'accepted_by_fcm',
              sentAt: nowFn().toISOString(),
            })
            summary.step2PushSent += 1
            pushSentForRequest += 1
          } else if (pushOutcome.status === 'token_invalid') {
            if (config.adapters?.clearInvalidFcmToken) {
              await config.adapters.clearInvalidFcmToken(doctor.user_id)
            }
            await updateEscalationLedgerRow(admin, reserved.id, {
              status: 'token_invalid',
              providerStatus: 'token_invalid',
              providerErrorCode: pushOutcome.errorCode ?? 'UNREGISTERED',
            })
            summary.step2TokensInvalidated += 1
          } else {
            await updateEscalationLedgerRow(admin, reserved.id, {
              status: 'failed',
              providerStatus: pushOutcome.status,
              providerErrorCode: pushOutcome.errorCode ?? 'PUSH_FAILED',
            })
            summary.failed += 1
          }
        }
      }
    }

    // Minute 5: Activatable non-clinical WhatsApp / Email queue invitation
    const copy = buildQueueInviteMessage(req.care_country)

    if (req.waiting_seconds >= ESCALATION_THRESHOLDS_SECONDS.min_5_whatsapp) {
      if (!whatsappEnabled) {
        summary.skippedDisabled += 1
      } else {
        const stillSearching = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
        if (!stillSearching) {
          summary.skippedCutoff += 1
          continue
        }
        const { data: candidatesData, error: candError } = await admin.rpc(
          'list_dispatch_escalation_candidates',
          {
            p_care_country: req.care_country,
            p_channel: 'whatsapp',
            p_default_cooldown_minutes: cooldownMinutes,
            p_limit: candidateLimit,
          },
        )
        if (candError) {
          summary.errors.push(`candidates_whatsapp: ${candError.code ?? 'ERROR'}`)
        } else {
          const candidates = Array.isArray(candidatesData)
            ? (candidatesData as EscalationDoctorCandidate[])
            : []
          for (const doctor of candidates) {
            if (!doctor.phone) continue
            const activeNow = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
            if (!activeNow) {
              summary.skippedCutoff += 1
              break
            }
            if (dryRun) {
              summary.step5WhatsappSent += 1
              whatsappSentForRequest += 1
              continue
            }

            const reserved = await reserveEscalationLedgerRow(admin, {
              dispatchRequestId: req.dispatch_request_id,
              step: 'min_5_whatsapp',
              doctorId: doctor.doctor_id,
              channel: 'whatsapp',
              country: req.care_country,
              fundingSource: req.funding_source,
              metadata: { cooldown_minutes: doctor.cooldown_minutes },
            })
            if (reserved.duplicate) {
              summary.skippedDuplicate += 1
              continue
            }
            if (!reserved.id) continue

            const sendOutcome = await adapters.sendWhatsApp({
              phone: doctor.phone,
              message: copy.text,
              country: req.care_country,
            })
            if (sendOutcome.ok) {
              await updateEscalationLedgerRow(admin, reserved.id, {
                status: 'sent',
                providerStatus: sendOutcome.providerStatus ?? 'sent',
                sentAt: nowFn().toISOString(),
              })
              summary.step5WhatsappSent += 1
              whatsappSentForRequest += 1
            } else {
              await updateEscalationLedgerRow(admin, reserved.id, {
                status: 'failed',
                providerStatus: sendOutcome.providerStatus ?? 'failed',
                providerErrorCode: sendOutcome.errorCode ?? 'WHATSAPP_FAILED',
              })
              summary.failed += 1
            }
          }
        }
      }
    }

    if (req.waiting_seconds >= ESCALATION_THRESHOLDS_SECONDS.min_5_email) {
      if (!emailEnabled) {
        summary.skippedDisabled += 1
      } else {
        const stillSearching = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
        if (!stillSearching) {
          summary.skippedCutoff += 1
          continue
        }
        const { data: candidatesData, error: candError } = await admin.rpc(
          'list_dispatch_escalation_candidates',
          {
            p_care_country: req.care_country,
            p_channel: 'email',
            p_default_cooldown_minutes: cooldownMinutes,
            p_limit: candidateLimit,
          },
        )
        if (candError) {
          summary.errors.push(`candidates_email: ${candError.code ?? 'ERROR'}`)
        } else {
          const candidates = Array.isArray(candidatesData)
            ? (candidatesData as EscalationDoctorCandidate[])
            : []
          for (const doctor of candidates) {
            if (!doctor.email) continue
            const activeNow = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
            if (!activeNow) {
              summary.skippedCutoff += 1
              break
            }
            if (dryRun) {
              summary.step5EmailSent += 1
              emailSentForRequest += 1
              continue
            }

            const reserved = await reserveEscalationLedgerRow(admin, {
              dispatchRequestId: req.dispatch_request_id,
              step: 'min_5_email',
              doctorId: doctor.doctor_id,
              channel: 'email',
              country: req.care_country,
              fundingSource: req.funding_source,
              metadata: { cooldown_minutes: doctor.cooldown_minutes },
            })
            if (reserved.duplicate) {
              summary.skippedDuplicate += 1
              continue
            }
            if (!reserved.id) continue

            const sendOutcome = await adapters.sendEmail({
              email: doctor.email,
              subject: copy.subject,
              text: copy.text,
              html: copy.html,
              country: req.care_country,
            })
            if (sendOutcome.ok) {
              await updateEscalationLedgerRow(admin, reserved.id, {
                status: 'sent',
                providerStatus: sendOutcome.providerStatus ?? 'sent',
                sentAt: nowFn().toISOString(),
              })
              summary.step5EmailSent += 1
              emailSentForRequest += 1
            } else {
              await updateEscalationLedgerRow(admin, reserved.id, {
                status: 'failed',
                providerStatus: sendOutcome.providerStatus ?? 'failed',
                providerErrorCode: sendOutcome.errorCode ?? 'EMAIL_FAILED',
              })
              summary.failed += 1
            }
          }
        }
      }
    }

    // Minute 10: Live operational status alert to Eduardo via Telegram + persisted record
    if (dueSteps.includes('min_10_ops_telegram')) {
      const stillSearching = await checkRequestStillSearching(admin, req.dispatch_request_id, nowFn().getTime())
      if (!stillSearching) {
        summary.skippedCutoff += 1
        continue
      }

      const nowIso = nowFn().toISOString()
      const waitingMinutes = Math.floor(req.waiting_seconds / 60)
      const opsMetadata = {
        waiting_minutes: waitingMinutes,
        fresh_on_duty_count: req.fresh_on_duty_count,
        push_sent_count: pushSentForRequest,
        whatsapp_sent_count: whatsappSentForRequest,
        email_sent_count: emailSentForRequest,
        recorded_at: nowIso,
      }

      if (dryRun) {
        summary.step10TelegramSent += 1
        continue
      }

      const reserved = await reserveEscalationLedgerRow(admin, {
        dispatchRequestId: req.dispatch_request_id,
        step: 'min_10_ops_telegram',
        doctorId: null,
        channel: 'telegram',
        country: req.care_country,
        fundingSource: req.funding_source,
        metadata: opsMetadata,
      })
      if (reserved.duplicate) {
        summary.skippedDuplicate += 1
        continue
      }
      if (!reserved.id) continue

      const telegramText = buildEduardoTelegramAlert({
        requestId: req.dispatch_request_id,
        country: req.care_country,
        waitingMinutes,
        fundingSource: req.funding_source,
        freshOnDutyCount: req.fresh_on_duty_count,
        pushSentCount: pushSentForRequest,
        whatsappSentCount: whatsappSentForRequest,
        emailSentCount: emailSentForRequest,
        timestampIso: nowIso,
      })

      const tgOutcome = await adapters.sendTelegram({ text: telegramText })
      if (tgOutcome.ok) {
        await updateEscalationLedgerRow(admin, reserved.id, {
          status: 'sent',
          providerStatus: tgOutcome.providerStatus ?? 'accepted_by_telegram',
          sentAt: nowFn().toISOString(),
          metadata: opsMetadata,
        })
        summary.step10TelegramSent += 1
      } else if (tgOutcome.errorCode === 'TELEGRAM_NOT_CONFIGURED') {
        await updateEscalationLedgerRow(admin, reserved.id, {
          status: 'skipped_disabled',
          providerErrorCode: 'TELEGRAM_NOT_CONFIGURED',
          metadata: opsMetadata,
        })
        summary.step10RecordedWithoutTelegram += 1
      } else {
        await updateEscalationLedgerRow(admin, reserved.id, {
          status: 'failed',
          providerStatus: tgOutcome.providerStatus ?? 'failed',
          providerErrorCode: tgOutcome.errorCode ?? 'TELEGRAM_FAILED',
          metadata: opsMetadata,
        })
        summary.failed += 1
      }
    }
  }

  return summary
}
