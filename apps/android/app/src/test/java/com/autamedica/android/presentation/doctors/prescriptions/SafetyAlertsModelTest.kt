package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.GuardiaContextAlert
import com.autamedica.android.domain.model.GuardiaDuplicationAlert
import com.autamedica.android.domain.model.GuardiaInteractionAlert
import com.autamedica.android.domain.model.GuardiaJustifiedAlternative
import com.autamedica.android.domain.model.GuardiaRedFlagAdr
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.util.Locale

class SafetyAlertsModelTest {

    private val ptBr: Locale = Locale.forLanguageTag("pt-BR")

    private fun screenshotScenario(): RegimenEvaluationResult = RegimenEvaluationResult(
        interactions = listOf(
            GuardiaInteractionAlert(
                interactionId = "INT-TEST-001",
                scope = "candidate_vs_comedication",
                leftDrugId = "DRG-AAS",
                leftInnEs = "Ácido acetilsalicílico",
                leftRole = "candidate",
                rightDrugId = "DRG-IBUPROFENO",
                rightInnEs = "Ibuprofeno",
                rightRole = "comedication",
                interactionType = "pharmacodynamic",
                severityTier = "major_action_required",
                clinicalConsequence = "Aumento sinérgico del riesgo de hemorragia digestiva alta. Vigilar signos de sangrado (Cuadro 42-2, p. 1539).",
                actionNow = "Preferir paracetamol para dolor o fiebre; si el AINE es necesario, asociar IBP.",
                sourceChapterId = "CH-42",
                sourcePages = "pp. 1539-1541",
            ),
        ),
        duplicationAlerts = listOf(
            GuardiaDuplicationAlert(
                duplicationType = "same_class_duplication",
                severityTier = "moderate_monitor",
                sharedCode = "NSAID",
                sharedLabel = "AINE",
                drugAInnEs = "Ibuprofeno",
                drugBInnEs = "Ácido acetilsalicílico",
                clinicalMessage = "Duplicidad terapéutica de clase AINE.",
            ),
        ),
        patientContextAlerts = listOf(
            GuardiaContextAlert(
                ruleId = "CTX-TEST-001",
                regimenRole = "candidate",
                targetDrugId = "DRG-AAS",
                targetInnEs = "Ácido acetilsalicílico",
                contextDomain = "hepatic",
                conditionKey = "test_unmapped_hepatic_key",
                conditionLabelEs = "Hepatopatía crónica grave",
                thresholdSpec = "child_pugh_c",
                severityTier = "contraindicated",
                clinicalConsequence = "Lesión hepática adicional y riesgo de sangrado (Cuadro 42-2 (p. 1539)).",
                doseAdjustmentRule = "",
                actionNow = "Evitar el uso del fármaco.",
                sourceChapterId = "CH-42",
                sourcePages = "p. 1539",
            ),
        ),
        guardiaRedFlagAdrs = listOf(
            GuardiaRedFlagAdr("ADR-CH42-006", "candidate", "DRG-AAS", "Ácido acetilsalicílico", "gi", "Dispepsia", "major", "Reevaluar"),
            GuardiaRedFlagAdr("ADR-CH42-006", "comedication", "DRG-IBUPROFENO", "Ibuprofeno", "gi", "Dispepsia", "major", "Reevaluar"),
            GuardiaRedFlagAdr("ADR-CH42-009", "candidate", "DRG-PARACETAMOL", "Paracetamol", "hepatic", "Necrosis hepática", "major", "NAC"),
        ),
        resolvedCount = 2,
        coverageVerified = true,
        justifiedAlternatives = listOf(ibuprofenAlternative),
        verifiedAlternatives = listOf(ibuprofenAlternative),
    )

    private val ibuprofenAlternative = GuardiaJustifiedAlternative(
        alternativeId = "ALT-1",
        problematicDrugId = "DRG-IBUPROFENO",
        problematicInnEs = "Ibuprofeno",
        blockingScenarioEs = "x",
        alternativeDrugId = "DRG-PARACETAMOL",
        alternativeInnEs = "Paracetamol",
        clinicalJustification = "x",
        metabolicOrSafetyAdvantage = "x",
        crossReactivityStatus = "none",
        triggerCode = "INT-TEST-001",
    )

    private val cough = "acei_induced_dry_cough"
    private val hepatic = "severe_hepatic_impairment_prodrug_activation"
    private val pregnancy = "pregnancy_fetopathy_contraindicated"

    private fun enalaprilCards(vararg triggers: String, checked: Boolean = true): List<SafetyAlertCard> {
        val base = screenshotScenario()
        val alternatives = listOf(
            Triple("ALT-CH30-001", cough, "LOSARTAN"),
            Triple("ALT-CH30-003", "hfref_superior_mortality_benefit_without_angioedema", "SACUBITRIL-VALSARTAN"),
            Triple("ALT-CH30-004", hepatic, "LISINOPRIL"),
            Triple("ALT-TEST-1", "", "ALISKIREN"),
            Triple("ALT-TEST-2", "other", "VALSARTAN"),
        ).map { (id, trigger, drug) ->
            ibuprofenAlternative.copy(
                alternativeId = id, problematicDrugId = "DRG-ENALAPRIL", problematicInnEs = "Enalapril",
                alternativeDrugId = "DRG-$drug", alternativeInnEs = drug, triggerCode = trigger,
            )
        }
        val evaluation = base.copy(
            patientContextAlerts = triggers.map { key ->
                base.patientContextAlerts.single().copy(
                    targetDrugId = "DRG-ENALAPRIL", targetInnEs = "Enalapril",
                    ruleId = "rule-$key", conditionKey = key,
                    contextDomain = if (key == pregnancy) "pregnancy" else "comorbidity",
                    severityTier = if (key == pregnancy) "contraindicated" else "moderate_monitor",
                )
            },
            interactions = emptyList(), duplicationAlerts = emptyList(), guardiaRedFlagAdrs = emptyList(),
            justifiedAlternatives = alternatives,
            verifiedAlternatives = if (checked) alternatives else emptyList(),
        )
        return SafetyAlertsModel.from(evaluation, ptBr).cards
    }

    @Test
    fun enalaprilPregnancyNeverListsRasReplacements() {
        val card = enalaprilCards(pregnancy).single()
        assertThat(card.kind).isEqualTo(SafetyAlertKind.CONTRAINDICATED)
        assertThat(card.suggestion).isNull()
        assertThat(card.suggestions).isEmpty()
    }

    @Test
    fun eachCardOnlyGetsItsOwnExactTrigger() {
        val cards = enalaprilCards(cough, hepatic)
        assertThat(cards[0].suggestions.map { it.alternativeDrugId }).containsExactly("DRG-LOSARTAN")
        assertThat(cards[1].suggestions.map { it.alternativeDrugId }).containsExactly("DRG-LISINOPRIL")
    }

    @Test
    fun absentUnmatchedOrUnverifiedTriggersNeverFallBackToDrugOrName() {
        assertThat(enalaprilCards("", "hepatic", "other_condition").flatMap { it.suggestions }).isEmpty()
        assertThat(enalaprilCards(hepatic, checked = false).single().suggestions).isEmpty()
        val wrongId = ibuprofenAlternative.copy(problematicDrugId = "DRG-OTHER")
        val evaluation = screenshotScenario().copy(
            justifiedAlternatives = listOf(wrongId), verifiedAlternatives = listOf(wrongId),
        )
        assertThat(SafetyAlertsModel.from(evaluation, ptBr).cards.flatMap { it.suggestions }).isEmpty()
    }

    @Test
    fun groupedAdrsKeepDrugAndTriggerPairedAndNeverInheritInteractionSuggestions() {
        val base = screenshotScenario()
        val adrs = base.guardiaRedFlagAdrs.take(2)
        val wrongPair = ibuprofenAlternative.copy(triggerCode = adrs.first().adrId)
        val evaluation = base.copy(
            guardiaRedFlagAdrs = listOf(adrs.first(), adrs.last().copy(adrId = "ADR-OTHER")),
            justifiedAlternatives = listOf(wrongPair, ibuprofenAlternative),
            verifiedAlternatives = listOf(wrongPair, ibuprofenAlternative),
        )
        val model = SafetyAlertsModel.from(evaluation, ptBr)
        assertThat(model.cardsFor(SafetyAlertKind.ADR).flatMap { it.suggestions }).isEmpty()
        assertThat(model.cardsFor(SafetyAlertKind.MAJOR).single().suggestions.single().triggerCode)
            .isEqualTo("INT-TEST-001")
    }

    @Test
    fun `groups the screenshot scenario into 4 cards with summary counts`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)

        assertThat(model.counts.major).isEqualTo(1)
        assertThat(model.counts.contraindicated).isEqualTo(1)
        assertThat(model.counts.duplication).isEqualTo(1)
        assertThat(model.counts.adr).isEqualTo(2)
        // interaction (+ merged NSAID duplication), contraindication, 2 grouped ADR
        assertThat(model.cards).hasSize(4)
        assertThat(model.cards.first().kind).isEqualTo(SafetyAlertKind.CONTRAINDICATED)
    }

    @Test
    fun `duplication of the same pair is merged into the interaction card`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)
        val interaction = model.cards.first { it.kind == SafetyAlertKind.MAJOR }

        assertThat(interaction.includes).contains(SafetyAlertKind.DUPLICATION)
        assertThat(interaction.duplicationNotes).hasSize(1)
        assertThat(model.cardsFor(SafetyAlertKind.DUPLICATION)).containsExactly(interaction)
        assertThat(model.cards.none { it.kind == SafetyAlertKind.DUPLICATION }).isTrue()
    }

    @Test
    fun `identical ADR across drugs becomes a single card listing both drugs`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)
        val adrCards = model.cards.filter { it.kind == SafetyAlertKind.ADR }

        assertThat(adrCards).hasSize(2)
        val shared = adrCards.first { it.drugNames.size == 2 }
        assertThat(shared.drugNames).containsExactly("Ácido acetilsalicílico", "Ibuprofeno")
    }

    @Test
    fun `visible text has no internal book references nor spanish leftovers in pt-BR`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)
        val visible = model.cards.flatMap {
            listOf(it.title, it.what, it.action, it.detailConsequence, it.detailAction) +
                it.duplicationNotes + listOfNotNull(it.detailAdjustment)
        }.joinToString("\n")

        assertThat(visible).doesNotContain("Cuadro")
        assertThat(visible).doesNotContain("42-2")
        assertThat(visible).doesNotContain("1539")
        assertThat(visible).doesNotContain("Hepatopatía")
        assertThat(visible).doesNotContain("Lesión hepática")
        assertThat(visible).contains("Hepatopatia crônica grave")
        assertThat(visible).contains("Lesão hepática adicional")
    }

    @Test
    fun `sources go to the detail line instead of the text`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)
        val interaction = model.cards.first { it.kind == SafetyAlertKind.MAJOR }

        assertThat(interaction.sourceLines).containsExactly("cap. 42 · pp. 1539-1541")
    }

    @Test
    fun `suggestion is exposed only for cards that involve the problematic drug`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)

        val interaction = model.cards.first { it.kind == SafetyAlertKind.MAJOR }
        assertThat(interaction.suggestion?.problematicName).isEqualTo("Ibuprofeno")
        assertThat(interaction.suggestion?.alternativeDrugId).isEqualTo("DRG-PARACETAMOL")
        val contra = model.cards.first { it.kind == SafetyAlertKind.CONTRAINDICATED }
        assertThat(contra.suggestion).isNull()
    }

    @Test
    fun `short lines are the first sentence and the full text stays in the detail`() {
        val model = SafetyAlertsModel.from(screenshotScenario(), ptBr)
        val interaction = model.cards.first { it.kind == SafetyAlertKind.MAJOR }

        assertThat(interaction.what).doesNotContain("sangramento")
        assertThat(interaction.detailConsequence).contains("sangramento")
    }

    @Test
    fun `cleanText strips table and page references but keeps clinical text`() {
        assertThat(SafetyAlertsModel.cleanText("Riesgo alto (Cuadro 42-2, p. 1539)."))
            .isEqualTo("Riesgo alto.")
        assertThat(SafetyAlertsModel.cleanText("Evitar con ClCr <30 mL/min (p. 1565)"))
            .isEqualTo("Evitar con ClCr <30 mL/min")
        assertThat(SafetyAlertsModel.cleanText("Lesión hepática adicional (Cuadro 42-2 (p. 1539))."))
            .isEqualTo("Lesión hepática adicional.")
        assertThat(SafetyAlertsModel.cleanText("Evitar ácido acetilsalicílico conforme Cuadro 42-2 (p. 1539)."))
            .isEqualTo("Evitar ácido acetilsalicílico.")
        assertThat(SafetyAlertsModel.cleanText("Hemólise oxidativa leve documentada em Cap. 42."))
            .isEqualTo("Hemólise oxidativa leve.")
    }

    @Test
    fun `real hepatic contraindication rule translates to pt-BR without spanish or book leaks`() {
        val eval = RegimenEvaluationResult(
            patientContextAlerts = listOf(
                GuardiaContextAlert(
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
                    sourceChapterId = "CH-42",
                    sourcePages = "p. 1539",
                ),
            ),
        )

        val model = SafetyAlertsModel.from(eval, ptBr)
        val card = model.cards.single()

        assertThat(card.title).isEqualTo("Ácido acetilsalicílico · Hepatopatia crônica grave")
        assertThat(card.detailConsequence).contains("Lesão hepática adicional")
        assertThat(card.detailConsequence).contains("coagulopatia")
        assertThat(card.detailConsequence).doesNotContain("Lesión")
        assertThat(card.detailAdjustment).isEqualTo("Evitar ácido acetilsalicílico em hepatopatia crônica grave.")
        assertThat(card.detailAction).contains("Evitar AAS")
        assertThat(card.detailAction).contains("avaliar")
        assertThat(card.detailAction).doesNotContain("evaluar")
        assertThat(card.sourceLines).containsExactly("cap. 42 · p. 1539")
    }

    @Test
    fun `duplicate ADRs merge across drugs before enforcing the 3-card cap`() {
        val eval = RegimenEvaluationResult(
            guardiaRedFlagAdrs = listOf(
                GuardiaRedFlagAdr("ADR-CH42-001", "candidate", "DRG-AAS", "Ácido acetilsalicílico", "gi", "Úlcera", "major", "Suspender"),
                GuardiaRedFlagAdr("ADR-CH42-001", "comedication", "DRG-IBUPROFENO", "Ibuprofeno", "gi", "Úlcera", "major", "Suspender"),
                GuardiaRedFlagAdr("ADR-CH30-001", "comedication", "DRG-ENALAPRIL", "Enalapril", "immune", "Angioedema", "major", "Proteger"),
                GuardiaRedFlagAdr("ADR-CH42-009", "candidate", "DRG-PARACETAMOL", "Paracetamol", "hepatic", "Necrosis hepática", "major", "NAC"),
                GuardiaRedFlagAdr("ADR-CH30-002", "comedication", "DRG-ENALAPRIL", "Enalapril", "renal", "Hiperkalemia", "major", "Monitorar"),
            ),
        )

        val model = SafetyAlertsModel.from(eval, ptBr)

        assertThat(model.counts.adr).isEqualTo(3)
        assertThat(model.cards).hasSize(3)
        assertThat(model.cards.first().drugNames).containsExactly("Ácido acetilsalicílico", "Ibuprofeno")
    }

    @Test
    fun `empty evaluation produces no cards`() {
        val model = SafetyAlertsModel.from(RegimenEvaluationResult(), ptBr)

        assertThat(model.cards).isEmpty()
        assertThat(model.counts.total).isEqualTo(0)
    }
}
