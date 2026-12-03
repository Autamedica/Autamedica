package com.autamedica.android.domain.model

/**
 * UX defence-in-depth. All fields are sourced from the authenticated
 * patient row, NEVER the device locale, a free-text DNI, or user_metadata.
 * Backend independently enforces patient ownership before querying RENAPER.
 */
enum class RenaperBlockReason {
    NOT_ARGENTINA,
    MISSING_DNI,
    MISSING_REGISTERED_SEX,
    SEX_MISMATCH,
}

object RenaperLookupPolicy {
    fun normalizeArgentineDniInput(raw: String?): String? {
        val value = raw?.trim().orEmpty()
        // Allow common DNI display punctuation without accepting letters.
        if (value.isBlank() || value.any { !it.isDigit() && it !in ".- " }) return null
        return value.filter(Char::isDigit).takeIf { it.length in 6..12 }
    }

    fun registeredArgentineDni(patient: PatientProfileSnapshot?): String? {
        if (patient?.careCountry != "AR") return null
        return normalizeArgentineDniInput(patient.dni)
    }

    fun registeredSex(patient: PatientProfileSnapshot?): RenaperSexId? {
        return when (patient?.gender?.trim()?.lowercase()) {
            "female", "f", "femenino", "feminino" -> RenaperSexId.FEMALE
            "male", "m", "masculino" -> RenaperSexId.MALE
            "other", "x", "otro", "outro" -> RenaperSexId.OTHER
            else -> null
        }
    }

    fun toDatabaseGender(sex: RenaperSexId): String = when (sex) {
        RenaperSexId.FEMALE -> "female"
        RenaperSexId.MALE -> "male"
        RenaperSexId.OTHER -> "other"
    }

    fun isIdentityLocked(patient: PatientProfileSnapshot?): Boolean =
        patient?.identityStatus == "verified_renaper"

    fun sexMatchesPatient(patient: PatientProfileSnapshot?, sex: RenaperSexId): Boolean =
        registeredSex(patient) == sex

    fun blockReason(
        patient: PatientProfileSnapshot?,
        selectedSex: RenaperSexId?,
    ): RenaperBlockReason? {
        if (patient?.careCountry != "AR") return RenaperBlockReason.NOT_ARGENTINA
        if (registeredArgentineDni(patient) == null) return RenaperBlockReason.MISSING_DNI
        val savedSex = registeredSex(patient) ?: return RenaperBlockReason.MISSING_REGISTERED_SEX
        if (selectedSex != null && savedSex != selectedSex) return RenaperBlockReason.SEX_MISMATCH
        return null
    }

    fun canQuery(patient: PatientProfileSnapshot?, sex: RenaperSexId): Boolean =
        registeredArgentineDni(patient) != null && sexMatchesPatient(patient, sex)

    /** UI-only masking; never send masked characters to the official service. */
    fun maskedDni(patient: PatientProfileSnapshot?): String? =
        registeredArgentineDni(patient)?.let { "***" + it.takeLast(3) }
}
