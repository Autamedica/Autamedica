package com.autamedica.android.presentation.dashboard

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus

/**
 * Primary decision focus for the doctor home surface at the current moment.
 * Drives "next action first" ordering and keeps interruptions limited to items
 * that change the doctor's immediate decision.
 */
enum class DoctorMomentFocus {
    RESUME_ACCEPTED_CALL,
    JOIN_ACTIVE_APPOINTMENT,
    ATTEND_LIVE_RADAR,
    PREPARE_NEXT_APPOINTMENT,
    DAY_CLEAR,
}

enum class DoctorDashboardSection {
    NEXT_PATIENT,
    LIVE_RADAR,
    TODAY_AGENDA,
    QUICK_ACTIONS,
}

fun selectNextActiveAppointment(appointments: List<Appointment>): Appointment? =
    appointments.firstOrNull {
        it.status == AppointmentStatus.IN_PROGRESS ||
            it.status == AppointmentStatus.CONFIRMED ||
            it.status == AppointmentStatus.SCHEDULED
    }

fun resolveDoctorMomentFocus(
    acceptedDispatchRoomId: String?,
    nextAppointment: Appointment?,
    joinableAppointmentIds: Set<String>,
    isOnDuty: Boolean,
    waitingQueueCount: Int,
): DoctorMomentFocus = when {
    !acceptedDispatchRoomId.isNullOrBlank() -> DoctorMomentFocus.RESUME_ACCEPTED_CALL
    nextAppointment != null && nextAppointment.id in joinableAppointmentIds ->
        DoctorMomentFocus.JOIN_ACTIVE_APPOINTMENT
    isOnDuty && waitingQueueCount > 0 -> DoctorMomentFocus.ATTEND_LIVE_RADAR
    nextAppointment != null -> DoctorMomentFocus.PREPARE_NEXT_APPOINTMENT
    else -> DoctorMomentFocus.DAY_CLEAR
}

fun resolveDoctorMomentSectionOrder(
    focus: DoctorMomentFocus,
    isOnDuty: Boolean,
    hasNextAppointment: Boolean,
): List<DoctorDashboardSection> = buildList {
    when (focus) {
        DoctorMomentFocus.RESUME_ACCEPTED_CALL,
        DoctorMomentFocus.JOIN_ACTIVE_APPOINTMENT -> {
            if (hasNextAppointment) add(DoctorDashboardSection.NEXT_PATIENT)
            if (isOnDuty) add(DoctorDashboardSection.LIVE_RADAR)
            add(DoctorDashboardSection.TODAY_AGENDA)
            add(DoctorDashboardSection.QUICK_ACTIONS)
        }

        DoctorMomentFocus.ATTEND_LIVE_RADAR -> {
            if (isOnDuty) add(DoctorDashboardSection.LIVE_RADAR)
            if (hasNextAppointment) add(DoctorDashboardSection.NEXT_PATIENT)
            add(DoctorDashboardSection.TODAY_AGENDA)
            add(DoctorDashboardSection.QUICK_ACTIONS)
        }

        DoctorMomentFocus.PREPARE_NEXT_APPOINTMENT -> {
            if (hasNextAppointment) add(DoctorDashboardSection.NEXT_PATIENT)
            add(DoctorDashboardSection.TODAY_AGENDA)
            if (isOnDuty) add(DoctorDashboardSection.LIVE_RADAR)
            add(DoctorDashboardSection.QUICK_ACTIONS)
        }

        DoctorMomentFocus.DAY_CLEAR -> {
            add(DoctorDashboardSection.QUICK_ACTIONS)
            if (isOnDuty) add(DoctorDashboardSection.LIVE_RADAR)
            add(DoctorDashboardSection.TODAY_AGENDA)
        }
    }
}

fun resolveVisibleError(
    error: String?,
    telemedicineError: String?,
): String? = error?.trim()?.takeIf { it.isNotEmpty() }
    ?: telemedicineError?.trim()?.takeIf { it.isNotEmpty() }

fun shouldShowInitialLoading(
    isLoading: Boolean,
    isRefreshing: Boolean,
    appointments: List<Appointment>,
): Boolean = isLoading && !isRefreshing && appointments.isEmpty()
