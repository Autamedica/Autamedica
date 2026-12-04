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
    fun `allows starting a new consultation when a paid-tier request expired without confirmed payment`() {
        val state = PharmacyIntakeUiState(
            activeRequestId = "req-br-expired-unpaid",
            status = PharmacyConsultationStatus.EXPIRED,
            careCountry = "BR",
            currency = "BRL",
            priceMinor = 7900,
            paymentStatus = "not_started",
        )

        assertTrue(state.requiresDispatchPayment)
        assertTrue(state.isExpiredWithoutConfirmedPayment)
        assertTrue(state.canStartNewConsultation)
    }

    @Test
    fun `blocks starting a new consultation when an expired request has an approved or pending payment`() {
        val approved = PharmacyIntakeUiState(
            activeRequestId = "req-br-expired-approved",
            status = PharmacyConsultationStatus.EXPIRED,
            careCountry = "BR",
            currency = "BRL",
            priceMinor = 7900,
            paymentStatus = "approved",
        )
        val pending = approved.copy(paymentStatus = "pending")

        assertFalse(approved.isExpiredWithoutConfirmedPayment)
        assertFalse(approved.canStartNewConsultation)
        assertFalse(pending.isExpiredWithoutConfirmedPayment)
        assertFalse(pending.canStartNewConsultation)
    }
}
