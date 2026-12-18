package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.DoctorCredentialFile
import com.autamedica.android.domain.model.DoctorProfessionalProfileUpdate
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.autamedica.android.domain.model.encodeDoctorVisualAssetDataUrl
import com.autamedica.android.domain.model.validateDoctorProfessionalProfileUpdate
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import java.io.IOException
import java.net.URI
import java.time.OffsetDateTime
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.logging.HttpLoggingInterceptor

class DoctorVisualIdentityException(
    val httpStatus: Int,
    val errorCode: String? = null,
) : IOException("Doctor identity API failed ($httpStatus${errorCode?.let { ": $it" }.orEmpty()})")

internal fun buildDoctorVisualAssetPayload(
    type: DoctorVisualAssetType,
    bytes: ByteArray,
    mimeType: String,
): JsonObject {
    val dataUrl = encodeDoctorVisualAssetDataUrl(bytes, mimeType)
    return buildJsonObject {
        put("type", type.apiValue)
        put("image", dataUrl)
    }
}

internal fun buildDoctorProfessionalUpdatePayload(
    normalized: DoctorProfessionalProfileUpdate,
): JsonObject {
    return buildJsonObject {
        normalized.firstName?.let { put("first_name", it) }
        normalized.lastName?.let { put("last_name", it) }
        normalized.phone?.let { put("phone", it) }
        put("care_country", normalized.careCountry)
        put("license_type", normalized.licenseType)
        put("license_number", normalized.licenseNumber)
        put("specialty", normalized.specialty)
        normalized.subspecialty?.let { put("subspecialty", it) }
        normalized.professionalAddress?.let { put("professional_address", it) }
        if (normalized.careCountry == "BR") {
            normalized.ufBrazil?.let { put("uf_brazil", it) }
            normalized.rqeNumber?.let { put("rqe_number", it) }
            normalized.cpf?.let { put("cpf", it) }
        } else {
            normalized.refepsId?.let { put("refeps_id", it) }
            normalized.enrollmentEntity?.let { put("enrollment_entity", it) }
            normalized.enrollmentJurisdiction?.let { put("enrollment_jurisdiction", it) }
        }
    }
}

/**
 * Authenticated Android client reusing the existing web backend endpoints:
 * - `POST /api/doctors/signature` for visual signature & stamp upload (<= 500 KB PNG/WebP/JPEG)
 * - `POST /api/profiles/doctors` for editing doctor professional credentials (AR / BR)
 *
 * Strips HTTP body logging and disables redirects so Bearer tokens, signature
 * images, and CPF values are never leaked into logs or across hosts.
 */
@Singleton
open class DoctorVisualIdentityClient @Inject constructor(
    private val supabaseClient: SupabaseClient,
    sharedHttp: OkHttpClient,
    private val json: Json,
) {
    private val privateHttp = sharedHttp.newBuilder().apply {
        interceptors().removeAll { it is HttpLoggingInterceptor }
        networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        cache(null)
        followRedirects(false)
        followSslRedirects(false)
    }.build()

    open suspend fun uploadCredential(
        item: DoctorCredential,
        bytes: ByteArray,
        expectedUserId: String,
    ): Result<DoctorCredentialFile> = runCatching {
        val (origin, bearer) = requireAuthenticatedOrigin(expectedUserId)
        postCredential(origin, item, bytes, bearer)
    }.onFailure {
        if (it is CancellationException) throw it
    }

    internal suspend fun postCredential(
        origin: String,
        item: DoctorCredential,
        bytes: ByteArray,
        bearer: String,
    ): DoctorCredentialFile = withContext(Dispatchers.IO) {
        require(bearer.isNotBlank())
        val kind = requireNotNull(item.fileKind)
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}/api/doctors/credential-files?kind=$kind")
            .header("Authorization", "Bearer $bearer")
            .header("Cache-Control", "no-store")
            .header("Accept", "application/json")
            .post(bytes.toRequestBody(doctorCredentialMime(bytes).toMediaType()))
            .build()
        privateHttp.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw DoctorVisualIdentityException(response.code)
            val root = json.parseToJsonElement(response.body?.string().orEmpty()).jsonObject
            check(root["success"]?.jsonPrimitive?.booleanOrNull == true)
            val data = root.getValue("data").jsonObject
            check(data["kind"]?.jsonPrimitive?.contentOrNull == kind)
            check(data["status"]?.jsonPrimitive?.contentOrNull == "pending_review")
            val submitted = requireNotNull(data["submitted_at"]?.jsonPrimitive?.contentOrNull)
            OffsetDateTime.parse(submitted)
            DoctorCredentialFile(kind, "pending_review", submitted)
        }
    }

    open suspend fun uploadVisualAsset(
        type: DoctorVisualAssetType,
        bytes: ByteArray,
        mimeType: String,
        expectedUserId: String,
    ): Result<String> = runCatching {
        val (origin, bearer) = requireAuthenticatedOrigin(expectedUserId)
        postVisualAsset(
            origin = origin,
            type = type,
            bytes = bytes,
            mimeType = mimeType,
            bearer = bearer,
        )
    }.onFailure {
        if (it is CancellationException) throw it
    }

    open suspend fun updateProfessionalProfile(
        update: DoctorProfessionalProfileUpdate,
        expectedUserId: String,
    ): Result<String> = runCatching {
        val (origin, bearer) = requireAuthenticatedOrigin(expectedUserId)
        postProfessionalProfile(
            origin = origin,
            update = update,
            bearer = bearer,
        )
    }.onFailure {
        if (it is CancellationException) throw it
    }

    private suspend fun requireAuthenticatedOrigin(expectedUserId: String): Pair<String, String> {
        val origin = BuildConfig.WEB_API_URL.trimEnd('/')
        val parsed = URI(origin)
        require(
            parsed.scheme == "https" &&
                !parsed.host.isNullOrBlank() &&
                parsed.userInfo == null,
        ) { "Invalid AutaMedica Web API origin" }

        supabaseClient.auth.awaitInitialization()
        val session = supabaseClient.auth.currentSessionOrNull()
            ?: throw DoctorVisualIdentityException(401, "missing_session")
        val userId = requireNotNull(session.user?.id) { "Authenticated doctor required" }
        check(userId.isNotBlank() && expectedUserId == userId && session.accessToken.isNotBlank())
        return origin to session.accessToken
    }

    /** Internal for MockWebServer regression tests. */
    internal suspend fun postVisualAsset(
        origin: String,
        type: DoctorVisualAssetType,
        bytes: ByteArray,
        mimeType: String,
        bearer: String,
    ): String = withContext(Dispatchers.IO) {
        require(bearer.isNotBlank()) { "Authenticated doctor required" }
        val payload = buildDoctorVisualAssetPayload(type, bytes, mimeType)
        val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}/api/doctors/signature")
            .header("Authorization", "Bearer $bearer")
            .header("Cache-Control", "no-store")
            .header("Accept", "application/json")
            .post(body)
            .build()

        privateHttp.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw DoctorVisualIdentityException(response.code, parseVisualIdentityErrorCode(raw, json))
            }
            parseVisualAssetUrl(raw, json)
        }
    }

    /** Internal for MockWebServer regression tests. */
    internal suspend fun postProfessionalProfile(
        origin: String,
        update: DoctorProfessionalProfileUpdate,
        bearer: String,
    ): String = withContext(Dispatchers.IO) {
        val normalized = validateDoctorProfessionalProfileUpdate(update)
        require(bearer.isNotBlank()) { "Authenticated doctor required" }
        val payload = buildDoctorProfessionalUpdatePayload(normalized)
        val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}/api/profiles/doctors")
            .header("Authorization", "Bearer $bearer")
            .header("Cache-Control", "no-store")
            .header("Accept", "application/json")
            .post(body)
            .build()

        privateHttp.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw DoctorVisualIdentityException(response.code, parseVisualIdentityErrorCode(raw, json))
            }
            parseUpdatedDoctorId(raw, json)
        }
    }
}

internal fun parseVisualAssetUrl(raw: String, json: Json = Json): String {
    val root = runCatching { json.parseToJsonElement(raw).jsonObject }
        .getOrElse { throw DoctorVisualIdentityException(502, "invalid_json") }
    if (root["success"]?.jsonPrimitive?.booleanOrNull != true) {
        throw DoctorVisualIdentityException(502, parseVisualIdentityErrorCode(raw, json))
    }
    return root["data"]?.jsonObject?.get("url")?.jsonPrimitive?.contentOrNull
        ?.takeIf { it.isNotBlank() }
        ?: throw DoctorVisualIdentityException(502, "missing_asset_url")
}

internal fun parseUpdatedDoctorId(raw: String, json: Json = Json): String {
    val root = runCatching { json.parseToJsonElement(raw).jsonObject }
        .getOrElse { throw DoctorVisualIdentityException(502, "invalid_json") }
    if (root["success"]?.jsonPrimitive?.booleanOrNull != true) {
        throw DoctorVisualIdentityException(502, parseVisualIdentityErrorCode(raw, json))
    }
    return root["data"]?.jsonObject?.get("id")?.jsonPrimitive?.contentOrNull
        ?.takeIf { it.isNotBlank() }
        ?: throw DoctorVisualIdentityException(502, "missing_doctor_id")
}

internal fun parseVisualIdentityErrorCode(raw: String, json: Json = Json): String? {
    val root = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull() ?: return null
    val errorVal = root["error"] ?: return null
    return runCatching { errorVal.jsonPrimitive.contentOrNull }.getOrNull()
        ?: runCatching { errorVal.jsonObject["code"]?.jsonPrimitive?.contentOrNull }.getOrNull()
        ?: runCatching { errorVal.jsonObject["message"]?.jsonPrimitive?.contentOrNull }.getOrNull()
}
