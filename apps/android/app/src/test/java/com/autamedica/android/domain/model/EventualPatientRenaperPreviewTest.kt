package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class EventualPatientRenaperPreviewTest {

    @Test
    fun `parses verified RENAPER preview preserving large official name and masked location without leaking PII`() {
        val raw = """
            {
              "success": true,
              "data": {
                "matched": true,
                "fallbackToManual": false,
                "identityStatus": "verified_renaper",
                "source": "msal_bus_renaper",
                "checkedAt": "2026-12-30T21:45:00Z",
                "officialFullName": "LAURA SYNTHETIC DEMO",
                "maskedDni": "*****456",
                "sex": "F",
                "gender": "female",
                "birthDate": "1991-06-15",
                "maskedCuil": "27-******-8",
                "maskedAddress": "*** · ROSARIO, SANTA FE",
                "hasAddress": true,
                "coverageName": "OSDE BINARIO",
                "photoAvailable": true
              }
            }
        """.trimIndent()

        val preview = parseEventualRenaperPreviewResponse(raw, fallbackDni = "30123456")

        assertThat(preview.matched).isTrue()
        assertThat(preview.isVerifiedRenaper).isTrue()
        assertThat(preview.fallbackToManual).isFalse()
        assertThat(preview.officialFullName).isEqualTo("LAURA SYNTHETIC DEMO")
        assertThat(preview.maskedDni).isEqualTo("*****456")
        assertThat(preview.maskedCuil).isEqualTo("27-******-8")
        assertThat(preview.maskedAddress).isEqualTo("*** · ROSARIO, SANTA FE")
        assertThat(preview.coverageName).isEqualTo("OSDE BINARIO")
        assertThat(preview.photoAvailable).isTrue()
    }

    @Test
    fun `defensively masks raw address digits and raw CUIL if server ever returns unmasked fields`() {
        val raw = """
            {
              "success": true,
              "data": {
                "matched": true,
                "identityStatus": "verified_renaper",
                "officialFullName": "JUAN SYNTHETIC TEST",
                "maskedDni": "30123456",
                "maskedCuil": "20301234567",
                "maskedAddress": "Av Ficticia 9876, Rosario, Santa Fe"
              }
            }
        """.trimIndent()

        val preview = parseEventualRenaperPreviewResponse(raw)

        assertThat(preview.maskedDni).isEqualTo("*****456")
        assertThat(preview.maskedCuil).isEqualTo("20-******-7")
        assertThat(preview.maskedAddress).doesNotContain("9876")
        assertThat(preview.maskedAddress).doesNotContain("Ficticia")
    }

    @Test
    fun `returns manual unverified fallback when RENAPER is unavailable or returns no match`() {
        val notFoundRaw = """
            {
              "success": true,
              "data": {
                "matched": false,
                "fallbackToManual": true,
                "identityStatus": "unverified",
                "reason": "not_found"
              }
            }
        """.trimIndent()

        val notFound = parseEventualRenaperPreviewResponse(notFoundRaw)
        assertThat(notFound.matched).isFalse()
        assertThat(notFound.fallbackToManual).isTrue()
        assertThat(notFound.identityStatus).isEqualTo("unverified")
        assertThat(notFound.reason).isEqualTo("not_found")

        val broken = parseEventualRenaperPreviewResponse("not-json")
        assertThat(broken.matched).isFalse()
        assertThat(broken.fallbackToManual).isTrue()
        assertThat(broken.identityStatus).isEqualTo("unverified")
        assertThat(broken.reason).isEqualTo("service_unavailable")
    }
}
