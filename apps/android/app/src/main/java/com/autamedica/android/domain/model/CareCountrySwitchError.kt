package com.autamedica.android.domain.model

enum class CareCountrySwitchBlockReason {
    DISPATCH_PENDING_PAYMENT,
    APPOINTMENT_PAYMENT_PENDING,
    APPOINTMENT_IN_PROGRESS,
    GUARDIA_IN_PROGRESS,
    COUNTRY_CHANGED_CONCURRENTLY,
    UNKNOWN,
    ;

    val canCancelPendingDispatch: Boolean
        get() = this == DISPATCH_PENDING_PAYMENT

    companion object {
        fun fromThrowable(throwable: Throwable?): CareCountrySwitchBlockReason {
            val raw = buildList {
                var current = throwable
                var depth = 0
                while (current != null && depth < 5) {
                    current.message?.let(::add)
                    current = current.cause
                    depth++
                }
            }.joinToString(" ").lowercase()

            return when {
                "care_country_dispatch_pending_payment" in raw ||
                    "pending_payment_dispatch" in raw -> DISPATCH_PENDING_PAYMENT
                "care_country_appointment_payment_pending" in raw ||
                    "pending_appointment_payment" in raw -> APPOINTMENT_PAYMENT_PENDING
                "care_country_appointment_in_progress" in raw ||
                    "appointment_in_progress" in raw -> APPOINTMENT_IN_PROGRESS
                "care_country_visit_active" in raw ||
                    "active_dispatch_live" in raw -> GUARDIA_IN_PROGRESS
                "care_country_changed" in raw -> COUNTRY_CHANGED_CONCURRENTLY
                else -> UNKNOWN
            }
        }
    }
}

data class CareCountrySwitchFailure(
    val targetCountry: String,
    val reason: CareCountrySwitchBlockReason,
)
