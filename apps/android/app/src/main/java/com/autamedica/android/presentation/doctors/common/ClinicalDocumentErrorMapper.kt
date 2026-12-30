package com.autamedica.android.presentation.doctors.common

import androidx.annotation.StringRes
import com.autamedica.android.R
import com.autamedica.android.data.remote.EdgeFunctionException
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

enum class ClinicalErrorAction {
    NONE,
    ACTIVATE_CERTIFICATE,
    CONFIGURE_PASSKEY,
    REVIEW_PATIENT,
    RETRY,
}

data class MappedClinicalError(
    @StringRes val messageResId: Int,
    val action: ClinicalErrorAction = ClinicalErrorAction.NONE,
    val isKnownCategory: Boolean = true,
)

private val jsonParser = Json { ignoreUnknownKeys = true }

private fun extractErrorCodeAndMessage(error: Throwable?): Pair<String?, String?> {
    if (error == null) return null to null
    val edgeCode = (error as? EdgeFunctionException)?.errorCode
    val rawMessage = error.message?.trim()
    val parsedJson = rawMessage
        ?.takeIf { it.startsWith("{") }
        ?.let { runCatching { jsonParser.parseToJsonElement(it) as? JsonObject }.getOrNull() }
    val jsonCode = parsedJson?.get("code")?.jsonPrimitive?.contentOrNull
    val jsonMsg = parsedJson?.get("message")?.jsonPrimitive?.contentOrNull
        ?: parsedJson?.get("error")?.jsonPrimitive?.contentOrNull
    return (edgeCode ?: jsonCode) to (jsonMsg ?: rawMessage)
}

// A legacy issuer response must never direct a prescription to passkey setup.
private fun mapTwoFactorError(isOrder: Boolean): MappedClinicalError =
    if (isOrder) {
        MappedClinicalError(R.string.clinical_err_passkey_required, ClinicalErrorAction.CONFIGURE_PASSKEY)
    } else {
        MappedClinicalError(R.string.clinical_err_rx_issue_failed, ClinicalErrorAction.RETRY)
    }

internal fun mapClinicalDocumentError(
    error: Throwable?,
    isOrder: Boolean,
): MappedClinicalError {
    val isNetworkException = error is UnknownHostException ||
        error is SocketTimeoutException ||
        error is ConnectException ||
        error?.cause is UnknownHostException ||
        error?.cause is SocketTimeoutException
    if (isNetworkException) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_network,
            action = ClinicalErrorAction.RETRY,
        )
    }

    if (error is IssuanceTwoFactorRequiredException) {
        return mapTwoFactorError(isOrder)
    }

    val (code, message) = extractErrorCodeAndMessage(error)
    val mapped = mapClinicalDocumentRawError(
        rawMessage = message ?: error?.message,
        errorCode = code,
        isOrder = isOrder,
    )
    val hadStructuredPayload = error is EdgeFunctionException || rawLooksLikeJson(error?.message)
    return if (hadStructuredPayload && !mapped.isKnownCategory) {
        mapped.copy(isKnownCategory = true)
    } else {
        mapped
    }
}

internal fun mapClinicalDocumentRawError(
    rawMessage: String?,
    errorCode: String? = null,
    isOrder: Boolean,
): MappedClinicalError {
    val raw = rawMessage?.trim().orEmpty()
    val parsedJson = raw
        .takeIf { it.startsWith("{") }
        ?.let { runCatching { jsonParser.parseToJsonElement(it) as? JsonObject }.getOrNull() }
    val resolvedCode = (errorCode ?: parsedJson?.get("code")?.jsonPrimitive?.contentOrNull)
        ?.trim()
        ?.uppercase()
        .orEmpty()
    val resolvedMsg = (
        parsedJson?.get("message")?.jsonPrimitive?.contentOrNull
            ?: parsedJson?.get("error")?.jsonPrimitive?.contentOrNull
            ?: raw
        ).lowercase()

    if (
        resolvedCode == "MFA_REQUIRED" ||
        resolvedCode == "ISSUER_PASSKEY_REQUIRED" ||
        listOf("llave de acceso", "chave de acesso", "/auth/2fa", "passkey").any { it in resolvedMsg }
    ) {
        return mapTwoFactorError(isOrder)
    }

    if (
        resolvedCode == "MISSING_DOCTOR_SIGNATURE" ||
        resolvedCode == "DOCTOR_SIGNATURE_ASSET_UNAVAILABLE"
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_missing_signature,
            action = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
        )
    }

    if (
        resolvedCode == "MISSING_DOCTOR_STAMP" ||
        resolvedCode == "DOCTOR_STAMP_ASSET_UNAVAILABLE"
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_missing_stamp,
            action = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
        )
    }

    if (resolvedCode == "MISSING_PROFESSIONAL_ADDRESS") {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_missing_prof_address,
            action = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
        )
    }

    if (
        resolvedCode in setOf(
            "REFEPS_REQUIRED",
            "MISSING_REFEPS_ID",
            "INVALID_DEMO_REFEPS",
            "SSS_VALIDATION_REQUIRED",
            "OFFICIAL_LICENSE_VERIFICATION_REQUIRED",
            "REFEPS_LICENSE_IRREGULAR",
            "PRESCRIBER_VALIDATION_REQUIRED",
        )
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_refeps_or_license,
            action = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
        )
    }

    if (
        resolvedCode == "FARMALINK_PENDING_RECONCILIATION" ||
        resolvedCode == "FARMALINK_IDEMPOTENCY_UNAVAILABLE" ||
        "pendiente de conciliación con farmalink" in resolvedMsg
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_farmalink_pending_reconciliation,
            action = ClinicalErrorAction.NONE,
        )
    }

    if (
        resolvedCode == "FARMALINK_MISSING_CONFIG" ||
        resolvedCode == "FARMALINK_GOVERNANCE_DISABLED"
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_farmalink_credentials_pending,
            action = ClinicalErrorAction.RETRY,
        )
    }

    if (
        resolvedCode == "FARMALINK_MAPPING_FAILED" ||
        resolvedCode == "FARMALINK_REJECTED" ||
        resolvedCode == "FARMALINK_REGISTRATION_FAILED"
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_farmalink_rejected_or_mapping,
            action = ClinicalErrorAction.RETRY,
        )
    }

    if (
        resolvedCode == "MEMED_MOBILE_DISABLED" ||
        "memed_mobile_disabled" in resolvedMsg ||
        "emissor digital indisponível" in resolvedMsg ||
        "emisor digital no disponible" in resolvedMsg
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_digital_issuer_unavailable,
            action = ClinicalErrorAction.RETRY,
        )
    }

    if (
        resolvedCode in setOf(
            "CFM_LICENSE_NOT_VERIFIED",
            "DIGITAL_SIGNATURE_REQUIRED",
            "DIGITAL_SIGNATURE_FAILED",
            "CERTIFICATE_EXPIRED",
            "CERTIFICATE_INACTIVE",
            "DOCTOR_NOT_ELIGIBLE",
            "DOCTOR_REQUIRED",
            "PILOT_DOCTOR_REQUIRED",
            "DOCTOR_CREDENTIALS_REQUIRED",
            "DOCTOR_COUNTRY_MISMATCH",
            "ARGENTINE_LICENSE_REQUIRED",
            "CRM_UF_REQUIRED",
            "BR_DOCTOR_CPF_REQUIRED",
            "BR_CFM_LICENSE_REQUIRED",
        ) ||
        listOf(
            "digital_signature_required",
            "certificado",
            "certificate",
            "matrícula",
            "matricula",
            "crm/cfm",
            "habilitación",
            "habilitação",
            "firma digital",
            "assinatura digital",
        ).any { it in resolvedMsg }
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_certificate_inactive,
            action = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
        )
    }

    if (
        resolvedCode in setOf(
            "MISSING_PATIENT_IDENTIFICATION",
            "MISSING_PATIENT_ADDRESS",
            "BR_PATIENT_CPF_REQUIRED",
            "PATIENT_IDENTITY_CONSENT_REQUIRED",
        )
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_patient_data_missing,
            action = ClinicalErrorAction.REVIEW_PATIENT,
        )
    }

    if (
        resolvedCode in setOf(
            "CARE_COUNTRY_MISMATCH",
            "PATIENT_COUNTRY_MISMATCH",
            "PATIENT_COUNTRY_REQUIRED_OR_MISMATCHED",
            "CARE_COUNTRY_REQUIRED",
            "PATIENT_IDENTITY_INCOMPLETE",
            "PATIENT_ACCOUNT_INACTIVE",
            "BRAZIL_PATIENT_CONSENT_REQUIRED",
            "DOCTOR_PATIENT_ACCESS_REQUIRED",
        ) ||
        listOf(
            "care_country",
            "país de atención",
            "país do paciente",
            "país clínico",
            "mismo país",
            "mesmo país",
            "lgpd",
            "cpf",
        ).any { it in resolvedMsg }
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_patient_country_or_profile,
            action = ClinicalErrorAction.REVIEW_PATIENT,
        )
    }

    if (
        listOf(
            "timeout",
            "unable to resolve host",
            "failed to connect",
            "network",
            "conexión",
            "conexão",
            "econnrefused",
        ).any { it in resolvedMsg }
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_network,
            action = ClinicalErrorAction.RETRY,
        )
    }

    if (
        resolvedCode == "VALIDATION_ERROR" ||
        listOf("validation", "obligatorio", "obrigatório").any { it in resolvedMsg }
    ) {
        return MappedClinicalError(
            messageResId = R.string.clinical_err_validation,
            action = ClinicalErrorAction.NONE,
        )
    }

    return MappedClinicalError(
        messageResId = if (isOrder) {
            R.string.clinical_err_order_issue_failed
        } else {
            R.string.clinical_err_rx_issue_failed
        },
        action = ClinicalErrorAction.RETRY,
        isKnownCategory = rawLooksLikeJson(raw),
    )
}

fun rawLooksLikeJson(text: String?): Boolean {
    val trimmed = text?.trim().orEmpty()
    if (trimmed.isEmpty()) return false
    return (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
        trimmed.contains("\"code\":") ||
        trimmed.contains("\"error\":")
}

object PrescriptionErrorMapper {
    fun map(error: Throwable?): MappedClinicalError =
        mapClinicalDocumentError(error = error, isOrder = false)

    fun mapRaw(rawMessage: String?, errorCode: String? = null): MappedClinicalError =
        mapClinicalDocumentRawError(rawMessage = rawMessage, errorCode = errorCode, isOrder = false)
}

object OrderErrorMapper {
    fun map(error: Throwable?): MappedClinicalError =
        mapClinicalDocumentError(error = error, isOrder = true)

    fun mapRaw(rawMessage: String?, errorCode: String? = null): MappedClinicalError =
        mapClinicalDocumentRawError(rawMessage = rawMessage, errorCode = errorCode, isOrder = true)
}
