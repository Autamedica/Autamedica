package com.autamedica.android.domain.model

import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.util.Locale

/**
 * Policy #1429: bookable agenda requires recent clinician presence or explicit
 * reconfirmation within 14 days; live dispatch heartbeat stays at 120 seconds.
 */
const val AGENDA_RECENT_PRESENCE_DAYS = 14L
const val DISPATCH_LIVE_PRESENCE_SECONDS = 120L

private const val FUTURE_CLOCK_SKEW_MINUTES = 5L

private val PAID_APPOINTMENT_NOTIFICATION_TYPES = setOf(
    "event_appointment_payment_confirmed",
    "appointment_payment_confirmed",
)

data class DoctorPresenceConfirmation(
    val online: Boolean,
    val lastSeenAt: String? = null,
)

/**
 * Live attendance surface aligned with #1430:
 * - [WAITING_DOCTOR]: patient waiting for the doctor (`esperando_medico`).
 * - [WAITING_PATIENT]: doctor waiting for the patient (`esperando_paciente`).
 * - [IN_ATTENDANCE]: active teleconsultation (`en_atencion`).
 * - [READY_WAITING]: inside the window without presence (`sin_presencia`).
 * - [NONE]: outside live attendance window or terminal status.
 */
enum class LiveAttendanceState {
    WAITING_DOCTOR,
    WAITING_PATIENT,
    IN_ATTENDANCE,
    READY_WAITING,
    NONE,
}

/**
 * Anonymized reachability denominator for the patient booking directory (#1429 / #1493).
 * Never stores names, IDs, emails, or phone numbers.
 */
data class AgendaReachabilitySummary(
    val totalDirectoryDoctors: Int,
    val reachableDoctors: Int,
    val withRecentPresence: Int,
    val pausedOrStaleDoctors: Int,
    val policyWindowDays: Long = AGENDA_RECENT_PRESENCE_DAYS,
)

fun parsePresenceInstantOrNull(raw: String?): Instant? {
    val trimmed = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    return runCatching { OffsetDateTime.parse(trimmed).toInstant() }
        .recoverCatching { Instant.parse(trimmed) }
        .getOrNull()
}

fun isDoctorPresenceRecent(
    lastSeenAt: String?,
    now: Instant = Instant.now(),
    maxAgeDays: Long = AGENDA_RECENT_PRESENCE_DAYS,
): Boolean {
    val seenInstant = parsePresenceInstantOrNull(lastSeenAt) ?: return false
    val earliestAllowed = now.minus(Duration.ofDays(maxAgeDays.coerceAtLeast(1L)))
    val latestAllowed = now.plus(Duration.ofMinutes(FUTURE_CLOCK_SKEW_MINUTES))
    return !seenInstant.isBefore(earliestAllowed) && !seenInstant.isAfter(latestAllowed)
}

/**
 * #1429 aggregates presence, reconfirmation, duty and availability edits on the server.
 * Only new bookings need this evidence. Missing signals never prove availability.
 */
internal fun hasBookableAgenda(
    agendaPaused: Boolean,
    hasRecentPresence: Boolean?,
    lastSeenAt: String?,
    now: Instant = Instant.now(),
    maxAgeDays: Long = AGENDA_RECENT_PRESENCE_DAYS,
): Boolean = !agendaPaused && (hasRecentPresence ?: isDoctorPresenceRecent(lastSeenAt, now, maxAgeDays))

fun filterDoctorsByRecentPresencePolicy(
    doctors: List<DoctorBookingInfo>,
    now: Instant = Instant.now(),
    maxAgeDays: Long = AGENDA_RECENT_PRESENCE_DAYS,
): Pair<List<DoctorBookingInfo>, AgendaReachabilitySummary> {
    val bookable = doctors.filter { doctor ->
        hasBookableAgenda(doctor.agendaPaused, doctor.hasRecentPresence, doctor.lastSeenAt, now, maxAgeDays)
    }

    val summary = AgendaReachabilitySummary(
        totalDirectoryDoctors = doctors.size,
        reachableDoctors = bookable.size,
        withRecentPresence = bookable.size,
        pausedOrStaleDoctors = (doctors.size - bookable.size).coerceAtLeast(0),
        policyWindowDays = maxAgeDays,
    )
    return bookable to summary
}

fun selectUnreadPaidAppointmentNotices(
    notifications: List<PortalNotification>,
    doctorUserId: String,
): List<PortalNotification> = notifications.filter { notification ->
    doctorUserId.isNotBlank() && notification.userId == doctorUserId &&
        notification.audience == "doctor" && !notification.isRead &&
        notification.type?.trim()?.lowercase(Locale.ROOT) in PAID_APPOINTMENT_NOTIFICATION_TYPES
}
