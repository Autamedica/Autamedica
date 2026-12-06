package com.autamedica.android.service

import android.content.Context
import android.os.PowerManager
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import timber.log.Timber
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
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

    internal var nowProvider: () -> Instant = { Instant.now() }
    internal var retryDelayMs: Long = DISPATCH_RETRY_DELAY_MS
    internal var dispatchAlertPresenter: (Context, PushPayload, Long) -> Unit =
        IncomingCallNotificationManager::showDispatchIncoming

    @androidx.annotation.VisibleForTesting
    internal fun attachBaseContextForTest(base: Context) {
        attachBaseContext(base)
    }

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

        val appContext = applicationContext ?: this
        val payload = parsePayload(message)
        when (payload.type) {
            NotificationType.CALL_STARTED,
            NotificationType.PATIENT_CONNECTED,
            NotificationType.INCOMING_CALL -> {
                Timber.i("[FCM] High-priority incoming call notification: ${payload.type}")
                IncomingCallNotificationManager.showIncomingCall(appContext, payload)
            }
            NotificationType.PHARMACY_DISPATCH_INCOMING -> {
                // FirebaseMessagingService runs onMessageReceived on a background worker thread
                // and releases its WakeLock + stops the service as soon as this method returns.
                // Verify the offer synchronously under a bounded partial WakeLock so Doze /
                // screen-off / OEM power managers cannot suspend the process mid-verification.
                handleDispatchIncoming(payload)
            }
            else -> {
                NotificationHelper.show(appContext, payload)
            }
        }
    }

    internal fun handleDispatchIncoming(payload: PushPayload) {
        val offerId = payload.offerId?.takeIf { it.isNotBlank() } ?: return
        val appContext = applicationContext ?: this
        val verifyWakeLock = acquireDispatchVerifyWakeLock(appContext)
        try {
            val offer = runBlocking(ioDispatcher) {
                withTimeoutOrNull(DISPATCH_VERIFY_TIMEOUT_MS) {
                    resolveVerifiedPendingOffer(offerId)
                }
            } ?: return

            val expiresAt = offer.offerExpiresAt
                ?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() }
                ?: return
            val remainingMs = Duration.between(nowProvider(), expiresAt)
                .toMillis()
                .coerceAtMost(DISPATCH_MAX_ALERT_WINDOW_MS)
            if (remainingMs <= 0L) {
                Timber.i("[FCM] Dispatch offer already expired; staying silent")
                return
            }

            Timber.i("[FCM] Verified live dispatch offer; remaining_ms=$remainingMs")
            dispatchAlertPresenter(appContext, payload, remainingMs)
        } finally {
            releaseWakeLockSafely(verifyWakeLock)
        }
    }

    private suspend fun resolveVerifiedPendingOffer(offerId: String): PharmacyDispatchRequest? {
        for (attempt in 1..DISPATCH_VERIFY_MAX_ATTEMPTS) {
            val result = pharmacyDispatchRepository.getMyPendingOffer(offerId)
            val offer = result
                .onFailure {
                    Timber.w("[FCM] Could not verify pending dispatch offer (attempt=$attempt/$DISPATCH_VERIFY_MAX_ATTEMPTS)")
                }
                .getOrNull()
            if (offer != null) return offer
            if (attempt < DISPATCH_VERIFY_MAX_ATTEMPTS && retryDelayMs > 0L) {
                delay(retryDelayMs)
            }
        }
        return null
    }

    private fun acquireDispatchVerifyWakeLock(context: Context): PowerManager.WakeLock? =
        runCatching {
            val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
                ?: return null
            powerManager.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                DISPATCH_VERIFY_WAKELOCK_TAG,
            ).apply {
                setReferenceCounted(false)
                acquire(DISPATCH_VERIFY_WAKELOCK_TIMEOUT_MS)
            }
        }.onFailure { error ->
            Timber.w(error, "[FCM] Failed acquiring dispatch verification WakeLock")
        }.getOrNull()

    private fun releaseWakeLockSafely(wakeLock: PowerManager.WakeLock?) {
        runCatching {
            if (wakeLock?.isHeld == true) {
                wakeLock.release()
            }
        }.onFailure { error ->
            Timber.w(error, "[FCM] Failed releasing dispatch verification WakeLock")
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

    internal companion object {
        const val DISPATCH_VERIFY_WAKELOCK_TAG = "autamedica:fcm_dispatch_verify"
        const val DISPATCH_VERIFY_WAKELOCK_TIMEOUT_MS = 15_000L
        const val DISPATCH_VERIFY_TIMEOUT_MS = 12_000L
        const val DISPATCH_MAX_ALERT_WINDOW_MS = 30_000L
        const val DISPATCH_VERIFY_MAX_ATTEMPTS = 2
        const val DISPATCH_RETRY_DELAY_MS = 450L
    }
}
