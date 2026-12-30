package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.R
import com.autamedica.android.data.remote.EdgeFunctionException
import com.autamedica.android.domain.model.IssuanceTwoFactorReason
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.net.SocketTimeoutException

class ClinicalDocumentErrorMapperTest {

    @Test
    fun `prescription mapper translates MEMED_MOBILE_DISABLED json without leaking raw json`() {
        val raw = """{"code":"MEMED_MOBILE_DISABLED","message":"Memed mobile disabled"}"""
        val mapped = PrescriptionErrorMapper.map(IllegalStateException(raw))

        assertThat(mapped.messageResId).isEqualTo(R.string.clinical_err_digital_issuer_unavailable)
        assertThat(mapped.action).isEqualTo(ClinicalErrorAction.RETRY)
        assertThat(mapped.isKnownCategory).isTrue()
        assertThat(rawLooksLikeJson(raw)).isTrue()
    }

    @Test
    fun `prescription mapper translates EdgeFunctionException certificate inactive to activate action`() {
        val err = EdgeFunctionException(
            statusCode = 403,
            errorCode = "CFM_LICENSE_NOT_VERIFIED",
            message = "Matrícula CFM inactiva o vencida",
        )
        val mapped = PrescriptionErrorMapper.map(err)

        assertThat(mapped.messageResId).isEqualTo(R.string.clinical_err_certificate_inactive)
        assertThat(mapped.action).isEqualTo(ClinicalErrorAction.ACTIVATE_CERTIFICATE)
        assertThat(mapped.isKnownCategory).isTrue()
    }

    @Test
    fun `order mapper translates care_country mismatch to review patient action`() {
        val err = EdgeFunctionException(
            statusCode = 422,
            errorCode = "CARE_COUNTRY_MISMATCH",
            message = "El país clínico del paciente no coincide",
        )
        val mapped = OrderErrorMapper.map(err)

        assertThat(mapped.messageResId).isEqualTo(R.string.clinical_err_patient_country_or_profile)
        assertThat(mapped.action).isEqualTo(ClinicalErrorAction.REVIEW_PATIENT)
        assertThat(mapped.isKnownCategory).isTrue()
    }

    @Test
    fun `order mapper translates network timeouts cleanly`() {
        val mapped = OrderErrorMapper.map(SocketTimeoutException("timeout"))

        assertThat(mapped.messageResId).isEqualTo(R.string.clinical_err_network)
        assertThat(mapped.action).isEqualTo(ClinicalErrorAction.RETRY)
        assertThat(mapped.isKnownCategory).isTrue()
    }

    @Test
    fun `order mapper catches unknown raw json without exposing braces`() {
        val mapped = OrderErrorMapper.map(IllegalStateException("""{"code":"INTERNAL_500","error":"boom"}"""))

        assertThat(mapped.messageResId).isEqualTo(R.string.clinical_err_order_issue_failed)
        assertThat(mapped.action).isEqualTo(ClinicalErrorAction.RETRY)
        assertThat(mapped.isKnownCategory).isTrue()
    }

    @Test
    fun `order mapper preserves clean non-json domain message as custom detail`() {
        val mapped = OrderErrorMapper.map(IllegalStateException("El profesional no tiene vínculo clínico activo con este paciente."))

        assertThat(mapped.isKnownCategory).isFalse()
        assertThat(mapped.action).isEqualTo(ClinicalErrorAction.RETRY)
    }

    @Test
    fun `only orders offer passkey setup for legacy second factor errors`() {
        val errors = listOf(
            IssuanceTwoFactorRequiredException(
                reason = IssuanceTwoFactorReason.NOT_ENROLLED,
                message = "Activa tu llave de acceso",
            ),
            EdgeFunctionException(403, "MFA_REQUIRED", "2FA required"),
            EdgeFunctionException(403, "ISSUER_PASSKEY_REQUIRED", "passkey"),
            IllegalStateException("Confirme sua chave de acesso"),
        )
        for (error in errors) {
            val rx = PrescriptionErrorMapper.map(error)
            assertThat(rx.messageResId).isEqualTo(R.string.clinical_err_rx_issue_failed)
            assertThat(rx.action).isEqualTo(ClinicalErrorAction.RETRY)
            assertThat(rx.isKnownCategory).isTrue()

            val order = OrderErrorMapper.map(error)
            assertThat(order.messageResId).isEqualTo(R.string.clinical_err_passkey_required)
            assertThat(order.action).isEqualTo(ClinicalErrorAction.CONFIGURE_PASSKEY)
        }
    }

    @Test
    fun `prescription mapper maps prescriber assets patient missing and Farmalink states to exact actionable steps`() {
        val missingSig = PrescriptionErrorMapper.map(
            EdgeFunctionException(422, "missing_doctor_signature", "missing signature"),
        )
        assertThat(missingSig.messageResId).isEqualTo(R.string.clinical_err_missing_signature)
        assertThat(missingSig.action).isEqualTo(ClinicalErrorAction.ACTIVATE_CERTIFICATE)

        val missingStamp = PrescriptionErrorMapper.map(
            EdgeFunctionException(422, "missing_doctor_stamp", "missing stamp"),
        )
        assertThat(missingStamp.messageResId).isEqualTo(R.string.clinical_err_missing_stamp)
        assertThat(missingStamp.action).isEqualTo(ClinicalErrorAction.ACTIVATE_CERTIFICATE)

        val missingAddress = PrescriptionErrorMapper.map(
            EdgeFunctionException(422, "missing_professional_address", "missing address"),
        )
        assertThat(missingAddress.messageResId).isEqualTo(R.string.clinical_err_missing_prof_address)
        assertThat(missingAddress.action).isEqualTo(ClinicalErrorAction.ACTIVATE_CERTIFICATE)

        val refeps = PrescriptionErrorMapper.map(
            EdgeFunctionException(403, "REFEPS_REQUIRED", "refeps"),
        )
        assertThat(refeps.messageResId).isEqualTo(R.string.clinical_err_refeps_or_license)
        assertThat(refeps.action).isEqualTo(ClinicalErrorAction.ACTIVATE_CERTIFICATE)

        val missingPatientId = PrescriptionErrorMapper.map(
            EdgeFunctionException(422, "missing_patient_identification", "missing id"),
        )
        assertThat(missingPatientId.messageResId).isEqualTo(R.string.clinical_err_patient_data_missing)
        assertThat(missingPatientId.action).isEqualTo(ClinicalErrorAction.REVIEW_PATIENT)

        val pendingReconcile = PrescriptionErrorMapper.map(
            EdgeFunctionException(409, "farmalink_pending_reconciliation", "pending"),
        )
        assertThat(pendingReconcile.messageResId).isEqualTo(R.string.clinical_err_farmalink_pending_reconciliation)
        assertThat(pendingReconcile.action).isEqualTo(ClinicalErrorAction.NONE)

        val missingConfig = PrescriptionErrorMapper.map(
            EdgeFunctionException(503, "farmalink_missing_config", "missing config"),
        )
        assertThat(missingConfig.messageResId).isEqualTo(R.string.clinical_err_farmalink_credentials_pending)
        assertThat(missingConfig.action).isEqualTo(ClinicalErrorAction.RETRY)
    }
}

@RunWith(RobolectricTestRunner::class)
class ClinicalDocumentErrorResourcesTest {

    @Test
    @Config(sdk = [35], qualifiers = "pt-rBR")
    fun `pt-BR resources provide white-label localized error copy and Portuguese imaging suggestions`() {
        val ctx = RuntimeEnvironment.getApplication()
        val issuerUnavailable = ctx.getString(R.string.clinical_err_digital_issuer_unavailable)
        val certInactive = ctx.getString(R.string.clinical_err_certificate_inactive)
        val countryMismatch = ctx.getString(R.string.clinical_err_patient_country_or_profile)
        val orderFailed = ctx.getString(R.string.clinical_err_order_issue_failed)
        val imaging = ctx.resources.getStringArray(R.array.order_suggestions_imaging).toList()

        assertThat(issuerUnavailable).doesNotContain("{")
        assertThat(issuerUnavailable.lowercase()).doesNotContain("memed")
        assertThat(certInactive).contains("certificado")
        assertThat(countryMismatch).contains("país")
        assertThat(orderFailed).contains("pedido médico")
        assertThat(imaging).contains("Ultrassonografia abdominal total")
        assertThat(imaging).contains("Radiografia de tórax (PA e Perfil)")
    }

    @Test
    @Config(sdk = [35], qualifiers = "es")
    fun `es resources provide white-label localized error copy`() {
        val ctx = RuntimeEnvironment.getApplication()
        val issuerUnavailable = ctx.getString(R.string.clinical_err_digital_issuer_unavailable)
        val certInactive = ctx.getString(R.string.clinical_err_certificate_inactive)
        val countryMismatch = ctx.getString(R.string.clinical_err_patient_country_or_profile)
        val orderFailed = ctx.getString(R.string.clinical_err_order_issue_failed)

        assertThat(issuerUnavailable).doesNotContain("{")
        assertThat(issuerUnavailable.lowercase()).doesNotContain("memed")
        assertThat(certInactive).contains("certificado")
        assertThat(countryMismatch).contains("país")
        assertThat(orderFailed).contains("orden médica")
    }
}
