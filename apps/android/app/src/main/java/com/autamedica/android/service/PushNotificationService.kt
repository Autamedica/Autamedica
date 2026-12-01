package com.autamedica.android.service

import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.di.IoDispatcher
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import timber.log.Timber
import javax.inject.Inject

/**
 * Receives FCM push messages from the Supabase `send-push-notification` Edge Function.
 *
 * Data payload format expected from backend:
 * ```json
 * {
 *   "type": "APPOINTMENT_NEW",
 *   "title": "Nuevo turno confirmado",
 *   "body": "Tu consulta con Dr. García es el 5 de marzo a las 10:00",
 *   "appointment_id": "uuid",
 *   "chat_room_id": "uuid",
 *   "prescription_id": "uuid",
 *   "deep_link": "/appointments/uuid"
 * }
 * ```
 */
@AndroidEntryPoint
class PushNotificationService : FirebaseMessagingService() {

    @Inject
    lateinit var notificationRepository: NotificationRepository

    @Inject
    lateinit var pharmacyDispatchRepository: PharmacyDispatchRepository

    @Inject
    @IoDispatcher
    lateinit var ioDispatcher: CoroutineDispatcher

    private lateinit var serviceScope: CoroutineScope

    override fun onCreate() {
        super.onCreate()
        serviceScope = CoroutineScope(SupervisorJob() + ioDispatcher)
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        Timber.d("[FCM] New token received")
        serviceScope.launch {
            notificationRepository.registerFcmToken(token).onFailure { error ->
                Timber.w(error, "[FCM] Token registration will be retried after authentication")
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        Timber.d("[FCM] Message received: event_type=${message.data["event_type"]}")

        val payload = parsePayload(message)
        when (payload.type) {
            NotificationType.CALL_STARTED,
            NotificationType.PATIENT_CONNECTED,
            NotificationType.INCOMING_CALL -> {
                Timber.i("[FCM] High-priority incoming call notification: ${payload.type}")
                IncomingCallNotificationManager.showIncomingCall(this, payload)
            }
            NotificationType.PHARMACY_DISPATCH_INCOMING -> {
                serviceScope.launch {
                    val offerId = payload.offerId ?: return@launch
                    val offer = pharmacyDispatchRepository.getMyPendingOffer(offerId)
                        .onFailure { Timber.w("[FCM] Could not verify pending dispatch offer") }
                        .getOrNull()
                        ?: return@launch
                    val expiresAt = offer.offerExpiresAt
                        ?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() }
                        ?: return@launch
                    val remainingMs = Duration.between(Instant.now(), expiresAt)
                        .toMillis()
                        .coerceAtMost(30_000L)
                    if (remainingMs <= 0L) return@launch

                    Timber.i("[FCM] Verified live dispatch offer; remaining_ms=$remainingMs")
                    IncomingCallNotificationManager.showDispatchIncoming(
                        this@PushNotificationService,
                        payload,
                        remainingMs,
                    )
                }
            }
            else -> {
                NotificationHelper.show(this, payload)
            }
        }
    }

    internal fun parsePayload(message: RemoteMessage): PushPayload {
        val data = message.data
        val notification = message.notification

        val rawType = data["event_type"] ?: data["type"] ?: data["event"] ?: data["notification_type"]
        val parsedType = NotificationType.fromString(rawType)

        val eventEntityId = data["entity_id"]?.takeIf { it.isNotBlank() }
        val isDispatch = parsedType == NotificationType.PHARMACY_DISPATCH_INCOMING
        val isCall = parsedType == NotificationType.CALL_STARTED ||
            parsedType == NotificationType.PATIENT_CONNECTED ||
            parsedType == NotificationType.INCOMING_CALL
        val isAppointment = parsedType == NotificationType.APPOINTMENT_NEW ||
            parsedType == NotificationType.APPOINTMENT_CANCELLED ||
            parsedType == NotificationType.APPOINTMENT_REMINDER
        val isMessage = parsedType == NotificationType.MESSAGE_NEW
        val isPrescription = parsedType == NotificationType.PRESCRIPTION_READY

        val appointmentId = data["appointment_id"] ?: data["request_id"] ?: eventEntityId.takeIf { isCall || isAppointment }
        val callId = data["call_id"] ?: eventEntityId.takeIf { isCall }
        val chatRoomId = data["chat_room_id"] ?: eventEntityId.takeIf { isMessage }
        val prescriptionId = data["prescription_id"] ?: eventEntityId.takeIf { isPrescription }
        val offerId = data["offer_id"] ?: eventEntityId.takeIf { isDispatch }
        val localNotificationId = eventEntityId?.let { "${rawType ?: parsedType.name}:$it" }

        return PushPayload(
            type = parsedType,
            title = data["title"] ?: notification?.title ?: "AutaMedica",
            body = data["body"] ?: notification?.body ?: "",
            appointmentId = appointmentId,
            callId = callId,
            roomId = data["room_id"] ?: data["cloudflare_room_id"],
            chatRoomId = chatRoomId,
            prescriptionId = prescriptionId,
            senderId = data["sender_id"],
            deepLink = data["deep_link"],
            rawType = rawType,
            doctorName = if (isDispatch) "Paciente de Guardia" else null,
            doctorAvatarUrl = null,
            offerId = offerId,
            notificationId = localNotificationId,
            entityId = eventEntityId,
        )
    }
}
