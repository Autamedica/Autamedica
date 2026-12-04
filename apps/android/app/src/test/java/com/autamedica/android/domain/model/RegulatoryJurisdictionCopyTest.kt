package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.util.Locale

class RegulatoryJurisdictionCopyTest {

    private lateinit var originalLocale: Locale

    @Before
    fun setup() {
        originalLocale = Locale.getDefault()
    }

    @After
    fun tearDown() {
        Locale.setDefault(originalLocale)
    }

    @Test
    fun `AR doctor resolves AR jurisdiction even when device locale is pt-BR`() {
        Locale.setDefault(Locale("pt", "BR"))

        val jurisdiction = resolveRegulatoryJurisdiction(
            countryCode = "AR",
            licenseType = "MN",
            ufBrazil = null,
            doctorLicense = "MN-12345",
        )

        assertThat(jurisdiction).isEqualTo(RegulatoryJurisdiction.AR)
    }

    @Test
    fun `BR doctor resolves BR jurisdiction even when device locale is es-AR`() {
        Locale.setDefault(Locale("es", "AR"))

        val jurisdiction = resolveRegulatoryJurisdiction(
            countryCode = "BR",
            licenseType = "CRM",
            ufBrazil = "SP",
            doctorLicense = "CRM-SP 99881",
        )

        assertThat(jurisdiction).isEqualTo(RegulatoryJurisdiction.BR)
    }

    @Test
    fun `BR doctor with MN PENDING placeholder stays in BR jurisdiction`() {
        Locale.setDefault(Locale("es", "AR"))

        val jurisdiction = resolveRegulatoryJurisdiction(
            countryCode = "BR",
            licenseType = "MN",
            ufBrazil = null,
            doctorLicense = "MN PENDING-123456",
        )

        assertThat(jurisdiction).isEqualTo(RegulatoryJurisdiction.BR)
    }

    @Test
    fun `regulatory copy resources remain distinct across AR, BR, and GENERIC`() {
        assertThat(RegulatoryJurisdictionCopy.certificateWorkLeaveLabelRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.certificateWorkLeaveLabelRes(RegulatoryJurisdiction.BR))

        assertThat(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(RegulatoryJurisdiction.GENERIC))
            .isNotEqualTo(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(RegulatoryJurisdiction.AR))
        assertThat(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(RegulatoryJurisdiction.GENERIC))
            .isNotEqualTo(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(RegulatoryJurisdiction.BR))

        assertThat(RegulatoryJurisdictionCopy.signatureDocumentLabelRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.signatureDocumentLabelRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.signatureLicenseLabelRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.signatureLicenseLabelRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.signatureInvalidLicenseErrorRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.signatureInvalidLicenseErrorRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.certificatePendingTitleRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.certificatePendingTitleRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.certificateLicenseActiveRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.certificateLicenseActiveRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.prescriptionLicenseInfoRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.prescriptionLicenseInfoRes(RegulatoryJurisdiction.BR))

        assertThat(RegulatoryJurisdictionCopy.prescriptionCreateSubtitleRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.prescriptionCreateSubtitleRes(RegulatoryJurisdiction.BR))
        assertThat(RegulatoryJurisdictionCopy.certificateHideDiagnosisSubtitleRes(RegulatoryJurisdiction.AR))
            .isNotEqualTo(RegulatoryJurisdictionCopy.certificateHideDiagnosisSubtitleRes(RegulatoryJurisdiction.BR))
    }

    @Test
    fun `requiresMissingLicenseClientBlock blocks pending placeholder licenses but defers real licenses to backend`() {
        val pendingAr = DoctorEligibility(
            isEligible = false,
            doctorLicense = "MN PENDING-368b9557",
            validationStatus = "pending",
            countryCode = "AR",
        )
        val pendingRaw = DoctorEligibility(
            isEligible = false,
            doctorLicense = "PENDING-1234",
            validationStatus = "pending",
            countryCode = "BR",
        )
        val blankLicense = DoctorEligibility(
            isEligible = false,
            doctorLicense = "   ",
            validationStatus = "pending",
            countryCode = "AR",
        )
        val realLicenseUnverified = DoctorEligibility(
            isEligible = false,
            doctorLicense = "MN 54321",
            validationStatus = "unverified",
            countryCode = "AR",
        )
        val eligibleDoctor = DoctorEligibility(
            isEligible = true,
            doctorLicense = "CRM-RS 006402",
            validationStatus = "valid",
            countryCode = "BR",
        )

        assertThat(requiresMissingLicenseClientBlock(pendingAr)).isTrue()
        assertThat(requiresMissingLicenseClientBlock(pendingRaw)).isTrue()
        assertThat(requiresMissingLicenseClientBlock(blankLicense)).isTrue()
        assertThat(requiresMissingLicenseClientBlock(realLicenseUnverified)).isFalse()
        assertThat(requiresMissingLicenseClientBlock(eligibleDoctor)).isFalse()
    }
}
