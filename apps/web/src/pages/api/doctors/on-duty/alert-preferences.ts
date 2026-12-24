import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { logger } from '@autamedica/shared'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { badRequest, internalError, jsonOk, notFound } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

const DEFAULT_PREFERENCES = {
  queueInvitePushEnabled: false,
  queueInviteWhatsappEnabled: false,
  queueInviteEmailEnabled: false,
  cooldownMinutes: 15,
} as const

const PatchDoctorAlertPreferencesSchema = z
  .object({
    queueInvitePushEnabled: z.boolean().optional(),
    queueInviteWhatsappEnabled: z.boolean().optional(),
    queueInviteEmailEnabled: z.boolean().optional(),
    cooldownMinutes: z.number().int().min(5).max(120).optional(),
  })
  .refine(
    (value) =>
      value.queueInvitePushEnabled !== undefined ||
      value.queueInviteWhatsappEnabled !== undefined ||
      value.queueInviteEmailEnabled !== undefined ||
      value.cooldownMinutes !== undefined,
    { message: 'At least one preference field is required' },
  )

interface DoctorAlertPrefRow {
  queue_invite_push_enabled: boolean
  queue_invite_whatsapp_enabled: boolean
  queue_invite_email_enabled: boolean
  cooldown_minutes: number
}

function toResponsePayload(row: DoctorAlertPrefRow | null) {
  return {
    queueInvitePushEnabled:
      typeof row?.queue_invite_push_enabled === 'boolean'
        ? row.queue_invite_push_enabled
        : DEFAULT_PREFERENCES.queueInvitePushEnabled,
    queueInviteWhatsappEnabled:
      typeof row?.queue_invite_whatsapp_enabled === 'boolean'
        ? row.queue_invite_whatsapp_enabled
        : DEFAULT_PREFERENCES.queueInviteWhatsappEnabled,
    queueInviteEmailEnabled:
      typeof row?.queue_invite_email_enabled === 'boolean'
        ? row.queue_invite_email_enabled
        : DEFAULT_PREFERENCES.queueInviteEmailEnabled,
    cooldownMinutes:
      typeof row?.cooldown_minutes === 'number'
        ? row.cooldown_minutes
        : DEFAULT_PREFERENCES.cooldownMinutes,
  }
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const { data: doctor, error: docError } = await admin
      .from('doctors')
      .select('id')
      .eq('user_id', auth.user.id)
      .maybeSingle()

    if (docError) return internalError('doctor_lookup_failed')
    if (!doctor?.id) return notFound('doctor_profile_not_found')

    const { data, error } = await admin
      .from('doctor_dispatch_alert_preferences')
      .select(
        'queue_invite_push_enabled, queue_invite_whatsapp_enabled, queue_invite_email_enabled, cooldown_minutes',
      )
      .eq('doctor_id', doctor.id)
      .maybeSingle()

    if (error) {
      logger.error('[api/doctors/on-duty/alert-preferences] GET failed', {
        code: error.code ?? 'INTERNAL',
      })
      return internalError('doctor_alert_preferences_read_failed')
    }

    return jsonOk(toResponsePayload((data as DoctorAlertPrefRow | null) ?? null))
  } catch (err) {
    logger.error('[api/doctors/on-duty/alert-preferences] GET error', err)
    return internalError('doctor_alert_preferences_read_failed')
  }
}

export const PATCH: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const body = (await request.json().catch(() => null)) as unknown
  const parsed = PatchDoctorAlertPreferencesSchema.safeParse(body)
  if (!parsed.success) {
    return badRequest('invalid_doctor_alert_preferences')
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const { data: doctor, error: docError } = await admin
      .from('doctors')
      .select('id')
      .eq('user_id', auth.user.id)
      .maybeSingle()

    if (docError) return internalError('doctor_lookup_failed')
    if (!doctor?.id) return notFound('doctor_profile_not_found')

    const { data: current, error: readError } = await admin
      .from('doctor_dispatch_alert_preferences')
      .select(
        'queue_invite_push_enabled, queue_invite_whatsapp_enabled, queue_invite_email_enabled, cooldown_minutes',
      )
      .eq('doctor_id', doctor.id)
      .maybeSingle()

    if (readError) return internalError('doctor_alert_preferences_read_failed')

    const currentRow = (current as DoctorAlertPrefRow | null) ?? null
    const nextRow = {
      doctor_id: doctor.id,
      user_id: auth.user.id,
      queue_invite_push_enabled:
        parsed.data.queueInvitePushEnabled ??
        currentRow?.queue_invite_push_enabled ??
        DEFAULT_PREFERENCES.queueInvitePushEnabled,
      queue_invite_whatsapp_enabled:
        parsed.data.queueInviteWhatsappEnabled ??
        currentRow?.queue_invite_whatsapp_enabled ??
        DEFAULT_PREFERENCES.queueInviteWhatsappEnabled,
      queue_invite_email_enabled:
        parsed.data.queueInviteEmailEnabled ??
        currentRow?.queue_invite_email_enabled ??
        DEFAULT_PREFERENCES.queueInviteEmailEnabled,
      cooldown_minutes:
        parsed.data.cooldownMinutes ??
        currentRow?.cooldown_minutes ??
        DEFAULT_PREFERENCES.cooldownMinutes,
      updated_at: new Date().toISOString(),
    }

    const { data: saved, error: saveError } = await admin
      .from('doctor_dispatch_alert_preferences')
      .upsert(nextRow, { onConflict: 'doctor_id' })
      .select(
        'queue_invite_push_enabled, queue_invite_whatsapp_enabled, queue_invite_email_enabled, cooldown_minutes',
      )
      .single()

    if (saveError || !saved) {
      logger.error('[api/doctors/on-duty/alert-preferences] PATCH save failed', {
        code: saveError?.code ?? 'INTERNAL',
      })
      return internalError('doctor_alert_preferences_save_failed')
    }

    return jsonOk(toResponsePayload(saved as DoctorAlertPrefRow))
  } catch (err) {
    logger.error('[api/doctors/on-duty/alert-preferences] PATCH error', err)
    return internalError('doctor_alert_preferences_save_failed')
  }
}
