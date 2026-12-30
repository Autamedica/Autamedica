package com.autamedica.android.service

import android.app.Application
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.navigation.NotificationRouteResolver
import com.autamedica.android.navigation.Route
import com.google.firebase.messaging.RemoteMessage
import io.mockk.mockk
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowPowerManager
import java.io.IOException
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PushNotificationServiceTest {

    private val appContext: Application = RuntimeEnvironment.getApplication()
    private val fixedNow: Instant = Instant.parse("2026-12-06T21:00:00Z")

    private class FakePendingOfferRepository(
        private val handler: suspend (String) -> Result<PharmacyDispatchRequest?>,
    ) : PharmacyDispatchRepository by mockk(relaxed = true) {
        val requestedOfferIds = mutableListOf<String>()

        override suspend fun getMyPendingOffer(offerId: String): Result<PharmacyDispatchRequest?> {
            requestedOfferIds += offerId
            return handler(offerId)
        }
    }

    @After
    fun tearDown() {
        IncomingCallNotificationManager.dismissDispatchAlert(appContext)
        ShadowPowerManager.clearWakeLocks()
    }

    private fun createService(
        dispatchRepo: PharmacyDispatchRepository,
    ): PushNotificationService {
        val service = PushNotificationService()
        service.attachBaseContextForTest(appContext)
        service.notificationRepository = mockk<NotificationRepository>(relaxed = true)
        service.pharmacyDispatchRepository = dispatchRepo
        service.ioDispatcher = Dispatchers.Unconfined
        service.nowProvider = { fixedNow }
        return service
    }

    private fun dispatchOffer(
        offerId: String = "offer-live-1",
        expiresAt: String = "2026-12-06T21:00:25Z",
    ) = PharmacyDispatchRequest(
        id = "req-1",
        offerId = offerId,
        offerExpiresAt = expiresAt,
        careCountry = "BR",
        patientDni = "73928461591",
        patientPhone = "+5511999991234",
        patientName = "Paciente QA",
        tierRequested = "general",
        symptomSummary = "Cefaleia",
        status = "searching",
        cloudflareRoomId = "cf-room-1",
        createdAt = "2026-12-06T20:59:55Z",
    )

    private fun buildDispatchRemoteMessage(offerId: String? = "offer-live-1"): RemoteMessage =
        RemoteMessage.Builder("autamedica-test-sender")
            .addData("event_type", "pharmacy_dispatch_incoming")
            .apply {
                if (offerId != null) {
                    addData("entity_id", offerId)
                }
            }
            .addData("title", "Nueva oferta de guardia")
            .addData("body", "Tenés una oferta disponible.")
            .build()

    @Test
    fun onMessageReceivedPresentsDispatchAlertImmediatelyWithoutBlockingOnSessionOrRpc() {
        val hungRpc = CompletableDeferred<Result<PharmacyDispatchRequest?>>()
        val dispatchRepo = FakePendingOfferRepository { hungRpc.await() }

        val presented = mutableListOf<Triple<Context, PushPayload, Long>>()
        var dismissedCount = 0
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { ctx, payload, remainingMs ->
            presented += Triple(ctx, payload, remainingMs)
        }
        service.dispatchAlertDismisser = { dismissedCount++ }

        // Must return immediately with alert presented even while the background RPC is still suspended
        service.onMessageReceived(buildDispatchRemoteMessage("offer-hung-bg"))

        assertEquals(1, presented.size)
        assertEquals(appContext, presented[0].first)
        assertEquals(NotificationType.PHARMACY_DISPATCH_INCOMING, presented[0].second.type)
        assertEquals("offer-hung-bg", presented[0].second.offerId)
        assertEquals(PushNotificationService.DISPATCH_MAX_ALERT_WINDOW_MS, presented[0].third)
        assertEquals(listOf("offer-hung-bg"), dispatchRepo.requestedOfferIds)
        assertEquals(0, dismissedCount)

        hungRpc.cancel()
    }

    @Test
    fun onMessageReceivedPostsRealFullScreenNotificationAndWakeLockWhenBackgroundSessionMissing() {
        // Reproduces QA4 Novo 6: background/Doze auth returns null from getMyPendingOffer
        val dispatchRepo = FakePendingOfferRepository { Result.success(null) }

        val service = createService(dispatchRepo)
        service.onMessageReceived(buildDispatchRemoteMessage("offer-no-session-bg"))

        val manager = appContext.getSystemService(NotificationManager::class.java)
        val posted = shadowOf(manager)
            .getNotification(IncomingCallNotificationManager.NOTIFICATION_ID_DISPATCH)
        assertNotNull("Dispatch notification id=2002 must be posted immediately without auth RPC", posted)
        assertNotNull("Dispatch notification must carry a fullScreenIntent", posted.fullScreenIntent)
        assertEquals(PushNotificationService.DISPATCH_MAX_ALERT_WINDOW_MS, posted.timeoutAfter)

        val screenWakeLock: PowerManager.WakeLock? = ShadowPowerManager.getLatestWakeLock()
        assertNotNull("Screen WakeLock must be acquired to wake locked display", screenWakeLock)
        assertTrue("Screen WakeLock must stay held when background session is unavailable", screenWakeLock!!.isHeld)
        assertEquals(listOf("offer-no-session-bg"), dispatchRepo.requestedOfferIds)
    }

    @Test
    fun onMessageReceivedKeepsAlertActiveWhenBackgroundWarmUpFailsWithNetworkError() {
        val dispatchRepo = FakePendingOfferRepository {
            Result.failure(IOException("Doze socket reset"))
        }

        val presented = mutableListOf<Long>()
        var dismissedCount = 0
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { _, _, remainingMs -> presented += remainingMs }
        service.dispatchAlertDismisser = { dismissedCount++ }

        service.onMessageReceived(buildDispatchRemoteMessage("offer-net-err"))

        assertEquals(listOf(PushNotificationService.DISPATCH_MAX_ALERT_WINDOW_MS), presented)
        assertEquals(0, dismissedCount)
        assertEquals(listOf("offer-net-err"), dispatchRepo.requestedOfferIds)
    }

    @Test
    fun onMessageReceivedDismissesAlertOnlyWhenServerPositivelyConfirmsOfferExpired() {
        val dispatchRepo = FakePendingOfferRepository { offerId ->
            Result.success(dispatchOffer(offerId = offerId, expiresAt = "2026-12-06T20:59:59Z"))
        }

        val presented = mutableListOf<String>()
        var dismissedCount = 0
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { _, payload, _ -> presented += payload.offerId.orEmpty() }
        service.dispatchAlertDismisser = { dismissedCount++ }

        service.onMessageReceived(buildDispatchRemoteMessage("offer-expired"))

        assertEquals(listOf("offer-expired"), presented)
        assertEquals(1, dismissedCount)
        assertEquals(listOf("offer-expired"), dispatchRepo.requestedOfferIds)
    }

    @Test
    fun onMessageReceivedKeepsAlertActiveWhenServerConfirmsOfferStillLive() {
        val dispatchRepo = FakePendingOfferRepository { offerId ->
            Result.success(dispatchOffer(offerId = offerId, expiresAt = "2026-12-06T21:00:25Z"))
        }

        val presented = mutableListOf<String>()
        var dismissedCount = 0
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { _, payload, _ -> presented += payload.offerId.orEmpty() }
        service.dispatchAlertDismisser = { dismissedCount++ }

        service.onMessageReceived(buildDispatchRemoteMessage("offer-live-1"))

        assertEquals(listOf("offer-live-1"), presented)
        assertEquals(0, dismissedCount)
    }

    @Test
    fun onMessageReceivedStaysSilentWhenPayloadLacksOfferId() {
        val dispatchRepo = FakePendingOfferRepository { Result.success(dispatchOffer()) }

        val presented = mutableListOf<String>()
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { _, payload, _ -> presented += payload.offerId.orEmpty() }

        service.onMessageReceived(buildDispatchRemoteMessage(offerId = null))

        assertTrue("Dispatch payload without offerId must stay silent", presented.isEmpty())
        assertTrue(dispatchRepo.requestedOfferIds.isEmpty())
        val manager = appContext.getSystemService(NotificationManager::class.java)
        assertNull(
            shadowOf(manager)
                .getNotification(IncomingCallNotificationManager.NOTIFICATION_ID_DISPATCH),
        )
    }

    @Test
    fun paidAppointmentPushRoutesToExactAppointmentInForegroundAndBackground() {
        val dispatchRepo = FakePendingOfferRepository { Result.success(null) }
        val service = createService(dispatchRepo)

        val message = RemoteMessage.Builder("autamedica-test-sender")
            .addData("event_type", "event_appointment_payment_confirmed")
            .addData("entity_id", "paid-appt-99")
            .addData("title", "Consulta confirmada")
            .addData("body", "El pago de una consulta fue confirmado.")
            .build()

        val parsed = service.parsePayload(message)
        assertEquals(NotificationType.APPOINTMENT_NEW, parsed.type)
        assertEquals("paid-appt-99", parsed.appointmentId)
        assertEquals("paid-appt-99", parsed.entityId)

        service.onMessageReceived(message)

        val manager = appContext.getSystemService(NotificationManager::class.java)
        val posted = shadowOf(manager).allNotifications.lastOrNull()
        assertNotNull("Paid appointment notification must be posted", posted)
        val foregroundIntent = shadowOf(posted!!.contentIntent).savedIntent
        assertEquals(
            Route.DoctorAgenda(appointmentId = "paid-appt-99"),
            NotificationRouteResolver.resolve(foregroundIntent),
        )

        // Background/killed FCM system-tray click delivers raw data map keys directly as Intent extras.
        val backgroundTrayIntent = Intent().apply {
            putExtra("event_type", "event_appointment_payment_confirmed")
            putExtra("entity_id", "paid-appt-99")
        }
        assertEquals(
            Route.DoctorAgenda(appointmentId = "paid-appt-99"),
            NotificationRouteResolver.resolve(backgroundTrayIntent),
        )
    }
}
