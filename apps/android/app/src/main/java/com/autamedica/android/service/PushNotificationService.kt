package com.autamedica.android.service

import android.content.Context
import com.autamedica.android.R
import com.autamedica.android.util.CareCountryLocale
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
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
    lateinit var preferences: SecurePreferences

    @Inject
    lateinit var notificationRepository: NotificationRepository

    @Inject
    lateinit var pharmacyDispatchRepository: PharmacyDispatchRepository

    @Inject
    @IoDispatcher
    lateinit var ioDispatcher: CoroutineDispatcher

    private var serviceScope: CoroutineScope? = null

    internal var nowProvider: () -> Instant = { Instant.now() }
    internal var dispatchAlertPresenter: (Context, PushPayload, Long) -> Unit =
        IncomingCallNotificationManager::showDispatchIncoming
    internal var dispatchAlertDismisser: (Context) -> Unit =
        IncomingCallNotificationManager::dismissDispatchAlert

    @androidx.annotation.VisibleForTesting
    internal fun attachBaseContextForTest(base: Context) {
        attachBaseContext(base)
    }

    override fun onCreate() {
        super.onCreate()
        serviceScope = CoroutineScope(SupervisorJob() + ioDispatcher)
    }

    private fun getOrCreateServiceScope(): CoroutineScope =
        serviceScope ?: CoroutineScope(SupervisorJob() + ioDispatcher).also { serviceScope = it }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        Timber.d("[FCM] New token received")
        getOrCreateServiceScope().launch {
            notificationRepository.registerFcmToken(token).onFailure { error ->
                Timber.w(error, "[FCM] Token registration will be retried after authentication")
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        Timber.d("[FCM] Message received: event_type=${message.data["event_type"]}")

        val country = if (::preferences.isInitialized) preferences.notificationCountry() else null
        val eventCountry = message.data["care_country"] ?: message.data["careCountry"]
        if (country != null && eventCountry != null && eventCountry != country) return
        val appContext = if (country == null) applicationContext ?: this else CareCountryLocale.wrap(applicationContext ?: this, country)
        val parsed = parsePayload(message)
        val payload = if (country == null) parsed else parsed.copy(
            title = appContext.getString(patientNotificationTitle(parsed.type)),
            body = appContext.getString(R.string.market_notification_open),
        )
        when (payload.type) {
            NotificationType.CALL_STARTED,
            NotificationType.PATIENT_CONNECTED,
            NotificationType.INCOMING_CALL -> {
                Timber.i("[FCM] High-priority incoming call notification: ${payload.type}")
                IncomingCallNotificationManager.showIncomingCall(appContext, payload)
            }
            NotificationType.PHARMACY_DISPATCH_INCOMING -> {
                // Present the generic full-screen dispatch alert immediately from the
                // high-priority FCM payload without blocking on Supabase Auth or RPC.
                // Background/Doze auth initialization can time out (8.45s in QA4) and
                // silently drop live offers; clinical details and claim stay behind auth
                // when the clinician opens or accepts the offer.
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

        Timber.i("[FCM] High-priority on-demand dispatch notification; presenting alert immediately")
        dispatchAlertPresenter(appContext, payload, DISPATCH_MAX_ALERT_WINDOW_MS)

        // Best-effort non-blocking warm-up so the in-app radar cache is ready on open.
        // Dismiss ONLY if the server positively returns this offer as already expired;
        // never dismiss on missing background session or transient network failure.
        getOrCreateServiceScope().launch {
            verifyOfferInBackground(appContext, offerId)
        }
    }

    private suspend fun verifyOfferInBackground(appContext: Context, offerId: String) {
        try {
            val result = withTimeoutOrNull(DISPATCH_VERIFY_TIMEOUT_MS) {
                pharmacyDispatchRepository.getMyPendingOffer(offerId)
            } ?: return

            val offer = result
                .onFailure {
                    Timber.w("[FCM] Non-blocking dispatch offer warm-up failed; keeping alert active")
                }
                .getOrNull()
                ?: return

            val expiresAt = offer.offerExpiresAt
                ?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() }
                ?: return
            val remainingMs = Duration.between(nowProvider(), expiresAt).toMillis()
            if (remainingMs <= 0L) {
                Timber.i("[FCM] Server confirmed dispatch offer already expired; dismissing alert")
                dispatchAlertDismisser(appContext)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            Timber.w(error, "[FCM] Unexpected error in non-blocking dispatch warm-up")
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

        val appointmentId = data["appointment_id"]
            ?: data["appointmentId"]
            ?: data["request_id"]
            ?: eventEntityId.takeIf { isCall || isAppointment }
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
        const val DISPATCH_VERIFY_TIMEOUT_MS = 12_000L
        const val DISPATCH_MAX_ALERT_WINDOW_MS = 30_000L
    }
}

internal fun patientNotificationTitle(type: NotificationType): Int = when (type) {
    NotificationType.APPOINTMENT_NEW -> R.string.market_appointment_new
    NotificationType.APPOINTMENT_REMINDER -> R.string.market_appointment_reminder
    NotificationType.APPOINTMENT_CANCELLED -> R.string.market_appointment_cancelled
    NotificationType.PRESCRIPTION_READY -> R.string.market_prescription_ready
    NotificationType.MESSAGE_NEW -> R.string.market_message
    NotificationType.CALL_STARTED, NotificationType.PATIENT_CONNECTED,
    NotificationType.INCOMING_CALL -> R.string.notification_incoming_call_title
    NotificationType.FOLLOWUP_48H -> R.string.market_followup
    else -> R.string.market_notification
}
