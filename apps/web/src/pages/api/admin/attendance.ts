import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, internalError, jsonOk, notFound } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  computeAdminPeriodRange,
  resolveAdminOperatorPreferences,
  type AdminPeriodPreset,
} from '@/lib/admin/operator-context'
import { isValidIanaTimeZone } from '@/i18n/patient-localization'
import { attendanceAdminService } from '@/lib/admin/services/attendance-admin.service'
import { attendanceBackendService } from '@/lib/calls/services/attendance.backend'

export const prerender = false

const ALLOWED_PERIODS = new Set<AdminPeriodPreset>([
  'today',
  'yesterday',
  'this_week',
  '7d',
  '30d',
  '90d',
  'custom',
])

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const url = new URL(request.url)
  const appointmentId = url.searchParams.get('appointmentId')?.trim()
  const periodParam = url.searchParams.get('period') ?? 'today'
  const fromParam = url.searchParams.get('from')
  const toParam = url.searchParams.get('to')
  const tzParam = url.searchParams.get('tz') ?? request.headers.get('x-admin-timezone')
  const qaScopeParam = url.searchParams.get('qaScope')
  const limitParam = Number(url.searchParams.get('limit') ?? '200')

  if (qaScopeParam !== null && !['real_only', 'all', 'qa_only'].includes(qaScopeParam)) {
    return badRequest('invalid_qa_scope')
  }

  if (tzParam && !isValidIanaTimeZone(tzParam)) {
    return badRequest('invalid_timezone')
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient

    if (appointmentId) {
      if (!UUID_PATTERN.test(appointmentId)) {
        return badRequest('invalid_appointment_id')
      }
      const record = await attendanceBackendService.getAppointmentAttendance(admin, appointmentId, {
        runtimeEnv: locals.runtime?.env,
      })
      if (!record) {
        return notFound('appointment_not_found')
      }
      return jsonOk(record)
    }

    if (!ALLOWED_PERIODS.has(periodParam as AdminPeriodPreset)) {
      return badRequest('invalid_period')
    }

    const operatorPrefs = resolveAdminOperatorPreferences({
      locale: locals.locale,
      timeZone: tzParam,
      cookieHeader: request.headers.get('cookie'),
      savedMetadata: (auth.user.user_metadata ?? null) as Record<string, unknown> | null,
    })

    const now = new Date()
    const range = computeAdminPeriodRange({
      preset: periodParam as AdminPeriodPreset,
      timeZone: operatorPrefs.timeZone,
      fromDate: fromParam,
      toDate: toParam,
      now,
    })

    const fromIso = range.startUtcIso ?? new Date(now.getTime() - 86_400_000).toISOString()
    const toIso = range.endUtcIso ?? new Date(now.getTime() + 86_400_000).toISOString()
    const safeLimit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.trunc(limitParam), 1), 500) : 200

    const report = await attendanceAdminService.getAdminAttendanceReport(admin, {
      fromIso,
      toIso,
      period: periodParam,
      timeZone: operatorPrefs.timeZone,
      qaScope: qaScopeParam,
      now,
      runtimeEnv: locals.runtime?.env,
      limit: safeLimit,
    })

    return jsonOk(report)
  } catch (error) {
    logger.error('[api/admin/attendance] GET failed', error)
    return internalError('attendance_report_unavailable')
  }
}
