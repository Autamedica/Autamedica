package com.autamedica.android.data.repository

import com.autamedica.android.data.remote.currentAuthenticatedUserIdOrNull
import com.autamedica.android.domain.model.VademecumConsensusDetail
import com.autamedica.android.domain.model.VademecumConsensusMetrics
import com.autamedica.android.domain.model.VademecumCoverageSummary
import com.autamedica.android.domain.model.VademecumInteractionInfo
import com.autamedica.android.domain.model.VademecumMyValidation
import com.autamedica.android.domain.model.VademecumPeerValidation
import com.autamedica.android.domain.model.VademecumPublicProfilePreference
import com.autamedica.android.domain.model.VademecumQueueAndCoverage
import com.autamedica.android.domain.model.VademecumQueueItem
import com.autamedica.android.domain.model.VademecumQueuePage
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumTargetType
import com.autamedica.android.domain.model.VademecumUpsertValidationResult
import com.autamedica.android.domain.model.VademecumValidationError
import com.autamedica.android.domain.model.VademecumValidationException
import com.autamedica.android.domain.model.VademecumValidationHistoryEntry
import com.autamedica.android.domain.model.VademecumValidationRules
import com.autamedica.android.domain.model.VademecumValidationStatus
import com.autamedica.android.domain.model.VademecumValidatorMetrics
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.domain.repository.VademecumValidationRepository
import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class VademecumValidationRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
) : VademecumValidationRepository {

    override suspend fun getQueueAndCoverage(
        severity: VademecumSeverityTier?,
        targetType: VademecumTargetType?,
        onlyUnvalidatedByMe: Boolean,
        search: String?,
        limit: Int,
        offset: Int,
    ): Result<VademecumQueueAndCoverage> = runCatching {
        ensureAuthenticated()
        val safeLimit = limit.coerceIn(1, 100)
        val safeOffset = offset.coerceAtLeast(0)
        val cleanSearch = VademecumValidationRules.sanitizeSearch(search)

        val queueParams = buildJsonObject {
            put("p_severity", severity?.wireValue?.let(::JsonPrimitive) ?: JsonNull)
            put("p_target_type", targetType?.wireValue?.let(::JsonPrimitive) ?: JsonNull)
            put("p_only_unvalidated_by_me", onlyUnvalidatedByMe)
            put("p_search", cleanSearch?.let(::JsonPrimitive) ?: JsonNull)
            put("p_limit", safeLimit)
            put("p_offset", safeOffset)
        }

        coroutineScope {
            val queueDeferred = async {
                supabaseClient.postgrest
                    .rpc(RPC_GET_QUEUE, queueParams)
                    .decodeAs<JsonObject>()
            }
            val coverageDeferred = async {
                runCatching {
                    supabaseClient.postgrest
                        .rpc(RPC_GET_COVERAGE)
                        .decodeAs<JsonObject>()
                }.getOrNull()
            }

            val queueJson = queueDeferred.await()
            val coverageJson = coverageDeferred.await()
            VademecumQueueAndCoverage(
                queue = VademecumValidationJsonParser.parseQueuePage(queueJson),
                coverage = coverageJson?.let(VademecumValidationJsonParser::parseCoverageSummary),
            )
        }
    }.recoverCatching { throwable ->
        if (throwable is CancellationException) throw throwable
        val mapped = VademecumValidationRules.mapThrowable(throwable)
        SecureLog.warn("[VademecumValidation] Queue RPC failed: $mapped")
        throw VademecumValidationException(mapped, throwable)
    }

    override suspend fun getInteractionConsensus(
        interactionId: String,
    ): Result<VademecumConsensusDetail> = runCatching {
        ensureAuthenticated()
        val cleanId = interactionId.trim()
        if (!VademecumValidationRules.isValidInteractionId(cleanId)) {
            throw VademecumValidationException(VademecumValidationError.InteractionNotFound)
        }
        val params = buildJsonObject {
            put("p_interaction_id", cleanId)
            put("p_public_only", false)
        }
        val payload = supabaseClient.postgrest
            .rpc(RPC_GET_CONSENSUS, params)
            .decodeAs<JsonObject>()
        VademecumValidationJsonParser.parseConsensusDetail(payload)
    }.recoverCatching { throwable ->
        if (throwable is CancellationException) throw throwable
        val mapped = VademecumValidationRules.mapThrowable(throwable)
        SecureLog.warn("[VademecumValidation] Consensus RPC failed: $mapped")
        throw VademecumValidationException(mapped, throwable)
    }

    override suspend fun upsertValidation(
        interactionId: String,
        verdict: VademecumVerdict,
        nuanceComment: String?,
        reviewDurationMs: Int?,
    ): Result<VademecumUpsertValidationResult> = runCatching {
        ensureAuthenticated()
        val cleanId = interactionId.trim()
        if (!VademecumValidationRules.isValidInteractionId(cleanId)) {
            throw VademecumValidationException(VademecumValidationError.InteractionNotFound)
        }
        if (!VademecumValidationRules.isNuanceCommentValid(nuanceComment)) {
            throw VademecumValidationException(VademecumValidationError.NuanceCommentTooLong)
        }
        val normalizedNuance = VademecumValidationRules.normalizeNuanceComment(nuanceComment)
        val clampedDuration = VademecumValidationRules.clampReviewDurationMs(reviewDurationMs?.toLong())

        val params = buildJsonObject {
            put("p_interaction_id", cleanId)
            put("p_verdict", verdict.wireValue)
            put("p_nuance_comment", normalizedNuance?.let(::JsonPrimitive) ?: JsonNull)
            put("p_review_duration_ms", clampedDuration?.let(::JsonPrimitive) ?: JsonNull)
        }
        val payload = supabaseClient.postgrest
            .rpc(RPC_UPSERT_VALIDATION, params)
            .decodeAs<JsonObject>()
        VademecumValidationJsonParser.parseUpsertResult(payload)
    }.recoverCatching { throwable ->
        if (throwable is CancellationException) throw throwable
        val mapped = VademecumValidationRules.mapThrowable(throwable)
        SecureLog.warn("[VademecumValidation] Upsert RPC failed: $mapped")
        throw VademecumValidationException(mapped, throwable)
    }

    override suspend fun getValidatorMetrics(): Result<VademecumValidatorMetrics?> = runCatching {
        ensureAuthenticated()
        val payload = supabaseClient.postgrest
            .rpc(RPC_GET_METRICS)
            .decodeAs<JsonObject>()
        VademecumValidationJsonParser.parseValidatorMetrics(payload)
    }.recoverCatching { throwable ->
        if (throwable is CancellationException) throw throwable
        val mapped = VademecumValidationRules.mapThrowable(throwable)
        if (mapped == VademecumValidationError.ServiceUnavailable) {
            return@recoverCatching null
        }
        SecureLog.warn("[VademecumValidation] Metrics RPC failed: $mapped")
        throw VademecumValidationException(mapped, throwable)
    }

    override suspend fun getOwnPublicProfilePreference(): Result<VademecumPublicProfilePreference> = runCatching {
        val userId = supabaseClient.currentAuthenticatedUserIdOrNull()
            ?: throw VademecumValidationException(VademecumValidationError.SessionExpired)
        val rows = runCatching {
            supabaseClient.postgrest
                .from("doctors")
                .select(
                    Columns.list(
                        "public_profile_enabled",
                        "public_profile_opt_out",
                        "public_profile_updated_at",
                        "public_profile_updated_by",
                        "public_profile_published_at",
                    ),
                ) {
                    filter { eq("user_id", userId) }
                    limit(1)
                }
                .decodeList<DoctorPublicProfilePrefDto>()
        }.recoverCatching { firstError ->
            if (firstError is CancellationException) throw firstError
            supabaseClient.postgrest
                .from("doctors")
                .select(
                    Columns.list(
                        "public_profile_enabled",
                        "public_profile_updated_at",
                        "public_profile_updated_by",
                        "public_profile_published_at",
                    ),
                ) {
                    filter { eq("user_id", userId) }
                    limit(1)
                }
                .decodeList<DoctorPublicProfilePrefDto>()
        }.getOrThrow()
        val row = rows.firstOrNull()
            ?: return@runCatching VademecumPublicProfilePreference(isKnown = false)
        val explicitOptOut = row.publicProfileOptOut
        val hasExplicitOptOut = when {
            explicitOptOut != null -> explicitOptOut
            row.publicProfileEnabled == true -> false
            else -> !row.publicProfileUpdatedAt.isNullOrBlank() ||
                !row.publicProfileUpdatedBy.isNullOrBlank() ||
                !row.publicProfilePublishedAt.isNullOrBlank()
        }
        val enabled = row.publicProfileEnabled == true && !hasExplicitOptOut
        VademecumPublicProfilePreference(
            publicProfileEnabled = enabled,
            hasExplicitOptOut = hasExplicitOptOut,
            isKnown = true,
        )
    }.recoverCatching { throwable ->
        if (throwable is CancellationException) throw throwable
        SecureLog.warn("[VademecumValidation] Read-only public profile preference unavailable")
        VademecumPublicProfilePreference(isKnown = false)
    }

    private fun ensureAuthenticated() {
        if (supabaseClient.currentAuthenticatedUserIdOrNull().isNullOrBlank()) {
            throw VademecumValidationException(VademecumValidationError.SessionExpired)
        }
    }

    @Serializable
    private data class DoctorPublicProfilePrefDto(
        @SerialName("public_profile_enabled") val publicProfileEnabled: Boolean? = null,
        @SerialName("public_profile_opt_out") val publicProfileOptOut: Boolean? = null,
        @SerialName("public_profile_updated_at") val publicProfileUpdatedAt: String? = null,
        @SerialName("public_profile_updated_by") val publicProfileUpdatedBy: String? = null,
        @SerialName("public_profile_published_at") val publicProfilePublishedAt: String? = null,
    )

    companion object {
        const val RPC_GET_QUEUE = "get_vademecum_validation_queue"
        const val RPC_GET_COVERAGE = "get_vademecum_validation_coverage"
        const val RPC_GET_CONSENSUS = "get_vademecum_interaction_consensus"
        const val RPC_UPSERT_VALIDATION = "upsert_vademecum_interaction_validation"
        const val RPC_GET_METRICS = "get_vademecum_validator_metrics"
    }
}

internal object VademecumValidationJsonParser {

    fun parseQueuePage(obj: JsonObject): VademecumQueuePage {
        val rawItems = obj.arr("items")
        val items = rawItems.mapNotNull { el ->
            (el as? JsonObject)?.let(::parseQueueItem)
        }
        return VademecumQueuePage(
            items = items,
            total = obj.intVal("total") ?: items.size,
            limit = obj.intVal("limit") ?: VademecumValidationRules.PAGE_SIZE,
            offset = obj.intVal("offset") ?: 0,
            featuredValidatorsLimit = obj.intVal("featured_validators_limit")
                ?: VademecumValidationRules.TOP_FEATURED_VALIDATORS,
            callerIsVerifiedDoctor = obj.boolVal("caller_is_verified_doctor") ?: true,
            isAdmin = obj.boolVal("is_admin") ?: false,
        )
    }

    fun parseQueueItem(obj: JsonObject): VademecumQueueItem? {
        val id = obj.str("id") ?: return null
        val drugAName = obj.str("drug_a_name_es") ?: obj.str("drug_a_id") ?: return null
        return VademecumQueueItem(
            id = id,
            sourceChapterId = obj.str("source_chapter_id").orEmpty(),
            sourcePages = obj.str("source_pages").orEmpty(),
            drugAId = obj.str("drug_a_id").orEmpty(),
            drugANameEs = drugAName,
            drugAPriority = obj.str("drug_a_priority").orEmpty(),
            targetType = VademecumTargetType.fromWire(obj.str("target_type")),
            targetDrugId = obj.str("target_drug_id"),
            targetDrugNameEs = obj.str("target_drug_name_es"),
            targetFamilyId = obj.str("target_family_id"),
            targetFamilyNameEs = obj.str("target_family_name_es"),
            interactionType = obj.str("interaction_type").orEmpty(),
            severityTier = VademecumSeverityTier.fromWire(obj.str("severity_tier")),
            clinicalConsequence = obj.str("clinical_consequence").orEmpty(),
            actionNow = obj.str("action_now").orEmpty(),
            bibliographicRef = obj.str("bibliographic_ref").orEmpty(),
            totalValidations = obj.intVal("total_validations") ?: 0,
            correctCount = obj.intVal("correct_count") ?: 0,
            correctWithNuanceCount = obj.intVal("correct_with_nuance_count") ?: 0,
            incorrectCount = obj.intVal("incorrect_count") ?: 0,
            featuredCount = obj.intVal("featured_count") ?: 0,
            featuredValidatorsLimit = obj.intVal("featured_validators_limit")
                ?: VademecumValidationRules.TOP_FEATURED_VALIDATORS,
            featuredSlotsRemaining = obj.intVal("featured_slots_remaining") ?: 0,
            lastValidatedAt = obj.str("last_validated_at"),
            myValidation = obj.obj("my_validation")?.let(::parseMyValidation),
        )
    }

    fun parseMyValidation(obj: JsonObject): VademecumMyValidation? {
        val id = obj.str("id") ?: return null
        val verdict = VademecumVerdict.fromWire(obj.str("verdict")) ?: return null
        return VademecumMyValidation(
            id = id,
            verdict = verdict,
            nuanceComment = obj.str("nuance_comment"),
            status = VademecumValidationStatus.fromWire(obj.str("status")),
            abuseFlagActive = obj.boolVal("abuse_flag_active") ?: false,
            abuseSignalReason = obj.str("abuse_signal_reason"),
            revisionNumber = obj.intVal("revision_number") ?: 1,
            createdAt = obj.str("created_at"),
            updatedAt = obj.str("updated_at").orEmpty(),
        )
    }

    fun parseCoverageSummary(obj: JsonObject): VademecumCoverageSummary =
        VademecumCoverageSummary(
            totalPublishedInteractions = obj.intVal("total_published_interactions") ?: 0,
            validatedInteractionsCount = obj.intVal("validated_interactions_count") ?: 0,
            interactionsWithDisagreementCount = obj.intVal("interactions_with_disagreement_count") ?: 0,
            totalActiveValidations = obj.intVal("total_active_validations") ?: 0,
            activeValidatorsCount = obj.intVal("active_validators_count") ?: 0,
            featuredValidatorsLimit = obj.intVal("featured_validators_limit")
                ?: VademecumValidationRules.TOP_FEATURED_VALIDATORS,
            lastActivityAt = obj.str("last_activity_at"),
        )

    fun parseConsensusDetail(obj: JsonObject): VademecumConsensusDetail {
        val interactionObj = obj.obj("interaction")
            ?: throw VademecumValidationException(VademecumValidationError.InteractionNotFound)
        val consensusObj = obj.obj("consensus") ?: JsonObject(emptyMap())
        val peerValidations = obj.arr("all_peer_validations").mapNotNull { el ->
            (el as? JsonObject)?.let(::parsePeerValidation)
        }
        val history = obj.arr("history").mapNotNull { el ->
            (el as? JsonObject)?.let(::parseHistoryEntry)
        }

        return VademecumConsensusDetail(
            interaction = parseInteractionInfo(interactionObj),
            consensus = parseConsensusMetrics(consensusObj),
            myValidation = obj.obj("my_validation")?.let(::parseMyValidation),
            allPeerValidations = peerValidations,
            history = history,
            isAdmin = obj.boolVal("is_admin") ?: false,
        )
    }

    fun parseUpsertResult(obj: JsonObject): VademecumUpsertValidationResult {
        val validationObj = obj.obj("validation")
            ?: throw VademecumValidationException(VademecumValidationError.Unexpected)
        val parsedValidation = parseMyValidation(validationObj)
            ?: throw VademecumValidationException(VademecumValidationError.Unexpected)
        val consensusObj = obj.obj("consensus") ?: JsonObject(emptyMap())
        return VademecumUpsertValidationResult(
            validation = parsedValidation,
            consensus = parseConsensusMetrics(consensusObj),
            abuseFlagged = obj.boolVal("abuse_flagged") ?: parsedValidation.abuseFlagActive,
        )
    }

    fun parseValidatorMetrics(obj: JsonObject): VademecumValidatorMetrics {
        val myMetrics = obj.obj("my_metrics") ?: obj
        return VademecumValidatorMetrics(
            myActiveValidationsCount = myMetrics.intVal("active_validations_count")
                ?: myMetrics.intVal("my_active_validations_count")
                ?: 0,
            myCriticalValidationsCount = myMetrics.intVal("critical_validations_count")
                ?: myMetrics.intVal("my_critical_validations_count")
                ?: 0,
            myVisibilityBoostPoints = myMetrics.doubleVal("visibility_boost_points")
                ?: myMetrics.doubleVal("my_visibility_boost_points")
                ?: 0.0,
            myDispatchBoostPercent = myMetrics.doubleVal("dispatch_boost_percent")
                ?: myMetrics.doubleVal("my_dispatch_boost_percent")
                ?: 0.0,
            livePresenceActive = myMetrics.boolVal("live_presence_active") ?: false,
        )
    }

    private fun parseInteractionInfo(obj: JsonObject): VademecumInteractionInfo =
        VademecumInteractionInfo(
            id = obj.str("id").orEmpty(),
            sourceChapterId = obj.str("source_chapter_id").orEmpty(),
            sourcePages = obj.str("source_pages").orEmpty(),
            sourceSection = obj.str("source_section").orEmpty(),
            drugAId = obj.str("drug_a_id").orEmpty(),
            drugANameEs = obj.str("drug_a_name_es") ?: obj.str("drug_a_id").orEmpty(),
            drugAMonographStatus = obj.str("drug_a_monograph_status").orEmpty(),
            drugAPriority = obj.str("drug_a_priority").orEmpty(),
            targetType = VademecumTargetType.fromWire(obj.str("target_type")),
            targetDrugId = obj.str("target_drug_id"),
            targetDrugNameEs = obj.str("target_drug_name_es"),
            targetFamilyId = obj.str("target_family_id"),
            targetFamilyNameEs = obj.str("target_family_name_es"),
            interactionType = obj.str("interaction_type").orEmpty(),
            severityTier = VademecumSeverityTier.fromWire(obj.str("severity_tier")),
            clinicalConsequence = obj.str("clinical_consequence").orEmpty(),
            onsetWindow = obj.str("onset_window").orEmpty(),
            actionNow = obj.str("action_now").orEmpty(),
            monitoringRequired = obj.str("monitoring_required").orEmpty(),
            patientRiskModifiers = obj.arr("patient_risk_modifiers")
                .mapNotNull { it.jsonPrimitive.contentOrNull?.trim()?.takeIf(String::isNotEmpty) },
            mechanism = obj.str("mechanism").orEmpty(),
            aucrOrMagnitude = obj.str("aucr_or_magnitude"),
            evidenceLevel = obj.str("evidence_level").orEmpty(),
            bibliographicRef = obj.str("bibliographic_ref").orEmpty(),
        )

    private fun parseConsensusMetrics(obj: JsonObject): VademecumConsensusMetrics =
        VademecumConsensusMetrics(
            totalValidations = obj.intVal("total_validations") ?: 0,
            correctCount = obj.intVal("correct_count") ?: 0,
            correctWithNuanceCount = obj.intVal("correct_with_nuance_count") ?: 0,
            incorrectCount = obj.intVal("incorrect_count") ?: 0,
            lastValidatedAt = obj.str("last_validated_at"),
            featuredValidatorsLimit = obj.intVal("featured_validators_limit")
                ?: VademecumValidationRules.TOP_FEATURED_VALIDATORS,
            featuredCount = obj.intVal("featured_count") ?: 0,
            featuredSlotsRemaining = obj.intVal("featured_slots_remaining") ?: 0,
        )

    private fun parsePeerValidation(obj: JsonObject): VademecumPeerValidation? {
        val id = obj.str("id") ?: return null
        val verdict = VademecumVerdict.fromWire(obj.str("verdict")) ?: return null
        return VademecumPeerValidation(
            id = id,
            doctorName = obj.str("doctor_name").orEmpty(),
            specialty = obj.str("specialty"),
            careCountry = obj.str("care_country"),
            publicProfileEnabled = obj.boolVal("public_profile_enabled") ?: false,
            verdict = verdict,
            nuanceComment = obj.str("nuance_comment"),
            revisionNumber = obj.intVal("revision_number") ?: 1,
            status = VademecumValidationStatus.fromWire(obj.str("status")),
            abuseFlagActive = obj.boolVal("abuse_flag_active") ?: false,
            updatedAt = obj.str("updated_at").orEmpty(),
            isMine = obj.boolVal("is_mine") ?: false,
        )
    }

    private fun parseHistoryEntry(obj: JsonObject): VademecumValidationHistoryEntry? {
        val id = obj.str("id") ?: return null
        return VademecumValidationHistoryEntry(
            id = id,
            action = obj.str("action").orEmpty(),
            previousVerdict = VademecumVerdict.fromWire(obj.str("previous_verdict")),
            newVerdict = VademecumVerdict.fromWire(obj.str("new_verdict")),
            reason = obj.str("reason"),
            revisionNumber = obj.intVal("revision_number") ?: 1,
            createdAt = obj.str("created_at").orEmpty(),
        )
    }

    private fun JsonObject.str(key: String): String? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return el.jsonPrimitive.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun JsonObject.intVal(key: String): Int? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return el.jsonPrimitive.intOrNull
    }

    private fun JsonObject.doubleVal(key: String): Double? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return el.jsonPrimitive.doubleOrNull
    }

    private fun JsonObject.boolVal(key: String): Boolean? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return el.jsonPrimitive.booleanOrNull
    }

    private fun JsonObject.obj(key: String): JsonObject? {
        val el = this[key] ?: return null
        return if (el is JsonObject) el else null
    }

    private fun JsonObject.arr(key: String): JsonArray {
        val el = this[key] ?: return JsonArray(emptyList())
        return if (el is JsonArray) el else JsonArray(emptyList())
    }
}
