package com.autamedica.android.presentation.doctors.prescriptions

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalInteractionStatus
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.ClinicalVademecumSearchResponse
import com.autamedica.android.domain.model.EvaluateClinicalCandidateRequest
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.repository.ClinicalVademecumRepository
import dagger.hilt.android.lifecycle.HiltViewModel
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
    val evaluationGeneration: Long = 0L,
)

@HiltViewModel
class ClinicalVademecumViewModel @Inject constructor(
    private val repository: ClinicalVademecumRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClinicalVademecumUiState())
    val uiState: StateFlow<ClinicalVademecumUiState> = _uiState.asStateFlow()

    fun onQueryChanged(query: String) {
        _uiState.update { it.copy(query = query, searchMessage = null) }
    }

    fun search() {
        val query = _uiState.value.query.trim()
        if (query.isBlank() || _uiState.value.isSearching) return

        viewModelScope.launch {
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
                    isEvaluating = false,
                    evaluation = null,
                    evaluationMessage = null,
                    evaluationGeneration = it.evaluationGeneration + 1,
                )
            }
            repository.search(query)
                .onSuccess { response: ClinicalVademecumSearchResponse ->
                    _uiState.update {
                        it.copy(
                            isSearching = false,
                            searchResults = response.items,
                            hasMoreResults = response.hasMore,
                            nextCursor = response.nextCursor,
                            searchMessage = if (response.items.isEmpty()) {
                                "No se encontraron medicamentos para esa búsqueda."
                            } else null,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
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

    fun loadMore() {
        val state = _uiState.value
        val cursor = state.nextCursor ?: return
        if (state.isSearching || state.query.isBlank()) return

        viewModelScope.launch {
            _uiState.update { it.copy(isSearching = true, searchMessage = null) }
            repository.search(state.query, cursor)
                .onSuccess { response ->
                    _uiState.update { current ->
                        current.copy(
                            isSearching = false,
                            searchResults = current.searchResults + response.items,
                            hasMoreResults = response.hasMore,
                            nextCursor = response.nextCursor,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isSearching = false,
                            searchMessage = error.message
                                ?: "No se pudo cargar la siguiente página.",
                        )
                    }
                }
        }
    }

    fun selectItem(item: VademecumCatalogItem, patientId: String?) {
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

        viewModelScope.launch {
            if (
                _uiState.value.evaluationGeneration != selectionGeneration ||
                _uiState.value.selectedItem?.medicationId != item.medicationId ||
                _uiState.value.patientIdForEvaluation != patientId
            ) return@launch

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
        val state = _uiState.value
        if (state.selectedItem == null || state.patientIdForEvaluation == patientId) return
        _uiState.update {
            it.copy(
                patientIdForEvaluation = patientId,
                isEvaluating = false,
                evaluation = null,
                evaluationMessage = null,
                evaluationGeneration = it.evaluationGeneration + 1,
            )
        }
        val stateAfterChange = _uiState.value
        val selectedMedicationId = stateAfterChange.selectedItem?.medicationId ?: return
        evaluateSelectedCandidate(
            patientId,
            selectedMedicationId,
            stateAfterChange.evaluationGeneration,
        )
    }

    fun evaluateSelectedCandidate(patientId: String?) {
        val state = _uiState.value
        val selected = state.selectedItem ?: return
        evaluateSelectedCandidate(patientId, selected.medicationId, state.evaluationGeneration)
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
        if (initialState.isEvaluating) return

        viewModelScope.launch {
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
            val stateAfterStartingEvaluation = _uiState.value
            if (
                stateAfterStartingEvaluation.evaluationGeneration != expectedGeneration ||
                stateAfterStartingEvaluation.selectedItem?.medicationId != expectedMedicationId ||
                stateAfterStartingEvaluation.patientIdForEvaluation != patientId ||
                !stateAfterStartingEvaluation.isEvaluating
            ) return@launch

            repository.evaluateCandidate(
                EvaluateClinicalCandidateRequest(
                    patientId = patientId,
                    candidateMedicationId = selected.medicationId,
                    includePatientActiveMedicationHistory = true,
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
