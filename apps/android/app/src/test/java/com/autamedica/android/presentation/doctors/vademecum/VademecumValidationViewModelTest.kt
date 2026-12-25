package com.autamedica.android.presentation.doctors.vademecum

import com.autamedica.android.domain.model.VademecumConsensusDetail
import com.autamedica.android.domain.model.VademecumConsensusMetrics
import com.autamedica.android.domain.model.VademecumCoverageSummary
import com.autamedica.android.domain.model.VademecumInteractionInfo
import com.autamedica.android.domain.model.VademecumMyValidation
import com.autamedica.android.domain.model.VademecumPublicProfilePreference
import com.autamedica.android.domain.model.VademecumQueueAndCoverage
import com.autamedica.android.domain.model.VademecumQueueItem
import com.autamedica.android.domain.model.VademecumQueuePage
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumTargetType
import com.autamedica.android.domain.model.VademecumUpsertValidationResult
import com.autamedica.android.domain.model.VademecumValidationError
import com.autamedica.android.domain.model.VademecumValidationException
import com.autamedica.android.domain.model.VademecumValidationHistoryEntry
import com.autamedica.android.domain.model.VademecumValidationRules
import com.autamedica.android.domain.model.VademecumValidationStatus
import com.autamedica.android.domain.model.VademecumValidatorMetrics
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.domain.repository.VademecumValidationRepository
import com.autamedica.android.util.ConnectivityObserver
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class VademecumValidationViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var repository: FakeVademecumValidationRepository
    private lateinit var connectivity: FakeConnectivityObserver
    private lateinit var viewModel: VademecumValidationViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        repository = FakeVademecumValidationRepository()
        connectivity = FakeConnectivityObserver(connected = true)
        viewModel = VademecumValidationViewModel(repository, connectivity)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun emptyRealQueueDistinguishesFromFilteredEmptyState() = runTest(testDispatcher) {
        repository.queueItems = emptyList()
        repository.coverage = syntheticCoverage(total = 0, validated = 0)

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.isInitialLoading).isFalse()
        assertThat(state.items).isEmpty()
        assertThat(state.hasActiveFilters).isFalse()
        assertThat(state.queueError).isNull()
    }

    @Test
    fun debouncedSearchSeverityAndOnlyUnvalidatedFiltersCallRpcAndDeduplicatePages() = runTest(testDispatcher) {
        repository.queueItems = listOf(
            syntheticQueueItem(id = "INT-SYNTH-001", severity = VademecumSeverityTier.CONTRAINDICATED),
            syntheticQueueItem(id = "INT-SYNTH-002", severity = VademecumSeverityTier.MODERATE_MONITOR),
        )
        repository.totalOverride = 3

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.items.map { it.id }).containsExactly("INT-SYNTH-001", "INT-SYNTH-002").inOrder()

        // Next page includes a duplicate ID plus a new item -> deduplicated without reordering
        repository.nextPageItems = listOf(
            syntheticQueueItem(id = "INT-SYNTH-002", severity = VademecumSeverityTier.MODERATE_MONITOR),
            syntheticQueueItem(id = "INT-SYNTH-003", severity = VademecumSeverityTier.MINOR),
        )
        viewModel.loadNextPage()
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.items.map { it.id })
            .containsExactly("INT-SYNTH-001", "INT-SYNTH-002", "INT-SYNTH-003")
            .inOrder()

        // Debounced search does not fire before debounce window
        val callsBeforeSearch = repository.queueCalls.size
        viewModel.onSearchQueryChanged("warfarina")
        advanceTimeBy(VademecumValidationRules.SEARCH_DEBOUNCE_MS - 50L)
        assertThat(repository.queueCalls.size).isEqualTo(callsBeforeSearch)

        advanceTimeBy(100L)
        advanceUntilIdle()
        assertThat(repository.queueCalls.last().search).isEqualTo("warfarina")

        // Severity filter + only unvalidated by me
        viewModel.onSeveritySelected(VademecumSeverityTier.CONTRAINDICATED)
        advanceUntilIdle()
        assertThat(repository.queueCalls.last().severity).isEqualTo(VademecumSeverityTier.CONTRAINDICATED)

        viewModel.onToggleOnlyUnvalidatedByMe()
        advanceUntilIdle()
        assertThat(repository.queueCalls.last().onlyUnvalidatedByMe).isTrue()
        assertThat(viewModel.uiState.value.hasActiveFilters).isTrue()

        viewModel.clearFilters()
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.hasActiveFilters).isFalse()
        assertThat(repository.queueCalls.last().search).isNull()
        assertThat(repository.queueCalls.last().severity).isNull()
        assertThat(repository.queueCalls.last().onlyUnvalidatedByMe).isFalse()
    }

    @Test
    fun allThreeExactVerdictsWithNuanceCommentUpdateQueueAndReturnToUpdatedQueue() = runTest(testDispatcher) {
        val item = syntheticQueueItem(id = "INT-SYNTH-100", severity = VademecumSeverityTier.MAJOR_ACTION_REQUIRED)
        repository.queueItems = listOf(item)
        repository.detailById[item.id] = syntheticDetail(item.id)
        var nowMs = 10_000L
        viewModel.clockProvider = { nowMs }

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()

        for (verdict in VademecumVerdict.entries) {
            viewModel.openInteraction(item.id)
            advanceUntilIdle()
            assertThat(viewModel.uiState.value.detail?.interaction?.id).isEqualTo(item.id)

            nowMs += 4_200L
            viewModel.selectVerdict(verdict)
            val comment = "Nota sintética para ${verdict.wireValue}"
            viewModel.onNuanceCommentChanged("  $comment  ")
            viewModel.requestSubmitConfirmation()
            assertThat(viewModel.uiState.value.showConfirmDialog).isTrue()

            viewModel.confirmAndSubmitValidation()
            advanceUntilIdle()

            val lastSubmit = repository.upsertCalls.last()
            assertThat(lastSubmit.verdict).isEqualTo(verdict)
            assertThat(lastSubmit.nuanceComment).isEqualTo(comment)
            assertThat(lastSubmit.reviewDurationMs).isEqualTo(4_200)

            val state = viewModel.uiState.value
            assertThat(state.selectedInteractionId).isNull()
            assertThat(state.saveFeedback).isEqualTo(VademecumSaveFeedback.SAVED)
            assertThat(state.items.first().myValidation?.verdict).isEqualTo(verdict)
            assertThat(state.items.first().totalValidations).isAtLeast(1)
        }
    }

    @Test
    fun doubleTapSubmitIsLockedWhileRequestIsInFlight() = runTest(testDispatcher) {
        val item = syntheticQueueItem(id = "INT-SYNTH-200", severity = VademecumSeverityTier.CONTRAINDICATED)
        repository.queueItems = listOf(item)
        repository.detailById[item.id] = syntheticDetail(item.id)
        val pendingSubmit = CompletableDeferred<Result<VademecumUpsertValidationResult>>()
        repository.deferredUpsert = pendingSubmit

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()
        viewModel.openInteraction(item.id)
        advanceUntilIdle()

        viewModel.selectVerdict(VademecumVerdict.CORRECT)
        viewModel.requestSubmitConfirmation()
        viewModel.confirmAndSubmitValidation()
        // Second tap while in flight must be ignored
        viewModel.confirmAndSubmitValidation()
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.isSubmitting).isTrue()
        assertThat(repository.upsertCalls).hasSize(1)

        pendingSubmit.complete(
            Result.success(
                VademecumUpsertValidationResult(
                    validation = VademecumMyValidation(
                        id = "val-synth-1",
                        verdict = VademecumVerdict.CORRECT,
                        revisionNumber = 1,
                    ),
                    consensus = VademecumConsensusMetrics(totalValidations = 1, correctCount = 1),
                    abuseFlagged = false,
                ),
            ),
        )
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.isSubmitting).isFalse()
        assertThat(repository.upsertCalls).hasSize(1)
        assertThat(viewModel.uiState.value.selectedInteractionId).isNull()
    }

    @Test
    fun nuanceCommentOver2000CharsBlocksSubmission() = runTest(testDispatcher) {
        val item = syntheticQueueItem(id = "INT-SYNTH-300", severity = VademecumSeverityTier.MINOR)
        repository.queueItems = listOf(item)
        repository.detailById[item.id] = syntheticDetail(item.id)

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()
        viewModel.openInteraction(item.id)
        advanceUntilIdle()

        viewModel.selectVerdict(VademecumVerdict.CORRECT_WITH_NUANCE)
        viewModel.onNuanceCommentChanged("a".repeat(VademecumValidationRules.MAX_NUANCE_LENGTH + 1))

        assertThat(viewModel.uiState.value.nuanceError).isEqualTo(VademecumValidationError.NuanceCommentTooLong)
        assertThat(viewModel.uiState.value.canRequestSubmit).isFalse()

        viewModel.requestSubmitConfirmation()
        assertThat(viewModel.uiState.value.showConfirmDialog).isFalse()
        assertThat(repository.upsertCalls).isEmpty()
    }

    @Test
    fun offlineBlocksQueueAndSubmitAndRecoversWhenBackOnline() = runTest(testDispatcher) {
        connectivity.setConnected(false)
        val offlineVm = VademecumValidationViewModel(repository, connectivity)
        offlineVm.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()

        assertThat(offlineVm.uiState.value.isOffline).isTrue()
        assertThat(offlineVm.uiState.value.queueError).isEqualTo(VademecumValidationError.Offline)
        assertThat(repository.queueCalls).isEmpty()

        // Coming back online automatically recovers the empty queue
        repository.queueItems = listOf(syntheticQueueItem(id = "INT-SYNTH-400", severity = VademecumSeverityTier.MINOR))
        connectivity.setConnected(true)
        advanceUntilIdle()

        assertThat(offlineVm.uiState.value.isOffline).isFalse()
        assertThat(offlineVm.uiState.value.queueError).isNull()
        assertThat(offlineVm.uiState.value.items).hasSize(1)
    }

    @Test
    fun unverifiedDoctorReceivesClearVerificationGateWithoutCallingQueueRpc() = runTest(testDispatcher) {
        viewModel.onAccessEvaluated(canPractice = false)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.accessVerified).isFalse()
        assertThat(state.queueError).isEqualTo(VademecumValidationError.DoctorVerificationRequired)
        assertThat(repository.queueCalls).isEmpty()
    }

    @Test
    fun explicitPublicProfileOptOutIsPreservedAndNeverOverwritten() = runTest(testDispatcher) {
        val item = syntheticQueueItem(id = "INT-SYNTH-500", severity = VademecumSeverityTier.MODERATE_MONITOR)
        repository.queueItems = listOf(item)
        repository.detailById[item.id] = syntheticDetail(item.id)
        repository.publicProfilePreference = VademecumPublicProfilePreference(
            publicProfileEnabled = false,
            hasExplicitOptOut = true,
            isKnown = true,
        )

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.publicProfilePreference.hasExplicitOptOut).isTrue()
        assertThat(viewModel.uiState.value.publicProfilePreference.willAutoEnableOnFirstValidation).isFalse()

        viewModel.openInteraction(item.id)
        advanceUntilIdle()
        viewModel.selectVerdict(VademecumVerdict.CORRECT)
        viewModel.requestSubmitConfirmation()
        viewModel.confirmAndSubmitValidation()
        advanceUntilIdle()

        // Explicit opt-out MUST remain false and intact after saving a validation
        assertThat(viewModel.uiState.value.publicProfilePreference.publicProfileEnabled).isFalse()
        assertThat(viewModel.uiState.value.publicProfilePreference.hasExplicitOptOut).isTrue()
    }

    @Test
    fun concurrentConflictRefreshesDetailAndShowsActionableConflictError() = runTest(testDispatcher) {
        val item = syntheticQueueItem(id = "INT-SYNTH-600", severity = VademecumSeverityTier.CONTRAINDICATED)
        repository.queueItems = listOf(item)
        repository.detailById[item.id] = syntheticDetail(item.id)
        repository.upsertFailure = VademecumValidationException(VademecumValidationError.ValidationConflict)

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()
        viewModel.openInteraction(item.id)
        advanceUntilIdle()

        viewModel.selectVerdict(VademecumVerdict.INCORRECT)
        viewModel.requestSubmitConfirmation()
        viewModel.confirmAndSubmitValidation()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.submitError).isEqualTo(VademecumValidationError.ValidationConflict)
        assertThat(state.selectedInteractionId).isEqualTo(item.id)
        assertThat(repository.detailCallCount).isAtLeast(2)
    }

    @Test
    fun sessionExpiredReturnsActionableSessionError() = runTest(testDispatcher) {
        repository.queueFailure = VademecumValidationException(VademecumValidationError.SessionExpired)

        viewModel.onAccessEvaluated(canPractice = true)
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.queueError).isEqualTo(VademecumValidationError.SessionExpired)
    }

    // ── Synthetic Fakes (zero real IDs, zero PII) ────────────────────────────

    private data class QueueCall(
        val severity: VademecumSeverityTier?,
        val targetType: VademecumTargetType?,
        val onlyUnvalidatedByMe: Boolean,
        val search: String?,
        val limit: Int,
        val offset: Int,
    )

    private data class UpsertCall(
        val interactionId: String,
        val verdict: VademecumVerdict,
        val nuanceComment: String?,
        val reviewDurationMs: Int?,
    )

    private class FakeConnectivityObserver(connected: Boolean) : ConnectivityObserver {
        private val _status = MutableStateFlow(
            if (connected) ConnectivityObserver.Status.Available else ConnectivityObserver.Status.Unavailable,
        )
        override val status: Flow<ConnectivityObserver.Status> = _status
        override val isConnected: Boolean
            get() = _status.value == ConnectivityObserver.Status.Available

        fun setConnected(connected: Boolean) {
            _status.value = if (connected) {
                ConnectivityObserver.Status.Available
            } else {
                ConnectivityObserver.Status.Lost
            }
        }
    }

    private class FakeVademecumValidationRepository : VademecumValidationRepository {
        var queueItems: List<VademecumQueueItem> = emptyList()
        var nextPageItems: List<VademecumQueueItem> = emptyList()
        var totalOverride: Int? = null
        var coverage: VademecumCoverageSummary? = syntheticCoverage(total = 10, validated = 4)
        var queueFailure: Throwable? = null
        var upsertFailure: Throwable? = null
        var deferredUpsert: CompletableDeferred<Result<VademecumUpsertValidationResult>>? = null
        var publicProfilePreference = VademecumPublicProfilePreference(
            publicProfileEnabled = false,
            hasExplicitOptOut = false,
            isKnown = true,
        )
        val detailById = mutableMapOf<String, VademecumConsensusDetail>()
        val queueCalls = mutableListOf<QueueCall>()
        val upsertCalls = mutableListOf<UpsertCall>()
        var detailCallCount = 0

        override suspend fun getQueueAndCoverage(
            severity: VademecumSeverityTier?,
            targetType: VademecumTargetType?,
            onlyUnvalidatedByMe: Boolean,
            search: String?,
            limit: Int,
            offset: Int,
        ): Result<VademecumQueueAndCoverage> {
            queueCalls.add(QueueCall(severity, targetType, onlyUnvalidatedByMe, search, limit, offset))
            queueFailure?.let { return Result.failure(it) }
            val pageItems = if (offset == 0) queueItems else nextPageItems
            return Result.success(
                VademecumQueueAndCoverage(
                    queue = VademecumQueuePage(
                        items = pageItems,
                        total = totalOverride ?: queueItems.size,
                        limit = limit,
                        offset = offset,
                        callerIsVerifiedDoctor = true,
                    ),
                    coverage = coverage,
                ),
            )
        }

        override suspend fun getInteractionConsensus(interactionId: String): Result<VademecumConsensusDetail> {
            detailCallCount += 1
            val detail = detailById[interactionId]
                ?: return Result.failure(VademecumValidationException(VademecumValidationError.InteractionNotFound))
            return Result.success(detail)
        }

        override suspend fun upsertValidation(
            interactionId: String,
            verdict: VademecumVerdict,
            nuanceComment: String?,
            reviewDurationMs: Int?,
        ): Result<VademecumUpsertValidationResult> {
            upsertCalls.add(UpsertCall(interactionId, verdict, nuanceComment, reviewDurationMs))
            deferredUpsert?.let { return it.await() }
            upsertFailure?.let { return Result.failure(it) }
            val validation = VademecumMyValidation(
                id = "val-$interactionId",
                verdict = verdict,
                nuanceComment = nuanceComment,
                status = VademecumValidationStatus.ACTIVE,
                revisionNumber = 1,
                updatedAt = "2026-12-25T18:00:00Z",
            )
            val consensus = VademecumConsensusMetrics(
                totalValidations = 1,
                correctCount = if (verdict == VademecumVerdict.CORRECT) 1 else 0,
                correctWithNuanceCount = if (verdict == VademecumVerdict.CORRECT_WITH_NUANCE) 1 else 0,
                incorrectCount = if (verdict == VademecumVerdict.INCORRECT) 1 else 0,
            )
            queueItems = queueItems.map { item ->
                if (item.id == interactionId) {
                    item.copy(
                        totalValidations = consensus.totalValidations,
                        correctCount = consensus.correctCount,
                        correctWithNuanceCount = consensus.correctWithNuanceCount,
                        incorrectCount = consensus.incorrectCount,
                        myValidation = validation,
                    )
                } else {
                    item
                }
            }
            return Result.success(
                VademecumUpsertValidationResult(
                    validation = validation,
                    consensus = consensus,
                    abuseFlagged = false,
                ),
            )
        }

        override suspend fun getValidatorMetrics(): Result<VademecumValidatorMetrics?> =
            Result.success(VademecumValidatorMetrics(myActiveValidationsCount = 2))

        override suspend fun getOwnPublicProfilePreference(): Result<VademecumPublicProfilePreference> =
            Result.success(publicProfilePreference)
    }

    companion object {
        private fun syntheticCoverage(total: Int, validated: Int) = VademecumCoverageSummary(
            totalPublishedInteractions = total,
            validatedInteractionsCount = validated,
            interactionsWithDisagreementCount = 1,
            totalActiveValidations = validated * 2,
            activeValidatorsCount = 3,
        )

        private fun syntheticQueueItem(
            id: String,
            severity: VademecumSeverityTier,
        ) = VademecumQueueItem(
            id = id,
            sourceChapterId = "CH-SYNTH",
            sourcePages = "p. 10-11",
            drugAId = "DRG-SYNTH-A",
            drugANameEs = "Warfarina",
            drugAPriority = "P1",
            targetType = VademecumTargetType.DRUG,
            targetDrugId = "DRG-SYNTH-B",
            targetDrugNameEs = "Fluconazol",
            interactionType = "pharmacokinetic",
            severityTier = severity,
            clinicalConsequence = "Incremento de exposición anticoagulante.",
            actionNow = "Controlar RIN y ajustar dosis.",
            bibliographicRef = "Goodman & Gilman 14e",
        )

        private fun syntheticDetail(id: String) = VademecumConsensusDetail(
            interaction = VademecumInteractionInfo(
                id = id,
                sourceChapterId = "CH-SYNTH",
                sourcePages = "p. 10-11",
                sourceSection = "Anticoagulantes",
                drugAId = "DRG-SYNTH-A",
                drugANameEs = "Warfarina",
                drugAMonographStatus = "validated_monograph",
                drugAPriority = "P1",
                targetType = VademecumTargetType.DRUG,
                targetDrugId = "DRG-SYNTH-B",
                targetDrugNameEs = "Fluconazol",
                interactionType = "pharmacokinetic",
                severityTier = VademecumSeverityTier.MAJOR_ACTION_REQUIRED,
                clinicalConsequence = "Incremento de exposición anticoagulante.",
                onsetWindow = "24-72 h",
                actionNow = "Controlar RIN y ajustar dosis.",
                monitoringRequired = "RIN seriado",
                patientRiskModifiers = listOf("Insuficiencia renal", "Edad avanzada"),
                mechanism = "Inhibición CYP2C9",
                aucrOrMagnitude = "2.1x",
                evidenceLevel = "A",
                bibliographicRef = "Goodman & Gilman 14e",
            ),
            consensus = VademecumConsensusMetrics(totalValidations = 0),
            myValidation = null,
            allPeerValidations = emptyList(),
            history = listOf(
                VademecumValidationHistoryEntry(
                    id = "hist-synth-1",
                    action = "created",
                    newVerdict = VademecumVerdict.CORRECT,
                    revisionNumber = 1,
                    createdAt = "2026-12-25T17:00:00Z",
                ),
            ),
        )
    }
}
