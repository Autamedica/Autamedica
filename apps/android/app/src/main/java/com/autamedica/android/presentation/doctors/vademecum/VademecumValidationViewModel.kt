package com.autamedica.android.presentation.doctors.vademecum

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.VademecumConsensusDetail
import com.autamedica.android.domain.model.VademecumCoverageSummary
import com.autamedica.android.domain.model.VademecumPublicProfilePreference
import com.autamedica.android.domain.model.VademecumQueueItem
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumTargetType
import com.autamedica.android.domain.model.VademecumValidationError
import com.autamedica.android.domain.model.VademecumValidationRules
import com.autamedica.android.domain.model.VademecumValidatorMetrics
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.domain.repository.VademecumValidationRepository
import com.autamedica.android.util.ConnectivityObserver
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class VademecumSaveFeedback {
    SAVED,
    SAVED_WITH_ABUSE_REVIEW,
}

data class VademecumValidationUiState(
    val items: List<VademecumQueueItem> = emptyList(),
    val totalCount: Int = 0,
    val coverage: VademecumCoverageSummary? = null,
    val metrics: VademecumValidatorMetrics? = null,
    val publicProfilePreference: VademecumPublicProfilePreference = VademecumPublicProfilePreference(),
    val isInitialLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val isLoadingMore: Boolean = false,
    val isOffline: Boolean = false,
    val queueError: VademecumValidationError? = null,
    val searchQuery: String = "",
    val appliedSearch: String = "",
    val selectedSeverity: VademecumSeverityTier? = null,
    val selectedTargetType: VademecumTargetType? = null,
    val onlyUnvalidatedByMe: Boolean = false,
    val selectedInteractionId: String? = null,
    val detail: VademecumConsensusDetail? = null,
    val isLoadingDetail: Boolean = false,
    val detailError: VademecumValidationError? = null,
    val selectedVerdict: VademecumVerdict? = null,
    val nuanceComment: String = "",
    val nuanceError: VademecumValidationError? = null,
    val showConfirmDialog: Boolean = false,
    val isSubmitting: Boolean = false,
    val submitError: VademecumValidationError? = null,
    val saveFeedback: VademecumSaveFeedback? = null,
    val accessVerified: Boolean = true,
) {
    val hasActiveFilters: Boolean
        get() = appliedSearch.isNotBlank() ||
            selectedSeverity != null ||
            selectedTargetType != null ||
            onlyUnvalidatedByMe

    val canLoadMore: Boolean
        get() = !isInitialLoading &&
            !isRefreshing &&
            !isLoadingMore &&
            queueError == null &&
            items.size < totalCount

    val isDetailLocked: Boolean
        get() = detail?.myValidation?.status?.isLockedForDoctorEdit == true

    val canRequestSubmit: Boolean
        get() = detail != null &&
            selectedVerdict != null &&
            !isSubmitting &&
            !isDetailLocked &&
            VademecumValidationRules.isNuanceCommentValid(nuanceComment)

    /**
     * Exact pending count from RPC coverage when available; null when not returned (never invented).
     */
    val pendingInteractionsCount: Int?
        get() = coverage?.unvalidatedInteractionsCount
}

@HiltViewModel
class VademecumValidationViewModel @Inject constructor(
    private val repository: VademecumValidationRepository,
    private val connectivityObserver: ConnectivityObserver,
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        VademecumValidationUiState(isOffline = !connectivityObserver.isConnected),
    )
    val uiState: StateFlow<VademecumValidationUiState> = _uiState.asStateFlow()

    private var queueJob: Job? = null
    private var searchDebounceJob: Job? = null
    private var detailJob: Job? = null
    private var submitJob: Job? = null
    private var reviewOpenedAtMs: Long? = null
    private var initializedForVerifiedDoctor = false

    internal var clockProvider: () -> Long = { System.currentTimeMillis() }

    init {
        observeConnectivity()
    }

    private fun observeConnectivity() {
        viewModelScope.launch {
            connectivityObserver.status.collect { status ->
                val offline = status == ConnectivityObserver.Status.Lost ||
                    status == ConnectivityObserver.Status.Unavailable
                val wasOffline = _uiState.value.isOffline
                _uiState.update { state ->
                    state.copy(
                        isOffline = offline,
                        queueError = if (!offline && state.queueError == VademecumValidationError.Offline) {
                            null
                        } else {
                            state.queueError
                        },
                        submitError = if (!offline && state.submitError == VademecumValidationError.Offline) {
                            null
                        } else {
                            state.submitError
                        },
                    )
                }
                if (wasOffline && !offline && initializedForVerifiedDoctor && _uiState.value.items.isEmpty()) {
                    loadQueue(reset = true, isRefresh = false)
                }
            }
        }
    }

    /**
     * Entry point called when screen binds doctor verification status.
     * Unverified doctors see an explicit non-dead-end verification gate without unauthorized RPC writes.
     */
    fun onAccessEvaluated(canPractice: Boolean) {
        if (!canPractice) {
            queueJob?.cancel()
            detailJob?.cancel()
            _uiState.update {
                it.copy(
                    accessVerified = false,
                    isInitialLoading = false,
                    isRefreshing = false,
                    queueError = VademecumValidationError.DoctorVerificationRequired,
                )
            }
            return
        }

        val needsInitialLoad = !initializedForVerifiedDoctor || !_uiState.value.accessVerified
        _uiState.update { it.copy(accessVerified = true) }
        if (needsInitialLoad) {
            initializedForVerifiedDoctor = true
            loadPublicProfilePreference()
            loadMetricsBestEffort()
            loadQueue(reset = true, isRefresh = false)
        }
    }

    fun onSearchQueryChanged(rawQuery: String) {
        val bounded = rawQuery.take(VademecumValidationRules.MAX_SEARCH_LENGTH)
        _uiState.update { it.copy(searchQuery = bounded) }
        searchDebounceJob?.cancel()
        searchDebounceJob = viewModelScope.launch {
            delay(VademecumValidationRules.SEARCH_DEBOUNCE_MS)
            val normalized = bounded.trim()
            if (normalized != _uiState.value.appliedSearch) {
                _uiState.update { it.copy(appliedSearch = normalized) }
                loadQueue(reset = true, isRefresh = false)
            }
        }
    }

    fun onSeveritySelected(severity: VademecumSeverityTier?) {
        if (_uiState.value.selectedSeverity == severity) return
        _uiState.update { it.copy(selectedSeverity = severity) }
        loadQueue(reset = true, isRefresh = false)
    }

    fun onTargetTypeSelected(targetType: VademecumTargetType?) {
        if (_uiState.value.selectedTargetType == targetType) return
        _uiState.update { it.copy(selectedTargetType = targetType) }
        loadQueue(reset = true, isRefresh = false)
    }

    fun onToggleOnlyUnvalidatedByMe() {
        _uiState.update { it.copy(onlyUnvalidatedByMe = !it.onlyUnvalidatedByMe) }
        loadQueue(reset = true, isRefresh = false)
    }

    fun clearFilters() {
        searchDebounceJob?.cancel()
        _uiState.update {
            it.copy(
                searchQuery = "",
                appliedSearch = "",
                selectedSeverity = null,
                selectedTargetType = null,
                onlyUnvalidatedByMe = false,
            )
        }
        loadQueue(reset = true, isRefresh = false)
    }

    fun refreshQueue() {
        if (!_uiState.value.accessVerified) return
        loadPublicProfilePreference()
        loadMetricsBestEffort()
        loadQueue(reset = true, isRefresh = true)
    }

    fun retryQueue() {
        if (!_uiState.value.accessVerified) return
        loadPublicProfilePreference()
        loadQueue(reset = true, isRefresh = false)
    }

    fun loadNextPage() {
        val state = _uiState.value
        if (!state.accessVerified || !state.canLoadMore) return
        if (!connectivityObserver.isConnected) {
            _uiState.update { it.copy(isOffline = true, queueError = VademecumValidationError.Offline) }
            return
        }
        loadQueue(reset = false, isRefresh = false)
    }

    fun openInteraction(interactionId: String) {
        val cleanId = interactionId.trim()
        if (cleanId.isEmpty()) return
        reviewOpenedAtMs = clockProvider()
        _uiState.update {
            it.copy(
                selectedInteractionId = cleanId,
                detail = null,
                isLoadingDetail = true,
                detailError = null,
                selectedVerdict = null,
                nuanceComment = "",
                nuanceError = null,
                showConfirmDialog = false,
                isSubmitting = false,
                submitError = null,
                saveFeedback = null,
            )
        }
        fetchInteractionDetail(cleanId)
    }

    fun retryDetail() {
        val interactionId = _uiState.value.selectedInteractionId ?: return
        _uiState.update { it.copy(isLoadingDetail = true, detailError = null, submitError = null) }
        fetchInteractionDetail(interactionId)
    }

    fun closeDetail() {
        detailJob?.cancel()
        reviewOpenedAtMs = null
        _uiState.update {
            it.copy(
                selectedInteractionId = null,
                detail = null,
                isLoadingDetail = false,
                detailError = null,
                selectedVerdict = null,
                nuanceComment = "",
                nuanceError = null,
                showConfirmDialog = false,
                submitError = null,
            )
        }
    }

    fun selectVerdict(verdict: VademecumVerdict) {
        if (_uiState.value.isSubmitting || _uiState.value.isDetailLocked) return
        _uiState.update {
            it.copy(
                selectedVerdict = verdict,
                submitError = null,
            )
        }
    }

    fun onNuanceCommentChanged(comment: String) {
        if (_uiState.value.isSubmitting || _uiState.value.isDetailLocked) return
        val error = if (VademecumValidationRules.isNuanceCommentValid(comment)) {
            null
        } else {
            VademecumValidationError.NuanceCommentTooLong
        }
        _uiState.update {
            it.copy(
                nuanceComment = comment,
                nuanceError = error,
                submitError = null,
            )
        }
    }

    fun requestSubmitConfirmation() {
        val state = _uiState.value
        if (state.isSubmitting || state.isDetailLocked || state.detail == null) return
        if (state.selectedVerdict == null) return
        if (!VademecumValidationRules.isNuanceCommentValid(state.nuanceComment)) {
            _uiState.update { it.copy(nuanceError = VademecumValidationError.NuanceCommentTooLong) }
            return
        }
        if (!connectivityObserver.isConnected) {
            _uiState.update {
                it.copy(
                    isOffline = true,
                    submitError = VademecumValidationError.Offline,
                )
            }
            return
        }
        _uiState.update { it.copy(showConfirmDialog = true, submitError = null) }
    }

    fun dismissConfirmDialog() {
        _uiState.update { it.copy(showConfirmDialog = false) }
    }

    fun confirmAndSubmitValidation() {
        val state = _uiState.value
        // Double-tap / concurrent submission lock
        if (state.isSubmitting || submitJob?.isActive == true) return
        val interactionId = state.selectedInteractionId ?: return
        val verdict = state.selectedVerdict ?: return
        if (state.isDetailLocked) return
        if (!VademecumValidationRules.isNuanceCommentValid(state.nuanceComment)) {
            _uiState.update {
                it.copy(
                    showConfirmDialog = false,
                    nuanceError = VademecumValidationError.NuanceCommentTooLong,
                )
            }
            return
        }
        if (!connectivityObserver.isConnected) {
            _uiState.update {
                it.copy(
                    showConfirmDialog = false,
                    isOffline = true,
                    submitError = VademecumValidationError.Offline,
                )
            }
            return
        }

        val durationMs = reviewOpenedAtMs?.let { opened ->
            VademecumValidationRules.clampReviewDurationMs((clockProvider() - opened).coerceAtLeast(0L))
        }
        val normalizedNuance = VademecumValidationRules.normalizeNuanceComment(state.nuanceComment)

        _uiState.update {
            it.copy(
                showConfirmDialog = false,
                isSubmitting = true,
                submitError = null,
            )
        }

        submitJob = viewModelScope.launch {
            val result = repository.upsertValidation(
                interactionId = interactionId,
                verdict = verdict,
                nuanceComment = normalizedNuance,
                reviewDurationMs = durationMs,
            )

            result.fold(
                onSuccess = { saved ->
                    val feedback = if (saved.abuseFlagged) {
                        VademecumSaveFeedback.SAVED_WITH_ABUSE_REVIEW
                    } else {
                        VademecumSaveFeedback.SAVED
                    }

                    _uiState.update { current ->
                        val updatedItems = current.items.mapNotNull { item ->
                            if (item.id != interactionId) {
                                item
                            } else if (current.onlyUnvalidatedByMe) {
                                null
                            } else {
                                item.copy(
                                    totalValidations = saved.consensus.totalValidations,
                                    correctCount = saved.consensus.correctCount,
                                    correctWithNuanceCount = saved.consensus.correctWithNuanceCount,
                                    incorrectCount = saved.consensus.incorrectCount,
                                    featuredCount = saved.consensus.featuredCount,
                                    featuredSlotsRemaining = saved.consensus.featuredSlotsRemaining,
                                    lastValidatedAt = saved.consensus.lastValidatedAt,
                                    myValidation = saved.validation,
                                )
                            }
                        }
                        val adjustedTotal = if (current.onlyUnvalidatedByMe && updatedItems.size < current.items.size) {
                            (current.totalCount - 1).coerceAtLeast(0)
                        } else {
                            current.totalCount
                        }
                        // Reflect server-side auto-enable ONLY if preference had no explicit opt-out.
                        val updatedPref = if (current.publicProfilePreference.willAutoEnableOnFirstValidation) {
                            current.publicProfilePreference.copy(publicProfileEnabled = true)
                        } else {
                            current.publicProfilePreference
                        }
                        val updatedDetail = current.detail?.copy(
                            consensus = saved.consensus,
                            myValidation = saved.validation,
                        )
                        current.copy(
                            items = updatedItems,
                            totalCount = adjustedTotal,
                            publicProfilePreference = updatedPref,
                            detail = updatedDetail,
                            isSubmitting = false,
                            submitError = null,
                            saveFeedback = feedback,
                            // Return directly to the updated queue after successful validation.
                            selectedInteractionId = null,
                            selectedVerdict = null,
                            nuanceComment = "",
                            nuanceError = null,
                        )
                    }
                    reviewOpenedAtMs = null
                    // Silently reconcile coverage & server queue ordering in background
                    loadQueue(reset = true, isRefresh = false, preserveItemsWhileLoading = true)
                    loadMetricsBestEffort()
                },
                onFailure = { throwable ->
                    val mapped = VademecumValidationRules.mapThrowable(throwable)
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            submitError = mapped,
                        )
                    }
                    // If another peer updated concurrently or state conflicted, refresh detail so user sees latest consensus.
                    if (mapped == VademecumValidationError.ValidationConflict ||
                        mapped == VademecumValidationError.ValidationLocked
                    ) {
                        fetchInteractionDetail(interactionId, keepSubmitError = true)
                    }
                },
            )
        }
    }

    fun dismissSaveFeedback() {
        _uiState.update { it.copy(saveFeedback = null) }
    }

    private fun loadQueue(
        reset: Boolean,
        isRefresh: Boolean,
        preserveItemsWhileLoading: Boolean = false,
    ) {
        if (!connectivityObserver.isConnected) {
            _uiState.update {
                it.copy(
                    isOffline = true,
                    isInitialLoading = false,
                    isRefreshing = false,
                    isLoadingMore = false,
                    queueError = VademecumValidationError.Offline,
                )
            }
            return
        }

        queueJob?.cancel()
        val stateBefore = _uiState.value
        val offset = if (reset) 0 else stateBefore.items.size

        _uiState.update { current ->
            current.copy(
                isOffline = false,
                isInitialLoading = reset && !isRefresh && !preserveItemsWhileLoading && current.items.isEmpty(),
                isRefreshing = isRefresh,
                isLoadingMore = !reset,
                queueError = if (reset) null else current.queueError,
            )
        }

        queueJob = viewModelScope.launch {
            val current = _uiState.value
            val result = repository.getQueueAndCoverage(
                severity = current.selectedSeverity,
                targetType = current.selectedTargetType,
                onlyUnvalidatedByMe = current.onlyUnvalidatedByMe,
                search = current.appliedSearch.takeIf { it.isNotBlank() },
                limit = VademecumValidationRules.PAGE_SIZE,
                offset = offset,
            )

            result.fold(
                onSuccess = { payload ->
                    _uiState.update { prev ->
                        val mergedItems = if (reset) {
                            payload.queue.items.distinctBy { it.id }
                        } else {
                            val seen = prev.items.mapTo(HashSet(prev.items.size)) { it.id }
                            prev.items + payload.queue.items.filter { seen.add(it.id) }
                        }
                        prev.copy(
                            items = mergedItems,
                            totalCount = payload.queue.total,
                            coverage = payload.coverage ?: prev.coverage,
                            isInitialLoading = false,
                            isRefreshing = false,
                            isLoadingMore = false,
                            queueError = if (!payload.queue.callerIsVerifiedDoctor) {
                                VademecumValidationError.DoctorVerificationRequired
                            } else {
                                null
                            },
                            accessVerified = payload.queue.callerIsVerifiedDoctor,
                        )
                    }
                },
                onFailure = { throwable ->
                    val mapped = VademecumValidationRules.mapThrowable(throwable)
                    _uiState.update { prev ->
                        prev.copy(
                            isInitialLoading = false,
                            isRefreshing = false,
                            isLoadingMore = false,
                            queueError = mapped,
                            accessVerified = if (mapped == VademecumValidationError.DoctorVerificationRequired) {
                                false
                            } else {
                                prev.accessVerified
                            },
                        )
                    }
                },
            )
        }
    }

    private fun fetchInteractionDetail(
        interactionId: String,
        keepSubmitError: Boolean = false,
    ) {
        if (!connectivityObserver.isConnected) {
            _uiState.update {
                it.copy(
                    isOffline = true,
                    isLoadingDetail = false,
                    detailError = VademecumValidationError.Offline,
                )
            }
            return
        }

        detailJob?.cancel()
        detailJob = viewModelScope.launch {
            val result = repository.getInteractionConsensus(interactionId)
            result.fold(
                onSuccess = { detail ->
                    _uiState.update { prev ->
                        if (prev.selectedInteractionId != interactionId) return@update prev
                        val existing = detail.myValidation
                        prev.copy(
                            detail = detail,
                            isLoadingDetail = false,
                            detailError = null,
                            selectedVerdict = prev.selectedVerdict ?: existing?.verdict,
                            nuanceComment = if (prev.nuanceComment.isNotEmpty()) {
                                prev.nuanceComment
                            } else {
                                existing?.nuanceComment.orEmpty()
                            },
                            submitError = if (keepSubmitError) prev.submitError else null,
                        )
                    }
                },
                onFailure = { throwable ->
                    val mapped = VademecumValidationRules.mapThrowable(throwable)
                    _uiState.update { prev ->
                        if (prev.selectedInteractionId != interactionId) return@update prev
                        prev.copy(
                            isLoadingDetail = false,
                            detailError = mapped,
                        )
                    }
                },
            )
        }
    }

    private fun loadPublicProfilePreference() {
        viewModelScope.launch {
            repository.getOwnPublicProfilePreference().onSuccess { pref ->
                _uiState.update { it.copy(publicProfilePreference = pref) }
            }
        }
    }

    private fun loadMetricsBestEffort() {
        viewModelScope.launch {
            repository.getValidatorMetrics().onSuccess { metrics ->
                if (metrics != null) {
                    _uiState.update { it.copy(metrics = metrics) }
                }
            }
        }
    }
}
