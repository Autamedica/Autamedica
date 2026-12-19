package com.autamedica.android.domain.model

/**
 * Guardia-first full-treatment safety decision tier returned by `evaluate_treatment_guardia`.
 */
enum class GuardiaDecisionTier {
    CLEAR,
    MODERATE_MONITOR,
    MAJOR_ACTION_REQUIRED,
    CONTRAINDICATED,
    INCOMPLETE_COVERAGE,
    PENDING_CLINICAL_APPROVAL,
    ;

    val isBlockingOrRequiresOverride: Boolean
        get() = this == CONTRAINDICATED || this == MAJOR_ACTION_REQUIRED

    val isSafeToProceedWithoutAlert: Boolean
        get() = this == CLEAR

    companion object {
        fun fromRpc(raw: String?): GuardiaDecisionTier = when (raw?.trim()?.lowercase()) {
            "contraindicated" -> CONTRAINDICATED
            "major_action_required" -> MAJOR_ACTION_REQUIRED
            "moderate_monitor" -> MODERATE_MONITOR
            "pending_clinical_approval" -> PENDING_CLINICAL_APPROVAL
            "incomplete_coverage" -> INCOMPLETE_COVERAGE
            "clear" -> CLEAR
            else -> INCOMPLETE_COVERAGE
        }
    }
}

data class VademecumIngredientSuggestion(
    val id: String,
    val innEs: String,
    val innEn: String = "",
    val dcbPt: String? = null,
    val familyId: String? = null,
    val category: String = "",
    val monographStatus: String = "validated_monograph",
    val guardiaAdultDosing: String? = null,
    val renalAdjustmentSummary: String = "",
    val hepaticAdjustmentSummary: String = "",
    val pregnancyLactationSummary: String = "",
) {
    val isValidatedMonograph: Boolean
        get() = monographStatus == "validated_monograph"
}

data class ActiveBaselinePrescriptionItem(
    val medicationName: String,
    val genericName: String = "",
    val dosage: String = "",
    val vademecumDrugId: String? = null,
)

data class ActiveBaselinePrescription(
    val prescriptionId: String,
    val status: String,
    val createdAt: String = "",
    val diagnosis: String? = null,
    val items: List<ActiveBaselinePrescriptionItem> = emptyList(),
)

data class RegimenDrugInput(
    val drugId: String? = null,
    val rawName: String,
    val dosage: String? = null,
    val source: String = "prescription_item",
)

data class GuardiaPatientContextInput(
    val ageYears: Int? = null,
    val weightKg: Double? = null,
    val egfrMlMin: Double? = null,
    val crclMlMin: Double? = null,
    val hepaticChildPugh: String? = null,
    val isPregnant: Boolean = false,
    val gestationalWeeks: Int? = null,
    val isLactating: Boolean = false,
    val allergyClasses: List<String> = emptyList(),
    val cie10Codes: List<String> = emptyList(),
    val clinicalFlags: List<String> = emptyList(),
    val conditionKeys: List<String> = emptyList(),
    // The default unchecked state is not a documented negative for a substitution.
    val pregnancyStatusKnown: Boolean = isPregnant || gestationalWeeks != null,
    val lactationStatusKnown: Boolean = isLactating,
)

data class PatientActiveTreatmentContext(
    val patientId: String,
    val ageYears: Int? = null,
    val gender: String? = null,
    val allergies: List<String> = emptyList(),
    val chronicConditions: List<String> = emptyList(),
    val anamnesisMedicationsText: String? = null,
    val activePrescriptions: List<ActiveBaselinePrescription> = emptyList(),
    val historyComplete: Boolean = false,
) {
    /**
     * Collects the complete baseline pharmacological burden across ALL prescribers' active
     * prescriptions plus free-text chronic medications documented in patient anamnesis.
     */
    fun extractBaselineComedications(): List<RegimenDrugInput> {
        val seen = linkedSetOf<String>()
        val result = mutableListOf<RegimenDrugInput>()

        for (rx in activePrescriptions) {
            for (item in rx.items) {
                val displayName = item.genericName.ifBlank { item.medicationName }.trim()
                val key = (item.vademecumDrugId ?: displayName).lowercase()
                if (displayName.isNotBlank() && seen.add(key)) {
                    result += RegimenDrugInput(
                        drugId = item.vademecumDrugId,
                        rawName = displayName,
                        dosage = item.dosage.takeIf { it.isNotBlank() },
                        source = "active_prescription",
                    )
                }
            }
        }

        val rawText = anamnesisMedicationsText?.trim().orEmpty()
        if (rawText.isNotEmpty()) {
            val tokens = rawText
                .split(',', ';', '\n')
                .map { it.trim() }
                .filter {
                    val low = PatientSearchNormalizer.normalizeText(it)
                    it.length >= 3 &&
                        !low.contains("niega") &&
                        !low.contains("ningun") &&
                        !low.contains("sin medicacion") &&
                        !low.contains("no documentado")
                }
            for (token in tokens) {
                val key = token.lowercase()
                if (seen.add(key)) {
                    result += RegimenDrugInput(
                        drugId = null,
                        rawName = token,
                        dosage = null,
                        source = "anamnesis",
                    )
                }
            }
        }
        return result
    }

    /**
     * Derives initial computable clinical flags & allergy tokens from structured demographics
     * and anamnesis summaries without inventing missing thresholds.
     */
    fun deriveInitialPatientContext(diagnosisCode: String? = null): GuardiaPatientContextInput {
        val allergyTokens = mutableSetOf<String>()
        for (a in allergies) {
            val low = PatientSearchNormalizer.normalizeText(a)
            if (low.contains("aine") ||
                low.contains("ibuprof") ||
                low.contains("aspirin") ||
                low.contains("salicil") ||
                low.contains("diclofen") ||
                low.contains("ketorol")
            ) {
                allergyTokens += "nsaid"
                allergyTokens += "salicylate"
            }
            if (low.contains("sulfa") || low.contains("sulfon") || low.contains("sulfam")) {
                allergyTokens += "sulfonamide"
            }
            if (low.contains("enalapril") ||
                low.contains("ieca") ||
                low.contains("losart") ||
                low.contains("sartan") ||
                ARA_CLASS_REGEX.containsMatchIn(low) ||
                low.contains("angioedema")
            ) {
                allergyTokens += "acei"
                allergyTokens += "arb"
            }
            if (low.contains("heparin")) allergyTokens += "heparin"
            if (low.contains("alopurinol")) allergyTokens += "allopurinol"
        }

        val flags = mutableSetOf<String>()
        for (cond in chronicConditions) {
            val low = PatientSearchNormalizer.normalizeText(cond)
            if (low.contains("hipertens") || HTA_FLAG_REGEX.containsMatchIn(low)) flags += "hypertension"
            if (low.contains("insuficiencia card")) flags += "heart_failure"
            if (low.contains("coronari") || low.contains("infarto") || IAM_FLAG_REGEX.containsMatchIn(low)) {
                flags += "cardiovascular_disease"
            }
            if (low.contains("renal") || CKD_ABBR_REGEX.containsMatchIn(low) || low.contains("nefropat")) {
                flags += "ckd"
            }
            if (low.contains("hepat") || low.contains("cirrosis")) flags += "hepatic_impairment"
            if (low.contains("ulcera") || low.contains("hemorragia digestiva")) flags += "gi_ulcer_history"
            if (low.contains("asma")) flags += "asthma_nasal_polyps"
            if (low.contains("embaraz")) flags += "pregnancy"
            if (low.contains("lactanc")) flags += "lactation"
        }

        val cleanCode = diagnosisCode?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
        return GuardiaPatientContextInput(
            ageYears = ageYears,
            isPregnant = "pregnancy" in flags,
            isLactating = "lactation" in flags,
            allergyClasses = allergyTokens.toList(),
            cie10Codes = listOfNotNull(cleanCode),
            clinicalFlags = flags.filterNot { it == "pregnancy" || it == "lactation" },
        )
    }

    private companion object {
        val ARA_CLASS_REGEX = Regex("\\bara(?:[\\s-]*(?:ii|2))?\\b")
        val HTA_FLAG_REGEX = Regex("\\bhta\\b")
        val IAM_FLAG_REGEX = Regex("\\biam\\b")
        val CKD_ABBR_REGEX = Regex("\\b(?:irc|erc)\\b")
    }
}

data class RegimenEvaluationRequest(
    val patientId: String,
    val candidateDrugs: List<RegimenDrugInput>,
    val comedicationDrugs: List<RegimenDrugInput>,
    val patientContext: GuardiaPatientContextInput,
)

data class GuardiaInteractionAlert(
    val interactionId: String,
    val scope: String,
    val leftDrugId: String,
    val leftInnEs: String,
    val leftRole: String,
    val rightDrugId: String,
    val rightInnEs: String,
    val rightRole: String,
    val interactionType: String,
    val severityTier: String,
    val clinicalConsequence: String,
    val onsetWindow: String = "",
    val actionNow: String,
    val monitoringRequired: String = "",
    val mechanism: String = "",
    val aucrOrMagnitude: String? = null,
    val sourceChapterId: String = "",
    val sourcePages: String = "",
)

data class GuardiaDuplicationAlert(
    val duplicationType: String,
    val severityTier: String,
    val sharedCode: String,
    val sharedLabel: String,
    val drugAInnEs: String? = null,
    val drugBInnEs: String? = null,
    val clinicalMessage: String,
)

data class GuardiaContextAlert(
    val ruleId: String,
    val regimenRole: String,
    val targetDrugId: String,
    val targetInnEs: String,
    val contextDomain: String,
    val conditionKey: String,
    val conditionLabelEs: String,
    val thresholdSpec: String,
    val severityTier: String,
    val clinicalConsequence: String,
    val doseAdjustmentRule: String,
    val actionNow: String,
    val monitoringRequired: String = "",
    val sourceChapterId: String = "",
    val sourcePages: String = "",
)

data class GuardiaRedFlagAdr(
    val adrId: String,
    val regimenRole: String,
    val targetDrugId: String,
    val targetInnEs: String,
    val organSystem: String,
    val reactionNameEs: String,
    val guardiaAlertTier: String,
    val actionNow: String,
)

data class GuardiaJustifiedAlternative(
    val alternativeId: String,
    val problematicDrugId: String,
    val problematicInnEs: String,
    val blockingScenarioEs: String,
    val alternativeDrugId: String,
    val alternativeInnEs: String,
    val clinicalJustification: String,
    val metabolicOrSafetyAdvantage: String,
    val crossReactivityStatus: String,
    /** blocking_scenario_key in evaluate_treatment_guardia. Never infer this from localized text. */
    val triggerCode: String = "",
) {
    fun matches(drugId: String, trigger: String): Boolean =
        problematicDrugId.isNotBlank() && problematicDrugId == drugId &&
            triggerCode.isNotBlank() && triggerCode == trigger && triggerCode == triggerCode.trim() &&
            alternativeId.isNotBlank() && alternativeDrugId.isNotBlank() && alternativeDrugId != drugId &&
            problematicInnEs.isNotBlank() && alternativeInnEs.isNotBlank()
}

data class GuardiaUnresolvedItem(
    val regimenRole: String,
    val rawName: String,
    val reason: String,
)

data class RegimenEvaluationResult(
    val publishedOnly: Boolean = true,
    val pendingApprovalCount: Int = 0,
    val overallDecision: GuardiaDecisionTier = GuardiaDecisionTier.CLEAR,
    val requiresOverrideReason: Boolean = false,
    val resolvedCount: Int = 0,
    val unresolvedCount: Int = 0,
    val unresolvedItems: List<GuardiaUnresolvedItem> = emptyList(),
    val interactions: List<GuardiaInteractionAlert> = emptyList(),
    val duplicationAlerts: List<GuardiaDuplicationAlert> = emptyList(),
    val patientContextAlerts: List<GuardiaContextAlert> = emptyList(),
    val guardiaRedFlagAdrs: List<GuardiaRedFlagAdr> = emptyList(),
    val justifiedAlternatives: List<GuardiaJustifiedAlternative> = emptyList(),
    val coverageVerified: Boolean = false,
    /** Only populated after a separate evaluation of the substituted regimen. */
    val verifiedAlternatives: List<GuardiaJustifiedAlternative> = emptyList(),
) {
    fun hasTrigger(alt: GuardiaJustifiedAlternative): Boolean =
        patientContextAlerts.any { alt.matches(it.targetDrugId, it.conditionKey) } ||
            interactions.any { alt.matches(it.leftDrugId, it.interactionId) || alt.matches(it.rightDrugId, it.interactionId) } ||
            guardiaRedFlagAdrs.any { alt.matches(it.targetDrugId, it.adrId) }

    val hasFullCoverage: Boolean
        get() = coverageVerified && publishedOnly && pendingApprovalCount == 0 && resolvedCount > 0 &&
            unresolvedCount == 0 && unresolvedItems.isEmpty() &&
            overallDecision != GuardiaDecisionTier.INCOMPLETE_COVERAGE &&
            overallDecision != GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL

    val allowsReplacement: Boolean
        get() = hasFullCoverage && !requiresOverrideReason &&
            (overallDecision == GuardiaDecisionTier.CLEAR || overallDecision == GuardiaDecisionTier.MODERATE_MONITOR) &&
            interactions.all { it.severityTier in NON_BLOCKING_TIERS } &&
            patientContextAlerts.all { it.severityTier in NON_BLOCKING_TIERS } &&
            duplicationAlerts.all { it.severityTier in NON_BLOCKING_TIERS }

    private companion object {
        val NON_BLOCKING_TIERS = setOf("moderate_monitor", "minor", "precaution")
    }

    val totalBlockingAlertsCount: Int
        get() = interactions.count { it.severityTier in setOf("contraindicated", "major_action_required") } +
            patientContextAlerts.count { it.severityTier in setOf("contraindicated", "major_action_required") } +
            duplicationAlerts.count { it.severityTier in setOf("contraindicated", "major_action_required") }
}
