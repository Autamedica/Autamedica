package com.autamedica.android.presentation.dashboard.components

import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.model.WalletMovementCategory
import com.autamedica.android.domain.model.WalletReceiptFormatter
import com.autamedica.android.domain.model.WalletReceiptTextLabels
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.presentation.payments.BricksContainerPhase
import com.autamedica.android.presentation.payments.BricksPaymentContext
import com.autamedica.android.presentation.payments.BricksPaymentPolicy
import com.autamedica.android.presentation.payments.BricksPaymentSession
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File
import java.time.ZoneOffset
import java.util.Locale

class WalletLedgerAndReceiptTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `wallet movement formats credit and debit amounts, resulting balance, and receipt date`() {
        val creditMovement = WalletMovement(
            id = "11111111-2222-4333-8444-555555555555",
            kind = "credit_grant",
            amountCents = 2_000_000L,
            balanceAfterCents = 2_500_000L,
            currency = "ARS",
            reason = "Crédito por consulta sin atención",
            createdAt = "2026-12-29T18:30:00Z",
        )
        assertThat(creditMovement.category).isEqualTo(WalletMovementCategory.CREDIT)
        assertThat(creditMovement.isDebit).isFalse()
        assertThat(creditMovement.formattedSignedAmount()).isEqualTo("+ ARS 20.000,00")
        assertThat(creditMovement.formattedResultingBalance()).isEqualTo("ARS 25.000,00")
        assertThat(creditMovement.shortReference()).isEqualTo("11111111")
        assertThat(creditMovement.formatReceiptDate(Locale("es", "AR"), ZoneOffset.UTC))
            .isEqualTo("29/12/2026 18:30")

        val debitMovement = WalletMovement(
            id = "66666666-7777-4888-8999-000000000000",
            kind = "dispatch_payment",
            amountCents = 7_900L,
            balanceAfterCents = 2_100L,
            currency = "BRL",
            reason = "Pagamento de plantão",
            createdAt = "2026-12-28T14:05:00Z",
        )
        assertThat(debitMovement.category).isEqualTo(WalletMovementCategory.PAYMENT)
        assertThat(debitMovement.isDebit).isTrue()
        assertThat(debitMovement.formattedSignedAmount()).isEqualTo("− BRL 79,00")
        assertThat(debitMovement.formattedResultingBalance()).isEqualTo("BRL 21,00")
        assertThat(debitMovement.formatReceiptDate(Locale("pt", "BR"), ZoneOffset.UTC))
            .isEqualTo("28/12/2026 14:05")
    }

    @Test
    fun `shareable receipt includes amount, resulting balance, reason, date, and reference without clinical data`() {
        val movement = WalletMovement(
            id = "abcdef12-3456-4789-8abc-def012345678",
            kind = "refund_credit",
            amountCents = 500_000L,
            balanceAfterCents = 2_500_000L,
            currency = "ARS",
            reason = "Reintegro de turno no atendido",
            expiresAt = "2027-06-30T23:59:59Z",
            createdAt = "2026-12-29T15:00:00Z",
        )
        val labels = WalletReceiptTextLabels(
            typeLabel = "Tipo de movimiento",
            amountLabel = "Monto",
            resultingBalanceLabel = "Saldo resultante",
            reasonLabel = "Motivo",
            dateLabel = "Fecha y hora",
            currencyLabel = "Moneda",
            referenceLabel = "Comprobante interno",
            expiryLabel = "Vencimiento",
            footerNote = "Comprobante administrativo AutaMedica. No contiene datos clínicos.",
        )

        val text = WalletReceiptFormatter.buildShareableReceiptText(
            title = "Recibo de billetera",
            movement = movement,
            kindLabel = "Reintegro en billetera",
            reasonText = movement.reason.orEmpty(),
            dateText = movement.formatReceiptDate(Locale("es", "AR"), ZoneOffset.UTC),
            resultingBalanceFallback = "No disponible",
            labels = labels,
            expiryText = movement.formatExpiryDate(Locale("es", "AR"), ZoneOffset.UTC),
        )

        assertThat(text).contains("+ ARS 5.000,00")
        assertThat(text).contains("ARS 25.000,00")
        assertThat(text).contains("Reintegro de turno no atendido")
        assertThat(text).contains("29/12/2026 15:00")
        assertThat(text).contains("abcdef12-3456-4789-8abc-def012345678")
        assertThat(text).contains("30/06/2027")
        assertThat(text).contains("No contiene datos clínicos")
    }

    @Test
    fun `topup and mixed wallet Bricks submissions never promise accreditation before webhook reconciliation`() {
        val topupSession = BricksPaymentSession(
            context = BricksPaymentContext.WALLET_TOPUP,
            referenceId = "wallet_500000",
            amountMinor = 500_000L,
            summaryLabel = "Billetera AutaMedica",
        )

        // Approved by provider but not reconciled yet -> stays PENDING_CONFIRMATION
        val unReconciledTopup = BricksSubmissionResult(
            status = "approved",
            paymentId = "mp-topup-1",
            amountCents = 500_000L,
            reconciled = false,
            credited = false,
        )
        assertThat(BricksPaymentPolicy.resolveSubmissionPhase(topupSession, unReconciledTopup))
            .isEqualTo(BricksContainerPhase.PENDING_CONFIRMATION)
        assertThat(WalletReceiptFormatter.resolveTopupWebhookStatus(unReconciledTopup))
            .isEqualTo(WalletTopupStatus.PENDING_WEBHOOK)

        // Reconciled=true but credited=false -> still PENDING_CONFIRMATION
        val reconciledNotCredited = unReconciledTopup.copy(reconciled = true, credited = false)
        assertThat(BricksPaymentPolicy.resolveSubmissionPhase(topupSession, reconciledNotCredited))
            .isEqualTo(BricksContainerPhase.PENDING_CONFIRMATION)
        assertThat(WalletReceiptFormatter.resolveTopupWebhookStatus(reconciledNotCredited))
            .isEqualTo(WalletTopupStatus.PENDING_WEBHOOK)

        // Reconciled=true and credited=true -> APPROVED / CONFIRMED_CREDITED
        val creditedTopup = unReconciledTopup.copy(reconciled = true, credited = true)
        assertThat(BricksPaymentPolicy.resolveSubmissionPhase(topupSession, creditedTopup))
            .isEqualTo(BricksContainerPhase.APPROVED)
        assertThat(WalletReceiptFormatter.resolveTopupWebhookStatus(creditedTopup))
            .isEqualTo(WalletTopupStatus.CONFIRMED_CREDITED)

        // Rejected topup -> ERROR / FAILED
        val rejectedTopup = BricksSubmissionResult(status = "rejected", reconciled = false, credited = false)
        assertThat(BricksPaymentPolicy.resolveSubmissionPhase(topupSession, rejectedTopup))
            .isEqualTo(BricksContainerPhase.ERROR)
        assertThat(WalletReceiptFormatter.resolveTopupWebhookStatus(rejectedTopup))
            .isEqualTo(WalletTopupStatus.FAILED)

        // Mixed wallet + Mercado Pago payment -> requires reconciled=true before APPROVED
        val mixedSession = BricksPaymentSession(
            context = BricksPaymentContext.GUARDIA,
            referenceId = "dispatch-mixed-1",
            amountMinor = 1_800_000L,
            totalAmountMinor = 3_800_000L,
            walletAppliedMinor = 2_000_000L,
            summaryLabel = "Guardia",
        )
        assertThat(mixedSession.isMixedWalletPayment).isTrue()
        assertThat(
            BricksPaymentPolicy.resolveSubmissionPhase(
                mixedSession,
                BricksSubmissionResult(status = "approved", reconciled = false),
            ),
        ).isEqualTo(BricksContainerPhase.PENDING_CONFIRMATION)
        assertThat(
            BricksPaymentPolicy.resolveSubmissionPhase(
                mixedSession,
                BricksSubmissionResult(status = "approved", reconciled = true),
            ),
        ).isEqualTo(BricksContainerPhase.APPROVED)
        assertThat(
            BricksPaymentPolicy.resolveSubmissionPhase(
                mixedSession,
                BricksSubmissionResult(status = "rejected", walletReleased = true, reconciled = true),
            ),
        ).isEqualTo(BricksContainerPhase.ERROR)
    }

    @Test
    fun `wallet movements and receipt UI enforce white plus sky blue palette and are wired in dashboard and profile`() {
        val movementsUi = File(
            androidMainDir,
            "presentation/dashboard/components/WalletMovementsAndReceipt.kt",
        ).readText()
        val sheetUi = File(
            androidMainDir,
            "presentation/dashboard/components/PatientWalletBottomSheet.kt",
        ).readText()
        val profileUi = File(
            androidMainDir,
            "presentation/profile/PatientProfileScreen.kt",
        ).readText()

        listOf("WalletMovementsAndReceipt.kt" to movementsUi, "PatientWalletBottomSheet.kt" to sheetUi)
            .forEach { (name, src) ->
                assertWithMessage("$name must not use forbidden navy or amber colors")
                    .that(src)
                    .doesNotContain("0xFF001B61")
                assertWithMessage("$name must not use forbidden dark slate navy")
                    .that(src)
                    .doesNotContain("0xFF0F172A")
                assertWithMessage("$name must not use forbidden amber")
                    .that(src)
                    .doesNotContain("0xFFF59E0B")
                assertWithMessage("$name must not use emerald or teal")
                    .that(src)
                    .doesNotContain("AuEmerald")
            }

        assertThat(movementsUi).contains("AutamedicaTokens.Colors.SkyAction")
        assertThat(movementsUi).contains("AutamedicaTokens.Colors.RxSurface")
        assertThat(sheetUi).contains("WalletMovementsSection(")
        assertThat(sheetUi).contains("WalletMovementReceiptDialog(")
        assertThat(profileUi).contains("WalletMovementsSection(")
        assertThat(profileUi).contains("WalletMovementReceiptDialog(")
    }
}
