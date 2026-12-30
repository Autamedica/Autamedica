package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.WalletMovement

data class WalletBalanceDetails(
    val availableCreditCents: Long,
    val currency: String?,
    val lockedCreditCents: Long = 0L,
    val totalCreditCents: Long = availableCreditCents + lockedCreditCents,
    val movements: List<WalletMovement> = emptyList(),
)

interface WalletRepository {
    suspend fun getWalletBalance(): Result<Long>

    /**
     * Currency must be sourced from the authenticated wallet endpoint.
     * Old test repositories can return a balance with unknown denomination,
     * which is never sufficient to initiate a topup.
     */
    suspend fun getWalletBalanceDetails(): Result<WalletBalanceDetails> =
        getWalletBalance().map { WalletBalanceDetails(it, null) }

    suspend fun createTopupPreference(amount: Double): Result<String>

    suspend fun submitWalletTopupBricksPayment(
        amount: Double,
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> =
        Result.failure(UnsupportedOperationException("wallet_bricks_topup_unavailable"))
}
