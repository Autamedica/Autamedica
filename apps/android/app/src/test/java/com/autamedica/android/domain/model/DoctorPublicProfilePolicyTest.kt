package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorPublicProfilePolicyTest {

    @Test
    fun `social policy normalizes valid facebook linkedin and instagram urls`() {
        val fb = DoctorSocialLinksPolicy.validateAndNormalizeUrl(
            DoctorSocialNetwork.FACEBOOK,
            "fb.com/dr.marques/",
        )
        assertThat(fb).isEqualTo(SocialUrlValidationResult.Valid("https://www.facebook.com/dr.marques"))

        val fbProfileId = DoctorSocialLinksPolicy.validateAndNormalizeUrl(
            DoctorSocialNetwork.FACEBOOK,
            "https://m.facebook.com/profile.php?id=1000123456789",
        )
        assertThat(fbProfileId).isEqualTo(
            SocialUrlValidationResult.Valid("https://www.facebook.com/profile.php?id=1000123456789"),
        )

        val li = DoctorSocialLinksPolicy.validateAndNormalizeUrl(
            DoctorSocialNetwork.LINKEDIN,
            "https://ar.linkedin.com/in/eduardo-marques-b00739249/",
        )
        assertThat(li).isEqualTo(
            SocialUrlValidationResult.Valid("https://www.linkedin.com/in/eduardo-marques-b00739249"),
        )

        val ig = DoctorSocialLinksPolicy.validateAndNormalizeUrl(
            DoctorSocialNetwork.INSTAGRAM,
            "instagram.com/dr.marques_oficial/",
        )
        assertThat(ig).isEqualTo(
            SocialUrlValidationResult.Valid("https://www.instagram.com/dr.marques_oficial"),
        )

        val blank = DoctorSocialLinksPolicy.validateAndNormalizeUrl(
            DoctorSocialNetwork.INSTAGRAM,
            "   ",
        )
        assertThat(blank).isEqualTo(SocialUrlValidationResult.Valid(null))
    }

    @Test
    fun `social policy rejects http wrong domain autamedica reserved paths and overly long urls`() {
        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(
                DoctorSocialNetwork.LINKEDIN,
                "http://www.linkedin.com/in/eduardo-marques",
            ),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.LINKEDIN,
                SocialUrlValidationErrorCode.HTTPS_REQUIRED,
            ),
        )

        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(
                DoctorSocialNetwork.FACEBOOK,
                "https://www.autamedica.com/dr-marques",
            ),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.FACEBOOK,
                SocialUrlValidationErrorCode.DOMAIN_MISMATCH,
            ),
        )

        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(
                DoctorSocialNetwork.INSTAGRAM,
                "https://www.facebook.com/dr.marques",
            ),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.INSTAGRAM,
                SocialUrlValidationErrorCode.DOMAIN_MISMATCH,
            ),
        )

        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(
                DoctorSocialNetwork.LINKEDIN,
                "https://www.linkedin.com/in/feed",
            ),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.LINKEDIN,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            ),
        )

        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(
                DoctorSocialNetwork.INSTAGRAM,
                "https://www.instagram.com/explore",
            ),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.INSTAGRAM,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            ),
        )

        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(
                DoctorSocialNetwork.FACEBOOK,
                "https://www.facebook.com/sharer.php",
            ),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.FACEBOOK,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            ),
        )

        val tooLong = "https://www.instagram.com/" + "a".repeat(230)
        assertThat(
            DoctorSocialLinksPolicy.validateAndNormalizeUrl(DoctorSocialNetwork.INSTAGRAM, tooLong),
        ).isEqualTo(
            SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.INSTAGRAM,
                SocialUrlValidationErrorCode.URL_TOO_LONG,
            ),
        )
    }

    @Test
    fun `slug policy builds clean country scoped urls and rejects uuid or reserved slugs`() {
        assertThat(DoctorPublicProfileSlugPolicy.isValidCleanDoctorSlug("eduardo-marques")).isTrue()
        assertThat(DoctorPublicProfileSlugPolicy.isValidCleanDoctorSlug("receta-electronica")).isFalse()
        assertThat(
            DoctorPublicProfileSlugPolicy.isValidCleanDoctorSlug(
                "eduardo-080fb7ae-92b4-44d4-8941-a6db65004b9f",
            ),
        ).isFalse()

        assertThat(
            DoctorPublicProfileSlugPolicy.buildCanonicalPublicProfileUrl(
                origin = "https://www.autamedica.com/",
                careCountry = "AR",
                publicProfileSlug = "eduardo-marques",
                firstName = "Eduardo",
                lastName = "Marques",
            ),
        ).isEqualTo("https://www.autamedica.com/ar/medicos/eduardo-marques")

        assertThat(
            DoctorPublicProfileSlugPolicy.buildCanonicalPublicProfileUrl(
                origin = "https://www.autamedica.com",
                careCountry = "BR",
                publicProfileSlug = null,
                firstName = "João",
                lastName = "São Paulo",
            ),
        ).isEqualTo("https://www.autamedica.com/br/medicos/joao-sao-paulo")

        assertThat(
            DoctorPublicProfileSlugPolicy.buildCanonicalPublicProfileUrl(
                origin = "https://www.autamedica.com",
                careCountry = null,
                publicProfileSlug = "eduardo-marques",
                firstName = "Eduardo",
                lastName = "Marques",
            ),
        ).isNull()

        assertThat(
            DoctorPublicProfileSlugPolicy.buildPublicValidationsAnchorUrl(
                "https://www.autamedica.com/ar/medicos/eduardo-marques",
            ),
        ).isEqualTo("https://www.autamedica.com/ar/medicos/eduardo-marques#vademecum-validations-heading")

        assertThat(
            DoctorPublicProfileSlugPolicy.buildInteractionPublicUrl(
                origin = "https://www.autamedica.com",
                drugANameEs = "Ácido acetilsalicílico",
                targetNameEs = "Warfarina",
            ),
        ).isEqualTo("https://www.autamedica.com/vademecum/interacciones/acido-acetilsalicilico-y-warfarina")
    }

    @Test
    fun `public profile model respects opt out and formats licenses per country`() {
        val optedOut = DoctorPublicProfile(
            doctorId = "doc-ar-1",
            careCountry = "AR",
            enrollmentJurisdiction = "CABA",
            firstName = "María",
            lastName = "Gómez",
            licenses = listOf(DoctorPublicLicense("MN", "123456")),
            publicProfileEnabled = true,
            publicProfileOptOut = true,
            publicProfileSlug = "maria-gomez",
        )
        assertThat(optedOut.isPubliclyVisible).isFalse()
        assertThat(optedOut.formattedLicenses).containsExactly("MN 123456")
        assertThat(optedOut.jurisdictionLabel).isEqualTo("CABA, Argentina")

        val brProfile = DoctorPublicProfile(
            doctorId = "doc-br-1",
            careCountry = "BR",
            ufBrazil = "SP",
            firstName = "Ana",
            lastName = "Costa",
            licenses = listOf(DoctorPublicLicense("CRM", "778899")),
            publicProfileEnabled = true,
            publicProfileOptOut = false,
            publicProfileSlug = "ana-costa",
        )
        assertThat(brProfile.isPubliclyVisible).isTrue()
        assertThat(brProfile.formattedLicenses).containsExactly("CRM/SP 778899")
        assertThat(brProfile.jurisdictionLabel).isEqualTo("SP, Brasil")
    }
}
