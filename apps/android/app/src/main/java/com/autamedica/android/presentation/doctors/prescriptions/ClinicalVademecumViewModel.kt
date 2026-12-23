package com.autamedica.android.presentation.doctors.prescriptions

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.ClinicalComedicationPayload
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalPatientContextPayload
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ClinicalVademecumUiState(
    val query: String = "",
    val correctedQuery: String? = null,
    val resolvedBrandName: String? = null,
    val resolvedGenericName: String? = null,
    val lastSearchedQuery: String = "",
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

    private var debounceJob: Job? = null
    private var searchJob: Job? = null
    private var sheetJob: Job? = null
    private var evaluationJob: Job? = null
    private var searchRequestId: Long = 0L

    fun onQueryChanged(query: String) {
        debounceJob?.cancel()
        val trimmed = query.trim()
        if (trimmed.length < MIN_AUTOCOMPLETE_CHARS) {
            searchJob?.cancel()
            searchRequestId++
            _uiState.update {
                it.copy(
                    query = query,
                    correctedQuery = null,
                    resolvedBrandName = null,
                    resolvedGenericName = null,
                    lastSearchedQuery = if (trimmed.isEmpty()) "" else it.lastSearchedQuery,
                    isSearching = false,
                    searchResults = if (trimmed.isEmpty()) emptyList() else it.searchResults,
                    hasMoreResults = if (trimmed.isEmpty()) false else it.hasMoreResults,
                    nextCursor = if (trimmed.isEmpty()) null else it.nextCursor,
                    searchMessage = null,
                )
            }
            return
        }

        _uiState.update {
            it.copy(
                query = query,
                searchMessage = null,
                correctedQuery = null,
                resolvedBrandName = null,
                resolvedGenericName = null,
            )
        }
        debounceJob = viewModelScope.launch {
            delay(AUTOCOMPLETE_DEBOUNCE_MS)
            executeSearch(cleanQuery = trimmed, clearCurrentSelection = false)
        }
    }

    fun clearQuery() {
        debounceJob?.cancel()
        searchJob?.cancel()
        searchRequestId++
        _uiState.update {
            it.copy(
                query = "",
                correctedQuery = null,
                resolvedBrandName = null,
                resolvedGenericName = null,
                lastSearchedQuery = "",
                isSearching = false,
                searchResults = emptyList(),
                hasMoreResults = false,
                nextCursor = null,
                searchMessage = null,
            )
        }
    }

    fun search() {
        val query = _uiState.value.query.trim()
        if (query.isBlank()) return
        debounceJob?.cancel()
        executeSearch(cleanQuery = query, clearCurrentSelection = true)
    }

    private fun executeSearch(cleanQuery: String, clearCurrentSelection: Boolean) {
        searchJob?.cancel()
        if (clearCurrentSelection) {
            sheetJob?.cancel()
            evaluationJob?.cancel()
        }

        val requestId = ++searchRequestId
        searchJob = viewModelScope.launch {
            _uiState.update { current ->
                if (clearCurrentSelection) {
                    current.copy(
                        isSearching = true,
                        correctedQuery = null,
                        resolvedBrandName = null,
                        resolvedGenericName = null,
                        lastSearchedQuery = cleanQuery,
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
                        evaluationGeneration = current.evaluationGeneration + 1,
                    )
                } else {
                    current.copy(
                        isSearching = true,
                        correctedQuery = null,
                        resolvedBrandName = null,
                        resolvedGenericName = null,
                        lastSearchedQuery = cleanQuery,
                        searchMessage = null,
                    )
                }
            }
            val generationAtSearch = _uiState.value.evaluationGeneration
            repository.search(cleanQuery)
                .onSuccess { response: ClinicalVademecumSearchResponse ->
                    if (response.items.isNotEmpty()) {
                        val ranked = rankCatalogItemsFuzzy(cleanQuery, response.items)
                        _uiState.update { current ->
                            if (searchRequestId != requestId || (clearCurrentSelection && current.evaluationGeneration != generationAtSearch)) {
                                current
                            } else {
                                current.copy(
                                    isSearching = false,
                                    correctedQuery = null,
                                    resolvedBrandName = null,
                                    resolvedGenericName = null,
                                    lastSearchedQuery = cleanQuery,
                                    searchResults = ranked,
                                    hasMoreResults = response.hasMore,
                                    nextCursor = response.nextCursor,
                                    searchMessage = null,
                                )
                            }
                        }
                        return@onSuccess
                    }

                    // Commercial brand-to-generic resolution queried against the official vademecum
                    val brandMatch = resolveBrandMatchForVademecum(cleanQuery)
                    if (brandMatch != null) {
                        val brandFallbackResponse = repository.search(brandMatch.option.name).getOrNull()
                        if (brandFallbackResponse != null && brandFallbackResponse.items.isNotEmpty()) {
                            val ranked = rankCatalogItemsFuzzy(brandMatch.option.name, brandFallbackResponse.items)
                            _uiState.update { current ->
                                if (searchRequestId != requestId || (clearCurrentSelection && current.evaluationGeneration != generationAtSearch)) {
                                    current
                                } else {
                                    current.copy(
                                        isSearching = false,
                                        correctedQuery = null,
                                        resolvedBrandName = brandMatch.matchedBrand,
                                        resolvedGenericName = brandMatch.option.name,
                                        lastSearchedQuery = brandMatch.option.name,
                                        searchResults = ranked,
                                        hasMoreResults = brandFallbackResponse.hasMore,
                                        nextCursor = brandFallbackResponse.nextCursor,
                                        searchMessage = null,
                                    )
                                }
                            }
                            return@onSuccess
                        }
                    }

                    // Typo-tolerant fallback: orthographic correction queried against the official vademecum
                    val corrected = suggestTypoCorrectedQuery(cleanQuery)
                    if (corrected != null) {
                        val fallbackResult = repository.search(corrected)
                        val fallbackResponse = fallbackResult.getOrNull()
                        if (fallbackResponse != null && fallbackResponse.items.isNotEmpty()) {
                            val ranked = rankCatalogItemsFuzzy(corrected, fallbackResponse.items)
                            _uiState.update { current ->
                                if (searchRequestId != requestId || (clearCurrentSelection && current.evaluationGeneration != generationAtSearch)) {
                                    current
                                } else {
                                    current.copy(
                                        isSearching = false,
                                        correctedQuery = corrected,
                                        resolvedBrandName = null,
                                        resolvedGenericName = null,
                                        lastSearchedQuery = corrected,
                                        searchResults = ranked,
                                        hasMoreResults = fallbackResponse.hasMore,
                                        nextCursor = fallbackResponse.nextCursor,
                                        searchMessage = null,
                                    )
                                }
                            }
                            return@onSuccess
                        }
                    }

                    _uiState.update { current ->
                        if (searchRequestId != requestId || (clearCurrentSelection && current.evaluationGeneration != generationAtSearch)) {
                            current
                        } else {
                            current.copy(
                                isSearching = false,
                                correctedQuery = null,
                                resolvedBrandName = null,
                                resolvedGenericName = null,
                                searchResults = emptyList(),
                                hasMoreResults = false,
                                nextCursor = null,
                                searchMessage = "Sin resultados para \"$cleanQuery\".",
                            )
                        }
                    }
                }
                .onFailure { error ->
                    _uiState.update { current ->
                        if (searchRequestId != requestId || (clearCurrentSelection && current.evaluationGeneration != generationAtSearch)) {
                            current
                        } else {
                            current.copy(
                                isSearching = false,
                                searchResults = emptyList(),
                                searchMessage = error.message
                                    ?: "No se pudo consultar el vademécum.",
                                sheetStatus = if (clearCurrentSelection) ClinicalSheetStatus.QUERY_ERROR else current.sheetStatus,
                            )
                        }
                    }
                }
        }
    }

    fun searchAndFocus(query: String) {
        val clean = query.trim()
        if (clean.length < MIN_AUTOCOMPLETE_CHARS) return
        debounceJob?.cancel()
        _uiState.update {
            it.copy(
                query = clean,
                searchMessage = null,
                correctedQuery = null,
                resolvedBrandName = null,
                resolvedGenericName = null,
                isSearching = false,
            )
        }
        executeSearch(cleanQuery = clean, clearCurrentSelection = true)
    }

    fun loadMore() {
        val state = _uiState.value
        val cursor = state.nextCursor ?: return
        val effectiveQuery = (state.correctedQuery ?: state.resolvedGenericName ?: state.lastSearchedQuery)
            .ifBlank { state.query.trim() }
        if (state.isSearching || effectiveQuery.isBlank()) return
        val requestId = searchRequestId

        viewModelScope.launch {
            _uiState.update { it.copy(isSearching = true, searchMessage = null) }
            repository.search(effectiveQuery, cursor)
                .onSuccess { response ->
                    _uiState.update { current ->
                        if (searchRequestId != requestId) current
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
                        if (searchRequestId != requestId) current
                        else current.copy(
                            isSearching = false,
                            searchMessage = error.message
                                ?: "No se pudo cargar más resultados.",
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
                    evaluationMessage = "Seleccioná un paciente para evaluar interacciones.",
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
                                ?: "No se pudo evaluar la combinación.",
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

    companion object {
        const val MIN_AUTOCOMPLETE_CHARS = 2
        const val AUTOCOMPLETE_DEBOUNCE_MS = 250L
    }
}
