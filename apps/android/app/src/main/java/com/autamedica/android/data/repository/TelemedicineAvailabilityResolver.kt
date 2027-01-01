package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import com.autamedica.android.domain.model.parsePresenceInstantOrNull
import java.time.OffsetDateTime

internal data class LegacyCallReference(
    val id: String,
    val roomId: String,
    val status: String,
    val appointmentId: String? = null,
)

internal data class LiveSessionReference(
    val appointmentId: String?,
    val status: String,
)

private val waitingLegacyCallStatuses = setOf(
    "requested",
    "ringing",
    "accepted",
    "connecting",
)

private val connectedLegacyCallStatuses = setOf(
    "connected",
)

private val activeLegacyCallStatuses = waitingLegacyCallStatuses + connectedLegacyCallStatuses

private val activeLiveSessionStatuses = setOf(
    "scheduled",
    "waiting",
    "in_progress",
)

internal fun extractMeetingIdentifier(meetingUrl: String?): String? {
    val trimmed = meetingUrl?.trim().orEmpty()
    if (trimmed.isEmpty()) return null

    return trimmed
        .substringAfterLast('/')
        .substringBefore('?')
        .substringBefore('#')
        .trim()
        .ifEmpty { null }
}

internal fun deriveJoinableAppointmentIds(
    appointments: List<Appointment>,
    legacyCalls: List<LegacyCallReference>,
    liveSessions: List<LiveSessionReference>,
): Set<String> {
    val activeLegacyIdentifiers = legacyCalls
        .filter { it.status.trim().lowercase() in activeLegacyCallStatuses }
        .flatMap { listOfNotNull(it.id, it.roomId, it.appointmentId) }
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .toSet()

    val activeLiveAppointmentIds = liveSessions
        .filter { it.status.trim().lowercase() in activeLiveSessionStatuses }
        .mapNotNull { it.appointmentId?.trim()?.takeIf(String::isNotEmpty) }
        .toSet()

    return appointments
        .asSequence()
        .filter { it.isTelemedicineJoinCandidate() }
        .filter { appointment ->
            appointment.id in activeLiveAppointmentIds ||
                appointment.id in activeLegacyIdentifiers ||
                extractMeetingIdentifier(appointment.meetingUrl) in activeLegacyIdentifiers
        }
        .map { it.id }
        .toSet()
}

/** Keep polling scoped to current visits, independently of permission to join a room. */
internal fun liveAttendanceCandidates(
    appointments: List<Appointment>,
    now: OffsetDateTime = OffsetDateTime.now(),
): List<Appointment> = appointments.filter { appointment ->
    if (!appointment.isTelemedicineJoinCandidate(now)) return@filter false
    if (appointment.status == AppointmentStatus.IN_PROGRESS) return@filter true
    val end = parsePresenceInstantOrNull(appointment.endTime)
        ?: parsePresenceInstantOrNull(appointment.startTime)?.plusSeconds(
            (appointment.durationMinutes?.toLong() ?: DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES) * 60,
        )
    end != null && end.isAfter(now.toInstant())
}.distinctBy { it.id }
