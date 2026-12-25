package com.autamedica.android.data.repository

import android.content.Context
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.domain.model.IssuanceTwoFactorReason
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import com.autamedica.android.domain.model.IssuanceTwoFactorStatus
import dagger.hilt.android.qualifiers.ApplicationContext
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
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

internal fun edgeIssuanceScope(operation: String, raw: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
    return operation + ":" + digest.joinToString("") { "%02x".format(it) }
}

@Singleton
class IssuancePasskey @Inject constructor(@ApplicationContext private val context: Context) {
    // The foreground UI handles Credential Manager. No Activity, JWT or proof is held here.
    internal class Prompt(val options: String) {
        val response = CompletableDeferred<String?>()
    }

    private val inProgress = Mutex()
    private val current = MutableStateFlow<Prompt?>(null)
    internal val prompt = current.asStateFlow()
    private val client = OkHttpClient.Builder()
        .callTimeout(15, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .build()

    suspend fun status(accessToken: String): IssuanceTwoFactorStatus =
        requestIssuanceTwoFactorStatus(client, BuildConfig.WEB_API_URL, accessToken)

    suspend fun proof(accessToken: String, scope: String): String {
        // A second begin would replace the outstanding challenge in this session.
        if (!inProgress.tryLock()) {
            throw IssuanceTwoFactorRequiredException(
                reason = IssuanceTwoFactorReason.IN_PROGRESS,
                message = context.getString(R.string.issuer_passkey_confirm),
            )
        }
        var promptShown = false
        try {
            return requestIssuanceProof(client, BuildConfig.WEB_API_URL, accessToken, scope) { options ->
                promptShown = true
                val pending = Prompt(options)
                current.value = pending
                try {
                    checkNotNull(withTimeoutOrNull(120_000L) { pending.response.await() })
                } finally {
                    current.value = null
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // Never forward authenticator payloads or server responses to the UI or logs.
            val reason = if (promptShown) {
                IssuanceTwoFactorReason.VERIFICATION_CANCELLED
            } else {
                when (runCatching { requestIssuanceTwoFactorStatus(client, BuildConfig.WEB_API_URL, accessToken) }.getOrNull()) {
                    IssuanceTwoFactorStatus.REVOKED -> IssuanceTwoFactorReason.REVOKED
                    IssuanceTwoFactorStatus.READY -> IssuanceTwoFactorReason.VERIFICATION_CANCELLED
                    else -> IssuanceTwoFactorReason.NOT_ENROLLED
                }
            }
            throw IssuanceTwoFactorRequiredException(
                reason = reason,
                message = context.getString(R.string.issuer_passkey_required),
            )
        } finally {
            inProgress.unlock()
        }
    }
}

internal suspend fun requestIssuanceTwoFactorStatus(
    client: OkHttpClient,
    baseUrl: String,
    token: String,
): IssuanceTwoFactorStatus = withContext(Dispatchers.IO) {
    val body = buildJsonObject {
        put("action", "status")
    }
    val request = Request.Builder()
        .url("${baseUrl.trimEnd('/')}/api/auth/2fa")
        .header("Authorization", "Bearer $token")
        .header("Cache-Control", "no-store")
        .post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
        .build()
    client.newCall(request).execute().use { response ->
        check(response.isSuccessful)
        val payload = Json.parseToJsonElement(response.body?.string().orEmpty()).jsonObject
        val revoked = payload["revoked"]?.jsonPrimitive?.booleanOrNull == true
        val hasPasskey = payload["passkey"]?.jsonPrimitive?.booleanOrNull == true
        when {
            revoked -> IssuanceTwoFactorStatus.REVOKED
            hasPasskey -> IssuanceTwoFactorStatus.READY
            else -> IssuanceTwoFactorStatus.NOT_ENROLLED
        }
    }
}

internal suspend fun requestIssuanceProof(
    client: OkHttpClient,
    baseUrl: String,
    token: String,
    scope: String,
    authenticate: suspend (String) -> String,
): String {
    suspend fun send(body: JsonObject): JsonObject = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("${baseUrl.trimEnd('/')}/api/auth/2fa")
            .header("Authorization", "Bearer $token")
            .header("Cache-Control", "no-store")
            .post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        client.newCall(request).execute().use { response ->
            check(response.isSuccessful)
            Json.parseToJsonElement(response.body?.string().orEmpty()).jsonObject
        }
    }

    val begin = send(buildJsonObject {
        put("action", "begin")
        put("op", "passkey")
        put("scope", scope)
    })
    val id = checkNotNull(begin["id"]?.jsonPrimitive?.contentOrNull)
    val options = checkNotNull(begin["options"]?.jsonObject)
    check(options["rpId"]?.jsonPrimitive?.contentOrNull == "autamedica.com")
    check(options["userVerification"]?.jsonPrimitive?.contentOrNull == "required")
    val assertion = Json.parseToJsonElement(authenticate(options.toString())).jsonObject
    val verified = send(buildJsonObject {
        put("action", "verifyAndroid")
        put("id", id)
        put("credential", assertion)
    })
    return checkNotNull(verified["proof"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() })
}
