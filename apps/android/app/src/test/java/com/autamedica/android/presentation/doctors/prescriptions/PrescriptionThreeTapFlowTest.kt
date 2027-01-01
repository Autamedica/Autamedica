package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.R
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaInteractionAlert
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenEvaluationRequest
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.google.common.truth.Truth.assertThat
import java.io.File
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PrescriptionThreeTapFlowTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private val esLocale: Locale = Locale.forLanguageTag("es-AR")
    private val ptLocale: Locale = Locale.forLanguageTag("pt-BR")

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    // -------------------------------------------------------------------------
    // 1. Six approved action labels & inline condition (Issues #1431 & #1474)
    // -------------------------------------------------------------------------

    @Test
    fun `classifies all six approved action labels with inline condition on the same line`() {
        val eval = RegimenEvaluationResult(
            interactions = listOf(
                interaction(
                    id = "INT-NO-DAR",
                    left = "Sacubitrilo/valsartán",
                    right = "Enalapril",
                    tier = "contraindicated",
                    consequence = "Riesgo severo de angioedema.",
                    action = "Contraindicado; respetar lavado de 36 horas entre ambos fármacos.",
                ),
                interaction(
                    id = "INT-EVITAR",
                    left = "Simvastatina",
                    right = "Claritromicina",
                    tier = "major_action_required",
                    consequence = "Aumento marcado de exposición a simvastatina y miopatía.",
                    action = "Evitar y suspender temporalmente simvastatina durante claritromicina.",
                ),
                interaction(
                    id = "INT-NO-SIRVE",
                    left = "Flumazenil",
                    right = "Fenobarbital",
                    tier = "contraindicated",
                    consequence = "Ineficacia total para revertir barbitúricos.",
                    action = "No antagoniza barbitúricos; usar soporte ventilatorio.",
                ),
                interaction(
                    id = "INT-AJUSTAR",
                    left = "Clopidogrel",
                    right = "Repaglinida",
                    tier = "major_action_required",
                    consequence = "Inhibición CYP2C8 con riesgo de hipoglucemia.",
                    action = "Ajustar dosis: iniciar con 0,5 mg, máx. 4 mg/día.",
                ),
                interaction(
                    id = "INT-SEPARAR",
                    left = "Ciprofloxacino",
                    right = "Hidróxido de aluminio",
                    tier = "major_action_required",
                    consequence = "Quelación gastrointestinal que reduce absorción.",
                    action = "Separar al menos 2 horas antes o 6 horas después del antiácido.",
                ),
                interaction(
                    id = "INT-VIGILAR",
                    left = "Furosemida",
                    right = "Digoxina",
                    tier = "moderate_monitor",
                    consequence = "Hipopotasemia que predispone a toxicidad digitálica.",
                    action = "Monitorear potasio sérico y signos de intoxicación.",
                ),
            ),
            resolvedCount = 6,
            coverageVerified = true,
        )

        val model = SafetyAlertsModel.from(eval, esLocale)
        val byId = model.cards.associateBy { it.id.substringAfter("int:").substringBefore(":") }

        assertThat(byId["INT-NO-DAR"]?.actionLabel).isEqualTo(SafetyActionLabel.NO_DAR)
        assertThat(byId["INT-NO-DAR"]?.inlineCondition).contains("36 horas")
        assertThat(byId["INT-NO-DAR"]?.actionLabel?.toSeverityBadgeLevel()).isEqualTo(SeverityBadgeLevel.CONTRAINDICATED)

        assertThat(byId["INT-EVITAR"]?.actionLabel).isEqualTo(SafetyActionLabel.EVITAR)
        assertThat(byId["INT-EVITAR"]?.inlineCondition).contains("claritromicina")
        assertThat(byId["INT-EVITAR"]?.actionLabel?.toSeverityBadgeLevel()).isEqualTo(SeverityBadgeLevel.MAJOR)

        assertThat(byId["INT-NO-SIRVE"]?.actionLabel).isEqualTo(SafetyActionLabel.NO_SIRVE)
        assertThat(byId["INT-NO-SIRVE"]?.inlineCondition).contains("soporte ventilatorio")
        assertThat(byId["INT-NO-SIRVE"]?.actionLabel?.toSeverityBadgeLevel()).isEqualTo(SeverityBadgeLevel.NEUTRAL)

        assertThat(byId["INT-AJUSTAR"]?.actionLabel).isEqualTo(SafetyActionLabel.AJUSTAR_DOSIS)
        assertThat(byId["INT-AJUSTAR"]?.inlineCondition).contains("0,5 mg")
        assertThat(byId["INT-AJUSTAR"]?.actionLabel?.toSeverityBadgeLevel()).isEqualTo(SeverityBadgeLevel.INFO)

        assertThat(byId["INT-SEPARAR"]?.actionLabel).isEqualTo(SafetyActionLabel.SEPARAR_HORARIOS)
        assertThat(byId["INT-SEPARAR"]?.inlineCondition).contains("2 horas")
        assertThat(byId["INT-SEPARAR"]?.actionLabel?.toSeverityBadgeLevel()).isEqualTo(SeverityBadgeLevel.INFO)

        assertThat(byId["INT-VIGILAR"]?.actionLabel).isEqualTo(SafetyActionLabel.VIGILAR)
        assertThat(byId["INT-VIGILAR"]?.inlineCondition).contains("potasio")
        assertThat(byId["INT-VIGILAR"]?.actionLabel?.toSeverityBadgeLevel()).isEqualTo(SeverityBadgeLevel.NEUTRAL)
    }

    @Test
    fun `all six SafetyActionLabel values map to distinct string resources`() {
        val expected = mapOf(
            SafetyActionLabel.NO_DAR to R.string.rx_action_label_no_dar,
            SafetyActionLabel.EVITAR to R.string.rx_action_label_evitar,
            SafetyActionLabel.NO_SIRVE to R.string.rx_action_label_no_sirve,
            SafetyActionLabel.AJUSTAR_DOSIS to R.string.rx_action_label_ajustar_dosis,
            SafetyActionLabel.SEPARAR_HORARIOS to R.string.rx_action_label_separar_horarios,
            SafetyActionLabel.VIGILAR to R.string.rx_action_label_vigilar,
        )
        assertThat(SafetyActionLabel.entries).hasSize(6)
        SafetyActionLabel.entries.forEach { label ->
            assertThat(label.labelRes()).isEqualTo(expected[label])
        }
    }

    // -------------------------------------------------------------------------
    // 2. Vademecum adult dosing prefill & intact dose gate
    // -------------------------------------------------------------------------

    @Test
    fun `parseVademecumAdultDosing keeps missing duration blank in both languages`() {
        val esPrefill = parseVademecumAdultDosing(
            rawGuardiaAdultDosing = "250 a 500 mg cada 8 a 12 h (Cuadro 42-2, p. 1539)",
            isValidatedMonograph = true,
            locale = esLocale,
        )
        assertThat(esPrefill.dosage).isEqualTo("250 mg")
        assertThat(esPrefill.frequency).isEqualTo("Cada 8 horas")
        assertThat(esPrefill.duration).isEmpty()
        assertThat(esPrefill.referenceText).isEqualTo("250 a 500 mg cada 8 a 12 h")

        val ptPrefill = parseVademecumAdultDosing(
            rawGuardiaAdultDosing = "60 mg VO c/24 h (p. 2166).",
            isValidatedMonograph = true,
            locale = ptLocale,
        )
        assertThat(ptPrefill.dosage).isEqualTo("60 mg")
        assertThat(ptPrefill.frequency).isEqualTo("1x ao dia")
        assertThat(ptPrefill.duration).isEmpty()
        assertThat(ptPrefill.referenceText).doesNotContain("2166")
    }

    @Test
    fun `only an explicit course length populates duration`() {
        val regimen = "10 mg VO cada 12 h"
        assertThat(parseVademecumAdultDosing("$regimen durante 5 días", locale = esLocale).duration)
            .isEqualTo("Por 5 días")
        assertThat(parseVademecumAdultDosing("$regimen por 1 dia.", locale = ptLocale).duration)
            .isEqualTo("Por 1 dia")
        assertThat(parseVademecumAdultDosing("$regimen por 5 a 7 días", locale = esLocale).duration).isEmpty()
        assertThat(parseVademecumAdultDosing("$regimen por 3 días o por 5 días", locale = esLocale).duration).isEmpty()
    }

    @Test
    fun `parseVademecumAdultDosing preserves dose gate when unvalidated, null or pending`() {
        assertThat(parseVademecumAdultDosing(null, isValidatedMonograph = true, esLocale))
            .isEqualTo(VademecumDosingPrefill())
        assertThat(parseVademecumAdultDosing("Pendiente de extracción en CH-20", isValidatedMonograph = true, esLocale))
            .isEqualTo(VademecumDosingPrefill())
        assertThat(parseVademecumAdultDosing("500 mg VO cada 8 h", isValidatedMonograph = false, esLocale))
            .isEqualTo(VademecumDosingPrefill())
    }

    // -------------------------------------------------------------------------
    // 3. Frequent / recent doctor drugs 1-tap shortcuts
    // -------------------------------------------------------------------------

    @Test
    fun `doctor shortcuts order by frequency or recency and deduplicate before limiting`() {
        val prescriptions = listOf(
            sampleRx("rx-1", "Losartán", "DRG-LOSARTAN", "50 mg", "Cada 24 horas", "Por 30 días"),
            sampleRx("rx-2", "Amoxicilina", "DRG-AMOX", "500 mg", "Cada 8 horas", "Por 7 días"),
            sampleRx("rx-3", "Amoxicilina", "DRG-AMOX", "500 mg", "Cada 8 horas", "Por 7 días"),
            sampleRx("rx-4", "Ibuprofeno", "DRG-IBU", "400 mg", "Cada 8 horas", "Por 5 días"),
        )

        val frequent = deriveDoctorDrugShortcuts(prescriptions).frequent
        assertThat(frequent.map { it.medicationName }).containsExactly("Amoxicilina", "Losartán", "Ibuprofeno").inOrder()
        assertThat(frequent.first().usageCount).isEqualTo(2)
        assertThat(frequent.first().chipLabel).isEqualTo("Amoxicilina 500 mg")
        val shortcuts = deriveDoctorDrugShortcuts(prescriptions, limit = 1)
        assertThat(shortcuts.frequent.single().medicationName).isEqualTo("Amoxicilina")
        assertThat(shortcuts.recent.single().medicationName).isEqualTo("Losartán")
        assertThat(deriveDoctorDrugShortcuts(prescriptions).recent.map { it.medicationName })
            .containsExactly("Losartán", "Amoxicilina", "Ibuprofeno").inOrder()
        assertThat(deriveDoctorDrugShortcuts(emptyList())).isEqualTo(DoctorDrugShortcuts())
        assertThat(deriveDoctorDrugShortcuts(prescriptions, limit = 0)).isEqualTo(DoctorDrugShortcuts())
    }

    @Test
    fun `recents distinguish presentations and retain only the newest regimen for each product`() {
        val rx = sampleRx("rx-1", "Marca", "DRG-1", "1 gota", "Cada 12 horas", "Por 7 días")
        val drops = rx.items.single().copy(
            genericName = "Principio activo",
            presentation = "0.5% sol.oft.x 10 ml",
            laboratory = "Laboratorio",
            farmalinkCodProducto = "001",
        )
        val otherPack = drops.copy(presentation = "0.5% sol.oft.x 5 ml", farmalinkCodProducto = "002")
        val shortcuts = deriveDoctorDrugShortcuts(
            listOf(
                rx.copy(items = listOf(drops, otherPack)),
                rx.copy(id = "rx-2", items = listOf(drops.copy(dosage = "2 gotas"))),
            ),
        )
        assertThat(shortcuts.recent.map { it.farmalinkCodProducto }).containsExactly("001", "002").inOrder()
        assertThat(shortcuts.recent.first()).isEqualTo(shortcuts.frequent.first())
        assertThat(shortcuts.recent.first().dosage).isEqualTo("1 gota")
        assertThat(shortcuts.recent.first().presentation).isEqualTo(drops.presentation)
        assertThat(shortcuts.recent.first().laboratory).isEqualTo(drops.laboratory)
    }

    @Test
    fun `search only exposes choices from the current query and jurisdiction`() {
        val initial = DoctorPrescriptionsUiState()
        assertThat(initial.drugSearchPanelState(true)).isEqualTo(DrugFirstSearchPanelState.IDLE)
        assertThat(initial.copy(drugSearchQuery = "a").drugSearchPanelState(true))
            .isEqualTo(DrugFirstSearchPanelState.MIN_CHARS)
        val empty = initial.copy(drugSearchQuery = " auc ", arPresentationLastQuery = "auc")
        assertThat(empty.drugSearchPanelState(true)).isEqualTo(DrugFirstSearchPanelState.NO_RESULTS)
        assertThat(empty.copy(arPresentationSearchError = true).drugSearchPanelState(true))
            .isEqualTo(DrugFirstSearchPanelState.ERROR)
        val result = empty.copy(
            arPresentationResults = listOf(
                ArPresentationOption("001", "Prueba", "AUCIC", "0.5% sol.oft.x 10 ml", catalogVersion = "test"),
            ),
        )
        assertThat(result.drugSearchPanelState(true)).isEqualTo(DrugFirstSearchPanelState.RESULTS)
        assertThat(result.copy(isSearchingArPresentations = true).drugSearchPanelState(true))
            .isEqualTo(DrugFirstSearchPanelState.LOADING)
        assertThat(result.copy(drugSearchQuery = "nuevo").drugSearchPanelState(true))
            .isEqualTo(DrugFirstSearchPanelState.LOADING)
        assertThat(result.copy(drugSearchLastQuery = "auc").drugSearchPanelState(false))
            .isEqualTo(DrugFirstSearchPanelState.NO_RESULTS)
    }

    @Test
    fun `six presentation icons follow the existing form classifier without guessing from volume`() {
        val examples = mapOf(
            "10 mg comp. x 30" to R.drawable.ic_rx_tablet,
            "0.5% sol.oft.x 10 ml" to R.drawable.ic_rx_drops,
            "Crema 1% x 30 g" to R.drawable.ic_rx_cream,
            "Inhalador x 120 dosis" to R.drawable.ic_rx_inhaler,
            "Sol. iny. IM" to R.drawable.ic_rx_injection,
            "Jarabe x 100 mL" to R.drawable.ic_rx_syrup,
        )
        examples.forEach { (presentation, drawable) ->
            assertThat(doseForm(presentation).selectorIcon()?.drawable).isEqualTo(drawable)
        }
        assertThat(doseForm("10 ml").selectorIcon()).isNull()
    }

    // -------------------------------------------------------------------------
    // 4. Preloaded clinical context: 0 questions when chart data exists
    // -------------------------------------------------------------------------

    @Test
    fun `computeMissingRelevantContextFactors asks zero questions when no drug or chart data exists`() {
        val drugNeedingRenalAndPreg = PrescriptionItemFormState(
            medicationName = "Enalapril",
            vademecumDrugId = "DRG-ENALAPRIL",
            renalAdjustmentSummary = "Ajustar dosis si ClCr < 30 mL/min.",
            hepaticAdjustmentSummary = "Sin ajuste hepático detallado.",
            pregnancyLactationSummary = "Contraindicado en embarazo por fetopatía.",
        )

        // No drug selected -> 0 questions
        assertThat(
            computeMissingRelevantContextFactors(
                selectedItem = PrescriptionItemFormState(),
                patientContext = GuardiaPatientContextInput(),
                treatmentContext = null,
            ),
        ).isEmpty()

        // Complete chart context -> 0 questions
        assertThat(
            computeMissingRelevantContextFactors(
                selectedItem = drugNeedingRenalAndPreg,
                patientContext = GuardiaPatientContextInput(
                    egfrMlMin = 72.0,
                    pregnancyStatusKnown = true,
                    lactationStatusKnown = true,
                ),
                treatmentContext = PatientActiveTreatmentContext(patientId = "pat-1", gender = "F"),
            ),
        ).isEmpty()

        // Documented male patient missing eGFR -> asks ONLY renal, never pregnancy/lactation
        assertThat(
            computeMissingRelevantContextFactors(
                selectedItem = drugNeedingRenalAndPreg,
                patientContext = GuardiaPatientContextInput(),
                treatmentContext = PatientActiveTreatmentContext(patientId = "pat-1", gender = "male"),
            ),
        ).containsExactly(MissingContextFactor.RENAL_FUNCTION)

        // Female patient missing both eGFR and pregnancy status -> asks ONLY those two, not hepatic
        assertThat(
            computeMissingRelevantContextFactors(
                selectedItem = drugNeedingRenalAndPreg,
                patientContext = GuardiaPatientContextInput(),
                treatmentContext = PatientActiveTreatmentContext(patientId = "pat-1", gender = "female"),
            ),
        ).containsExactly(MissingContextFactor.RENAL_FUNCTION, MissingContextFactor.PREGNANCY)
    }

    // -------------------------------------------------------------------------
    // 5. Emit readiness: enabled ONLY with valid prescription (AR & BR parity)
    // -------------------------------------------------------------------------

    @Test
    fun `evaluatePrescriptionReadiness disables emit without valid medication and enforces AR BR parity`() {
        val patient = PrescriptionPatientItem(patientId = "pat-1", fullName = "Ana Silva")

        // Empty form -> disabled in BOTH BR and AR (never an empty promise)
        val emptyState = DoctorPrescriptionsUiState(selectedPatient = patient, patientId = patient.patientId)
        assertThat(evaluatePrescriptionReadiness(emptyState, ClinicalJurisdictionResolution.BR, canIssue = true).canEmit)
            .isFalse()
        assertThat(evaluatePrescriptionReadiness(emptyState, ClinicalJurisdictionResolution.BR, canIssue = true).blocker)
            .isEqualTo(PrescriptionReadinessBlocker.NO_MEDICATION)
        assertThat(evaluatePrescriptionReadiness(emptyState, ClinicalJurisdictionResolution.AR, canIssue = true).canEmit)
            .isFalse()

        // Drug without dosage -> disabled (dose gate)
        val noDose = emptyState.copy(items = listOf(PrescriptionItemFormState(medicationName = "Enalapril")))
        assertThat(evaluatePrescriptionReadiness(noDose, ClinicalJurisdictionResolution.BR, canIssue = true).blocker)
            .isEqualTo(PrescriptionReadinessBlocker.MISSING_DOSAGE)

        // Drug + preloaded dose + patient -> BR ready to emit!
        val brReady = emptyState.copy(
            items = listOf(PrescriptionItemFormState(medicationName = "Enalapril", dosage = "10 mg")),
        )
        assertThat(evaluatePrescriptionReadiness(brReady, ClinicalJurisdictionResolution.BR, canIssue = true).canEmit)
            .isTrue()

        // AR also requires frequency + diagnosis
        assertThat(evaluatePrescriptionReadiness(brReady, ClinicalJurisdictionResolution.AR, canIssue = true).blocker)
            .isEqualTo(PrescriptionReadinessBlocker.MISSING_FREQUENCY)
        val arReady = brReady.copy(
            items = listOf(
                PrescriptionItemFormState(
                    medicationName = "Enalapril",
                    dosage = "10 mg",
                    frequency = "Cada 24 horas",
                ),
            ),
            diagnosis = "Hipertensión esencial",
            diagnosisCode = "I10",
        )
        assertThat(evaluatePrescriptionReadiness(arReady, ClinicalJurisdictionResolution.AR, canIssue = true).canEmit)
            .isTrue()

        // NO DAR / contraindicated blocks emission until overridden
        val blocked = arReady.copy(
            regimenEvaluation = RegimenEvaluationResult(
                overallDecision = GuardiaDecisionTier.CONTRAINDICATED,
                requiresOverrideReason = true,
            ),
        )
        val blockedReadiness = evaluatePrescriptionReadiness(blocked, ClinicalJurisdictionResolution.AR, canIssue = true)
        assertThat(blockedReadiness.canEmit).isFalse()
        assertThat(blockedReadiness.isSafetyBlocked).isTrue()
        assertThat(blockedReadiness.blocker).isEqualTo(PrescriptionReadinessBlocker.SAFETY_BLOCKED_NEEDS_OVERRIDE)

        val justified = blocked.copy(safetyOverrideReason = "Evaluado con especialista")
        assertThat(evaluatePrescriptionReadiness(justified, ClinicalJurisdictionResolution.AR, canIssue = true).canEmit)
            .isTrue()
    }

    // -------------------------------------------------------------------------
    // 6. ViewModel 3-tap flow: frequent drug 1-tap + fuzzy search + dosing prefill
    // -------------------------------------------------------------------------

    @Test
    fun `viewModel loads frequent drugs, prefills vademecum adult dose, and supports 1-tap frequent selection`() = runTest {
        val pat = PrescriptionPatientItem(patientId = "pat-1", fullName = "Maria Souza")
        val repo = ThreeTapFakePrescriptionRepo(
            prescriptions = listOf(
                sampleRx("rx-1", "Losartana", "DRG-LOSARTAN", "50 mg", "1x ao dia", "Por 30 dias"),
                sampleRx("rx-2", "Losartana", "DRG-LOSARTAN", "50 mg", "1x ao dia", "Por 30 dias"),
            ),
            patients = listOf(pat),
            ingredients = listOf(
                VademecumIngredientSuggestion(
                    id = "DRG-AMOXICILINA",
                    innEs = "Amoxicilina",
                    dcbPt = "Amoxicilina",
                    category = "Betalactámico",
                    guardiaAdultDosing = "500 mg VO cada 8 h (p. 2166).",
                    renalAdjustmentSummary = "Ajustar intervalo si ClCr < 30 mL/min.",
                ),
            ),
        )
        val vm = DoctorPrescriptionsViewModel(repo)
        vm.initCreatePrescription(pat.patientId)

        // Frequent drug available immediately from doctor's history
        val frequent = vm.uiState.value.frequentDrugs
        assertThat(frequent).hasSize(1)
        assertThat(vm.uiState.value.recentDrugs).containsExactlyElementsIn(frequent)
        assertThat(frequent.first().medicationName).isEqualTo("Losartana")

        // Tap 1: frequent drug fills drug + dose + frequency + duration and evaluates immediately
        vm.onSelectFrequentDoctorDrug(frequent.first())
        val afterFrequentTap = vm.uiState.value
        assertThat(drugSearchItemIndex(afterFrequentTap.items)).isNull()
        assertThat(afterFrequentTap.items.first().medicationName).isEqualTo("Losartana")
        assertThat(afterFrequentTap.items.first().dosage).isEqualTo("50 mg")
        assertThat(afterFrequentTap.items.first().frequency).isEqualTo("1x ao dia")
        assertThat(afterFrequentTap.items.first().duration).isEqualTo("Por 30 dias")
        assertThat(repo.evaluationCalls).isGreaterThan(0)

        // Fuzzy drug search + selection with vademecum adult dosing prefill
        vm.onDrugSearchQueryChanged("amox", ptLocale)
        assertThat(vm.uiState.value.drugSearchResults.map { it.id }).containsExactly("DRG-AMOXICILINA")
        assertThat(vm.uiState.value.drugSearchPanelState(false)).isEqualTo(DrugFirstSearchPanelState.RESULTS)

        vm.onSelectVademecumIngredient(0, vm.uiState.value.drugSearchResults.first(), ptLocale)
        val afterVademecumSelect = vm.uiState.value
        assertThat(afterVademecumSelect.items.first().medicationName).isEqualTo("Amoxicilina")
        assertThat(afterVademecumSelect.items.first().dosage).isEqualTo("500 mg")
        assertThat(afterVademecumSelect.items.first().frequency).isEqualTo("A cada 8 horas")
        assertThat(afterVademecumSelect.items.first().duration).isEmpty()
        assertThat(afterVademecumSelect.items.first().vademecumAdultDosingReference).isEqualTo("500 mg VO cada 8 h.")
        assertThat(afterVademecumSelect.drugSearchQuery).isEmpty()
    }

    // -------------------------------------------------------------------------
    // 7. Screen sequence & architecture contract checks
    // -------------------------------------------------------------------------

    @Test
    fun `search reopens for the cleared item and closes when all medications are selected`() {
        val first = PrescriptionItemFormState(medicationName = "A")
        val second = PrescriptionItemFormState(genericName = "B")
        val blank = PrescriptionItemFormState()
        assertThat(drugSearchItemIndex(listOf(blank))).isEqualTo(0)
        assertThat(drugSearchItemIndex(listOf(first, second))).isNull()
        assertThat(drugSearchItemIndex(listOf(first, blank))).isEqualTo(1)
        assertThat(drugSearchItemIndex(listOf(blank, second))).isEqualTo(0)
    }

    @Test
    fun `preloaded posology needs no extra step while missing or invalid fields stay editable`() {
        assertThat(shouldExpandPosologyEditorByDefault("50 mg", "Cada 24 horas", true)).isFalse()
        assertThat(shouldExpandPosologyEditorByDefault("", "Cada 24 horas", true)).isTrue()
        assertThat(shouldExpandPosologyEditorByDefault("50 mg", "", true)).isTrue()
        assertThat(shouldExpandPosologyEditorByDefault("50 mg", "", false)).isFalse()
        assertThat(shouldExpandPosologyEditorByDefault("50 mg", "", false, isFrequencyError = true)).isTrue()
    }

    @Test
    fun `create prescription screen puts drug search first, alerts inline only, and CPF avulso secondary`() {
        val screenSrc = File(
            androidMainDir,
            "presentation/doctors/prescriptions/CreatePrescriptionScreen.kt",
        ).readText()
        val safetySrc = File(
            androidMainDir,
            "presentation/doctors/prescriptions/RxSafetyAlertsPanel.kt",
        ).readText()

        val drugFirstIdx = screenSrc.indexOf("RxDrugFirstSearchCard(")
        val inlineAlertsIdx = screenSrc.indexOf("RxInlineInteractionAlertsSection(")
        val patientSelectorIdx = screenSrc.indexOf("EventualPatientDniSelectorCard(")
        val contextBarIdx = screenSrc.indexOf("RxPreloadedClinicalContextBar(")

        assertThat(drugFirstIdx).isGreaterThan(0)
        assertThat(inlineAlertsIdx).isGreaterThan(drugFirstIdx)
        assertThat(patientSelectorIdx).isGreaterThan(drugFirstIdx)
        assertThat(screenSrc.indexOf("MedicationItemFormCard(")).isGreaterThan(patientSelectorIdx)
        assertThat(screenSrc).contains("compactHeaderMode = hasSelectedDrug")
        assertThat(contextBarIdx).isGreaterThan(inlineAlertsIdx)

        assertThat(screenSrc).contains("compactSecondaryEventualMode = true")
        assertThat(screenSrc).doesNotContain("RxSafetyAlertsPanel(")

        assertThat(safetySrc).contains("card.actionLabel.labelRes()")
        assertThat(safetySrc).contains("card.rowCondition(severityLabel)")
        assertThat(safetySrc).contains("R.string.rx_alerts_swap_to_alternative")
        assertThat(safetySrc).contains("evaluatePrescriptionReadiness(")
    }

    @Test
    fun `every prescription alert starts in a single row and reveals detail only on tap`() {
        val view = File(androidMainDir, "presentation/doctors/prescriptions/RxSafetyAlertsPanel.kt")
            .readText().substringAfter("private fun SafetyAlertCardView(").substringBefore("private fun DrugReplacementUndoBanner(")
        assertThat(view).contains("remember(card) { mutableStateOf(false) }")
        val collapsed = view.substringAfter("if (!expanded)").substringBefore("return")
        assertThat(collapsed).contains("VademecumCardState.Collapsed(")
        assertThat(collapsed).contains("drugNames = card.drugNames")
        assertThat(collapsed).contains("onToggleExpand = { expanded = true }")
        assertThat(collapsed).doesNotContain("card.expandedDetail()")
        assertThat(collapsed).doesNotContain("rx_alerts_swap_to_alternative")
        val expanded = view.substringAfter("return")
        assertThat(expanded).contains("pairTitle = card.title")
        assertThat(expanded).contains("card.expandedDetail()")
        assertThat(expanded).doesNotContain("card.rowCondition(")
        assertThat(expanded).contains("card.suggestions.filter(canReplaceDrug)")
    }

    private fun interaction(
        id: String,
        left: String,
        right: String,
        tier: String,
        consequence: String,
        action: String,
    ) = GuardiaInteractionAlert(
        interactionId = id,
        scope = "candidate_vs_comedication",
        leftDrugId = "DRG-${left.uppercase(Locale.ROOT)}",
        leftInnEs = left,
        leftRole = "candidate",
        rightDrugId = "DRG-${right.uppercase(Locale.ROOT)}",
        rightInnEs = right,
        rightRole = "comedication",
        interactionType = "pharmacodynamic",
        severityTier = tier,
        clinicalConsequence = consequence,
        actionNow = action,
    )

    private fun sampleRx(
        id: String,
        name: String,
        drugId: String,
        dosage: String,
        frequency: String,
        duration: String,
    ) = Prescription(
        id = id,
        status = "signed",
        cuir = "TEST-$id",
        signedPdfUrl = null,
        qrCodeContent = null,
        medicationName = name,
        dosage = dosage,
        frequency = frequency,
        instructions = "",
        doctorName = "Dr. Test",
        doctorLicense = "CRM-SP 12345",
        createdAt = "2026-12-28T10:00:00Z",
        countryCode = "BR",
        duration = duration,
        items = listOf(
            PrescriptionItem(
                medicationName = name,
                genericName = name,
                dosage = dosage,
                frequency = frequency,
                duration = duration,
                vademecumDrugId = drugId,
            ),
        ),
    )
}

private class ThreeTapFakePrescriptionRepo(
    private val prescriptions: List<Prescription>,
    private val patients: List<PrescriptionPatientItem>,
    private val ingredients: List<VademecumIngredientSuggestion>,
) : PrescriptionRepository {
    var evaluationCalls = 0

    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(prescriptions)
    override suspend fun getPrescriptionById(id: String): Result<Prescription> =
        prescriptions.firstOrNull { it.id == id }?.let(Result.Companion::success) ?: Result.failure(NoSuchElementException())
    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> =
        Result.success(prescriptions)
    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> =
        Result.failure(UnsupportedOperationException())
    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = Result.success(Unit)
    override suspend fun searchEligiblePatients(query: String, cursor: String?, limit: Int) =
        Result.success(com.autamedica.android.domain.model.PatientSearchNormalizer.paginateInMemory(patients, query, cursor, limit))
    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String) =
        Result.failure<com.autamedica.android.domain.model.DownloadedPrescriptionPdf>(UnsupportedOperationException())
    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> =
        Result.success(DoctorEligibility(isEligible = true, doctorLicense = "CRM-SP 12345", validationStatus = "valid", countryCode = "BR"))
    override suspend fun searchVademecumIngredients(query: String, limit: Int): Result<List<VademecumIngredientSuggestion>> =
        Result.success(ingredients.filter { it.innEs.contains(query, ignoreCase = true) })
    override suspend fun getPatientActiveTreatmentContext(patientId: String): Result<PatientActiveTreatmentContext> =
        Result.success(PatientActiveTreatmentContext(patientId = patientId))
    override suspend fun evaluateTreatmentGuardia(request: RegimenEvaluationRequest): Result<RegimenEvaluationResult> {
        evaluationCalls++
        return Result.success(RegimenEvaluationResult(overallDecision = GuardiaDecisionTier.CLEAR, resolvedCount = request.candidateDrugs.size))
    }
    override suspend fun logVademecumRegimenEvaluation(
        patientId: String,
        request: RegimenEvaluationRequest,
        evaluation: RegimenEvaluationResult,
        overrideReason: String?,
        prescriptionId: String?,
    ): Result<String?> = Result.success(null)
}
