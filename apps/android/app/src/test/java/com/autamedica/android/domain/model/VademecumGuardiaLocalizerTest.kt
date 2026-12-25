package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.util.Locale

class VademecumGuardiaLocalizerTest {

    private val ptBr: Locale = Locale.forLanguageTag("pt-BR")
    private val esAr: Locale = Locale.forLanguageTag("es-AR")

    @Test
    fun `QA4 enalapril plus ibuprofen alert renders in pt BR without raw internal codes`() {
        val alert = GuardiaInteractionAlert(
            interactionId = "INT-CH42-043",
            scope = "comedication_vs_comedication",
            leftDrugId = "DRG-ENALAPRIL",
            leftInnEs = "Enalapril",
            leftRole = "comedication",
            rightDrugId = "DRG-IBUPROFENO",
            rightInnEs = "Ibuprofeno",
            rightRole = "comedication",
            interactionType = "pharmacodynamic",
            severityTier = "major_action_required",
            clinicalConsequence = "Ibuprofeno (AINE propiónico no selectivo): Atenuación del efecto antihipertensivo del IECA y riesgo sinérgico de lesión renal aguda (IRA prerrenal) e hiperkalemia potencialmente grave.",
            actionNow = "Evitar uso prolongado o altas dosis en guardia; preferir paracetamol si solo requiere analgesia no inflamatoria. Si es imprescindible, hidratar, limitar a días mínimos y evitar triple asociación con diurético.",
        )

        val localized = VademecumGuardiaLocalizer.localizeInteraction(alert, ptBr)

        assertThat(localized.header).doesNotContain("MAJOR_ACTION_REQUIRED")
        assertThat(localized.header).doesNotContain("comedication_vs_comedication")
        assertThat(localized.header).doesNotContain("[")
        assertThat(localized.header).contains("Interação grave — ação necessária")
        assertThat(localized.header).contains("Enalapril + Ibuprofeno")
        assertThat(localized.header).contains("entre medicações em uso")

        assertThat(localized.consequence).contains("AINE propiônico não seletivo")
        assertThat(localized.consequence).contains("lesão renal aguda")
        assertThat(localized.consequence).contains("hipercalemia")
        assertThat(localized.consequence).doesNotContain("Atenuación")
        assertThat(localized.consequence).doesNotContain("riesgo")
        assertThat(localized.consequence).doesNotContain("lesión")

        assertThat(localized.actionNow).contains("plantão")
        assertThat(localized.actionNow).doesNotContain("guardia")
        assertThat(localized.actionNow).doesNotContain("asociación")
    }

    @Test
    fun `spanish locale preserves clinical spanish while stripping raw enum and scope codes`() {
        val alert = GuardiaInteractionAlert(
            interactionId = "INT-CH42-043",
            scope = "comedication_vs_comedication",
            leftDrugId = "DRG-ENALAPRIL",
            leftInnEs = "Enalapril",
            leftRole = "comedication",
            rightDrugId = "DRG-IBUPROFENO",
            rightInnEs = "Ibuprofeno",
            rightRole = "comedication",
            interactionType = "pharmacodynamic",
            severityTier = "major_action_required",
            clinicalConsequence = "Ibuprofeno (AINE propiónico no selectivo): Atenuación del efecto antihipertensivo del IECA.",
            actionNow = "Evitar uso prolongado en guardia.",
        )

        val localized = VademecumGuardiaLocalizer.localizeInteraction(alert, esAr)

        assertThat(localized.header).doesNotContain("MAJOR_ACTION_REQUIRED")
        assertThat(localized.header).doesNotContain("comedication_vs_comedication")
        assertThat(localized.header).contains("Interacción grave — acción requerida")
        assertThat(localized.header).contains("entre medicaciones en uso")
        assertThat(localized.consequence).contains("Atenuación")
        assertThat(localized.actionNow).contains("guardia")
    }

    @Test
    fun `red flag RAM advisories for enalapril and ibuprofen render in pt BR without spanish leaks`() {
        val adrs = listOf(
            GuardiaRedFlagAdr(
                adrId = "ADR-CH30-001",
                regimenRole = "comedication",
                targetDrugId = "DRG-ENALAPRIL",
                targetInnEs = "Enalapril",
                organSystem = "Inmunológico",
                reactionNameEs = "Angioedema por IECA (facial, laríngeo y visceral)",
                guardiaAlertTier = "red_flag_stop_immediately",
                actionNow = "Suspender TODOS los IECA de por vida; proteger vía aérea de inmediato.",
            ),
            GuardiaRedFlagAdr(
                adrId = "ADR-CH30-002",
                regimenRole = "comedication",
                targetDrugId = "DRG-ENALAPRIL",
                targetInnEs = "Enalapril",
                organSystem = "Renal",
                reactionNameEs = "Hiperkalemia y lesión renal aguda hemodinámica",
                guardiaAlertTier = "red_flag_stop_immediately",
                actionNow = "Suspender IECA ante hiperkalemia grave o elevación aguda significativa de creatinina.",
            ),
            GuardiaRedFlagAdr(
                adrId = "ADR-CH42-001",
                regimenRole = "comedication",
                targetDrugId = "DRG-IBUPROFENO",
                targetInnEs = "Ibuprofeno",
                organSystem = "GI",
                reactionNameEs = "Úlcera péptica, hemorragia digestiva alta y perforación",
                guardiaAlertTier = "red_flag_stop_immediately",
                actionNow = "Suspender inmediatamente todo NSAID, reanimación hemodinámica, IBP IV y endoscopía digestiva urgente.",
            ),
        )

        val localized = adrs.map { VademecumGuardiaLocalizer.localizeAdr(it, ptBr) }
        val joined = localized.joinToString("\n") { "${it.drugName}: ${it.reactionName} — ${it.actionNow}" }

        assertThat(joined).contains("Hipercalemia e lesão renal aguda hemodinâmica")
        assertThat(joined).contains("endoscopia digestiva urgente")
        assertThat(joined).doesNotContain("vía aérea")
        assertThat(joined).doesNotContain("inmediatamente")
        assertThat(joined).doesNotContain("lesión")
        assertThat(joined).doesNotContain("perforación")
        assertThat(joined).doesNotContain("NSAID")
    }

    @Test
    fun `duplication alerts strip raw regimen roles and render in pt BR`() {
        val exactDup = GuardiaDuplicationAlert(
            duplicationType = "exact_ingredient_duplicate",
            severityTier = "major_action_required",
            sharedCode = "DRG-ENALAPRIL",
            sharedLabel = "Enalapril",
            drugAInnEs = "Enalapril",
            drugBInnEs = "Enalapril",
            clinicalMessage = "Duplicación exacta del principio activo Enalapril entre candidate y comedication.",
        )
        val tripleWhammy = GuardiaDuplicationAlert(
            duplicationType = "triple_whammy_nephrotoxic_triad",
            severityTier = "major_action_required",
            sharedCode = "TRIPLE-WHAMMY",
            sharedLabel = "Triple Whammy",
            clinicalMessage = "Combinación concomitante de inhibidor RAS + diurético + AINE en el tratamiento completo: riesgo agudo de lesión renal aguda prerrenal/hemodinámica e hiperpotasemia.",
        )

        val locExact = VademecumGuardiaLocalizer.localizeDuplication(exactDup, ptBr)
        assertThat(locExact.message).doesNotContain("candidate")
        assertThat(locExact.message).doesNotContain("comedication")
        assertThat(locExact.message).contains("Duplicação exata do princípio ativo Enalapril")

        val locTriple = VademecumGuardiaLocalizer.localizeDuplication(tripleWhammy, ptBr)
        assertThat(locTriple.message).contains("lesão renal aguda pré-renal/hemodinâmica e hipercalemia")
        assertThat(locTriple.message).doesNotContain("riesgo")
    }

    @Test
    fun `context alerts hide raw severity enum and localize pregnancy and renal labels in pt BR`() {
        val ctx = GuardiaContextAlert(
            ruleId = "CTX-CH30-001",
            regimenRole = "candidate",
            targetDrugId = "DRG-LOSARTAN",
            targetInnEs = "Losartán",
            contextDomain = "pregnancy",
            conditionKey = "pregnancy_fetopathy_contraindicated",
            conditionLabelEs = "Embarazo (todos los trimestres)",
            thresholdSpec = "Cualquier trimestre",
            severityTier = "contraindicated",
            clinicalConsequence = "Riesgo de insuficiencia renal fetal en embarazo.",
            doseAdjustmentRule = "Suspender inmediatamente sin ajuste posible.",
            actionNow = "Suspender de inmediato y sustituir fármaco.",
        )

        val localized = VademecumGuardiaLocalizer.localizeContextAlert(ctx, ptBr)

        assertThat(localized.header).doesNotContain("CONTRAINDICATED")
        assertThat(localized.header).doesNotContain("[")
        assertThat(localized.header).contains("Contraindicado · Losartana · Gestação")
        assertThat(localized.consequence).contains("Risco de insuficiência renal")
        assertThat(localized.consequence).contains("gestação")
        assertThat(localized.actionNow).contains("Suspender imediatamente")
        assertThat(localized.actionNow).doesNotContain("fármaco")
    }

    @Test
    fun `suggestionLabel prefers dcbPt over innEs in pt BR`() {
        val suggestion = VademecumIngredientSuggestion(
            id = "DRG-AMLODIPINO",
            innEs = "Amlodipino",
            dcbPt = "Besilato de anlodipino",
            category = "Antihipertensivo",
        )

        val ptLabel = VademecumGuardiaLocalizer.suggestionLabel(suggestion, ptBr)
        val esLabel = VademecumGuardiaLocalizer.suggestionLabel(suggestion, esAr)

        assertThat(ptLabel).isEqualTo("+ Besilato de anlodipino (Anti-hipertensivo)")
        assertThat(esLabel).isEqualTo("+ Amlodipino (Antihipertensivo)")
    }

    @Test
    fun `blocking override gate remains strictly enforced for major interactions`() {
        assertThat(GuardiaDecisionTier.MAJOR_ACTION_REQUIRED.isBlockingOrRequiresOverride).isTrue()
        assertThat(GuardiaDecisionTier.CONTRAINDICATED.isBlockingOrRequiresOverride).isTrue()
        assertThat(GuardiaDecisionTier.MODERATE_MONITOR.isBlockingOrRequiresOverride).isFalse()
        assertThat(GuardiaDecisionTier.CLEAR.isBlockingOrRequiresOverride).isFalse()
    }

    @Test
    fun `hepatic contraindication context alert translates cleanly to pt BR`() {
        val ctx = GuardiaContextAlert(
            ruleId = "CTX-CH42-008",
            regimenRole = "candidate",
            targetDrugId = "DRG-ACIDO-ACETILSALICILICO",
            targetInnEs = "Ácido acetilsalicílico",
            contextDomain = "hepatic",
            conditionKey = "severe_chronic_liver_disease",
            conditionLabelEs = "Hepatopatía crónica grave",
            thresholdSpec = "child_pugh_c",
            severityTier = "contraindicated",
            clinicalConsequence = "Lesión hepática adicional, coagulopatía y hemorragia digestiva variceal o mucosa severa.",
            doseAdjustmentRule = "Evitar ácido acetilsalicílico en hepatopatía crónica grave según Cuadro 42-2 (p. 1539).",
            actionNow = "Evitar ASA analgésica/antiinflamatoria; evaluar analgesia segura acorde a reserva hepática.",
        )

        val localized = VademecumGuardiaLocalizer.localizeContextAlert(ctx, ptBr)

        assertThat(localized.conditionLabel).isEqualTo("Hepatopatia crônica grave")
        assertThat(localized.consequence).contains("Lesão hepática adicional, coagulopatia e hemorragia digestiva varicosa ou mucosa grave")
        assertThat(localized.actionNow).contains("Evitar AAS")
        assertThat(localized.actionNow).contains("avaliar")
        assertThat(localized.actionNow).doesNotContain("evaluar")
        assertThat(localized.actionNow).doesNotContain("acorde")
    }

    @Test
    fun `pharmacologicalClass localizes diuretics and beta2 agonists with proper accents in pt BR and es AR`() {
        val furoClassPt = VademecumGuardiaLocalizer.pharmacologicalClass(
            "Diurético de asa (inhibidor NKCC2)",
            ptBr,
        )
        val furoClassEs = VademecumGuardiaLocalizer.pharmacologicalClass(
            "Diurético de asa (inhibidor NKCC2)",
            esAr,
        )
        assertThat(furoClassPt).isEqualTo("Diurético de alça (inibidor NKCC2)")
        assertThat(furoClassEs).isEqualTo("Diurético de asa (inhibidor NKCC2)")

        val formoterolRaw = "Agonista beta2 adrenergico de accion prolongada e inicio rapido (LABA)"
        val formoterolPt = VademecumGuardiaLocalizer.pharmacologicalClass(formoterolRaw, ptBr)
        val formoterolEs = VademecumGuardiaLocalizer.pharmacologicalClass(formoterolRaw, esAr)

        assertThat(formoterolPt)
            .isEqualTo("Agonista beta-2 adrenérgico de ação prolongada e início rápido (LABA)")
        assertThat(formoterolEs)
            .isEqualTo("Agonista beta-2 adrenérgico de acción prolongada e inicio rápido (LABA)")
        assertThat(formoterolPt).doesNotContain("accion")
        assertThat(formoterolPt).doesNotContain("rapido")
        assertThat(formoterolEs).doesNotContain("adrenergico")
        assertThat(formoterolEs).doesNotContain("accion")

        val ppiRaw = "Inhibidor de la bomba de protones (IBP) VO/IV con baja inhibicion de CYP2C19"
        assertThat(VademecumGuardiaLocalizer.pharmacologicalClass(ppiRaw, ptBr))
            .isEqualTo("Inibidor da bomba de prótons (IBP) VO/IV com baixa inibição de CYP2C19")
        assertThat(VademecumGuardiaLocalizer.pharmacologicalClass(ppiRaw, esAr))
            .isEqualTo("Inhibidor de la bomba de protones (IBP) VO/IV con baja inhibición de CYP2C19")

        val nsaidRaw = "NSAID - Ácido propiónico"
        assertThat(VademecumGuardiaLocalizer.pharmacologicalClass(nsaidRaw, ptBr))
            .isEqualTo("AINE — Ácido propiônico")
        assertThat(VademecumGuardiaLocalizer.pharmacologicalClass(nsaidRaw, esAr))
            .isEqualTo("AINE — Ácido propiónico")
    }
}
