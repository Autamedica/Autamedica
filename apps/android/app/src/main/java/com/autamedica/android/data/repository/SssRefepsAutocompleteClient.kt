package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.isRealRefepsId
import com.autamedica.android.logging.SecureLog
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.logging.HttpLoggingInterceptor

private const val SSS_DATASTORE_ENDPOINT = "https://datos.salud.gob.ar/api/3/action/datastore_search"
private const val SSS_PROFESSIONALS_RESOURCE_ID = "7964780d-13f0-4732-8164-603a397962fa"

data class SssRefepsAutocompleteResult(
    val refepsCode: String,
    val matchedLicense: String? = null,
    val profession: String? = null,
)

/**
 * Read-only public SSS (Superintendencia de Servicios de Salud / datos.salud.gob.ar)
 * lookup used strictly to suggest/autocomplete an Argentine doctor's REFEPS code
 * when a matching public record exists.
 *
 * Security & privacy invariants:
 * - Never grants clinical approval or alters authorization; the doctor reviews and
 *   saves through the existing authenticated `/api/profiles/doctors` endpoint.
 * - Strips HTTP body logging and disables redirects so DNI and credential data never
 *   leak to Logcat or third-party hosts.
 */
@Singleton
open class SssRefepsAutocompleteClient @Inject constructor(
    sharedHttp: OkHttpClient,
    private val json: Json,
) {
    private val privateHttp = sharedHttp.newBuilder().apply {
        interceptors().removeAll { it is HttpLoggingInterceptor }
        networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        connectTimeout(8, TimeUnit.SECONDS)
        readTimeout(8, TimeUnit.SECONDS)
        cache(null)
        followRedirects(false)
        followSslRedirects(false)
    }.build()

    open suspend fun lookupByDniOrLicense(
        dni: String? = null,
        licenseNumber: String? = null,
    ): Result<SssRefepsAutocompleteResult?> = runCatching {
        fetchFromEndpoint(
            endpointUrl = SSS_DATASTORE_ENDPOINT,
            dni = dni,
            licenseNumber = licenseNumber,
        )
    }.onFailure { error ->
        if (error is CancellationException) throw error
        SecureLog.warn("[SssRefepsAutocomplete] Public SSS lookup unavailable")
    }

    /** Internal for MockWebServer unit tests. */
    internal suspend fun fetchFromEndpoint(
        endpointUrl: String,
        dni: String?,
        licenseNumber: String?,
    ): SssRefepsAutocompleteResult? = withContext(Dispatchers.IO) {
        val cleanDni = dni.orEmpty().filter(Char::isDigit).takeIf { it.length in 7..9 }
        val cleanLicenseCore = extractSssMatriculaCore(licenseNumber).core.takeIf { it.length >= 3 }
        val query = cleanDni ?: cleanLicenseCore ?: return@withContext null

        val encodedQuery = URLEncoder.encode(query, Charsets.UTF_8.name())
        val url = "${endpointUrl.trimEnd('/')}?resource_id=$SSS_PROFESSIONALS_RESOURCE_ID&q=$encodedQuery"
        val request = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("Cache-Control", "no-store")
            .get()
            .build()

        privateHttp.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException("sss_lookup_http_${response.code}")
            }
            val raw = response.body?.string().orEmpty()
            parseSssRefepsMatch(
                rawJson = raw,
                dni = cleanDni,
                licenseNumber = licenseNumber,
                json = json,
            )
        }
    }
}

internal data class SssMatriculaParts(
    val prefix: String?,
    val core: String,
    val canonical: String,
)

internal fun extractSssMatriculaCore(raw: String?): SssMatriculaParts {
    val canonical = raw.orEmpty()
        .trim()
        .replace(Regex("[^A-Za-z0-9]"), "")
        .uppercase()
    if (canonical.isEmpty()) return SssMatriculaParts(null, "", "")

    val prefix = when {
        canonical.startsWith("MN") -> "MN"
        canonical.startsWith("MP") -> "MP"
        else -> null
    }
    val rest = if (prefix != null) canonical.drop(2) else canonical
    val normalizedNumeric = if (rest.all(Char::isDigit) && rest.isNotEmpty()) {
        rest.trimStart('0').ifEmpty { "0" }
    } else {
        rest
    }
    return SssMatriculaParts(
        prefix = prefix,
        core = normalizedNumeric,
        canonical = "${prefix.orEmpty()}$normalizedNumeric",
    )
}

internal fun sssMatriculasMatch(left: String?, right: String?): Boolean {
    val a = extractSssMatriculaCore(left)
    val b = extractSssMatriculaCore(right)
    if (a.core.isEmpty() || b.core.isEmpty()) return false
    if (a.canonical == b.canonical) return true
    if (a.prefix != null && b.prefix != null && a.prefix != b.prefix) return false
    return a.core.length >= 3 && a.core == b.core
}

internal fun parseSssRefepsMatch(
    rawJson: String,
    dni: String?,
    licenseNumber: String?,
    json: Json = Json { ignoreUnknownKeys = true },
): SssRefepsAutocompleteResult? {
    val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrNull() ?: return null
    val records = root["result"]?.jsonObject?.get("records")?.jsonArray ?: return null
    if (records.isEmpty()) return null

    val cleanDni = dni.orEmpty().filter(Char::isDigit).takeIf { it.length in 7..9 }
    val cleanLicense = licenseNumber?.trim()?.takeIf { it.length >= 3 }

    val objects = records.mapNotNull { runCatching { it.jsonObject }.getOrNull() }
    val candidates = if (cleanDni != null) {
        objects.filter { obj ->
            obj.firstString("numero_documento", "dni", "documento")
                ?.filter(Char::isDigit) == cleanDni
        }
    } else {
        objects
    }
    if (candidates.isEmpty()) return null

    val matched = when {
        cleanLicense != null -> {
            candidates.firstOrNull { obj ->
                val cert = obj.firstString("certificado_numero", "matricula", "matricula_nacional")
                sssMatriculasMatch(cleanLicense, cert)
            } ?: if (cleanDni != null && candidates.size == 1) candidates.first() else null
        }
        candidates.size == 1 -> candidates.first()
        else -> null
    } ?: return null

    val explicitRefeps = matched.firstString("codigo_refeps", "refeps_id", "id_refeps", "codigo")
        ?.takeIf(::isRealRefepsId)
    val certNumber = matched.firstString("certificado_numero", "matricula_nacional", "matricula")
        ?.takeIf(::isRealRefepsId)
    val resolvedCode = explicitRefeps ?: certNumber ?: return null
    val profession = matched.firstString("profesion", "especialidad")

    return SssRefepsAutocompleteResult(
        refepsCode = resolvedCode,
        matchedLicense = certNumber,
        profession = profession,
    )
}

private fun JsonObject.firstString(vararg keys: String): String? {
    for (key in keys) {
        val value = this[key]?.jsonPrimitive?.contentOrNull?.trim()
        if (!value.isNullOrBlank()) return value
    }
    return null
}
