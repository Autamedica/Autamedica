package com.autamedica.android.domain.model

/**
 * Editable email and push notification preferences backed by Supabase:
 * - Patient: `public.patient_notification_preferences` (defaults enabled)
 * - Doctor: `public.doctor_dispatch_alert_preferences` (explicit opt-in defaults disabled)
 */
data class NotificationPreferences(
    val emailEnabled: Boolean = true,
    val pushEnabled: Boolean = true,
) {
    companion object {
        fun defaultsFor(role: UserRole): NotificationPreferences = when (role) {
            UserRole.DOCTOR -> NotificationPreferences(
                emailEnabled = false,
                pushEnabled = false,
            )
            else -> NotificationPreferences(
                emailEnabled = true,
                pushEnabled = true,
            )
        }
    }
}
