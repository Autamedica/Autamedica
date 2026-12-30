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
 * - [WAITING_DOCTOR]: patient waiting / call ringing, clinician not connected yet (`esperando_medico`).
 * - [IN_ATTENDANCE]: active teleconsultation or in-progress appointment (`en_atencion`).
 * - [READY_WAITING]: confirmed/scheduled joinable appointment inside window (`sin_presencia`).
 * - [NONE]: outside live attendance window or terminal status.
 */
enum class LiveAttendanceState {
    WAITING_DOCTOR,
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
 * Applies policy #1429 to the bookable doctor directory without mutating stored
 * doctor availability, public profiles, or already-confirmed appointments.
 *
 * - A doctor explicitly marked `agendaPaused` or `hasRecentPresence == false` is
 *   always excluded from new bookings.
 * - A doctor with a `lastSeenAt` timestamp is bookable only if it falls within
 *   [maxAgeDays].
 * - When the directory payload includes presence signals for at least one doctor,
 *   doctors with missing presence signals are treated as stale and excluded.
 * - When the directory comes from a legacy RPC response that omits presence fields
 *   entirely, existing doctors remain bookable until the backend migration lands
 *   so payments and reservations never break.
 */
fun filterDoctorsByRecentPresencePolicy(
    doctors: List<DoctorBookingInfo>,
    now: Instant = Instant.now(),
    maxAgeDays: Long = AGENDA_RECENT_PRESENCE_DAYS,
): Pair<List<DoctorBookingInfo>, AgendaReachabilitySummary> {
    val directoryCarriesPresenceSignals = doctors.any {
        it.hasRecentPresence != null || !it.lastSeenAt.isNullOrBlank() || it.agendaPaused
    }

    var withRecentPresence = 0
    val bookable = mutableListOf<DoctorBookingInfo>()

    for (doctor in doctors) {
        val recentByTimestamp = isDoctorPresenceRecent(doctor.lastSeenAt, now, maxAgeDays)
        val hasVerifiedRecentPresence = !doctor.agendaPaused && when {
            doctor.hasRecentPresence != null -> doctor.hasRecentPresence
            !doctor.lastSeenAt.isNullOrBlank() -> recentByTimestamp
            else -> false
        }
        if (hasVerifiedRecentPresence) {
            withRecentPresence += 1
        }

        val isReachable = when {
            doctor.agendaPaused -> false
            doctor.hasRecentPresence != null -> doctor.hasRecentPresence
            !doctor.lastSeenAt.isNullOrBlank() -> recentByTimestamp
            directoryCarriesPresenceSignals -> false
            else -> true
        }
        if (isReachable) {
            bookable += doctor
        }
    }

    val summary = AgendaReachabilitySummary(
        totalDirectoryDoctors = doctors.size,
        reachableDoctors = bookable.size,
        withRecentPresence = withRecentPresence,
        pausedOrStaleDoctors = (doctors.size - bookable.size).coerceAtLeast(0),
        policyWindowDays = maxAgeDays,
    )
    return bookable to summary
}

fun selectUnreadPaidAppointmentNotices(
    notifications: List<PortalNotification>,
): List<PortalNotification> = notifications.filter { notification ->
    !notification.isRead &&
        notification.type?.trim()?.lowercase(Locale.ROOT) in PAID_APPOINTMENT_NOTIFICATION_TYPES
}
