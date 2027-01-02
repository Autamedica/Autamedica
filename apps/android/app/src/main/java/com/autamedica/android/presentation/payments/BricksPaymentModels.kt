package com.autamedica.android.presentation.payments

import androidx.compose.runtime.Immutable
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URLEncoder
import java.net.UnknownHostException
import java.text.NumberFormat
import java.util.Locale
import java.util.UUID

/**
 * The three Android payment surfaces that embed Mercado Pago Checkout Bricks (AR).
 * Each surface has its own distinct semantic color & icon identity in the container.
 */
enum class BricksPaymentContext {
    GUARDIA,
    APPOINTMENT,
    WALLET_TOPUP,
}

/**
 * Container lifecycle state driven by AutaMedica Motion around the untouched
 * Mercado Pago Payment Brick.
 */
enum class BricksContainerPhase {
    LOADING_BRICK,
    READY,
    PROCESSING,
    PENDING_CONFIRMATION,
    APPROVED,
    ERROR,
    OFFLINE,
    FALLBACK_RECOMMENDED,
}

/**
 * Immutable session describing an active Bricks payment attempt for one of the
 * three Android payment surfaces.
 */
@Immutable
data class BricksPaymentSession(
    val context: BricksPaymentContext,
    val referenceId: String,
    val amountMinor: Long,
    val currency: String = "ARS",
    val careCountry: String = "AR",
    val summaryLabel: String,
    val idempotencyKey: String = BricksPaymentPolicy.generateIdempotencyKey(context, referenceId),
    val totalAmountMinor: Long = amountMinor,
    val walletAppliedMinor: Long = 0L,
) {
    val isMixedWalletPayment: Boolean
        get() = walletAppliedMinor > 0L && totalAmountMinor > amountMinor
}

enum class BricksWebViewNavigationAction {
    ALLOW_IN_WEBVIEW,
    BLOCK_EXTERNAL,
}

sealed interface BricksBridgeEvent {
    data object Ready : BricksBridgeEvent
    data class Submit(
        val submitId: Int,
        val formData: BricksFormData,
    ) : BricksBridgeEvent
    data class Unavailable(val code: String) : BricksBridgeEvent
    data class Error(val code: String) : BricksBridgeEvent
}

/**
 * Prevents duplicate payment submissions on rapid double-tap or overlapping
 * WebView submit callbacks.
 */
class BricksSubmitGuard {
    private var inFlight = false
    private val processedSubmitIds = mutableSetOf<Int>()

    @Synchronized
    fun tryBegin(submitId: Int? = null): Boolean {
        if (inFlight) return false
        if (submitId != null && submitId in processedSubmitIds) return false
        inFlight = true
        if (submitId != null) {
            processedSubmitIds.add(submitId)
        }
        return true
    }

    @Synchronized
    fun finish() {
        inFlight = false
    }

    @Synchronized
    fun resetForRetry() {
        inFlight = false
        processedSubmitIds.clear()
    }
}

/**
 * Pure policy helpers for Mercado Pago Checkout Bricks on Android:
 * - Strict AR / ARS gating (Brazil BR / BRL remains untouched on PIX / Checkout Pro).
 * - Trusted origin enforcement for the WebView & JS bridge.
 * - Safe snake_case error code sanitization (zero raw provider leakage).
 * - Idempotency key generation matching backend regex `^[A-Za-z0-9_-]{16,96}$`.
 */
object BricksPaymentPolicy {
    const val BRIDGE_NAME = "AutamedicaBricksBridge"
    const val HOSTED_BRICKS_ORIGIN = "https://empresa.autamedica.com"
    const val HOSTED_BRICKS_PATH = "/payments/mobile-bricks"
    const val MOUNT_TIMEOUT_MS = 15_000L

    private val bridgeJson = Json { ignoreUnknownKeys = true }
    private val safeCodeRegex = Regex("^[a-z][a-z0-9_]{2,80}$")
    private val bracketedCodeRegex = Regex("""\[([a-z0-9_]{2,80})]""")
    private val idempotencyKeyRegex = Regex("^[A-Za-z0-9_-]{16,96}$")

    private val MERCADOPAGO_TRUSTED_SUFFIXES = listOf(
        "mercadopago.com",
        "mercadopago.com.ar",
        "mercadolibre.com",
        "mercadolibre.com.ar",
        "mlstatic.com",
        "mercadopago.com.br",
    )

    /**
     * Bricks is enabled strictly for Argentina (AR / ARS).
     * Brazil (BR / BRL) stays untouched on PIX / Checkout Pro.
     */
    fun shouldUseBricks(careCountry: String?, currency: String?): Boolean {
        val normalizedCountry = careCountry?.trim()?.uppercase(Locale.ROOT)
        val normalizedCurrency = currency?.trim()?.uppercase(Locale.ROOT)
        if (normalizedCountry == "BR" || normalizedCurrency == "BRL") return false
        return normalizedCountry == "AR" && (normalizedCurrency == null || normalizedCurrency == "ARS")
    }

    /**
     * Generates a backend-valid idempotency key (`^[A-Za-z0-9_-]{16,96}$`) scoped
     * to a single payment attempt. Regenerated only on explicit user retry.
     */
    fun generateIdempotencyKey(
        context: BricksPaymentContext,
        referenceId: String,
        nonce: String = UUID.randomUUID().toString().replace("-", "").take(16),
    ): String {
        val prefix = when (context) {
            BricksPaymentContext.GUARDIA -> "brk_grd"
            BricksPaymentContext.APPOINTMENT -> "brk_apt"
            BricksPaymentContext.WALLET_TOPUP -> "brk_wlt"
        }
        val cleanRef = referenceId.replace(Regex("[^A-Za-z0-9_-]"), "").take(24).ifEmpty { "ref" }
        val cleanNonce = nonce.replace(Regex("[^A-Za-z0-9_-]"), "").take(24).ifEmpty { "0000000000000000" }
        val key = "${prefix}_${cleanRef}_${cleanNonce}".take(96)
        return if (idempotencyKeyRegex.matches(key)) key else "${prefix}_${cleanNonce.padEnd(16, '0')}".take(96)
    }

    fun isValidIdempotencyKey(key: String): Boolean = idempotencyKeyRegex.matches(key)

    /**
     * Builds the minimal AutaMedica-hosted Bricks URL.
     * Carries zero auth tokens, zero guest JWTs, and zero patient PII.
     */
    fun buildHostedBrickUrl(
        baseOrigin: String,
        amountMinor: Long,
        locale: String = "es-AR",
    ): String {
        val normalizedOrigin = normalizeOrigin(baseOrigin)
        val safeLocale = if (locale.equals("pt-BR", ignoreCase = true)) "pt-BR" else "es-AR"
        val encodedLocale = URLEncoder.encode(safeLocale, "UTF-8")
        return "$normalizedOrigin$HOSTED_BRICKS_PATH?amountMinor=${amountMinor.coerceAtLeast(0L)}&currency=ARS&locale=$encodedLocale"
    }

    fun normalizeOrigin(rawUrl: String): String {
        val uri = runCatching { URI(rawUrl.trim()) }.getOrNull()
        val scheme = uri?.scheme?.lowercase(Locale.ROOT)
        val host = uri?.host?.lowercase(Locale.ROOT)
        if (scheme != "https" || host.isNullOrBlank()) {
            return HOSTED_BRICKS_ORIGIN
        }
        val portSuffix = if (uri.port != -1 && uri.port != 443) ":${uri.port}" else ""
        return "https://$host$portSuffix"
    }

    fun isAuthorizedBridgeOrigin(
        sourceOrigin: String?,
        isMainFrame: Boolean,
        trustedOrigin: String,
    ): Boolean {
        if (!isMainFrame) return false
        val expected = normalizeOrigin(trustedOrigin)
        val actual = sourceOrigin?.trim()?.trimEnd('/') ?: return false
        return actual.equals(expected, ignoreCase = true)
    }

    fun classifyNavigation(
        rawUrl: String,
        trustedOrigin: String,
    ): BricksWebViewNavigationAction {
        val uri = runCatching { URI(rawUrl.trim()) }.getOrNull()
            ?: return BricksWebViewNavigationAction.BLOCK_EXTERNAL
        val scheme = uri.scheme?.lowercase(Locale.ROOT).orEmpty()
        val host = uri.host?.lowercase(Locale.ROOT).orEmpty()
        if (scheme != "https" || host.isBlank()) {
            return BricksWebViewNavigationAction.BLOCK_EXTERNAL
        }

        val trustedHost = runCatching { URI(normalizeOrigin(trustedOrigin)).host?.lowercase(Locale.ROOT) }
            .getOrNull()
            .orEmpty()
        if (host == trustedHost || host == "autamedica.com" || host.endsWith(".autamedica.com")) {
            return BricksWebViewNavigationAction.ALLOW_IN_WEBVIEW
        }
        val isTrustedProvider = MERCADOPAGO_TRUSTED_SUFFIXES.any { suffix ->
            host == suffix || host.endsWith(".$suffix")
        }
        return if (isTrustedProvider) {
            BricksWebViewNavigationAction.ALLOW_IN_WEBVIEW
        } else {
            BricksWebViewNavigationAction.BLOCK_EXTERNAL
        }
    }

    fun parseBridgeMessage(rawJson: String): BricksBridgeEvent? {
        if (rawJson.isBlank() || rawJson.length > 8192) return null
        val root = runCatching { bridgeJson.parseToJsonElement(rawJson) as? JsonObject }.getOrNull()
            ?: return null
        val type = root["type"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        return when (type) {
            "ready" -> BricksBridgeEvent.Ready
            "brick_unavailable" -> BricksBridgeEvent.Unavailable(
                code = sanitizeCode(root["code"]?.jsonPrimitive?.contentOrNull, "bricks_public_key_missing"),
            )
            "brick_error" -> BricksBridgeEvent.Error(
                code = sanitizeCode(root["code"]?.jsonPrimitive?.contentOrNull, "mp_brick_error"),
            )
            "submit" -> {
                val submitId = root["submitId"]?.jsonPrimitive?.intOrNull ?: return null
                val formObj = root["formData"]?.let { it as? JsonObject } ?: return null
                val token = formObj["token"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                val paymentMethodId = formObj["payment_method_id"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                if (token.isEmpty() || paymentMethodId.isEmpty()) return null
                val installments = formObj["installments"]?.jsonPrimitive?.intOrNull?.coerceAtLeast(1) ?: 1
                val issuerId = formObj["issuer_id"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val payerObj = formObj["payer"]?.let { it as? JsonObject }
                val payerEmail = payerObj?.get("email")?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val idObj = payerObj?.get("identification")?.let { it as? JsonObject }
                val idType = idObj?.get("type")?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val idNumber = idObj?.get("number")?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                BricksBridgeEvent.Submit(
                    submitId = submitId,
                    formData = BricksFormData(
                        token = token,
                        paymentMethodId = paymentMethodId,
                        installments = installments,
                        issuerId = issuerId,
                        payerEmail = payerEmail,
                        payerIdentificationType = idType,
                        payerIdentificationNumber = idNumber,
                    ),
                )
            }
            else -> null
        }
    }

    fun sanitizeCode(raw: String?, fallback: String): String {
        val candidate = raw?.trim()?.lowercase(Locale.ROOT).orEmpty()
        if (safeCodeRegex.matches(candidate)) return candidate
        val bracketed = bracketedCodeRegex.find(candidate)?.groupValues?.getOrNull(1)
        if (bracketed != null && safeCodeRegex.matches(bracketed)) return bracketed
        return fallback
    }

    fun isOfflineError(error: Throwable): Boolean {
        var cursor: Throwable? = error
        while (cursor != null) {
            if (
                cursor is UnknownHostException ||
                cursor is ConnectException ||
                cursor is SocketTimeoutException ||
                cursor is NoRouteToHostException
            ) {
                return true
            }
            val msg = cursor.message.orEmpty().lowercase(Locale.ROOT)
            if (
                "unable to resolve host" in msg ||
                "failed to connect" in msg ||
                "network is unreachable" in msg ||
                "err_internet_disconnected" in msg ||
                "err_name_not_resolved" in msg ||
                "timeout" in msg
            ) {
                return true
            }
            cursor = cursor.cause
        }
        return error is IOException && error.message.orEmpty().lowercase(Locale.ROOT).contains("network")
    }

    fun formatArsAmount(amountMinor: Long, locale: Locale = Locale("es", "AR")): String {
        val formatter = NumberFormat.getNumberInstance(locale).apply {
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }
        return "ARS ${formatter.format(amountMinor / 100.0)}"
    }

    /**
     * Webhook-safe phase resolver for Bricks submissions:
     * - Top-ups and mixed wallet payments NEVER display APPROVED until server
     *   reconciliation (and wallet accreditation when applicable) is confirmed.
     * - Funded-by-credit settlements are already settled atomically on the server.
     */
    fun resolveSubmissionPhase(
        session: BricksPaymentSession,
        submission: BricksSubmissionResult,
    ): BricksContainerPhase {
        if (submission.fundedByCredit) return BricksContainerPhase.APPROVED
        val normalizedStatus = submission.status.trim().lowercase(Locale.ROOT)
        return when {
            session.context == BricksPaymentContext.WALLET_TOPUP -> when {
                normalizedStatus == "approved" && submission.reconciled && submission.credited != false ->
                    BricksContainerPhase.APPROVED
                normalizedStatus in setOf("pending", "in_process", "authorized", "approved") ->
                    BricksContainerPhase.PENDING_CONFIRMATION
                else -> BricksContainerPhase.ERROR
            }
            session.isMixedWalletPayment -> when {
                normalizedStatus == "approved" && submission.reconciled ->
                    BricksContainerPhase.APPROVED
                normalizedStatus in setOf("pending", "in_process", "authorized", "approved") ->
                    BricksContainerPhase.PENDING_CONFIRMATION
                else -> BricksContainerPhase.ERROR
            }
            normalizedStatus == "approved" -> BricksContainerPhase.APPROVED
            normalizedStatus in setOf("pending", "in_process", "authorized") ->
                BricksContainerPhase.PENDING_CONFIRMATION
            else -> BricksContainerPhase.ERROR
        }
    }
}
