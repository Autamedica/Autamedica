package com.autamedica.android.presentation.doctors.prescriptions

import androidx.annotation.StringRes
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.GuardiaContextAlert
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import java.util.Locale

/**
 * Six clinician-action labels approved in issue #1431 and required inline on prescription alerts
 * (issue #1474). Each label answers "what do I do?" with its condition on the same line.
 */
enum class SafetyActionLabel {
    NO_DAR,
    EVITAR,
    NO_SIRVE,
    AJUSTAR_DOSIS,
    SEPARAR_HORARIOS,
    VIGILAR,
    ;

    @StringRes
    fun labelRes(): Int = when (this) {
        NO_DAR -> R.string.rx_action_label_no_dar
        EVITAR -> R.string.rx_action_label_evitar
        NO_SIRVE -> R.string.rx_action_label_no_sirve
        AJUSTAR_DOSIS -> R.string.rx_action_label_ajustar_dosis
        SEPARAR_HORARIOS -> R.string.rx_action_label_separar_horarios
        VIGILAR -> R.string.rx_action_label_vigilar
    }

    fun toSeverityBadgeLevel(): SeverityBadgeLevel = when (this) {
        NO_DAR -> SeverityBadgeLevel.CONTRAINDICATED
        EVITAR -> SeverityBadgeLevel.MAJOR
        AJUSTAR_DOSIS,
        SEPARAR_HORARIOS, -> SeverityBadgeLevel.INFO
        NO_SIRVE,
        VIGILAR, -> SeverityBadgeLevel.NEUTRAL
    }

    val isBlocking: Boolean
        get() = this == NO_DAR || this == EVITAR
}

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
    val triggerCode: String = "",
)

internal data class SafetyAlertDetail(
    val risk: String,
    val conduct: String,
    val adjustment: String?,
)

data class SafetyAlertCard(
    val id: String,
    val kind: SafetyAlertKind,
    val drugNames: List<String>,
    /** Explicit context, duplication label or reaction. Interactions have no structured condition. */
    val condition: String = "",
    /** Full localized consequence, shown on expand. */
    val detailConsequence: String,
    /** Full localized conduct, shown on expand. */
    val detailAction: String,
    val detailAdjustment: String? = null,
    val drugIds: List<String> = emptyList(),
    val sourceLines: List<String> = emptyList(),
    val suggestions: List<SafetyAlertSuggestion> = emptyList(),
    /** Approved action label (issue #1431) rendered inline alongside [inlineCondition]. */
    val actionLabel: SafetyActionLabel = SafetyActionLabel.VIGILAR,
    /** Concise single-line clinical condition rendered on the same line as [actionLabel]. */
    val inlineCondition: String = condition,
) {
    val identity = drugNames.filter { it.isNotBlank() }.joinToString(" + ")
    val title = listOf(identity, condition).filter { it.isNotBlank() }.distinct().joinToString(" · ")
    val suggestion get() = suggestions.firstOrNull()
    val what get() = SafetyAlertsModel.firstSentence(detailConsequence)

    // Only the collapsed row needs a preview from prose. Expansion replaces that preview
    // with the complete clinical fields, including any sentence truncated by the row.
    fun rowCondition(label: String): String {
        val preview = condition.ifBlank { inlineCondition }.removePrefix("$identity: ")
        if (preview.removeSuffix(".").equals(identity, ignoreCase = true)) return ""
        if (preview.startsWith("$label ", ignoreCase = true) || preview.startsWith("$label: ", ignoreCase = true)) {
            return preview.drop(label.length).trimStart(':', ' ').substringBefore(';')
        }
        return preview
    }

    internal fun expandedDetail(): SafetyAlertDetail {
        // Compare whole leading sentences within this card only. Never compare truncated
        // previews, substrings or fields from different alerts. Keep conduct under its label.
        val shown = listOf(identity, condition, title).mapTo(mutableSetOf()) { it.removeSuffix(".") }
        fun distinctText(text: String): String {
            val sentences = SENTENCE_BREAK.split(text.removePrefix("$identity: ").removePrefix("$condition: "))
            val remaining = sentences.dropWhile { it.removeSuffix(".") in shown }
            remaining.forEach { shown += it.removeSuffix(".") }
            return remaining.joinToString(" ")
        }
        val conduct = distinctText(detailAction)
        val risk = distinctText(detailConsequence)
        val adjustment = detailAdjustment?.let { distinctText(it) }?.takeIf { it.isNotBlank() }
        return SafetyAlertDetail(risk, conduct, adjustment)
    }
}

private val SENTENCE_BREAK = Regex("""(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])""")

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
        if (kind == null) cards else cards.filter { it.kind == kind }

    companion object {
        val EMPTY = SafetyAlertsModel(emptyList(), SafetyAlertCounts())

        fun from(evaluation: RegimenEvaluationResult, locale: Locale): SafetyAlertsModel {
            val cards = mutableListOf<SafetyAlertCard>()

            evaluation.interactions.forEach { inter ->
                val loc = VademecumGuardiaLocalizer.localizeInteraction(inter, locale)
                val left = VademecumGuardiaLocalizer.drugName(inter.leftInnEs, locale = locale)
                val right = VademecumGuardiaLocalizer.drugName(inter.rightInnEs, locale = locale)
                val kind = kindOf(inter.severityTier)
                val consequence = cleanText(loc.consequence)
                val action = cleanText(loc.actionNow)
                val interSuggestions = suggestionsFor(
                    evaluation = evaluation,
                    drugIds = listOf(inter.leftDrugId, inter.rightDrugId),
                    triggerCode = inter.interactionId,
                    locale = locale,
                )
                val resolvedActionLabel = classifySafetyActionLabel(
                    kind = kind,
                    actionText = action,
                    consequenceText = consequence,
                    adjustmentText = null,
                )
                val resolvedCondition = buildInlineCondition(
                    actionLabel = resolvedActionLabel,
                    actionText = action,
                    consequenceText = consequence,
                    adjustmentText = null,
                    conditionHeader = null,
                )
                cards += SafetyAlertCard(
                    id = "int:${inter.interactionId}:${inter.leftDrugId}:${inter.rightDrugId}",
                    kind = kind,
                    detailConsequence = consequence,
                    detailAction = action,
                    drugIds = listOf(inter.leftDrugId, inter.rightDrugId),
                    drugNames = listOf(left, right),
                    sourceLines = sourceLines(inter.sourceChapterId, inter.sourcePages),
                    suggestions = interSuggestions,
                    actionLabel = resolvedActionLabel,
                    inlineCondition = resolvedCondition,
                )
            }

            evaluation.patientContextAlerts.forEach { ctx ->
                cards += contextCard(ctx, evaluation, locale)
            }

            // The same pair can trigger both an interaction and an independent duplication.
            evaluation.duplicationAlerts.forEachIndexed { index, dup ->
                val d = VademecumGuardiaLocalizer.localizeDuplication(dup, locale)
                val message = cleanText(d.message)
                val names = listOfNotNull(dup.drugAInnEs, dup.drugBInnEs)
                    .map { VademecumGuardiaLocalizer.drugName(it, locale = locale) }
                val dupActionLabel = classifySafetyActionLabel(
                    kind = SafetyAlertKind.DUPLICATION,
                    actionText = message,
                    consequenceText = message,
                    adjustmentText = null,
                )
                cards += SafetyAlertCard(
                    id = "dup:$index:${dup.duplicationType}:${dup.sharedCode}",
                    kind = SafetyAlertKind.DUPLICATION,
                    condition = d.label,
                    detailConsequence = if (names.size == 2) {
                        message.replace(" (${names.joinToString(" + ")})", "")
                    } else {
                        message
                    },
                    detailAction = "",
                    drugNames = names,
                    actionLabel = dupActionLabel,
                    inlineCondition = firstSentence(message),
                )
            }

            cards += adrCards(evaluation, locale)

            val sorted = cards.sortedBy { it.kind.ordinal }
            val counts = SafetyAlertCounts(
                contraindicated = sorted.count { it.kind == SafetyAlertKind.CONTRAINDICATED },
                major = sorted.count { it.kind == SafetyAlertKind.MAJOR },
                moderate = sorted.count { it.kind == SafetyAlertKind.MODERATE },
                duplication = sorted.count { it.kind == SafetyAlertKind.DUPLICATION },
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
                triggerCode = ctx.conditionKey,
                locale = locale,
            )
            val resolvedActionLabel = classifySafetyActionLabel(
                kind = kind,
                actionText = action,
                consequenceText = consequence,
                adjustmentText = adjustment,
            )
            val resolvedCondition = buildInlineCondition(
                actionLabel = resolvedActionLabel,
                actionText = action,
                consequenceText = consequence,
                adjustmentText = adjustment,
                conditionHeader = condition.takeIf { it.isNotBlank() },
            )
            return SafetyAlertCard(
                id = "ctx:${ctx.ruleId}:${ctx.targetDrugId}",
                kind = kind,
                condition = condition,
                detailConsequence = consequence,
                detailAction = action,
                detailAdjustment = adjustment,
                drugIds = listOf(ctx.targetDrugId),
                drugNames = listOf(cleanText(loc.drugName)),
                sourceLines = sourceLines(ctx.sourceChapterId, ctx.sourcePages),
                suggestions = ctxSuggestions,
                actionLabel = resolvedActionLabel,
                inlineCondition = resolvedCondition,
            )
        }

        /** Only the same clinical record can span drugs. Localized prose is not an identifier. */
        private fun adrCards(evaluation: RegimenEvaluationResult, locale: Locale): List<SafetyAlertCard> {
            val groups = evaluation.guardiaRedFlagAdrs.groupBy { adr ->
                adr.copy(regimenRole = "", targetDrugId = "", targetInnEs = "")
            }
            return groups.values.mapIndexed { index, adrs ->
                val first = adrs.first()
                val loc = VademecumGuardiaLocalizer.localizeAdr(first, locale)
                val reaction = cleanText(loc.reactionName)
                val action = cleanText(loc.actionNow)
                val names = adrs.map { VademecumGuardiaLocalizer.drugName(it.targetInnEs, locale = locale) }.distinct()
                // Grouped reactions must retain the original (drug, ADR) pair.
                val adrSuggestions = adrs.flatMap { adr ->
                    suggestionsFor(evaluation, listOf(adr.targetDrugId), adr.adrId, locale)
                }.distinct()
                val adrActionLabel = classifySafetyActionLabel(
                    kind = SafetyAlertKind.ADR,
                    actionText = action,
                    consequenceText = reaction,
                    adjustmentText = null,
                    guardiaAlertTier = first.guardiaAlertTier,
                )
                SafetyAlertCard(
                    id = "adr:$index:${first.adrId}",
                    kind = SafetyAlertKind.ADR,
                    condition = reaction,
                    detailConsequence = "",
                    detailAction = action,
                    drugIds = adrs.map { it.targetDrugId }.distinct(),
                    drugNames = names,
                    suggestions = adrSuggestions,
                    actionLabel = adrActionLabel,
                    inlineCondition = reaction.ifBlank { firstSentence(action) },
                )
            }
        }

        private fun suggestionsFor(
            evaluation: RegimenEvaluationResult,
            drugIds: List<String>,
            triggerCode: String,
            locale: Locale,
        ): List<SafetyAlertSuggestion> {
            if (!evaluation.hasFullCoverage) return emptyList()
            return evaluation.verifiedAlternatives.filter { alt ->
                alt in evaluation.justifiedAlternatives && drugIds.any { alt.matches(it, triggerCode) }
            }.map { alt ->
                SafetyAlertSuggestion(
                    triggerCode = alt.triggerCode,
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

        private const val MAX_WHAT_CHARS = 170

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

        private val INEFFECTIVE_ACTION_REGEX = Regex(
            """\b(?:ineficaz|ineficacia|inefic[aá]cia|no\s+sirve|n[aã]o\s+serve|no\s+antagoniza|n[aã]o\s+antagoniza|sin\s+efecto|sem\s+efeito|p[eé]rdida\s+total\s+de\s+eficacia|perda\s+total\s+de\s+efic[aá]cia|no\s+indicado\s+para\s+revertir|n[aã]o\s+indicado\s+para\s+reverter|antagonismo\s+completo|anula\s+(?:el|o)\s+efecto|anula\s+o\s+efeito)\b""",
            RegexOption.IGNORE_CASE,
        )

        private val SEPARATE_SCHEDULE_REGEX = Regex(
            """\b(?:separar|espaciar|espa[cç]ar|distanciar|intervalo\s+de\s+\d|horas?\s+(?:antes|despu[eé]s|ap[oó]s|depois)|\d+\s*h(?:oras?)?\s*(?:antes|despu[eé]s|ap[oó]s|depois|entre))\b""",
            RegexOption.IGNORE_CASE,
        )

        private val ADJUST_DOSE_REGEX = Regex(
            """\b(?:ajustar\s+(?:la\s+|a\s+)?dos(?:is|e)|ajuste\s+de\s+dos(?:is|e)|reducir\s+(?:la\s+)?dosis|reduzir\s+(?:a\s+)?dose|reducir\s+a\s+\d|reduzir\s+para\s+\d|disminuir\s+(?:la\s+)?dosis|diminuir\s+(?:a\s+)?dose|dosis\s+m[aá]xima|dose\s+m[aá]xima|m[aá]x\.?\s*\d|iniciar\s+con\s+\d|iniciar\s+com\s+\d|mitad\s+de\s+(?:la\s+)?dosis|metade\s+da\s+dose)\b""",
            RegexOption.IGNORE_CASE,
        )

        private val AVOID_VERB_REGEX = Regex(
            """\b(?:evitar|contraindicad[oa]|no\s+administrar|n[aã]o\s+administrar|no\s+usar|n[aã]o\s+usar|suspender)\b""",
            RegexOption.IGNORE_CASE,
        )

        /**
         * Maps an existing Guardia alert to one of the six approved physician action labels
         * without altering underlying clinical text or severity gates.
         */
        internal fun classifySafetyActionLabel(
            kind: SafetyAlertKind,
            actionText: String,
            consequenceText: String,
            adjustmentText: String?,
            guardiaAlertTier: String = "",
        ): SafetyActionLabel {
            // A red flag takes precedence over any words in the localized instructions.
            // NO_DAR is reserved for contraindications and triggers a separate confirmation.
            if (kind == SafetyAlertKind.ADR && guardiaAlertTier.trim().equals("red_flag_stop_immediately", ignoreCase = true)) {
                return SafetyActionLabel.EVITAR
            }
            val combined = "$actionText $consequenceText"
            val adj = adjustmentText.orEmpty()
            return when {
                INEFFECTIVE_ACTION_REGEX.containsMatchIn(combined) -> SafetyActionLabel.NO_SIRVE
                kind != SafetyAlertKind.CONTRAINDICATED && (
                    SEPARATE_SCHEDULE_REGEX.containsMatchIn(actionText) ||
                        SEPARATE_SCHEDULE_REGEX.containsMatchIn(adj)
                    ) -> SafetyActionLabel.SEPARAR_HORARIOS
                kind != SafetyAlertKind.CONTRAINDICATED && (
                    ADJUST_DOSE_REGEX.containsMatchIn(actionText) ||
                        (adj.isNotBlank() && !AVOID_VERB_REGEX.containsMatchIn(adj) && ADJUST_DOSE_REGEX.containsMatchIn(adj))
                    ) -> SafetyActionLabel.AJUSTAR_DOSIS
                kind == SafetyAlertKind.CONTRAINDICATED -> SafetyActionLabel.NO_DAR
                kind == SafetyAlertKind.MAJOR || kind == SafetyAlertKind.DUPLICATION -> SafetyActionLabel.EVITAR
                else -> SafetyActionLabel.VIGILAR
            }
        }

        internal fun buildInlineCondition(
            actionLabel: SafetyActionLabel,
            actionText: String,
            consequenceText: String,
            adjustmentText: String?,
            conditionHeader: String?,
        ): String {
            val primary = when (actionLabel) {
                SafetyActionLabel.AJUSTAR_DOSIS ->
                    adjustmentText?.takeIf { it.isNotBlank() } ?: actionText.ifBlank { consequenceText }
                SafetyActionLabel.SEPARAR_HORARIOS ->
                    actionText.ifBlank { adjustmentText.orEmpty() }.ifBlank { consequenceText }
                SafetyActionLabel.NO_DAR,
                SafetyActionLabel.EVITAR,
                SafetyActionLabel.NO_SIRVE,
                SafetyActionLabel.VIGILAR, ->
                    actionText.ifBlank { consequenceText }
            }
            val concise = firstSentence(primary)
            val header = conditionHeader?.trim().orEmpty()
            return if (header.isNotBlank() && concise.isNotBlank() && !concise.contains(header, ignoreCase = true)) {
                firstSentence("$header: $concise")
            } else {
                concise.ifBlank { header }
            }
        }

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
