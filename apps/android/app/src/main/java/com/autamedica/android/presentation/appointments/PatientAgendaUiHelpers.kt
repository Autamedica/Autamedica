package com.autamedica.android.presentation.appointments

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import java.time.OffsetDateTime
import java.time.ZoneId

internal enum class PatientAgendaMoment {
    JOIN_NOW,
    NEXT_APPOINTMENT,
    EMPTY_BOOKING,
}

internal enum class BookingDecisionStage {
    SELECT_DOCTOR,
    SELECT_DATE_AND_SLOT,
    CONFIRM_BOOKING,
}

internal data class PatientAgendaPartition(
    val moment: PatientAgendaMoment,
    val nextAppointment: Appointment?,
    val otherUpcomingAppointments: List<Appointment>,
    val pastAppointments: List<Appointment>,
)

private val ACTIVE_PATIENT_STATUSES = setOf(
    AppointmentStatus.SCHEDULED,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.IN_PROGRESS,
    AppointmentStatus.PAYMENT_PENDING,
)

internal fun isAppointmentJoinableNow(
    appointment: Appointment,
    joinableAppointmentIds: Set<String>,
    now: OffsetDateTime = OffsetDateTime.now(),
): Boolean = appointment.isTelemedicineJoinCandidate(now) || appointment.id in joinableAppointmentIds

internal fun partitionPatientAppointments(
    appointments: List<Appointment>,
    joinableAppointmentIds: Set<String>,
    now: OffsetDateTime = OffsetDateTime.now(),
    targetZone: ZoneId = ZoneId.systemDefault(),
): PatientAgendaPartition {
    val activeCutoff = now.minusMinutes(30)
    val active = mutableListOf<Appointment>()
    val past = mutableListOf<Appointment>()

    appointments.forEach { apt ->
        val parsedStart = parseAppointmentDateTime(apt.startTime, targetZone)
        val isJoinable = isAppointmentJoinableNow(apt, joinableAppointmentIds, now)
        val isActive = apt.status in ACTIVE_PATIENT_STATUSES && (
            apt.status == AppointmentStatus.IN_PROGRESS ||
                isJoinable ||
                parsedStart?.isAfter(activeCutoff) == true
            )
        if (isActive) {
            active.add(apt)
        } else {
            past.add(apt)
        }
    }

    val sortedActive = active.sortedWith(
        compareByDescending<Appointment> { isAppointmentJoinableNow(it, joinableAppointmentIds, now) }
            .thenBy { parseAppointmentDateTime(it.startTime, targetZone)?.toInstant()?.toEpochMilli() ?: Long.MAX_VALUE }
    )
    val sortedPast = past.sortedByDescending {
        parseAppointmentDateTime(it.startTime, targetZone)?.toInstant()?.toEpochMilli() ?: Long.MIN_VALUE
    }

    val next = sortedActive.firstOrNull()
    val moment = when {
        next == null -> PatientAgendaMoment.EMPTY_BOOKING
        isAppointmentJoinableNow(next, joinableAppointmentIds, now) -> PatientAgendaMoment.JOIN_NOW
        else -> PatientAgendaMoment.NEXT_APPOINTMENT
    }

    return PatientAgendaPartition(
        moment = moment,
        nextAppointment = next,
        otherUpcomingAppointments = sortedActive.drop(1),
        pastAppointments = sortedPast,
    )
}

internal fun resolveBookingDecisionStage(
    selectedDoctor: DoctorBookingInfo?,
    selectedSlot: String?,
): BookingDecisionStage = when {
    selectedDoctor == null -> BookingDecisionStage.SELECT_DOCTOR
    selectedSlot == null -> BookingDecisionStage.SELECT_DATE_AND_SLOT
    else -> BookingDecisionStage.CONFIRM_BOOKING
}

internal fun shouldAutoExpandBooking(
    isDoctor: Boolean,
    isLoading: Boolean,
    hasActiveAppointments: Boolean,
    hasAutoExpanded: Boolean,
): Boolean = !isDoctor && !isLoading && !hasActiveAppointments && !hasAutoExpanded

internal fun cleanPatientAppointmentNotes(notes: String?): String {
    if (notes.isNullOrBlank()) return ""
    val cleaned = notes
        .replace(Regex("\\[INVITADO:[^\\]]+\\]", RegexOption.IGNORE_CASE), "")
        .replace(
            Regex("(?i)^(Videoconsulta|Teleconsulta|Consulta|Turno)(?:\\s+m[eé]dica)?(?:\\s+de\\s+.*?)?\\s+(con|com)\\s+.*?$"),
            "",
        )
        .trim()

    if (cleaned.equals("Consulta programada", ignoreCase = true) ||
        cleaned.equals("Videoconsulta médica", ignoreCase = true) ||
        cleaned.equals("Teleconsulta médica", ignoreCase = true)
    ) {
        return ""
    }
    return cleaned
}
