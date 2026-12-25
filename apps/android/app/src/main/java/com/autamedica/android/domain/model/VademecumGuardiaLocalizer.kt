package com.autamedica.android.domain.model

import java.util.Locale

data class LocalizedGuardiaInteraction(
    val header: String,
    val consequence: String,
    val actionNow: String,
)

data class LocalizedGuardiaAdr(
    val drugName: String,
    val reactionName: String,
    val actionNow: String,
)

data class LocalizedGuardiaDuplication(
    val label: String,
    val message: String,
)

data class LocalizedGuardiaContextAlert(
    val header: String,
    val consequence: String,
    val doseAdjustmentRule: String,
    val actionNow: String,
    val drugName: String = "",
    val conditionLabel: String = "",
)

/**
 * Localizes Clinical Vademecum Guardia alerts, RAM advisories, severity labels, and
 * regimen scopes for presentation without exposing internal enum/snake_case codes.
 */
object VademecumGuardiaLocalizer {

    fun isPortuguese(locale: Locale = Locale.getDefault()): Boolean =
        locale.language.equals("pt", ignoreCase = true)

    fun severityLabel(severityTier: String, locale: Locale = Locale.getDefault()): String {
        val pt = isPortuguese(locale)
        return when (severityTier.trim().lowercase(Locale.ROOT)) {
            "contraindicated" -> if (pt) "Contraindicado" else "Contraindicado"
            "major_action_required" -> if (pt) "Interação grave — ação necessária" else "Interacción grave — acción requerida"
            "moderate_monitor" -> if (pt) "Atenção — monitorar" else "Precaución — monitorear"
            "clear" -> if (pt) "Sem alertas críticos" else "Sin alertas críticas"
            "incomplete_coverage" -> if (pt) "Cobertura incompleta" else "Cobertura incompleta"
            "pending_clinical_approval" -> if (pt) "Em revisão clínica" else "En revisión clínica"
            else -> if (pt) "Alerta clínico" else "Alerta clínica"
        }
    }

    fun contextSeverityLabel(severityTier: String, locale: Locale = Locale.getDefault()): String {
        val pt = isPortuguese(locale)
        return when (severityTier.trim().lowercase(Locale.ROOT)) {
            "contraindicated" -> if (pt) "Contraindicado" else "Contraindicado"
            "major_action_required" -> if (pt) "Alerta grave — ação necessária" else "Alerta grave — acción requerida"
            "moderate_monitor" -> if (pt) "Atenção — monitorar" else "Precaución — monitorear"
            else -> if (pt) "Alerta clínico" else "Alerta clínica"
        }
    }

    fun scopeLabel(scope: String, locale: Locale = Locale.getDefault()): String? {
        val pt = isPortuguese(locale)
        return when (scope.trim().lowercase(Locale.ROOT)) {
            "comedication_vs_comedication" ->
                if (pt) "entre medicações em uso" else "entre medicaciones en uso"
            "candidate_vs_comedication" ->
                if (pt) "receita × medicação em uso" else "receta × medicación en uso"
            "candidate_vs_candidate" ->
                if (pt) "entre medicamentos da receita" else "entre medicamentos de la receta"
            else -> null
        }
    }

    fun drugName(
        innEs: String,
        dcbPt: String? = null,
        locale: Locale = Locale.getDefault(),
    ): String {
        val cleanEs = innEs.trim()
        if (!isPortuguese(locale)) return cleanEs
        val cleanPt = dcbPt?.trim()?.takeIf { it.isNotEmpty() }
        if (cleanPt != null) return cleanPt
        return DRUG_NAME_PT_BY_LOWER[cleanEs.lowercase(Locale.ROOT)] ?: cleanEs
    }

    fun suggestionLabel(
        suggestion: VademecumIngredientSuggestion,
        locale: Locale = Locale.getDefault(),
    ): String {
        val name = drugName(suggestion.innEs, suggestion.dcbPt, locale)
        val localizedCategory = pharmacologicalClass(suggestion.category, locale)
        if (localizedCategory.isEmpty()) return "+ $name"
        return "+ $name ($localizedCategory)"
    }

    /**
     * Returns the pharmacological class/category formatted in the interface locale with proper
     * orthography and accents in both PT-BR and ES.
     */
    fun pharmacologicalClass(
        rawCategory: String,
        locale: Locale = Locale.getDefault(),
    ): String {
        val normalizedEs = normalizeClinicalSpanishAccents(rawCategory)
        if (normalizedEs.isEmpty()) return ""
        return if (isPortuguese(locale)) {
            translateClinicalSpanishToPtBr(normalizedEs)
        } else {
            normalizedEs
        }
    }

    internal fun normalizeClinicalSpanishAccents(raw: String): String {
        var text = raw.trim()
        if (text.isEmpty()) return text
        for ((pattern, replacement) in SPANISH_ORTHOGRAPHY_FIXES) {
            text = replacePreservingCase(text, pattern, replacement)
        }
        return text
    }

    fun localizeInteraction(
        alert: GuardiaInteractionAlert,
        locale: Locale = Locale.getDefault(),
    ): LocalizedGuardiaInteraction {
        val severity = severityLabel(alert.severityTier, locale)
        val left = drugName(alert.leftInnEs, locale = locale)
        val right = drugName(alert.rightInnEs, locale = locale)
        val scopeSuffix = scopeLabel(alert.scope, locale)?.let { " ($it)" }.orEmpty()
        val header = "$severity · $left + $right$scopeSuffix"

        if (!isPortuguese(locale)) {
            return LocalizedGuardiaInteraction(
                header = header,
                consequence = alert.clinicalConsequence,
                actionNow = alert.actionNow,
            )
        }

        val byId = INTERACTION_PT_BY_ID[alert.interactionId.trim().uppercase(Locale.ROOT)]
        if (byId != null) {
            return LocalizedGuardiaInteraction(
                header = header,
                consequence = byId.first,
                actionNow = byId.second,
            )
        }

        val matrixTranslated = translateNsaidMatrixInteraction(alert.clinicalConsequence, alert.actionNow)
        if (matrixTranslated != null) {
            return LocalizedGuardiaInteraction(
                header = header,
                consequence = matrixTranslated.first,
                actionNow = matrixTranslated.second,
            )
        }

        return LocalizedGuardiaInteraction(
            header = header,
            consequence = translateClinicalSpanishToPtBr(alert.clinicalConsequence),
            actionNow = translateClinicalSpanishToPtBr(alert.actionNow),
        )
    }

    fun localizeAdr(
        adr: GuardiaRedFlagAdr,
        locale: Locale = Locale.getDefault(),
    ): LocalizedGuardiaAdr {
        val drug = drugName(adr.targetInnEs, locale = locale)
        if (!isPortuguese(locale)) {
            return LocalizedGuardiaAdr(
                drugName = drug,
                reactionName = adr.reactionNameEs,
                actionNow = adr.actionNow,
            )
        }

        val byId = ADR_PT_BY_ID[adr.adrId.trim().uppercase(Locale.ROOT)]
        if (byId != null) {
            return LocalizedGuardiaAdr(
                drugName = drug,
                reactionName = byId.first,
                actionNow = byId.second,
            )
        }

        return LocalizedGuardiaAdr(
            drugName = drug,
            reactionName = translateClinicalSpanishToPtBr(adr.reactionNameEs),
            actionNow = translateClinicalSpanishToPtBr(adr.actionNow),
        )
    }

    fun localizeDuplication(
        dup: GuardiaDuplicationAlert,
        locale: Locale = Locale.getDefault(),
    ): LocalizedGuardiaDuplication {
        val pt = isPortuguese(locale)
        val type = dup.duplicationType.trim().lowercase(Locale.ROOT)
        val rawLabel = dup.sharedLabel.trim()
        val drugA = dup.drugAInnEs?.let { drugName(it, locale = locale) }
        val drugB = dup.drugBInnEs?.let { drugName(it, locale = locale) }

        return when (type) {
            "exact_ingredient_duplicate" -> {
                val activeName = drugName(rawLabel.ifBlank { dup.drugAInnEs.orEmpty() }, locale = locale)
                val label = if (pt) "Duplicidade de princípio ativo" else "Duplicación de principio activo"
                val message = if (pt) {
                    "Duplicação exata do princípio ativo $activeName no esquema terapêutico."
                } else {
                    "Duplicación exacta del principio activo $activeName en el esquema terapéutico."
                }
                LocalizedGuardiaDuplication(label = label, message = message)
            }
            "same_class_duplication" -> {
                val classLabel = if (pt) translateClinicalSpanishToPtBr(rawLabel) else rawLabel
                val pairSuffix = if (!drugA.isNullOrBlank() && !drugB.isNullOrBlank()) {
                    " ($drugA + $drugB)"
                } else {
                    ""
                }
                val label = classLabel.ifBlank {
                    if (pt) "Duplicidade terapêutica" else "Duplicidad terapéutica"
                }
                val message = if (pt) {
                    "Possível duplicidade terapêutica na classe $label$pairSuffix. Verifique a indicação clínica antes de combinar."
                } else {
                    dup.clinicalMessage
                }
                LocalizedGuardiaDuplication(label = label, message = message)
            }
            "triple_whammy_nephrotoxic_triad" -> {
                val label = if (pt) "Tríade nefrotóxica (Triple Whammy)" else "Tríada nefrotóxica (Triple Whammy)"
                val message = if (pt) {
                    "Combinação concomitante de inibidor do SRAA + diurético + AINE no tratamento completo: risco agudo de lesão renal aguda pré-renal/hemodinâmica e hipercalemia."
                } else {
                    dup.clinicalMessage
                }
                LocalizedGuardiaDuplication(label = label, message = message)
            }
            else -> {
                val label = when {
                    rawLabel.isBlank() || rawLabel.contains('_') ->
                        if (pt) "Duplicidade terapêutica" else "Duplicidad terapéutica"
                    pt -> translateClinicalSpanishToPtBr(rawLabel)
                    else -> rawLabel
                }
                val message = if (pt) {
                    translateClinicalSpanishToPtBr(dup.clinicalMessage)
                } else {
                    dup.clinicalMessage
                }
                LocalizedGuardiaDuplication(label = label, message = message)
            }
        }
    }

    fun localizeContextAlert(
        ctx: GuardiaContextAlert,
        locale: Locale = Locale.getDefault(),
    ): LocalizedGuardiaContextAlert {
        val severity = contextSeverityLabel(ctx.severityTier, locale)
        val drug = drugName(ctx.targetInnEs, locale = locale)
        val pt = isPortuguese(locale)
        val condition = if (pt) {
            CONTEXT_CONDITION_PT_BY_KEY[ctx.conditionKey.trim().lowercase(Locale.ROOT)]
                ?: translateClinicalSpanishToPtBr(ctx.conditionLabelEs)
        } else {
            ctx.conditionLabelEs
        }
        val header = "$severity · $drug · $condition"

        if (!pt) {
            return LocalizedGuardiaContextAlert(
                header = header,
                consequence = ctx.clinicalConsequence,
                doseAdjustmentRule = ctx.doseAdjustmentRule,
                actionNow = ctx.actionNow,
                drugName = drug,
                conditionLabel = condition,
            )
        }

        return LocalizedGuardiaContextAlert(
            header = header,
            consequence = translateClinicalSpanishToPtBr(ctx.clinicalConsequence),
            doseAdjustmentRule = translateClinicalSpanishToPtBr(ctx.doseAdjustmentRule),
            actionNow = translateClinicalSpanishToPtBr(ctx.actionNow),
            drugName = drug,
            conditionLabel = condition,
        )
    }

    fun localizeBlockingSummary(
        evaluation: RegimenEvaluationResult,
        locale: Locale = Locale.getDefault(),
    ): String {
        val pt = isPortuguese(locale)
        val detail = evaluation.interactions.firstOrNull()?.let { localizeInteraction(it, locale).consequence }
            ?: evaluation.patientContextAlerts.firstOrNull()?.let { localizeContextAlert(it, locale).consequence }
            ?: evaluation.duplicationAlerts.firstOrNull()?.let { localizeDuplication(it, locale).message }
            ?: if (pt) {
                "Interação grave ou contraindicação no tratamento completo do paciente."
            } else {
                "Interacción o contraindicación mayor en el tratamiento completo del paciente."
            }
        val prefix = if (pt) "Alerta do Vademécum clínico" else "Alerta Vademécum Guardia"
        return "$prefix: $detail"
    }

    private fun translateNsaidMatrixInteraction(
        consequenceEs: String,
        actionEs: String,
    ): Pair<String, String>? {
        val sepIndex = consequenceEs.indexOf(": ")
        val prefixEs = if (sepIndex > 0) consequenceEs.substring(0, sepIndex) else ""
        val bodyEs = if (sepIndex > 0) consequenceEs.substring(sepIndex + 2) else consequenceEs

        val templatePt = NSAID_MATRIX_TEMPLATES_PT.firstOrNull { (matchBody, _, _) ->
            bodyEs.trim().equals(matchBody, ignoreCase = true)
        } ?: return null

        val prefixPt = if (prefixEs.isNotBlank()) {
            "${translateClinicalSpanishToPtBr(prefixEs)}: "
        } else {
            ""
        }
        val consequencePt = "$prefixPt${templatePt.second}"
        val actionPt = if (actionEs.isNotBlank()) templatePt.third else ""
        return consequencePt to actionPt
    }

    internal fun translateClinicalSpanishToPtBr(raw: String): String {
        var text = normalizeClinicalSpanishAccents(raw)
        if (text.isEmpty()) return text

        for ((pattern, replacement) in PHRASE_REPLACEMENTS_PT) {
            text = replacePreservingCase(text, pattern, replacement)
        }
        for ((pattern, replacement) in WORD_REPLACEMENTS_PT) {
            text = pattern.replace(text, replacement)
        }
        return text
    }

    private fun replacePreservingCase(text: String, regex: Regex, replacement: String): String =
        regex.replace(text) { match ->
            val first = match.value.firstOrNull()
            if (first != null && first.isUpperCase() && replacement.isNotEmpty() && replacement[0].isLowerCase()) {
                replacement.replaceFirstChar { it.uppercase(Locale.ROOT) }
            } else {
                replacement
            }
        }

    private val NSAID_MATRIX_TEMPLATES_PT: List<Triple<String, String, String>> = listOf(
        Triple(
            "Atenuación del efecto antihipertensivo del IECA y riesgo sinérgico de lesión renal aguda (IRA prerrenal) e hiperkalemia potencialmente grave.",
            "atenuação do efeito anti-hipertensivo do IECA e risco sinérgico de lesão renal aguda (LRA pré-renal) e hipercalemia potencialmente grave.",
            "Evitar uso prolongado ou doses elevadas no plantão; preferir paracetamol se houver necessidade apenas de analgesia não inflamatória. Se for imprescindível, hidratar, limitar ao mínimo de dias e evitar associação tripla com diurético.",
        ),
        Triple(
            "Disminución de eficacia antihipertensiva del ARA2 y riesgo aumentado de caída abrupta del filtrado glomerular (IRA) e hiperkalemia.",
            "diminuição da eficácia anti-hipertensiva do BRA (ARA2) e risco aumentado de queda abrupta da taxa de filtração glomerular (LRA) e hipercalemia.",
            "Substituir por paracetamol sempre que possível; se o AINE por curto prazo for necessário, garantir volemia adequada e evitar associação tripla com diurético.",
        ),
        Triple(
            "Incremento significativo del riesgo de úlcera péptica, erosiones mucosas y hemorragia digestiva alta grave (frecuentemente sin síntomas previos).",
            "aumento significativo do risco de úlcera péptica, erosões de mucosa e hemorragia digestiva alta grave (frequentemente sem sintomas prévios).",
            "Evitar coadministração sempre que houver alternativa não AINE; se for clinicamente indispensável, associar gastroproteção com IBP (ex.: omeprazol) pelo menor tempo possível e orientar sinais de alarme digestivo.",
        ),
        Triple(
            "Aumento sinérgico del riesgo de hemorragia digestiva alta (mayor que con cada grupo por separado).",
            "aumento sinérgico do risco de hemorragia digestiva alta (maior do que com cada classe isoladamente).",
            "Preferir paracetamol para dor ou febre; se o AINE for necessário, associar IBP para gastroproteção e vigiar sinais de sangramento.",
        ),
    )

    private val INTERACTION_PT_BY_ID: Map<String, Pair<String, String>> = mapOf(
        "INT-CH30-001" to (
            "Risco grave de angioedema de via aérea potencialmente fatal por acúmulo sinérgico de bradicinina (duplo bloqueio de neprilisina e ECA)." to
                "CONTRAINDICAÇÃO ABSOLUTA: suspender ambos ou respeitar rigorosamente o período de washout de 36 horas ao alternar entre IECA e sacubitril-valsartana."
            ),
        "INT-CH30-002" to (
            "Duplicidade terapêutica do componente BRA (sacubitril-valsartana já contém valsartana) com risco de hipotensão, hipercalemia e lesão renal." to
                "CONTRAINDICADO combinar com outro BRA; suspender o BRA anterior antes de iniciar sacubitril-valsartana."
            ),
        "INT-CH30-003" to (
            "Risco elevado de hipercalemia, hipotensão e lesão renal aguda; CONTRAINDICADO em diabetes mellitus e nefropatia diabética." to
                "NÃO combinar alisquireno com IECA (especialmente em diabetes mellitus ou ClCr <60 mL/min); suspender um dos bloqueadores do SRAA."
            ),
        "INT-CH30-004" to (
            "Duplo bloqueio do SRAA (inclusive com sacubitril-valsartana): maior risco de hipercalemia, hipotensão e insuficiência renal sem benefício clínico comprovado." to
                "CONTRAINDICADO em diabetes mellitus e nefropatia diabética; evitar combinação dupla do SRAA."
            ),
        "INT-CH30-005" to (
            "Alisquireno reduz a absorção de furosemida em 50%, atenuando o efeito diurético e natriurético em edema ou insuficiência cardíaca." to
                "Vigiar congestão, diurese e peso corporal se coadministrados; considerar troca do anti-hipertensivo na insuficiência cardíaca."
            ),
        "INT-CH30-006" to (
            "Além do risco de duplo bloqueio do SRAA, a irbesartana reduz a Cmax do alisquireno em 50%." to
                "Evitar a combinação de alisquireno com irbesartana."
            ),
        "INT-CH30-007" to (
            "Aumento significativo das concentrações plasmáticas de alisquireno por inibição da glicoproteína P (P-gp)." to
                "Evitar inibidores potentes de P-gp junto com alisquireno ou vigiar hipotensão e hipercalemia."
            ),
        "INT-CH30-008" to (
            "Ciclosporina eleva acentuadamente os níveis de alisquireno por inibição de P-gp e soma nefrotoxicidade e hipercalemia." to
                "Evitar a combinação de ciclosporina com alisquireno."
            ),
        "INT-CH30-009" to (
            "Atorvastatina aumenta as concentrações plasmáticas de alisquireno por inibição da P-gp." to
                "Monitorar pressão arterial, função renal e potássio ao associar doses elevadas de atorvastatina."
            ),
        "INT-CH30-010" to (
            "Risco significativamente aumentado de angioedema orolingual agudo potencialmente fatal durante trombólise com alteplase em pacientes usando IECA." to
                "ALERTA DE URGÊNCIA (AVC/IAM): inspecionar língua, lábios e orofaringe durante e após a infusão; manter adrenalina, anti-histamínico, corticoide e material de intubação prontos."
            ),
        "INT-CH30-011" to (
            "Risco aumentado de angioedema por duplo bloqueio da degradação de cininas e substância P (ECA + DPP-4)." to
                "Orientar sobre sinais precoces de angioedema ou substituir o IECA por BRA se surgir edema."
            ),
        "INT-CH30-012" to (
            "Maior incidência de angioedema durante coadministração de everolimo com inibidores da ECA." to
                "Vigiar sinais de angioedema; considerar substituir o IECA por BRA quando aplicável."
            ),
        "INT-CH30-013" to (
            "Aumento do risco de angioedema descrito ao associar pregabalina com IECA." to
                "Orientar sobre edema facial, labial ou laríngeo e suspender diante de sinais de alerta."
            ),
        "INT-CH30-014" to (
            "Os IECA reduzem a depuração renal de lítio, elevando a litemia com risco de toxicidade neurológica e renal." to
                "Monitorar litemia sérica e creatinina ao iniciar ou titular qualquer IECA e ajustar a dose de lítio se necessário."
            ),
        "INT-CH30-015" to (
            "Os IECA podem elevar as concentrações plasmáticas de digoxina." to
                "Monitorar digoxinemia e sinais clínicos de intoxicação digitálica em pacientes com insuficiência cardíaca ou DRC."
            ),
        "INT-CH30-016" to (
            "Os IECA aumentam o risco de reações graves de hipersensibilidade ao alopurinol (febre, exantema, DRESS/SJS)." to
                "Vigiar atentamente exantema, febre ou eosinofilia nas primeiras semanas de uso combinado."
            ),
        "INT-CH30-017" to (
            "Risco elevado de hipercalemia grave e arritmias ventriculares, especialmente em DRC, diabetes ou insuficiência cardíaca." to
                "Controle rigoroso de potássio e creatinina basal, em 1 semana e após ajustes; evitar suplementos de potássio e AINE."
            ),
        "INT-CH30-018" to (
            "Risco alto de hipercalemia sintomática ou potencialmente fatal em pacientes com nefropatia ou diabetes." to
                "Monitorar potássio sérico e função renal seriamente e suspender suplementos de potássio."
            ),
        "INT-CH30-019" to (
            "Hipercalemia grave por aporte exógeno de potássio diante da eliminação renal atenuada por hipoaldosteronismo." to
                "Suspender suplementos rotineiros de potássio ao iniciar IECA, salvo hipocalemia documentada e refratária."
            ),
        "INT-CH30-020" to (
            "Risco elevado de hipercalemia grave e distúrbios de condução cardíaca." to
                "Evitar suplementação empírica de potássio em pacientes em uso de BRA ou sacubitril-valsartana."
            ),
        "INT-CH30-021" to (
            "AINEs, incluindo o ácido acetilsalicílico em doses médias ou altas, podem reduzir a resposta anti-hipertensiva dos IECA e favorecer hipercalemia." to
                "Manter doses baixas de AAS (≤100 mg/dia) se houver indicação cardioprotetora; evitar doses analgésicas/anti-inflamatórias e monitorar pressão arterial."
            ),
        "INT-CH30-022" to (
            "Antiácidos podem reduzir a biodisponibilidade oral dos inibidores da ECA." to
                "Espaçar a administração do antiácido em pelo menos 2 horas em relação ao IECA."
            ),
        "INT-CH30-023" to (
            "Hipotensão sintomática acentuada após a primeira dose do IECA em pacientes com depleção de volume/sódio por diuréticos." to
                "Iniciar o IECA na menor dose (ex.: enalapril 2,5 mg ou captopril 6,25 mg) ou reduzir temporariamente o diurético 24 h antes se clinicamente seguro; monitorar pressão arterial nas primeiras horas."
            ),
        "INT-CH30-024" to (
            "Enalapril + BRA: o duplo bloqueio do SRAA não reduz mortalidade e aumenta hipercalemia, hipotensão sintomática e lesão renal aguda." to
                "Evitar coadministrar enalapril com BRA; escolher apenas um bloqueador do SRAA."
            ),
        "INT-CH30-025" to (
            "Captopril + BRA: o duplo bloqueio do SRAA não reduz mortalidade e aumenta hipercalemia, hipotensão sintomática e lesão renal aguda." to
                "Evitar coadministrar captopril com BRA; escolher apenas um bloqueador do SRAA."
            ),
        "INT-CH30-026" to (
            "Lisinopril + BRA: o duplo bloqueio do SRAA não reduz mortalidade e aumenta hipercalemia, hipotensão sintomática e lesão renal aguda." to
                "Evitar coadministrar lisinopril com BRA; escolher apenas um bloqueador do SRAA."
            ),
        "INT-CH30-027" to (
            "Ramipril + BRA: o duplo bloqueio do SRAA não reduz mortalidade e aumenta hipercalemia, hipotensão sintomática e lesão renal aguda." to
                "Evitar coadministrar ramipril com BRA; escolher apenas um bloqueador do SRAA."
            ),
        "INT-CH42-001" to (
            "Aumento acentuado do risco de hemorragia digestiva alta e sangramento sistêmico grave, além de potencialização do efeito anticoagulante." to
                "EVITAR AINEs sistêmicos em pacientes anticoagulados com varfarina; preferir paracetamol em dose controlada e monitorar INR."
            ),
        "INT-CH42-002" to (
            "Redução da depuração renal do metotrexato com risco de toxicidade sistêmica grave (pancitopenia, mucosite e nefrotoxicidade)." to
                "Evitar AINEs durante ciclos de metotrexato em altas doses; em baixas doses reumatológicas, monitorar hemograma e função renal."
            ),
        "INT-CH42-003" to (
            "Elevação das concentrações séricas de lítio com risco de neurotoxicidade (tremor grosseiro, ataxia, confusão) e nefrotoxicidade." to
                "Evitar AINEs sem monitoramento em pacientes em uso de lítio; preferir paracetamol como analgésico e dosar litemia se indispensável."
            ),
        "INT-CH42-004" to (
            "Atenuação do efeito natriurético, diurético e anti-hipertensivo da furosemida, com risco de descompensação congestiva e lesão renal aguda." to
                "Evitar AINEs em insuficiência cardíaca descompensada ou sobrecarga hídrica sob furosemida; preferir alternativa não AINE e monitorar peso, diurese e creatinina."
            ),
        "INT-CH42-005" to (
            "Perda do efeito cardioprotetor antiplaquetário do ácido acetilsalicílico em baixa dose (risco trombótico cardiovascular) e risco aditivo de úlcera e sangramento gastrointestinal." to
                "NÃO administrar ibuprofeno antes ou junto com AAS cardioprotetor. Se analgesia pontual for necessária, administrar AAS ≥2 h antes ou aguardar >8 h após o ibuprofeno, ou preferir paracetamol."
            ),
        "INT-CH42-006" to (
            "Interferência na inibição plaquetária mediada pelo AAS em baixa dose com risco trombótico e sangramento gastrointestinal." to
                "Evitar naproxeno simultâneo em pacientes dependentes de AAS cardioprotetor; preferir paracetamol ou alternativa segura."
            ),
        "INT-CH42-007" to (
            "Aumento substancial de hemorragia gastrointestinal e intracraniana por disfunção plaquetária irreversível somada à anticoagulação." to
                "Evitar AAS em dose analgésica/anti-inflamatória com varfarina; se AAS em baixa dose for indispensável, associar IBP e monitorar INR rigorosamente."
            ),
        "INT-CH42-009" to (
            "Toxicidade aguda grave do metotrexato (pancitopenia, estomatite necrosante e insuficiência renal)." to
                "Evitar salicilatos em doses analgésicas ou anti-inflamatórias junto com metotrexato."
            ),
        "INT-CH42-014" to (
            "Aumento do risco de úlcera e hemorragia gastrointestinal, anulando grande parte da segurança gástrica do inibidor seletivo de COX-2." to
                "Associar gastroproteção com IBP se ambos forem necessários; avaliar se paracetamol atende à necessidade analgésica."
            ),
        "INT-CH42-015" to (
            "Risco aumentado de lesão de mucosa gastroduodenal, úlcera péptica e hemorragia digestiva." to
                "Evitar doses analgésicas de AAS junto com corticoides sistêmicos; associar IBP quando AAS antiplaquetário for indispensável."
            ),
        "INT-CH42-016" to (
            "Risco aumentado de hemorragia digestiva alta por dupla disfunção hemostática plaquetária." to
                "Associar IBP se a coprescrição for necessária e evitar doses elevadas de AAS."
            ),
        "INT-CH42-017" to (
            "Atenuação do efeito anti-hipertensivo dos betabloqueadores." to
                "Evitar indometacina crônica em hipertensos tratados com betabloqueadores; preferir paracetamol e monitorar pressão arterial."
            ),
        "INT-CH42-018" to (
            "Aumento crítico do risco de necrose hepática aguda por NAPQI mesmo em doses próximas ao limite terapêutico." to
                "Em consumo crônico ≥3 doses de álcool/dia, limitar paracetamol estritamente a ≤2 g/dia e avaliar alternativa analgésica."
            ),
        "INT-WIN-001" to (
            "Risco aditivo de hipercalemia clinicamente significativa ao combinar antagonista mineralocorticoide com IECA." to
                "Verificar potássio basal e função renal; evitar se potássio elevado ou alto risco de hipercalemia."
            ),
        "INT-WIN-002" to (
            "Elevação acentuada das concentrações sistêmicas de eplerenona com risco de hipercalemia grave." to
                "Evitar coadministração de eplerenona com inibidores potentes de CYP3A4."
            ),
        "INT-WIN-003" to (
            "Cetoconazol eleva as concentrações de eplerenona por inibição potente de CYP3A4, com risco de hipercalemia grave." to
                "Evitar coadministração de eplerenona com cetoconazol."
            ),
        "INT-WIN-004" to (
            "Itraconazol eleva as concentrações de eplerenona por inibição potente de CYP3A4, com risco de hipercalemia grave." to
                "Evitar coadministração de eplerenona com itraconazol."
            ),
        "INT-WIN-005" to (
            "Depressão aditiva da condução sinusal/AV e da frequência cardíaca com risco de bradicardia grave ou bloqueio AV." to
                "Evitar combinar rotineiramente diltiazem com betabloqueadores; confirmar indicação clínica e monitorar ECG."
            ),
        "INT-WIN-006" to (
            "Aumento das concentrações de digoxina com risco de intoxicação digitálica e bradiarritmias." to
                "Monitorar atentamente digoxinemia, ECG e sinais de toxicidade digitálica se coadministrados."
            ),
        "INT-WIN-007" to (
            "Sinergismo NO-cGMP com risco de hipotensão arterial extrema potencialmente fatal." to
                "Contraindicado combinar nitratos com inibidores da PDE5; respeitar intervalo mínimo de 24 h (maior com tadalafila)."
            ),
        "INT-WIN-008" to (
            "Sinergismo NO-cGMP com risco de hipotensão arterial extrema potencialmente fatal." to
                "Contraindicado combinar nitratos com vardenafila; respeitar intervalo mínimo de 24 h antes de nitratos."
            ),
    )

    private val ADR_PT_BY_ID: Map<String, Pair<String, String>> = mapOf(
        "ADR-CH30-001" to (
            "Angioedema por IECA (facial, laríngeo e visceral)" to
                "Suspender TODOS os IECA definitivamente; proteger a via aérea imediatamente e administrar adrenalina, anti-histamínico ou corticoide se houver risco respiratório."
            ),
        "ADR-CH30-002" to (
            "Hipercalemia e lesão renal aguda hemodinâmica" to
                "Suspender IECA diante de hipercalemia grave ou elevação aguda significativa da creatinina; corrigir potássio e volemia."
            ),
        "ADR-CH30-003" to (
            "Hipotensão grave de primeira dose" to
                "Colocar em decúbito, realizar reposição volêmica cautelosa com solução salina se hipovolemia e reiniciar posteriormente na menor dose."
            ),
        "ADR-CH30-004" to (
            "Tosse seca persistente induzida por IECA (5–20%)" to
                "Substituir o IECA por BRA mantendo o controle cardiovascular e renal."
            ),
        "ADR-CH30-005" to (
            "Neutropenia, disgeusia, exantema e hepatotoxicidade (infrequentes)" to
                "Solicitar hemograma urgente diante de febre ou dor de garganta; suspender se houver neutropenia ou icterícia."
            ),
        "ADR-CH30-006" to (
            "Hipotensão, hipercalemia, lesão renal aguda e raramente angioedema/agranulocitose" to
                "Suspender em caso de gestação, angioedema, hipercalemia grave ou lesão renal aguda progressiva."
            ),
        "ADR-CH30-007" to (
            "Hipercalemia (em diabéticos em terapia combinada), diarreia, hiperuricemia e angioedema" to
                "Suspender diante de angioedema, hipercalemia ou gestação; evitar combinação com IECA/BRA em diabéticos."
            ),
        "ADR-CH36-001" to (
            "Hemorragia maior e trombocitopenia induzida por heparina (TIH/HIT)" to
                "Em sangramento grave por HNF: suspender e administrar protamina (1 mg/100 U, máx. 50 mg em 10 min). Diante de suspeita de TIH: suspender heparina/HBPM imediatamente e trocar por anticoagulante não heparínico."
            ),
        "ADR-CH36-002" to (
            "Hipercalemia e osteoporose por uso prolongado" to
                "Monitorar potássio sérico na DRC e evitar cursos prolongados de HNF quando HBPM ou anticoagulantes orais forem viáveis."
            ),
        "ADR-CH36-003" to (
            "Hemorragia grave/intracraniana, necrose cutânea, síndrome dos dedos roxos e calcifilaxia" to
                "Em hemorragia grave: CCP de 4 fatores + vitamina K1 10 mg IV lento; diante de necrose cutânea ou calcifilaxia, suspender varfarina e trocar por anticoagulante parenteral não AVK."
            ),
        "ADR-CH36-004" to (
            "Hemorragia maior e sangramento digestivo alto" to
                "Suspender o DOAC e iniciar suporte hemodinâmico; reverter sangramento grave por rivaroxabana/apixabana com andexanete alfa ou CCP de 4 fatores (hemodiálise não é eficaz)."
            ),
        "ADR-CH36-005" to (
            "Hemorragia gastrointestinal (especialmente >75 anos) e dispepsia" to
                "Suspender dabigatrana; reverter sangramento grave com idarucizumabe (2 bolus IV de 2,5 g) e considerar hemodiálise na lesão renal aguda."
            ),
        "ADR-CH36-006" to (
            "Hipotensão grave, vasoconstrição pulmonar catastrófica e edema pulmonar não cardiogênico" to
                "Interromper a infusão imediatamente e iniciar suporte vasopressor, oxigênio e adrenalina; administrar sempre lentamente (≥10 min) na menor dose eficaz."
            ),
        "ADR-CH36-007" to (
            "Hemorragia intracraniana (~1%) e hemorragia sistêmica grave (2–4% com heparina)" to
                "Suspender trombolítico e heparina imediatamente, realizar neuroimagem urgente e administrar hemoderivados/crioprecipitado conforme protocolo."
            ),
        "ADR-CH36-008" to (
            "Obstrução ureteral por coágulos em hematúria e miopatia com necrose muscular" to
                "Suspender diante de hematúria obstrutiva, fraqueza muscular ou elevação de CPK."
            ),
        "ADR-CH36-009" to (
            "Dispneia frequente (17%) e hemorragia intracraniana resistente à transfusão plaquetária" to
                "Avaliar a gravidade da dispneia (costuma ser autolimitada; se intolerância, trocar por clopidogrel); em hemorragia grave, realizar hemostasia mecânica e suporte."
            ),
        "ADR-CH36-010" to (
            "Hemorragia maior (1–10%), trombocitopenia grave (<50.000/µL) e pseudotrombocitopenia" to
                "Coletar controle em citrato/heparina + EDTA para descartar pseudotrombocitopenia; se trombocitopenia real ou sangramento grave, suspender e transfundir plaquetas."
            ),
        "ADR-CH42-001" to (
            "Úlcera péptica, hemorragia digestiva alta e perfuração" to
                "Suspender imediatamente todo AINE, iniciar ressuscitação hemodinâmica, IBP IV e endoscopia digestiva urgente."
            ),
        "ADR-CH42-002" to (
            "Infarto agudo do miocárdio, AVC e insuficiência cardíaca descompensada" to
                "Suspender imediatamente o AINE/coxibe e manejar síndrome coronariana aguda, AVC ou edema pulmonar em serviço de urgência."
            ),
        "ADR-CH42-003" to (
            "Lesão renal aguda pré-renal, hipercalemia, nefrite intersticial aguda e necrose papilar" to
                "Suspender o AINE, corrigir volemia, tratar hipercalemia e monitorar função renal."
            ),
        "ADR-CH42-004" to (
            "Broncoespasmo grave (DREA), angioedema e anafilaxia" to
                "Suspender o AINE, proteger a via aérea, administrar broncodilatadores, adrenalina e corticoides conforme gravidade e registrar alergia cruzada."
            ),
        "ADR-CH42-005" to (
            "Síndrome de Stevens-Johnson (SSJ), necrólise epidérmica tóxica (NET) e erupção fixa" to
                "Suspender IMEDIATAMENTE o medicamento e encaminhar para manejo hospitalar intensivo."
            ),
        "ADR-CH42-006" to (
            "Dispepsia, erosões gastroduodenais e enteropatia de intestino delgado" to
                "Reavaliar a necessidade de manter o AINE, descartar sangramento ativo e usar a menor dose eficaz."
            ),
        "ADR-CH42-007" to (
            "Salicilismo e intoxicação salicílica aguda ou crônica" to
                "Suspender o salicilato, considerar carvão ativado precoce, alcalinização urinária com bicarbonato de sódio IV, correção eletrolítica e hemodiálise em casos graves."
            ),
        "ADR-CH42-008" to (
            "Síndrome de Reye" to
                "Suspender o salicilato e iniciar manejo intensivo de hipertensão intracraniana, hipoglicemia e hiperamonemia."
            ),
        "ADR-CH42-009" to (
            "Necrose hepática aguda induzida por NAPQI (superdose ou álcool)" to
                "Carvão ativado em <4 h se ingestão >7,5 g; administrar N-acetilcisteína (NAC) IV/VO com urgência (<8–16 h reduz mortalidade para <1%)."
            ),
        "ADR-CH42-010" to (
            "Elevação de transaminases e lesão hepática induzida por medicamentos (DILI)" to
                "Solicitar perfil hepático nas primeiras 8 semanas; suspender imediatamente se transaminases >3× LSN ou sintomas hepáticos."
            ),
        "ADR-CH42-011" to (
            "Toxicidade intensa do SNC (cefaleia frontal, confusão, psicose) e intolerância GI grave" to
                "Suspender o medicamento e substituir por outra estratégia analgésica ou anti-inflamatória."
            ),
        "ADR-CH42-012" to (
            "Diarreia grave com esteatorreia e anemia hemolítica autoimune" to
                "Suspender permanentemente diante de diarreia ou queda de hemoglobina e não reexpor."
            ),
        "ADR-CH42-013" to (
            "Meningite asséptica e toxicidade ocular (ambliopia tóxica)" to
                "Suspender ibuprofeno imediatamente diante de sintomas visuais ou meníngeos e investigar diagnóstico diferencial."
            ),
        "ADR-CH42-014" to (
            "Toxicidade aguda/subaguda por colchicina (gastroenteropatia hemorrágica, pancitopenia, rabdomiólise)" to
                "Suspender IMEDIATAMENTE ao primeiro episódio de diarreia ou dor abdominal; internação urgente para suporte vital (não dialisável)."
            ),
        "ADR-CH42-015" to (
            "Síndrome de hipersensibilidade ao alopurinol (AHS / DRESS / SSJ / NET)" to
                "Suspender alopurinol IMEDIATAMENTE e definitivamente; hospitalização urgente para suporte sistêmico e cutâneo."
            ),
        "ADR-CH42-016" to (
            "Maior mortalidade cardiovascular e elevação de transaminases (5–7%)" to
                "Avaliar substituição por alopurinol ajustado na doença cardiovascular; suspender em caso de hepatite clínica."
            ),
        "ADR-CH42-017" to (
            "Anafilaxia e reações infusionais graves (anticorpos anti-pegloticase)" to
                "Interromper a infusão imediatamente, administrar adrenalina, anti-histamínicos e corticoides e descontinuar se ácido úrico >6 mg/dL."
            ),
        "ADR-CH42-018" to (
            "Hemólise aguda grave e meta-hemoglobinemia na deficiência de G6PD" to
                "Suspender rasburicase imediatamente, iniciar suporte transfusional e tratamento específico da meta-hemoglobinemia (cautela com azul de metileno em G6PD)."
            ),
        "ADR-CH42-019" to (
            "Nefrolitíase por ácido úrico e precipitação de crise aguda de gota" to
                "Garantir hidratação abundante, alcalinização urinária no início e profilaxia com colchicina ou AINE se não contraindicado."
            ),
        "ADR-CH42-020" to (
            "Hepatite tóxica fulminante" to
                "Suspender benzbromarona IMEDIATAMENTE e manejar insuficiência hepática aguda em ambiente hospitalar."
            ),
        "ADR-WIN-001" to (
            "Hipercalemia por antagonista mineralocorticoide" to
                "Dosar potássio sérico antes de iniciar e periodicamente; suspender se houver hipercalemia significativa."
            ),
        "ADR-WIN-002" to (
            "Hipotensão, retenção hídrica e tontura com titulação rápida" to
                "Iniciar em doses baixas com titulação gradual e vigiar peso, pressão arterial e sinais congestivos."
            ),
        "ADR-WIN-003" to (
            "Hipotensão postural, síncope e cefaleia por nitratos" to
                "Orientar administração sentado ou em repouso e descartar uso recente de inibidores da PDE5."
            ),
    )

    private val CONTEXT_CONDITION_PT_BY_KEY: Map<String, String> = mapOf(
        "pregnancy_fetopathy_contraindicated" to "Gestação (risco fetopático — contraindicação)",
        "pregnancy_contraindicated" to "Gestação (contraindicado)",
        "pregnancy_teratogenic_fetal_bleed" to "Gestação (risco teratogênico e hemorrágico fetal)",
        "bilateral_renal_artery_stenosis_or_hypovolemia" to "Estenose bilateral de artéria renal ou hipovolemia",
        "renal_artery_stenosis_or_severe_ckd" to "Estenose de artéria renal ou doença renal crônica grave",
        "crcl_lt_60_or_diabetic_nephropathy" to "Depuração de creatinina <60 mL/min ou nefropatia diabética",
        "crcl_lt_30_accumulation" to "Insuficiência renal grave (ClCr <30 mL/min)",
        "crcl_lt_30_contraindicated" to "Insuficiência renal grave (ClCr <30 mL/min)",
        "crcl_15_30_adjust_lt_15_contra" to "Insuficiência renal moderada a grave",
        "crcl_15_50_adjust_food_required" to "Insuficiência renal (ClCr 15–50 mL/min)",
        "acei_angioedema_history" to "Histórico de angioedema associado a IECA",
        "prior_acei_or_arb_angioedema" to "Histórico prévio de angioedema por IECA ou BRA",
        "acei_induced_dry_cough" to "Tosse seca persistente induzida por IECA",
        "hepatic_or_biliary_impairment" to "Insuficiência hepática ou colestase biliar",
        "hepatic_impairment_dose_reduction" to "Insuficiência hepática (ajuste de dose)",
        "severe_chronic_liver_disease" to "Hepatopatia crônica grave",
        "chronic_ethanol_or_hepatic_disease" to "Hepatopatia crônica ou consumo crônico de álcool",
        "heparin_induced_thrombocytopenia_hit" to "Trombocitopenia induzida por heparina (TIH)",
        "gi_cancer_bleeding_risk" to "Neoplasia gastrointestinal com risco hemorrágico",
    )

    private val DRUG_NAME_PT_BY_LOWER: Map<String, String> = mapOf(
        "ácido mefenámico" to "Ácido mefenâmico",
        "ácido tranexámico" to "Ácido tranexâmico",
        "ácido ε-aminocaproico" to "Ácido aminocaproico",
        "aliskiren" to "Alisquireno",
        "alosetrón" to "Alosetrona",
        "alteplasa" to "Alteplase",
        "amlodipino" to "Anlodipino",
        "apixabán" to "Apixabana",
        "candesartán" to "Candesartana",
        "celecoxib" to "Celecoxibe",
        "cloruro de potasio" to "Cloreto de potássio",
        "dabigatrán" to "Dabigatrana",
        "edoxabán" to "Edoxabana",
        "etoricoxib" to "Etoricoxibe",
        "everolimús" to "Everolimo",
        "irbesartán" to "Irbesartana",
        "ketoconazol" to "Cetoconazol",
        "ketorolaco" to "Cetorolaco",
        "litio" to "Lítio",
        "losartán" to "Losartana",
        "olmesartán" to "Olmesartana",
        "pegloticase" to "Pegloticase",
        "pegloticasa" to "Pegloticase",
        "rivaroxabán" to "Rivaroxabana",
        "sacubitril-valsartán" to "Sacubitril-valsartana",
        "telmisartán" to "Telmisartana",
        "valsartán" to "Valsartana",
        "warfarina" to "Varfarina",
    )

    private val SPANISH_ORTHOGRAPHY_FIXES: List<Pair<Regex, String>> = listOf(
        Regex("\\bNSAIDs?\\s*-\\s*", RegexOption.IGNORE_CASE) to "AINE — ",
        Regex("\\bNSAIDs?\\b", RegexOption.IGNORE_CASE) to "AINE",
        Regex("\\bbeta2\\b", RegexOption.IGNORE_CASE) to "beta-2",
        Regex("\\badrenergico\\b", RegexOption.IGNORE_CASE) to "adrenérgico",
        Regex("\\badrenergica\\b", RegexOption.IGNORE_CASE) to "adrenérgica",
        Regex("\\baccion\\b", RegexOption.IGNORE_CASE) to "acción",
        Regex("\\brapido\\b", RegexOption.IGNORE_CASE) to "rápido",
        Regex("\\brapida\\b", RegexOption.IGNORE_CASE) to "rápida",
        Regex("\\bgeneracion\\b", RegexOption.IGNORE_CASE) to "generación",
        Regex("\\bprofarmaco\\b", RegexOption.IGNORE_CASE) to "profármaco",
        Regex("\\btopico\\b", RegexOption.IGNORE_CASE) to "tópico",
        Regex("\\btopica\\b", RegexOption.IGNORE_CASE) to "tópica",
        Regex("\\benterico\\b", RegexOption.IGNORE_CASE) to "entérico",
        Regex("\\benterica\\b", RegexOption.IGNORE_CASE) to "entérica",
        Regex("\\bextraccion\\b", RegexOption.IGNORE_CASE) to "extracción",
        Regex("\\bhepatica\\b", RegexOption.IGNORE_CASE) to "hepática",
        Regex("\\bhepatico\\b", RegexOption.IGNORE_CASE) to "hepático",
        Regex("\\banticolinergico\\b", RegexOption.IGNORE_CASE) to "anticolinérgico",
        Regex("\\bantiemetico\\b", RegexOption.IGNORE_CASE) to "antiemético",
        Regex("\\bansiolitico\\b", RegexOption.IGNORE_CASE) to "ansiolítico",
        Regex("\\bantimuscarinico\\b", RegexOption.IGNORE_CASE) to "antimuscarínico",
        Regex("\\beliminacion\\b", RegexOption.IGNORE_CASE) to "eliminación",
        Regex("\\binhibicion\\b", RegexOption.IGNORE_CASE) to "inhibición",
        Regex("\\benantiomero\\b", RegexOption.IGNORE_CASE) to "enantiómero",
        Regex("\\bterapeutico\\b", RegexOption.IGNORE_CASE) to "terapéutico",
        Regex("\\bprocinetico\\b", RegexOption.IGNORE_CASE) to "procinético",
        Regex("\\bperiferico\\b", RegexOption.IGNORE_CASE) to "periférico",
        Regex("\\bperiferica\\b", RegexOption.IGNORE_CASE) to "periférica",
        Regex("\\bantiacido\\b", RegexOption.IGNORE_CASE) to "antiácido",
        Regex("\\banalogo\\b", RegexOption.IGNORE_CASE) to "análogo",
        Regex("\\bsintetico\\b", RegexOption.IGNORE_CASE) to "sintético",
        Regex("\\buterotonico\\b", RegexOption.IGNORE_CASE) to "uterotónico",
        Regex("\\bmultiples\\b", RegexOption.IGNORE_CASE) to "múltiples",
        Regex("\\bfraccion\\b", RegexOption.IGNORE_CASE) to "fracción",
        Regex("\\bdimero\\b", RegexOption.IGNORE_CASE) to "dímero",
        Regex("\\bcardiaco\\b", RegexOption.IGNORE_CASE) to "cardíaco",
        Regex("\\bcardiaca\\b", RegexOption.IGNORE_CASE) to "cardíaca",
    )

    private val PHRASE_REPLACEMENTS_PT: List<Pair<Regex, String>> = listOf(
        Regex("Diurético de asa", RegexOption.IGNORE_CASE) to "Diurético de alça",
        Regex("Diurético ahorrador de K\\+", RegexOption.IGNORE_CASE) to "Diurético poupador de K+",
        Regex("Agonista beta-2 adrenérgico de acción prolongada e inicio rápido", RegexOption.IGNORE_CASE) to "Agonista beta-2 adrenérgico de ação prolongada e início rápido",
        Regex("Agonista beta-2 adrenérgico de acción corta", RegexOption.IGNORE_CASE) to "Agonista beta-2 adrenérgico de ação curta",
        Regex("Broncodilatador antimuscarínico inhalado de acción corta", RegexOption.IGNORE_CASE) to "Broncodilatador antimuscarínico inalatório de ação curta",
        Regex("Corticoesteroide inhalado e intranasal de alta extracción hepática", RegexOption.IGNORE_CASE) to "Corticosteroide inalatório e intranasal de alta extração hepática",
        Regex("Corticoesteroide inhalado", RegexOption.IGNORE_CASE) to "Corticosteroide inalatório",
        Regex("Corticoesteroide sistémico", RegexOption.IGNORE_CASE) to "Corticosteroide sistêmico",
        Regex("Inhibidor de la bomba de protones", RegexOption.IGNORE_CASE) to "Inibidor da bomba de prótons",
        Regex("Inhibidor bomba de protones", RegexOption.IGNORE_CASE) to "Inibidor da bomba de prótons",
        Regex("Antagonista selectivo receptor AT1 \\(ARA2\\)", RegexOption.IGNORE_CASE) to "Antagonista seletivo do receptor AT1 (BRA)",
        Regex("Antagonista de canales de calcio", RegexOption.IGNORE_CASE) to "Antagonista de canais de cálcio",
        Regex("Calcioantagonista dihidropiridínico", RegexOption.IGNORE_CASE) to "Bloqueador de canais de cálcio di-hidropiridínico",
        Regex("Calcioantagonista no dihidropiridínico", RegexOption.IGNORE_CASE) to "Bloqueador de canais de cálcio não di-hidropiridínico",
        Regex("Calcioantagonista no DHP", RegexOption.IGNORE_CASE) to "Bloqueador de canais de cálcio não DHP",
        Regex("Anticoagulante oral antagonista de la vitamina K", RegexOption.IGNORE_CASE) to "Anticoagulante oral antagonista da vitamina K",
        Regex("Anticoagulante oral directo", RegexOption.IGNORE_CASE) to "Anticoagulante oral direto",
        Regex("Analgésico y antipirético", RegexOption.IGNORE_CASE) to "Analgésico e antitérmico",
        Regex("Analgésico antipirético", RegexOption.IGNORE_CASE) to "Analgésico antitérmico",
        Regex("Glucósido cardíaco", RegexOption.IGNORE_CASE) to "Glicosídeo cardíaco",
        Regex("de acción ultraprolongada", RegexOption.IGNORE_CASE) to "de ação ultraprolongada",
        Regex("de acción ultracorta", RegexOption.IGNORE_CASE) to "de ação ultracurta",
        Regex("de acción prolongada", RegexOption.IGNORE_CASE) to "de ação prolongada",
        Regex("de acción intermedia", RegexOption.IGNORE_CASE) to "de ação intermediária",
        Regex("de acción corta", RegexOption.IGNORE_CASE) to "de ação curta",
        Regex("de acción rápida", RegexOption.IGNORE_CASE) to "de ação rápida",
        Regex("de acción luminal periférica", RegexOption.IGNORE_CASE) to "de ação luminal periférica",
        Regex("e inicio rápido", RegexOption.IGNORE_CASE) to "e início rápido",
        Regex("de primera generación", RegexOption.IGNORE_CASE) to "de primeira geração",
        Regex("de segunda generación", RegexOption.IGNORE_CASE) to "de segunda geração",
        Regex("de tercera generación", RegexOption.IGNORE_CASE) to "de terceira geração",
        Regex("de cuarta generación", RegexOption.IGNORE_CASE) to "de quarta geração",
        Regex("de primera línea", RegexOption.IGNORE_CASE) to "de primeira linha",
        Regex("de amplio espectro", RegexOption.IGNORE_CASE) to "de amplo espectro",
        Regex("de alta potencia", RegexOption.IGNORE_CASE) to "de alta potência",
        Regex("de bajo peso molecular", RegexOption.IGNORE_CASE) to "de baixo peso molecular",
        Regex("estrecho margen terapéutico", RegexOption.IGNORE_CASE) to "estreita margem terapêutica",
        Regex("margen estrecho", RegexOption.IGNORE_CASE) to "margem estreita",
        Regex("no selectivo", RegexOption.IGNORE_CASE) to "não seletivo",
        Regex("no absorbible", RegexOption.IGNORE_CASE) to "não absorvível",
        Regex("no sedante", RegexOption.IGNORE_CASE) to "não sedativo",
        Regex("no opioide", RegexOption.IGNORE_CASE) to "não opioide",
        Regex("libre de sulfa", RegexOption.IGNORE_CASE) to "livre de sulfa",
        Regex("baja inhibición", RegexOption.IGNORE_CASE) to "baixa inibição",
        Regex("alta extracción", RegexOption.IGNORE_CASE) to "alta extração",
        Regex("de eliminación renal", RegexOption.IGNORE_CASE) to "de eliminação renal",
        Regex("de la absorción intestinal de colesterol", RegexOption.IGNORE_CASE) to "da absorção intestinal de colesterol",
        Regex("de la vitamina K", RegexOption.IGNORE_CASE) to "da vitamina K",
        Regex("de la fosfodiesterasa", RegexOption.IGNORE_CASE) to "da fosfodiesterase",
        Regex("de la renina", RegexOption.IGNORE_CASE) to "da renina",
        Regex("de la trombina", RegexOption.IGNORE_CASE) to "da trombina",
        Regex("de la pared", RegexOption.IGNORE_CASE) to "da parede",
        Regex("ácido propiónico", RegexOption.IGNORE_CASE) to "ácido propiônico",
        Regex("ácido enólico", RegexOption.IGNORE_CASE) to "ácido enólico",
        Regex("ácido fenilacético", RegexOption.IGNORE_CASE) to "ácido fenilacético",
        Regex("ácido acético", RegexOption.IGNORE_CASE) to "ácido acético",
        Regex("AINE propiónico no selectivo", RegexOption.IGNORE_CASE) to "AINE propiônico não seletivo",
        Regex("AINE acético con inhibición COX-2 sustancial", RegexOption.IGNORE_CASE) to "AINE acético com inibição substancial de COX-2",
        Regex("AINE indolacético potente", RegexOption.IGNORE_CASE) to "AINE indolacético potente",
        Regex("AINE parenteral/oral potente", RegexOption.IGNORE_CASE) to "AINE parenteral/oral potente",
        Regex("Inhibidor selectivo COX-2", RegexOption.IGNORE_CASE) to "Inibidor seletivo de COX-2",
        Regex("Oxicam \\(selectividad COX-2 relativa a 7\\.5 mg\\)", RegexOption.IGNORE_CASE) to "Oxicam (seletividade COX-2 relativa em 7,5 mg)",
        Regex("hepatopatía crónica grave", RegexOption.IGNORE_CASE) to "hepatopatia crônica grave",
        Regex("hepatopatía crónica", RegexOption.IGNORE_CASE) to "hepatopatia crônica",
        Regex("hepatopatía alcohólica", RegexOption.IGNORE_CASE) to "hepatopatia alcoólica",
        Regex("hepatopatía previa", RegexOption.IGNORE_CASE) to "hepatopatia prévia",
        Regex("hepatopatía activa", RegexOption.IGNORE_CASE) to "hepatopatia ativa",
        Regex("hepatopatía moderada", RegexOption.IGNORE_CASE) to "hepatopatia moderada",
        Regex("hepatopatía grave", RegexOption.IGNORE_CASE) to "hepatopatia grave",
        Regex("hepatopatía", RegexOption.IGNORE_CASE) to "hepatopatia",
        Regex("lesión hepática adicional", RegexOption.IGNORE_CASE) to "lesão hepática adicional",
        Regex("lesión hepática", RegexOption.IGNORE_CASE) to "lesão hepática",
        Regex("daño hepático", RegexOption.IGNORE_CASE) to "dano hepático",
        Regex("disfunción hepática", RegexOption.IGNORE_CASE) to "disfunção hepática",
        Regex("lesión renal aguda", RegexOption.IGNORE_CASE) to "lesão renal aguda",
        Regex("insuficiencia renal aguda", RegexOption.IGNORE_CASE) to "insuficiência renal aguda",
        Regex("insuficiencia renal grave", RegexOption.IGNORE_CASE) to "insuficiência renal grave",
        Regex("insuficiencia renal", RegexOption.IGNORE_CASE) to "insuficiência renal",
        Regex("insuficiencia cardiaca", RegexOption.IGNORE_CASE) to "insuficiência cardíaca",
        Regex("insuficiencia cardíaca", RegexOption.IGNORE_CASE) to "insuficiência cardíaca",
        Regex("insuficiencia hepática grave", RegexOption.IGNORE_CASE) to "insuficiência hepática grave",
        Regex("insuficiencia hepática", RegexOption.IGNORE_CASE) to "insuficiência hepática",
        Regex("variceal o mucosa severa", RegexOption.IGNORE_CASE) to "varicosa ou mucosa grave",
        Regex("variceal o mucosa", RegexOption.IGNORE_CASE) to "varicosa ou mucosa",
        Regex("acorde a reserva hepática", RegexOption.IGNORE_CASE) to "de acordo com a reserva hepática",
        Regex("acorde a", RegexOption.IGNORE_CASE) to "de acordo com",
        Regex("bebidas/día", RegexOption.IGNORE_CASE) to "doses/dia",
        Regex("o elegir", RegexOption.IGNORE_CASE) to "ou escolher",
        Regex("o si", RegexOption.IGNORE_CASE) to "ou se",
        Regex("o más", RegexOption.IGNORE_CASE) to "ou mais",
        Regex("función renal", RegexOption.IGNORE_CASE) to "função renal",
        Regex("función hepática", RegexOption.IGNORE_CASE) to "função hepática",
        Regex("presión arterial", RegexOption.IGNORE_CASE) to "pressão arterial",
        Regex("vía aérea", RegexOption.IGNORE_CASE) to "via aérea",
        Regex("hemorragia digestiva alta", RegexOption.IGNORE_CASE) to "hemorragia digestiva alta",
        Regex("úlcera péptica", RegexOption.IGNORE_CASE) to "úlcera péptica",
        Regex("riesgo sinérgico de", RegexOption.IGNORE_CASE) to "risco sinérgico de",
        Regex("riesgo elevado de", RegexOption.IGNORE_CASE) to "risco elevado de",
        Regex("riesgo aumentado de", RegexOption.IGNORE_CASE) to "risco aumentado de",
        Regex("riesgo de", RegexOption.IGNORE_CASE) to "risco de",
        Regex("evitar uso prolongado", RegexOption.IGNORE_CASE) to "evitar uso prolongado",
        Regex("evitar coadministración", RegexOption.IGNORE_CASE) to "evitar coadministração",
        Regex("evitar combinación", RegexOption.IGNORE_CASE) to "evitar combinação",
        Regex("suspender inmediatamente", RegexOption.IGNORE_CASE) to "suspender imediatamente",
        Regex("suspender de inmediato", RegexOption.IGNORE_CASE) to "suspender imediatamente",
        Regex("en guardia", RegexOption.IGNORE_CASE) to "no plantão",
        Regex("frecuentemente sin síntomas previos", RegexOption.IGNORE_CASE) to "frequentemente sem sintomas prévios",
        Regex("signos de sangrado", RegexOption.IGNORE_CASE) to "sinais de sangramento",
        Regex("sangrado activo", RegexOption.IGNORE_CASE) to "sangramento ativo",
        Regex("sangrado grave", RegexOption.IGNORE_CASE) to "sangramento grave",
        Regex("sin ajuste", RegexOption.IGNORE_CASE) to "sem ajuste",
        Regex("con riesgo de", RegexOption.IGNORE_CASE) to "com risco de",
        Regex("por inhibición", RegexOption.IGNORE_CASE) to "por inibição",
        Regex("por inducción", RegexOption.IGNORE_CASE) to "por indução",
        Regex("concentraciones plasmáticas", RegexOption.IGNORE_CASE) to "concentrações plasmáticas",
        Regex("concentraciones séricas", RegexOption.IGNORE_CASE) to "concentrações séricas",
        Regex("exposición sistémica", RegexOption.IGNORE_CASE) to "exposição sistêmica",
        Regex("p\\. ej\\.", RegexOption.IGNORE_CASE) to "ex.:",
    )

    private val WORD_REPLACEMENTS_PT: List<Pair<Regex, String>> = listOf(
        Regex("\\bAtenuación\\b") to "Atenuação",
        Regex("\\batenuación\\b") to "atenuação",
        Regex("\\bDisminución\\b") to "Diminuição",
        Regex("\\bdisminución\\b") to "diminuição",
        Regex("\\bIncremento\\b") to "Aumento",
        Regex("\\bincremento\\b") to "aumento",
        Regex("\\bElevación\\b") to "Elevação",
        Regex("\\belevación\\b") to "elevação",
        Regex("\\bReducción\\b") to "Redução",
        Regex("\\breducción\\b") to "redução",
        Regex("\\bRiesgo\\b") to "Risco",
        Regex("\\briesgo\\b") to "risco",
        Regex("\\bHiperkalemia\\b") to "Hipercalemia",
        Regex("\\bhiperkalemia\\b") to "hipercalemia",
        Regex("\\bHiperpotasemia\\b") to "Hipercalemia",
        Regex("\\bhiperpotasemia\\b") to "hipercalemia",
        Regex("\\bEmbarazo\\b") to "Gestação",
        Regex("\\bembarazo\\b") to "gestação",
        Regex("\\bLactancia\\b") to "Lactação",
        Regex("\\blactancia\\b") to "lactação",
        Regex("\\bMonitorear\\b") to "Monitorar",
        Regex("\\bmonitorear\\b") to "monitorar",
        Regex("\\bMonitorizar\\b") to "Monitorar",
        Regex("\\bmonitorizar\\b") to "monitorar",
        Regex("\\bEvaluar\\b") to "Avaliar",
        Regex("\\bevaluar\\b") to "avaliar",
        Regex("\\bCoagulopatía\\b") to "Coagulopatia",
        Regex("\\bcoagulopatía\\b") to "coagulopatia",
        Regex("\\bDepuración\\b") to "Depuração",
        Regex("\\bdepuración\\b") to "depuração",
        Regex("\\bLesión\\b") to "Lesão",
        Regex("\\blesión\\b") to "lesão",
        Regex("\\bAntiinflamatoria\\b") to "Anti-inflamatória",
        Regex("\\bantiinflamatoria\\b") to "anti-inflamatória",
        Regex("\\bAntiinflamatorio\\b") to "Anti-inflamatório",
        Regex("\\bantiinflamatorio\\b") to "anti-inflamatório",
        Regex("\\bASA\\b") to "AAS",
        Regex("\\bEmbarazada\\b") to "Gestante",
        Regex("\\bembarazada\\b") to "gestante",
        Regex("\\bSegún\\b") to "Conforme",
        Regex("\\bsegún\\b") to "conforme",
        Regex("\\bMás\\b") to "Mais",
        Regex("\\bmás\\b") to "mais",
        Regex("\\bDía\\b") to "Dia",
        Regex("\\bdía\\b") to "dia",
        Regex("\\bVigilar\\b") to "Vigiar",
        Regex("\\bvigilar\\b") to "vigiar",
        Regex("\\bSangrado\\b") to "Sangramento",
        Regex("\\bsangrado\\b") to "sangramento",
        Regex("\\bFármaco\\b") to "Medicamento",
        Regex("(?<![-\\p{L}])fármaco\\b") to "medicamento",
        Regex("\\bFármacos\\b") to "Medicamentos",
        Regex("(?<![-\\p{L}])fármacos\\b") to "medicamentos",
        Regex("\\bProfármaco\\b") to "Pró-fármaco",
        Regex("\\bprofármaco\\b") to "pró-fármaco",
        Regex("\\bAcción\\b") to "Ação",
        Regex("\\bacción\\b") to "ação",
        Regex("\\bInicio\\b") to "Início",
        Regex("\\binicio\\b") to "início",
        Regex("\\bSelectivo\\b") to "Seletivo",
        Regex("\\bselectivo\\b") to "seletivo",
        Regex("\\bSelectiva\\b") to "Seletiva",
        Regex("\\bselectiva\\b") to "seletiva",
        Regex("\\bReversible\\b") to "Reversível",
        Regex("\\breversible\\b") to "reversível",
        Regex("\\bIrreversible\\b") to "Irreversível",
        Regex("\\birreversible\\b") to "irreversível",
        Regex("\\bInhalado\\b") to "Inalatório",
        Regex("\\binhalado\\b") to "inalatório",
        Regex("\\bBetabloqueante\\b") to "Betabloqueador",
        Regex("\\bbetabloqueante\\b") to "betabloqueador",
        Regex("\\bGlucocorticoide\\b") to "Glicocorticoide",
        Regex("\\bglucocorticoide\\b") to "glicocorticoide",
        Regex("\\bInmunosupresor\\b") to "Imunossupressor",
        Regex("\\binmunosupresor\\b") to "imunossupressor",
        Regex("\\bSustrato\\b") to "Substrato",
        Regex("\\bsustrato\\b") to "substrato",
        Regex("\\bInductor\\b") to "Indutor",
        Regex("\\binductor\\b") to "indutor",
        Regex("\\bFuerte\\b") to "Forte",
        Regex("\\bfuerte\\b") to "forte",
        Regex("\\bDébil\\b") to "Fraco",
        Regex("\\bdébil\\b") to "fraco",
        Regex("\\bInhibición\\b") to "Inibição",
        Regex("\\binhibición\\b") to "inibição",
        Regex("\\bExtracción\\b") to "Extração",
        Regex("\\bextracción\\b") to "extração",
        Regex("\\bEliminación\\b") to "Eliminação",
        Regex("\\beliminación\\b") to "eliminação",
        Regex("\\bAbsorción\\b") to "Absorção",
        Regex("\\babsorción\\b") to "absorção",
        Regex("\\bRecaptación\\b") to "Recaptação",
        Regex("\\brecaptación\\b") to "recaptação",
        Regex("\\bFracción\\b") to "Fração",
        Regex("\\bfracción\\b") to "fração",
        Regex("\\bGeneración\\b") to "Geração",
        Regex("\\bgeneración\\b") to "geração",
        Regex("\\bAdministración\\b") to "Administração",
        Regex("\\badministración\\b") to "administração",
        Regex("\\bCombinación\\b") to "Combinação",
        Regex("\\bcombinación\\b") to "combinação",
        Regex("\\bMúltiples\\b") to "Múltiplos",
        Regex("\\bmúltiples\\b") to "múltiplos",
        Regex("\\bEnantiómero\\b") to "Enantiômero",
        Regex("\\benantiómero\\b") to "enantiômero",
        Regex("\\bLactónico\\b") to "Lactônico",
        Regex("\\blactónico\\b") to "lactônico",
        Regex("\\bPropiónico\\b") to "Propiônico",
        Regex("\\bpropiónico\\b") to "propiônico",
        Regex("\\bDosis\\b") to "Dose",
        Regex("\\bdosis\\b") to "dose",
        Regex("\\bGuardi[aá]\\b") to "Plantão",
        Regex("\\bguardia\\b") to "plantão",
        Regex("\\bNSAIDs?\\b") to "AINE",
        Regex("\\bInhibidores\\b") to "Inibidores",
        Regex("\\binhibidores\\b") to "inibidores",
        Regex("\\bInhibidor\\b") to "Inibidor",
        Regex("\\binhibidor\\b") to "inibidor",
        Regex("\\bAntihipertensivo\\b") to "Anti-hipertensivo",
        Regex("\\bantihipertensivo\\b") to "anti-hipertensivo",
        Regex("\\bAntihipertensiva\\b") to "Anti-hipertensiva",
        Regex("\\bantihipertensiva\\b") to "anti-hipertensiva",
        Regex("\\bPrerrenal\\b") to "Pré-renal",
        Regex("\\bprerrenal\\b") to "pré-renal",
        Regex("\\bSistémica\\b") to "Sistêmica",
        Regex("\\bsistémica\\b") to "sistêmica",
        Regex("\\bSistémico\\b") to "Sistêmico",
        Regex("\\bsistémico\\b") to "sistêmico",
        Regex("\\bSérico\\b") to "Sérico",
        Regex("\\bWarfarina\\b") to "Varfarina",
        Regex("\\bwarfarina\\b") to "varfarina",
        Regex("\\bKetorolaco\\b") to "Cetorolaco",
        Regex("\\bketorolaco\\b") to "cetorolaco",
        Regex("\\bKetoconazol\\b") to "Cetoconazol",
        Regex("\\bketoconazol\\b") to "cetoconazol",
        Regex("\\bLitio\\b") to "Lítio",
        Regex("\\blitio\\b") to "lítio",
        Regex("\\bLosartán\\b") to "Losartana",
        Regex("\\blosartán\\b") to "losartana",
        Regex("\\bValsartán\\b") to "Valsartana",
        Regex("\\bvalsartán\\b") to "valsartana",
        Regex("\\bAmlodipino\\b") to "Anlodipino",
        Regex("\\bamlodipino\\b") to "anlodipino",
        Regex("\\bCelecoxib\\b") to "Celecoxibe",
        Regex("\\bcelecoxib\\b") to "celecoxibe",
        Regex("\\bEtoricoxib\\b") to "Etoricoxibe",
        Regex("\\betoricoxib\\b") to "etoricoxibe",
        Regex("\\bSustituir\\b") to "Substituir",
        Regex("\\bsustituir\\b") to "substituir",
        Regex("\\bEn\\b") to "Em",
        Regex("\\ben\\b") to "em",
        Regex("\\bdel\\b") to "do",
        Regex("\\by\\b") to "e",
        Regex("\\bcon\\b") to "com",
        Regex("\\bsin\\b") to "sem",
    )
}
