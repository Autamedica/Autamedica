package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import java.text.NumberFormat
import java.util.Locale

/**
 * Mandatory two-stage gate on prescription creation (Issue #1526):
 * medication search and dosing remain hidden/inaccessible until a patient is confirmed.
 */
enum class PrescriptionEntryStep {
    PATIENT_FIRST,
    MEDICATION,
}

/**
 * Top-level mode within the initial patient-first gate (Issue #1526).
 */
enum class PatientFirstMode {
    MY_PATIENTS,
    NEW_PATIENT,
}

fun resolvePrescriptionEntryStep(
    selectedPatient: PrescriptionPatientItem?,
    patientId: String,
    initialPatientId: String = "",
): PrescriptionEntryStep = if (
    selectedPatient != null ||
    patientId.isNotBlank() ||
    initialPatientId.isNotBlank()
) {
    PrescriptionEntryStep.MEDICATION
} else {
    PrescriptionEntryStep.PATIENT_FIRST
}

/**
 * Validation gate for the minimal new-patient form in the initial prescription step (Issue #1526).
 * Argentina requires exclusively DNI + Sexo + Email/WhatsApp unless backend requests fallback name.
 */
fun canSubmitMinimalNewPatient(
    dniInput: String,
    genderInput: String,
    contactInput: String,
    manualNameInput: String,
    isBrazil: Boolean,
    needsManualName: Boolean,
    isRegisteringDni: Boolean,
): Boolean {
    if (isRegisteringDni) return false
    val digits = dniInput.filter(Char::isDigit)
    val hasValidDocLength = if (isBrazil) digits.length == 11 else digits.length in 7..10
    if (!hasValidDocLength) return false
    val normalizedGender = genderInput.trim().uppercase(Locale.ROOT)
    val validGenders = if (isBrazil) setOf("F", "M") else setOf("F", "M", "X")
    if (normalizedGender !in validGenders) return false
    if (contactInput.isBlank()) return false
    if ((isBrazil || needsManualName) && manualNameInput.trim().length < 3) return false
    return true
}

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
    val quantity: Int = 1,
    val commercialName: String? = null,
    val presentation: String? = null,
    val laboratory: String? = null,
    val farmalinkCodProducto: String? = null,
    val catalogCountry: String? = null,
    val catalogItemId: String? = null,
    val catalogVersion: String? = null,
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
        val quantity: Int = 1,
        val commercialName: String? = null,
        val presentation: String? = null,
        val laboratory: String? = null,
        val farmalinkCodProducto: String? = null,
        val catalogCountry: String? = null,
        val catalogItemId: String? = null,
        val catalogVersion: String? = null,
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
            val key = item.farmalinkCodProducto?.takeIf { it.isNotBlank() }?.let { "farmalink:$it" }
                ?: item.vademecumDrugId?.takeIf { it.isNotBlank() }?.lowercase(Locale.ROOT)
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
                    quantity = item.quantity.coerceIn(1, 99),
                    commercialName = item.commercialName?.trim()?.takeIf { it.isNotEmpty() },
                    presentation = item.presentation?.trim()?.takeIf { it.isNotEmpty() },
                    laboratory = item.laboratory?.trim()?.takeIf { it.isNotEmpty() },
                    farmalinkCodProducto = item.farmalinkCodProducto?.trim()?.takeIf { it.isNotEmpty() },
                    catalogCountry = item.catalogCountry?.trim()?.takeIf { it.isNotEmpty() },
                    catalogItemId = item.catalogItemId?.trim()?.takeIf { it.isNotEmpty() },
                    catalogVersion = item.catalogVersion?.trim()?.takeIf { it.isNotEmpty() },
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
                quantity = acc.quantity,
                commercialName = acc.commercialName,
                presentation = acc.presentation,
                laboratory = acc.laboratory,
                farmalinkCodProducto = acc.farmalinkCodProducto,
                catalogCountry = acc.catalogCountry,
                catalogItemId = acc.catalogItemId,
                catalogVersion = acc.catalogVersion,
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

private val EXPLICIT_DURATION_REGEX = Regex(
    """\b(?:por|durante)\s+([1-9]\d*)\s+d[ií]as?\b""",
    RegexOption.IGNORE_CASE,
)

/**
 * Conservatively extracts adult dosage and frequency from a validated vademecum
 * `guardia_adult_dosing` string while keeping the dose gate strictly intact.
 *
 * - Returns an empty prefill when [isValidatedMonograph] is false or [rawGuardiaAdultDosing] is
 *   blank or pending.
 * - Never fabricates a numeric dose when none is explicitly written in the vademecum text.
 * - Only an explicit, unambiguous course length can populate the optional duration.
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

    val duration = EXPLICIT_DURATION_REGEX.findAll(cleaned).singleOrNull()
        ?.takeIf { it.range.last == cleaned.trimEnd('.').lastIndex }
        ?.let { match ->
            val days = match.groupValues[1]
            val unit = if (pt) "dia" else "día"
            "Por $days $unit" + if (days == "1") "" else "s"
        }.orEmpty()

    return VademecumDosingPrefill(
        dosage = extractedDosage,
        frequency = extractedFrequency,
        duration = duration,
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
    """\b(?:ajust|reduc|reduz|evit|contraindic|clcr|crcl|tfg|egfr|child|insuficien|teratog|fetopat|riesgo|risco|suspender|precauci|precauç|no\s+dar|não\s+dar|monitor)""",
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

/**
 * Result of verifying whether an Argentine presentation's active ingredient maps uniquely to a
 * validated Vademécum monograph. Fail-closed: when [isVerified] is false, dosing is never preloaded.
 */
data class VerifiedVademecumMapping(
    val matchedIngredient: VademecumIngredientSuggestion? = null,
    val dosingPrefill: VademecumDosingPrefill = VademecumDosingPrefill(),
    val isVerified: Boolean = false,
)

private val COMBINATION_INGREDIENT_REGEX = Regex("""[+/,]|\b(?:con|y|e)\b""", RegexOption.IGNORE_CASE)

private val PHARMACEUTICAL_SALT_TOKENS = setOf(
    "maleato",
    "potasico",
    "potasica",
    "sodico",
    "sodica",
    "besilato",
    "clorhidrato",
    "calcica",
    "calcico",
    "trihidrato",
    "dihidrato",
    "monohidrato",
    "anhidro",
    "anhidra",
    "magnesico",
    "magnesica",
    "fumarato",
    "tartrato",
    "hemitartrato",
    "mesilato",
    "succinato",
    "fosfato",
    "sulfato",
    "bromhidrato",
    "citrato",
    "acetato",
    "propionato",
    "valerato",
    "dipropionato",
    "base",
    "sodio",
    "potasio",
    "calcio",
    "magnesio",
    "estolato",
    "etilsuccinato",
    "trometamol",
    "lisina",
    "arginina",
    "olamina",
    "dietilamina",
    "axetil",
    "proxetil",
    "pivoxil",
    "de",
)

private fun stripSingleIngredientSaltTokens(normalizedName: String): String {
    val tokens = normalizedName.split(" ").filter { it.isNotEmpty() }
    if (tokens.size <= 1) return normalizedName
    val stripped = tokens.filterNot { it in PHARMACEUTICAL_SALT_TOKENS }
    return if (stripped.isNotEmpty()) stripped.joinToString(" ") else normalizedName
}

/**
 * Extracts a clean base-ingredient search query for Vademécum lookup when Farmalink's
 * `principioActivo` carries a pharmaceutical salt (e.g. "ENALAPRIL MALEATO" -> "enalapril").
 * Preserves multi-ingredient combinations verbatim so combinations are never reduced to one drug.
 */
fun extractBaseActiveIngredientQuery(principioActivo: String): String {
    val normalized = normalizeDrugSearchText(principioActivo)
    if (normalized.isEmpty()) return ""
    if (COMBINATION_INGREDIENT_REGEX.containsMatchIn(normalized)) return normalized
    return stripSingleIngredientSaltTokens(normalized)
}

/**
 * Verifies whether [principioActivo] from an Argentine presentation maps uniquely to a validated
 * Vademécum monograph in [candidates].
 *
 * Fail-closed rules:
 * - Only `isValidatedMonograph == true` candidates are eligible.
 * - Combinations (`+`, `/`, `,`) ONLY match an exact combination monograph (never a single drug).
 * - Single ingredients match exact normalized INN/DCB first, then exact unique salt-stripped match.
 * - Ambiguous (>1 match) or unmapped (0 matches) returns `isVerified = false` with empty prefill.
 */
fun resolveVerifiedVademecumMapping(
    principioActivo: String,
    candidates: List<VademecumIngredientSuggestion>,
    locale: Locale = Locale.getDefault(),
): VerifiedVademecumMapping {
    val normalizedTarget = normalizeDrugSearchText(principioActivo)
    if (normalizedTarget.isEmpty() || candidates.isEmpty()) {
        return VerifiedVademecumMapping()
    }
    val validated = candidates.filter { it.isValidatedMonograph }
    if (validated.isEmpty()) return VerifiedVademecumMapping()

    fun normalizedNamesOf(sug: VademecumIngredientSuggestion): Set<String> = listOfNotNull(
        sug.innEs,
        sug.innEn,
        sug.dcbPt,
        VademecumGuardiaLocalizer.drugName(sug.innEs, sug.dcbPt, locale),
    ).map(::normalizeDrugSearchText).filter { it.isNotEmpty() }.toSet()

    val exactMatches = validated.filter { sug -> normalizedTarget in normalizedNamesOf(sug) }
    val uniqueMatch = when {
        exactMatches.size == 1 -> exactMatches.single()
        exactMatches.size > 1 -> null
        COMBINATION_INGREDIENT_REGEX.containsMatchIn(normalizedTarget) -> null
        else -> {
            val baseTarget = stripSingleIngredientSaltTokens(normalizedTarget)
            if (baseTarget.isEmpty()) {
                null
            } else {
                val saltMatches = validated.filter { sug ->
                    normalizedNamesOf(sug).any { candName ->
                        !COMBINATION_INGREDIENT_REGEX.containsMatchIn(candName) &&
                            (candName == baseTarget || stripSingleIngredientSaltTokens(candName) == baseTarget)
                    }
                }
                saltMatches.singleOrNull()
            }
        }
    } ?: return VerifiedVademecumMapping()

    val prefill = parseVademecumAdultDosing(
        rawGuardiaAdultDosing = uniqueMatch.guardiaAdultDosing,
        isValidatedMonograph = uniqueMatch.isValidatedMonograph,
        locale = locale,
    )
    return VerifiedVademecumMapping(
        matchedIngredient = uniqueMatch,
        dosingPrefill = prefill,
        isVerified = true,
    )
}

/**
 * Formats an optional reference PVP in Argentine pesos strictly when the backend exposes a
 * positive finite number. Returns `null` when absent or invalid (never invents a price).
 */
fun formatArPvpReference(pvpReferenceArs: Double?): String? {
    if (pvpReferenceArs == null || !pvpReferenceArs.isFinite() || pvpReferenceArs <= 0.0) {
        return null
    }
    val formatter = NumberFormat.getNumberInstance(Locale.forLanguageTag("es-AR")).apply {
        minimumFractionDigits = 2
        maximumFractionDigits = 2
    }
    return "$ ${formatter.format(pvpReferenceArs)}"
}

/**
 * Returns true when the active regimen evaluation includes a `NO DAR` contraindication alert
 * requiring an explicit physician confirmation before emitting.
 */
fun hasNoDarAlert(
    evaluation: RegimenEvaluationResult?,
    locale: Locale = Locale.getDefault(),
): Boolean {
    if (evaluation == null) return false
    if (evaluation.overallDecision == GuardiaDecisionTier.CONTRAINDICATED) return true
    return SafetyAlertsModel.from(evaluation, locale).cards.any {
        it.actionLabel == SafetyActionLabel.NO_DAR
    }
}
