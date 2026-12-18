package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.DoctorProfessionalProfileUpdate
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Before
import org.junit.Test

class DoctorVisualIdentityClientTest {

    private lateinit var server: MockWebServer
    private lateinit var client: DoctorVisualIdentityClient

    @Before
    fun setup() {
        server = MockWebServer()
        server.start()
        client = DoctorVisualIdentityClient(
            supabaseClient = mockk<SupabaseClient>(relaxed = true),
            sharedHttp = OkHttpClient(),
            json = Json { ignoreUnknownKeys = true },
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun documentUploadSendsOnlyAuthenticatedBytesAndReturnsPendingReview() = runTest {
        server.enqueue(MockResponse().setResponseCode(201).setBody(
            """{"success":true,"data":{"kind":"identity","status":"pending_review","submitted_at":"2026-12-01T12:00:00Z"}}""",
        ))
        val file = client.postCredential(
            server.url("/").toString(), DoctorCredential.IDENTITY, "%PDF-synthetic".toByteArray(), "synthetic",
        )
        assertThat(file.status).isEqualTo("pending_review")
        val request = server.takeRequest()
        assertThat(request.path).isEqualTo("/api/doctors/credential-files?kind=identity")
        assertThat(request.getHeader("Authorization")).isEqualTo("Bearer synthetic")
        assertThat(request.getHeader("Content-Type")).isEqualTo("application/pdf")
        assertThat(request.getHeader("Cache-Control")).isEqualTo("no-store")
        assertThat(request.body.readUtf8()).isEqualTo("%PDF-synthetic")
    }

    @Test
    fun uploadCannotFollowRedirectOrTreatAnotherItemOrApprovalAsSuccess() = runTest {
        val origin = server.url("/").toString()
        val bytes = "%PDF-synthetic".toByteArray()
        val responses = listOf(
            MockResponse().setResponseCode(307).addHeader("Location", server.url("/wrong")),
            MockResponse().setResponseCode(403),
            MockResponse().setBody("""{"success":true,"data":{"kind":"identity","status":"pending_review","submitted_at":"2026-12-01T12:00:00Z"}}"""),
            MockResponse().setBody("""{"success":true,"data":{"kind":"degree","status":"accepted","submitted_at":"2026-12-01T12:00:00Z"}}"""),
        )
        responses.forEach(server::enqueue)
        for (response in responses) {
            assertThat(runCatching { client.postCredential(origin, DoctorCredential.DEGREE, bytes, "synthetic") }.isFailure).isTrue()
        }
        assertThat(runCatching { client.postCredential(origin, DoctorCredential.CPF, bytes, "synthetic") }.isFailure).isTrue()
        assertThat(server.requestCount).isEqualTo(responses.size)
    }

    @Test
    fun `postVisualAsset uploads signature and stamp to existing backend endpoint`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"success":true,"data":{"url":"https://storage.autamedica.test/sig.png","type":"signature"}}""",
            ),
        )

        val url = client.postVisualAsset(
            origin = server.url("/").toString(),
            type = DoctorVisualAssetType.SIGNATURE,
            bytes = byteArrayOf(1, 2, 3, 4),
            mimeType = "image/png",
            bearer = "doctor-jwt-token",
        )

        assertThat(url).isEqualTo("https://storage.autamedica.test/sig.png")
        val req = server.takeRequest()
        assertThat(req.path).isEqualTo("/api/doctors/signature")
        assertThat(req.method).isEqualTo("POST")
        assertThat(req.getHeader("Authorization")).isEqualTo("Bearer doctor-jwt-token")
        val body = req.body.readUtf8()
        assertThat(body).contains("\"type\":\"signature\"")
        assertThat(body).contains("data:image/png;base64,")
    }

    @Test
    fun `postVisualAsset does not follow redirects and exposes server error code`() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(302)
                .addHeader("Location", server.url("/other").toString()),
        )

        val redirectFailure = runCatching {
            client.postVisualAsset(
                origin = server.url("/").toString(),
                type = DoctorVisualAssetType.STAMP,
                bytes = byteArrayOf(1, 2, 3),
                mimeType = "image/jpeg",
                bearer = "doctor-jwt-token",
            )
        }.exceptionOrNull()

        assertThat(redirectFailure).isInstanceOf(DoctorVisualIdentityException::class.java)
        assertThat((redirectFailure as DoctorVisualIdentityException).httpStatus).isEqualTo(302)
        assertThat(server.requestCount).isEqualTo(1)

        server.enqueue(
            MockResponse().setResponseCode(404).setBody("""{"success":false,"error":"doctor_profile_not_found"}"""),
        )
        val notFoundFailure = runCatching {
            client.postVisualAsset(
                origin = server.url("/").toString(),
                type = DoctorVisualAssetType.STAMP,
                bytes = byteArrayOf(1, 2, 3),
                mimeType = "image/webp",
                bearer = "doctor-jwt-token",
            )
        }.exceptionOrNull()

        assertThat(notFoundFailure).isInstanceOf(DoctorVisualIdentityException::class.java)
        val typed = notFoundFailure as DoctorVisualIdentityException
        assertThat(typed.httpStatus).isEqualTo(404)
        assertThat(typed.errorCode).isEqualTo("doctor_profile_not_found")
    }

    @Test
    fun `postProfessionalProfile reuses profiles doctors endpoint without active override`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody("""{"success":true,"data":{"id":"doc-br-1"}}"""),
        )

        val doctorId = client.postProfessionalProfile(
            origin = server.url("/").toString(),
            update = DoctorProfessionalProfileUpdate(
                firstName = "Marina",
                lastName = "Costa",
                careCountry = "BR",
                licenseType = "CRM",
                licenseNumber = "778899",
                specialty = "Cardiologia",
                ufBrazil = "SP",
                rqeNumber = "44556",
                cpf = "529.982.247-25",
                professionalAddress = "Av. Paulista 1000",
            ),
            bearer = "doctor-jwt-token",
        )

        assertThat(doctorId).isEqualTo("doc-br-1")
        val req = server.takeRequest()
        assertThat(req.path).isEqualTo("/api/profiles/doctors")
        assertThat(req.getHeader("Authorization")).isEqualTo("Bearer doctor-jwt-token")
        val body = req.body.readUtf8()
        assertThat(body).contains("\"care_country\":\"BR\"")
        assertThat(body).contains("\"license_type\":\"CRM\"")
        assertThat(body).contains("\"uf_brazil\":\"SP\"")
        assertThat(body).contains("\"rqe_number\":\"44556\"")
        assertThat(body).contains("\"cpf\":\"52998224725\"")
        assertThat(body).doesNotContain("\"active\"")
    }

    @Test
    fun `postProfessionalProfile surfaces 409 and 403 backend codes`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(409).setBody("""{"success":false,"error":"license_number_already_exists"}"""),
        )
        val duplicate = runCatching {
            client.postProfessionalProfile(
                origin = server.url("/").toString(),
                update = DoctorProfessionalProfileUpdate(
                    careCountry = "AR",
                    licenseType = "MN",
                    licenseNumber = "123456",
                    specialty = "Clínica Médica",
                ),
                bearer = "doctor-jwt-token",
            )
        }.exceptionOrNull() as DoctorVisualIdentityException
        assertThat(duplicate.httpStatus).isEqualTo(409)
        assertThat(duplicate.errorCode).isEqualTo("license_number_already_exists")

        server.enqueue(
            MockResponse().setResponseCode(403)
                .setBody("""{"success":false,"error":"care_country_credential_change_requires_review"}"""),
        )
        val forbidden = runCatching {
            client.postProfessionalProfile(
                origin = server.url("/").toString(),
                update = DoctorProfessionalProfileUpdate(
                    careCountry = "AR",
                    licenseType = "MP",
                    licenseNumber = "999888",
                    specialty = "Pediatría",
                ),
                bearer = "doctor-jwt-token",
            )
        }.exceptionOrNull() as DoctorVisualIdentityException
        assertThat(forbidden.httpStatus).isEqualTo(403)
        assertThat(forbidden.errorCode).isEqualTo("care_country_credential_change_requires_review")
    }
}
