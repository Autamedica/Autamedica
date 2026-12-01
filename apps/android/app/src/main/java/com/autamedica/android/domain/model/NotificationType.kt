package com.autamedica.android.domain.model

/**
 * Types of push notifications the app can receive and display.
 */
enum class NotificationType(val channelId: String) {
    APPOINTMENT_NEW("autamedica_appointments"),
    APPOINTMENT_REMINDER("autamedica_appointments"),
    APPOINTMENT_CANCELLED("autamedica_appointments"),
    PATIENT_CONNECTED("autamedica_incoming_calls"),
    CALL_STARTED("autamedica_incoming_calls"),
    INCOMING_CALL("autamedica_incoming_calls"),
    PHARMACY_DISPATCH_INCOMING("autamedica_dispatch_incoming"),
    MESSAGE_NEW("autamedica_messages"),
    PRESCRIPTION_READY("autamedica_prescriptions"),
    FOLLOWUP_48H("autamedica_appointments"),
    GENERAL("autamedica_general");

    companion object {
        fun fromString(value: String?): NotificationType {
            val normalized = value?.trim()?.lowercase()?.replace('.', '_') ?: return GENERAL
            return when (normalized) {
                "event_call_started" -> CALL_STARTED
                "event_appointment_cancelled",
                "appointment_cancelled" -> APPOINTMENT_CANCELLED
                "event_appointment_scheduled",
                "event_appointment_payment_confirmed",
                "appointment_new" -> APPOINTMENT_NEW
                "appointment_reminder" -> APPOINTMENT_REMINDER
                "new_message",
                "message_new" -> MESSAGE_NEW
                "prescription_issued",
                "prescription_ready" -> PRESCRIPTION_READY
                "certificate_issued",
                "certificate_ready",
                "event_consultation_report_generated" -> GENERAL
                "appointment_followup_48h",
                "event_appointment_followup_48h",
                "followup",
                "followup_48h" -> FOLLOWUP_48H
                "incoming_call",
                "call_incoming",
                "incomingcall" -> INCOMING_CALL
                "call_started",
                "callstarted" -> CALL_STARTED
                "patient_connected",
                "patientconnected" -> PATIENT_CONNECTED
                "pharmacy_dispatch_incoming",
                "pharmacy_dispatch",
                "pharmacydispatchincoming",
                "dispatch_incoming" -> PHARMACY_DISPATCH_INCOMING
                else -> entries.firstOrNull { it.name.equals(normalized, ignoreCase = true) }
                    ?: entries.firstOrNull { it.name.equals(value.trim(), ignoreCase = true) }
                    ?: GENERAL
            }
        }
    }
}
