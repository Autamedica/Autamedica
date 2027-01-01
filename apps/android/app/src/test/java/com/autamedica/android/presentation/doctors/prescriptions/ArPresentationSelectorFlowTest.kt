package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.data.repository.buildPrescriptionItemJsonObject
import com.autamedica.android.data.repository.parseArPresentationsResponse
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaInteractionAlert
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenEvaluationRequest
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.google.common.truth.Truth.assertThat
import java.io.File
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ArPresentationSelectorFlowTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private val esArLocale: Locale = Locale.forLanguageTag("es-AR")

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    private val androidResDir: File by lazy {
        listOf(
            File("src/main/res"),
            File("app/src/main/res"),
            File("apps/android/app/src/main/res"),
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
    // 1. Endpoint JSON parsing & PVP fail-closed contract (never invent price)
    // -------------------------------------------------------------------------

    @Test
    fun `parseArPresentationsResponse parses real endpoint payload without inventing PVP`() {
        val rawWithoutPvp = """
            {
              "success": true,
              "data": {
                "items": [
                  {
                    "codProducto": "00246",
                    "principioActivo": "ENALAPRIL",
                    "marca": "LOTRIAL",
                    "presentacion": "10 MG COMP. X 30",
                    "laboratorio": "ROEMMERS",
                    "catalogVersion": "2026.12-AR"
                  },
                  {
                    "codProducto": "00999",
                    "principioActivo": "PARACETAMOL",
                    "marca": null,
                    "presentacion": "500 MG COMP. X 20",
                    "laboratorio": "GENFAR",
                    "catalogVersion": "2026.12-AR"
                  }
                ]
              }
            }
        """.trimIndent()

        val items = parseArPresentationsResponse(rawWithoutPvp)
        assertThat(items).hasSize(2)
        assertThat(items[0].codProducto).isEqualTo("00246")
        assertThat(items[0].displayTitle).isEqualTo("LOTRIAL")
        assertThat(items[0].hasDistinctBrand).isTrue()
        assertThat(items[0].laboratorio).isEqualTo("ROEMMERS")
        assertThat(items[0].catalogItemId).isEqualTo("farmalink:00246")
        assertThat(items[0].pvpReferenceArs).isNull()
        assertThat(formatArPvpReference(items[0].pvpReferenceArs)).isNull()

        assertThat(items[1].marca).isNull()
        assertThat(items[1].displayTitle).isEqualTo("PARACETAMOL")
        assertThat(items[1].hasDistinctBrand).isFalse()
    }

    @Test
    fun `parseArPresentationsResponse exposes PVP only when backend returns positive finite number`() {
        val rawWithPvp = """
            {
              "success": true,
              "data": {
                "items": [
                  {
                    "codProducto": "00246",
                    "principioActivo": "ENALAPRIL",
                    "marca": "LOTRIAL",
                    "presentacion": "10 MG COMP. X 30",
                    "laboratorio": "ROEMMERS",
                    "catalogVersion": "2026.12-AR",
                    "pvpReferencia": 12450.5
                  },
                  {
                    "codProducto": "00247",
                    "principioActivo": "ENALAPRIL",
                    "marca": "LOTRIAL",
                    "presentacion": "5 MG COMP. X 30",
                    "laboratorio": "ROEMMERS",
                    "catalogVersion": "2026.12-AR",
                    "pvpReferencia": 0
                  },
                  {
                    "codProducto": "00000",
                    "principioActivo": "INVALIDO",
                    "presentacion": "1 MG",
                    "catalogVersion": "2026.12-AR"
                  }
                ]
              }
            }
        """.trimIndent()

        val items = parseArPresentationsResponse(rawWithPvp)
        assertThat(items).hasSize(2)
        assertThat(items[0].pvpReferenceArs).isEqualTo(12450.5)
        val formatted = formatArPvpReference(items[0].pvpReferenceArs)
        assertThat(formatted).isNotNull()
        assertThat(formatted).startsWith("$ ")
        assertThat(items[1].pvpReferenceArs).isNull()
        assertThat(formatArPvpReference(-10.0)).isNull()
        assertThat(formatArPvpReference(Double.NaN)).isNull()
    }

    // -------------------------------------------------------------------------
    // 2. Farmalink AR issuance payload serialization (rowMatchesCatalogItem parity)
    // -------------------------------------------------------------------------

    @Test
    fun `buildPrescriptionItemJsonObject preserves Farmalink AR fields and omits commercial_name when marca is null`() {
        val brandedItem = PrescriptionItem(
            medicationName = "LOTRIAL",
            genericName = "ENALAPRIL",
            dosage = "10 mg",
            frequency = "Cada 24 horas",
            duration = "Por 30 días",
            quantity = 2,
            commercialName = "LOTRIAL",
            presentation = "10 MG COMP. X 30",
            laboratory = "ROEMMERS",
            farmalinkCodProducto = "00246",
            catalogCountry = "AR",
            catalogItemId = "farmalink:00246",
            catalogVersion = "2026.12-AR",
            vademecumDrugId = "DRG-ENALAPRIL",
        )
        val brandedJson = buildPrescriptionItemJsonObject(brandedItem)
        assertThat(brandedJson["generic_name"]?.jsonPrimitive?.content).isEqualTo("ENALAPRIL")
        assertThat(brandedJson["commercial_name"]?.jsonPrimitive?.content).isEqualTo("LOTRIAL")
        assertThat(brandedJson["presentation"]?.jsonPrimitive?.content).isEqualTo("10 MG COMP. X 30")
        assertThat(brandedJson["laboratory"]?.jsonPrimitive?.content).isEqualTo("ROEMMERS")
        assertThat(brandedJson["farmalink_cod_producto"]?.jsonPrimitive?.content).isEqualTo("00246")
        assertThat(brandedJson["catalog_country"]?.jsonPrimitive?.content).isEqualTo("AR")
        assertThat(brandedJson["catalog_item_id"]?.jsonPrimitive?.content).isEqualTo("farmalink:00246")
        assertThat(brandedJson["catalog_version"]?.jsonPrimitive?.content).isEqualTo("2026.12-AR")
        assertThat(brandedJson["quantity"]?.jsonPrimitive?.intOrNull).isEqualTo(2)

        val genericArItem = brandedItem.copy(
            medicationName = "PARACETAMOL",
            genericName = "PARACETAMOL",
            commercialName = null,
            farmalinkCodProducto = "00999",
            catalogItemId = "farmalink:00999",
        )
        val genericJson = buildPrescriptionItemJsonObject(genericArItem)
        assertThat(genericJson.containsKey("commercial_name")).isFalse()
        assertThat(genericJson["generic_name"]?.jsonPrimitive?.content).isEqualTo("PARACETAMOL")
        assertThat(genericJson["farmalink_cod_producto"]?.jsonPrimitive?.content).isEqualTo("00999")
    }

    // -------------------------------------------------------------------------
    // 3. Verified Vademecum mapping: preloads ONLY on unique validated match
    // -------------------------------------------------------------------------

    @Test
    fun `resolveVerifiedVademecumMapping preloads only verified single match and refuses unmapped or combinations`() {
        val enalapril = VademecumIngredientSuggestion(
            id = "DRG-ENALAPRIL",
            innEs = "Enalapril",
            innEn = "Enalapril",
            dcbPt = "Enalapril",
            monographStatus = "validated_monograph",
            guardiaAdultDosing = "10 mg VO cada 24 h (p. 788).",
        )
        val amoxicilina = VademecumIngredientSuggestion(
            id = "DRG-AMOXICILINA",
            innEs = "Amoxicilina",
            monographStatus = "validated_monograph",
            guardiaAdultDosing = "500 mg VO cada 8 h.",
        )
        val unvalidated = VademecumIngredientSuggestion(
            id = "DRG-DRAFT",
            innEs = "Naproxeno",
            monographStatus = "pending_review",
            guardiaAdultDosing = "500 mg VO cada 12 h.",
        )

        // Exact match -> verified + preloaded adult dosing
        val exact = resolveVerifiedVademecumMapping("ENALAPRIL", listOf(enalapril), esArLocale)
        assertThat(exact.isVerified).isTrue()
        assertThat(exact.matchedIngredient?.id).isEqualTo("DRG-ENALAPRIL")
        assertThat(exact.dosingPrefill.dosage).isEqualTo("10 mg")
        assertThat(exact.dosingPrefill.frequency).isEqualTo("Cada 24 horas")
        assertThat(exact.dosingPrefill.referenceText).isEqualTo("10 mg VO cada 24 h.")

        // Single-ingredient pharmaceutical salt match -> verified
        val salt = resolveVerifiedVademecumMapping("ENALAPRIL MALEATO", listOf(enalapril), esArLocale)
        assertThat(salt.isVerified).isTrue()
        assertThat(salt.matchedIngredient?.id).isEqualTo("DRG-ENALAPRIL")

        // Combination ingredient MUST NOT falsely map to single monograph
        val combo = resolveVerifiedVademecumMapping(
            "AMOXICILINA + ACIDO CLAVULANICO",
            listOf(amoxicilina),
            esArLocale,
        )
        assertThat(combo.isVerified).isFalse()
        assertThat(combo.dosingPrefill).isEqualTo(VademecumDosingPrefill())

        // Unvalidated monograph -> NEVER preloads
        val draft = resolveVerifiedVademecumMapping("NAPROXENO", listOf(unvalidated), esArLocale)
        assertThat(draft.isVerified).isFalse()
        assertThat(draft.dosingPrefill).isEqualTo(VademecumDosingPrefill())

        // Unmapped active ingredient -> NEVER preloads
        val missing = resolveVerifiedVademecumMapping("DROGA INEXISTENTE", listOf(enalapril), esArLocale)
        assertThat(missing.isVerified).isFalse()
        assertThat(missing.dosingPrefill).isEqualTo(VademecumDosingPrefill())
    }

    // -------------------------------------------------------------------------
    // 4. End-to-end AR ViewModel 3-tap flow: search brand/ingredient -> select -> emit
    // -------------------------------------------------------------------------

    @Test
    fun `AR doctor searches brand and active ingredient from endpoint, maps verified vademecum, and emits`() = runTest {
        val patient = PrescriptionPatientItem(patientId = "pat-ar-1", fullName = "Juan Pérez", dni = "30111222")
        val lotrial = ArPresentationOption(
            codProducto = "00246",
            principioActivo = "ENALAPRIL MALEATO",
            marca = "LOTRIAL",
            presentacion = "10 MG COMP. X 30",
            laboratorio = "ROEMMERS",
            catalogVersion = "2026.12-AR",
        )
        val unmappedPresentation = ArPresentationOption(
            codProducto = "08881",
            principioActivo = "DROGA SIN VADEMECUM",
            marca = "MARCA X",
            presentacion = "25 MG COMP. X 20",
            laboratorio = "LAB SUR",
            catalogVersion = "2026.12-AR",
        )
        val enalaprilMonograph = VademecumIngredientSuggestion(
            id = "DRG-ENALAPRIL",
            innEs = "Enalapril",
            monographStatus = "validated_monograph",
            guardiaAdultDosing = "10 mg VO cada 24 h.",
        )

        val repo = ArFakePrescriptionRepository(
            patients = listOf(patient),
            arPresentations = listOf(lotrial, unmappedPresentation),
            vademecumIngredients = listOf(enalaprilMonograph),
        )
        val vm = DoctorPrescriptionsViewModel(repo)
        vm.initCreatePrescription(patient.patientId)

        // Tap 1: search by brand hits AR endpoint (not local catalog)
        vm.onDrugSearchQueryChanged("lotrial", esArLocale)
        assertThat(repo.arSearchQueries).contains("lotrial")
        assertThat(vm.uiState.value.arPresentationResults.map { it.codProducto }).containsExactly("00246")

        // Select AR presentation -> metadata populated + verified vademecum dose preloaded + editable quantity = 1
        vm.onSelectArPresentation(0, lotrial, esArLocale)
        val selected = vm.uiState.value.items.first()
        assertThat(selected.medicationName).isEqualTo("LOTRIAL")
        assertThat(selected.genericName).isEqualTo("ENALAPRIL MALEATO")
        assertThat(selected.commercialName).isEqualTo("LOTRIAL")
        assertThat(selected.presentation).isEqualTo("10 MG COMP. X 30")
        assertThat(selected.laboratory).isEqualTo("ROEMMERS")
        assertThat(selected.farmalinkCodProducto).isEqualTo("00246")
        assertThat(selected.catalogItemId).isEqualTo("farmalink:00246")
        assertThat(selected.quantity).isEqualTo(1)
        assertThat(selected.vademecumMappingVerified).isTrue()
        assertThat(selected.vademecumDrugId).isEqualTo("DRG-ENALAPRIL")
        assertThat(selected.dosage).isEqualTo("10 mg")
        assertThat(selected.frequency).isEqualTo("Cada 24 horas")
        assertThat(selected.vademecumAdultDosingReference).isEqualTo("10 mg VO cada 24 h.")

        // Tap 2: edit quantity + diagnosis chip
        vm.onQuantityChanged(0, 2)
        vm.onDiagnosisChanged("Hipertensión esencial", "I10")
        assertThat(
            evaluatePrescriptionReadiness(
                vm.uiState.value,
                ClinicalJurisdictionResolution.AR,
                canIssue = true,
            ).canEmit,
        ).isTrue()

        // Tap 3: emit sends full Farmalink AR payload
        vm.onSubmitPrescription()
        val submitted = checkNotNull(repo.lastCreatedRequest)
        val submittedItem = submitted.items.single()
        assertThat(submittedItem.farmalinkCodProducto).isEqualTo("00246")
        assertThat(submittedItem.catalogItemId).isEqualTo("farmalink:00246")
        assertThat(submittedItem.catalogVersion).isEqualTo("2026.12-AR")
        assertThat(submittedItem.laboratory).isEqualTo("ROEMMERS")
        assertThat(submittedItem.presentation).isEqualTo("10 MG COMP. X 30")
        assertThat(submittedItem.quantity).isEqualTo(2)

        // Unmapped AR presentation MUST NOT preload dosage
        vm.onSelectArPresentation(0, unmappedPresentation, esArLocale)
        val unmapped = vm.uiState.value.items.first()
        assertThat(unmapped.farmalinkCodProducto).isEqualTo("08881")
        assertThat(unmapped.vademecumMappingVerified).isFalse()
        assertThat(unmapped.vademecumDrugId).isNull()
        assertThat(unmapped.dosage).isEmpty()
        assertThat(unmapped.frequency).isEmpty()
        assertThat(unmapped.vademecumAdultDosingReference).isNull()
    }

    @Test
    fun `ophthalmic presentation rejects an oral regimen without losing the verified ingredient`() = runTest {
        val drops = ArPresentationOption(
            codProducto = "drops",
            principioActivo = "Prueba",
            marca = "AUCIC",
            presentacion = "0.5% sol.oft.x 10 ml",
            catalogVersion = "test",
        )
        val tablet = drops.copy(codProducto = "tablet", presentacion = "500 mg comp. x 20")
        val otherStrength = tablet.copy(codProducto = "other", presentacion = "250 mg comp. x 20")
        val repo = ArFakePrescriptionRepository(
            patients = emptyList(),
            arPresentations = listOf(drops, tablet, otherStrength),
            vademecumIngredients = listOf(
                VademecumIngredientSuggestion(
                    id = "test",
                    innEs = "Prueba",
                    guardiaAdultDosing = "500 mg VO cada 8 h durante 5 días.",
                ),
            ),
        )
        val vm = DoctorPrescriptionsViewModel(repo)
        vm.initCreatePrescription()
        vm.onSelectArPresentation(0, drops, esArLocale)

        fun assertManual() {
            val item = vm.uiState.value.items.single()
            assertThat(item.vademecumDrugId).isEqualTo("test")
            assertThat(item.vademecumMappingVerified).isTrue()
            assertThat(item.posologySuggestions).isEqualTo(VademecumDosingPrefill())
            assertThat(item.vademecumAdultDosingReference).isNull()
            assertThat(item.dosage).isEmpty()
            assertThat(item.frequency).isEmpty()
            assertThat(item.duration).isEmpty()
        }
        assertManual()
        vm.onSelectPresentationVariant(0, tablet)
        val filled = vm.uiState.value.items.single()
        assertThat(filled.dosage).isEqualTo("500 mg")
        assertThat(filled.frequency).isEqualTo("Cada 8 horas")
        assertThat(filled.duration).isEqualTo("Por 5 días")
        assertThat(filled.posologySuggestions.dosage).isEqualTo(filled.dosage)
        vm.onSelectPresentationVariant(0, otherStrength)
        assertManual()
        vm.onSelectPresentationVariant(0, tablet)
        vm.onQuantityChanged(0, 2)
        vm.onInstructionsChanged(0, "texto libre")
        vm.onSelectPresentationVariant(0, drops)
        assertManual()
        val switched = vm.uiState.value.items.single()
        assertThat(switched.quantity).isEqualTo(2)
        assertThat(switched.instructions).isEqualTo("texto libre")
        vm.onDosageChanged(0, "dosis manual")
        assertThat(vm.uiState.value.items.single().dosage).isEqualTo("dosis manual")
    }

    @Test
    fun `a variant changes only the product and its price and cannot replace the active ingredient`() = runTest {
        val selected = ArPresentationOption(
            codProducto = "00246",
            principioActivo = "ENALAPRIL MALEATO",
            marca = "LOTRIAL",
            presentacion = "10 MG COMP. X 30",
            laboratorio = "ROEMMERS",
            catalogVersion = "v1",
            pvpReferenceArs = 4200.0,
        )
        val variant = selected.copy(
            codProducto = "00247",
            marca = "MARCA B",
            presentacion = "10 MG COMP. X 60",
            laboratorio = "LAB B",
            catalogVersion = "v2",
            pvpReferenceArs = 6100.0,
        )
        val combination = selected.copy(codProducto = "00248", principioActivo = "ENALAPRIL MALEATO + OTRO")
        val repo = ArFakePrescriptionRepository(
            patients = emptyList(),
            arPresentations = listOf(selected, variant, variant, combination),
            vademecumIngredients = listOf(
                VademecumIngredientSuggestion(
                    id = "DRG-ENALAPRIL",
                    innEs = "Enalapril",
                    monographStatus = "validated_monograph",
                    guardiaAdultDosing = "10 mg VO cada 24 h.",
                ),
            ),
        )
        val vm = DoctorPrescriptionsViewModel(repo)
        vm.initCreatePrescription()
        vm.onSelectArPresentation(0, selected, esArLocale)
        vm.onDosageChanged(0, "dosis editada")
        vm.onFrequencyChanged(0, "frecuencia editada")
        vm.onDurationChanged(0, "duración editada")
        vm.onInstructionsChanged(0, "indicaciones editadas")
        vm.onQuantityChanged(0, 2)
        val before = vm.uiState.value.items.single()
        assertThat(before.vademecumMappingVerified).isTrue()
        val options = vm.loadPresentationVariants(before.genericName).getOrThrow()
        assertThat(options).containsExactly(selected, variant)
        assertThat(vm.uiState.value.arPresentationResults).isEmpty()

        vm.onSelectPresentationVariant(0, combination)
        assertThat(vm.uiState.value.items.single()).isEqualTo(before)
        vm.onSelectPresentationVariant(0, variant)
        assertThat(vm.uiState.value.items.single()).isEqualTo(
            before.copy(
                medicationName = variant.displayTitle,
                commercialName = variant.marca,
                presentation = variant.presentacion,
                laboratory = variant.laboratorio,
                farmalinkCodProducto = variant.codProducto,
                catalogItemId = variant.catalogItemId,
                catalogVersion = variant.catalogVersion,
                pvpReferenceArs = variant.pvpReferenceArs,
            ),
        )
        vm.onSelectPresentationVariant(0, selected.copy(pvpReferenceArs = null))
        assertThat(vm.uiState.value.items.single().pvpReferenceArs).isNull()
    }

    @Test
    fun `variant picker prioritizes the other matching attribute or the lowest available reference price`() {
        val sameLab = ArPresentationOption("00001", "A", presentacion = "B", laboratorio = "L", catalogVersion = "v1")
        val samePack = sameLab.copy(codProducto = "00002", presentacion = "A", laboratorio = "M", pvpReferenceArs = 20.0)
        val cheapest = sameLab.copy(codProducto = "00003", laboratorio = "N", pvpReferenceArs = 10.0)
        fun ordered(focus: RxSecondaryAttributeFocus) = orderVariantsForSecondaryAttribute(
            focus = focus,
            variants = listOf(cheapest, sameLab, samePack),
            currentCodProducto = null,
            currentPresentation = "A",
            currentLaboratory = "L",
        )
        assertThat(ordered(RxSecondaryAttributeFocus.PRESENTATION).first()).isEqualTo(sameLab)
        assertThat(ordered(RxSecondaryAttributeFocus.LABORATORY).first()).isEqualTo(samePack)
        assertThat(ordered(RxSecondaryAttributeFocus.PVP)).containsExactly(cheapest, samePack, sameLab).inOrder()
    }

    @Test
    fun `hasNoDarAlert flags NO DAR contraindications while informational alerts do not block`() {
        val noDarEval = RegimenEvaluationResult(
            overallDecision = GuardiaDecisionTier.CONTRAINDICATED,
            requiresOverrideReason = true,
            interactions = listOf(
                GuardiaInteractionAlert(
                    interactionId = "INT-1",
                    scope = "candidate_vs_comedication",
                    leftDrugId = "DRG-A",
                    leftInnEs = "Sacubitrilo/valsartán",
                    leftRole = "candidate",
                    rightDrugId = "DRG-B",
                    rightInnEs = "Enalapril",
                    rightRole = "comedication",
                    interactionType = "pharmacodynamic",
                    severityTier = "contraindicated",
                    clinicalConsequence = "Angioedema severo",
                    actionNow = "Contraindicado",
                ),
            ),
        )
        assertThat(hasNoDarAlert(noDarEval, esArLocale)).isTrue()

        val monitorEval = RegimenEvaluationResult(
            overallDecision = GuardiaDecisionTier.MODERATE_MONITOR,
            requiresOverrideReason = false,
            interactions = listOf(
                GuardiaInteractionAlert(
                    interactionId = "INT-2",
                    scope = "candidate_vs_comedication",
                    leftDrugId = "DRG-C",
                    leftInnEs = "Furosemida",
                    leftRole = "candidate",
                    rightDrugId = "DRG-D",
                    rightInnEs = "Digoxina",
                    rightRole = "comedication",
                    interactionType = "pharmacodynamic",
                    severityTier = "moderate_monitor",
                    clinicalConsequence = "Hipopotasemia",
                    actionNow = "Monitorear potasio sérico",
                ),
            ),
        )
        assertThat(hasNoDarAlert(monitorEval, esArLocale)).isFalse()
    }

    // -------------------------------------------------------------------------
    // 5. Architecture, endpoint wiring & localization parity contracts
    // -------------------------------------------------------------------------

    @Test
    fun `android consumes backend ar-presentations endpoint, keeps videocall glass filter, and maintains xml parity`() {
        val repoImplSrc = File(androidMainDir, "data/repository/PrescriptionRepositoryImpl.kt").readText()
        val screenSrc = File(androidMainDir, "presentation/doctors/prescriptions/CreatePrescriptionScreen.kt").readText()
        val inCallSheetSrc = File(androidMainDir, "presentation/videocall/components/InCallClinicalBottomSheet.kt").readText()
        val videoVmSrc = File(androidMainDir, "presentation/videocall/VideoCallViewModel.kt").readText()

        assertThat(repoImplSrc).contains("/api/doctors/prescriptions/ar-presentations")
        assertThat(screenSrc).contains("R.string.rx_ar_pvp_legend")
        assertThat(screenSrc).contains("R.string.rx_no_dar_confirm_title")
        assertThat(screenSrc).contains("onSelectArPresentation")
        assertThat(inCallSheetSrc).contains("onSelectArPresentation")
        assertThat(inCallSheetSrc).contains("AutamedicaTokens.VideoOverlay.GlassPanel")
        assertThat(videoVmSrc).contains("searchArPresentations(")

        val keyRegex = Regex("""<(?:string|plurals) name="([^"]+)">""")
        val esKeys = keyRegex.findAll(androidResDir.resolve("values/strings_rx_safety_panel.xml").readText())
            .map { it.groupValues[1] }.toSet()
        val ptKeys = keyRegex.findAll(androidResDir.resolve("values-pt/strings_rx_safety_panel.xml").readText())
            .map { it.groupValues[1] }.toSet()
        val ptBrKeys = keyRegex.findAll(androidResDir.resolve("values-pt-rBR/strings_rx_safety_panel.xml").readText())
            .map { it.groupValues[1] }.toSet()

        assertThat(esKeys).containsAtLeast(
            "rx_ar_search_placeholder",
            "rx_ar_pvp_reference_line",
            "rx_ar_pvp_legend",
            "rx_ar_quantity_label",
            "rx_ar_quantity_unit",
            "rx_no_dar_confirm_title",
            "rx_no_dar_confirm_action",
        )
        assertThat(ptKeys).containsExactlyElementsIn(esKeys)
        assertThat(ptBrKeys).containsExactlyElementsIn(esKeys)
    }
}

private class ArFakePrescriptionRepository(
    private val patients: List<PrescriptionPatientItem>,
    private val arPresentations: List<ArPresentationOption>,
    private val vademecumIngredients: List<VademecumIngredientSuggestion>,
) : PrescriptionRepository {
    val arSearchQueries = mutableListOf<String>()
    var lastCreatedRequest: CreatePrescriptionRequest? = null

    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun getPrescriptionById(id: String): Result<Prescription> = Result.failure(NoSuchElementException())
    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> =
        Result.success(emptyList())

    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> {
        lastCreatedRequest = request
        val first = request.items.first()
        return Result.success(
            Prescription(
                id = "rx-ar-1",
                status = "active",
                cuir = "026800000001",
                signedPdfUrl = "https://www.autamedica.com/api/prescriptions/rx-ar-1/pdf",
                qrCodeContent = "https://autamedica.com/verify/026800000001",
                medicationName = first.medicationName,
                dosage = first.dosage,
                frequency = first.frequency,
                instructions = first.instructions,
                doctorName = "Dr. Test",
                doctorLicense = "MN 12345",
                createdAt = "2026-12-30T05:00:00Z",
                countryCode = request.countryCode,
                duration = first.duration,
                diagnosis = request.diagnosis,
                items = request.items,
            ),
        )
    }

    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = Result.success(Unit)
    override suspend fun searchEligiblePatients(query: String, cursor: String?, limit: Int) =
        Result.success(com.autamedica.android.domain.model.PatientSearchNormalizer.paginateInMemory(patients, query, cursor, limit))

    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String) =
        Result.failure<com.autamedica.android.domain.model.DownloadedPrescriptionPdf>(UnsupportedOperationException())

    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> = Result.success(
        DoctorEligibility(
            isEligible = true,
            doctorLicense = "MN 12345",
            validationStatus = "verified",
            countryCode = "AR",
        ),
    )

    override suspend fun searchArPresentations(query: String, limit: Int): Result<List<ArPresentationOption>> {
        arSearchQueries += query
        val norm = normalizeDrugSearchText(query)
        return Result.success(
            arPresentations.filter { opt ->
                normalizeDrugSearchText(opt.principioActivo).contains(norm) ||
                    opt.marca?.let { normalizeDrugSearchText(it).contains(norm) } == true
            }.take(limit),
        )
    }

    override suspend fun searchVademecumIngredients(query: String, limit: Int): Result<List<VademecumIngredientSuggestion>> {
        val norm = normalizeDrugSearchText(query)
        return Result.success(
            vademecumIngredients.filter { sug ->
                normalizeDrugSearchText(sug.innEs).contains(norm) ||
                    norm.contains(normalizeDrugSearchText(sug.innEs))
            }.take(limit),
        )
    }

    override suspend fun getPatientActiveTreatmentContext(patientId: String): Result<PatientActiveTreatmentContext> =
        Result.success(PatientActiveTreatmentContext(patientId = patientId))

    override suspend fun evaluateTreatmentGuardia(request: RegimenEvaluationRequest): Result<RegimenEvaluationResult> =
        Result.success(RegimenEvaluationResult(overallDecision = GuardiaDecisionTier.CLEAR, resolvedCount = request.candidateDrugs.size))

    override suspend fun logVademecumRegimenEvaluation(
        patientId: String,
        request: RegimenEvaluationRequest,
        evaluation: RegimenEvaluationResult,
        overrideReason: String?,
        prescriptionId: String?,
    ): Result<String?> = Result.success(null)
}
