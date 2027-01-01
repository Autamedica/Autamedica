package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.R
import com.autamedica.android.data.remote.EdgeFunctionException
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class PrescriptionInlineIdentityPolicyTest {

    @Test
    fun `resolves missing doctor professional address inline`() {
        val prompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(422, "missing_professional_address", "missing address"),
        )
        assertThat(prompt).isNotNull()
        assertThat(prompt!!.target).isEqualTo("doctor")
        assertThat(prompt.fieldKey).isEqualTo("professional_address")
        assertThat(prompt.labelResId).isEqualTo(R.string.rx_inline_field_doctor_address_label)
    }

    @Test
    fun `resolves missing patient identification inline`() {
        val prompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(422, "missing_patient_identification", "missing id"),
        )
        assertThat(prompt).isNotNull()
        assertThat(prompt!!.target).isEqualTo("patient")
        assertThat(prompt.fieldKey).isEqualTo("dni")
        assertThat(prompt.isNumeric).isTrue()
    }

    @Test
    fun `resolves Farmalink mapping missing fields for patient and doctor inline`() {
        val patientBirth = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(
                400,
                "farmalink_mapping_failed",
                "Faltan datos requeridos para Farmalink (affiliate.birthDate).",
            ),
        )
        assertThat(patientBirth?.target).isEqualTo("patient")
        assertThat(patientBirth?.fieldKey).isEqualTo("birth_date")

        val patientCuil = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(
                400,
                "farmalink_mapping_failed",
                "Faltan datos requeridos para Farmalink (affiliate.cuil).",
            ),
        )
        assertThat(patientCuil?.target).isEqualTo("patient")
        assertThat(patientCuil?.fieldKey).isEqualTo("cuil")

        val doctorBirth = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(
                400,
                "farmalink_mapping_failed",
                "Faltan datos requeridos para Farmalink (prescriber.birthDate).",
            ),
        )
        assertThat(doctorBirth?.target).isEqualTo("doctor")
        assertThat(doctorBirth?.fieldKey).isEqualTo("birth_date")
    }

    @Test
    fun `resolves Farmalink sex and document type for doctor and patient inline`() {
        fun farmalink(field: String) = EdgeFunctionException(
            400,
            "farmalink_mapping_failed",
            "Faltan datos requeridos para Farmalink ($field).",
        )

        val doctorSex = PrescriptionInlineIdentityPolicy.resolve(farmalink("prescriber.sex"))
        assertThat(doctorSex?.target).isEqualTo("doctor")
        assertThat(doctorSex?.fieldKey).isEqualTo("sex")

        val patientSex = PrescriptionInlineIdentityPolicy.resolve(farmalink("affiliate.sex"))
        assertThat(patientSex?.target).isEqualTo("patient")
        assertThat(patientSex?.fieldKey).isEqualTo("sex")

        val doctorDocType = PrescriptionInlineIdentityPolicy.resolve(farmalink("prescriber.documentType"))
        assertThat(doctorDocType?.target).isEqualTo("doctor")
        assertThat(doctorDocType?.fieldKey).isEqualTo("document_type")

        val patientDocType = PrescriptionInlineIdentityPolicy.resolve(farmalink("affiliate.documentType"))
        assertThat(patientDocType?.target).isEqualTo("patient")
        assertThat(patientDocType?.fieldKey).isEqualTo("document_type")
    }

    @Test
    fun `normalizes sex and document type inline values`() {
        val sexPrompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(400, "farmalink_mapping_failed", "Faltan datos (prescriber.sex)."),
        )!!
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(sexPrompt, " femenino ")).isEqualTo("F")
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(sexPrompt, "m")).isEqualTo("M")
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(sexPrompt, "zzz")).isNull()

        val docPrompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(400, "farmalink_mapping_failed", "Faltan datos (prescriber.documentType)."),
        )!!
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(docPrompt, "dni")).isEqualTo("DNI")
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(docPrompt, "Pasaporte")).isEqualTo("PAS")
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(docPrompt, "carnet")).isNull()
    }

    @Test
    fun `never prompts for missing patient address as a blocking gate`() {
        val prompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(422, "missing_patient_address", "missing patient address"),
        )
        assertThat(prompt).isNull()
    }

    @Test
    fun `validates and normalizes inline identity values`() {
        val dniPrompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(422, "missing_patient_identification", "missing"),
        )!!
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(dniPrompt, "30.123.456"))
            .isEqualTo("30123456")
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(dniPrompt, "123")).isNull()

        val addressPrompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(422, "missing_professional_address", "missing"),
        )!!
        assertThat(
            PrescriptionInlineIdentityPolicy.normalizeAndValidate(addressPrompt, "  Av. Santa Fe 1500, CABA  "),
        ).isEqualTo("Av. Santa Fe 1500, CABA")
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(addressPrompt, "abc")).isNull()

        val refepsPrompt = PrescriptionInlineIdentityPolicy.resolve(
            EdgeFunctionException(422, "missing_refeps_id", "missing"),
        )!!
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(refepsPrompt, "DEMO-REFEPS-123456"))
            .isNull()
        assertThat(PrescriptionInlineIdentityPolicy.normalizeAndValidate(refepsPrompt, "54122333444"))
            .isEqualTo("54122333444")
    }
}
