package com.autamedica.android.data.repository

import com.autamedica.android.presentation.doctors.components.canSubmitEventualPatientQuickForm
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class EventualPatientErrorParserTest {

    @Test
    fun `extracts NEED_MANUAL_NAME when backend wraps eventual_patient_name_invalid inside VALIDATION error`() {
        val rawBody = """
            {"success":false,"error":{"code":"VALIDATION","message":"eventual_patient_name_invalid"}}
        """.trimIndent()

        val error = parseEventualPatientApiError(rawBody = rawBody, isBrazilDocument = true)

        assertThat(error).isInstanceOf(IllegalArgumentException::class.java)
        assertThat(error.message).isEqualTo("NEED_MANUAL_NAME")
    }

    @Test
    fun `extracts NEED_MANUAL_NAME when backend reports eventual_patient_name_required`() {
        val rawBody = """
            {"error":"eventual_patient_name_required"}
        """.trimIndent()

        val error = parseEventualPatientApiError(rawBody = rawBody, isBrazilDocument = false)

        assertThat(error).isInstanceOf(IllegalArgumentException::class.java)
        assertThat(error.message).isEqualTo("NEED_MANUAL_NAME")
    }

    @Test
    fun `maps Brazilian CPF and contact validation errors in Portuguese without leaking DNI or VALIDATION`() {
        val cpfError = parseEventualPatientApiError(
            rawBody = """{"error":{"code":"VALIDATION","message":"eventual_patient_cpf_invalid"}}""",
            isBrazilDocument = true,
        )
        assertThat(cpfError.message).contains("CPF")
        assertThat(cpfError.message).doesNotContain("DNI")
        assertThat(cpfError.message).doesNotContain("VALIDATION")

        val contactError = parseEventualPatientApiError(
            rawBody = """{"error":{"code":"VALIDATION","message":"eventual_patient_contact_invalid"}}""",
            isBrazilDocument = true,
        )
        assertThat(contactError.message).contains("WhatsApp")
        assertThat(contactError.message).doesNotContain("+54")

        val fallbackBrError = parseEventualPatientApiError(
            rawBody = """{"error":{"code":"VALIDATION","message":"unexpected_detail"}}""",
            isBrazilDocument = true,
        )
        assertThat(fallbackBrError.message).contains("CPF")
        assertThat(fallbackBrError.message).doesNotContain("DNI")
        assertThat(fallbackBrError.message).doesNotContain("VALIDATION")
    }

    @Test
    fun `quick form requires full name in Brazil and preserves RENAPER flow in Argentina`() {
        assertThat(
            canSubmitEventualPatientQuickForm(
                dniInput = "529.982.247-25",
                contactInput = "+5551987654321",
                manualNameInput = "",
                isBrazil = true,
                isRegisteringDni = false,
            ),
        ).isFalse()

        assertThat(
            canSubmitEventualPatientQuickForm(
                dniInput = "529.982.247-25",
                contactInput = "+5551987654321",
                manualNameInput = "Maria Silva",
                isBrazil = true,
                isRegisteringDni = false,
            ),
        ).isTrue()

        assertThat(
            canSubmitEventualPatientQuickForm(
                dniInput = "32456789",
                contactInput = "+5491112345678",
                manualNameInput = "",
                isBrazil = false,
                isRegisteringDni = false,
            ),
        ).isTrue()

        assertThat(
            canSubmitEventualPatientQuickForm(
                dniInput = "32456789",
                contactInput = "+5491112345678",
                manualNameInput = "Juan Perez",
                isBrazil = false,
                isRegisteringDni = true,
            ),
        ).isFalse()
    }
}
