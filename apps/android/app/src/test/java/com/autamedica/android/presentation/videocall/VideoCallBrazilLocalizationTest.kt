package com.autamedica.android.presentation.videocall

import android.app.Application
import android.app.NotificationManager
import com.autamedica.android.R
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.service.IncomingCallNotificationManager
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "pt-rBR")
class VideoCallBrazilLocalizationTest {

    private val context: Application = RuntimeEnvironment.getApplication()

    @After
    fun tearDown() {
        IncomingCallNotificationManager.dismissDispatchAlert(context)
        ShadowPowerManager.clearWakeLocks()
    }

    @Test
    fun videoCallOverflowAndExitStringsResolveToBrazilianPortuguese() {
        assertEquals("Sair da chamada", context.getString(R.string.videocall_leave_call))
        assertEquals("Finalizar consulta", context.getString(R.string.videocall_finish_consultation))
        assertEquals("CID-10", context.getString(R.string.soap_cie10_code_label))
        assertEquals("Viva-voz ativo", context.getString(R.string.videocall_speaker_active))
        assertEquals("Roteamento inteligente de áudio", context.getString(R.string.videocall_audio_routing_hint))
        assertTrue(
            context.getString(R.string.videocall_camera_front_active_hint).contains("Câmera frontal"),
        )
        assertTrue(
            context.getString(R.string.videocall_mic_dsp_active).contains("supressão de ruído"),
        )
        assertEquals("3 não lidas", context.getString(R.string.videocall_unread_messages_count, 3))
    }

    @Test
    fun soapErrorStringsResolveToBrazilianPortugueseWithoutSpanishLeaks() {
        val retry = context.getString(R.string.videocall_soap_error_retry)
        val saveFailed = context.getString(R.string.videocall_soap_error_save_failed, retry)
        val missingLink = context.getString(R.string.videocall_soap_error_clinical_link_missing)
        val authError = context.getString(R.string.videocall_soap_error_authorization)

        assertEquals("Tente novamente", retry)
        assertEquals("Erro ao salvar evolução: Tente novamente", saveFailed)
        assertTrue(missingLink.contains("Não foi possível identificar o vínculo clínico"))
        assertTrue(authError.contains("Não foi possível autorizar o salvamento da evolução SOAP"))
        assertTrue(authError.contains("CRM/CFM"))
    }

    @Test
    fun dismissDispatchAlertCancelsActiveHeadsUpNotificationImmediately() {
        IncomingCallNotificationManager.showDispatchIncoming(
            context,
            PushPayload(
                type = NotificationType.PHARMACY_DISPATCH_INCOMING,
                title = "Nova oferta",
                body = "Plantão",
                offerId = "offer-novo7-1",
            ),
            remainingMs = 20_000L,
        )
        val manager = context.getSystemService(NotificationManager::class.java)
        assertNotNull(
            shadowOf(manager).getNotification(IncomingCallNotificationManager.NOTIFICATION_ID_DISPATCH),
        )

        IncomingCallNotificationManager.dismissDispatchAlert(context)

        assertNull(
            shadowOf(manager).getNotification(IncomingCallNotificationManager.NOTIFICATION_ID_DISPATCH),
        )
    }
}
