/**
 * CQRS Read Model: Patient Notification Feed
 *
 * Query que agrega notificaciones de múltiples fuentes
 * (turnos, reportes, comunidad) en un feed unificado.
 * Solo lectura — no muta estado.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import type { Locale } from '@/i18n/index'
import {
  DEFAULT_FALLBACK_TIMEZONE,
  formatAppointmentSchedule,
  getAppointmentStatusMeta,
  getAppointmentTypeLabel,
} from '@/i18n/patient-localization'

export interface NotificationItem {
  id: string
  type: 'appointment' | 'report' | 'community'
  title: string
  body: string
  createdAt: string
  read: boolean
  dedupeKey: string
  link?: string
}

export interface NotificationFeedView {
  items: NotificationItem[]
  unreadCount: number
  totalCount: number
}

export async function queryNotificationFeed(
  supabase: SupabaseClient,
  patientId: string,
  limit = 24,
  options?: { locale?: Locale; timeZone?: string },
): Promise<NotificationFeedView> {
  const locale: Locale = options?.locale === 'pt' ? 'pt' : 'es'
  const isPt = locale === 'pt'
  const timeZone = options?.timeZone ?? DEFAULT_FALLBACK_TIMEZONE

  const [apptResult, reportsResult, commentsResult] = await Promise.all([
    supabase
      .from('appointments')
      .select('id, start_time, status, type, doctor_id')
      .eq('patient_id', patientId)
      .order('start_time', { ascending: false })
      .limit(10),

    supabase
      .from('medical_records')
      .select('id, created_at, type, doctor_id')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(8),

    supabase
      .from('community_comments')
      .select('id, created_at, content, post_id')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(12),
  ])

  const items: NotificationItem[] = []

  for (const appt of apptResult.data ?? []) {
    const statusLabel = getAppointmentStatusMeta(appt.status, locale).label
    const formatted = formatAppointmentSchedule(appt.start_time, {
      locale,
      timeZone,
      weekday: 'short',
      month: 'short',
      alwaysShowTimeZone: true,
    })
    items.push({
      id: `appt-${appt.id}`,
      type: 'appointment',
      title: isPt ? `Consulta: ${statusLabel}` : `Turno: ${statusLabel}`,
      body: `${getAppointmentTypeLabel(appt.type, locale)} — ${formatted.fullLabel}`,
      createdAt: appt.start_time,
      read: false,
      dedupeKey: `appt:${appt.id}`,
      link: `/patients/appointments?appointmentId=${appt.id}`,
    })
  }

  for (const report of reportsResult.data ?? []) {
    items.push({
      id: `report-${report.id}`,
      type: 'report',
      title: isPt ? 'Novo relatório médico' : 'Nuevo informe médico',
      body: report.type ?? 'Consulta',
      createdAt: report.created_at,
      read: false,
      dedupeKey: `report:${report.id}`,
      link: '/patients/reports',
    })
  }

  for (const comment of commentsResult.data ?? []) {
    items.push({
      id: `comment-${comment.id}`,
      type: 'community',
      title: isPt ? 'Novo comentário' : 'Nuevo comentario',
      body: (comment.content ?? '').slice(0, 80),
      createdAt: comment.created_at,
      read: false,
      dedupeKey: `comment:${comment.id}`,
      link: '/patients/community',
    })
  }

  const deduped = new Map<string, NotificationItem>()
  for (const item of items) {
    if (!deduped.has(item.dedupeKey)) deduped.set(item.dedupeKey, item)
  }

  const sorted = [...deduped.values()]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit)

  logger.info(`[query:notification-feed] patient=${patientId} items=${sorted.length}`)

  return {
    items: sorted,
    unreadCount: sorted.filter((i) => !i.read).length,
    totalCount: sorted.length,
  }
}
