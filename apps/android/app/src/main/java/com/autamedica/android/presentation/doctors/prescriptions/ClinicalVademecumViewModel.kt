package com.autamedica.android.presentation.doctors.prescriptions

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.ClinicalComedicationPayload
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalInteractionStatus
import com.autamedica.android.domain.model.ClinicalPatientContextPayload
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.ClinicalVademecumSearchResponse
import com.autamedica.android.domain.model.EvaluateClinicalCandidateRequest
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.RegimenDrugInput
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.canAddClinicalMedication
import com.autamedica.android.domain.repository.ClinicalVademecumRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ClinicalVademecumUiState(
    val query: String = "",
    val isSearching: Boolean = false,
    val searchResults: List<VademecumCatalogItem> = emptyList(),
    val hasMoreResults: Boolean = false,
    val nextCursor: String? = null,
    val searchMessage: String? = null,
    val selectedItem: VademecumCatalogItem? = null,
    val clinicalSheet: ClinicalDrugSheet? = null,
    val sheetStatus: ClinicalSheetStatus = ClinicalSheetStatus.NOT_EVALUATED,
    val isLoadingSheet: Boolean = false,
    val isEvaluating: Boolean = false,
    val evaluation: EvaluateClinicalCandidateResponse? = null,
    val evaluationMessage: String? = null,
    val patientIdForEvaluation: String? = null,
    val prescriptionMedicationIds: List<String> = emptyList(),
    val manualComedications: List<ClinicalComedicationPayload> = emptyList(),
    val patientContext: ClinicalPatientContextPayload? = null,
    val evaluationGeneration: Long = 0L,
)

@HiltViewModel
class ClinicalVademecumViewModel @Inject constructor(
    private val repository: ClinicalVademecumRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClinicalVademecumUiState())
    val uiState: StateFlow<ClinicalVademecumUiState> = _uiState.asStateFlow()

    private var searchJob: Job? = null
    private var sheetJob: Job? = null
    private var evaluationJob: Job? = null

    fun onQueryChanged(query: String) {
        _uiState.update { it.copy(query = query, searchMessage = null) }
    }

    fun search() {
        val query = _uiState.value.query.trim()
        if (query.isBlank() || _uiState.value.isSearching) return

        searchJob?.cancel()
        sheetJob?.cancel()
        evaluationJob?.cancel()

        searchJob = viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSearching = true,
                    searchResults = emptyList(),
                    hasMoreResults = false,
                    nextCursor = null,
                    searchMessage = null,
                    selectedItem = null,
                    clinicalSheet = null,
                    sheetStatus = ClinicalSheetStatus.NOT_EVALUATED,
                    isLoadingSheet = false,
                    isEvaluating = false,
                    evaluation = null,
                    evaluationMessage = null,
                    evaluationGeneration = it.evaluationGeneration + 1,
                )
            }
            val generationAtSearch = _uiState.value.evaluationGeneration
            repository.search(query)
                .onSuccess { response: ClinicalVademecumSearchResponse ->
                    _uiState.update { current ->
                        if (current.evaluationGeneration != generationAtSearch) current
                        else current.copy(
                            isSearching = false,
                            searchResults = response.items,
                            hasMoreResults = response.hasMore,
                            nextCursor = response.nextCursor,
                            searchMessage = if (response.items.isEmpty()) {
                                "No se encontraron medicamentos aprobados para esa búsqueda."
                            } else null,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update { current ->
                        if (current.evaluationGeneration != generationAtSearch) current
                        else current.copy(
                            isSearching = false,
                            searchResults = emptyList(),
                            searchMessage = error.message
                                ?: "No se pudo consultar el servicio farmacológico. No se evaluó la seguridad.",
                            sheetStatus = ClinicalSheetStatus.QUERY_ERROR,
                        )
                    }
                }
        }
    }

    fun searchAndFocus(query: String) {
        val clean = query.trim()
        if (clean.length < 2) return
        _uiState.update { it.copy(query = clean, searchMessage = null, isSearching = false) }
        search()
    }

    fun loadMore() {
        val state = _uiState.value
        val cursor = state.nextCursor ?: return
        if (state.isSearching || state.query.isBlank()) return
        val generationAtRequest = state.evaluationGeneration

        viewModelScope.launch {
            _uiState.update { it.copy(isSearching = true, searchMessage = null) }
            repository.search(state.query, cursor)
                .onSuccess { response ->
                    _uiState.update { current ->
                        if (current.evaluationGeneration != generationAtRequest) current
                        else current.copy(
                            isSearching = false,
                            searchResults = current.searchResults + response.items,
                            hasMoreResults = response.hasMore,
                            nextCursor = response.nextCursor,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update { current ->
                        if (current.evaluationGeneration != generationAtRequest) current
                        else current.copy(
                            isSearching = false,
                            searchMessage = error.message
                                ?: "No se pudo cargar la siguiente página.",
                        )
                    }
                }
        }
    }

    fun selectItem(item: VademecumCatalogItem, patientId: String?) {
        sheetJob?.cancel()
        evaluationJob?.cancel()

        _uiState.update {
            it.copy(
                selectedItem = item,
                clinicalSheet = item.clinicalSheet,
                sheetStatus = if (item.clinicalSheet != null) {
                    ClinicalSheetStatus.AVAILABLE
                } else item.clinicalSheetStatus,
                isLoadingSheet = item.clinicalSheet == null,
                isEvaluating = false,
                evaluation = null,
                evaluationMessage = null,
                patientIdForEvaluation = patientId,
                evaluationGeneration = it.evaluationGeneration + 1,
            )
        }
        val selectionGeneration = _uiState.value.evaluationGeneration

        sheetJob = viewModelScope.launch {
            if (item.clinicalSheet == null) {
                repository.getClinicalSheet(item.medicationId)
                    .onSuccess { response ->
                        _uiState.update { current ->
                            if (
                                current.evaluationGeneration != selectionGeneration ||
                                current.selectedItem?.medicationId != item.medicationId ||
                                current.patientIdForEvaluation != patientId
                            ) current
                            else current.copy(
                                isLoadingSheet = false,
                                clinicalSheet = response.clinicalSheet,
                                sheetStatus = response.status,
                            )
                        }
                    }
                    .onFailure { error ->
                        _uiState.update { current ->
                            if (
                                current.evaluationGeneration != selectionGeneration ||
                                current.selectedItem?.medicationId != item.medicationId ||
                                current.patientIdForEvaluation != patientId
                            ) current
                            else current.copy(
                                isLoadingSheet = false,
                                clinicalSheet = null,
                                sheetStatus = ClinicalSheetStatus.QUERY_ERROR,
                                evaluationMessage = error.message
                                    ?: "No se pudo cargar la ficha clínica.",
                            )
                        }
                    }
            }

            val current = _uiState.value
            if (
                current.evaluationGeneration == selectionGeneration &&
                current.selectedItem?.medicationId == item.medicationId &&
                current.patientIdForEvaluation == patientId
            ) {
                evaluateSelectedCandidate(patientId, item.medicationId, selectionGeneration)
            }
        }
    }

    fun onPatientChanged(patientId: String?) {
        val normalized = patientId?.takeIf { it.isNotBlank() }
        val state = _uiState.value
        if (state.patientIdForEvaluation == normalized) return

        evaluationJob?.cancel()
        _uiState.update {
            it.copy(
                patientIdForEvaluation = normalized,
                isEvaluating = false,
                evaluation = null,
                evaluationMessage = null,
                evaluationGeneration = it.evaluationGeneration + 1,
            )
        }
        val stateAfterChange = _uiState.value
        val selectedMedicationId = stateAfterChange.selectedItem?.medicationId ?: return
        evaluateSelectedCandidate(
            normalized,
            selectedMedicationId,
            stateAfterChange.evaluationGeneration,
        )
    }

    fun onRegimenContextUpdated(
        patientId: String?,
        prescriptionMedicationIds: List<String>,
        manualComedications: List<RegimenDrugInput>,
        patientContext: GuardiaPatientContextInput,
    ) {
        val normalizedPatient = patientId?.takeIf { it.isNotBlank() }
        val mappedComeds = manualComedications.map {
            ClinicalComedicationPayload(
                drugId = it.drugId,
                rawName = it.rawName,
                dosage = it.dosage,
                source = it.source,
            )
        }
        val mappedCtx = ClinicalPatientContextPayload(
            ageYears = patientContext.ageYears,
            weightKg = patientContext.weightKg,
            egfrMlMin = patientContext.egfrMlMin,
            crclMlMin = patientContext.crclMlMin,
            hepaticChildPugh = patientContext.hepaticChildPugh,
            isPregnant = patientContext.isPregnant.takeIf { it || patientContext.pregnancyStatusKnown },
            gestationalWeeks = patientContext.gestationalWeeks,
            isLactating = patientContext.isLactating.takeIf { it || patientContext.lactationStatusKnown },
            allergyClasses = patientContext.allergyClasses,
            cie10Codes = patientContext.cie10Codes,
            clinicalFlags = patientContext.clinicalFlags,
            conditionKeys = patientContext.conditionKeys,
        )

        val current = _uiState.value
        if (
            current.patientIdForEvaluation == normalizedPatient &&
            current.prescriptionMedicationIds == prescriptionMedicationIds &&
            current.manualComedications == mappedComeds &&
            current.patientContext == mappedCtx
        ) {
            return
        }

        evaluationJob?.cancel()
        _uiState.update {
            it.copy(
                patientIdForEvaluation = normalizedPatient,
                prescriptionMedicationIds = prescriptionMedicationIds,
                manualComedications = mappedComeds,
                patientContext = mappedCtx,
                isEvaluating = false,
                evaluation = null,
                evaluationMessage = null,
                evaluationGeneration = it.evaluationGeneration + 1,
            )
        }
        val after = _uiState.value
        val selectedMedicationId = after.selectedItem?.medicationId ?: return
        evaluateSelectedCandidate(
            normalizedPatient,
            selectedMedicationId,
            after.evaluationGeneration,
        )
    }

    fun evaluateSelectedCandidate(patientId: String?) {
        val state = _uiState.value
        val selected = state.selectedItem ?: return
        evaluateSelectedCandidate(patientId, selected.medicationId, state.evaluationGeneration)
    }

    fun canAddCurrentSelection(expectedPatientId: String? = _uiState.value.patientIdForEvaluation): Boolean {
        val state = _uiState.value
        val selectedId = state.selectedItem?.medicationId
        return canAddClinicalMedication(
            sheetStatus = state.sheetStatus,
            clinicalSheet = state.clinicalSheet,
            isEvaluating = state.isEvaluating,
            evaluation = state.evaluation,
            evaluationMessage = state.evaluationMessage,
            expectedPatientId = expectedPatientId,
            expectedMedicationId = selectedId,
        )
    }

    private fun evaluateSelectedCandidate(
        patientId: String?,
        expectedMedicationId: String,
        expectedGeneration: Long,
    ) {
        val initialState = _uiState.value
        if (
            initialState.evaluationGeneration != expectedGeneration ||
            initialState.selectedItem?.medicationId != expectedMedicationId ||
            initialState.patientIdForEvaluation != patientId
        ) return
        val selected = initialState.selectedItem ?: return
        if (patientId.isNullOrBlank()) {
            _uiState.update { current ->
                if (
                    current.evaluationGeneration != expectedGeneration ||
                    current.selectedItem?.medicationId != expectedMedicationId ||
                    current.patientIdForEvaluation != patientId
                ) current
                else current.copy(
                    isEvaluating = false,
                    evaluation = null,
                    evaluationMessage = "Seleccioná un paciente para evaluar alergias y medicación habitual.",
                )
            }
            return
        }

        evaluationJob?.cancel()
        evaluationJob = viewModelScope.launch {
            _uiState.update { current ->
                if (
                    current.evaluationGeneration != expectedGeneration ||
                    current.selectedItem?.medicationId != expectedMedicationId ||
                    current.patientIdForEvaluation != patientId
                ) current
                else current.copy(
                    isEvaluating = true,
                    evaluation = null,
                    evaluationMessage = null,
                    patientIdForEvaluation = patientId,
                )
            }
            val stateAfterStart = _uiState.value
            if (
                stateAfterStart.evaluationGeneration != expectedGeneration ||
                stateAfterStart.selectedItem?.medicationId != expectedMedicationId ||
                stateAfterStart.patientIdForEvaluation != patientId ||
                !stateAfterStart.isEvaluating
            ) return@launch

            repository.evaluateCandidate(
                EvaluateClinicalCandidateRequest(
                    patientId = patientId,
                    candidateMedicationId = selected.medicationId,
                    prescriptionMedicationIds = stateAfterStart.prescriptionMedicationIds,
                    includePatientActiveMedicationHistory = true,
                    manualComedications = stateAfterStart.manualComedications,
                    patientContext = stateAfterStart.patientContext,
                ),
            )
                .onSuccess { response ->
                    _uiState.update { current ->
                        if (
                            current.evaluationGeneration != expectedGeneration ||
                            current.selectedItem?.medicationId != selected.medicationId ||
                            current.patientIdForEvaluation != patientId
                        ) current
                        else current.copy(
                            isEvaluating = false,
                            evaluation = response,
                            evaluationMessage = null,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update { current ->
                        if (
                            current.evaluationGeneration != expectedGeneration ||
                            current.selectedItem?.medicationId != selected.medicationId ||
                            current.patientIdForEvaluation != patientId
                        ) current
                        else current.copy(
                            isEvaluating = false,
                            evaluation = null,
                            evaluationMessage = error.message
                                ?: "No se pudo evaluar la combinación. No asumir que es segura.",
                        )
                    }
                }
        }
    }

    fun clearSelection() {
        sheetJob?.cancel()
        evaluationJob?.cancel()
        _uiState.update {
            it.copy(
                selectedItem = null,
                clinicalSheet = null,
                sheetStatus = ClinicalSheetStatus.NOT_EVALUATED,
                isLoadingSheet = false,
                isEvaluating = false,
                evaluation = null,
                evaluationMessage = null,
                evaluationGeneration = it.evaluationGeneration + 1,
            )
        }
    }
}
