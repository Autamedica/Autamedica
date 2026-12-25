package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.IssuanceTwoFactorStatus
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Test

class IssuancePasskeyTest {
    private val begin = """{"id":"challenge-id","options":{"rpId":"autamedica.com","userVerification":"required","challenge":"abc"}}"""

    @Test
    fun `binds the exact UTF-8 body and gets a fresh proof for each operation`() = runTest {
        val client = OkHttpClient()
        MockWebServer().use { server ->
            server.start()
            for (kind in listOf("edge_prescription", "edge_order")) {
                val scope = edgeIssuanceScope(kind, """{"nombre":"Ácido"}""")
                assertThat(scope).isEqualTo("$kind:0c8ea9e14bd69babce935efb54d044bb4edc7fabceaee2b4afb8d6cf373f0b0d")
                server.enqueue(MockResponse().setBody(begin))
                server.enqueue(MockResponse().setBody("""{"ok":true,"proof":"proof-$kind"}"""))
                val proof = requestIssuanceProof(client, server.url("/").toString(), "session", scope) {
                    assertThat(it).contains("\"challenge\":\"abc\"")
                    """{"id":"credential"}"""
                }
                assertThat(proof).isEqualTo("proof-$kind")
                val first = server.takeRequest()
                assertThat(first.path).isEqualTo("/api/auth/2fa")
                assertThat(first.getHeader("Authorization")).isEqualTo("Bearer session")
                assertThat(Json.parseToJsonElement(first.body.readUtf8()).jsonObject["scope"]?.jsonPrimitive?.content)
                    .isEqualTo(scope)
                val verify = server.takeRequest()
                assertThat(verify.getHeader("Authorization")).isEqualTo("Bearer session")
                val body = Json.parseToJsonElement(verify.body.readUtf8()).jsonObject
                assertThat(body["action"]?.jsonPrimitive?.content).isEqualTo("verifyAndroid")
                assertThat(body["id"]?.jsonPrimitive?.content).isEqualTo("challenge-id")
                assertThat(body["credential"]?.jsonObject?.get("id")?.jsonPrimitive?.content).isEqualTo("credential")
            }
        }
    }

    @Test
    fun `cancelling the prompt never submits an assertion`() = runTest {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(MockResponse().setBody(begin))
            val failure = runCatching {
                requestIssuanceProof(OkHttpClient(), server.url("/").toString(), "session", "scope") {
                    error("cancelled")
                }
            }.exceptionOrNull()
            assertThat(failure?.message).isEqualTo("cancelled")
            assertThat(server.requestCount).isEqualTo(1)
        }
    }

    @Test
    fun `status endpoint distinguishes ready, not enrolled, and revoked passkeys`() = runTest {
        val client = OkHttpClient()
        MockWebServer().use { server ->
            server.start()
            server.enqueue(MockResponse().setBody("""{"verified":false,"passkey":false,"totp":false,"canEnroll":true,"revoked":false,"admin":false}"""))
            server.enqueue(MockResponse().setBody("""{"verified":false,"passkey":true,"totp":false,"canEnroll":false,"revoked":false,"admin":false}"""))
            server.enqueue(MockResponse().setBody("""{"verified":false,"passkey":false,"totp":false,"canEnroll":false,"revoked":true,"admin":false}"""))

            val notEnrolled = requestIssuanceTwoFactorStatus(client, server.url("/").toString(), "session-1")
            val ready = requestIssuanceTwoFactorStatus(client, server.url("/").toString(), "session-2")
            val revoked = requestIssuanceTwoFactorStatus(client, server.url("/").toString(), "session-3")

            assertThat(notEnrolled).isEqualTo(IssuanceTwoFactorStatus.NOT_ENROLLED)
            assertThat(ready).isEqualTo(IssuanceTwoFactorStatus.READY)
            assertThat(revoked).isEqualTo(IssuanceTwoFactorStatus.REVOKED)

            val req = server.takeRequest()
            assertThat(req.path).isEqualTo("/api/auth/2fa")
            assertThat(req.getHeader("Authorization")).isEqualTo("Bearer session-1")
            assertThat(Json.parseToJsonElement(req.body.readUtf8()).jsonObject["action"]?.jsonPrimitive?.content)
                .isEqualTo("status")
        }
    }

    @Test
    fun `status endpoint fails closed on non-2xx server response`() = runTest {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(MockResponse().setResponseCode(503).setBody("""{"error":"unavailable"}"""))

            val failure = runCatching {
                requestIssuanceTwoFactorStatus(OkHttpClient(), server.url("/").toString(), "session")
            }.exceptionOrNull()

            assertThat(failure).isInstanceOf(IllegalStateException::class.java)
        }
    }
}
