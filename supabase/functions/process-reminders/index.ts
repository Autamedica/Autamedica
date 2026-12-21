/**
 * Edge Function: process-reminders
 *
 * Procesa recordatorios pendientes de citas y los envía vía OpenClaw (WhatsApp).
 * También:
 * - reintenta reminders fallidos con backoff
 * - despacha ofertas de waitlist no enviadas
 * - expira ofertas vencidas
 * - marca citas vencidas como no_show
 */

import { createClient } from '@supabase/supabase-js'
import { withEdgeSentry } from '../_shared/sentry.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const OPENCLAW_URL = Deno.env.get('OPENCLAW_URL') ?? 'http://127.0.0.1:18789'
const OPENCLAW_TOKEN = Deno.env.get('OPENCLAW_TOKEN') ?? ''
const OPENCLAW_ACCOUNT = Deno.env.get('OPENCLAW_ACCOUNT') ?? 'autamedica'
const DRY_RUN = Deno.env.get('REMINDER_DRY_RUN') === 'true'
const BATCH_SIZE = 50
const MAX_REMINDER_RETRIES = 3
const BASE_RETRY_MINUTES = 5
const MAX_RETRY_MINUTES = 60

// deno-lint-ignore no-explicit-any -- this function uses dynamic PostgREST selects without generated database types.
type ReminderSupabaseClient = ReturnType<typeof createClient<any>>

interface WorkerResult {
  processed: number
  sent: number
  failed: number
  waitlistOffersSent: number
  waitlistExpired: number
  noShowsMarked: number
  errors: string[]
}

interface Reminder {
  id: string
  appointment_id: string
  channel: string
  scheduled_for: string
  retry_count?: number | null
}

Deno.serve(withEdgeSentry('process-reminders', async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 })
  }

  const authHeader = req.headers.get('Authorization')
  const expectedToken = Deno.env.get('CRON_SECRET') ?? ''

  if (!authHeader || authHeader !== `Bearer ${expectedToken}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const result: WorkerResult = {
    processed: 0,
    sent: 0,
    failed: 0,
    waitlistOffersSent: 0,
    waitlistExpired: 0,
    noShowsMarked: 0,
    errors: [],
  }

  try {
    const now = new Date().toISOString()
    const { data: reminders, error: fetchErr } = await supabase
      .from('appointment_reminders')
      .select('*')
      .eq('status', 'pending')
      .lte('scheduled_for', now)
      .or(`next_retry_at.is.null,next_retry_at.lte.${now}`)
      .order('scheduled_for', { ascending: true })
      .limit(BATCH_SIZE)

    if (fetchErr) throw new Error(`Fetch reminders: ${fetchErr.message}`)

    result.processed = reminders?.length ?? 0

    for (const reminder of reminders ?? []) {
      try {
        await processOneReminder(supabase, reminder as Reminder)
        result.sent++
      } catch (err) {
        result.failed++
        const msg = err instanceof Error ? err.message : 'Unknown'
        result.errors.push(`${(reminder as Reminder).id}: ${msg}`)
        await scheduleReminderRetry(supabase, reminder as Reminder, msg)
      }
    }

    const waitlistDispatch = await processUnsentWaitlistOffers(supabase)
    result.waitlistOffersSent = waitlistDispatch.sent
    result.errors.push(...waitlistDispatch.errors.map((err) => `Waitlist: ${err}`))

    const { data: expired } = await supabase
      .from('appointment_waitlist')
      .update({ status: 'expired' })
      .eq('status', 'offered')
      .lt('expires_at', now)
      .select('id')

    result.waitlistExpired = expired?.length ?? 0

    const { data: noShowCount, error: noShowErr } = await supabase.rpc('mark_overdue_appointments_no_show')
    if (noShowErr) {
      result.errors.push(`No-show reaper: ${noShowErr.message}`)
    } else {
      result.noShowsMarked = typeof noShowCount === 'number' ? noShowCount : 0
    }
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : 'Cycle failed')
  }

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}))

async function processOneReminder(
  supabase: ReminderSupabaseClient,
  reminder: Reminder,
): Promise<void> {
  const { data: appt, error: apptErr } = await supabase
    .from('appointments')
    .select(`
      id, start_time, type, status, location,
      patients!inner(id, user_id, care_country, timezone, profiles:profiles!inner(first_name, last_name, phone)),
      doctors!inner(id, user_id, care_country, timezone, profiles:profiles!inner(first_name, last_name))
    `)
    .eq('id', reminder.appointment_id)
    .single()

  if (apptErr || !appt) throw new Error(`Appointment ${reminder.appointment_id} not found`)

  if (appt.status === 'cancelled' || appt.status === 'no_show' || appt.status === 'completed') {
    await markReminderSent(supabase, reminder.id)
    return
  }

  const patient = (appt as Record<string, unknown>).patients as Record<string, unknown> | null
  const doctor = (appt as Record<string, unknown>).doctors as Record<string, unknown> | null
  const patientProfile = patient?.profiles as Record<string, string> | null
  const doctorProfile = doctor?.profiles as Record<string, string> | null
  const phone = patientProfile?.phone

  if (!phone) throw new Error('Patient has no phone')

  const startTime = new Date(appt.start_time as string)
  const hoursUntil = (startTime.getTime() - Date.now()) / (1000 * 60 * 60)
  const isPt = patient?.care_country === 'BR'
  const intlLocale = isPt ? 'pt-BR' : 'es-AR'
  const patientTimeZone = resolveValidTimeZone(patient?.timezone, isPt)
  const timeZoneLabel = formatTimeZoneTag(startTime, patientTimeZone)
  const patientName = patientProfile?.first_name ?? 'Paciente'
  const doctorName =
    [doctorProfile?.first_name, doctorProfile?.last_name].filter(Boolean).join(' ') ||
    (isPt ? 'Médico' : 'Doctor')
  const dateStr = startTime.toLocaleDateString(intlLocale, {
    timeZone: patientTimeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  const timeStr = startTime.toLocaleTimeString(intlLocale, {
    timeZone: patientTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const apptType = formatAppointmentTypeLabel((appt.type as string) ?? 'consultation', isPt)
  const location = appt.location as string | null

  const message = hoursUntil > 6
    ? buildReminder24h(patientName, doctorName, dateStr, timeStr, timeZoneLabel, apptType, location, isPt)
    : buildReminder2h(patientName, doctorName, timeStr, timeZoneLabel, location, isPt)

  if (DRY_RUN) {
    console.log(`[DRY RUN] reminder ${reminder.id} -> ${phone}: ${message.substring(0, 80)}...`)
    await markReminderSent(supabase, reminder.id)
    return
  }

  const res = await fetch(`${OPENCLAW_URL}/hooks/agent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENCLAW_TOKEN}`,
    },
    body: JSON.stringify({
      agentId: OPENCLAW_ACCOUNT,
      message: `Envía este mensaje exacto al paciente, sin modificar nada:\n\n${message}`,
      deliver: true,
      channel: reminder.channel === 'whatsapp' ? 'whatsapp' : reminder.channel,
      to: phone,
    }),
    signal: AbortSignal.timeout(30_000),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`OpenClaw HTTP ${res.status}: ${text}`)
  }

  await markReminderSent(supabase, reminder.id)
}

async function processUnsentWaitlistOffers(
  supabase: ReminderSupabaseClient,
): Promise<{ sent: number; errors: string[] }> {
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('appointment_waitlist')
    .select(`
      id,
      expires_at,
      offered_at,
      offered_start_time,
      offer_sent_at,
      patients!inner(id, user_id, care_country, timezone, profiles:profiles!inner(first_name, phone)),
      doctors!inner(id, user_id, care_country, timezone, profiles:profiles!inner(first_name, last_name))
    `)
    .eq('status', 'offered')
    .is('offer_sent_at', null)
    .gt('expires_at', now)
    .order('offered_at', { ascending: true })
    .limit(BATCH_SIZE)

  if (error) {
    throw new Error(`Fetch waitlist offers: ${error.message}`)
  }

  const result = { sent: 0, errors: [] as string[] }

  for (const rawOffer of data ?? []) {
    const offer = rawOffer as Record<string, unknown>
    const patient = offer.patients as Record<string, unknown> | null
    const doctor = offer.doctors as Record<string, unknown> | null
    const patientProfile = patient?.profiles as Record<string, string> | null
    const doctorProfile = doctor?.profiles as Record<string, string> | null
    const phone = patientProfile?.phone
    const offeredStartTime = offer.offered_start_time as string | null

    if (!phone) {
      result.errors.push(`Offer ${offer.id as string}: patient phone missing`)
      continue
    }

    if (!offeredStartTime) {
      result.errors.push(`Offer ${offer.id as string}: offered_start_time missing`)
      continue
    }

    const startsAt = new Date(offeredStartTime)
    const isPt = patient?.care_country === 'BR'
    const intlLocale = isPt ? 'pt-BR' : 'es-AR'
    const patientTimeZone = resolveValidTimeZone(patient?.timezone, isPt)
    const timeZoneLabel = formatTimeZoneTag(startsAt, patientTimeZone)
    const message = buildWaitlistOffer({
      patientName: patientProfile?.first_name ?? 'Paciente',
      doctorName:
        [doctorProfile?.first_name, doctorProfile?.last_name].filter(Boolean).join(' ') ||
        (isPt ? 'Médico' : 'Doctor'),
      date: startsAt.toLocaleDateString(intlLocale, {
        timeZone: patientTimeZone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
      time: startsAt.toLocaleTimeString(intlLocale, {
        timeZone: patientTimeZone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
      timeZoneLabel,
      expiresIn: formatExpiryWindow(offer.expires_at as string | null, isPt),
      isPt,
    })

    if (DRY_RUN) {
      await supabase
        .from('appointment_waitlist')
        .update({ offer_sent_at: new Date().toISOString() })
        .eq('id', offer.id as string)
      result.sent++
      continue
    }

    const res = await fetch(`${OPENCLAW_URL}/hooks/agent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENCLAW_TOKEN}`,
      },
      body: JSON.stringify({
        agentId: OPENCLAW_ACCOUNT,
        message: `Envía este mensaje exacto al paciente, sin modificar nada:\n\n${message}`,
        deliver: true,
        channel: 'whatsapp',
        to: phone,
      }),
      signal: AbortSignal.timeout(30_000),
    })

    if (!res.ok) {
      const text = await res.text()
      result.errors.push(`Offer ${offer.id as string}: OpenClaw HTTP ${res.status}: ${text}`)
      continue
    }

    await supabase
      .from('appointment_waitlist')
      .update({ offer_sent_at: new Date().toISOString() })
      .eq('id', offer.id as string)

    result.sent++
  }

  return result
}

async function scheduleReminderRetry(
  supabase: ReminderSupabaseClient,
  reminder: Reminder,
  errorMessage: string,
) {
  const nextAttempt = (reminder.retry_count ?? 0) + 1
  const exhausted = nextAttempt >= MAX_REMINDER_RETRIES
  const nextRetryAt = exhausted
    ? null
    : new Date(
      Date.now() + Math.min(BASE_RETRY_MINUTES * 2 ** Math.max(nextAttempt - 1, 0), MAX_RETRY_MINUTES) * 60 * 1000,
    ).toISOString()

  await supabase
    .from('appointment_reminders')
    .update({
      status: exhausted ? 'failed' : 'pending',
      retry_count: nextAttempt,
      next_retry_at: nextRetryAt,
      last_error: errorMessage,
    })
    .eq('id', reminder.id)
}

async function markReminderSent(
  supabase: ReminderSupabaseClient,
  id: string,
) {
  await supabase
    .from('appointment_reminders')
    .update({
      status: 'sent',
      sent_at: new Date().toISOString(),
      next_retry_at: null,
      last_error: null,
    })
    .eq('id', id)
}

function resolveValidTimeZone(candidate: unknown, isPt: boolean): string {
  const fallback = isPt ? 'America/Sao_Paulo' : 'America/Argentina/Buenos_Aires'
  if (typeof candidate !== 'string' || !candidate.trim()) return fallback
  const trimmed = candidate.trim()
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
    return trimmed
  } catch {
    return fallback
  }
}

function formatTimeZoneTag(date: Date, timeZone: string): string {
  if (timeZone === 'UTC') return 'UTC'
  const offsetPart = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
  }).formatToParts(date).find((part) => part.type === 'timeZoneName')?.value ?? ''
  const utcLabel = offsetPart ? offsetPart.replace(/^GMT/, 'UTC') : 'UTC'
  const cityLabel = timeZone.split('/').pop()?.replace(/_/g, ' ') ?? timeZone
  return `${cityLabel} (${utcLabel})`
}

function formatAppointmentTypeLabel(rawType: string, isPt: boolean): string {
  const labels: Record<string, { es: string; pt: string }> = {
    telemedicine: { es: 'Telemedicina', pt: 'Telemedicina' },
    consultation: { es: 'Consulta', pt: 'Consulta' },
    follow_up: { es: 'Seguimiento', pt: 'Acompanhamento' },
    emergency: { es: 'Emergencia', pt: 'Emergência' },
    lab_test: { es: 'Laboratorio', pt: 'Laboratório' },
  }
  return labels[rawType]?.[isPt ? 'pt' : 'es'] ?? (rawType || 'Consulta')
}

function formatExpiryWindow(expiresAt: string | null, isPt: boolean): string {
  if (!expiresAt) return isPt ? 'algumas horas' : 'unas horas'
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (diffMs <= 0) return isPt ? 'pouco tempo' : 'muy poco tiempo'
  const totalMinutes = Math.max(1, Math.round(diffMs / 60000))
  if (totalMinutes < 60) {
    return `${totalMinutes} ${totalMinutes === 1 ? 'minuto' : 'minutos'}`
  }
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes === 0 ? `${hours} ${hours === 1 ? 'hora' : 'horas'}` : `${hours}h ${minutes}m`
}

function buildReminder24h(
  patient: string,
  doctor: string,
  date: string,
  time: string,
  timeZoneLabel: string,
  type: string,
  location: string | null,
  isPt: boolean,
): string {
  const timeWithTz = `${time} (${timeZoneLabel})`
  if (isPt) {
    const loc = location ? `📍 *Local:* ${location}` : `💻 *Modalidade:* Telemedicina`
    return [
      `🏥 *Lembrete de consulta — AutaMedica*`, '',
      `Olá ${patient}, lembramos que você tem uma consulta amanhã:`, '',
      `👨‍⚕️ *Médico:* ${doctor}`,
      `📅 *Data:* ${date}`,
      `🕐 *Horário:* ${timeWithTz}`,
      `📋 *Tipo:* ${type}`,
      loc, '',
      `Responda:`,
      `✅ *CONFIRMO* — para confirmar presença`,
      `❌ *CANCELO* — para cancelar a consulta`, '',
      `_Se você não responder, a consulta permanece agendada._`,
    ].join('\n')
  }

  const loc = location ? `📍 *Ubicación:* ${location}` : `💻 *Modalidad:* Telemedicina`
  return [
    `🏥 *Recordatorio de turno — AutaMedica*`, '',
    `Hola ${patient}, te recordamos que tenés turno mañana:`, '',
    `👨‍⚕️ *Doctor:* ${doctor}`,
    `📅 *Fecha:* ${date}`,
    `🕐 *Hora:* ${timeWithTz}`,
    `📋 *Tipo:* ${type}`,
    loc, '',
    `Respondé:`,
    `✅ *CONFIRMO* — para confirmar asistencia`,
    `❌ *CANCELO* — para cancelar el turno`, '',
    `_Si no respondés, el turno se mantiene agendado._`,
  ].join('\n')
}

function buildReminder2h(
  patient: string,
  doctor: string,
  time: string,
  timeZoneLabel: string,
  location: string | null,
  isPt: boolean,
): string {
  const timeWithTz = `${time} (${timeZoneLabel})`
  if (isPt) {
    return [
      `⏰ *Consulta em 2 horas*`, '',
      `${patient}, sua consulta com Dr. ${doctor} é às ${timeWithTz}.`,
      location ? `📍 ${location}` : `💻 Acesse autamedica.com para entrar na videochamada.`,
    ].join('\n')
  }

  return [
    `⏰ *Turno en 2 horas*`, '',
    `${patient}, tu turno con Dr. ${doctor} es a las ${timeWithTz}.`,
    location ? `📍 ${location}` : `💻 Ingresá a autamedica.com para la videollamada.`,
  ].join('\n')
}

function buildWaitlistOffer(data: {
  patientName: string
  doctorName: string
  date: string
  time: string
  timeZoneLabel: string
  expiresIn: string
  isPt: boolean
}): string {
  const timeWithTz = `${data.time} (${data.timeZoneLabel})`
  if (data.isPt) {
    return [
      `🔔 *Horário disponível — AutaMedica*`,
      ``,
      `Olá ${data.patientName}, liberou um horário:`,
      ``,
      `👨‍⚕️ Dr. ${data.doctorName}`,
      `📅 ${data.date} às ${timeWithTz}`,
      ``,
      `⏳ Você tem ${data.expiresIn} para responder.`,
      ``,
      `Responda *ACEITO* para reservar a consulta.`,
    ].join('\n')
  }

  return [
    `🔔 *Turno disponible — AutaMedica*`,
    ``,
    `Hola ${data.patientName}, se liberó un turno:`,
    ``,
    `👨‍⚕️ Dr. ${data.doctorName}`,
    `📅 ${data.date} a las ${timeWithTz}`,
    ``,
    `⏳ Tenés ${data.expiresIn} para responder.`,
    ``,
    `Respondé *ACEPTO* para reservar el turno.`,
  ].join('\n')
}
