package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorEligibility
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ClinicalIssuanceAccessPolicyTest {

    @Test
    fun `blocks issuance fail-closed when eligibility is null or still loading`() {
        val approved = DoctorEligibility(
            isEligible = true,
            doctorLicense = "CRM-SP 965432",
            validationStatus = "valid",
            countryCode = "BR",
        )

        assertFalse(ClinicalIssuanceAccessPolicy.canIssueDocuments(eligibility = null, isLoadingEligibility = false))
        assertFalse(ClinicalIssuanceAccessPolicy.canIssueDocuments(eligibility = null, isLoadingEligibility = true))
        assertFalse(ClinicalIssuanceAccessPolicy.canIssueDocuments(eligibility = approved, isLoadingEligibility = true))
        assertFalse(ClinicalIssuanceAccessPolicy.shouldShowPendingVerificationBanner(eligibility = null, isLoadingEligibility = false))
        assertFalse(ClinicalIssuanceAccessPolicy.shouldShowPendingVerificationBanner(eligibility = approved, isLoadingEligibility = true))
    }

    @Test
    fun `blocks FABs and shows pending verification banner for pending BR doctor`() {
        val pendingBr = DoctorEligibility(
            isEligible = false,
            doctorLicense = "123456",
            validationStatus = "pending_review",
            reason = "Validação CRM/UF no CFM pendente",
            countryCode = "BR",
            reasonResId = R.string.reg_eligibility_cfm_pending,
        )

        assertFalse(ClinicalIssuanceAccessPolicy.canIssueDocuments(pendingBr))
        assertTrue(ClinicalIssuanceAccessPolicy.shouldShowPendingVerificationBanner(pendingBr))
    }

    @Test
    fun `blocks FABs and shows pending verification banner for pending AR doctor`() {
        val pendingAr = DoctorEligibility(
            isEligible = false,
            doctorLicense = "999999",
            validationStatus = "pending",
            reason = "Validación profesional SISA / REFEPS pendiente (Decreto 63/2024)",
            countryCode = "AR",
            reasonResId = R.string.reg_eligibility_sisa_pending,
        )

        assertFalse(ClinicalIssuanceAccessPolicy.canIssueDocuments(pendingAr))
        assertTrue(ClinicalIssuanceAccessPolicy.shouldShowPendingVerificationBanner(pendingAr))
    }

    @Test
    fun `allows FABs and hides pending banner for approved doctors`() {
        val approvedAr = DoctorEligibility(
            isEligible = true,
            doctorLicense = "123456",
            validationStatus = "valid",
            countryCode = "AR",
        )
        val approvedBr = DoctorEligibility(
            isEligible = true,
            doctorLicense = "965432",
            validationStatus = "valid",
            countryCode = "BR",
        )

        assertTrue(ClinicalIssuanceAccessPolicy.canIssueDocuments(approvedAr))
        assertFalse(ClinicalIssuanceAccessPolicy.shouldShowPendingVerificationBanner(approvedAr))
        assertTrue(ClinicalIssuanceAccessPolicy.canIssueDocuments(approvedBr))
        assertFalse(ClinicalIssuanceAccessPolicy.shouldShowPendingVerificationBanner(approvedBr))
    }

    @Test
    fun `dashboard quick clinical actions remain locked fail-closed until guardApproved is true`() {
        assertFalse(ClinicalIssuanceAccessPolicy.canUseDashboardClinicalQuickActions(null))
        assertFalse(ClinicalIssuanceAccessPolicy.canUseDashboardClinicalQuickActions(false))
        assertTrue(ClinicalIssuanceAccessPolicy.canUseDashboardClinicalQuickActions(true))
    }
}
