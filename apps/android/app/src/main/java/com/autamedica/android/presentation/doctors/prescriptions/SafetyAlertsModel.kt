package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.GuardiaContextAlert
import com.autamedica.android.domain.model.GuardiaDuplicationAlert
import com.autamedica.android.domain.model.GuardiaInteractionAlert
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import java.util.Locale

fun SafetyAlertKind.isDefaultExpandedAlert(): Boolean =
    this == SafetyAlertKind.CONTRAINDICATED || this == SafetyAlertKind.MAJOR

fun SafetyAlertKind.isCompactRowAlert(): Boolean =
    this == SafetyAlertKind.ADR

fun buildClinicalContextSummaryParts(
    context: GuardiaPatientContextInput,
    comedicationCount: Int,
    pregnantLabel: String,
    lactatingLabel: String,
    hepaticLabel: String,
    egfrFormatter: (Int) -> String,
    comedCountFormatter: (Int) -> String,
): List<String> = buildList {
    if (context.isPregnant) add(pregnantLabel)
    if (context.isLactating) add(lactatingLabel)
    if (!context.hepaticChildPugh.isNullOrBlank()) add(hepaticLabel)
    context.egfrMlMin?.toInt()?.takeIf { it > 0 }?.let { add(egfrFormatter(it)) }
    if (comedicationCount > 0) add(comedCountFormatter(comedicationCount))
}

fun clinicalSeverityLabelRes(severity: ClinicalSeverity): Int = when (severity) {
    ClinicalSeverity.CONTRAINDICATED -> R.string.rx_vademecum_severity_contraindicated
    ClinicalSeverity.HIGH -> R.string.rx_vademecum_severity_high
    ClinicalSeverity.MODERATE -> R.string.rx_vademecum_severity_moderate
    ClinicalSeverity.LOW -> R.string.rx_vademecum_severity_low
    ClinicalSeverity.NONE -> R.string.rx_vademecum_severity_none
}

/**
 * Presentation-only model for the safety alerts panel.
 *
 * It re-arranges what the Guardia engine already returned (grouping, ordering, short summary line,
 * internal-reference stripping). It never creates, edits or drops clinical content: the full
 * localized text of every alert stays available in the expanded detail.
 */
enum class SafetyAlertKind {
    CONTRAINDICATED,
    MAJOR,
    MODERATE,
    DUPLICATION,
    ADR,
}

data class SafetyAlertSuggestion(
    val problematicDrugId: String,
    val problematicName: String,
    val problematicInnEs: String,
    val alternativeDrugId: String,
    val alternativeInnEs: String,
    val alternativeName: String,
)

data class SafetyAlertCard(
    val id: String,
    /** Highest-severity kind of the card. */
    val kind: SafetyAlertKind,
    /** Every kind the card represents (e.g. an interaction card that absorbed a duplication). */
    val includes: Set<SafetyAlertKind>,
    val title: String,
    /** Line 1: what happens (first sentence of the localized consequence). */
    val what: String,
    /** Line 2: what to do (first sentence of the localized conduct). */
    val action: String,
    /** Full localized consequence, shown on expand. */
    val detailConsequence: String,
    /** Full localized conduct, shown on expand. */
    val detailAction: String,
    val detailAdjustment: String? = null,
    val duplicationNotes: List<String> = emptyList(),
    val drugIds: List<String> = emptyList(),
    val drugNames: List<String> = emptyList(),
    val sourceLines: List<String> = emptyList(),
    val suggestion: SafetyAlertSuggestion? = null,
    val suggestions: List<SafetyAlertSuggestion> = listOfNotNull(suggestion),
)

data class SafetyAlertCounts(
    val contraindicated: Int = 0,
    val major: Int = 0,
    val moderate: Int = 0,
    val duplication: Int = 0,
    val adr: Int = 0,
) {
    val blocking: Int get() = contraindicated + major
    val total: Int get() = contraindicated + major + moderate + duplication + adr
}

data class SafetyAlertsModel(
    val cards: List<SafetyAlertCard>,
    val counts: SafetyAlertCounts,
) {
    fun cardsFor(kind: SafetyAlertKind?): List<SafetyAlertCard> =
        if (kind == null) cards else cards.filter { kind in it.includes }

    companion object {
        val EMPTY = SafetyAlertsModel(emptyList(), SafetyAlertCounts())

        private val BLOCKING_TIERS = setOf("contraindicated", "major_action_required")

        fun from(evaluation: RegimenEvaluationResult, locale: Locale): SafetyAlertsModel {
            val cards = mutableListOf<SafetyAlertCard>()
            val usedDuplications = mutableSetOf<Int>()

            evaluation.interactions.forEach { inter ->
                val loc = VademecumGuardiaLocalizer.localizeInteraction(inter, locale)
                val left = VademecumGuardiaLocalizer.drugName(inter.leftInnEs, locale = locale)
                val right = VademecumGuardiaLocalizer.drugName(inter.rightInnEs, locale = locale)
                val kind = kindOf(inter.severityTier)
                val dupIdx = evaluation.duplicationAlerts.indexOfFirst { dup ->
                    pairMatches(inter, dup)
                }.takeIf { it >= 0 && it !in usedDuplications }
                val dupNotes = dupIdx?.let {
                    usedDuplications += it
                    val d = VademecumGuardiaLocalizer.localizeDuplication(evaluation.duplicationAlerts[it], locale)
                    listOf("${d.label}: ${cleanText(d.message)}")
                }.orEmpty()
                val consequence = cleanText(loc.consequence)
                val action = cleanText(loc.actionNow)
                val interSuggestions = suggestionsFor(
                    evaluation = evaluation,
                    drugIds = listOf(inter.leftDrugId, inter.rightDrugId),
                    innNames = listOf(inter.leftInnEs, inter.rightInnEs),
                    locale = locale,
                )
                cards += SafetyAlertCard(
                    id = "int:${inter.interactionId}:${inter.leftDrugId}:${inter.rightDrugId}",
                    kind = kind,
                    includes = buildSet {
                        add(kind)
                        if (dupIdx != null) add(SafetyAlertKind.DUPLICATION)
                    },
                    title = "$left + $right",
                    what = firstSentence(consequence),
                    action = firstSentence(action),
                    detailConsequence = consequence,
                    detailAction = action,
                    duplicationNotes = dupNotes,
                    drugIds = listOf(inter.leftDrugId, inter.rightDrugId),
                    drugNames = listOf(left, right),
                    sourceLines = sourceLines(inter.sourceChapterId, inter.sourcePages),
                    suggestion = interSuggestions.firstOrNull(),
                    suggestions = interSuggestions,
                )
            }

            evaluation.patientContextAlerts.forEach { ctx ->
                cards += contextCard(ctx, evaluation, locale)
            }

            evaluation.duplicationAlerts.forEachIndexed { index, dup ->
                if (index in usedDuplications) return@forEachIndexed
                val d = VademecumGuardiaLocalizer.localizeDuplication(dup, locale)
                val message = cleanText(d.message)
                val names = listOfNotNull(dup.drugAInnEs, dup.drugBInnEs)
                    .map { VademecumGuardiaLocalizer.drugName(it, locale = locale) }
                cards += SafetyAlertCard(
                    id = "dup:$index:${dup.duplicationType}:${dup.sharedCode}",
                    kind = SafetyAlertKind.DUPLICATION,
                    includes = setOf(SafetyAlertKind.DUPLICATION),
                    title = d.label,
                    what = firstSentence(message),
                    action = "",
                    detailConsequence = message,
                    detailAction = "",
                    drugNames = names,
                )
            }

            cards += adrCards(evaluation, locale)

            val sorted = cards.sortedBy { it.kind.ordinal }
            val counts = SafetyAlertCounts(
                contraindicated = evaluation.interactions.count { kindOf(it.severityTier) == SafetyAlertKind.CONTRAINDICATED } +
                    evaluation.patientContextAlerts.count { kindOf(it.severityTier) == SafetyAlertKind.CONTRAINDICATED },
                major = evaluation.interactions.count { kindOf(it.severityTier) == SafetyAlertKind.MAJOR } +
                    evaluation.patientContextAlerts.count { kindOf(it.severityTier) == SafetyAlertKind.MAJOR },
                moderate = evaluation.interactions.count { kindOf(it.severityTier) == SafetyAlertKind.MODERATE } +
                    evaluation.patientContextAlerts.count { kindOf(it.severityTier) == SafetyAlertKind.MODERATE },
                duplication = evaluation.duplicationAlerts.size,
                adr = sorted.count { it.kind == SafetyAlertKind.ADR },
            )
            return SafetyAlertsModel(sorted, counts)
        }

        private fun kindOf(tier: String): SafetyAlertKind = when (tier.trim().lowercase(Locale.ROOT)) {
            "contraindicated" -> SafetyAlertKind.CONTRAINDICATED
            "major_action_required" -> SafetyAlertKind.MAJOR
            else -> SafetyAlertKind.MODERATE
        }

        private fun contextCard(
            ctx: GuardiaContextAlert,
            evaluation: RegimenEvaluationResult,
            locale: Locale,
        ): SafetyAlertCard {
            val loc = VademecumGuardiaLocalizer.localizeContextAlert(ctx, locale)
            val kind = kindOf(ctx.severityTier)
            val consequence = cleanText(loc.consequence)
            val action = cleanText(loc.actionNow)
            val adjustment = cleanText(loc.doseAdjustmentRule).takeIf { it.isNotBlank() }
            val condition = cleanText(loc.conditionLabel)
            val ctxSuggestions = suggestionsFor(
                evaluation = evaluation,
                drugIds = listOf(ctx.targetDrugId),
                innNames = listOf(ctx.targetInnEs),
                locale = locale,
            )
            return SafetyAlertCard(
                id = "ctx:${ctx.ruleId}:${ctx.targetDrugId}",
                kind = kind,
                includes = setOf(kind),
                title = listOf(cleanText(loc.drugName), condition).filter { it.isNotBlank() }.joinToString(" · "),
                what = firstSentence(consequence),
                action = firstSentence(action),
                detailConsequence = consequence,
                detailAction = action,
                detailAdjustment = adjustment,
                drugIds = listOf(ctx.targetDrugId),
                drugNames = listOf(cleanText(loc.drugName)),
                sourceLines = sourceLines(ctx.sourceChapterId, ctx.sourcePages),
                suggestion = ctxSuggestions.firstOrNull(),
                suggestions = ctxSuggestions,
            )
        }

        /** Groups identical reaction + conduct across drugs into a single card before capping. */
        private fun adrCards(evaluation: RegimenEvaluationResult, locale: Locale): List<SafetyAlertCard> {
            val groups = LinkedHashMap<String, MutableList<com.autamedica.android.domain.model.GuardiaRedFlagAdr>>()
            evaluation.guardiaRedFlagAdrs.forEach { adr ->
                val loc = VademecumGuardiaLocalizer.localizeAdr(adr, locale)
                val key = (cleanText(loc.reactionName) + "|" + cleanText(loc.actionNow)).lowercase(Locale.ROOT)
                groups.getOrPut(key) { mutableListOf() } += adr
            }
            return groups.entries.take(MAX_ADR).mapIndexed { index, (_, adrs) ->
                val locs = adrs.map { VademecumGuardiaLocalizer.localizeAdr(it, locale) }
                val reaction = cleanText(locs.first().reactionName)
                val action = cleanText(locs.first().actionNow)
                val names = locs.map { it.drugName }.distinct()
                val adrSuggestions = suggestionsFor(
                    evaluation = evaluation,
                    drugIds = adrs.map { it.targetDrugId },
                    innNames = adrs.map { it.targetInnEs },
                    locale = locale,
                )
                SafetyAlertCard(
                    id = "adr:$index:${adrs.first().adrId}",
                    kind = SafetyAlertKind.ADR,
                    includes = setOf(SafetyAlertKind.ADR),
                    title = reaction,
                    what = names.joinToString(" + "),
                    action = firstSentence(action),
                    detailConsequence = reaction,
                    detailAction = action,
                    drugIds = adrs.map { it.targetDrugId }.distinct(),
                    drugNames = names,
                    suggestion = adrSuggestions.firstOrNull(),
                    suggestions = adrSuggestions,
                )
            }
        }

        private fun pairMatches(inter: GuardiaInteractionAlert, dup: GuardiaDuplicationAlert): Boolean {
            val a = dup.drugAInnEs?.trim()?.lowercase(Locale.ROOT) ?: return false
            val b = dup.drugBInnEs?.trim()?.lowercase(Locale.ROOT) ?: return false
            val l = inter.leftInnEs.trim().lowercase(Locale.ROOT)
            val r = inter.rightInnEs.trim().lowercase(Locale.ROOT)
            return (a == l && b == r) || (a == r && b == l)
        }

        private fun suggestionsFor(
            evaluation: RegimenEvaluationResult,
            drugIds: List<String>,
            innNames: List<String>,
            locale: Locale,
        ): List<SafetyAlertSuggestion> {
            val names = innNames.map { it.trim().lowercase(Locale.ROOT) }
            return evaluation.justifiedAlternatives.filter { a ->
                a.problematicDrugId in drugIds || a.problematicInnEs.trim().lowercase(Locale.ROOT) in names
            }.map { alt ->
                SafetyAlertSuggestion(
                    problematicDrugId = alt.problematicDrugId,
                    problematicName = VademecumGuardiaLocalizer.drugName(alt.problematicInnEs, locale = locale),
                    problematicInnEs = alt.problematicInnEs,
                    alternativeDrugId = alt.alternativeDrugId,
                    alternativeInnEs = alt.alternativeInnEs,
                    alternativeName = VademecumGuardiaLocalizer.drugName(alt.alternativeInnEs, locale = locale),
                )
            }
        }

        private fun sourceLines(chapterId: String, pages: String): List<String> {
            val chapter = Regex("""\d+""").find(chapterId)?.value?.let { "cap. $it" }
            val line = listOfNotNull(chapter, pages.trim().takeIf { it.isNotEmpty() }).joinToString(" · ")
            return if (line.isBlank()) emptyList() else listOf(line)
        }

        private const val MAX_ADR = 3
        private const val MAX_WHAT_CHARS = 170

        private val SENTENCE_BREAK = Regex("""(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])""")

        /** First sentence of [text]; the full text always remains in the expanded detail. */
        internal fun firstSentence(text: String): String {
            val clean = text.trim()
            if (clean.isEmpty()) return clean
            val first = SENTENCE_BREAK.split(clean, limit = 2).first().trim()
            val bounded = if (first.length <= MAX_WHAT_CHARS) first else {
                val cut = first.lastIndexOf(' ', MAX_WHAT_CHARS).takeIf { it > 40 } ?: MAX_WHAT_CHARS
                first.substring(0, cut).trimEnd(',', ';', ':', ' ') + "…"
            }
            return bounded
        }

        // Internal book references (e.g. "Cuadro 42-2 (p. 1539)", "Cap. 42") must not leak to the UI;
        // they live in the "fonte" detail instead.
        private val TABLE_REF = Regex(
            """\(?\s*(?:\b(?:documentad[oa]s?\s+(?:en|em)|seg[uú]n|conforme(?:\s+a)?|ver|v[eé]ase|del|do|en|em|por)\s+)?\(?\s*\b(?:Cuadro|Quadro|Tabela|Tabla|Fig(?:ura)?)\s+\d+[-–]\d+\b(?:[,;\s]*(?:\(\s*pp?\.\s*\d[\d,;\s\-–]*\)|pp?\.\s*\d[\d,;\s\-–]*))?\s*\)?""",
            RegexOption.IGNORE_CASE,
        )
        private val CHAPTER_REF = Regex(
            """\(?\s*(?:\b(?:documentad[oa]s?\s+(?:en|em)|seg[uú]n|conforme(?:\s+a)?|ver|v[eé]ase|del|do|en|em|por)\s+)?\(?\s*\bCap(?:ítulo|itulo)?\.?\s*\d+\b(?:[,;\s]*(?:\(\s*pp?\.\s*\d[\d,;\s\-–]*\)|pp?\.\s*\d[\d,;\s\-–]*))?\s*\)?""",
            RegexOption.IGNORE_CASE,
        )
        private val PAGE_REF = Regex("""\(\s*pp?\.\s*\d[\d,;\s\-–]*\)|\bpp?\.\s*\d[\d,;\-–]*""", RegexOption.IGNORE_CASE)

        internal fun cleanText(raw: String): String {
            var t = raw
            t = TABLE_REF.replace(t, " ")
            t = CHAPTER_REF.replace(t, " ")
            t = PAGE_REF.replace(t, " ")
            t = t.replace(Regex("""[,;]\s*\)"""), ")")
            t = t.replace(Regex("""\(\s*[,;·\-–]*\s*\)"""), " ")
            t = t.replace(Regex("""\s+([,.;:])"""), "$1")
            t = t.replace(Regex("""\s{2,}"""), " ")
            return t.trim().trimEnd(',', ';', '·', '-', '–', ' ')
        }
    }
}
