package com.autamedica.android.domain.model

import androidx.annotation.StringRes
import com.autamedica.android.R

enum class RegulatoryJurisdiction {
    AR,
    BR,
    GENERIC,
}

enum class ClinicalJurisdictionResolution {
    LOADING,
    UNRESOLVED,
    BR,
    AR,
}

fun resolveClinicalJurisdictionState(
    eligibility: DoctorEligibility?,
    isLoadingEligibility: Boolean,
): ClinicalJurisdictionResolution {
    if (isLoadingEligibility) return ClinicalJurisdictionResolution.LOADING
    if (eligibility == null) return ClinicalJurisdictionResolution.UNRESOLVED
    return when (
        resolveRegulatoryJurisdiction(
            countryCode = eligibility.countryCode,
            doctorLicense = eligibility.doctorLicense,
        )
    ) {
        RegulatoryJurisdiction.BR -> ClinicalJurisdictionResolution.BR
        RegulatoryJurisdiction.AR -> ClinicalJurisdictionResolution.AR
        RegulatoryJurisdiction.GENERIC -> ClinicalJurisdictionResolution.UNRESOLVED
    }
}

private val PENDING_LICENSE_PLACEHOLDER_REGEX =
    Regex("^(?:(?:MN|MP|CRM)\\s+)?PENDING(?:-|$)", RegexOption.IGNORE_CASE)

fun isPendingPlaceholderLicense(license: String?): Boolean {
    val clean = license?.trim().orEmpty()
    return clean.isNotEmpty() && PENDING_LICENSE_PLACEHOLDER_REGEX.containsMatchIn(clean)
}

/**
 * Shared client-side pre-check aligned with backend-authoritative eligibility:
 * blocks locally when the doctor has no real professional license registered
 * (blank or placeholder `PENDING-...`). When a real license exists (even if
 * client-cached `isEligible == false`), authoritative validation is deferred
 * to the backend (`memed-mobile-preflight` for BR or issuance endpoints for AR)
 * so valid medical accounts are never blocked by stale client state.
 */
fun requiresMissingLicenseClientBlock(eligibility: DoctorEligibility?): Boolean =
    eligibility != null &&
        !eligibility.isEligible &&
        (eligibility.doctorLicense.isNullOrBlank() || isPendingPlaceholderLicense(eligibility.doctorLicense))

/**
 * Resolves regulatory copy strictly from the doctor's or clinical document's
 * persisted jurisdiction (`care_country`, `license_type`, `uf_brazil`, or license prefix).
 * Never derives legal/regulatory references from the Android device locale.
 */
fun resolveRegulatoryJurisdiction(
    countryCode: String? = null,
    licenseType: String? = null,
    ufBrazil: String? = null,
    doctorLicense: String? = null,
): RegulatoryJurisdiction {
    val cleanCountry = countryCode?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
    val cleanLicenseType = licenseType?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
    val cleanLicense = doctorLicense?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }

    // Persisted care_country is authoritative so pending Brazilian accounts with
    // placeholder licenses (e.g. "MN PENDING-...") stay on the BR regulatory rail.
    if (cleanCountry == "BR") return RegulatoryJurisdiction.BR
    if (cleanCountry == "AR") return RegulatoryJurisdiction.AR

    val fromPolicy = if (cleanLicenseType != null) {
        when (cleanLicenseType) {
            "CRM" -> "BR"
            "MN", "MP" -> "AR"
            else -> InCallDocumentPolicy.doctorCountry(cleanLicenseType, cleanCountry, ufBrazil)
        }
    } else {
        null
    }

    return when (fromPolicy) {
        "AR" -> RegulatoryJurisdiction.AR
        "BR" -> RegulatoryJurisdiction.BR
        else -> when {
            cleanLicense?.startsWith("CRM") == true -> RegulatoryJurisdiction.BR
            cleanLicense?.startsWith("MN") == true || cleanLicense?.startsWith("MP") == true ->
                RegulatoryJurisdiction.AR
            else -> RegulatoryJurisdiction.GENERIC
        }
    }
}

object RegulatoryJurisdictionCopy {

    @StringRes
    fun signatureDocumentLabelRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_signature_label_document_ar
        RegulatoryJurisdiction.BR -> R.string.reg_signature_label_document_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_signature_label_document_generic
    }

    @StringRes
    fun signatureLicenseLabelRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_signature_label_license_ar
        RegulatoryJurisdiction.BR -> R.string.reg_signature_label_license_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_signature_label_license_generic
    }

    @StringRes
    fun signatureInvalidLicenseErrorRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_signature_error_invalid_license_ar
        RegulatoryJurisdiction.BR -> R.string.reg_signature_error_invalid_license_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_signature_error_invalid_license_generic
    }

    @StringRes
    fun certificatePendingTitleRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_pending_title_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_pending_title_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_pending_title_generic
    }

    @StringRes
    fun certificateLicenseActiveRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_license_active_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_license_active_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_license_active_generic
    }

    @StringRes
    fun prescriptionLicenseInfoRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_rx_license_info_ar
        RegulatoryJurisdiction.BR -> R.string.reg_rx_license_info_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_rx_license_info_generic
    }

    @StringRes
    fun signatureVerifyButtonRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_signature_button_verify_ar
        RegulatoryJurisdiction.BR -> R.string.reg_signature_button_verify_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_signature_button_verify_generic
    }

    @StringRes
    fun signatureVerifiedStatusRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_signature_verified_ar
        RegulatoryJurisdiction.BR -> R.string.reg_signature_verified_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_signature_verified_generic
    }

    @StringRes
    fun signatureMustValidateErrorRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_signature_must_validate_ar
        RegulatoryJurisdiction.BR -> R.string.reg_signature_must_validate_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_signature_must_validate_generic
    }

    @StringRes
    fun certificateWorkLeaveLabelRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_work_leave_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_work_leave_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_work_leave_generic
    }

    @StringRes
    fun certificateDiagnosisReservedRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_diagnosis_reserved_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_diagnosis_reserved_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_diagnosis_reserved_generic
    }

    @StringRes
    fun certificateHideDiagnosisSubtitleRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_hide_diagnosis_subtitle_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_hide_diagnosis_subtitle_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_hide_diagnosis_subtitle_generic
    }

    @StringRes
    fun certificateLicenseRequiredRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_license_required_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_license_required_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_license_required_generic
    }

    @StringRes
    fun prescriptionCreateSubtitleRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_rx_create_subtitle_ar
        RegulatoryJurisdiction.BR -> R.string.reg_rx_create_subtitle_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_rx_create_subtitle_generic
    }

    @StringRes
    fun prescriptionEligibleTitleRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_rx_eligible_title_ar
        RegulatoryJurisdiction.BR -> R.string.reg_rx_eligible_title_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_rx_eligible_title_generic
    }

    @StringRes
    fun prescriptionFallbackReasonRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_rx_fallback_reason_ar
        RegulatoryJurisdiction.BR -> R.string.reg_rx_fallback_reason_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_rx_fallback_reason_generic
    }

    @StringRes
    fun prescriptionOfficialValidationRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_rx_official_validation_ar
        RegulatoryJurisdiction.BR -> R.string.reg_rx_official_validation_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_rx_official_validation_generic
    }

    @StringRes
    fun certificateLicenseVerifiedRes(jurisdiction: RegulatoryJurisdiction): Int = when (jurisdiction) {
        RegulatoryJurisdiction.AR -> R.string.reg_cert_license_verified_ar
        RegulatoryJurisdiction.BR -> R.string.reg_cert_license_verified_br
        RegulatoryJurisdiction.GENERIC -> R.string.reg_cert_license_verified_generic
    }
}
