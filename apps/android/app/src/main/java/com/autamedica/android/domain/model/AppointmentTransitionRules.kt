package com.autamedica.android.domain.model

object AppointmentTransitionRules {

    private val VALID_TRANSITIONS: Map<AppointmentStatus, Set<AppointmentStatus>> = mapOf(
        AppointmentStatus.PAYMENT_PENDING to setOf(
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.CANCELLED,
        ),
        AppointmentStatus.SCHEDULED to setOf(
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.CANCELLED,
            AppointmentStatus.IN_PROGRESS,
            AppointmentStatus.NO_SHOW,
        ),
        AppointmentStatus.CONFIRMED to setOf(
            AppointmentStatus.IN_PROGRESS,
            AppointmentStatus.CANCELLED,
            AppointmentStatus.NO_SHOW,
        ),
        AppointmentStatus.IN_PROGRESS to setOf(
            AppointmentStatus.COMPLETED,
        ),
    )

    fun isTransitionAllowed(from: AppointmentStatus, to: AppointmentStatus): Boolean {
        return to in (VALID_TRANSITIONS[from] ?: emptySet())
    }

    fun getValidTransitions(from: AppointmentStatus): Set<AppointmentStatus> {
        return VALID_TRANSITIONS[from] ?: emptySet()
    }

    fun isReschedulable(from: AppointmentStatus): Boolean {
        return from in setOf(
            AppointmentStatus.PAYMENT_PENDING,
            AppointmentStatus.SCHEDULED,
            AppointmentStatus.CONFIRMED,
        )
    }

    /**
     * Returns true if a doctor starting a consultation can transition [currentStatus]
     * directly into [AppointmentStatus.IN_PROGRESS] under `enforce_appointment_participant_updates()`.
     */
    fun canDoctorStartConsultation(currentStatus: AppointmentStatus): Boolean {
        return isTransitionAllowed(currentStatus, AppointmentStatus.IN_PROGRESS)
    }

    /**
     * Returns the ordered sequence of DB-authorized doctor status transitions needed to mark
     * an appointment as [AppointmentStatus.COMPLETED] when closing a consultation (SOAP save).
     *
     * Matches `public.enforce_appointment_participant_updates()`:
     * - `scheduled` / `confirmed` -> `in_progress` -> `completed`
     * - `in_progress` -> `completed`
     * - `completed` / `cancelled` / `no_show` / `payment_pending` -> no update (never bypasses
     *   payment confirmation or mutates terminal states).
     */
    fun doctorCompletionSteps(currentStatus: AppointmentStatus): List<AppointmentStatus> =
        when (currentStatus) {
            AppointmentStatus.SCHEDULED,
            AppointmentStatus.CONFIRMED -> listOf(
                AppointmentStatus.IN_PROGRESS,
                AppointmentStatus.COMPLETED,
            )
            AppointmentStatus.IN_PROGRESS -> listOf(AppointmentStatus.COMPLETED)
            AppointmentStatus.COMPLETED,
            AppointmentStatus.CANCELLED,
            AppointmentStatus.NO_SHOW,
            AppointmentStatus.PAYMENT_PENDING -> emptyList()
        }
}