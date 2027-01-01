package com.autamedica.android.navigation

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class NotificationRouteResolverTest {

    @Test
    fun `chat room id has priority over other inputs`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "appointment-123",
            chatRoomId = "chat-456",
            deepLink = "/appointments/appointment-123",
        )

        assertThat(route).isEqualTo(Route.ChatConversation("chat-456"))
    }

    @Test
    fun `appointment id resolves to video call route`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "appointment-123",
            chatRoomId = null,
            deepLink = null,
        )

        assertThat(route).isEqualTo(Route.VideoCall("appointment-123"))
    }

    @Test
    fun `chat deep link resolves to conversation route`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "autamedica://messages/chat-456",
        )

        assertThat(route).isEqualTo(Route.ChatConversation("chat-456"))
    }

    @Test
    fun `appointment deep link resolves to video call route`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "/appointments/appointment-123",
        )

        assertThat(route).isEqualTo(Route.VideoCall("appointment-123"))
    }

    @Test
    fun `unknown deep link resolves to null`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "/unknown/unknown-123",
        )

        assertThat(route).isNull()
    }

    @Test
    fun `followup notification type appointment followup 48h resolves to ContinuityStatus`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "appointment-123",
            chatRoomId = null,
            deepLink = null,
            notificationType = "appointment.followup_48h",
        )

        assertThat(route).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `followup notification type event_appointment_followup_48h resolves to ContinuityStatus`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "appointment-123",
            chatRoomId = null,
            deepLink = null,
            notificationType = "event_appointment_followup_48h",
        )

        assertThat(route).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `followup notification type followup resolves to ContinuityStatus`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = null,
            notificationType = "followup",
        )

        assertThat(route).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `deep link autamedica continuity resolves to ContinuityStatus`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "autamedica://continuity",
        )

        assertThat(route).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `deep link autamedica followup resolves to ContinuityStatus`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "autamedica://followup",
        )

        assertThat(route).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `deep link with trailing slash or subpath resolves to ContinuityStatus`() {
        val routeSlash = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "autamedica://continuity/",
        )
        val routeSubpath = NotificationRouteResolver.resolve(
            appointmentId = null,
            chatRoomId = null,
            deepLink = "/followup",
        )

        assertThat(routeSlash).isEqualTo(Route.ContinuityStatus)
        assertThat(routeSubpath).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `followup notification type overrides appointment id`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "appointment-999",
            chatRoomId = null,
            deepLink = null,
            notificationType = "appointment.followup_48h",
        )

        assertThat(route).isEqualTo(Route.ContinuityStatus)
    }

    @Test
    fun `pharmacy dispatch push only opens doctor radar never video room`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "dispatch-request-123",
            roomId = "room-hidden-from-push",
            notificationType = "pharmacy_dispatch_incoming",
        )
        assertThat(route).isEqualTo(Route.DoctorOnDemand)
        assertThat(NotificationRouteResolver.isCallNotification("pharmacy_dispatch_incoming")).isFalse()
        assertThat(NotificationRouteResolver.isIncomingCallNotificationType("pharmacy_dispatch_incoming")).isFalse()
    }

    @Test
    fun `canonical event types resolve to authenticated feature destinations`() {
        assertThat(
            NotificationRouteResolver.resolve(
                notificationType = "event_call_started",
                entityId = "call-or-appointment-1",
            )
        ).isEqualTo(Route.VideoCall("call-or-appointment-1", "", true))
        assertThat(NotificationRouteResolver.resolve(notificationType = "event_appointment_scheduled"))
            .isEqualTo(Route.DoctorAgenda())
        assertThat(NotificationRouteResolver.resolve(notificationType = "event_appointment_cancelled"))
            .isEqualTo(Route.Main)
        assertThat(NotificationRouteResolver.resolve(notificationType = "appointment_reminder"))
            .isEqualTo(Route.Main)
        assertThat(NotificationRouteResolver.resolve(notificationType = "event_consultation_report_generated"))
            .isEqualTo(Route.ClinicalDocuments)
    }

    @Test
    fun `opaque message entity id resolves to chat room after authentication`() {
        assertThat(
            NotificationRouteResolver.resolve(
                entityId = "chat-room-1",
                notificationType = "MESSAGE_NEW",
            )
        ).isEqualTo(Route.ChatConversation("chat-room-1"))
    }

    @Test
    fun `opaque prescription entity id resolves to patient prescriptions`() {
        assertThat(
            NotificationRouteResolver.resolve(
                entityId = "prescription-1",
                notificationType = "PRESCRIPTION_READY",
            )
        ).isEqualTo(Route.Prescriptions)
    }

    @Test
    fun `opaque certificate entity id resolves to patient certificates`() {
        assertThat(
            NotificationRouteResolver.resolve(
                entityId = "certificate-1",
                notificationType = "CERTIFICATE_READY",
            )
        ).isEqualTo(Route.PatientCertificates)
    }

    @Test
    fun `incoming call notification type resolves to VideoCall route with direct join`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "call-appointment-001",
            roomId = "room-001",
            chatRoomId = null,
            deepLink = null,
            notificationType = "INCOMING_CALL",
        )

        assertThat(route).isEqualTo(Route.VideoCall("call-appointment-001", "room-001", true))
    }

    @Test
    fun `call started notification type has priority over chat room id`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "call-appointment-002",
            roomId = "room-002",
            chatRoomId = "chat-room-999",
            deepLink = null,
            notificationType = "CALL_STARTED",
        )

        assertThat(route).isEqualTo(Route.VideoCall("call-appointment-002", "room-002", true))
    }

    @Test
    fun `patient connected notification type resolves to VideoCall route without direct join flag`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "call-appointment-003",
            chatRoomId = null,
            deepLink = null,
            notificationType = "PATIENT_CONNECTED",
        )

        assertThat(route).isEqualTo(Route.VideoCall("call-appointment-003"))
    }

    @Test
    fun `call started notification without appointment id resolves to VideoCall via room id`() {
        val route = NotificationRouteResolver.resolve(
            appointmentId = "",
            roomId = "room-001",
            chatRoomId = null,
            deepLink = null,
            notificationType = "CALL_STARTED",
        )

        assertThat(route).isEqualTo(Route.VideoCall("", "room-001", true))
    }

    @Test
    fun `call notification with only entity id resolves after authenticated room lookup`() {
        val route = NotificationRouteResolver.resolve(
            entityId = "call-001",
            notificationType = "CALL_STARTED",
        )
        assertThat(route).isEqualTo(Route.VideoCall("call-001", "", true))
    }

    @Test
    fun `isCallNotification detects call events`() {
        assertThat(NotificationRouteResolver.isCallNotification("incoming_call")).isTrue()
        assertThat(NotificationRouteResolver.isCallNotification("call_started")).isTrue()
        assertThat(NotificationRouteResolver.isCallNotification("patient_connected")).isTrue()
        assertThat(NotificationRouteResolver.isCallNotification("CALL_STARTED")).isTrue()
        assertThat(NotificationRouteResolver.isCallNotification("followup")).isFalse()
        assertThat(NotificationRouteResolver.isCallNotification(null)).isFalse()
    }

    @Test
    fun `Brazil Jordan QR deep link retains partner without treating solicitar as pharmacy ID`() {
        val route = NotificationRouteResolver.parseDeepLink(
            "https://www.autamedica.com/farmacia/solicitar?ref=JORDAN"
        )
        assertThat(route).isEqualTo(Route.PharmacyIntake("", "JORDAN"))
    }

    @Test
    fun `pharmacy QR preserves an explicit clinical market`() {
        val route = NotificationRouteResolver.parseDeepLink(
            "https://www.autamedica.com/farmacia/solicitar?ref=JORDAN&careCountry=AR"
        )
        assertThat(route).isEqualTo(Route.PharmacyIntake("", "JORDAN", "AR"))
    }

    @Test
    fun `duplicate or unsupported market parameters are ignored`() {
        assertThat(NotificationRouteResolver.extractCareCountry(
            "https://www.autamedica.com/farmacia/solicitar?careCountry=AR&careCountry=BR"
        )).isEmpty()
        assertThat(NotificationRouteResolver.extractCareCountry(
            "https://www.autamedica.com/farmacia/solicitar?careCountry=UY"
        )).isEmpty()
    }

    @Test
    fun `malformed referral is not trusted as partner`() {
        val route = NotificationRouteResolver.parseDeepLink(
            "https://www.autamedica.com/farmacia/solicitar?ref=JORDAN%0Ainvalid"
        )
        assertThat(route).isEqualTo(Route.PharmacyIntake("", ""))
    }

    @Test
    fun `pharmacy deep link without id resolves to PharmacyIntake with empty id`() {
        val route = NotificationRouteResolver.resolve(
            deepLink = "https://www.autamedica.com/farmacia/on-demand/entry"
        )
        assertThat(route).isEqualTo(Route.PharmacyIntake(""))
    }

    @Test
    fun `pharmacy deep link with query param resolves to PharmacyIntake with extracted id`() {
        val route = NotificationRouteResolver.resolve(
            deepLink = "https://www.autamedica.com/farmacia/on-demand/entry?pharmacy_id=pharm-123"
        )
        assertThat(route).isEqualTo(Route.PharmacyIntake("pharm-123"))
    }

    @Test
    fun `pharmacy deep link with path id resolves to PharmacyIntake with extracted id`() {
        val route = NotificationRouteResolver.resolve(
            deepLink = "autamedica://farmacia/pharm-456"
        )
        assertThat(route).isEqualTo(Route.PharmacyIntake("pharm-456"))
    }

    @Test
    fun `Mercado Pago HTTPS return link resolves to PharmacyIntake without treating pago as pharmacy ID`() {
        val host = "paciente.autamedica.com"
        val brUrl = "https://$host/farmacia/pago/retorno?careCountry=BR&status=approved"
        val arUrl = "https://$host/farmacia/pago/retorno?careCountry=AR&status=approved"

        assertThat(NotificationRouteResolver.parseDeepLink(brUrl))
            .isEqualTo(Route.PharmacyIntake("", "", "BR"))
        assertThat(NotificationRouteResolver.parseDeepLink(arUrl))
            .isEqualTo(Route.PharmacyIntake("", "", "AR"))
        assertThat(NotificationRouteResolver.extractPharmacyId(brUrl)).isEmpty()
    }

    @Test
    fun `Mercado Pago custom scheme return link resolves to PharmacyIntake with empty pharmacy ID`() {
        val withCountry = NotificationRouteResolver.parseDeepLink(
            "autamedica://farmacia/pago/retorno?careCountry=BR"
        )
        val bare = NotificationRouteResolver.parseDeepLink(
            "autamedica://farmacia/pago/retorno"
        )
        assertThat(withCountry).isEqualTo(Route.PharmacyIntake("", "", "BR"))
        assertThat(bare).isEqualTo(Route.PharmacyIntake("", "", ""))
        assertThat(
            NotificationRouteResolver.extractPharmacyId("autamedica://farmacia/pago/retorno")
        ).isEmpty()
    }

    @Test
    fun `prescription id extra resolves to patient Prescriptions`() {
        val route = NotificationRouteResolver.resolve(
            prescriptionId = "rx-123",
            notificationType = "prescription_issued",
        )
        assertThat(route).isEqualTo(Route.Prescriptions)
    }

    @Test
    fun `certificate notification type resolves to PatientCertificates`() {
        val route = NotificationRouteResolver.resolve(
            notificationType = "certificate_issued",
        )
        assertThat(route).isEqualTo(Route.PatientCertificates)
    }

    @Test
    fun `medical order notification type resolves to PatientOrders`() {
        val route = NotificationRouteResolver.resolve(
            notificationType = "medical_order_ready",
        )
        assertThat(route).isEqualTo(Route.PatientOrders)
    }

    @Test
    fun `patient web deep links route to real patient document screens`() {
        assertThat(NotificationRouteResolver.parseDeepLink("https://paciente.autamedica.com/patients/prescriptions"))
            .isEqualTo(Route.Prescriptions)
        assertThat(NotificationRouteResolver.parseDeepLink("https://www.autamedica.com/patients/certificates"))
            .isEqualTo(Route.PatientCertificates)
        assertThat(NotificationRouteResolver.parseDeepLink("https://www.autamedica.com/patients/medical-orders"))
            .isEqualTo(Route.PatientOrders)
        assertThat(NotificationRouteResolver.parseDeepLink("autamedica://atestados"))
            .isEqualTo(Route.PatientCertificates)
        assertThat(NotificationRouteResolver.parseDeepLink("autamedica://ordenes"))
            .isEqualTo(Route.PatientOrders)
    }

    @Test
    fun `paid appointment notification resolves to exact appointment in DoctorAgenda`() {
        assertThat(
            NotificationRouteResolver.resolve(
                notificationType = "event_appointment_payment_confirmed",
                entityId = "paid-appt-101",
            ),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "paid-appt-101"))

        assertThat(
            NotificationRouteResolver.resolve(
                appointmentId = "paid-appt-202",
                notificationType = "event_appointment_payment_confirmed",
            ),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "paid-appt-202"))

        assertThat(
            NotificationRouteResolver.resolve(
                notificationType = "appointment_payment_confirmed",
                deepLink = "https://doctor.autamedica.com/doctors/appointments?appointment=paid-appt-303",
            ),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "paid-appt-303"))
    }

    @Test
    fun `doctor appointment deep links extract exact appointment id from path or query`() {
        assertThat(
            NotificationRouteResolver.parseDeepLink("/doctors/appointments?appointmentId=paid-visit"),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "paid-visit"))
        assertThat(
            NotificationRouteResolver.parseDeepLink("https://doctor.autamedica.com/doctors/appointments/appt-path-1"),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "appt-path-1"))
        assertThat(
            NotificationRouteResolver.parseDeepLink("https://doctor.autamedica.com/doctors/appointments?appointment=appt-query-2"),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "appt-query-2"))
        assertThat(
            NotificationRouteResolver.parseDeepLink("autamedica://doctors/appointments/appt-scheme-3"),
        ).isEqualTo(Route.DoctorAgenda(appointmentId = "appt-scheme-3"))
        assertThat(
            NotificationRouteResolver.parseDeepLink("/doctors/appointments"),
        ).isEqualTo(Route.DoctorAgenda())
    }
}
