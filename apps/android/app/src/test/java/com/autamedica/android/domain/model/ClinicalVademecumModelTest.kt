package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class ClinicalVademecumModelTest {

    @Test
    fun interactionPairKeyIsOrderIndependent() {
        assertThat(canonicalClinicalPairKey("med-b", "med-a"))
            .isEqualTo(canonicalClinicalPairKey("med-a", "med-b"))
    }

    @Test
    fun interactionPairKeyRejectsBlankIdentifiers() {
        try {
            canonicalClinicalPairKey(" ", "med-a")
            throw AssertionError("Expected blank medication ID to be rejected")
        } catch (_: IllegalArgumentException) {
            // Expected: an unknown/blank identifier must not create a pair key.
        }
    }

    @Test
    fun severityOrderingPlacesContraindicatedAboveHigh() {
        assertThat(ClinicalSeverity.CONTRAINDICATED.rank())
            .isGreaterThan(ClinicalSeverity.HIGH.rank())
        assertThat(ClinicalSeverity.HIGH.rank())
            .isGreaterThan(ClinicalSeverity.MODERATE.rank())
        assertThat(ClinicalSeverity.MODERATE.rank())
            .isGreaterThan(ClinicalSeverity.LOW.rank())
    }

    @Test
    fun missingInteractionRecordIsNotRepresentedAsNoKnownInteraction() {
        val notEvaluated = ClinicalInteractionStatus.NOT_EVALUATED
        val sourceChecked = ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE

        assertThat(notEvaluated).isNotEqualTo(sourceChecked)
    }

    @Test
    fun addGateAllowsOnlyPublishedSheetWithReconciledFullRegimenAssessment() {
        val sheet = approvedClinicalSheet()
        val evaluation = noKnownInteractionAssessment()

        assertThat(
            canAddClinicalMedication(
                sheetStatus = ClinicalSheetStatus.AVAILABLE,
                clinicalSheet = sheet,
                isEvaluating = false,
                evaluation = evaluation,
                evaluationMessage = null,
                expectedPatientId = "patient-1",
                expectedMedicationId = "med-1",
            ),
        ).isTrue()
    }

    @Test
    fun addGateRejectsMissingOrUnpublishedClinicalEvidence() {
        val unreviewedSheet = ClinicalDrugSheet(populationScope = "ADULT")
        val evaluation = noKnownInteractionAssessment()

        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                unreviewedSheet,
                false,
                evaluation,
                null,
                "patient-1",
                "med-1",
            ),
        ).isFalse()

        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                null,
                false,
                evaluation,
                null,
                "patient-1",
                "med-1",
            ),
        ).isFalse()
    }

    @Test
    fun addGateRejectsIncompleteOrFailedEvaluations() {
        val sheet = approvedClinicalSheet()
        val blockedStatuses = listOf(
            ClinicalInteractionStatus.INTERACTION_DETECTED,
            ClinicalInteractionStatus.NOT_EVALUATED,
            ClinicalInteractionStatus.INSUFFICIENT_PATIENT_DATA,
            ClinicalInteractionStatus.QUERY_ERROR,
        )

        blockedStatuses.forEach { status ->
            assertThat(
                canAddClinicalMedication(
                    ClinicalSheetStatus.AVAILABLE,
                    sheet,
                    false,
                    EvaluateClinicalCandidateResponse(evaluationStatus = status),
                    null,
                    "patient-1",
                    "med-1",
                ),
            ).isFalse()
        }

        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                sheet,
                false,
                noKnownInteractionAssessment(missingPatientFactors = listOf("renal_function")),
                null,
                "patient-1",
                "med-1",
            ),
        ).isFalse()
    }

    @Test
    fun addGateRequiresFullRegimenReconciliationAndMatchingContext() {
        val sheet = approvedClinicalSheet()
        val validAssessment = noKnownInteractionAssessment()
        val incompleteAssessments = listOf(
            validAssessment.copy(evaluationScope = ClinicalEvaluationScope.CANDIDATE_ONLY),
            validAssessment.copy(evaluatedPatientId = "another-patient"),
            validAssessment.copy(evaluatedCandidateMedicationId = "another-medication"),
            validAssessment.copy(patientMedicationListReconciled = false),
            validAssessment.copy(sourceCoverageComplete = false),
            validAssessment.copy(evaluatedMedicationIds = emptyList()),
            validAssessment.copy(evidenceTrace = null),
        )

        incompleteAssessments.forEach { assessment ->
            assertThat(
                canAddClinicalMedication(
                    ClinicalSheetStatus.AVAILABLE,
                    sheet,
                    false,
                    assessment,
                    null,
                    "patient-1",
                    "med-1",
                ),
            ).isFalse()
        }

        val candidateOnlyResponse = EvaluateClinicalCandidateResponse(
            evaluationStatus = ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE,
        )
        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                sheet,
                false,
                candidateOnlyResponse,
                null,
                "patient-1",
                "med-1",
            ),
        ).isFalse()
    }

    @Test
    fun addGateRejectsWhileEvaluatingOrWhenAnErrorMessageExists() {
        val sheet = approvedClinicalSheet()
        val evaluation = noKnownInteractionAssessment()

        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                sheet,
                true,
                evaluation,
                null,
                "patient-1",
                "med-1",
            ),
        ).isFalse()

        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                sheet,
                false,
                evaluation,
                "Evaluation service unavailable",
                "patient-1",
                "med-1",
            ),
        ).isFalse()
    }

    @Test
    fun addGateRejectsConflictingInteractionRowsEvenWhenSummarySaysNoKnownInteraction() {
        val sheet = approvedClinicalSheet()
        val conflictingAssessment = noKnownInteractionAssessment().copy(
            interactions = listOf(
                ClinicalInteractionAssessment(
                    leftMedicationId = "med-a",
                    rightMedicationId = "med-b",
                    status = ClinicalInteractionStatus.INTERACTION_DETECTED,
                    severity = ClinicalSeverity.HIGH,
                ),
            ),
        )

        assertThat(
            canAddClinicalMedication(
                ClinicalSheetStatus.AVAILABLE,
                sheet,
                false,
                conflictingAssessment,
                null,
                "patient-1",
                "med-1",
            ),
        ).isFalse()
    }

    private fun approvedClinicalSheet() = ClinicalDrugSheet(
        populationScope = "ADULT",
        evidenceTrace = approvedEvidenceTrace(),
    )

    private fun approvedEvidenceTrace() = ClinicalEvidenceTrace(
        sourceId = "source-test",
        sourceVersion = "1",
        scope = "ingredient",
        validationStatus = "APPROVED_FOR_PUBLICATION",
    )

    private fun noKnownInteractionAssessment(
        missingPatientFactors: List<String> = emptyList(),
    ) = EvaluateClinicalCandidateResponse(
        evaluationStatus = ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE,
        missingPatientFactors = missingPatientFactors,
        evaluatedPatientId = "patient-1",
        evaluatedCandidateMedicationId = "med-1",
        evaluationScope = ClinicalEvaluationScope.FULL_PATIENT_REGIMEN,
        patientMedicationListReconciled = true,
        sourceCoverageComplete = true,
        evaluatedMedicationIds = listOf("med-1"),
        evidenceTrace = approvedEvidenceTrace(),
    )
}
