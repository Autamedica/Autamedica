package com.autamedica.android.domain.model

const val DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES = 45L

/**
 * Expected business outcome when a doctor's time slot is already occupied
 * (enforced by the database conflict trigger/exclusion constraint or detected
 * by the advisory schedule guard).
 *
 * Extends [IllegalStateException] for compatibility with generic callers while
 * letting repositories and view models keep expected scheduling conflicts out
 * of Sentry error captures.
 */
class SchedulingConflictException(
    message: String = "SCHEDULING_CONFLICT",
    cause: Throwable? = null,
) : IllegalStateException(message, cause) {
    companion object {
        fun isSchedulingConflict(error: Throwable?): Boolean {
            var current = error
            val visited = HashSet<Throwable>()
            while (current != null && visited.add(current)) {
                if (current is SchedulingConflictException) return true
                val message = current.message.orEmpty().lowercase()
                if (
                    message.contains("scheduling_conflict") ||
                    message.contains("appointments_doctor_no_overlap") ||
                    message.contains("23p01") ||
                    message.contains("ya tiene una cita en ese horario") ||
                    message.contains("cita conflictiva en el horario")
                ) {
                    return true
                }
                current = current.cause
            }
            return false
        }
    }
}
