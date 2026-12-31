package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.domain.model.DEFAULT_PATIENT_SELECTOR_PAGE_SIZE
import com.autamedica.android.domain.model.PatientSelectorErrorKind
import com.autamedica.android.domain.model.PatientSelectorException
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.repository.PrescriptionRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

const val PATIENT_SELECTOR_SEARCH_DEBOUNCE_MS: Long = 300L

data class PatientSelectorUiState(
    val isSheetOpen: Boolean = false,
    val searchQuery: String = "",
    val items: List<PrescriptionPatientItem> = emptyList(),
    val isInitialLoading: Boolean = false,
    val isSearching: Boolean = false,
    val isLoadingMore: Boolean = false,
    val hasMore: Boolean = false,
    val nextCursor: String? = null,
    val errorKind: PatientSelectorErrorKind? = null,
    val loadMoreErrorKind: PatientSelectorErrorKind? = null,
    val hasLoadedInitialPage: Boolean = false,
) {
    val isBusy: Boolean
        get() = isInitialLoading || isSearching
}

/**
 * Reusable coroutine state machine for scalable, cursor-paginated patient lookup
 * across Prescription, Certificate, and Medical Order creation flows.
 *
 * Guarantees:
 * - Never loads the full patient database in memory.
 * - 300ms debounce on search input with immediate cancellation of superseded queries.
 * - Monotonic request generation guard against out-of-order network responses.
 * - Keyset cursor pagination (`limit = 20`) with deduplicated on-demand page loading.
 * - Explicit classification of offline, unauthorized, and backend error states without leaking PII.
 */
class PatientSelectorController(
    private val scope: CoroutineScope,
    private val repository: PrescriptionRepository,
    private val pageSize: Int = DEFAULT_PATIENT_SELECTOR_PAGE_SIZE,
    private val debounceMs: Long = PATIENT_SELECTOR_SEARCH_DEBOUNCE_MS,
    private val onStateChanged: ((PatientSelectorUiState) -> Unit)? = null,
) {
    private val _state = MutableStateFlow(PatientSelectorUiState())
    val state: StateFlow<PatientSelectorUiState> = _state.asStateFlow()

    private var activeQueryJob: Job? = null
    private var loadMoreJob: Job? = null
    private var preselectJob: Job? = null
    private var queryGeneration: Long = 0L
    private var lastCommittedQuery: String? = null

    fun resetForNewForm() {
        activeQueryJob?.cancel()
        loadMoreJob?.cancel()
        preselectJob?.cancel()
        queryGeneration += 1L
        lastCommittedQuery = null
        mutateState { PatientSelectorUiState() }
    }

    fun resolvePreselectedPatient(
        patientId: String,
        onResolved: (PrescriptionPatientItem?) -> Unit,
        onError: ((Throwable) -> Unit)? = null,
    ) {
        val trimmed = patientId.trim()
        if (trimmed.isEmpty()) {
            onResolved(null)
            return
        }
        preselectJob?.cancel()
        preselectJob = scope.launch {
            repository.getEligiblePatientById(trimmed)
                .onSuccess { matched ->
                    if (matched != null) {
                        mutateState { current ->
                            val merged = (listOf(matched) + current.items).distinctBy { it.patientId }
                            current.copy(items = merged)
                        }
                    }
                    onResolved(matched)
                }
                .onFailure { err ->
                    if (err is CancellationException) throw err
                    onError?.invoke(err)
                }
        }
    }

    fun openSelector() {
        val snapshot = _state.value
        mutateState { it.copy(isSheetOpen = true) }
        if (!snapshot.hasLoadedInitialPage || snapshot.errorKind != null) {
            executeFirstPageQuery(query = snapshot.searchQuery, immediate = true)
        }
    }

    /**
     * Loads the first paginated slice of authorized patients for inline patient-first selection
     * without opening the modal bottom sheet (Issue #1526).
     */
    fun ensureInitialPageLoaded() {
        val snapshot = _state.value
        if (!snapshot.hasLoadedInitialPage && !snapshot.isBusy && snapshot.errorKind == null) {
            executeFirstPageQuery(query = snapshot.searchQuery, immediate = true)
        }
    }

    fun closeSelector() {
        mutateState { it.copy(isSheetOpen = false) }
    }

    fun setExpanded(expanded: Boolean) {
        if (expanded) openSelector() else closeSelector()
    }

    fun onSearchQueryChanged(newQuery: String) {
        val previousQuery = _state.value.searchQuery
        if (newQuery == previousQuery && _state.value.hasLoadedInitialPage && _state.value.errorKind == null) {
            return
        }
        activeQueryJob?.cancel()
        loadMoreJob?.cancel()

        val normalizedNew = newQuery.trim()
        mutateState {
            it.copy(
                searchQuery = newQuery,
                isSearching = true,
                isLoadingMore = false,
                errorKind = null,
                loadMoreErrorKind = null,
            )
        }

        val generation = ++queryGeneration
        activeQueryJob = scope.launch {
            if (debounceMs > 0L && normalizedNew.isNotEmpty()) {
                delay(debounceMs)
            } else if (debounceMs > 0L) {
                // Short settle window when clearing input rapidly
                delay(minOf(120L, debounceMs))
            }
            performFirstPageFetch(query = newQuery, generation = generation)
        }
    }

    fun loadNextPage() {
        val snapshot = _state.value
        val cursor = snapshot.nextCursor
        if (
            !snapshot.hasMore ||
            cursor.isNullOrBlank() ||
            snapshot.isInitialLoading ||
            snapshot.isSearching ||
            snapshot.isLoadingMore
        ) {
            return
        }

        val expectedGeneration = queryGeneration
        val queryAtStart = snapshot.searchQuery
        loadMoreJob?.cancel()
        mutateState {
            it.copy(
                isLoadingMore = true,
                loadMoreErrorKind = null,
            )
        }

        loadMoreJob = scope.launch {
            repository.searchEligiblePatients(
                query = queryAtStart,
                cursor = cursor,
                limit = pageSize,
            ).onSuccess { page ->
                if (expectedGeneration != queryGeneration) return@onSuccess
                mutateState { current ->
                    val merged = (current.items + page.items).distinctBy { it.patientId }
                    current.copy(
                        items = merged,
                        nextCursor = page.nextCursor,
                        hasMore = page.hasMore && !page.nextCursor.isNullOrBlank(),
                        isLoadingMore = false,
                        loadMoreErrorKind = null,
                    )
                }
            }.onFailure { err ->
                if (err is CancellationException) throw err
                if (expectedGeneration != queryGeneration) return@onFailure
                mutateState {
                    it.copy(
                        isLoadingMore = false,
                        loadMoreErrorKind = classifySelectorError(err),
                    )
                }
            }
        }
    }

    fun retry() {
        val snapshot = _state.value
        if (snapshot.loadMoreErrorKind != null && snapshot.hasMore && !snapshot.nextCursor.isNullOrBlank()) {
            loadNextPage()
        } else {
            executeFirstPageQuery(query = snapshot.searchQuery, immediate = true)
        }
    }

    fun prependRegisteredPatient(patient: PrescriptionPatientItem) {
        mutateState { current ->
            val updated = listOf(patient) + current.items.filterNot { it.patientId == patient.patientId }
            current.copy(
                items = updated,
                isSheetOpen = false,
                errorKind = null,
            )
        }
    }

    private fun executeFirstPageQuery(query: String, immediate: Boolean) {
        activeQueryJob?.cancel()
        loadMoreJob?.cancel()
        val generation = ++queryGeneration
        mutateState { current ->
            val firstLoad = !current.hasLoadedInitialPage && current.items.isEmpty()
            current.copy(
                isInitialLoading = firstLoad,
                isSearching = !firstLoad,
                isLoadingMore = false,
                errorKind = null,
                loadMoreErrorKind = null,
            )
        }
        activeQueryJob = scope.launch {
            if (!immediate && debounceMs > 0L) {
                delay(debounceMs)
            }
            performFirstPageFetch(query = query, generation = generation)
        }
    }

    private suspend fun performFirstPageFetch(query: String, generation: Long) {
        repository.searchEligiblePatients(
            query = query,
            cursor = null,
            limit = pageSize,
        ).onSuccess { page ->
            if (generation != queryGeneration) return
            lastCommittedQuery = query.trim()
            mutateState { current ->
                current.copy(
                    items = page.items.distinctBy { it.patientId },
                    nextCursor = page.nextCursor,
                    hasMore = page.hasMore && !page.nextCursor.isNullOrBlank(),
                    isInitialLoading = false,
                    isSearching = false,
                    isLoadingMore = false,
                    errorKind = null,
                    loadMoreErrorKind = null,
                    hasLoadedInitialPage = true,
                )
            }
        }.onFailure { err ->
            if (err is CancellationException) throw err
            if (generation != queryGeneration) return
            mutateState { current ->
                current.copy(
                    isInitialLoading = false,
                    isSearching = false,
                    isLoadingMore = false,
                    errorKind = classifySelectorError(err),
                    hasLoadedInitialPage = true,
                )
            }
        }
    }

    private fun mutateState(transform: (PatientSelectorUiState) -> PatientSelectorUiState) {
        _state.update(transform)
        onStateChanged?.invoke(_state.value)
    }

    companion object {
        fun classifySelectorError(error: Throwable): PatientSelectorErrorKind {
            if (error is PatientSelectorException) return error.kind
            var cursor: Throwable? = error
            while (cursor != null) {
                if (
                    cursor is UnknownHostException ||
                    cursor is ConnectException ||
                    cursor is SocketTimeoutException ||
                    cursor is IOException
                ) {
                    return PatientSelectorErrorKind.OFFLINE
                }
                val msg = cursor.message?.lowercase().orEmpty()
                if (
                    msg.contains("unable to resolve host") ||
                    msg.contains("network is unreachable") ||
                    msg.contains("failed to connect") ||
                    msg.contains("offline") ||
                    msg.contains("sin conexión") ||
                    msg.contains("sem conexão") ||
                    msg.contains("timeout")
                ) {
                    return PatientSelectorErrorKind.OFFLINE
                }
                if (
                    msg.contains("401") ||
                    msg.contains("403") ||
                    msg.contains("forbidden") ||
                    msg.contains("unauthorized") ||
                    msg.contains("sesión autenticada")
                ) {
                    return PatientSelectorErrorKind.UNAUTHORIZED
                }
                cursor = cursor.cause
            }
            return PatientSelectorErrorKind.SERVER
        }
    }
}
