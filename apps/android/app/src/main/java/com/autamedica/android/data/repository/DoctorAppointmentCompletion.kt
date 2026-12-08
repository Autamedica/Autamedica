package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentTransitionRules
import com.autamedica.android.logging.SecureLog
import kotlinx.coroutines.CancellationException
import java.util.Locale

private const val DOCTOR_TRANSITION_NOT_ALLOWED_CODE = "appointment_doctor_transition_not_allowed"

internal fun parseKnownAppointmentStatus(raw: String?): AppointmentStatus? =
    when (raw?.trim()?.lowercase(Locale.ROOT)) {
        "payment_pending" -> AppointmentStatus.PAYMENT_PENDING
        "scheduled" -> AppointmentStatus.SCHEDULED
        "confirmed" -> AppointmentStatus.CONFIRMED
        "in_progress" -> AppointmentStatus.IN_PROGRESS
        "completed" -> AppointmentStatus.COMPLETED
        "cancelled" -> AppointmentStatus.CANCELLED
        "no_show" -> AppointmentStatus.NO_SHOW
        else -> null
    }

internal suspend fun completeDoctorAppointment(
    fetchCurrentStatus: suspend () -> AppointmentStatus?,
    applyStatus: suspend (AppointmentStatus) -> Result<Unit>,
): Result<Unit> = runCatching {
    val initialStatus = fetchCurrentStatus() ?: return@runCatching
    val initialSteps = AppointmentTransitionRules.doctorCompletionSteps(initialStatus)
    if (initialSteps.isEmpty()) {
        if (initialStatus != AppointmentStatus.COMPLETED) {
            SecureLog.warn(
                "[Appointments] Skipping doctor completion from non-completable status=$initialStatus",
            )
        }
        return@runCatching
    }

    for (step in initialSteps) {
        val result = applyStatus(step)
        if (result.isSuccess) continue

        val error = result.exceptionOrNull()
            ?: IllegalStateException("Unknown appointment transition failure")
        if (error is CancellationException) throw error
        val message = error.message.orEmpty().lowercase(Locale.ROOT)
        if (DOCTOR_TRANSITION_NOT_ALLOWED_CODE !in message) {
            throw error
        }

        // A concurrent update moved the appointment between read and write
        // (e.g. another session already moved it to in_progress/completed/cancelled).
        // Re-read live status once and settle using the remaining DB-authorized steps.
        val refreshedStatus = fetchCurrentStatus() ?: return@runCatching
        val retrySteps = AppointmentTransitionRules.doctorCompletionSteps(refreshedStatus)
        if (retrySteps.isEmpty()) {
            if (refreshedStatus != AppointmentStatus.COMPLETED) {
                SecureLog.warn(
                    "[Appointments] Settling doctor completion after concurrent status=$refreshedStatus",
                )
            }
            return@runCatching
        }
        for (retryStep in retrySteps) {
            applyStatus(retryStep).getOrThrow()
        }
        return@runCatching
    }
}.onFailure { error ->
    if (error is CancellationException) throw error
}
