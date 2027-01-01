package com.autamedica.android.presentation.doctors.prescriptions

import androidx.annotation.StringRes
import com.autamedica.android.R
import com.autamedica.android.data.remote.EdgeFunctionException

data class PrescriptionInlineIdentityPrompt(
    val target: String,
    val fieldKey: String,
    @StringRes val labelResId: Int,
    @StringRes val placeholderResId: Int,
    val isNumeric: Boolean = false,
)

object PrescriptionInlineIdentityPolicy {

    private val isoDateRegex = Regex("""^\d{4}-\d{2}-\d{2}$""")
    private val refepsAllowedCharsRegex = Regex("""^[0-9\s-]+$""")

    /**
     * Resolves a single missing patient or doctor identity field that can be completed inline
     * inside the prescription screen and persisted to the corresponding profile.
     * Patient home address is never treated as a blocking gate.
     */
    fun resolve(error: Throwable?): PrescriptionInlineIdentityPrompt? {
        if (error == null) return null
        val code = (error as? EdgeFunctionException)?.errorCode?.trim()?.lowercase().orEmpty()
        val msg = error.message.orEmpty()

        return when (code) {
            "missing_patient_address" -> null
            "missing_professional_address" -> PrescriptionInlineIdentityPrompt(
                target = "doctor",
                fieldKey = "professional_address",
                labelResId = R.string.rx_inline_field_doctor_address_label,
                placeholderResId = R.string.rx_inline_field_doctor_address_placeholder,
            )
            "missing_patient_identification" -> PrescriptionInlineIdentityPrompt(
                target = "patient",
                fieldKey = "dni",
                labelResId = R.string.rx_inline_field_patient_dni_label,
                placeholderResId = R.string.rx_inline_field_patient_dni_placeholder,
                isNumeric = true,
            )
            "br_patient_cpf_required" -> PrescriptionInlineIdentityPrompt(
                target = "patient",
                fieldKey = "cpf",
                labelResId = R.string.rx_inline_field_patient_cpf_label,
                placeholderResId = R.string.rx_inline_field_cpf_placeholder,
                isNumeric = true,
            )
            "br_doctor_cpf_required" -> PrescriptionInlineIdentityPrompt(
                target = "doctor",
                fieldKey = "cpf",
                labelResId = R.string.rx_inline_field_doctor_cpf_label,
                placeholderResId = R.string.rx_inline_field_cpf_placeholder,
                isNumeric = true,
            )
            "missing_refeps_id", "invalid_demo_refeps", "refeps_required" -> PrescriptionInlineIdentityPrompt(
                target = "doctor",
                fieldKey = "refeps_id",
                labelResId = R.string.rx_inline_field_doctor_refeps_label,
                placeholderResId = R.string.rx_inline_field_doctor_refeps_placeholder,
                isNumeric = true,
            )
            "farmalink_mapping_failed" -> resolveFromFarmalinkMessage(msg)
            else -> null
        }
    }

    private fun resolveFromFarmalinkMessage(message: String): PrescriptionInlineIdentityPrompt? = when {
        "affiliate.birthDate" in message -> PrescriptionInlineIdentityPrompt(
            target = "patient",
            fieldKey = "birth_date",
            labelResId = R.string.rx_inline_field_patient_birth_date_label,
            placeholderResId = R.string.rx_inline_field_birth_date_placeholder,
        )
        "affiliate.cuil" in message -> PrescriptionInlineIdentityPrompt(
            target = "patient",
            fieldKey = "cuil",
            labelResId = R.string.rx_inline_field_patient_cuil_label,
            placeholderResId = R.string.rx_inline_field_cuil_placeholder,
            isNumeric = true,
        )
        "affiliate.documentNumber" in message -> PrescriptionInlineIdentityPrompt(
            target = "patient",
            fieldKey = "dni",
            labelResId = R.string.rx_inline_field_patient_dni_label,
            placeholderResId = R.string.rx_inline_field_patient_dni_placeholder,
            isNumeric = true,
        )
        "affiliate.fullName" in message || "affiliate.lastName" in message -> PrescriptionInlineIdentityPrompt(
            target = "patient",
            fieldKey = "full_name",
            labelResId = R.string.rx_inline_field_patient_full_name_label,
            placeholderResId = R.string.rx_inline_field_patient_full_name_placeholder,
        )
        "prescriber.address" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "professional_address",
            labelResId = R.string.rx_inline_field_doctor_address_label,
            placeholderResId = R.string.rx_inline_field_doctor_address_placeholder,
        )
        "prescriber.documentNumber" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "dni",
            labelResId = R.string.rx_inline_field_doctor_dni_label,
            placeholderResId = R.string.rx_inline_field_doctor_dni_placeholder,
            isNumeric = true,
        )
        "prescriber.cuil" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "cuil",
            labelResId = R.string.rx_inline_field_doctor_cuil_label,
            placeholderResId = R.string.rx_inline_field_cuil_placeholder,
            isNumeric = true,
        )
        "prescriber.birthDate" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "birth_date",
            labelResId = R.string.rx_inline_field_doctor_birth_date_label,
            placeholderResId = R.string.rx_inline_field_birth_date_placeholder,
        )
        "affiliate.sex" in message || "affiliate.gender" in message -> PrescriptionInlineIdentityPrompt(
            target = "patient",
            fieldKey = "sex",
            labelResId = R.string.rx_inline_field_patient_sex_label,
            placeholderResId = R.string.rx_inline_field_sex_placeholder,
        )
        "prescriber.sex" in message || "prescriber.gender" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "sex",
            labelResId = R.string.rx_inline_field_doctor_sex_label,
            placeholderResId = R.string.rx_inline_field_sex_placeholder,
        )
        "affiliate.documentType" in message -> PrescriptionInlineIdentityPrompt(
            target = "patient",
            fieldKey = "document_type",
            labelResId = R.string.rx_inline_field_patient_document_type_label,
            placeholderResId = R.string.rx_inline_field_document_type_placeholder,
        )
        "prescriber.documentType" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "document_type",
            labelResId = R.string.rx_inline_field_doctor_document_type_label,
            placeholderResId = R.string.rx_inline_field_document_type_placeholder,
        )
        "prescriber.refeps" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "refeps_id",
            labelResId = R.string.rx_inline_field_doctor_refeps_label,
            placeholderResId = R.string.rx_inline_field_doctor_refeps_placeholder,
            isNumeric = true,
        )
        "prescriber.license.especialidad" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "specialty",
            labelResId = R.string.rx_inline_field_doctor_specialty_label,
            placeholderResId = R.string.rx_inline_field_doctor_specialty_placeholder,
        )
        "prescriber.license.provincia" in message -> PrescriptionInlineIdentityPrompt(
            target = "doctor",
            fieldKey = "enrollment_jurisdiction",
            labelResId = R.string.rx_inline_field_doctor_province_label,
            placeholderResId = R.string.rx_inline_field_doctor_province_placeholder,
        )
        else -> null
    }

    private fun normalizeSex(value: String): String? = when (value.trim().lowercase()) {
        "m", "masculino", "male", "hombre", "varon", "varón" -> "M"
        "f", "femenino", "female", "mujer" -> "F"
        "x", "no binario", "no binarie", "otro" -> "X"
        else -> null
    }

    private fun normalizeDocumentType(value: String): String? = when (value.trim().uppercase().replace(".", "")) {
        "DNI" -> "DNI"
        "LE" -> "LE"
        "LC" -> "LC"
        "CI" -> "CI"
        "PAS", "PASAPORTE" -> "PAS"
        else -> null
    }

    fun normalizeAndValidate(
        prompt: PrescriptionInlineIdentityPrompt,
        rawValue: String,
    ): String? {
        val trimmed = rawValue.trim()
        if (trimmed.isEmpty()) return null
        return when (prompt.fieldKey) {
            "dni" -> trimmed.filter(Char::isDigit).takeIf { it.length in 7..8 }
            "cuil", "cpf" -> trimmed.filter(Char::isDigit).takeIf { it.length == 11 }
            "birth_date" -> trimmed.takeIf { isoDateRegex.matches(it) }
            "professional_address" -> trimmed.takeIf { it.length in 5..300 }
            "refeps_id" -> trimmed
                .takeIf { refepsAllowedCharsRegex.matches(it) }
                ?.filter(Char::isDigit)
                ?.takeIf { it.length in 4..20 }
            "full_name" -> trimmed.replace(Regex("""\s+"""), " ")
                .takeIf { it.length in 3..200 && it.split(" ").size >= 2 }
            "sex" -> normalizeSex(trimmed)
            "document_type" -> normalizeDocumentType(trimmed)
            "specialty" -> trimmed.takeIf { it.length in 2..120 }
            "enrollment_jurisdiction" -> trimmed.takeIf { it.length in 1..80 }
            else -> trimmed
        }
    }
}
