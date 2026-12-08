package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.DoctorStats
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale

internal data class DoctorStatsAppointmentSample(
    val id: String,
    val status: String,
    val startTime: String?,
)

internal data class DoctorStatsDispatchSample(
    val id: String,
    val callEndedAt: String?,
)

/**
 * Computes [DoctorStats] locally from appointment and completed-dispatch rows using
 * exact half-open local-day bounds `[todayStart, todayEnd)` and `[weekStart, todayEnd)`.
 *
 * Avoids relying on duplicate-column `gte` + `lt` PostgREST filter calls in supabase-kt,
 * where the second filter on the same column (`lt("start_time", todayEnd)`) can be dropped
 * and cause tomorrow's appointments to inflate today's counters.
 */
internal fun computeDoctorStats(
    appointments: List<DoctorStatsAppointmentSample>,
    completedDispatches: List<DoctorStatsDispatchSample>,
    totalPatients: Int,
    today: LocalDate,
    now: Instant,
    zone: ZoneId = ZoneId.systemDefault(),
): DoctorStats {
    val todayStart = today.atStartOfDay(zone).toInstant()
    val todayEnd = today.plusDays(1).atStartOfDay(zone).toInstant()
    val weekStart = today.minusDays(6).atStartOfDay(zone).toInstant()

    var todayAppointments = 0
    var completedAppointmentsToday = 0
    var cancelledToday = 0
    var pendingAppointments = 0
    var weeklyAppointments = 0

    for (appt in appointments) {
        val startInstant = parseStatsInstantOrNull(appt.startTime) ?: continue
        val normalizedStatus = appt.status.trim().lowercase(Locale.ROOT)
        val isCancelled = normalizedStatus == "cancelled"
        val isToday = isWithinHalfOpen(startInstant, todayStart, todayEnd)
        val isWithinWeek = isWithinHalfOpen(startInstant, weekStart, todayEnd)

        if (isToday) {
            if (isCancelled) {
                cancelledToday += 1
            } else {
                todayAppointments += 1
                if (normalizedStatus == "completed") {
                    completedAppointmentsToday += 1
                }
            }
        }

        if (isWithinWeek && !isCancelled) {
            weeklyAppointments += 1
        }

        if (
            !startInstant.isBefore(now) &&
            (normalizedStatus == "scheduled" || normalizedStatus == "confirmed")
        ) {
            pendingAppointments += 1
        }
    }

    val completedDispatchesToday = completedDispatches.count { dispatch ->
        val endedAt = parseStatsInstantOrNull(dispatch.callEndedAt) ?: return@count false
        isWithinHalfOpen(endedAt, todayStart, todayEnd)
    }

    return DoctorStats(
        todayAppointments = todayAppointments,
        pendingAppointments = pendingAppointments,
        completedToday = completedAppointmentsToday + completedDispatchesToday,
        totalPatients = totalPatients,
        weeklyAppointments = weeklyAppointments,
        cancelledToday = cancelledToday,
    )
}

private fun parseStatsInstantOrNull(raw: String?): Instant? {
    val trimmed = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    return runCatching { OffsetDateTime.parse(trimmed).toInstant() }.getOrNull()
}

private fun isWithinHalfOpen(instant: Instant, startInclusive: Instant, endExclusive: Instant): Boolean {
    return !instant.isBefore(startInclusive) && instant.isBefore(endExclusive)
}
