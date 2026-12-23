package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalEvaluationScope
import com.autamedica.android.domain.model.ClinicalEvidenceTrace
import com.autamedica.android.domain.model.ClinicalInteractionStatus
import com.autamedica.android.domain.model.ClinicalSheetResponse
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.ClinicalVademecumSearchResponse
import com.autamedica.android.domain.model.EvaluateClinicalCandidateRequest
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.PrescriptionSafetyEvaluation
import com.autamedica.android.domain.model.RegimenDrugInput
import com.autamedica.android.domain.model.ValidateClinicalPrescriptionRequest
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.repository.ClinicalVademecumRepository
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ClinicalVademecumViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var fakeRepository: FakeClinicalVademecumRepository
    private lateinit var viewModel: ClinicalVademecumViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeRepository = FakeClinicalVademecumRepository()
        viewModel = ClinicalVademecumViewModel(fakeRepository)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun edgeContextDistinguishesUnknownFromConfirmedNegative() {
        val context = GuardiaPatientContextInput()
        viewModel.onRegimenContextUpdated("patient-1", emptyList(), emptyList(), context)
        val unknown = checkNotNull(viewModel.uiState.value.patientContext)
        assertThat(unknown.isPregnant).isNull()
        assertThat(unknown.isLactating).isNull()

        val confirmed = context.copy(pregnancyStatusKnown = true, lactationStatusKnown = true)
        viewModel.onRegimenContextUpdated("patient-1", emptyList(), emptyList(), confirmed)
        val negative = checkNotNull(viewModel.uiState.value.patientContext)
        assertThat(negative.isPregnant).isEqualTo(false)
        assertThat(negative.isLactating).isEqualTo(false)
    }

    @Test
    fun staleEvaluationResponseFromPreviousGenerationNeverEnablesNewPatientOrContext() = runTest(testDispatcher) {
        val item = approvedCatalogItem("DRG-ENALAPRIL", "Enalapril")
        val staleGen1Deferred = CompletableDeferred<Result<EvaluateClinicalCandidateResponse>>()
        val freshGen2Deferred = CompletableDeferred<Result<EvaluateClinicalCandidateResponse>>()

        fakeRepository.evaluationQueue.addLast(staleGen1Deferred)
        fakeRepository.evaluationQueue.addLast(freshGen2Deferred)

        viewModel.selectItem(item, patientId = "patient-1")
        advanceUntilIdle()
        val gen1 = viewModel.uiState.value.evaluationGeneration
        assertThat(viewModel.canAddCurrentSelection("patient-1")).isFalse()

        // Switch patient before gen-1 evaluation resolves -> bumps evaluationGeneration
        viewModel.onPatientChanged("patient-2")
        advanceUntilIdle()
        val gen2 = viewModel.uiState.value.evaluationGeneration
        assertThat(gen2).isGreaterThan(gen1)

        // Old gen-1 response returns late claiming APPROVED clear for patient-1 -> must stay blocked!
        staleGen1Deferred.complete(
            Result.success(
                approvedClearEvaluation(
                    patientId = "patient-1",
                    medicationId = "DRG-ENALAPRIL",
                ),
            ),
        )
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.evaluation).isNull()
        assertThat(viewModel.canAddCurrentSelection("patient-2")).isFalse()
        assertThat(viewModel.canAddCurrentSelection("patient-1")).isFalse()

        // Changing computable renal context invalidates gen-2 and bumps to gen-3
        val freshGen3Deferred = CompletableDeferred<Result<EvaluateClinicalCandidateResponse>>()
        fakeRepository.evaluationQueue.addLast(freshGen3Deferred)
        viewModel.onRegimenContextUpdated(
            patientId = "patient-2",
            prescriptionMedicationIds = emptyList(),
            manualComedications = listOf(RegimenDrugInput(drugId = "DRG-IBUPROFENO", rawName = "Ibuprofeno")),
            patientContext = GuardiaPatientContextInput(egfrMlMin = 25.0),
        )
        advanceUntilIdle()
        val gen3 = viewModel.uiState.value.evaluationGeneration
        assertThat(gen3).isGreaterThan(gen2)

        // Gen-2 arrives late with clear -> must be discarded because context changed to gen-3
        freshGen2Deferred.complete(
            Result.success(
                approvedClearEvaluation(
                    patientId = "patient-2",
                    medicationId = "DRG-ENALAPRIL",
                ),
            ),
        )
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.evaluation).isNull()
        assertThat(viewModel.canAddCurrentSelection("patient-2")).isFalse()

        // Current gen-3 resolves clear -> only now canAddCurrentSelection becomes true for patient-2
        freshGen3Deferred.complete(
            Result.success(
                approvedClearEvaluation(
                    patientId = "patient-2",
                    medicationId = "DRG-ENALAPRIL",
                ),
            ),
        )
        advanceUntilIdle()
        assertThat(viewModel.canAddCurrentSelection("patient-2")).isTrue()
        assertThat(viewModel.canAddCurrentSelection("patient-1")).isFalse()
    }

    @Test
    fun pendingPublicationSheetBlocksCanAddEvenWhenNoInteractionDetected() = runTest(testDispatcher) {
        val pendingSheet = approvedClinicalSheet().copy(
            evidenceTrace = ClinicalEvidenceTrace(
                sourceId = "CH-30",
                sourceVersion = "Goodman 14e",
                reviewedAt = null,
                scope = "ADULT",
                validationStatus = "PENDING_CLINICAL_APPROVAL",
            ),
        )
        val item = VademecumCatalogItem(
            medicationId = "DRG-PENDIENTE",
            displayName = "Fármaco Pendiente",
            activeIngredients = listOf("Fármaco Pendiente"),
            clinicalSheetStatus = ClinicalSheetStatus.AVAILABLE,
            clinicalSheet = pendingSheet,
        )
        val evalDeferred = CompletableDeferred<Result<EvaluateClinicalCandidateResponse>>()
        fakeRepository.evaluationQueue.addLast(evalDeferred)

        viewModel.selectItem(item, patientId = "patient-1")
        advanceUntilIdle()
        evalDeferred.complete(
            Result.success(
                approvedClearEvaluation("patient-1", "DRG-PENDIENTE").copy(
                    evidenceTrace = ClinicalEvidenceTrace(
                        sourceId = "guardia_vademecum",
                        sourceVersion = "goodman_14e",
                        reviewedAt = null,
                        scope = "FULL_PATIENT_REGIMEN",
                        validationStatus = "PENDING_CLINICAL_APPROVAL",
                    ),
                ),
            ),
        )
        advanceUntilIdle()

        assertThat(viewModel.canAddCurrentSelection("patient-1")).isFalse()
    }

    @Test
    fun typingTriggersDebouncedLiveSearchWithTypoFallbackPreservingFailClosedGate() = runTest(testDispatcher) {
        val amox = approvedCatalogItem("DRG-AMOX", "Amoxicilina 500 mg")
        fakeRepository.searchResultsByQuery["amoxicilina"] = listOf(amox)

        viewModel.onQueryChanged("amoxiclina")
        assertThat(viewModel.uiState.value.searchResults).isEmpty()

        advanceUntilIdle()

        assertThat(viewModel.uiState.value.correctedQuery).isEqualTo("Amoxicilina")
        assertThat(viewModel.uiState.value.searchResults).containsExactly(amox)
        // Still fail-closed until selected and evaluated for a patient
        assertThat(viewModel.canAddCurrentSelection("patient-1")).isFalse()
    }

    @Test
    fun clearQueryCancelsLiveResultsWithoutMutatingSafetyGate() = runTest(testDispatcher) {
        val ibu = approvedCatalogItem("DRG-IBU", "Ibuprofeno 400 mg")
        fakeRepository.searchResultsByQuery["ibuprofeno"] = listOf(ibu)

        viewModel.onQueryChanged("ibuprofeno")
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.searchResults).containsExactly(ibu)

        viewModel.clearQuery()
        assertThat(viewModel.uiState.value.query).isEmpty()
        assertThat(viewModel.uiState.value.searchResults).isEmpty()
        assertThat(viewModel.uiState.value.correctedQuery).isNull()
    }

    @Test
    fun brandQueryResolvesToOfficialGenericCatalogPreservingFailClosedGate() = runTest(testDispatcher) {
        val paracetamol = approvedCatalogItem("DRG-PARA", "Paracetamol 500 mg")
        fakeRepository.searchResultsByQuery["paracetamol"] = listOf(paracetamol)

        viewModel.onQueryChanged("tafi")
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.resolvedBrandName).isEqualTo("Tafirol")
        assertThat(state.resolvedGenericName).isEqualTo("Paracetamol")
        assertThat(state.correctedQuery).isNull()
        assertThat(state.searchResults).containsExactly(paracetamol)
        assertThat(viewModel.canAddCurrentSelection("patient-1")).isFalse()
    }

    @Test
    fun unmappedArBrandReturnsEmptyHonestlyWithoutFabricatingResults() = runTest(testDispatcher) {
        viewModel.onQueryChanged("buscapina")
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.searchResults).isEmpty()
        assertThat(state.resolvedBrandName).isNull()
        assertThat(state.correctedQuery).isNull()
        assertThat(state.searchMessage).contains("buscapina")
    }

    private fun approvedClinicalSheet() = ClinicalDrugSheet(
        populationScope = "ADULT",
        indications = listOf("Hipertensión arterial"),
        evidenceTrace = ClinicalEvidenceTrace(
            sourceId = "CH-29",
            sourceVersion = "Goodman & Gilman 14e",
            reviewedAt = "2026-12-01T00:00:00Z",
            scope = "ADULT",
            validationStatus = "APPROVED_FOR_PUBLICATION",
        ),
    )

    private fun approvedCatalogItem(id: String, name: String) = VademecumCatalogItem(
        medicationId = id,
        displayName = name,
        activeIngredients = listOf(name),
        clinicalSheetStatus = ClinicalSheetStatus.AVAILABLE,
        clinicalSheet = approvedClinicalSheet(),
    )

    private fun approvedClearEvaluation(patientId: String, medicationId: String) =
        EvaluateClinicalCandidateResponse(
            evaluationStatus = ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE,
            evaluatedPatientId = patientId,
            evaluatedCandidateMedicationId = medicationId,
            evaluationScope = ClinicalEvaluationScope.FULL_PATIENT_REGIMEN,
            patientMedicationListReconciled = true,
            sourceCoverageComplete = true,
            evaluatedMedicationIds = listOf(medicationId),
            evidenceTrace = ClinicalEvidenceTrace(
                sourceId = "guardia_vademecum",
                sourceVersion = "goodman_14e",
                reviewedAt = "2026-12-01T00:00:00Z",
                scope = "FULL_PATIENT_REGIMEN",
                validationStatus = "APPROVED_FOR_PUBLICATION",
            ),
        )
}

private class FakeClinicalVademecumRepository : ClinicalVademecumRepository {
    val evaluationQueue = ArrayDeque<CompletableDeferred<Result<EvaluateClinicalCandidateResponse>>>()
    val searchResultsByQuery = mutableMapOf<String, List<VademecumCatalogItem>>()

    override suspend fun search(query: String, cursor: String?): Result<ClinicalVademecumSearchResponse> {
        val items = searchResultsByQuery[normalizeDrugSearchText(query)].orEmpty()
        return Result.success(ClinicalVademecumSearchResponse(queryEcho = query, items = items))
    }

    override suspend fun getClinicalSheet(medicationId: String): Result<ClinicalSheetResponse> =
        Result.success(ClinicalSheetResponse(medicationId = medicationId, status = ClinicalSheetStatus.NOT_FOUND))

    override suspend fun evaluateCandidate(
        request: EvaluateClinicalCandidateRequest,
    ): Result<EvaluateClinicalCandidateResponse> {
        val next = evaluationQueue.removeFirstOrNull()
        return next?.await() ?: Result.success(
            EvaluateClinicalCandidateResponse(evaluationStatus = ClinicalInteractionStatus.NOT_EVALUATED),
        )
    }

    override suspend fun validatePrescription(
        request: ValidateClinicalPrescriptionRequest,
    ): Result<PrescriptionSafetyEvaluation> =
        Result.success(PrescriptionSafetyEvaluation(evaluationStatus = ClinicalInteractionStatus.NOT_EVALUATED))
}
