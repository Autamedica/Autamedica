package com.autamedica.android.presentation.pharmacy

import com.autamedica.android.domain.model.PharmacyConsultationStatus
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PharmacyIntakeUiStateCancelContractTest {

    @Test
    fun `blocks cancellation while Jordan dispatch payment is not yet approved`() {
        val state = PharmacyIntakeUiState(
            activeRequestId = "req-jordan-1",
            status = PharmacyConsultationStatus.PENDING,
            waitingSeconds = 20 * 60,
            careCountry = "BR",
            referralCode = "JORDAN",
            paymentStatus = "pending",
        )

        assertTrue(state.requiresDispatchPayment)
        assertFalse(state.canCancelRequest)
    }

    @Test
    fun `allows cancellation after 15 minutes once Jordan dispatch payment is approved`() {
        val state = PharmacyIntakeUiState(
            activeRequestId = "req-jordan-1",
            status = PharmacyConsultationStatus.PENDING,
            waitingSeconds = 20 * 60,
            careCountry = "BR",
            referralCode = "JORDAN",
            paymentStatus = "approved",
        )

        assertTrue(state.requiresDispatchPayment)
        assertTrue(state.canCancelRequest)
    }

    @Test
    fun `allows cancellation after 15 minutes when dispatch does not require payment`() {
        val state = PharmacyIntakeUiState(
            activeRequestId = "req-free-1",
            status = PharmacyConsultationStatus.PENDING,
            waitingSeconds = 20 * 60,
            careCountry = "AR",
            referralCode = "",
            priceMinor = null,
            paymentStatus = "not_started",
        )

        assertFalse(state.requiresDispatchPayment)
        assertTrue(state.canCancelRequest)
    }

    @Test
    fun `every terminal request has a new consultation action without checkout or cancellation`() {
        for (terminal in listOf(
            PharmacyConsultationStatus.CANCELLED,
            PharmacyConsultationStatus.EXPIRED,
            PharmacyConsultationStatus.COMPLETED,
        )) {
            for (payment in listOf("approved", "pending", "unknown", "not_started", "failed")) {
                for (funded in listOf(true, false)) {
                    val state = PharmacyIntakeUiState(
                        activeRequestId = "terminal",
                        status = terminal,
                        careCountry = "AR",
                        currency = "ARS",
                        priceMinor = 3_800_000,
                        externalAmountMinor = 3_800_000L,
                        waitingSeconds = 20 * 60,
                        paymentStatus = payment,
                        fundedByCredit = funded,
                    )
                    assertTrue(state.canStartNewConsultation)
                    assertFalse(state.canStartCheckout)
                    assertFalse(state.canCancelRequest)
                    assertFalse(state.showsQueueRadar)
                }
            }
        }
    }

    @Test
    fun `queue radar only shows while waiting and never for terminal requests`() {
        val pending = PharmacyIntakeUiState(
            activeRequestId = "req-pending",
            status = PharmacyConsultationStatus.PENDING,
        )
        val assigned = pending.copy(status = PharmacyConsultationStatus.ASSIGNED)
        val inCallNotReady = pending.copy(status = PharmacyConsultationStatus.IN_CALL)
        val inCallReady = inCallNotReady.copy(readyToJoinCall = true)
        val expiredUnpaid = PharmacyIntakeUiState(
            activeRequestId = "req-expired-unpaid",
            status = PharmacyConsultationStatus.EXPIRED,
            careCountry = "AR",
            currency = "ARS",
            priceMinor = 3_800_000,
            paymentStatus = "not_started",
        )
        val completed = pending.copy(status = PharmacyConsultationStatus.COMPLETED)

        assertTrue(pending.showsQueueRadar)
        assertTrue(assigned.showsQueueRadar)
        assertTrue(inCallNotReady.showsQueueRadar)
        assertFalse(inCallReady.showsQueueRadar)
        assertFalse(expiredUnpaid.showsQueueRadar)
        assertTrue(expiredUnpaid.isTerminalRequest)
        assertTrue(expiredUnpaid.canStartNewConsultation)
        assertFalse(completed.showsQueueRadar)
        assertTrue(completed.isTerminalRequest)
        assertTrue(completed.canStartNewConsultation)
    }
}
