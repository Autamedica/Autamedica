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

    @Test
    fun `parses GET api patients wallet balance, locked credit, and ledger movements`() {
        val rawBody = """
            {
              "success": true,
              "data": {
                "balance": {
                  "patient_id": "pat-1",
                  "available_credit_cents": 2500000,
                  "locked_credit_cents": 500000,
                  "total_credit_cents": 3000000,
                  "currency": "ARS"
                },
                "movements": [
                  {
                    "id": "11111111-2222-4333-8444-555555555555",
                    "kind": "credit_grant",
                    "amount_cents": 2000000,
                    "balance_after_cents": 2500000,
                    "currency": "ARS",
                    "appointment_id": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
                    "reason": "Devolución por consulta sin atención",
                    "expires_at": "2027-06-30T23:59:59Z",
                    "created_at": "2026-12-29T15:30:00Z"
                  },
                  {
                    "id": "66666666-7777-4888-8999-000000000000",
                    "kind": "appointment_payment",
                    "amount_cents": 1500000,
                    "balance_after_cents": 500000,
                    "currency": "ARS",
                    "appointment_id": null,
                    "reason": "Pago de consulta con crédito AutaMedica",
                    "expires_at": null,
                    "created_at": "2026-12-28T10:15:00Z"
                  }
                ]
              }
            }
        """.trimIndent()

        val details = parseWalletOverviewApiResponse(rawBody)

        assertThat(details.availableCreditCents).isEqualTo(2_500_000L)
        assertThat(details.lockedCreditCents).isEqualTo(500_000L)
        assertThat(details.totalCreditCents).isEqualTo(3_000_000L)
        assertThat(details.currency).isEqualTo("ARS")
        assertThat(details.movements).hasSize(2)

        val credit = details.movements[0]
        assertThat(credit.id).isEqualTo("11111111-2222-4333-8444-555555555555")
        assertThat(credit.kind).isEqualTo("credit_grant")
        assertThat(credit.amountCents).isEqualTo(2_000_000L)
        assertThat(credit.balanceAfterCents).isEqualTo(2_500_000L)
        assertThat(credit.reason).isEqualTo("Devolución por consulta sin atención")
        assertThat(credit.appointmentId).isEqualTo("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")
        assertThat(credit.expiresAt).isEqualTo("2027-06-30T23:59:59Z")
        assertThat(credit.createdAt).isEqualTo("2026-12-29T15:30:00Z")
        assertThat(credit.isDebit).isFalse()

        val debit = details.movements[1]
        assertThat(debit.kind).isEqualTo("appointment_payment")
        assertThat(debit.isDebit).isTrue()
        assertThat(debit.balanceAfterCents).isEqualTo(500_000L)
    }

    @Test
    fun `parses Bricks topup credited and reconciled flags accurately without assuming accreditation`() {
        val uncredited = parseWalletBricksTopupResponse(
            """{"success":true,"data":{"status":"approved","paymentId":"mp-1","amountCents":500000,"currency":"ARS","credited":false,"reconciled":false}}""",
        )
        assertThat(uncredited.status).isEqualTo("approved")
        assertThat(uncredited.reconciled).isFalse()
        assertThat(uncredited.credited).isFalse()

        val credited = parseWalletBricksTopupResponse(
            """{"success":true,"data":{"status":"approved","paymentId":"mp-2","amountCents":500000,"currency":"ARS","credited":true,"reconciled":true}}""",
        )
        assertThat(credited.reconciled).isTrue()
        assertThat(credited.credited).isTrue()
    }
}
