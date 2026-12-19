package com.autamedica.android.domain.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Argentina-only clinical vademecum contract.
 *
 * These DTOs describe the future clinical service response. They do not contain
 * bundled/example drug facts and must never be populated with guessed guidance.
 */
@Serializable
enum class ClinicalSheetStatus {
    AVAILABLE,
    NOT_EVALUATED,
    INSUFFICIENT_DATA,
    QUERY_ERROR,
    NOT_FOUND,
}

@Serializable
enum class ClinicalInteractionStatus {
    @SerialName("INTERACTION_DETECTED") INTERACTION_DETECTED,
    @SerialName("NO_KNOWN_INTERACTION_IN_SOURCE") NO_KNOWN_INTERACTION_IN_SOURCE,
    @SerialName("NOT_EVALUATED") NOT_EVALUATED,
    @SerialName("INSUFFICIENT_PATIENT_DATA") INSUFFICIENT_PATIENT_DATA,
    @SerialName("QUERY_ERROR") QUERY_ERROR,
}

@Serializable
enum class ClinicalEvaluationScope {
    @SerialName("CANDIDATE_ONLY") CANDIDATE_ONLY,
    @SerialName("FULL_PATIENT_REGIMEN") FULL_PATIENT_REGIMEN,
}

@Serializable
enum class ClinicalSeverity {
    NONE,
    LOW,
    MODERATE,
    HIGH,
    CONTRAINDICATED,
}

@Serializable
data class VademecumCatalogItem(
    val medicationId: String,
    val displayName: String,
    val activeIngredients: List<String> = emptyList(),
    val strengthText: String? = null,
    val dosageForm: String? = null,
    val clinicalSheetStatus: ClinicalSheetStatus = ClinicalSheetStatus.NOT_EVALUATED,
    val clinicalSheet: ClinicalDrugSheet? = null,
)

@Serializable
data class ClinicalDrugSheet(
    val populationScope: String,
    val populationNote: String? = null,
    val indications: List<String> = emptyList(),
    val posology: ClinicalPosology? = null,
    val contraindications: List<String> = emptyList(),
    val precautions: List<String> = emptyList(),
    val evidenceTrace: ClinicalEvidenceTrace? = null,
)

@Serializable
data class ClinicalPosology(
    val startingDose: String? = null,
    val maintenanceDose: String? = null,
    val maximumDose: String? = null,
    val adjustmentsAndNotes: List<String> = emptyList(),
)

@Serializable
data class ClinicalEvidenceTrace(
    val sourceId: String,
    val sourceVersion: String,
    val reviewedAt: String? = null,
    val scope: String,
    val validationStatus: String,
)

@Serializable
data class ClinicalInteractionAssessment(
    val leftMedicationId: String,
    val rightMedicationId: String,
    val status: ClinicalInteractionStatus,
    val severity: ClinicalSeverity = ClinicalSeverity.NONE,
    val clinicalRisk: String? = null,
    val recommendedAction: String? = null,
    val evidenceTrace: ClinicalEvidenceTrace? = null,
)

@Serializable
data class ClinicalSafetyFinding(
    val findingId: String,
    val kind: String,
    val severity: ClinicalSeverity,
    val involvedMedicationIds: List<String>,
    val clinicalRisk: String,
    val recommendedAction: String,
    val status: ClinicalInteractionStatus = ClinicalInteractionStatus.INTERACTION_DETECTED,
    val requiresOverride: Boolean = false,
    val isOverridden: Boolean = false,
)

@Serializable
data class PrescriptionSafetyEvaluation(
    val evaluationStatus: ClinicalInteractionStatus,
    val highestSeverity: ClinicalSeverity = ClinicalSeverity.NONE,
    val canEmit: Boolean = false,
    val requiresExplicitOverride: Boolean = false,
    val missingPatientFactors: List<String> = emptyList(),
    val findings: List<ClinicalSafetyFinding> = emptyList(),
)

@Serializable
data class ClinicalVademecumSearchRequest(
    val action: String = "search",
    val countryCode: String = "AR",
    val query: String,
    val populationScope: String = "ADULT",
    val pageSize: Int = 20,
    val cursor: String? = null,
)

@Serializable
data class ClinicalVademecumSearchResponse(
    val queryEcho: String,
    val items: List<VademecumCatalogItem> = emptyList(),
    val nextCursor: String? = null,
    val hasMore: Boolean = false,
)

@Serializable
data class ClinicalSheetRequest(
    val action: String = "clinical_sheet",
    val countryCode: String = "AR",
    val medicationId: String,
    val populationScope: String = "ADULT",
)

@Serializable
data class ClinicalSheetResponse(
    val medicationId: String,
    val status: ClinicalSheetStatus,
    val clinicalSheet: ClinicalDrugSheet? = null,
)

@Serializable
data class ClinicalPatientContextPayload(
    val ageYears: Int? = null,
    val weightKg: Double? = null,
    val egfrMlMin: Double? = null,
    val crclMlMin: Double? = null,
    val hepaticChildPugh: String? = null,
    // Omit unknowns from the Edge request. A serialized false is an explicit negative.
    val isPregnant: Boolean? = null,
    val gestationalWeeks: Int? = null,
    val isLactating: Boolean? = null,
    val allergyClasses: List<String> = emptyList(),
    val cie10Codes: List<String> = emptyList(),
    val clinicalFlags: List<String> = emptyList(),
    val conditionKeys: List<String> = emptyList(),
)

@Serializable
data class ClinicalComedicationPayload(
    val drugId: String? = null,
    val rawName: String,
    val dosage: String? = null,
    val source: String = "manual_comedication",
)

@Serializable
data class ClinicalGuardiaSummaryPayload(
    val overallDecision: String = "",
    val publishedOnly: Boolean = false,
    val pendingApprovalCount: Int = 0,
    val requiresOverrideReason: Boolean = false,
)

@Serializable
data class EvaluateClinicalCandidateRequest(
    val action: String = "evaluate_candidate",
    val countryCode: String = "AR",
    val patientId: String,
    val candidateMedicationId: String,
    val prescriptionMedicationIds: List<String> = emptyList(),
    val includePatientActiveMedicationHistory: Boolean,
    val manualComedications: List<ClinicalComedicationPayload> = emptyList(),
    val patientContext: ClinicalPatientContextPayload? = null,
)

@Serializable
data class EvaluateClinicalCandidateResponse(
    val evaluationStatus: ClinicalInteractionStatus,
    val highestSeverity: ClinicalSeverity = ClinicalSeverity.NONE,
    val missingPatientFactors: List<String> = emptyList(),
    val interactions: List<ClinicalInteractionAssessment> = emptyList(),
    val evaluatedPatientId: String? = null,
    val evaluatedCandidateMedicationId: String? = null,
    val evaluationScope: ClinicalEvaluationScope = ClinicalEvaluationScope.CANDIDATE_ONLY,
    val patientMedicationListReconciled: Boolean = false,
    val sourceCoverageComplete: Boolean = false,
    val evaluatedMedicationIds: List<String> = emptyList(),
    val evidenceTrace: ClinicalEvidenceTrace? = null,
    val guardiaSummary: ClinicalGuardiaSummaryPayload? = null,
)

@Serializable
data class PlannedClinicalRegimen(
    val medicationId: String,
    val doseText: String,
    val intervalText: String,
    val durationText: String? = null,
)

@Serializable
data class ValidateClinicalPrescriptionRequest(
    val action: String = "validate_prescription",
    val countryCode: String = "AR",
    val patientId: String,
    val plannedRegimens: List<PlannedClinicalRegimen>,
)

@Serializable
data class ClinicalOverrideRequest(
    val findingId: String,
    val reasonCode: String,
    val justification: String,
)

@Serializable
data class ValidateClinicalPrescriptionResponse(
    val evaluation: PrescriptionSafetyEvaluation,
)

/**
 * Fail-closed gate for adding a clinical medication to a prescription.
 *
 * A catalog match, an available sheet, or a candidate-only interaction result
 * is not a safety decision. The action requires a published clinical sheet plus
 * a source-covered assessment of the reconciled full patient regimen, matched to
 * the current patient and candidate. Detected interactions remain blocked until
 * a separate clinician-resolution workflow exists.
 */
fun hasCompleteClinicalRegimenAssessment(
    evaluation: EvaluateClinicalCandidateResponse?,
    expectedPatientId: String?,
    expectedMedicationId: String?,
): Boolean {
    if (expectedPatientId.isNullOrBlank() || expectedMedicationId.isNullOrBlank()) return false
    if (evaluation == null) return false
    if (evaluation.evaluatedPatientId != expectedPatientId) return false
    if (evaluation.evaluatedCandidateMedicationId != expectedMedicationId) return false
    if (evaluation.evaluationScope != ClinicalEvaluationScope.FULL_PATIENT_REGIMEN) return false
    if (!evaluation.patientMedicationListReconciled || !evaluation.sourceCoverageComplete) return false
    if (expectedMedicationId !in evaluation.evaluatedMedicationIds) return false
    if (evaluation.evidenceTrace?.validationStatus != "APPROVED_FOR_PUBLICATION") return false
    if (evaluation.evaluationStatus != ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE) return false
    if (evaluation.missingPatientFactors.isNotEmpty()) return false
    return evaluation.interactions.all {
        it.status == ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE
    }
}

fun canAddClinicalMedication(
    sheetStatus: ClinicalSheetStatus,
    clinicalSheet: ClinicalDrugSheet?,
    isEvaluating: Boolean,
    evaluation: EvaluateClinicalCandidateResponse?,
    evaluationMessage: String?,
    expectedPatientId: String?,
    expectedMedicationId: String?,
): Boolean {
    if (sheetStatus != ClinicalSheetStatus.AVAILABLE || clinicalSheet == null) return false
    if (clinicalSheet.evidenceTrace?.validationStatus != "APPROVED_FOR_PUBLICATION") return false
    if (isEvaluating || !evaluationMessage.isNullOrBlank()) return false
    return hasCompleteClinicalRegimenAssessment(evaluation, expectedPatientId, expectedMedicationId)
}

/** Stable unordered key: A+B and B+A resolve to the same pair. */
fun canonicalClinicalPairKey(leftMedicationId: String, rightMedicationId: String): String {
    require(leftMedicationId.isNotBlank()) { "leftMedicationId is required" }
    require(rightMedicationId.isNotBlank()) { "rightMedicationId is required" }
    val (first, second) = listOf(leftMedicationId.trim(), rightMedicationId.trim()).sorted()
    return "$first|$second"
}

/** Client-side ordering only; the service remains authoritative for clinical policy. */
fun ClinicalSeverity.rank(): Int = when (this) {
    ClinicalSeverity.NONE -> 0
    ClinicalSeverity.LOW -> 1
    ClinicalSeverity.MODERATE -> 2
    ClinicalSeverity.HIGH -> 3
    ClinicalSeverity.CONTRAINDICATED -> 4
}
