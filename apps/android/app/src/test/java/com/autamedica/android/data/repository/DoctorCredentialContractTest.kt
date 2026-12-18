package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessStatus
import com.autamedica.android.domain.model.DoctorProfileMissingException
import com.google.common.truth.Truth.assertThat
import kotlinx.serialization.json.Json
import org.junit.Test

class DoctorCredentialContractTest {
    private val pending = """
        {
          "id":"doctor","user_id":"owner","active":null,"code":"DOCTOR_PENDING_CLINICAL_APPROVAL",
          "license_number":"PENDING-owner","specialty":"General","care_country":null,
          "verification_status":"pending_review","guard_approved":false,"credential_files":[]
        }
    """.trimIndent()

    @Test fun onlyAnExplicitAbsenceForThisUserCanStartInitialEnrollment() {
        val dto = Json.decodeFromString<DoctorDto>("""{"code":"DOCTOR_PROFILE_MISSING","user_id":"owner"}""")
        assertThat(runCatching { dto.toDomain("owner") }.exceptionOrNull())
            .isInstanceOf(DoctorProfileMissingException::class.java)
        assertThat(runCatching { dto.toDomain("another") }.exceptionOrNull())
            .isInstanceOf(IllegalStateException::class.java)
        assertThat(runCatching { dto.toDomain("another") }.exceptionOrNull())
            .isNotInstanceOf(DoctorProfileMissingException::class.java)
    }

    @Test fun nullableInactiveDoctorIsReadableForRegularization() {
        val profile = Json.decodeFromString<DoctorDto>(pending).toDomain("owner")
        assertThat(profile.active).isFalse()
        assertThat(DoctorAccess.resolve("owner", profile).status).isEqualTo(DoctorAccessStatus.CREDENTIALS_REQUIRED)
    }

    @Test fun malformedOrContradictoryApprovalIsAnErrorAndCannotBeCachedAsApproved() {
        val dto = Json.decodeFromString<DoctorDto>(pending)
        for (bad in listOf(
            dto.copy(userId = "other"), dto.copy(guardApproved = true), dto.copy(guardApproved = null),
            dto.copy(credentialFiles = null), dto.copy(verificationStatus = null),
            dto.copy(credentialFiles = listOf(DoctorCredentialFileDto("degree", "unknown", "2026-12-01"))),
        )) {
            assertThat(runCatching { bad.toDomain("owner") }.isFailure).isTrue()
        }
    }

    @Test fun boundedPickerRejectsEmptyDisguisedAndOversizeFilesBeforeUpload() {
        val pdf = "%PDF-synthetic".toByteArray()
        assertThat(readDoctorCredential(pdf.inputStream())).isEqualTo(pdf)
        assertThat(doctorCredentialMime(pdf)).isEqualTo("application/pdf")
        assertThat(doctorCredentialMime(byteArrayOf(-1, -40, -1))).isEqualTo("image/jpeg")
        assertThat(doctorCredentialMime(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10))).isEqualTo("image/png")
        for (bytes in listOf(ByteArray(0), "<html>".toByteArray(), pdf.copyOf(MAX_DOCTOR_CREDENTIAL_BYTES + 1))) {
            assertThat(runCatching { readDoctorCredential(bytes.inputStream()) }.isFailure).isTrue()
        }
    }
}
