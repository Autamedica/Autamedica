package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorAccessTest {
    private val approved = DoctorProfile(
        id = "doctor", userId = "user", licenseNumber = "MN 123", licenseType = "MN",
        countryCode = "AR", specialty = "Clínica", active = true, isLicenseValidated = true,
        sssValidationStatus = "valid", guardApproved = true, verificationStatus = "valid",
        hasSignature = true, hasStamp = true, refepsId = "example", professionalAddress = "Consultorio de prueba",
    )
    private val completed = approved.copy(
        active = false, isLicenseValidated = false, guardApproved = false,
        verificationStatus = "pending_review", sssValidationStatus = "pending_review",
        credentialFiles = listOf(
            DoctorCredentialFile("identity", "pending_review", "2026-12-01"),
            DoctorCredentialFile("degree", "pending_review", "2026-12-02"),
        ),
    )

    private fun access(profile: DoctorProfile) = DoctorAccess.resolve("user", profile)

    @Test fun allSixStatesAreDistinctAndOnlyVerifiedIdentityCanAct() {
        val cases = listOf(
            DoctorAccess.loading(),
            DoctorAccess.missingProfile(),
            access(completed),
            access(approved),
            access(completed.copy(verificationStatus = "rejected")),
            DoctorAccess.error(DoctorAccessError.PROFILE),
        )
        assertThat(cases.map { it.status }).containsExactly(
            DoctorAccessStatus.LOADING, DoctorAccessStatus.CREDENTIALS_REQUIRED,
            DoctorAccessStatus.PENDING_REVIEW, DoctorAccessStatus.APPROVED,
            DoctorAccessStatus.IRREGULAR, DoctorAccessStatus.ERROR,
        ).inOrder()
        assertThat(cases.filter { it.canPractice }).containsExactly(cases[3])
    }

    @Test fun approvalDoesNotComeFromTechnicalActivationOrAnUnrelatedValidation() {
        assertThat(access(approved.copy(guardApproved = false)).canPractice).isFalse()
        assertThat(access(approved.copy(guardApproved = null)).status).isEqualTo(DoctorAccessStatus.ERROR)
        assertThat(access(approved.copy(isLicenseValidated = false)).canPractice).isFalse()
        assertThat(access(approved.copy(active = false)).canPractice).isFalse()
        assertThat(access(approved.copy(verificationStatus = "suspended")).canPractice).isFalse()
        assertThat(access(approved.copy(userId = "other")).status).isEqualTo(DoctorAccessStatus.ERROR)
        assertThat(access(approved.copy(id = "")).status).isEqualTo(DoctorAccessStatus.ERROR)
        assertThat(access(approved.copy(countryCode = "BR")).canPractice).isFalse()
        assertThat(access(approved.copy(countryCode = null)).canPractice).isFalse()
        assertThat(access(approved.copy(licenseNumber = "PENDING-x")).canPractice).isFalse()
    }

    @Test fun placeholdersAndActualFilesDetermineActionableGaps() {
        val provisional = completed.copy(
            specialty = "General", licenseType = null, licenseNumber = "pending-user",
            countryCode = null, hasStamp = false, credentialFiles = completed.credentialFiles.take(1),
        )
        assertThat(access(provisional).missing).containsExactly(
            DoctorCredential.LICENSE, DoctorCredential.SPECIALTY, DoctorCredential.DEGREE, DoctorCredential.STAMP,
        )
        val correction = completed.copy(credentialFiles = listOf(
            DoctorCredentialFile("degree", "rejected", "2026-12-03", "2026-12-04", "Ilegible"),
        ))
        assertThat(access(correction).status).isEqualTo(DoctorAccessStatus.IRREGULAR)
        assertThat(access(correction).missing).containsExactly(DoctorCredential.IDENTITY, DoctorCredential.DEGREE)
    }

    @Test fun approvedDoctorsKeepAccessWithoutLegacyAttachmentsButCannotIssueWithoutSigningAssets() {
        assertThat(access(approved).canPractice).isTrue()
        assertThat(access(approved).canIssue).isTrue()
        val noStamp = access(approved.copy(hasStamp = false))
        assertThat(noStamp.canPractice).isTrue()
        assertThat(noStamp.canIssue).isFalse()
        assertThat(access(approved.copy(hasSignature = false)).canIssue).isFalse()
    }

    @Test fun prescriptionsAlsoRequireRealRefepsAndProfessionalAddress() {
        val incomplete = access(approved.copy(refepsId = "DEMO", professionalAddress = ""))
        assertThat(incomplete.canIssuePrescription).isFalse()
        assertThat(incomplete.missingForIssuance(true)).containsExactly(DoctorCredential.REFEPS, DoctorCredential.ADDRESS)
        assertThat(incomplete.missingForIssuance(false)).isEmpty()
        assertThat(access(approved).canIssuePrescription).isTrue()
    }

    @Test fun brazilRequiresVerifiedCrmInTheRightStateRegardlessOfSisa() {
        val br = approved.copy(
            licenseNumber = "12345", licenseType = "CRM", countryCode = "BR", ufBrazil = "RS",
            sssValidationStatus = "pending", verificationStatus = "valid",
        )
        assertThat(access(br).canPractice).isTrue()
        assertThat(access(br.copy(ufBrazil = "")).canPractice).isFalse()
        assertThat(access(br.copy(verificationStatus = "cassado")).status).isEqualTo(DoctorAccessStatus.IRREGULAR)
        assertThat(access(br.copy(verificationStatus = "pending", sssValidationStatus = "valid")).canPractice).isFalse()
    }
}
