package com.autamedica.android.domain.model

import java.util.Locale

data class SuggestedClinicalQuestion(
    val question: String,
    val priority: String = "medium", // critical | high | medium
)

/**
 * Guía clínica para la call. Paridad funcional con ConsultationContextPanel (web):
 * motivo, red flags y preguntas sugeridas al frente del HUD médico.
 *
 * Hasta cablear el endpoint /context de anamnesis+extraction, se arma con
 * contexto local + heurística de motivo (misma intención clínica que la web).
 */
data class CallClinicalGuidance(
    val chiefComplaint: String? = null,
    val presentIllness: String? = null,
    val redFlags: List<String> = emptyList(),
    val familyHistory: List<String> = emptyList(),
    val suggestedQuestions: List<SuggestedClinicalQuestion> = emptyList(),
) {
    val hasContent: Boolean
        get() = !chiefComplaint.isNullOrBlank() ||
            !presentIllness.isNullOrBlank() ||
            redFlags.isNotEmpty() ||
            familyHistory.isNotEmpty() ||
            suggestedQuestions.isNotEmpty()
}

object CallClinicalGuidanceBuilder {
    internal fun shouldUsePortuguese(
        countryCode: String?,
        languageTag: String = Locale.getDefault().language,
    ): Boolean = when {
        countryCode.equals("BR", ignoreCase = true) -> true
        countryCode.equals("AR", ignoreCase = true) -> false
        else -> languageTag.equals("pt", ignoreCase = true)
    }

    fun fromLocalContext(
        context: PatientClinicalContext?,
        appointmentNotes: String?,
        preconsultationReason: String?,
        countryCode: String? = null,
    ): CallClinicalGuidance {
        val usePt = shouldUsePortuguese(countryCode)
        val motivo = context?.chiefComplaint?.takeIf { it.isNotBlank() }
            ?: context?.presentIllness?.takeIf { it.isNotBlank() }
            ?: appointmentNotes?.takeIf { it.isNotBlank() }
            ?: preconsultationReason?.takeIf { it.isNotBlank() }

        val redFlags = buildList {
            context?.allergies.orEmpty().filter { it.isNotBlank() }.forEach { allergy ->
                add("Alergia: $allergy")
            }
            context?.chronicDiseases.orEmpty().filter { it.isNotBlank() }.forEach { disease ->
                add("Antecedente: $disease")
            }
            val meds = context?.medications?.takeIf { it.isNotBlank() }
            if (meds != null) {
                add(if (usePt) "Medicação atual: $meds" else "Medicación actual: $meds")
            }
        }

        val questions = buildQuestionsForMotivo(motivo, context, usePt)

        return CallClinicalGuidance(
            chiefComplaint = motivo,
            presentIllness = context?.presentIllness?.takeIf { it.isNotBlank() },
            redFlags = redFlags,
            familyHistory = context?.familyHistory.orEmpty().filter { it.isNotBlank() },
            suggestedQuestions = questions,
        )
    }

    private fun buildQuestionsForMotivo(
        motivo: String?,
        context: PatientClinicalContext?,
        usePt: Boolean,
    ): List<SuggestedClinicalQuestion> {
        val text = (motivo ?: "").lowercase(Locale.ROOT)
        val questions = mutableListOf<SuggestedClinicalQuestion>()

        when {
            text.contains("cefalea") || text.contains("cefaleia") ||
                text.contains("dolor de cabeza") || text.contains("dor de cabeça") ||
                text.contains("dor de cabeca") || text.contains("migra") ||
                text.contains("enxaqueca") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Início súbito (“a pior da vida”) ou gradual?"
                    else "¿Inicio súbito (“el peor de la vida”) o gradual?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Febre, rigidez de nuca, confusão ou déficit neurológico?"
                    else "¿Fiebre, rigidez de nuca, confusión o déficit neurológico?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Fotofobia, náuseas, aura visual ou dor unilateral?"
                    else "¿Fotofobia, náuseas, aura visual o dolor unilateral?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Quais analgésicos usou e qual foi a resposta?"
                    else "¿Qué analgésicos usó y con qué respuesta?",
                    "medium",
                )
            }
            text.contains("pecho") || text.contains("peito") ||
                text.contains("torácic") || text.contains("toracic") ||
                text.contains("precordial") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Dor em repouso, irradiação para braço/mandíbula ou dispneia?"
                    else "¿Dolor en reposo, irradiación a brazo/mandíbula o disnea?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Sudorese, náuseas ou síncope associada?"
                    else "¿Sudoración, náuseas o síncope asociado?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Fatores de risco cardiovascular (HAS, DM, tabagismo)?"
                    else "¿Factores de riesgo cardiovascular (HTA, DM, tabaquismo)?",
                    "high",
                )
            }
            text.contains("disnea") || text.contains("dispneia") ||
                text.contains("falta de aire") || text.contains("falta de ar") ||
                text.contains("ahogo") || text.contains("respir") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Início súbito, aos esforços ou em repouso?"
                    else "¿Inicio súbito, esfuerzo o en reposo?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Dor torácica, hemoptise, febre ou edema de pernas?"
                    else "¿Dolor torácico, hemoptisis, fiebre o edema de piernas?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Asma/DPOC conhecidos e uso de inaladores?"
                    else "¿Asma/EPOC conocidos y uso de inhaladores?",
                    "high",
                )
            }
            text.contains("abdomen") || text.contains("abdômen") || text.contains("abdom") ||
                text.contains("estómago") || text.contains("estômago") || text.contains("estomago") ||
                text.contains("vómito") || text.contains("vômito") || text.contains("vomito") ||
                text.contains("diarrea") || text.contains("diarreia") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Localização, irradiação e sinais de alerta (rigidez, sangue)?"
                    else "¿Localización, irradiación y signos de alarma (rigidez, sangre)?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Febre, intolerância oral ou desidratação?"
                    else "¿Fiebre, intolerancia oral o deshidratación?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Última evacuação e presença de diarreia ou constipação?"
                    else "¿Última deposición y si hay diarrea o estreñimiento?",
                    "medium",
                )
            }
            text.contains("mareo") || text.contains("tontura") ||
                text.contains("vértigo") || text.contains("vertigo") || text.contains("vertigem") ||
                text.contains("desmayo") || text.contains("desmaio") ||
                text.contains("síncope") || text.contains("sincope") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Perda de consciência ou apenas instabilidade?"
                    else "¿Pérdida de conciencia o solo inestabilidad?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Palpitações, dor no peito ou déficit neurológico?"
                    else "¿Palpitaciones, dolor de pecho o déficit neurológico?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Relação com ortostatismo, jejum ou medicação?"
                    else "¿Relación con ortostatismo, ayuno o medicación?",
                    "high",
                )
            }
            text.contains("fiebre") || text.contains("febre") ||
                text.contains("infec") || text.contains("infecç") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Quantos dias de febre e qual foi o pico máximo?"
                    else "¿Cuántos días de fiebre y cuál fue el pico máximo?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Foco infeccioso local (tosse, urina, pele, ouvido)?"
                    else "¿Foco infeccioso local (tos, orina, piel, oído)?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Contatos, viagens recentes ou imunossupressão?"
                    else "¿Contactos, viajes recientes o inmunosupresión?",
                    "medium",
                )
            }
            text.contains("ansiedad") || text.contains("ansiedade") ||
                text.contains("pánico") || text.contains("pânico") || text.contains("panico") ||
                text.contains("estrés") || text.contains("estresse") || text.contains("estres") ||
                text.contains("depresión") || text.contains("depressão") || text.contains("depres") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Ideação de autolesão ou risco iminente?"
                    else "¿Ideación de autolesión o riesgo inminente?",
                    "critical",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Desde quando, gatilhos e impacto funcional?"
                    else "¿Desde cuándo, disparadores y impacto funcional?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Sono, apetite e uso de substâncias ou psicofármacos?"
                    else "¿Sueño, apetito y uso de sustancias o psicofármacos?",
                    "medium",
                )
            }
            text.contains("hipertens") || text.contains("presión") || text.contains("presion") ||
                text.contains("pressão") || text.contains("pressao") ||
                text.contains("hta") || text.contains("has") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Últimas aferições de pressão e sintomas associados (cefaleia, visão)?"
                    else "¿Últimas tomas de presión y síntomas asociados (cefalea, visión)?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Adesão aos anti-hipertensivos e horários?"
                    else "¿Adherencia a antihipertensivos y horarios?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Edema, dispneia ou dor torácica recentes?"
                    else "¿Edema, disnea o dolor torácico recientes?",
                    "critical",
                )
            }
            text.contains("diabet") || text.contains("glucem") || text.contains("glicem") ||
                text.contains("azúcar") || text.contains("azucar") ||
                text.contains("açúcar") || text.contains("acucar") -> {
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Últimas glicemias / HbA1c e sintomas de hipo ou hiperglicemia?"
                    else "¿Últimas glucemias / HbA1c y síntomas de hipo o hiperglucemia?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Adesão à insulina ou antidiabéticos orais?"
                    else "¿Adherencia a insulina/antidiabéticos orales?",
                    "high",
                )
                questions += SuggestedClinicalQuestion(
                    if (usePt) "Feridas, infecções ou alterações visuais?"
                    else "¿Heridas, infecciones o cambios visuales?",
                    "medium",
                )
            }
            else -> {
                if (!motivo.isNullOrBlank()) {
                    questions += SuggestedClinicalQuestion(
                        if (usePt) "Desde quando e como evoluiu o sintoma principal?"
                        else "¿Desde cuándo y cómo evolucionó el síntoma principal?",
                        "high",
                    )
                    questions += SuggestedClinicalQuestion(
                        if (usePt) "O que piora e o que alivia o sintoma?"
                        else "¿Qué lo agrava y qué lo alivia?",
                        "medium",
                    )
                    questions += SuggestedClinicalQuestion(
                        if (usePt) "Houve tratamentos prévios e qual foi a resposta?"
                        else "¿Hubo tratamientos previos y qué respuesta tuvieron?",
                        "medium",
                    )
                    questions += SuggestedClinicalQuestion(
                        if (usePt) "Há sinais de alerta que preocupam neste momento?"
                        else "¿Signos de alarma que te preocupen ahora mismo?",
                        "high",
                    )
                }
            }
        }

        if (context?.allergies.orEmpty().any { it.isNotBlank() }) {
            questions.add(
                0,
                SuggestedClinicalQuestion(
                    if (usePt) "Antes de prescrever medicamentos: confirmar alergias e reações prévias"
                    else "Antes de indicar fármacos: confirmar alergias y reacciones previas",
                    "critical",
                ),
            )
        }

        return questions.distinctBy { it.question }.take(5)
    }
}
