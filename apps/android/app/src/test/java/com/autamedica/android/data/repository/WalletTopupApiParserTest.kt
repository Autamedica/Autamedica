package com.autamedica.android.data.repository

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class WalletTopupApiParserTest {

    @Test
    fun `parses web API jsonOk envelope and validates matching currency`() {
        val expectedUrl = "https://checkout.localhost/v1/redirect?pref_id=pref-br-123"
        val rawBody = """
            {
              "success": true,
              "data": {
                "preferenceId": "pref-br-123",
                "checkoutUrl": "$expectedUrl",
                "amountCents": 5000,
                "currency": "BRL"
              }
            }
        """.trimIndent()

        val url = parseWalletTopupApiResponse(rawBody = rawBody, expectedCurrency = "BRL")
        assertThat(url).isEqualTo(expectedUrl)
    }

    @Test
    fun `rejects response when backend currency mismatches verified wallet currency`() {
        val rawBody = """
            {"success":true,"data":{"checkoutUrl":"https://checkout.localhost/pay","currency":"BRL"}}
        """.trimIndent()

        val error = runCatching {
            parseWalletTopupApiResponse(rawBody = rawBody, expectedCurrency = "ARS")
        }.exceptionOrNull()

        assertThat(error).isInstanceOf(IllegalArgumentException::class.java)
        assertThat(error?.message).contains("ARS")
    }

    @Test
    fun `maps MercadoPago rail errors without leaking raw config message to users`() {
        val brMissingToken = parseWalletTopupApiError(
            rawBody = """{"success":false,"error":"mercadopago_br_token_missing"}""",
            currency = "BRL",
        )
        assertThat(brMissingToken.message).contains("indisponível")
        assertThat(brMissingToken.message).doesNotContain("mercadopago_br_token_missing")

        val arBrokerDown = parseWalletTopupApiError(
            rawBody = """{"success":false,"error":"argentina_wallet_topup_broker_unavailable"}""",
            currency = "ARS",
        )
        assertThat(arBrokerDown.message).contains("no está disponible")
        assertThat(arBrokerDown.message).doesNotContain("broker")

        val edgeRawError = parseWalletTopupApiError(
            rawBody = """{"error":"MercadoPago token for selected market is not configured"}""",
            currency = "ARS",
        )
        assertThat(edgeRawError.message).doesNotContain("not configured")
        assertThat(edgeRawError.message).doesNotContain("MercadoPago token")
    }

    @Test
    fun `maps billing_currency_unresolved and invalid_amount to actionable messages`() {
        val unresolvedBr = parseWalletTopupApiError(
            rawBody = """{"success":false,"error":"billing_currency_unresolved"}""",
            currency = "BRL",
        )
        assertThat(unresolvedBr.message).contains("Perfil")

        val invalidAmountAr = parseWalletTopupApiError(
            rawBody = """{"success":false,"error":{"code":"VALIDATION","message":"invalid_amount"}}""",
            currency = "ARS",
        )
        assertThat(invalidAmountAr).isInstanceOf(IllegalArgumentException::class.java)
        assertThat(invalidAmountAr.message).contains("monto válido")
    }
}
