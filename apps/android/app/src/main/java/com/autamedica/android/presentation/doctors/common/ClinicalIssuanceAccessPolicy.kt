package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.domain.model.DoctorEligibility

/**
 * Fail-closed UI gate for doctor clinical document issuance (prescriptions, certificates, orders).
 * Mirrors backend RBAC enforcement so pending or unresolved doctor accounts cannot trigger
 * clinical issuance FABs or submit buttons until professional license validation is approved.
 */
object ClinicalIssuanceAccessPolicy {
    fun canIssueDocuments(
        eligibility: DoctorEligibility?,
        isLoadingEligibility: Boolean = false,
    ): Boolean = !isLoadingEligibility && eligibility?.isEligible == true

    fun shouldShowPendingVerificationBanner(
        eligibility: DoctorEligibility?,
        isLoadingEligibility: Boolean = false,
    ): Boolean = !isLoadingEligibility && eligibility != null && !eligibility.isEligible

    fun canUseDashboardClinicalQuickActions(
        guardApproved: Boolean?,
    ): Boolean = guardApproved == true
}
