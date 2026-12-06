package com.autamedica.android.service

import android.app.Application
import android.app.NotificationManager
import android.content.Context
import android.os.PowerManager
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.google.firebase.messaging.RemoteMessage
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
        service.retryDelayMs = 0L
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

    private fun buildDispatchRemoteMessage(offerId: String = "offer-live-1"): RemoteMessage =
        RemoteMessage.Builder("autamedica-test-sender")
            .addData("event_type", "pharmacy_dispatch_incoming")
            .addData("entity_id", offerId)
            .addData("title", "Nueva oferta de guardia")
            .addData("body", "Tenés una oferta disponible.")
            .build()

    @Test
    fun onMessageReceivedVerifiesDispatchOfferSynchronouslyBeforeReturningAndReleasesVerifyWakeLock() {
        var wakeLockHeldDuringRpc = false
        val dispatchRepo = FakePendingOfferRepository { offerId ->
            // Confirm PARTIAL_WAKE_LOCK is held while verifying the offer on IO
            wakeLockHeldDuringRpc = ShadowPowerManager.getLatestWakeLock()?.isHeld == true
            delay(25L)
            Result.success(dispatchOffer(offerId = offerId, expiresAt = "2026-12-06T21:00:25Z"))
        }

        val presented = mutableListOf<Triple<Context, PushPayload, Long>>()
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { ctx, payload, remainingMs ->
            presented += Triple(ctx, payload, remainingMs)
        }

        // Must block synchronously until verification + alert presentation complete (no 8ms race)
        service.onMessageReceived(buildDispatchRemoteMessage("offer-live-1"))

        assertTrue("Verification WakeLock must be held during RPC", wakeLockHeldDuringRpc)
        assertEquals(listOf("offer-live-1"), dispatchRepo.requestedOfferIds)
        assertEquals(1, presented.size)
        assertEquals(appContext, presented[0].first)
        assertEquals(NotificationType.PHARMACY_DISPATCH_INCOMING, presented[0].second.type)
        assertEquals("offer-live-1", presented[0].second.offerId)
        assertEquals(25_000L, presented[0].third)

        val verifyWakeLock: PowerManager.WakeLock? = ShadowPowerManager.getLatestWakeLock()
        assertNotNull(verifyWakeLock)
        assertFalse("Verification WakeLock must always be released in finally", verifyWakeLock!!.isHeld)
    }

    @Test
    fun onMessageReceivedPostsRealFullScreenDispatchNotificationSynchronously() {
        val dispatchRepo = FakePendingOfferRepository { offerId ->
            Result.success(dispatchOffer(offerId = offerId, expiresAt = "2026-12-06T21:00:45Z"))
        }

        val service = createService(dispatchRepo)
        service.onMessageReceived(buildDispatchRemoteMessage("offer-e2e-1"))

        val manager = appContext.getSystemService(NotificationManager::class.java)
        val posted = shadowOf(manager)
            .getNotification(IncomingCallNotificationManager.NOTIFICATION_ID_DISPATCH)
        assertNotNull("Dispatch notification id=2002 must be posted before onMessageReceived returns", posted)
        assertNotNull("Dispatch notification must carry a fullScreenIntent", posted.fullScreenIntent)
        assertEquals(30_000L, posted.timeoutAfter)

        // Screen WakeLock from IncomingCallNotificationManager must remain held for the offer window
        val screenWakeLock = ShadowPowerManager.getLatestWakeLock()
        assertNotNull(screenWakeLock)
        assertTrue("Screen WakeLock must stay held to wake locked display", screenWakeLock!!.isHeld)
    }

    @Test
    fun onMessageReceivedRetriesOnceAfterTransientNetworkErrorAndPostsAlert() {
        var attempt = 0
        val dispatchRepo = FakePendingOfferRepository { offerId ->
            attempt++
            if (attempt == 1) {
                Result.failure(IOException("Doze socket reset"))
            } else {
                Result.success(dispatchOffer(offerId = offerId, expiresAt = "2026-12-06T21:00:18Z"))
            }
        }

        val presented = mutableListOf<Long>()
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { _, _, remainingMs -> presented += remainingMs }

        service.onMessageReceived(buildDispatchRemoteMessage("offer-retry-1"))

        assertEquals(listOf("offer-retry-1", "offer-retry-1"), dispatchRepo.requestedOfferIds)
        assertEquals(listOf(18_000L), presented)
        assertFalse(ShadowPowerManager.getLatestWakeLock()!!.isHeld)
    }

    @Test
    fun onMessageReceivedStaysSilentWhenOfferExpiredOrMissingAndReleasesWakeLock() {
        val dispatchRepo = FakePendingOfferRepository { offerId ->
            when (offerId) {
                "offer-expired" -> Result.success(
                    dispatchOffer(offerId = offerId, expiresAt = "2026-12-06T20:59:59Z"),
                )
                else -> Result.success(null)
            }
        }

        val presented = mutableListOf<String>()
        val service = createService(dispatchRepo)
        service.dispatchAlertPresenter = { _, payload, _ -> presented += payload.offerId.orEmpty() }

        service.onMessageReceived(buildDispatchRemoteMessage("offer-expired"))
        assertTrue("Expired offer must stay silent", presented.isEmpty())
        assertFalse(ShadowPowerManager.getLatestWakeLock()!!.isHeld)

        service.onMessageReceived(buildDispatchRemoteMessage("offer-missing"))
        assertTrue("Unowned/revoked offer must stay silent", presented.isEmpty())
        assertEquals(
            listOf("offer-expired", "offer-missing", "offer-missing"),
            dispatchRepo.requestedOfferIds,
        )
        assertFalse(ShadowPowerManager.getLatestWakeLock()!!.isHeld)

        val manager = appContext.getSystemService(NotificationManager::class.java)
        assertNull(
            shadowOf(manager)
                .getNotification(IncomingCallNotificationManager.NOTIFICATION_ID_DISPATCH),
        )
    }
}
