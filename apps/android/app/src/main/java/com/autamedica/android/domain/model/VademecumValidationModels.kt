package com.autamedica.android.domain.model

import java.io.IOException

enum class VademecumVerdict(val wireValue: String) {
    CORRECT("correct"),
    CORRECT_WITH_NUANCE("correct_with_nuance"),
    INCORRECT("incorrect"),
    ;

    companion object {
        fun fromWire(value: String?): VademecumVerdict? =
            entries.firstOrNull { it.wireValue == value?.trim()?.lowercase() }
    }
}

enum class VademecumSeverityTier(val wireValue: String) {
    CONTRAINDICATED("contraindicated"),
    MAJOR_ACTION_REQUIRED("major_action_required"),
    MODERATE_MONITOR("moderate_monitor"),
    MINOR("minor"),
    ;

    companion object {
        fun fromWire(value: String?): VademecumSeverityTier =
            entries.firstOrNull { it.wireValue == value?.trim()?.lowercase() } ?: MINOR
    }
}

enum class VademecumTargetType(val wireValue: String) {
    DRUG("drug"),
    FAMILY("family"),
    ;

    companion object {
        fun fromWire(value: String?): VademecumTargetType =
            if (value?.trim()?.lowercase() == "family") FAMILY else DRUG
    }
}

enum class VademecumValidationStatus(val wireValue: String) {
    ACTIVE("active"),
    REVERTED_BY_PEER("reverted_by_peer"),
    HIDDEN_ABUSE("hidden_abuse"),
    ;

    val isLockedForDoctorEdit: Boolean
        get() = this != ACTIVE

    companion object {
        fun fromWire(value: String?): VademecumValidationStatus =
            entries.firstOrNull { it.wireValue == value?.trim()?.lowercase() } ?: ACTIVE
    }
}

data class VademecumMyValidation(
    val id: String,
    val verdict: VademecumVerdict,
    val nuanceComment: String? = null,
    val status: VademecumValidationStatus = VademecumValidationStatus.ACTIVE,
    val abuseFlagActive: Boolean = false,
    val abuseSignalReason: String? = null,
    val revisionNumber: Int = 1,
    val createdAt: String? = null,
    val updatedAt: String = "",
)

data class VademecumQueueItem(
    val id: String,
    val sourceChapterId: String,
    val sourcePages: String,
    val drugAId: String,
    val drugANameEs: String,
    val drugAPriority: String,
    val targetType: VademecumTargetType,
    val targetDrugId: String? = null,
    val targetDrugNameEs: String? = null,
    val targetFamilyId: String? = null,
    val targetFamilyNameEs: String? = null,
    val interactionType: String,
    val severityTier: VademecumSeverityTier,
    val clinicalConsequence: String,
    val actionNow: String,
    val bibliographicRef: String,
    val totalValidations: Int = 0,
    val correctCount: Int = 0,
    val correctWithNuanceCount: Int = 0,
    val incorrectCount: Int = 0,
    val featuredCount: Int = 0,
    val featuredValidatorsLimit: Int = VademecumValidationRules.TOP_FEATURED_VALIDATORS,
    val featuredSlotsRemaining: Int = VademecumValidationRules.TOP_FEATURED_VALIDATORS,
    val lastValidatedAt: String? = null,
    val myValidation: VademecumMyValidation? = null,
)

data class VademecumQueuePage(
    val items: List<VademecumQueueItem>,
    val total: Int,
    val limit: Int,
    val offset: Int,
    val featuredValidatorsLimit: Int = VademecumValidationRules.TOP_FEATURED_VALIDATORS,
    val callerIsVerifiedDoctor: Boolean = true,
    val isAdmin: Boolean = false,
)

data class VademecumCoverageSummary(
    val totalPublishedInteractions: Int,
    val validatedInteractionsCount: Int,
    val interactionsWithDisagreementCount: Int,
    val totalActiveValidations: Int,
    val activeValidatorsCount: Int,
    val featuredValidatorsLimit: Int = VademecumValidationRules.TOP_FEATURED_VALIDATORS,
    val lastActivityAt: String? = null,
) {
    val unvalidatedInteractionsCount: Int
        get() = (totalPublishedInteractions - validatedInteractionsCount).coerceAtLeast(0)
}

data class VademecumQueueAndCoverage(
    val queue: VademecumQueuePage,
    val coverage: VademecumCoverageSummary?,
)

data class VademecumInteractionInfo(
    val id: String,
    val sourceChapterId: String,
    val sourcePages: String,
    val sourceSection: String,
    val drugAId: String,
    val drugANameEs: String,
    val drugAMonographStatus: String,
    val drugAPriority: String,
    val targetType: VademecumTargetType,
    val targetDrugId: String? = null,
    val targetDrugNameEs: String? = null,
    val targetFamilyId: String? = null,
    val targetFamilyNameEs: String? = null,
    val interactionType: String,
    val severityTier: VademecumSeverityTier,
    val clinicalConsequence: String,
    val onsetWindow: String,
    val actionNow: String,
    val monitoringRequired: String,
    val patientRiskModifiers: List<String> = emptyList(),
    val mechanism: String,
    val aucrOrMagnitude: String? = null,
    val evidenceLevel: String,
    val bibliographicRef: String,
)

data class VademecumConsensusMetrics(
    val totalValidations: Int = 0,
    val correctCount: Int = 0,
    val correctWithNuanceCount: Int = 0,
    val incorrectCount: Int = 0,
    val lastValidatedAt: String? = null,
    val featuredValidatorsLimit: Int = VademecumValidationRules.TOP_FEATURED_VALIDATORS,
    val featuredCount: Int = 0,
    val featuredSlotsRemaining: Int = VademecumValidationRules.TOP_FEATURED_VALIDATORS,
)

data class VademecumPeerValidation(
    val id: String,
    val doctorName: String,
    val specialty: String? = null,
    val careCountry: String? = null,
    val publicProfileEnabled: Boolean = false,
    val verdict: VademecumVerdict,
    val nuanceComment: String? = null,
    val revisionNumber: Int = 1,
    val status: VademecumValidationStatus = VademecumValidationStatus.ACTIVE,
    val abuseFlagActive: Boolean = false,
    val updatedAt: String = "",
    val isMine: Boolean = false,
)

data class VademecumValidationHistoryEntry(
    val id: String,
    val action: String,
    val previousVerdict: VademecumVerdict? = null,
    val newVerdict: VademecumVerdict? = null,
    val reason: String? = null,
    val revisionNumber: Int = 1,
    val createdAt: String = "",
)

data class VademecumConsensusDetail(
    val interaction: VademecumInteractionInfo,
    val consensus: VademecumConsensusMetrics,
    val myValidation: VademecumMyValidation? = null,
    val allPeerValidations: List<VademecumPeerValidation> = emptyList(),
    val history: List<VademecumValidationHistoryEntry> = emptyList(),
    val isAdmin: Boolean = false,
)

data class VademecumUpsertValidationResult(
    val validation: VademecumMyValidation,
    val consensus: VademecumConsensusMetrics,
    val abuseFlagged: Boolean = false,
)

data class VademecumValidatorMetrics(
    val myActiveValidationsCount: Int = 0,
    val myCriticalValidationsCount: Int = 0,
    val myVisibilityBoostPoints: Double = 0.0,
    val myDispatchBoostPercent: Double = 0.0,
    val livePresenceActive: Boolean = false,
)

/**
 * Mirrors the auto-enable/opt-out SQL rule from 20261220140000_vademecum_public_validator_exposure.sql:
 * validating turns `public_profile_enabled` ON by default unless the physician previously opted out
 * (`public_profile_enabled == false` AND any of `updated_at / updated_by / published_at` is non-null).
 * Android never alters this preference directly.
 */
data class VademecumPublicProfilePreference(
    val publicProfileEnabled: Boolean = false,
    val hasExplicitOptOut: Boolean = false,
    val isKnown: Boolean = false,
) {
    val willAutoEnableOnFirstValidation: Boolean
        get() = isKnown && !publicProfileEnabled && !hasExplicitOptOut
}

sealed interface VademecumValidationError {
    data object Offline : VademecumValidationError
    data object SessionExpired : VademecumValidationError
    data object DoctorVerificationRequired : VademecumValidationError
    data object ValidationLocked : VademecumValidationError
    data object ValidationConflict : VademecumValidationError
    data object InteractionNotFound : VademecumValidationError
    data object InteractionNotPublished : VademecumValidationError
    data object NuanceCommentTooLong : VademecumValidationError
    data object ServiceUnavailable : VademecumValidationError
    data object Network : VademecumValidationError
    data object Unexpected : VademecumValidationError
}

class VademecumValidationException(
    val error: VademecumValidationError,
    cause: Throwable? = null,
) : Exception(error.toString(), cause)

object VademecumValidationRules {
    const val TOP_FEATURED_VALIDATORS = 20
    const val MAX_NUANCE_LENGTH = 2000
    const val MAX_SEARCH_LENGTH = 120
    const val PAGE_SIZE = 25
    const val SEARCH_DEBOUNCE_MS = 300L
    const val MAX_REVIEW_DURATION_MS = 3_600_000

    private val INTERACTION_ID_REGEX = Regex("^INT-[A-Z0-9_-]{3,80}$")

    fun isValidInteractionId(value: String): Boolean =
        INTERACTION_ID_REGEX.matches(value.trim())

    fun sanitizeSearch(raw: String?): String? =
        raw?.trim()?.takeIf { it.isNotEmpty() }?.take(MAX_SEARCH_LENGTH)

    fun normalizeNuanceComment(raw: String?): String? =
        raw?.trim()?.takeIf { it.isNotEmpty() }

    fun isNuanceCommentValid(raw: String?): Boolean =
        (raw?.trim()?.length ?: 0) <= MAX_NUANCE_LENGTH

    fun clampReviewDurationMs(durationMs: Long?): Int? {
        if (durationMs == null || durationMs < 0L) return null
        return durationMs.coerceAtMost(MAX_REVIEW_DURATION_MS.toLong()).toInt()
    }

    fun mapThrowable(throwable: Throwable): VademecumValidationError {
        if (throwable is VademecumValidationException) return throwable.error
        if (throwable is IOException) return VademecumValidationError.Network

        val msg = (throwable.message ?: throwable.cause?.message).orEmpty().lowercase()
        return when {
            msg.contains("jwt") ||
                msg.contains("token is expired") ||
                msg.contains("session_expired") ||
                msg.contains("unauthenticated") ||
                msg.contains("401") ||
                msg.contains("not authenticated") ->
                VademecumValidationError.SessionExpired

            msg.contains("validation_locked_pending_peer_review") ->
                VademecumValidationError.ValidationLocked

            msg.contains("doctor_verification_required") ||
                msg.contains("42501") ||
                msg.contains("permission denied") ->
                VademecumValidationError.DoctorVerificationRequired

            msg.contains("23505") ||
                msg.contains("validation_conflict") ||
                msg.contains("duplicate key") ||
                msg.contains("409") ->
                VademecumValidationError.ValidationConflict

            msg.contains("interaction_not_published") ->
                VademecumValidationError.InteractionNotPublished

            msg.contains("interaction_not_found") ||
                msg.contains("p0002") ||
                msg.contains("404") ->
                VademecumValidationError.InteractionNotFound

            msg.contains("nuance_comment_too_long") ->
                VademecumValidationError.NuanceCommentTooLong

            msg.contains("42883") ||
                msg.contains("pgrst202") ||
                msg.contains("42p01") ||
                msg.contains("pgrst205") ||
                msg.contains("could not find the function") ||
                msg.contains("schema cache") ||
                msg.contains("503") ->
                VademecumValidationError.ServiceUnavailable

            msg.contains("unable to resolve host") ||
                msg.contains("failed to connect") ||
                msg.contains("timeout") ||
                msg.contains("network") ||
                msg.contains("socket") ->
                VademecumValidationError.Network

            else -> VademecumValidationError.Unexpected
        }
    }
}
