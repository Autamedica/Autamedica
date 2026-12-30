package com.autamedica.android.data.repository

import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Before
import org.junit.Test

class SssRefepsAutocompleteClientTest {

    private lateinit var server: MockWebServer
    private lateinit var client: SssRefepsAutocompleteClient

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        client = SssRefepsAutocompleteClient(
            sharedHttp = OkHttpClient(),
            json = Json { ignoreUnknownKeys = true },
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `fetchFromEndpoint matches SSS record by DNI and license and extracts REFEPS code`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """
                {
                  "success": true,
                  "result": {
                    "records": [
                      {
                        "numero_documento": "30123456",
                        "certificado_numero": "MN 0142589",
                        "codigo_refeps": "541000000001",
                        "profesion": "Medicina"
                      }
                    ]
                  }
                }
                """.trimIndent(),
            ),
        )

        val match = client.fetchFromEndpoint(
            endpointUrl = server.url("/api/3/action/datastore_search").toString(),
            dni = "30.123.456",
            licenseNumber = "142589",
        )

        assertThat(match).isNotNull()
        assertThat(match?.refepsCode).isEqualTo("541000000001")
        assertThat(match?.matchedLicense).isEqualTo("MN 0142589")
        assertThat(match?.profession).isEqualTo("Medicina")

        val req = server.takeRequest()
        assertThat(req.method).isEqualTo("GET")
        assertThat(req.path).contains("resource_id=7964780d-13f0-4732-8164-603a397962fa")
        assertThat(req.path).contains("q=30123456")
    }

    @Test
    fun `falls back to certificado_numero when explicit codigo_refeps is absent`() {
        val raw = """
            {
              "result": {
                "records": [
                  {
                    "numero_documento": "30123456",
                    "certificado_numero": "MN 142589",
                    "profesion": "Clínica Médica"
                  }
                ]
              }
            }
        """.trimIndent()

        val match = parseSssRefepsMatch(rawJson = raw, dni = "30123456", licenseNumber = "0142589")
        assertThat(match?.refepsCode).isEqualTo("MN 142589")
        assertThat(match?.profession).isEqualTo("Clínica Médica")
    }

    @Test
    fun `returns null when license prefix mismatches or records are empty`() {
        val raw = """
            {
              "result": {
                "records": [
                  { "numero_documento": "30123456", "certificado_numero": "MN 142589" },
                  { "numero_documento": "30123456", "certificado_numero": "MN 999999" }
                ]
              }
            }
        """.trimIndent()

        assertThat(parseSssRefepsMatch(rawJson = raw, dni = "30123456", licenseNumber = "MP 142589")).isNull()
        assertThat(parseSssRefepsMatch(rawJson = """{"result":{"records":[]}}""", dni = "30123456", licenseNumber = "142589")).isNull()
        assertThat(sssMatriculasMatch("MN 0142589", "142589")).isTrue()
        assertThat(sssMatriculasMatch("MP 142589", "MN 142589")).isFalse()
    }

    @Test
    fun `does not follow redirects and throws on non-2xx responses`() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(302)
                .addHeader("Location", server.url("/redirected").toString()),
        )

        val failure = runCatching {
            client.fetchFromEndpoint(
                endpointUrl = server.url("/api/3/action/datastore_search").toString(),
                dni = null,
                licenseNumber = "142589",
            )
        }.exceptionOrNull()

        assertThat(failure).isNotNull()
        assertThat(server.requestCount).isEqualTo(1)
    }
}
