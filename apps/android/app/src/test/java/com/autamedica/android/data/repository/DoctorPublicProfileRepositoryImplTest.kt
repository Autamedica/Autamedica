package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.DoctorLinkedValidation
import com.autamedica.android.domain.model.DoctorPublicLicense
import com.autamedica.android.domain.model.DoctorPublicProfile
import com.autamedica.android.domain.model.DoctorPublicProfileUpdate
import com.autamedica.android.domain.model.DoctorSocialLinks
import com.autamedica.android.domain.model.DoctorSocialNetwork
import com.autamedica.android.domain.model.SocialUrlValidationErrorCode
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumVerdict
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

class DoctorPublicProfileRepositoryImplTest {

    private lateinit var server: MockWebServer
    private lateinit var repository: DoctorPublicProfileRepositoryImpl

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        repository = DoctorPublicProfileRepositoryImpl(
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
    fun `fetchPublicProfile parses slug opt out licenses validations count and social links`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """
                {
                  "data": {
                    "id": "doc-ar-1",
                    "care_country": "AR",
                    "uf_brazil": null,
                    "enrollment_jurisdiction": "CABA",
                    "licenses": [{"license_type": "MN", "license_number": "154321"}],
                    "vademecum_validations_count": 14,
                    "first_name": "Eduardo",
                    "last_name": "Marques",
                    "specialty": "Clínica Médica",
                    "public_profile_enabled": true,
                    "public_profile_slug": "eduardo-marques",
                    "public_profile_opt_out": false,
                    "public_profile_opt_out_at": null,
                    "public_profile_accepts_consultations": true,
                    "social_links": {
                      "facebook": "https://www.facebook.com/dr.eduardo",
                      "linkedin": "https://www.linkedin.com/in/eduardo-marques",
                      "instagram": null
                    },
                    "social_links_public_consent": true
                  }
                }
                """.trimIndent(),
            ),
        )

        val profile = repository.fetchPublicProfile(
            origin = server.url("/").toString(),
            bearer = "doctor-jwt-1",
        )

        val request = server.takeRequest()
        assertThat(request.method).isEqualTo("GET")
        assertThat(request.path).isEqualTo("/api/doctors/public-profile")
        assertThat(request.getHeader("Authorization")).isEqualTo("Bearer doctor-jwt-1")
        assertThat(request.getHeader("Cache-Control")).isEqualTo("no-store")

        assertThat(profile.doctorId).isEqualTo("doc-ar-1")
        assertThat(profile.careCountry).isEqualTo("AR")
        assertThat(profile.publicProfileSlug).isEqualTo("eduardo-marques")
        assertThat(profile.isPubliclyVisible).isTrue()
        assertThat(profile.publicProfileOptOut).isFalse()
        assertThat(profile.vademecumValidationsCount).isEqualTo(14)
        assertThat(profile.formattedLicenses).containsExactly("MN 154321")
        assertThat(profile.socialLinks.facebook).isEqualTo("https://www.facebook.com/dr.eduardo")
        assertThat(profile.socialLinks.linkedin).isEqualTo("https://www.linkedin.com/in/eduardo-marques")
        assertThat(profile.socialLinks.instagram).isNull()
        assertThat(profile.socialLinksPublicConsent).isTrue()
    }

    @Test
    fun `patchPublicProfile sends only changed fields and preserves existing profile context`() = runTest {
        val existing = DoctorPublicProfile(
            doctorId = "doc-ar-1",
            careCountry = "AR",
            enrollmentJurisdiction = "CABA",
            firstName = "Eduardo",
            lastName = "Marques",
            licenses = listOf(DoctorPublicLicense("MN", "154321")),
            vademecumValidationsCount = 7,
            linkedValidations = listOf(
                DoctorLinkedValidation(
                    interactionId = "INT-CH01-001",
                    drugANameEs = "Warfarina",
                    targetNameEs = "Amiodarona",
                    verdict = VademecumVerdict.CORRECT,
                    severityTier = VademecumSeverityTier.MAJOR_ACTION_REQUIRED,
                    publicUrl = "https://www.autamedica.com/vademecum/interacciones/warfarina-y-amiodarona",
                ),
            ),
            publicProfileEnabled = false,
            publicProfileSlug = "eduardo-marques",
            publicProfileOptOut = true,
            publicProfileOptOutAt = "2026-12-26T10:00:00Z",
            publicProfileAcceptsConsultations = true,
            socialLinks = DoctorSocialLinks(),
            socialLinksPublicConsent = false,
        )

        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """
                {
                  "data": {
                    "id": "doc-ar-1",
                    "public_profile_enabled": false,
                    "public_profile_opt_out": true,
                    "public_profile_opt_out_at": "2026-12-26T10:00:00Z",
                    "public_profile_slug": "eduardo-marques",
                    "social_links": {
                      "facebook": null,
                      "linkedin": "https://www.linkedin.com/in/eduardo-marques",
                      "instagram": null
                    },
                    "social_links_public_consent": true
                  }
                }
                """.trimIndent(),
            ),
        )

        val updated = repository.patchPublicProfile(
            origin = server.url("/").toString(),
            currentProfile = existing,
            update = DoctorPublicProfileUpdate(
                socialLinks = DoctorSocialLinks(
                    facebook = null,
                    linkedin = "https://www.linkedin.com/in/eduardo-marques",
                    instagram = null,
                ),
                socialLinksPublicConsent = true,
            ),
            bearer = "doctor-jwt-1",
        )

        val request = server.takeRequest()
        assertThat(request.method).isEqualTo("PATCH")
        assertThat(request.path).isEqualTo("/api/doctors/public-profile")
        val body = request.body.readUtf8()
        assertThat(body).contains("\"social_links\"")
        assertThat(body).contains("\"social_links_public_consent\":true")
        assertThat(body).doesNotContain("public_profile_enabled")
        assertThat(body).doesNotContain("public_profile_opt_out")
        assertThat(body).doesNotContain("\"bio\"")

        // Preserves fields not returned by PATCH response and keeps opt-out intact
        assertThat(updated.careCountry).isEqualTo("AR")
        assertThat(updated.licenses).hasSize(1)
        assertThat(updated.vademecumValidationsCount).isEqualTo(7)
        assertThat(updated.linkedValidations).hasSize(1)
        assertThat(updated.publicProfileOptOut).isTrue()
        assertThat(updated.isPubliclyVisible).isFalse()
        assertThat(updated.socialLinks.linkedin).isEqualTo("https://www.linkedin.com/in/eduardo-marques")
        assertThat(updated.socialLinksPublicConsent).isTrue()
    }

    @Test
    fun `fetchAndPatch reject redirects and surface structured server validation errors`() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(307)
                .addHeader("Location", server.url("/elsewhere").toString()),
        )
        val redirectError = runCatching {
            repository.fetchPublicProfile(server.url("/").toString(), "doctor-jwt-1")
        }.exceptionOrNull() as DoctorPublicProfileException
        assertThat(redirectError.httpStatus).isEqualTo(307)
        assertThat(server.requestCount).isEqualTo(1)

        server.enqueue(
            MockResponse().setResponseCode(400).setBody(
                """
                {
                  "error": "invalid_social_link_linkedin",
                  "code": "domain_mismatch",
                  "network": "linkedin",
                  "message": "Este enlace no corresponde al dominio oficial de LinkedIn.",
                  "field_errors": {
                    "linkedin": "Este enlace no corresponde al dominio oficial de LinkedIn."
                  }
                }
                """.trimIndent(),
            ),
        )
        val validationError = runCatching {
            repository.patchPublicProfile(
                origin = server.url("/").toString(),
                currentProfile = DoctorPublicProfile(doctorId = "doc-1"),
                update = DoctorPublicProfileUpdate(
                    socialLinks = DoctorSocialLinks(linkedin = "https://evil.example/in/x"),
                ),
                bearer = "doctor-jwt-1",
            )
        }.exceptionOrNull() as DoctorPublicProfileException

        assertThat(validationError.httpStatus).isEqualTo(400)
        assertThat(validationError.errorCode).isEqualTo("invalid_social_link_linkedin")
        assertThat(validationError.fieldErrorCodes[DoctorSocialNetwork.LINKEDIN])
            .isEqualTo(SocialUrlValidationErrorCode.DOMAIN_MISMATCH)
        assertThat(validationError.fieldErrors[DoctorSocialNetwork.LINKEDIN])
            .contains("LinkedIn")
    }
}
