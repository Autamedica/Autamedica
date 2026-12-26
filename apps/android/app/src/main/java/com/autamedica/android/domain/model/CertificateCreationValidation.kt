package com.autamedica.android.domain.model

import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * Typed domain reason why a medical certificate creation request was rejected
 * before persistence/issuance.
 */
enum class CertificateValidationReason {
    PATIENT_REQUIRED,
    INVALID_START_DATE,
    DAYS_OUT_OF_RANGE,
    HOURS_OUT_OF_RANGE,
    CONFLICTING_REST_UNITS,
    HOURS_WITH_END_DATE,
    END_DATE_WITHOUT_DAYS,
    INCONSISTENT_END_DATE,
    DIAGNOSIS_REQUIRED,
    UNVERIFIED_COUNTRY,
    COUNTRY_MISMATCH,
}

/**
 * Expected domain validation rejection when creating a medical certificate.
 *
 * Extends [IllegalArgumentException] for compatibility with generic callers while
 * letting repositories and view models keep expected input/domain rejections out
 * of Sentry error captures.
 */
class CertificateValidationException(
    val reason: CertificateValidationReason,
    message: String,
    cause: Throwable? = null,
) : IllegalArgumentException(message, cause) {
    companion object {
        fun isDomainValidationError(error: Throwable?): Boolean {
            var current = error
            val visited = HashSet<Throwable>()
            while (current != null && visited.add(current)) {
                if (current is CertificateValidationException) return true
                current = current.cause
            }
            return false
        }
    }
}

/**
 * Validated and normalized medical certificate input ready for persistence.
 */
data class ValidatedCertificateRequest(
    val patientId: String,
    val startDate: String,
    val endDate: String?,
    val daysOfRest: Int,
    val restHours: Int,
    val diagnosis: String?,
    val observations: String?,
    val cid10Code: String?,
    val countryCode: String,
)

/**
 * Pure domain validator for medical certificate creation requests.
 * Rejects inconsistent or invalid clinical inputs with actionable domain errors
 * without fabricating clinical data.
 */
object CertificateCreationValidator {

    fun validate(request: CreateCertificateRequest): ValidatedCertificateRequest {
        val patientId = request.patientId.trim()
        if (patientId.isEmpty()) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.PATIENT_REQUIRED,
                message = "ID de paciente requerido",
            )
        }

        val rawStartDate = request.startDate.trim()
        val parsedStartDate = runCatching {
            LocalDate.parse(rawStartDate, DateTimeFormatter.ISO_LOCAL_DATE)
        }.getOrElse { cause ->
            throw CertificateValidationException(
                reason = CertificateValidationReason.INVALID_START_DATE,
                message = "Fecha de inicio inválida. Elegí Hoy o Ayer.",
                cause = cause,
            )
        }
        val normalizedStartDate = parsedStartDate.format(DateTimeFormatter.ISO_LOCAL_DATE)
        if (normalizedStartDate != rawStartDate) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.INVALID_START_DATE,
                message = "Fecha de inicio inválida. Elegí Hoy o Ayer.",
            )
        }

        if (request.daysOfRest !in 0..365) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.DAYS_OUT_OF_RANGE,
                message = "La duración del reposo debe estar entre 1 y 365 días.",
            )
        }

        if (request.restHours !in 0..8760) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.HOURS_OUT_OF_RANGE,
                message = "La duración del reposo en horas debe estar entre 1 y 8760 horas.",
            )
        }

        if (request.daysOfRest > 0 && request.restHours > 0) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.CONFLICTING_REST_UNITS,
                message = "La dispensa debe expresarse en días o en horas, no en ambas unidades.",
            )
        }

        val normalizedEndDate = request.endDate?.trim()?.takeIf { it.isNotEmpty() }

        if (request.restHours > 0 && normalizedEndDate != null) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.HOURS_WITH_END_DATE,
                message = "Una dispensa por horas no debe definir una fecha de reintegro por días.",
            )
        }

        if (request.daysOfRest == 0 && normalizedEndDate != null) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.END_DATE_WITHOUT_DAYS,
                message = "Elegí la duración del reposo en días o seleccioná Sin dispensa.",
            )
        }

        val expectedEndDate = InCallDocumentPolicy
            .inclusiveEndDate(parsedStartDate, request.daysOfRest)
            ?.format(DateTimeFormatter.ISO_LOCAL_DATE)

        if (normalizedEndDate != expectedEndDate) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.INCONSISTENT_END_DATE,
                message = "La fecha de reintegro no coincide con la fecha de inicio y la duración elegida. Volvé a elegir la duración o la fecha de inicio.",
            )
        }

        val normalizedDiagnosis = request.diagnosis?.trim()?.takeIf { it.isNotEmpty() }
        if ((request.daysOfRest > 0 || request.restHours > 0) && normalizedDiagnosis == null) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.DIAGNOSIS_REQUIRED,
                message = "El diagnóstico clínico es obligatorio para justificar la dispensa",
            )
        }

        return ValidatedCertificateRequest(
            patientId = patientId,
            startDate = normalizedStartDate,
            endDate = expectedEndDate,
            daysOfRest = request.daysOfRest,
            restHours = request.restHours,
            diagnosis = normalizedDiagnosis,
            observations = request.observations?.trim()?.takeIf { it.isNotEmpty() },
            cid10Code = request.cid10Code?.trim()?.takeIf { it.isNotEmpty() },
            countryCode = request.countryCode.trim().uppercase(),
        )
    }

    fun requireDoctorCountry(doctorCountry: String?): String {
        val normalized = doctorCountry?.trim()?.uppercase()
        if (normalized != "AR" && normalized != "BR") {
            throw CertificateValidationException(
                reason = CertificateValidationReason.UNVERIFIED_COUNTRY,
                message = "País y matrícula médica no verificados",
            )
        }
        return normalized
    }

    fun requireMatchingRequestCountry(requestCountry: String, doctorCountry: String) {
        val normalizedRequest = requestCountry.trim().uppercase()
        if (normalizedRequest.isNotEmpty() && normalizedRequest != doctorCountry) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.COUNTRY_MISMATCH,
                message = "El país del certificado no coincide con la matrícula médica",
            )
        }
    }

    fun requireMatchingPatientCountry(patientCountry: String?, doctorCountry: String) {
        val normalizedPatient = patientCountry?.trim()?.uppercase()
        if (normalizedPatient != doctorCountry) {
            throw CertificateValidationException(
                reason = CertificateValidationReason.COUNTRY_MISMATCH,
                message = if (doctorCountry.equals("BR", ignoreCase = true)) {
                    "O país clínico do paciente não está verificado ou não coincide com o do médico"
                } else {
                    "El país clínico del paciente no está verificado o no coincide con el médico"
                },
            )
        }
    }
}
