package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import com.autamedica.android.domain.model.DoctorLinkedValidation
import com.autamedica.android.domain.model.DoctorPublicLicense
import com.autamedica.android.domain.model.DoctorPublicProfile
import com.autamedica.android.domain.model.DoctorPublicProfileSlugPolicy
import com.autamedica.android.domain.model.DoctorPublicProfileUpdate
import com.autamedica.android.domain.model.DoctorSocialLinks
import com.autamedica.android.domain.model.DoctorSocialNetwork
import com.autamedica.android.domain.model.SocialUrlValidationErrorCode
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.domain.repository.DoctorPublicProfileRepository
import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import java.io.IOException
import java.net.URI
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.logging.HttpLoggingInterceptor

class DoctorPublicProfileException(
    val httpStatus: Int,
    val errorCode: String? = null,
    val serverMessage: String? = null,
    val fieldErrors: Map<DoctorSocialNetwork, String> = emptyMap(),
    val fieldErrorCodes: Map<DoctorSocialNetwork, SocialUrlValidationErrorCode> = emptyMap(),
) : IOException(
    buildString {
        append("Doctor public profile API failed ($httpStatus")
        if (!errorCode.isNullOrBlank()) append(": $errorCode")
        append(")")
        if (!serverMessage.isNullOrBlank()) append(" — $serverMessage")
    },
)

/**
 * Authenticated Android repository reusing the existing web backend contract:
 * - `GET /api/doctors/public-profile`
 * - `PATCH /api/doctors/public-profile`
 *
 * Also loads the doctor's recent active linked vademecum validations (read-only, RLS-scoped)
 * so reciprocal interaction links are surfaced directly from the Android profile screen.
 * Strips HTTP body logging and disables redirects so Bearer tokens are never leaked.
 */
@Singleton
open class DoctorPublicProfileRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
    sharedHttp: OkHttpClient,
    private val json: Json,
) : DoctorPublicProfileRepository {

    private val privateHttp = sharedHttp.newBuilder().apply {
        interceptors().removeAll { it is HttpLoggingInterceptor }
        networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        cache(null)
        followRedirects(false)
        followSslRedirects(false)
    }.build()

    override suspend fun getPublicProfile(): Result<DoctorPublicProfile> = runCatching {
        val (origin, bearer) = requireAuthenticatedOrigin()
        val profile = fetchPublicProfile(origin = origin, bearer = bearer)
        val linked = if (profile.vademecumValidationsCount > 0) {
            fetchRecentLinkedValidationsBestEffort(
                doctorId = profile.doctorId,
                publicOrigin = origin,
            )
        } else {
            emptyList()
        }
        profile.copy(linkedValidations = linked)
    }.onFailure {
        if (it is CancellationException) throw it
        SecureLog.warn("[DoctorPublicProfile] Failed to load public profile: ${it.message}")
    }

    override suspend fun updatePublicProfile(
        currentProfile: DoctorPublicProfile,
        update: DoctorPublicProfileUpdate,
    ): Result<DoctorPublicProfile> = runCatching {
        require(update.hasChanges) { "no_editable_fields" }
        val (origin, bearer) = requireAuthenticatedOrigin()
        patchPublicProfile(
            origin = origin,
            currentProfile = currentProfile,
            update = update,
            bearer = bearer,
        )
    }.onFailure {
        if (it is CancellationException) throw it
        SecureLog.warn("[DoctorPublicProfile] Failed to update public profile: ${it.message}")
    }

    private suspend fun requireAuthenticatedOrigin(): Pair<String, String> {
        val origin = BuildConfig.WEB_API_URL.trimEnd('/')
        val parsed = URI(origin)
        require(
            parsed.scheme == "https" &&
                !parsed.host.isNullOrBlank() &&
                parsed.userInfo == null,
        ) { "Invalid AutaMedica Web API origin" }

        supabaseClient.auth.awaitInitialization()
        val session = supabaseClient.auth.currentSessionOrNull()
            ?: throw DoctorPublicProfileException(401, "missing_session")
        val accessToken = session.accessToken
        if (accessToken.isBlank()) {
            throw DoctorPublicProfileException(401, "missing_session")
        }
        return origin to accessToken
    }

    /** Internal for MockWebServer regression tests. */
    internal suspend fun fetchPublicProfile(
        origin: String,
        bearer: String,
    ): DoctorPublicProfile = withContext(Dispatchers.IO) {
        require(bearer.isNotBlank()) { "Authenticated doctor required" }
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}$ENDPOINT_PATH")
            .header("Authorization", "Bearer $bearer")
            .header("Cache-Control", "no-store")
            .header("Accept", "application/json")
            .get()
            .build()

        privateHttp.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw parsePublicProfileError(response.code, raw, json)
            }
            parseGetPublicProfileResponse(raw, json)
        }
    }

    /** Internal for MockWebServer regression tests. */
    internal suspend fun patchPublicProfile(
        origin: String,
        currentProfile: DoctorPublicProfile,
        update: DoctorPublicProfileUpdate,
        bearer: String,
    ): DoctorPublicProfile = withContext(Dispatchers.IO) {
        require(bearer.isNotBlank()) { "Authenticated doctor required" }
        val payload = buildDoctorPublicProfilePatchPayload(update)
        val body = payload.toString().toRequestBody(JSON_MEDIA_TYPE)
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}$ENDPOINT_PATH")
            .header("Authorization", "Bearer $bearer")
            .header("Cache-Control", "no-store")
            .header("Accept", "application/json")
            .patch(body)
            .build()

        privateHttp.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw parsePublicProfileError(response.code, raw, json)
            }
            mergePatchPublicProfileResponse(currentProfile, raw, json)
        }
    }

    private suspend fun fetchRecentLinkedValidationsBestEffort(
        doctorId: String,
        publicOrigin: String,
    ): List<DoctorLinkedValidation> {
        if (doctorId.isBlank()) return emptyList()
        return runCatching {
            val validationRows = supabaseClient.postgrest
                .from("vademecum_interaction_validations")
                .select(Columns.list("interaction_id", "verdict", "updated_at")) {
                    filter {
                        eq("doctor_id", doctorId)
                        eq("status", "active")
                        eq("abuse_flag_active", false)
                    }
                    order("updated_at", Order.DESCENDING)
                    limit(MAX_LINKED_VALIDATIONS_PREVIEW)
                }
                .decodeList<DoctorValidationPreviewDto>()

            if (validationRows.isEmpty()) return emptyList()
            val interactionIds = validationRows.map { it.interactionId }.distinct()

            val interactions = supabaseClient.postgrest
                .from("vademecum_drug_interactions")
                .select(
                    Columns.list(
                        "id",
                        "drug_a_id",
                        "target_type",
                        "target_drug_id",
                        "target_family_id",
                        "severity_tier",
                        "publication_status",
                    ),
                ) {
                    filter {
                        isIn("id", interactionIds)
                        eq("publication_status", "approved_published")
                    }
                }
                .decodeList<VademecumInteractionPreviewDto>()
                .associateBy { it.id }

            if (interactions.isEmpty()) return emptyList()

            val drugIds = interactions.values
                .flatMap { listOfNotNull(it.drugAId, it.targetDrugId) }
                .distinct()
            val familyIds = interactions.values
                .mapNotNull { it.targetFamilyId }
                .distinct()

            val drugsById = if (drugIds.isNotEmpty()) {
                supabaseClient.postgrest
                    .from("vademecum_active_ingredients")
                    .select(Columns.list("id", "inn_es")) {
                        filter { isIn("id", drugIds) }
                    }
                    .decodeList<VademecumIngredientPreviewDto>()
                    .associate { it.id to it.innEs }
            } else {
                emptyMap()
            }

            val familiesById = if (familyIds.isNotEmpty()) {
                supabaseClient.postgrest
                    .from("vademecum_drug_families")
                    .select(Columns.list("id", "name_es")) {
                        filter { isIn("id", familyIds) }
                    }
                    .decodeList<VademecumFamilyPreviewDto>()
                    .associate { it.id to it.nameEs }
            } else {
                emptyMap()
            }

            validationRows.mapNotNull { row ->
                val interaction = interactions[row.interactionId] ?: return@mapNotNull null
                val verdict = VademecumVerdict.fromWire(row.verdict) ?: return@mapNotNull null
                val drugAName = drugsById[interaction.drugAId]?.trim().orEmpty()
                val targetName = if (interaction.targetType.equals("family", ignoreCase = true)) {
                    interaction.targetFamilyId?.let { familiesById[it] }?.trim().orEmpty()
                } else {
                    interaction.targetDrugId?.let { drugsById[it] }?.trim().orEmpty()
                }
                if (drugAName.isEmpty() || targetName.isEmpty()) return@mapNotNull null
                val publicUrl = DoctorPublicProfileSlugPolicy.buildInteractionPublicUrl(
                    origin = publicOrigin,
                    drugANameEs = drugAName,
                    targetNameEs = targetName,
                ) ?: return@mapNotNull null

                DoctorLinkedValidation(
                    interactionId = interaction.id,
                    drugANameEs = drugAName,
                    targetNameEs = targetName,
                    verdict = verdict,
                    severityTier = VademecumSeverityTier.fromWire(interaction.severityTier),
                    updatedAt = row.updatedAt,
                    publicUrl = publicUrl,
                )
            }
        }.onFailure {
            if (it is CancellationException) throw it
            SecureLog.warn("[DoctorPublicProfile] Recent linked validations preview unavailable")
        }.getOrDefault(emptyList())
    }

    @Serializable
    private data class DoctorValidationPreviewDto(
        @SerialName("interaction_id") val interactionId: String,
        val verdict: String,
        @SerialName("updated_at") val updatedAt: String? = null,
    )

    @Serializable
    private data class VademecumInteractionPreviewDto(
        val id: String,
        @SerialName("drug_a_id") val drugAId: String,
        @SerialName("target_type") val targetType: String = "drug",
        @SerialName("target_drug_id") val targetDrugId: String? = null,
        @SerialName("target_family_id") val targetFamilyId: String? = null,
        @SerialName("severity_tier") val severityTier: String? = null,
        @SerialName("publication_status") val publicationStatus: String? = null,
    )

    @Serializable
    private data class VademecumIngredientPreviewDto(
        val id: String,
        @SerialName("inn_es") val innEs: String,
    )

    @Serializable
    private data class VademecumFamilyPreviewDto(
        val id: String,
        @SerialName("name_es") val nameEs: String,
    )

    companion object {
        const val ENDPOINT_PATH = "/api/doctors/public-profile"
        private const val MAX_LINKED_VALIDATIONS_PREVIEW = 5L
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}

internal fun buildDoctorPublicProfilePatchPayload(update: DoctorPublicProfileUpdate): JsonObject =
    buildJsonObject {
        update.publicProfileEnabled?.let { put("public_profile_enabled", it) }
        update.publicProfileOptOut?.let { put("public_profile_opt_out", it) }
        update.publicProfileAcceptsConsultations?.let { put("public_profile_accepts_consultations", it) }
        update.socialLinks?.let { links ->
            put(
                "social_links",
                buildJsonObject {
                    put("facebook", links.facebook?.let(::JsonPrimitive) ?: JsonNull)
                    put("linkedin", links.linkedin?.let(::JsonPrimitive) ?: JsonNull)
                    put("instagram", links.instagram?.let(::JsonPrimitive) ?: JsonNull)
                },
            )
        }
        update.socialLinksPublicConsent?.let { put("social_links_public_consent", it) }
    }

internal fun parseGetPublicProfileResponse(raw: String, json: Json = Json): DoctorPublicProfile {
    val root = runCatching { json.parseToJsonElement(raw).jsonObject }
        .getOrElse { throw DoctorPublicProfileException(502, "invalid_json") }
    val data = root["data"] as? JsonObject
        ?: throw DoctorPublicProfileException(502, "missing_profile_data")

    val doctorId = data.optString("id")
        ?: throw DoctorPublicProfileException(502, "missing_doctor_id")
    val licenses = parseLicenses(data["licenses"] as? JsonArray)
    val socialObj = data["social_links"] as? JsonObject
    val socialLinks = DoctorSocialLinks(
        facebook = socialObj?.optString("facebook"),
        linkedin = socialObj?.optString("linkedin"),
        instagram = socialObj?.optString("instagram"),
    )

    val explicitOptOut = data.optBoolean("public_profile_opt_out") ?: false
    val rawEnabled = data.optBoolean("public_profile_enabled") ?: false

    return DoctorPublicProfile(
        doctorId = doctorId,
        careCountry = data.optString("care_country"),
        ufBrazil = data.optString("uf_brazil"),
        enrollmentJurisdiction = data.optString("enrollment_jurisdiction"),
        firstName = data.optString("first_name"),
        lastName = data.optString("last_name"),
        specialty = data.optString("specialty"),
        subspecialty = data.optString("subspecialty"),
        licenses = licenses,
        vademecumValidationsCount = (data.optInt("vademecum_validations_count") ?: 0).coerceAtLeast(0),
        linkedValidations = emptyList(),
        publicProfileEnabled = rawEnabled && !explicitOptOut,
        publicProfileSlug = data.optString("public_profile_slug"),
        publicProfileOptOut = explicitOptOut,
        publicProfileOptOutAt = data.optString("public_profile_opt_out_at"),
        publicProfileAcceptsConsultations = data.optBoolean("public_profile_accepts_consultations") ?: true,
        publicProfilePublishedAt = data.optString("public_profile_published_at"),
        publicProfileUpdatedAt = data.optString("public_profile_updated_at"),
        socialLinks = socialLinks,
        socialLinksPublicConsent = data.optBoolean("social_links_public_consent") ?: false,
    )
}

internal fun mergePatchPublicProfileResponse(
    current: DoctorPublicProfile,
    raw: String,
    json: Json = Json,
): DoctorPublicProfile {
    val root = runCatching { json.parseToJsonElement(raw).jsonObject }
        .getOrElse { throw DoctorPublicProfileException(502, "invalid_json") }
    val data = root["data"] as? JsonObject
        ?: throw DoctorPublicProfileException(502, "missing_profile_data")

    val hasOptOutKey = data.containsKey("public_profile_opt_out")
    val nextOptOut = if (hasOptOutKey) {
        data.optBoolean("public_profile_opt_out") ?: false
    } else {
        current.publicProfileOptOut
    }
    val nextEnabledRaw = if (data.containsKey("public_profile_enabled")) {
        data.optBoolean("public_profile_enabled") ?: current.publicProfileEnabled
    } else {
        current.publicProfileEnabled
    }
    val nextSocial = (data["social_links"] as? JsonObject)?.let { socialObj ->
        DoctorSocialLinks(
            facebook = socialObj.optString("facebook"),
            linkedin = socialObj.optString("linkedin"),
            instagram = socialObj.optString("instagram"),
        )
    } ?: current.socialLinks

    return current.copy(
        doctorId = data.optString("id") ?: current.doctorId,
        publicProfileEnabled = nextEnabledRaw && !nextOptOut,
        publicProfileSlug = if (data.containsKey("public_profile_slug")) {
            data.optString("public_profile_slug") ?: current.publicProfileSlug
        } else {
            current.publicProfileSlug
        },
        publicProfileOptOut = nextOptOut,
        publicProfileOptOutAt = if (data.containsKey("public_profile_opt_out_at")) {
            data.optString("public_profile_opt_out_at")
        } else {
            current.publicProfileOptOutAt
        },
        publicProfileAcceptsConsultations = if (data.containsKey("public_profile_accepts_consultations")) {
            data.optBoolean("public_profile_accepts_consultations") ?: current.publicProfileAcceptsConsultations
        } else {
            current.publicProfileAcceptsConsultations
        },
        publicProfilePublishedAt = if (data.containsKey("public_profile_published_at")) {
            data.optString("public_profile_published_at")
        } else {
            current.publicProfilePublishedAt
        },
        publicProfileUpdatedAt = if (data.containsKey("public_profile_updated_at")) {
            data.optString("public_profile_updated_at")
        } else {
            current.publicProfileUpdatedAt
        },
        socialLinks = nextSocial,
        socialLinksPublicConsent = if (data.containsKey("social_links_public_consent")) {
            data.optBoolean("social_links_public_consent") ?: current.socialLinksPublicConsent
        } else {
            current.socialLinksPublicConsent
        },
    )
}

internal fun parsePublicProfileError(
    httpStatus: Int,
    raw: String,
    json: Json = Json,
): DoctorPublicProfileException {
    val root = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
        ?: return DoctorPublicProfileException(httpStatus)

    val errorCode = root.optString("error")
        ?: runCatching { (root["error"] as? JsonObject)?.optString("code") }.getOrNull()
    val serverMessage = root.optString("message")
        ?: root.optString("details")
        ?: runCatching { (root["error"] as? JsonObject)?.optString("message") }.getOrNull()

    val fieldErrors = linkedMapOf<DoctorSocialNetwork, String>()
    (root["field_errors"] as? JsonObject)?.forEach { (key, value) ->
        val net = DoctorSocialNetwork.fromWireKey(key) ?: return@forEach
        val msg = runCatching { value.jsonPrimitive.contentOrNull?.trim() }.getOrNull()
        if (!msg.isNullOrEmpty()) fieldErrors[net] = msg
    }

    val fieldErrorCodes = linkedMapOf<DoctorSocialNetwork, SocialUrlValidationErrorCode>()
    val topNetwork = DoctorSocialNetwork.fromWireKey(root.optString("network"))
    val topCode = SocialUrlValidationErrorCode.fromWireCode(root.optString("code"))
    if (topNetwork != null && topCode != null) {
        fieldErrorCodes[topNetwork] = topCode
    }

    return DoctorPublicProfileException(
        httpStatus = httpStatus,
        errorCode = errorCode,
        serverMessage = serverMessage,
        fieldErrors = fieldErrors,
        fieldErrorCodes = fieldErrorCodes,
    )
}

private fun parseLicenses(array: JsonArray?): List<DoctorPublicLicense> {
    if (array == null) return emptyList()
    return array.mapNotNull { element ->
        val obj = element as? JsonObject ?: return@mapNotNull null
        val type = obj.optString("license_type") ?: return@mapNotNull null
        val number = obj.optString("license_number") ?: return@mapNotNull null
        DoctorPublicLicense(licenseType = type, licenseNumber = number)
    }
}

private fun JsonObject.optString(key: String): String? {
    val el = this[key] ?: return null
    if (el is JsonNull) return null
    return runCatching { el.jsonPrimitive.contentOrNull?.trim()?.takeIf { it.isNotEmpty() } }.getOrNull()
}

private fun JsonObject.optBoolean(key: String): Boolean? {
    val el = this[key] ?: return null
    if (el is JsonNull) return null
    return runCatching { el.jsonPrimitive.booleanOrNull }.getOrNull()
}

private fun JsonObject.optInt(key: String): Int? {
    val el = this[key] ?: return null
    if (el is JsonNull) return null
    return runCatching { el.jsonPrimitive.intOrNull }.getOrNull()
}
