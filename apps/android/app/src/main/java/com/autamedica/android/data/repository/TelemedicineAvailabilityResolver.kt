package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate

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

private val nonLiveAppointmentStatuses = setOf(
    AppointmentStatus.COMPLETED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
    AppointmentStatus.PAYMENT_PENDING,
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

/**
 * Derives live clinician-facing attendance status (#1430 / #1493) from authoritative
 * appointment, `telemedicine_sessions`, and `calls` states.
 */
internal fun deriveLiveAttendanceStates(
    appointments: List<Appointment>,
    legacyCalls: List<LegacyCallReference>,
    liveSessions: List<LiveSessionReference>,
): Map<String, LiveAttendanceState> {
    val sessionsByAppointment = liveSessions
        .mapNotNull { session ->
            val aptId = session.appointmentId?.trim()?.takeIf(String::isNotEmpty) ?: return@mapNotNull null
            aptId to session.status.trim().lowercase()
        }
        .groupBy({ it.first }, { it.second })

    val callsByKey = mutableMapOf<String, MutableList<String>>()
    legacyCalls.forEach { call ->
        val normalizedStatus = call.status.trim().lowercase()
        listOfNotNull(call.id, call.roomId, call.appointmentId)
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .forEach { key ->
                callsByKey.getOrPut(key) { mutableListOf() }.add(normalizedStatus)
            }
    }

    val result = linkedMapOf<String, LiveAttendanceState>()
    for (appointment in appointments) {
        if (appointment.status in nonLiveAppointmentStatuses) continue

        val sessionStatuses = sessionsByAppointment[appointment.id].orEmpty()
        val meetingIdentifier = extractMeetingIdentifier(appointment.meetingUrl)
        val callStatuses = buildList {
            addAll(callsByKey[appointment.id].orEmpty())
            if (meetingIdentifier != null) {
                addAll(callsByKey[meetingIdentifier].orEmpty())
            }
        }

        val state = when {
            appointment.status == AppointmentStatus.IN_PROGRESS ||
                "in_progress" in sessionStatuses ||
                callStatuses.any { it in connectedLegacyCallStatuses } -> LiveAttendanceState.IN_ATTENDANCE
            "waiting" in sessionStatuses ||
                callStatuses.any { it in waitingLegacyCallStatuses } -> LiveAttendanceState.WAITING_DOCTOR
            appointment.isTelemedicineJoinCandidate() &&
                "scheduled" in sessionStatuses -> LiveAttendanceState.READY_WAITING
            else -> LiveAttendanceState.NONE
        }
        if (state != LiveAttendanceState.NONE) {
            result[appointment.id] = state
        }
    }
    return result
}
