package com.autamedica.android.presentation.payments

import com.autamedica.android.data.repository.parseBricksSubmissionResponse
import com.autamedica.android.data.repository.parseSafeBricksErrorCode
import com.autamedica.android.data.repository.parseWalletBricksTopupResponse
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File
import java.net.SocketTimeoutException
import java.net.UnknownHostException

class BricksPaymentContractTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `Bricks enables strictly for Argentina ARS and keeps Brazil BRL untouched`() {
        assertThat(BricksPaymentPolicy.shouldUseBricks("AR", "ARS")).isTrue()
        assertThat(BricksPaymentPolicy.shouldUseBricks("ar", "ars")).isTrue()
        assertThat(BricksPaymentPolicy.shouldUseBricks("AR", null)).isTrue()

        // Brazil stays on PIX / Checkout Pro
        assertThat(BricksPaymentPolicy.shouldUseBricks("BR", "BRL")).isFalse()
        assertThat(BricksPaymentPolicy.shouldUseBricks("BR", null)).isFalse()
        assertThat(BricksPaymentPolicy.shouldUseBricks("AR", "BRL")).isFalse()
        assertThat(BricksPaymentPolicy.shouldUseBricks(null, "ARS")).isFalse()
        assertThat(BricksPaymentPolicy.shouldUseBricks(null, null)).isFalse()
    }

    @Test
    fun `idempotency keys satisfy server contract across all three Android surfaces`() {
        val contexts = listOf(
            BricksPaymentContext.GUARDIA to "11111111-1111-4111-8111-111111111111",
            BricksPaymentContext.APPOINTMENT to "22222222-2222-4222-8222-222222222222",
            BricksPaymentContext.WALLET_TOPUP to "wallet_500000",
        )
        contexts.forEach { (ctx, refId) ->
            val key = BricksPaymentPolicy.generateIdempotencyKey(ctx, refId)
            assertWithMessage("Idempotency key for $ctx: $key")
                .that(BricksPaymentPolicy.isValidIdempotencyKey(key))
                .isTrue()
        }
    }

    @Test
    fun `hosted Brick URL carries zero auth tokens or PII and enforces HTTPS origin`() {
        val url = BricksPaymentPolicy.buildHostedBrickUrl(
            baseOrigin = "https://empresa.autamedica.com/",
            amountMinor = 3_800_000L,
            locale = "es-AR",
        )
        assertThat(url).isEqualTo("https://empresa.autamedica.com/payments/mobile-bricks?amountMinor=3800000&currency=ARS&locale=es-AR")
        assertThat(url).doesNotContain("accessToken")
        assertThat(url).doesNotContain("Bearer")
        assertThat(url).doesNotContain("dni")

        val insecureFallback = BricksPaymentPolicy.buildHostedBrickUrl(
            baseOrigin = "http://evil.example.com",
            amountMinor = 1_500_000L,
        )
        assertThat(insecureFallback).startsWith("https://empresa.autamedica.com/payments/mobile-bricks")
    }

    @Test
    fun `bridge origin authorization and WebView navigation policy enforce strict HTTPS allowlist`() {
        val trustedOrigin = "https://www.autamedica.com"

        assertThat(BricksPaymentPolicy.isAuthorizedBridgeOrigin("https://www.autamedica.com", true, trustedOrigin)).isTrue()
        assertThat(BricksPaymentPolicy.isAuthorizedBridgeOrigin("https://www.autamedica.com", false, trustedOrigin)).isFalse()
        assertThat(BricksPaymentPolicy.isAuthorizedBridgeOrigin("https://evil.example.com", true, trustedOrigin)).isFalse()

        assertThat(
            BricksPaymentPolicy.classifyNavigation("https://www.autamedica.com/payments/mobile-bricks?amountMinor=3800000", trustedOrigin),
        ).isEqualTo(BricksWebViewNavigationAction.ALLOW_IN_WEBVIEW)
        assertThat(
            BricksPaymentPolicy.classifyNavigation("https://sdk.mercadopago.com/js/v2", trustedOrigin),
        ).isEqualTo(BricksWebViewNavigationAction.ALLOW_IN_WEBVIEW)
        assertThat(
            BricksPaymentPolicy.classifyNavigation("https://www.mercadopago.com.ar/checkout", trustedOrigin),
        ).isEqualTo(BricksWebViewNavigationAction.ALLOW_IN_WEBVIEW)
        assertThat(
            BricksPaymentPolicy.classifyNavigation("http://www.autamedica.com/payments/mobile-bricks", trustedOrigin),
        ).isEqualTo(BricksWebViewNavigationAction.BLOCK_EXTERNAL)
        assertThat(
            BricksPaymentPolicy.classifyNavigation("javascript:alert(1)", trustedOrigin),
        ).isEqualTo(BricksWebViewNavigationAction.BLOCK_EXTERNAL)
        assertThat(
            BricksPaymentPolicy.classifyNavigation("https://phishing.example.com/card", trustedOrigin),
        ).isEqualTo(BricksWebViewNavigationAction.BLOCK_EXTERNAL)
    }

    @Test
    fun `bridge message parser validates tokenized submit payload and rejects missing card token`() {
        assertThat(BricksPaymentPolicy.parseBridgeMessage("""{"type":"ready"}"""))
            .isEqualTo(BricksBridgeEvent.Ready)
        assertThat(BricksPaymentPolicy.parseBridgeMessage("""{"type":"brick_unavailable","code":"bricks_public_key_missing"}"""))
            .isEqualTo(BricksBridgeEvent.Unavailable("bricks_public_key_missing"))
        assertThat(BricksPaymentPolicy.parseBridgeMessage("""{"type":"brick_error","code":"mp_sdk_load_failed"}"""))
            .isEqualTo(BricksBridgeEvent.Error("mp_sdk_load_failed"))

        val submit = BricksPaymentPolicy.parseBridgeMessage(
            """
            {
              "type": "submit",
              "submitId": 1,
              "formData": {
                "token": "tok_synthetic_ar_001",
                "payment_method_id": "visa",
                "installments": 1,
                "issuer_id": "25",
                "payer": {
                  "email": "paciente.sintetico@example.com",
                  "identification": { "type": "DNI", "number": "28999888" }
                }
              }
            }
            """.trimIndent(),
        )
        assertThat(submit).isEqualTo(
            BricksBridgeEvent.Submit(
                submitId = 1,
                formData = BricksFormData(
                    token = "tok_synthetic_ar_001",
                    paymentMethodId = "visa",
                    installments = 1,
                    issuerId = "25",
                    payerEmail = "paciente.sintetico@example.com",
                    payerIdentificationType = "DNI",
                    payerIdentificationNumber = "28999888",
                ),
            ),
        )

        // Missing token or payment_method_id is rejected
        assertThat(
            BricksPaymentPolicy.parseBridgeMessage("""{"type":"submit","submitId":2,"formData":{"payment_method_id":"visa"}}"""),
        ).isNull()
        assertThat(
            BricksPaymentPolicy.parseBridgeMessage("""{"type":"submit","submitId":3,"formData":{"token":"tok_1"}}"""),
        ).isNull()
    }

    @Test
    fun `submit guard blocks double-tap and duplicate submit IDs until retry reset`() {
        val guard = BricksSubmitGuard()
        assertThat(guard.tryBegin(submitId = 1)).isTrue()
        // Concurrent double-tap blocked
        assertThat(guard.tryBegin(submitId = 2)).isFalse()
        guard.finish()
        // Replay of already-processed submitId blocked
        assertThat(guard.tryBegin(submitId = 1)).isFalse()
        // Fresh submitId allowed after previous finishes
        assertThat(guard.tryBegin(submitId = 2)).isTrue()
        guard.finish()
        // Explicit retry clears state
        guard.resetForRetry()
        assertThat(guard.tryBegin(submitId = 1)).isTrue()
    }

    @Test
    fun `offline detector recognizes connectivity failures and parsers validate ARS responses`() {
        assertThat(BricksPaymentPolicy.isOfflineError(UnknownHostException("www.autamedica.com"))).isTrue()
        assertThat(BricksPaymentPolicy.isOfflineError(SocketTimeoutException("timeout"))).isTrue()
        assertThat(BricksPaymentPolicy.isOfflineError(IllegalStateException("card_rejected"))).isFalse()

        val parsedAppointment = parseBricksSubmissionResponse(
            """{"success":true,"data":{"status":"approved","paymentId":"123456","amountCents":1500000,"currency":"ARS","reconciled":true}}""",
        )
        assertThat(parsedAppointment.status).isEqualTo("approved")
        assertThat(parsedAppointment.paymentId).isEqualTo("123456")
        assertThat(parsedAppointment.amountCents).isEqualTo(1_500_000L)
        assertThat(parsedAppointment.reconciled).isTrue()

        val parsedWallet = parseWalletBricksTopupResponse(
            """{"success":true,"data":{"status":"approved","paymentId":"789012","amountCents":500000,"currency":"ARS","reconciled":true}}""",
        )
        assertThat(parsedWallet.status).isEqualTo("approved")
        assertThat(parsedWallet.currency).isEqualTo("ARS")

        assertThat(parseSafeBricksErrorCode("""{"error":{"code":"CONFLICT","message":"billing_currency_conflict"}}"""))
            .isEqualTo("billing_currency_conflict")
    }

    @Test
    fun `Bricks container assigns distinct Figma semantic colors per surface and wires Motion across all three places`() {
        val guardia = resolveBricksContextVisuals(BricksPaymentContext.GUARDIA)
        val appointment = resolveBricksContextVisuals(BricksPaymentContext.APPOINTMENT)
        val wallet = resolveBricksContextVisuals(BricksPaymentContext.WALLET_TOPUP)

        // Distinct semantic color identity per function — never all blue
        assertThat(guardia.badgeIconTint).isEqualTo(AutamedicaTokens.Colors.SkyAction)
        assertThat(appointment.badgeIconTint).isEqualTo(AutamedicaTokens.Colors.OrdersVivid)
        assertThat(wallet.badgeIconTint).isEqualTo(AutamedicaTokens.Colors.CertificateVivid)
        assertThat(setOf(guardia.badgeIconTint, appointment.badgeIconTint, wallet.badgeIconTint)).hasSize(3)
        assertThat(setOf(guardia.badgeSurface, appointment.badgeSurface, wallet.badgeSurface)).hasSize(3)

        val sheetSrc = File(androidMainDir, "presentation/payments/AutamedicaBricksPaymentSheet.kt").readText()
        assertThat(sheetSrc).contains("AuStateTransition(")
        assertThat(sheetSrc).contains("AuExpandableContent(")
        assertThat(sheetSrc).contains("AutamedicaTokens.Colors.Background")
        assertThat(sheetSrc).contains("AutamedicaTokens.Colors.SuccessSurface")
        assertThat(sheetSrc).contains("AutamedicaTokens.Colors.DangerSurface")
        assertThat(sheetSrc).contains("AutamedicaTokens.Colors.WarningSurface")
        assertThat(sheetSrc).doesNotContain("Color(0xFF001B61)")
        assertThat(sheetSrc).doesNotContain("Color(0xFF0F172A)")
        assertThat(sheetSrc).doesNotContain("Color(0xFFF59E0B)")

        // Reusable component wired into all 3 Android places (Guardia, Turnos, Billetera)
        listOf(
            "presentation/pharmacy/PharmacyIntakeScreen.kt",
            "presentation/appointments/AppointmentsScreen.kt",
            "presentation/consultation/ConsultationHubScreen.kt",
            "presentation/dashboard/DashboardScreen.kt",
            "presentation/profile/PatientProfileScreen.kt",
        ).forEach { relPath ->
            val src = File(androidMainDir, relPath).readText()
            assertWithMessage("$relPath must render AutamedicaBricksPaymentSheet")
                .that(src)
                .contains("AutamedicaBricksPaymentSheet(")
        }
    }
}
