package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import com.autamedica.android.data.remote.invokeEdgeFunctionJson
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.repository.WalletBalanceDetails
import com.autamedica.android.domain.repository.WalletRepository
import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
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
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class WalletRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val okHttpClient: OkHttpClient,
) : WalletRepository {

    private val json = Json { ignoreUnknownKeys = true }

    // Strip HTTP body logging so tokenized card payloads never appear in debug logs.
    private val bricksHttpClient: OkHttpClient by lazy {
        okHttpClient.newBuilder().apply {
            interceptors().removeAll { it is HttpLoggingInterceptor }
            networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        }.build()
    }

    override suspend fun getWalletBalance(): Result<Long> =
        getWalletBalanceDetails().map { it.availableCreditCents }

    override suspend fun getWalletBalanceDetails(): Result<WalletBalanceDetails> = withContext(Dispatchers.IO) {
        val overviewAttempt = runCatching {
            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?.takeIf { it.isNotBlank() }
                ?: error("missing_access_token")
            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val request = Request.Builder()
                .url("$baseUrl/api/patients/wallet")
                .header("Authorization", "Bearer $accessToken")
                .header("Accept", "application/json")
                .get()
                .build()

            okHttpClient.newCall(request).execute().use { response ->
                val rawBody = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    error("wallet_overview_http_${response.code}")
                }
                parseWalletOverviewApiResponse(rawBody)
            }
        }
        if (overviewAttempt.isSuccess) {
            return@withContext overviewAttempt
        }

        // Fallback to existing Supabase Edge Function for balance when web overview is unavailable.
        runCatching {
            val text = supabaseClient.invokeEdgeFunctionJson("patients-wallet-balance")
            val dto = json.decodeFromString<WalletBalanceResponseDto>(text)
            val currency = dto.currency?.uppercase(Locale.ROOT)?.takeIf { it == "BRL" || it == "ARS" }
            val available = dto.availableCreditCents ?: dto.balance?.availableCreditCents ?: 0L
            val locked = dto.lockedCreditCents ?: dto.balance?.lockedCreditCents ?: 0L
            WalletBalanceDetails(
                availableCreditCents = available,
                currency = currency,
                lockedCreditCents = locked,
                totalCreditCents = dto.totalCreditCents ?: dto.balance?.totalCreditCents ?: (available + locked),
                movements = emptyList(),
            )
        }.onFailure { e ->
            SecureLog.warn("[WalletRepository] Could not verify wallet denomination: ${e.message}")
        }
    }

    override suspend fun createTopupPreference(amount: Double): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            require(amount.isFinite() && amount > 0) { "Importe inválido" }
            val verifiedCurrency = getWalletBalanceDetails().getOrThrow().currency
                ?: error("No se pudo verificar la moneda de la billetera")
            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException(
                    if (verifiedCurrency == "BRL") {
                        "Sessão expirada. Entre novamente para adicionar saldo."
                    } else {
                        "Sesión expirada. Volvé a iniciar sesión para cargar saldo."
                    },
                )

            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val payload = buildJsonObject {
                put("amount", amount)
                put("currency", verifiedCurrency)
            }.toString()

            val request = Request.Builder()
                .url("$baseUrl/api/patients/wallet/topup")
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            okHttpClient.newCall(request).execute().use { response ->
                val rawBody = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw parseWalletTopupApiError(rawBody = rawBody, currency = verifiedCurrency)
                }
                parseWalletTopupApiResponse(rawBody = rawBody, expectedCurrency = verifiedCurrency)
            }
        }.onFailure { e ->
            SecureLog.warn("[WalletRepository] createTopupPreference failed: ${e.message}")
        }
    }

    override suspend fun submitWalletTopupBricksPayment(
        amount: Double,
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> = withContext(Dispatchers.IO) {
        runCatching {
            require(amount.isFinite() && amount > 0) { "Importe inválido" }
            require(idempotencyKey.matches(Regex("^[A-Za-z0-9_-]{16,96}$"))) {
                "invalid_bricks_idempotency_key"
            }
            val verifiedCurrency = getWalletBalanceDetails().getOrThrow().currency
                ?: error("No se pudo verificar la moneda de la billetera")
            require(verifiedCurrency == "ARS") {
                "billing_currency_conflict"
            }
            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException("Sesión expirada. Volvé a iniciar sesión para cargar saldo.")

            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val payload = buildJsonObject {
                put("amount", amount)
                put("currency", "ARS")
                put("idempotencyKey", idempotencyKey)
                put("formData", formData.toSafeJsonObject())
            }.toString()

            val request = Request.Builder()
                .url("$baseUrl/api/patients/wallet/topup/bricks")
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            bricksHttpClient.newCall(request).execute().use { response ->
                val rawBody = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw parseWalletTopupApiError(rawBody = rawBody, currency = verifiedCurrency)
                }
                parseWalletBricksTopupResponse(rawBody = rawBody)
            }
        }.onFailure { e ->
            SecureLog.warn("[WalletRepository] submitWalletTopupBricksPayment failed: ${e.message}")
        }
    }
}

internal fun parseWalletBricksTopupResponse(rawBody: String): BricksSubmissionResult {
    val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
        ?: throw IllegalStateException("Respuesta inválida del servidor de pagos")
    val payload = root["data"]?.let { it as? JsonObject } ?: root
    val responseCurrency = payload["currency"]?.jsonPrimitive?.contentOrNull
        ?.trim()
        ?.uppercase(Locale.ROOT)
    require(responseCurrency == "ARS") {
        "La moneda del pago no coincide con la billetera (ARS)."
    }
    val status = payload["status"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException("Estado de recarga ausente en la respuesta del servidor")
    return BricksSubmissionResult(
        status = status,
        paymentId = payload["paymentId"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
        amountCents = payload["amountCents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull(),
        currency = "ARS",
        fundedByCredit = false,
        reconciled = payload["reconciled"]?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull() ?: false,
        credited = payload["credited"]?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull(),
    )
}

internal fun parseWalletOverviewApiResponse(rawBody: String): WalletBalanceDetails {
    val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
        ?: throw IllegalStateException("wallet_overview_invalid_json")
    val payload = root["data"]?.let { it as? JsonObject } ?: root
    val balanceObj = payload["balance"]?.let { it as? JsonObject } ?: payload

    val rawCurrency = balanceObj["currency"]?.jsonPrimitive?.contentOrNull
        ?.trim()
        ?.uppercase(Locale.ROOT)
    val currency = rawCurrency?.takeIf { it == "BRL" || it == "ARS" }

    val available = balanceObj["available_credit_cents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: 0L
    val locked = balanceObj["locked_credit_cents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: 0L
    val total = balanceObj["total_credit_cents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull()
        ?: (available + locked)

    val rawMovements = payload["movements"] as? JsonArray
    val movements = rawMovements?.mapNotNull { element ->
        val obj = element as? JsonObject ?: return@mapNotNull null
        val id = obj["id"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        val kind = obj["kind"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        val amountCents = obj["amount_cents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull()
            ?: return@mapNotNull null
        val createdAt = obj["created_at"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        if (id.isEmpty() || kind.isEmpty() || createdAt.isEmpty()) return@mapNotNull null

        val movementCurrency = obj["currency"]?.jsonPrimitive?.contentOrNull
            ?.trim()
            ?.uppercase(Locale.ROOT)
            ?.takeIf { it == "BRL" || it == "ARS" }
            ?: currency
            ?: return@mapNotNull null

        WalletMovement(
            id = id,
            kind = kind,
            amountCents = amountCents,
            balanceAfterCents = obj["balance_after_cents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull(),
            currency = movementCurrency,
            appointmentId = obj["appointment_id"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
            reason = obj["reason"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() },
            expiresAt = obj["expires_at"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
            createdAt = createdAt,
        )
    }.orEmpty()

    return WalletBalanceDetails(
        availableCreditCents = available,
        currency = currency,
        lockedCreditCents = locked,
        totalCreditCents = total,
        movements = movements,
    )
}

internal fun parseWalletTopupApiResponse(
    rawBody: String,
    expectedCurrency: String,
): String {
    val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
        ?: throw IllegalStateException("Respuesta inválida del servidor de pagos")
    val payload = root["data"]?.let { it as? JsonObject } ?: root
    val responseCurrency = payload["currency"]?.jsonPrimitive?.contentOrNull
        ?.trim()
        ?.uppercase(Locale.ROOT)
    require(responseCurrency == expectedCurrency) {
        if (expectedCurrency == "BRL") {
            "A moeda do pagamento não corresponde à sua carteira ($expectedCurrency)."
        } else {
            "La moneda del pago no coincide con la billetera ($expectedCurrency)."
        }
    }
    return payload["checkoutUrl"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        ?: payload["checkout_url"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        ?: payload["init_point"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException(
            if (expectedCurrency == "BRL") {
                "Não foi possível gerar o link de pagamento. Tente novamente."
            } else {
                "No se pudo generar el enlace de pago. Probá nuevamente."
            },
        )
}

internal fun parseWalletTopupApiError(
    rawBody: String,
    currency: String?,
): Throwable {
    val isBrl = currency.equals("BRL", ignoreCase = true)
    val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
    val errElement = root?.get("error")
    val detailParts = buildList {
        when (errElement) {
            is JsonObject -> {
                errElement["message"]?.jsonPrimitive?.contentOrNull?.let(::add)
                errElement["code"]?.jsonPrimitive?.contentOrNull?.let(::add)
            }
            else -> errElement?.jsonPrimitive?.contentOrNull?.let(::add)
        }
        root?.get("message")?.jsonPrimitive?.contentOrNull?.let(::add)
    }
    val combined = detailParts.joinToString(" ").lowercase(Locale.ROOT)

    return when {
        combined.contains("invalid_amount") -> IllegalArgumentException(
            if (isBrl) "Informe um valor válido maior que zero." else "Ingresá un monto válido mayor a cero.",
        )
        combined.contains("billing_currency_unresolved") || combined.contains("currency_conflict") ->
            IllegalStateException(
                if (isBrl) {
                    "Complete seu CPF ou país de atendimento em Perfil antes de adicionar saldo."
                } else {
                    "Completá tu documento o país de atención en Perfil antes de cargar saldo."
                },
            )
        combined.contains("patient_email_not_found") -> IllegalStateException(
            if (isBrl) {
                "Adicione um e-mail válido no seu perfil antes de continuar."
            } else {
                "Agregá un correo electrónico válido en tu perfil antes de continuar."
            },
        )
        combined.contains("mercadopago") ||
            combined.contains("broker") ||
            combined.contains("payment_webhook_secret_missing") ||
            combined.contains("payment_app_url_missing") -> IllegalStateException(
            if (isBrl) {
                "O serviço de recarga está temporariamente indisponível. Tente novamente em alguns minutos."
            } else {
                "El servicio de recarga no está disponible en este momento. Probá nuevamente en unos minutos."
            },
        )
        else -> IllegalStateException(
            if (isBrl) {
                "Não foi possível iniciar a recarga da carteira. Tente novamente."
            } else {
                "No se pudo iniciar la recarga de la billetera. Probá nuevamente."
            },
        )
    }
}

@Serializable
private data class WalletBalanceResponseDto(
    val currency: String? = null,
    @SerialName("available_credit_cents") val availableCreditCents: Long? = null,
    @SerialName("locked_credit_cents") val lockedCreditCents: Long? = null,
    @SerialName("total_credit_cents") val totalCreditCents: Long? = null,
    val balance: WalletBalanceInnerDto? = null,
)

@Serializable
private data class WalletBalanceInnerDto(
    @SerialName("available_credit_cents") val availableCreditCents: Long? = null,
    @SerialName("locked_credit_cents") val lockedCreditCents: Long? = null,
    @SerialName("total_credit_cents") val totalCreditCents: Long? = null,
)
