package com.autamedica.android.presentation.videocall

import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.StudyType

/**
 * Estado del sub-panel interno de Ficha / Notas / SOAP durante la consulta.
 */
enum class ClinicalSheetPanel {
    GUIDANCE,
    RESUMEN,
    PREGUNTAS,
    NOTAS,
    SOAP,
}

/**
 * Funciones del rail clínico vertical a la derecha en la videoconsulta del médico.
 *
 * Modelo clínico: una sola función abierta por vez. Cambiar a otra función cierra
 * la anterior conservando intactos todos los borradores en estado.
 */
enum class ClinicalRailFunction {
    PRESCRIPTION,
    CERTIFICATE,
    ORDERS,
    CHART_SOAP,
    GUIDE,
}

data class InCallPrescriptionDraftItem(
    val medicationName: String = "",
    val genericName: String = "",
    val dosage: String = "",
    val frequency: String = "",
    val duration: String = "",
    val instructions: String = "",
    val quantity: Int = 1,
    val commercialName: String? = null,
    val presentation: String? = null,
    val laboratory: String? = null,
    val farmalinkCodProducto: String? = null,
    val catalogCountry: String? = null,
    val catalogItemId: String? = null,
    val catalogVersion: String? = null,
    val vademecumDrugId: String? = null,
    val vademecumAdultDosingReference: String? = null,
    val pvpReferenceArs: Double? = null,
) {
    val hasContent: Boolean
        get() = medicationName.isNotBlank() ||
            dosage.isNotBlank() ||
            frequency.isNotBlank() ||
            duration.isNotBlank() ||
            instructions.isNotBlank()
}

data class InCallPrescriptionDraft(
    val items: List<InCallPrescriptionDraftItem> = listOf(InCallPrescriptionDraftItem()),
    val diagnosis: String = "",
    val notes: String = "",
    val lastIssuedCuir: String? = null,
    val errorMessage: String? = null,
    val arPresentationResults: List<ArPresentationOption> = emptyList(),
    val isSearchingArPresentations: Boolean = false,
    val arSearchError: Boolean = false,
    val arSearchLastQuery: String = "",
    val arSearchTargetIndex: Int = 0,
) {
    val hasDraftContent: Boolean
        get() = items.any { it.hasContent } || diagnosis.isNotBlank() || notes.isNotBlank()
}

data class InCallCertificateDraft(
    val type: CertificateType = CertificateType.REPOSO_LABORAL,
    val daysOfRest: Int = 2,
    val diagnosis: String = "",
    val hideDiagnosis: Boolean = false,
    val lastIssuedCuir: String? = null,
    val errorMessage: String? = null,
) {
    val hasDraftContent: Boolean
        get() = diagnosis.isNotBlank() || daysOfRest != 2 || type != CertificateType.REPOSO_LABORAL
}

data class InCallOrderDraft(
    val studyType: StudyType = StudyType.LABORATORY,
    val practices: List<String> = listOf(""),
    val diagnosis: String = "",
    val notes: String = "",
    val lastIssuedCuir: String? = null,
    val errorMessage: String? = null,
) {
    val hasDraftContent: Boolean
        get() = practices.any { it.isNotBlank() } || diagnosis.isNotBlank() || notes.isNotBlank()
}

/**
 * Pure state transition for the single-active vertical clinical rail.
 * Tapping the active function collapses it back to clean camera view (`null`).
 * Tapping another function activates it without mutating any draft.
 */
fun resolveNextClinicalRailFunction(
    current: ClinicalRailFunction?,
    requested: ClinicalRailFunction?,
): ClinicalRailFunction? = when {
    requested == null -> null
    current == requested -> null
    else -> requested
}

/**
 * Guide pill is shown when another clinical function (Prescription, Certificate, Orders, SOAP) is
 * active so chief complaint and safety alert stay visible without cluttering clean camera view.
 */
fun shouldShowCollapsedGuidePill(activeFunction: ClinicalRailFunction?): Boolean =
    activeFunction != null && activeFunction != ClinicalRailFunction.GUIDE

/**
 * Pure toggle helper for in-call medical order quick-pick practice suggestions.
 * Removes an already-present practice (preserving at least one blank slot) or inserts the
 * selected suggestion into the first blank slot / appends up to [maxPractices].
 */
fun toggleSuggestedPractice(
    currentPractices: List<String>,
    suggestion: String,
    maxPractices: Int = 8,
): List<String> {
    val clean = suggestion.trim()
    if (clean.isEmpty()) return currentPractices

    val existingIndex = currentPractices.indexOfFirst { it.trim().equals(clean, ignoreCase = true) }
    if (existingIndex != -1) {
        val remaining = currentPractices.filterIndexed { idx, _ -> idx != existingIndex }
        return if (remaining.isEmpty()) listOf("") else remaining
    }

    val blankIndex = currentPractices.indexOfFirst { it.isBlank() }
    if (blankIndex != -1) {
        return currentPractices.mapIndexed { idx, value -> if (idx == blankIndex) clean else value }
    }

    return if (currentPractices.size < maxPractices) {
        currentPractices + clean
    } else {
        currentPractices
    }
}
