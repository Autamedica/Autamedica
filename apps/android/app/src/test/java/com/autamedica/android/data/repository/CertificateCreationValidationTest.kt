package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.CertificateCreationValidator
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.CertificateValidationException
import com.autamedica.android.domain.model.CertificateValidationReason
import com.autamedica.android.domain.model.CreateCertificateRequest
import com.autamedica.android.domain.model.IssuanceTwoFactorReason
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CancellationException
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException

class CertificateCreationValidationTest {

    private fun validDayRequest(
        patientId: String = "synthetic-patient-1",
        daysOfRest: Int = 5,
        restHours: Int = 0,
        startDate: String = "2026-12-24",
        endDate: String? = "2026-12-28",
        diagnosis: String? = "Lumbalgia aguda",
        observations: String? = "Reposo domiciliario",
        countryCode: String = "AR",
        cid10Code: String? = "M54.5",
    ) = CreateCertificateRequest(
        patientId = patientId,
        certificateType = CertificateType.REPOSO_LABORAL,
        daysOfRest = daysOfRest,
        restHours = restHours,
        startDate = startDate,
        endDate = endDate,
        diagnosis = diagnosis,
        observations = observations,
        countryCode = countryCode,
        cid10Code = cid10Code,
    )

    @Test
    fun validDayBasedRequestNormalizesWhitespaceAndPreservesInclusiveEndDate() {
        val validated = CertificateCreationValidator.validate(
            validDayRequest(
                patientId = "  synthetic-patient-1  ",
                startDate = " 2026-12-24 ",
                endDate = " 2026-12-28 ",
                diagnosis = "  Bronquitis aguda  ",
                observations = "  Control en 48h  ",
                countryCode = " ar ",
                cid10Code = " J20.9 ",
            ),
        )

        assertThat(validated.patientId).isEqualTo("synthetic-patient-1")
        assertThat(validated.startDate).isEqualTo("2026-12-24")
        assertThat(validated.endDate).isEqualTo("2026-12-28")
        assertThat(validated.daysOfRest).isEqualTo(5)
        assertThat(validated.restHours).isEqualTo(0)
        assertThat(validated.diagnosis).isEqualTo("Bronquitis aguda")
        assertThat(validated.observations).isEqualTo("Control en 48h")
        assertThat(validated.countryCode).isEqualTo("AR")
        assertThat(validated.cid10Code).isEqualTo("J20.9")
    }

    @Test
    fun validHourBasedRequestTreatsBlankEndDateAsNull() {
        val validated = CertificateCreationValidator.validate(
            validDayRequest(
                daysOfRest = 0,
                restHours = 6,
                endDate = "   ",
                diagnosis = "Control ambulatorio",
                observations = "   ",
            ),
        )

        assertThat(validated.daysOfRest).isEqualTo(0)
        assertThat(validated.restHours).isEqualTo(6)
        assertThat(validated.endDate).isNull()
        assertThat(validated.observations).isNull()
    }

    @Test
    fun validNoRestRequestAllowsNullOrBlankEndDateAndOptionalDiagnosis() {
        val validated = CertificateCreationValidator.validate(
            CreateCertificateRequest(
                patientId = "synthetic-patient-2",
                certificateType = CertificateType.CONSTANCIA_ATENCION,
                daysOfRest = 0,
                restHours = 0,
                startDate = "2026-12-25",
                endDate = "",
                diagnosis = null,
                countryCode = "AR",
            ),
        )

        assertThat(validated.daysOfRest).isEqualTo(0)
        assertThat(validated.restHours).isEqualTo(0)
        assertThat(validated.endDate).isNull()
        assertThat(validated.diagnosis).isNull()
    }

    @Test
    fun inconsistentEndDateThrowsDomainValidationExceptionInsteadOfRawError() {
        val wrongEndDate = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(
                validDayRequest(
                    startDate = "2026-12-24",
                    daysOfRest = 5,
                    endDate = "2026-12-29",
                ),
            )
        }
        assertThat(wrongEndDate.reason).isEqualTo(CertificateValidationReason.INCONSISTENT_END_DATE)
        assertThat(wrongEndDate.message).contains("fecha de reintegro")

        val missingEndDate = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(
                validDayRequest(
                    startDate = "2026-12-24",
                    daysOfRest = 2,
                    endDate = null,
                ),
            )
        }
        assertThat(missingEndDate.reason).isEqualTo(CertificateValidationReason.INCONSISTENT_END_DATE)
    }

    @Test
    fun invalidStartDatesFailWithClearDomainReason() {
        listOf("", "   ", "2026-99-99", "2026-02-30", "24/12/2026").forEach { badDate ->
            val ex = assertThrows(CertificateValidationException::class.java) {
                CertificateCreationValidator.validate(validDayRequest(startDate = badDate))
            }
            assertThat(ex.reason).isEqualTo(CertificateValidationReason.INVALID_START_DATE)
            assertThat(ex.message).contains("Fecha de inicio inválida")
        }
    }

    @Test
    fun invalidDurationAndMissingRequiredFieldsFailWithTypedDomainReasons() {
        val blankPatient = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(validDayRequest(patientId = "   "))
        }
        assertThat(blankPatient.reason).isEqualTo(CertificateValidationReason.PATIENT_REQUIRED)

        val negativeDays = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(validDayRequest(daysOfRest = -1))
        }
        assertThat(negativeDays.reason).isEqualTo(CertificateValidationReason.DAYS_OUT_OF_RANGE)

        val excessDays = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(validDayRequest(daysOfRest = 366))
        }
        assertThat(excessDays.reason).isEqualTo(CertificateValidationReason.DAYS_OUT_OF_RANGE)

        val excessHours = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(
                validDayRequest(daysOfRest = 0, restHours = 8761, endDate = null),
            )
        }
        assertThat(excessHours.reason).isEqualTo(CertificateValidationReason.HOURS_OUT_OF_RANGE)

        val bothUnits = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(validDayRequest(daysOfRest = 2, restHours = 4))
        }
        assertThat(bothUnits.reason).isEqualTo(CertificateValidationReason.CONFLICTING_REST_UNITS)

        val hoursWithEndDate = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(
                validDayRequest(daysOfRest = 0, restHours = 4, endDate = "2026-12-25"),
            )
        }
        assertThat(hoursWithEndDate.reason).isEqualTo(CertificateValidationReason.HOURS_WITH_END_DATE)

        val endDateWithoutDays = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(
                validDayRequest(daysOfRest = 0, restHours = 0, endDate = "2026-12-25"),
            )
        }
        assertThat(endDateWithoutDays.reason).isEqualTo(CertificateValidationReason.END_DATE_WITHOUT_DAYS)

        val missingDiagnosis = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.validate(validDayRequest(diagnosis = "   "))
        }
        assertThat(missingDiagnosis.reason).isEqualTo(CertificateValidationReason.DIAGNOSIS_REQUIRED)
    }

    @Test
    fun countryValidationRejectsUnverifiedOrMismatchedCountriesWithDomainErrors() {
        assertThat(CertificateCreationValidator.requireDoctorCountry("ar")).isEqualTo("AR")
        assertThat(CertificateCreationValidator.requireDoctorCountry("BR")).isEqualTo("BR")

        val unverified = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.requireDoctorCountry(null)
        }
        assertThat(unverified.reason).isEqualTo(CertificateValidationReason.UNVERIFIED_COUNTRY)

        CertificateCreationValidator.requireMatchingRequestCountry("", "AR")
        CertificateCreationValidator.requireMatchingRequestCountry("AR", "AR")
        val reqMismatch = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.requireMatchingRequestCountry("BR", "AR")
        }
        assertThat(reqMismatch.reason).isEqualTo(CertificateValidationReason.COUNTRY_MISMATCH)

        CertificateCreationValidator.requireMatchingPatientCountry("AR", "AR")
        val patientMismatch = assertThrows(CertificateValidationException::class.java) {
            CertificateCreationValidator.requireMatchingPatientCountry("BR", "AR")
        }
        assertThat(patientMismatch.reason).isEqualTo(CertificateValidationReason.COUNTRY_MISMATCH)
    }

    @Test
    fun failureReporterKeepsDomainValidationAndTwoFactorOutOfSentryErrors() {
        val breadcrumbs = mutableListOf<Pair<String, String>>()
        val errors = mutableListOf<Pair<String, Throwable>>()

        val validationError = CertificateValidationException(
            reason = CertificateValidationReason.INCONSISTENT_END_DATE,
            message = "La fecha de reintegro no coincide",
        )
        reportCertificateCreationFailure(
            error = validationError,
            recordBreadcrumb = { category, msg -> breadcrumbs += category to msg },
            recordError = { ctx, err -> errors += ctx to err },
        )

        val twoFactorError = IssuanceTwoFactorRequiredException(
            reason = IssuanceTwoFactorReason.NOT_ENROLLED,
            message = "Confirmación de segundo factor requerida",
        )
        reportCertificateCreationFailure(
            error = twoFactorError,
            recordBreadcrumb = { category, msg -> breadcrumbs += category to msg },
            recordError = { ctx, err -> errors += ctx to err },
        )

        assertThat(errors).isEmpty()
        assertThat(breadcrumbs).hasSize(2)
        assertThat(breadcrumbs[0].first).isEqualTo("certificates.create")
        assertThat(breadcrumbs[0].second).contains("INCONSISTENT_END_DATE")
        assertThat(breadcrumbs[1].second).contains("NOT_ENROLLED")
    }

    @Test
    fun failureReporterStillCapturesUnexpectedErrorsAndRethrowsCancellation() {
        val breadcrumbs = mutableListOf<Pair<String, String>>()
        val errors = mutableListOf<Pair<String, Throwable>>()

        val ioError = IOException("network_timeout")
        reportCertificateCreationFailure(
            error = ioError,
            recordBreadcrumb = { category, msg -> breadcrumbs += category to msg },
            recordError = { ctx, err -> errors += ctx to err },
        )

        assertThat(breadcrumbs).isEmpty()
        assertThat(errors).hasSize(1)
        assertThat(errors.single().first).isEqualTo("[Certificates] Failed creating medical certificate")
        assertThat(errors.single().second).isSameInstanceAs(ioError)

        assertThrows(CancellationException::class.java) {
            reportCertificateCreationFailure(
                error = CancellationException("cancelled"),
                recordBreadcrumb = { category, msg -> breadcrumbs += category to msg },
                recordError = { ctx, err -> errors += ctx to err },
            )
        }
        assertThat(breadcrumbs).isEmpty()
        assertThat(errors).hasSize(1)
    }

    @Test
    fun domainValidationDetectorWalksCauseChainSafely() {
        val root = CertificateValidationException(
            reason = CertificateValidationReason.INVALID_START_DATE,
            message = "Fecha de inicio inválida",
        )
        assertThat(CertificateValidationException.isDomainValidationError(root)).isTrue()
        assertThat(
            CertificateValidationException.isDomainValidationError(RuntimeException("wrapped", root)),
        ).isTrue()
        assertThat(
            CertificateValidationException.isDomainValidationError(IllegalStateException("backend_down")),
        ).isFalse()
        assertThat(CertificateValidationException.isDomainValidationError(null)).isFalse()
    }
}
