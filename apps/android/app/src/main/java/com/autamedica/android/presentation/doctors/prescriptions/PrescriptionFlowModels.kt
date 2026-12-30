package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import java.util.Locale

/**
 * 1-tap shortcut derived strictly from the physician's own recent/frequent prescriptions.
 * Never fabricates clinical doses when the physician has no prescription history.
 */
data class FrequentDoctorDrug(
    val key: String,
    val medicationName: String,
    val genericName: String,
    val vademecumDrugId: String?,
    val dosage: String,
    val frequency: String,
    val duration: String,
    val instructions: String,
    val usageCount: Int,
) {
    val chipLabel: String
        get() = if (dosage.isNotBlank() && !medicationName.contains(dosage, ignoreCase = true)) {
            "$medicationName $dosage"
        } else {
            medicationName
        }
}

/**
 * Extracts up to [limit] most frequent / recent drugs from the physician's own emitted
 * prescriptions. Ranked by frequency desc, then recency (earliest index in [prescriptions]).
 */
fun deriveFrequentDoctorDrugs(
    prescriptions: List<Prescription>,
    limit: Int = 5,
): List<FrequentDoctorDrug> {
    if (prescriptions.isEmpty() || limit <= 0) return emptyList()

    data class Accumulator(
        val firstIndex: Int,
        val medicationName: String,
        val genericName: String,
        val vademecumDrugId: String?,
        val dosage: String,
        val frequency: String,
        val duration: String,
        val instructions: String,
        var count: Int = 0,
    )

    val byKey = linkedMapOf<String, Accumulator>()
    prescriptions.forEachIndexed { rxIndex, rx ->
        val items = rx.displayItems.ifEmpty {
            listOfNotNull(
                rx.medicationName.trim().takeIf { it.isNotEmpty() }?.let {
                    com.autamedica.android.domain.model.PrescriptionItem(
                        medicationName = it,
                        genericName = it,
                        dosage = rx.dosage.trim(),
                        frequency = rx.frequency.trim(),
                        duration = rx.duration.trim(),
                        instructions = rx.instructions.trim(),
                    )
                },
            )
        }
        items.forEach { item ->
            val medName = item.medicationName.trim().ifBlank { item.genericName.trim() }
            if (medName.isBlank()) return@forEach
            val key = item.vademecumDrugId?.takeIf { it.isNotBlank() }?.lowercase(Locale.ROOT)
                ?: normalizeDrugSearchText(medName)
            if (key.isBlank()) return@forEach
            val existing = byKey[key]
            if (existing == null) {
                byKey[key] = Accumulator(
                    firstIndex = rxIndex,
                    medicationName = medName,
                    genericName = item.genericName.trim().ifBlank { medName },
                    vademecumDrugId = item.vademecumDrugId?.takeIf { it.isNotBlank() },
                    dosage = item.dosage.trim(),
                    frequency = item.frequency.trim(),
                    duration = item.duration.trim(),
                    instructions = item.instructions.trim(),
                    count = 1,
                )
            } else {
                existing.count += 1
            }
        }
    }

    return byKey.entries
        .sortedWith(
            compareByDescending<Map.Entry<String, Accumulator>> { it.value.count }
                .thenBy { it.value.firstIndex },
        )
        .take(limit)
        .map { (key, acc) ->
            FrequentDoctorDrug(
                key = key,
                medicationName = acc.medicationName,
                genericName = acc.genericName,
                vademecumDrugId = acc.vademecumDrugId,
                dosage = acc.dosage,
                frequency = acc.frequency,
                duration = acc.duration,
                instructions = acc.instructions,
                usageCount = acc.count,
            )
        }
}

/**
 * Result of parsing validated vademecum adult dosing without ever fabricating a dose when
 * the monograph is unvalidated, pending, or lacks an explicit adult dose.
 */
data class VademecumDosingPrefill(
    val dosage: String = "",
    val frequency: String = "",
    val duration: String = "",
    val referenceText: String? = null,
)

private val PENDING_OR_MISSING_DOSING_REGEX = Regex(
    """^\s*(?:pendiente|no\s+especificad[oa]|sin\s+datos|n/?a|ningun[oa]|não\s+especificad[oa])""",
    RegexOption.IGNORE_CASE,
)

private val EXPLICIT_DOSE_REGEX = Regex(
    """(\d+(?:[.,]\d+)?)\s*(?:(?:-|–|a|o|ou)\s*\d+(?:[.,]\d+)?\s*)?(mg|mcg|µg|ug|g|UI|mL|ml|mEq)\b""",
    RegexOption.IGNORE_CASE,
)

private val EVERY_HOURS_REGEX = Regex(
    """(?:cada|c/|a\s+cada)\s*(\d{1,2})\s*(?:(?:-|–|a)\s*\d{1,2}\s*)?(?:h|hs|horas?)\b""",
    RegexOption.IGNORE_CASE,
)

private val TIMES_PER_DAY_REGEX = Regex(
    """(\d)\s*(?:(?:-|–|a)\s*\d\s*)?(?:x|veces|vezes)\s*(?:/|al|ao|por)\s*d[ií]a""",
    RegexOption.IGNORE_CASE,
)

private val PER_DAY_REGEX = Regex("""(?:/\s*d[ií]a|\bpor\s+d[ií]a\b|\bao\s+dia\b)""", RegexOption.IGNORE_CASE)

/**
 * Conservatively extracts adult dosage and frequency from a validated vademecum
 * `guardia_adult_dosing` string while keeping the dose gate strictly intact.
 *
 * - Returns an empty prefill when [isValidatedMonograph] is false or [rawGuardiaAdultDosing] is
 *   blank or pending.
 * - Never fabricates a numeric dose when none is explicitly written in the vademecum text.
 * - Suggests a sensible editable duration default (7 days) only when both dose and frequency
 *   were explicitly extracted from the validated vademecum.
 */
fun parseVademecumAdultDosing(
    rawGuardiaAdultDosing: String?,
    isValidatedMonograph: Boolean = true,
    locale: Locale = Locale.getDefault(),
): VademecumDosingPrefill {
    if (!isValidatedMonograph) return VademecumDosingPrefill()
    val cleaned = SafetyAlertsModel.cleanText(rawGuardiaAdultDosing.orEmpty())
    if (cleaned.isBlank() || PENDING_OR_MISSING_DOSING_REGEX.containsMatchIn(cleaned)) {
        return VademecumDosingPrefill()
    }

    val pt = VademecumGuardiaLocalizer.isPortuguese(locale)
    val doseMatch = EXPLICIT_DOSE_REGEX.find(cleaned)
    val extractedDosage = doseMatch?.let { match ->
        val amount = match.groupValues[1].replace(',', '.')
        val rawUnit = match.groupValues[2]
        val normalizedUnit = when (rawUnit.lowercase(Locale.ROOT)) {
            "ml" -> "mL"
            "ui" -> "UI"
            "meq" -> "mEq"
            "ug" -> "mcg"
            else -> rawUnit.lowercase(Locale.ROOT)
        }
        "$amount $normalizedUnit"
    }.orEmpty()

    val extractedFrequency = when {
        EVERY_HOURS_REGEX.containsMatchIn(cleaned) -> {
            val hours = EVERY_HOURS_REGEX.find(cleaned)?.groupValues?.get(1)?.toIntOrNull()
            when (hours) {
                24 -> if (pt) "1x ao dia" else "Cada 24 horas"
                12 -> if (pt) "A cada 12 horas" else "Cada 12 horas"
                8 -> if (pt) "A cada 8 horas" else "Cada 8 horas"
                6 -> if (pt) "A cada 6 horas" else "Cada 6 horas"
                null -> ""
                else -> if (pt) "A cada $hours horas" else "Cada $hours horas"
            }
        }
        TIMES_PER_DAY_REGEX.containsMatchIn(cleaned) -> {
            when (TIMES_PER_DAY_REGEX.find(cleaned)?.groupValues?.get(1)?.toIntOrNull()) {
                1 -> if (pt) "1x ao dia" else "Cada 24 horas"
                2 -> if (pt) "A cada 12 horas" else "Cada 12 horas"
                3 -> if (pt) "A cada 8 horas" else "Cada 8 horas"
                4 -> if (pt) "A cada 6 horas" else "Cada 6 horas"
                else -> ""
            }
        }
        PER_DAY_REGEX.containsMatchIn(cleaned) -> {
            if (pt) "1x ao dia" else "Cada 24 horas"
        }
        else -> ""
    }

    val sensibleDuration = if (extractedDosage.isNotBlank() && extractedFrequency.isNotBlank()) {
        if (pt) "Por 7 dias" else "Por 7 días"
    } else {
        ""
    }

    return VademecumDosingPrefill(
        dosage = extractedDosage,
        frequency = extractedFrequency,
        duration = sensibleDuration,
        referenceText = cleaned,
    )
}

/**
 * Targeted clinical context factors that should ONLY be asked on screen when:
 * 1) the factor is missing from the patient's preloaded chart, AND
 * 2) the factor actually changes the clinical decision for the currently selected drug.
 */
enum class MissingContextFactor {
    RENAL_FUNCTION,
    HEPATIC_FUNCTION,
    PREGNANCY,
    LACTATION,
}

private val NO_ADJUSTMENT_NEEDED_REGEX = Regex(
    """\b(?:sin\s+ajuste|no\s+requiere\s+ajuste|no\s+especificad[oa]|pendiente|sem\s+ajuste|não\s+requer\s+ajuste|ningun[oa])\b""",
    RegexOption.IGNORE_CASE,
)

private val RELEVANT_ADJUSTMENT_REGEX = Regex(
    """\b(?:ajust|reduc|reduz|evit|contraindic|clcr|crcl|tfg|egfr|child|insuficien|teratog|fetopat|riesgo|risco|suspender|precauci|precauç|no\s+dar|não\s+dar|monitor)\b""",
    RegexOption.IGNORE_CASE,
)

/**
 * Computes ONLY the missing clinical factors that actually change the decision for [selectedItem].
 * Returns an empty set when no drug is selected or when all relevant data already exists in
 * [patientContext] / [treatmentContext].
 */
fun computeMissingRelevantContextFactors(
    selectedItem: PrescriptionItemFormState?,
    patientContext: GuardiaPatientContextInput,
    treatmentContext: PatientActiveTreatmentContext?,
    missingBackendFactors: List<String> = emptyList(),
): Set<MissingContextFactor> {
    if (selectedItem == null) return emptySet()
    val hasDrug = selectedItem.medicationName.isNotBlank() || selectedItem.genericName.isNotBlank()
    if (!hasDrug) return emptySet()

    val result = linkedSetOf<MissingContextFactor>()
    val normalizedBackend = missingBackendFactors.map { it.trim().lowercase(Locale.ROOT) }

    val renalMissing = patientContext.egfrMlMin == null && patientContext.crclMlMin == null
    val renalMatters = requiresClinicalConsideration(selectedItem.renalAdjustmentSummary) ||
        normalizedBackend.any { "renal" in it || "egfr" in it || "crcl" in it || "tfg" in it }
    if (renalMissing && renalMatters) {
        result += MissingContextFactor.RENAL_FUNCTION
    }

    val hepaticMissing = patientContext.hepaticChildPugh.isNullOrBlank() &&
        "hepatic_impairment" !in patientContext.clinicalFlags
    val hepaticMatters = requiresClinicalConsideration(selectedItem.hepaticAdjustmentSummary) ||
        normalizedBackend.any { "hepat" in it || "child" in it || "liver" in it }
    if (hepaticMissing && hepaticMatters) {
        result += MissingContextFactor.HEPATIC_FUNCTION
    }

    val isDocumentedMale = treatmentContext?.gender?.trim()?.lowercase(Locale.ROOT) in setOf("m", "male", "masculino", "hombre", "homem")
    if (!isDocumentedMale) {
        val pregLactSummary = selectedItem.pregnancyLactationSummary
        val pregMatters = requiresClinicalConsideration(pregLactSummary) ||
            normalizedBackend.any { "pregnan" in it || "embaraz" in it || "gesta" in it }
        val lactMatters = requiresClinicalConsideration(pregLactSummary) &&
            (pregLactSummary.contains("lacta", ignoreCase = true) || pregLactSummary.contains("amament", ignoreCase = true)) ||
            normalizedBackend.any { "lacta" in it || "breast" in it }

        if (!patientContext.pregnancyStatusKnown && !patientContext.isPregnant && pregMatters) {
            result += MissingContextFactor.PREGNANCY
        }
        if (!patientContext.lactationStatusKnown && !patientContext.isLactating && lactMatters) {
            result += MissingContextFactor.LACTATION
        }
    }

    return result
}

private fun requiresClinicalConsideration(summary: String): Boolean {
    val clean = summary.trim()
    if (clean.isEmpty()) return false
    if (NO_ADJUSTMENT_NEEDED_REGEX.containsMatchIn(clean)) return false
    return RELEVANT_ADJUSTMENT_REGEX.containsMatchIn(clean)
}

/**
 * Single source of truth for whether the Emit button should be enabled, blocked by safety alert,
 * or disabled because the prescription is not yet valid.
 */
enum class PrescriptionReadinessBlocker {
    NONE,
    ELIGIBILITY_UNAVAILABLE,
    NO_MEDICATION,
    MISSING_DOSAGE,
    MISSING_FREQUENCY,
    MISSING_PATIENT,
    MISSING_DIAGNOSIS,
    SAFETY_BLOCKED_NEEDS_OVERRIDE,
}

data class PrescriptionReadiness(
    val canEmit: Boolean,
    val isSafetyBlocked: Boolean,
    val blocker: PrescriptionReadinessBlocker,
    val validItemCount: Int,
)

fun evaluatePrescriptionReadiness(
    uiState: DoctorPrescriptionsUiState,
    jurisdictionState: ClinicalJurisdictionResolution,
    canIssue: Boolean,
): PrescriptionReadiness {
    val filledItems = uiState.items.filter {
        it.medicationName.isNotBlank() || it.genericName.isNotBlank()
    }
    if (!canIssue || jurisdictionState == ClinicalJurisdictionResolution.LOADING || jurisdictionState == ClinicalJurisdictionResolution.UNRESOLVED) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = false,
            blocker = PrescriptionReadinessBlocker.ELIGIBILITY_UNAVAILABLE,
            validItemCount = filledItems.size,
        )
    }
    if (filledItems.isEmpty()) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = false,
            blocker = PrescriptionReadinessBlocker.NO_MEDICATION,
            validItemCount = 0,
        )
    }
    if (filledItems.any { it.dosage.isBlank() }) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = false,
            blocker = PrescriptionReadinessBlocker.MISSING_DOSAGE,
            validItemCount = filledItems.size,
        )
    }
    if (jurisdictionState == ClinicalJurisdictionResolution.AR && filledItems.any { it.frequency.isBlank() }) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = false,
            blocker = PrescriptionReadinessBlocker.MISSING_FREQUENCY,
            validItemCount = filledItems.size,
        )
    }
    val hasPatient = uiState.selectedPatient != null || uiState.patientId.isNotBlank()
    if (!hasPatient) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = false,
            blocker = PrescriptionReadinessBlocker.MISSING_PATIENT,
            validItemCount = filledItems.size,
        )
    }
    if (jurisdictionState == ClinicalJurisdictionResolution.AR && uiState.diagnosis.isBlank()) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = false,
            blocker = PrescriptionReadinessBlocker.MISSING_DIAGNOSIS,
            validItemCount = filledItems.size,
        )
    }
    val safetyBlocked = uiState.regimenEvaluation?.overallDecision?.isBlockingOrRequiresOverride == true &&
        uiState.safetyOverrideReason.isBlank()
    if (safetyBlocked) {
        return PrescriptionReadiness(
            canEmit = false,
            isSafetyBlocked = true,
            blocker = PrescriptionReadinessBlocker.SAFETY_BLOCKED_NEEDS_OVERRIDE,
            validItemCount = filledItems.size,
        )
    }
    return PrescriptionReadiness(
        canEmit = true,
        isSafetyBlocked = false,
        blocker = PrescriptionReadinessBlocker.NONE,
        validItemCount = filledItems.size,
    )
}
