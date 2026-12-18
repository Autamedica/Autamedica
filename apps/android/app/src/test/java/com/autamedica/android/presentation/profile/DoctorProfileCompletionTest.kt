package com.autamedica.android.presentation.profile

import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorCredentialFile
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.presentation.doctors.common.doctorLanguageTag
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorProfileCompletionTest {
    private val user = User("user-1", "doctor@example.com", UserRole.DOCTOR)
    private fun completion(doctor: DoctorProfile) = calculateProfileCompletion(
        user, "Ada", "Lovelace", "+541155555555", null, doctor,
    )

    @Test fun missingLicenseAndSpecialtyCannotShowComplete() {
        val doctor = DoctorProfile(
            id = "doctor-1", userId = "user-1", licenseNumber = "", specialty = "",
            licenseType = "MN", active = true, isLicenseValidated = true, hasSignature = true, hasStamp = true,
        )
        assertThat(completion(doctor)).isLessThan(100)
    }

    @Test fun doctorProfileReachesOneHundredOnlyWithProfessionalReadiness() {
        val doctor = DoctorProfile(
            id = "doctor-1", userId = "user-1", licenseNumber = "123456", specialty = "Cardiología",
            licenseType = "CRM", ufBrazil = "RS", active = true, isLicenseValidated = true,
            hasSignature = true, hasStamp = true, countryCode = "BR", cpf = "12345678909",
            guardApproved = true, verificationStatus = "valid",
            credentialFiles = listOf(
                DoctorCredentialFile("identity", "accepted", "2026-12-01"),
                DoctorCredentialFile("degree", "accepted", "2026-12-01"),
            ),
        )
        assertThat(completion(doctor)).isEqualTo(100)
        val missingFile = doctor.copy(credentialFiles = doctor.credentialFiles.take(1))
        val access = DoctorAccess.resolve(user.id, missingFile)
        assertThat(access.totalChecks).isEqualTo(8)
        assertThat(access.completedChecks).isEqualTo(7)
        assertThat(completion(missingFile)).isEqualTo(87)
        assertThat(completion(doctor.copy(guardApproved = false))).isLessThan(100)
        assertThat(completion(doctor.copy(userId = "other"))).isEqualTo(0)
    }

    @Test fun contactNeedsActualChangesAndCannotBeSavedTwice() {
        val original = ProfileUiState(
            user = user.copy(firstName = "Test", lastName = "Doctor"), isLoading = false,
            firstName = "Test ", lastName = "Doctor",
        )
        assertThat(original.canSaveContact).isFalse()
        assertThat(original.copy(phone = "123").canSaveContact).isTrue()
        assertThat(original.copy(phone = "123", isSaving = true).canSaveContact).isFalse()
        assertThat(original.copy(firstName = "").canSaveContact).isFalse()
    }

    @Test fun doctorLanguageUsesTheProfessionalCountry() {
        assertThat(doctorLanguageTag("BR")).isEqualTo("pt-BR")
        assertThat(doctorLanguageTag("AR")).isEqualTo("es-AR")
        assertThat(doctorLanguageTag(null)).isEqualTo("es")
    }

    @Test fun missingAuthorizationOrSigningAssetsCannotShowComplete() {
        val doctor = DoctorProfile(
            id = "doctor-1", userId = "user-1", licenseNumber = "123456", specialty = "Clínica médica",
            licenseType = "MN", active = true, isLicenseValidated = false, hasSignature = true, hasStamp = false,
        )
        assertThat(completion(doctor)).isLessThan(100)
    }
}
