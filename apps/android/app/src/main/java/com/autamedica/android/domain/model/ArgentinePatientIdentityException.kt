package com.autamedica.android.domain.model

enum class ArgentinePatientIdentityReason(val code: String) {
    DUPLICATE_DNI("patients_dni_key_duplicate"),
    IDENTITY_LOCKED("verified_patient_identity_locked"),
    INVALID_DNI("invalid_argentine_dni"),
    INVALID_GENDER("invalid_patient_gender"),
    CARE_COUNTRY_REQUIRED("argentina_care_country_required"),
}

/**
 * Expected domain outcome when validating or persisting a patient's Argentine
 * civil identity (DNI / registered sex).
 *
 * Extends [IllegalStateException] for compatibility with generic callers while
 * never wrapping raw database error payloads (such as `Key (dni)=(...)`) so
 * callers and telemetry sinks cannot leak patient PII or emit Sentry errors
 * for expected duplicate or locked identity rejections.
 */
class ArgentinePatientIdentityException(
    val reason: ArgentinePatientIdentityReason,
) : IllegalStateException(reason.code)
