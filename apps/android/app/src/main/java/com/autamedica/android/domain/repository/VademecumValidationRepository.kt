package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.VademecumConsensusDetail
import com.autamedica.android.domain.model.VademecumPublicProfilePreference
import com.autamedica.android.domain.model.VademecumQueueAndCoverage
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumTargetType
import com.autamedica.android.domain.model.VademecumUpsertValidationResult
import com.autamedica.android.domain.model.VademecumValidationRules
import com.autamedica.android.domain.model.VademecumValidatorMetrics
import com.autamedica.android.domain.model.VademecumVerdict

/**
 * Authenticated peer-validation contract for the Clinical Vademecum (#1291).
 * Reuses existing Supabase RPCs verbatim; never uses elevated backend credentials or bypasses RLS.
 */
interface VademecumValidationRepository {

    suspend fun getQueueAndCoverage(
        severity: VademecumSeverityTier? = null,
        targetType: VademecumTargetType? = null,
        onlyUnvalidatedByMe: Boolean = false,
        search: String? = null,
        limit: Int = VademecumValidationRules.PAGE_SIZE,
        offset: Int = 0,
    ): Result<VademecumQueueAndCoverage>

    suspend fun getInteractionConsensus(
        interactionId: String,
    ): Result<VademecumConsensusDetail>

    suspend fun upsertValidation(
        interactionId: String,
        verdict: VademecumVerdict,
        nuanceComment: String?,
        reviewDurationMs: Int?,
    ): Result<VademecumUpsertValidationResult>

    suspend fun getValidatorMetrics(): Result<VademecumValidatorMetrics?>

    /**
     * Read-only lookup of the doctor's existing public-profile preference so the UI can
     * transparently display whether first validation will enable it or preserve an explicit opt-out.
     */
    suspend fun getOwnPublicProfilePreference(): Result<VademecumPublicProfilePreference>
}
