package com.autamedica.android.domain.model

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Tokenized payload returned by the Mercado Pago Payment Brick SDK.
 * Never log [token] or payer identification numbers.
 */
data class BricksFormData(
    val token: String,
    val paymentMethodId: String,
    val installments: Int = 1,
    val issuerId: String? = null,
    val payerEmail: String? = null,
    val payerIdentificationType: String? = null,
    val payerIdentificationNumber: String? = null,
) {
    fun toSafeJsonObject(): JsonObject = buildJsonObject {
        put("token", token.trim())
        put("payment_method_id", paymentMethodId.trim())
        put("installments", installments.coerceAtLeast(1))
        issuerId?.trim()?.takeIf { it.isNotEmpty() }?.let { put("issuer_id", it) }
        val email = payerEmail?.trim()?.takeIf { it.isNotEmpty() }
        val idType = payerIdentificationType?.trim()?.takeIf { it.isNotEmpty() }
        val idNumber = payerIdentificationNumber?.trim()?.takeIf { it.isNotEmpty() }
        if (email != null || (idType != null && idNumber != null)) {
            put(
                "payer",
                buildJsonObject {
                    if (email != null) put("email", email)
                    if (idType != null && idNumber != null) {
                        put(
                            "identification",
                            buildJsonObject {
                                put("type", idType)
                                put("number", idNumber)
                            },
                        )
                    }
                },
            )
        }
    }
}

/**
 * Server-verified response from a Mercado Pago Bricks submission endpoint.
 * Confirmation of clinical access always comes from backend reconciliation,
 * never from client return state alone.
 */
data class BricksSubmissionResult(
    val status: String,
    val paymentId: String? = null,
    val amountCents: Long? = null,
    val totalAmountCents: Long? = null,
    val walletAppliedCents: Long = 0L,
    val externalAmountCents: Long? = null,
    val walletReleased: Boolean = false,
    val currency: String = "ARS",
    val fundedByCredit: Boolean = false,
    val reconciled: Boolean = false,
    val credited: Boolean? = null,
)
