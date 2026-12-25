package com.autamedica.android.presentation.doctors.vademecum

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.ReportProblem
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.VademecumConsensusDetail
import com.autamedica.android.domain.model.VademecumCoverageSummary
import com.autamedica.android.domain.model.VademecumPublicProfilePreference
import com.autamedica.android.domain.model.VademecumQueueItem
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumTargetType
import com.autamedica.android.domain.model.VademecumValidationError
import com.autamedica.android.domain.model.VademecumValidationRules
import com.autamedica.android.domain.model.VademecumValidationStatus
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuFilterBar
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.common.AuTextField
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.common.SeverityBadge
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VademecumValidationScreen(
    canPractice: Boolean,
    onBack: () -> Unit,
    onOpenVerification: () -> Unit,
    onSessionExpired: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: VademecumValidationViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(canPractice) {
        viewModel.onAccessEvaluated(canPractice)
    }

    val showingDetail = uiState.selectedInteractionId != null
    BackHandler(enabled = showingDetail) {
        viewModel.closeDetail()
    }

    if (uiState.showConfirmDialog && uiState.selectedVerdict != null) {
        val verdictLabel = verdictLabel(uiState.selectedVerdict!!)
        AuDialog(
            onDismissRequest = viewModel::dismissConfirmDialog,
            containerColor = AutamedicaTokens.Colors.Surface,
            shape = AutamedicaTokens.Shapes.Dialog,
            title = {
                Text(
                    text = stringResource(R.string.vademecum_validator_confirm_title),
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_confirm_body, verdictLabel),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    if (uiState.detail?.myValidation == null) {
                        PublicProfileNoticeText(
                            preference = uiState.publicProfilePreference,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }
            },
            confirmButton = {
                AuButton(
                    text = stringResource(R.string.vademecum_validator_confirm_cta),
                    onClick = viewModel::confirmAndSubmitValidation,
                    variant = AuButtonVariant.SKY_ACTION,
                    shape = AutamedicaTokens.Shapes.Pill,
                )
            },
            dismissButton = {
                TextButton(
                    onClick = viewModel::dismissConfirmDialog,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_confirm_cancel),
                        style = AutamedicaTokens.Typography.LabelButton,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            },
        )
    }

    Scaffold(
        topBar = {
            AuTopAppBar(
                title = if (showingDetail) {
                    stringResource(R.string.vademecum_validator_detail_title)
                } else {
                    stringResource(R.string.vademecum_validator_screen_title)
                },
                onBack = {
                    if (showingDetail) viewModel.closeDetail() else onBack()
                },
                backContentDescription = stringResource(R.string.vademecum_validator_back_cd),
                extraActions = if (!showingDetail && uiState.accessVerified) {
                    {
                        IconButton(
                            onClick = viewModel::refreshQueue,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = stringResource(R.string.vademecum_validator_refresh_cd),
                                tint = AutamedicaTokens.Colors.SkyAction,
                            )
                        }
                    }
                } else {
                    null
                },
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            if (showingDetail) {
                VademecumDetailContent(
                    uiState = uiState,
                    onRetry = viewModel::retryDetail,
                    onSelectVerdict = viewModel::selectVerdict,
                    onNuanceChange = viewModel::onNuanceCommentChanged,
                    onRequestSubmit = viewModel::requestSubmitConfirmation,
                    onOpenVerification = onOpenVerification,
                    onSessionExpired = onSessionExpired,
                )
            } else {
                VademecumQueueContent(
                    uiState = uiState,
                    onSearchChange = viewModel::onSearchQueryChanged,
                    onSelectSeverity = viewModel::onSeveritySelected,
                    onToggleUnvalidated = viewModel::onToggleOnlyUnvalidatedByMe,
                    onClearFilters = viewModel::clearFilters,
                    onRefresh = viewModel::refreshQueue,
                    onRetry = viewModel::retryQueue,
                    onLoadMore = viewModel::loadNextPage,
                    onOpenInteraction = viewModel::openInteraction,
                    onDismissFeedback = viewModel::dismissSaveFeedback,
                    onOpenVerification = onOpenVerification,
                    onSessionExpired = onSessionExpired,
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VademecumQueueContent(
    uiState: VademecumValidationUiState,
    onSearchChange: (String) -> Unit,
    onSelectSeverity: (VademecumSeverityTier?) -> Unit,
    onToggleUnvalidated: () -> Unit,
    onClearFilters: () -> Unit,
    onRefresh: () -> Unit,
    onRetry: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenInteraction: (String) -> Unit,
    onDismissFeedback: () -> Unit,
    onOpenVerification: () -> Unit,
    onSessionExpired: () -> Unit,
) {
    if (uiState.queueError == VademecumValidationError.DoctorVerificationRequired || !uiState.accessVerified) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(AutamedicaTokens.Spacing.Md),
            contentAlignment = Alignment.TopCenter,
        ) {
            ActionableStateCard(
                icon = Icons.Rounded.VerifiedUser,
                iconContainer = AutamedicaTokens.Colors.OrdersSurface,
                iconTint = AutamedicaTokens.Colors.OrdersVivid,
                title = stringResource(R.string.vademecum_validator_unverified_title),
                body = stringResource(R.string.vademecum_validator_unverified_body),
                ctaLabel = stringResource(R.string.vademecum_validator_unverified_cta),
                ctaVariant = AuButtonVariant.SKY_ACTION,
                onCta = onOpenVerification,
            )
        }
        return
    }

    if (uiState.queueError == VademecumValidationError.SessionExpired) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(AutamedicaTokens.Spacing.Md),
            contentAlignment = Alignment.TopCenter,
        ) {
            ActionableStateCard(
                icon = Icons.Rounded.Lock,
                iconContainer = AutamedicaTokens.Colors.DangerTint,
                iconTint = AutamedicaTokens.Colors.DangerText,
                title = stringResource(R.string.vademecum_validator_session_expired_title),
                body = stringResource(R.string.vademecum_validator_session_expired_body),
                ctaLabel = stringResource(R.string.vademecum_validator_session_expired_cta),
                ctaVariant = AuButtonVariant.SKY_ACTION,
                onCta = onSessionExpired,
            )
        }
        return
    }

    val listState = rememberLazyListState()
    val shouldLoadMore by remember(uiState.canLoadMore, uiState.items.size) {
        derivedStateOf {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1
            val totalItems = listState.layoutInfo.totalItemsCount
            uiState.canLoadMore && totalItems > 0 && lastVisible >= totalItems - 3
        }
    }

    LaunchedEffect(shouldLoadMore) {
        if (shouldLoadMore) {
            onLoadMore()
        }
    }

    PullToRefreshBox(
        isRefreshing = uiState.isRefreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            state = listState,
            contentPadding = PaddingValues(
                horizontal = AutamedicaTokens.Spacing.Md,
                vertical = AutamedicaTokens.Spacing.Sm,
            ),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            modifier = Modifier.fillMaxSize(),
        ) {
            if (uiState.isOffline) {
                item(key = "offline_banner") {
                    OfflineNoticeBanner(onRetry = onRetry)
                }
            }

            uiState.saveFeedback?.let { feedback ->
                item(key = "save_feedback") {
                    SaveFeedbackBanner(
                        feedback = feedback,
                        onDismiss = onDismissFeedback,
                    )
                }
            }

            uiState.coverage?.let { coverage ->
                item(key = "coverage_strip") {
                    CoverageSummaryStrip(coverage = coverage)
                }
            }

            item(key = "search_field") {
                AuSearchField(
                    query = uiState.searchQuery,
                    onQueryChange = onSearchChange,
                    placeholder = stringResource(R.string.vademecum_validator_search_placeholder),
                    searchContentDescription = stringResource(R.string.vademecum_validator_search_cd),
                    clearContentDescription = stringResource(R.string.vademecum_validator_clear_search_cd),
                )
            }

            item(key = "filters_bar") {
                val selectedCd = stringResource(R.string.vademecum_validator_filter_selected_cd)
                val unselectedCd = stringResource(R.string.vademecum_validator_filter_unselected_cd)
                AuFilterBar {
                    AuFilterChip(
                        label = stringResource(R.string.vademecum_validator_filter_unvalidated),
                        selected = uiState.onlyUnvalidatedByMe,
                        onClick = onToggleUnvalidated,
                        selectedContainerColor = AutamedicaTokens.Colors.OrdersSurface,
                        selectedContentColor = AutamedicaTokens.Colors.OrdersText,
                        selectedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                        selectedStateDescription = selectedCd,
                        unselectedStateDescription = unselectedCd,
                    )
                    AuFilterChip(
                        label = stringResource(R.string.vademecum_validator_filter_all),
                        selected = uiState.selectedSeverity == null,
                        onClick = { onSelectSeverity(null) },
                        selectedStateDescription = selectedCd,
                        unselectedStateDescription = unselectedCd,
                    )
                    AuFilterChip(
                        label = stringResource(R.string.vademecum_severity_contraindicated),
                        selected = uiState.selectedSeverity == VademecumSeverityTier.CONTRAINDICATED,
                        onClick = { onSelectSeverity(VademecumSeverityTier.CONTRAINDICATED) },
                        selectedContainerColor = AutamedicaTokens.Colors.DangerTint,
                        selectedContentColor = AutamedicaTokens.Colors.DangerText,
                        selectedBorderColor = AutamedicaTokens.Colors.DangerVivid,
                        selectedStateDescription = selectedCd,
                        unselectedStateDescription = unselectedCd,
                    )
                    AuFilterChip(
                        label = stringResource(R.string.vademecum_severity_major),
                        selected = uiState.selectedSeverity == VademecumSeverityTier.MAJOR_ACTION_REQUIRED,
                        onClick = { onSelectSeverity(VademecumSeverityTier.MAJOR_ACTION_REQUIRED) },
                        selectedContainerColor = AutamedicaTokens.Colors.DangerTint,
                        selectedContentColor = AutamedicaTokens.Colors.DangerText,
                        selectedBorderColor = AutamedicaTokens.Colors.DangerVivid,
                        selectedStateDescription = selectedCd,
                        unselectedStateDescription = unselectedCd,
                    )
                    AuFilterChip(
                        label = stringResource(R.string.vademecum_severity_moderate),
                        selected = uiState.selectedSeverity == VademecumSeverityTier.MODERATE_MONITOR,
                        onClick = { onSelectSeverity(VademecumSeverityTier.MODERATE_MONITOR) },
                        selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                        selectedContentColor = AutamedicaTokens.Colors.RxText,
                        selectedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        selectedStateDescription = selectedCd,
                        unselectedStateDescription = unselectedCd,
                    )
                    AuFilterChip(
                        label = stringResource(R.string.vademecum_severity_minor),
                        selected = uiState.selectedSeverity == VademecumSeverityTier.MINOR,
                        onClick = { onSelectSeverity(VademecumSeverityTier.MINOR) },
                        selectedContainerColor = AutamedicaTokens.Colors.SurfaceMuted,
                        selectedContentColor = AutamedicaTokens.Colors.TextPrimary,
                        selectedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
                        selectedStateDescription = selectedCd,
                        unselectedStateDescription = unselectedCd,
                    )
                }
            }

            when {
                uiState.isInitialLoading -> {
                    items(count = 4, key = { idx -> "skeleton_$idx" }) {
                        QueueSkeletonCard()
                    }
                }

                uiState.queueError != null && uiState.items.isEmpty() -> {
                    item(key = "queue_error") {
                        QueueErrorCard(
                            error = uiState.queueError,
                            onRetry = onRetry,
                            onOpenVerification = onOpenVerification,
                            onSessionExpired = onSessionExpired,
                        )
                    }
                }

                uiState.items.isEmpty() -> {
                    item(key = "queue_empty") {
                        if (uiState.hasActiveFilters) {
                            ActionableStateCard(
                                icon = Icons.Outlined.Info,
                                iconContainer = AutamedicaTokens.Colors.SurfaceSubtle,
                                iconTint = AutamedicaTokens.Colors.TextSecondary,
                                title = stringResource(R.string.vademecum_validator_empty_filtered_title),
                                body = stringResource(R.string.vademecum_validator_empty_filtered_body),
                                ctaLabel = stringResource(R.string.vademecum_validator_clear_filters),
                                ctaVariant = AuButtonVariant.SECONDARY,
                                onCta = onClearFilters,
                            )
                        } else {
                            ActionableStateCard(
                                icon = Icons.Rounded.CheckCircle,
                                iconContainer = AutamedicaTokens.Colors.CertificateTint,
                                iconTint = AutamedicaTokens.Colors.CertificateText,
                                title = stringResource(R.string.vademecum_validator_empty_real_title),
                                body = stringResource(R.string.vademecum_validator_empty_real_body),
                                ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
                                ctaVariant = AuButtonVariant.SECONDARY,
                                onCta = onRefresh,
                            )
                        }
                    }
                }

                else -> {
                    item(key = "showing_count") {
                        Text(
                            text = stringResource(
                                R.string.vademecum_validator_showing_count,
                                uiState.items.size,
                                uiState.totalCount.coerceAtLeast(uiState.items.size),
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }

                    items(items = uiState.items, key = { it.id }) { item ->
                        QueueInteractionCard(
                            item = item,
                            onClick = { onOpenInteraction(item.id) },
                        )
                    }

                    if (uiState.queueError != null) {
                        item(key = "inline_queue_error") {
                            QueueErrorCard(
                                error = uiState.queueError,
                                onRetry = onRetry,
                                onOpenVerification = onOpenVerification,
                                onSessionExpired = onSessionExpired,
                            )
                        }
                    }

                    if (uiState.canLoadMore || uiState.isLoadingMore) {
                        item(key = "load_more") {
                            AuButton(
                                text = if (uiState.isLoadingMore) {
                                    stringResource(R.string.vademecum_validator_loading_more)
                                } else {
                                    stringResource(R.string.vademecum_validator_load_more)
                                },
                                onClick = onLoadMore,
                                variant = AuButtonVariant.SECONDARY,
                                isLoading = uiState.isLoadingMore,
                                shape = AutamedicaTokens.Shapes.Pill,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    item(key = "bottom_spacer") {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
                    }
                }
            }
        }
    }
}

@Composable
private fun CoverageSummaryStrip(coverage: VademecumCoverageSummary) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        CoverageMetricTile(
            value = "${coverage.validatedInteractionsCount}/${coverage.totalPublishedInteractions}",
            label = stringResource(R.string.vademecum_validator_coverage_validated),
            accentBg = AutamedicaTokens.Colors.CertificateTint,
            accentText = AutamedicaTokens.Colors.CertificateText,
            modifier = Modifier.weight(1f),
        )
        CoverageMetricTile(
            value = coverage.unvalidatedInteractionsCount.toString(),
            label = stringResource(R.string.vademecum_validator_coverage_pending),
            accentBg = AutamedicaTokens.Colors.OrdersSurface,
            accentText = AutamedicaTokens.Colors.OrdersText,
            modifier = Modifier.weight(1f),
        )
        CoverageMetricTile(
            value = coverage.activeValidatorsCount.toString(),
            label = stringResource(R.string.vademecum_validator_coverage_validators),
            accentBg = AutamedicaTokens.Colors.RxSurface,
            accentText = AutamedicaTokens.Colors.RxText,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun CoverageMetricTile(
    value: String,
    label: String,
    accentBg: Color,
    accentText: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = AutamedicaTokens.Shapes.Card,
        color = accentBg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Xs,
            ),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = value,
                style = AutamedicaTokens.Typography.Section,
                color = accentText,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Badge,
                color = AutamedicaTokens.Colors.TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun QueueInteractionCard(
    item: VademecumQueueItem,
    onClick: () -> Unit,
) {
    val targetLabel = formatTargetDisplay(
        targetType = item.targetType,
        targetDrugName = item.targetDrugNameEs,
        targetDrugId = item.targetDrugId,
        targetFamilyName = item.targetFamilyNameEs,
        targetFamilyId = item.targetFamilyId,
    )
    val pairTitle = "${item.drugANameEs} ↔ $targetLabel"

    AuCard(
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
        onClick = onClick,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SeverityTierBadge(tier = item.severityTier)
                if (item.myValidation != null) {
                    SeverityBadge(
                        label = stringResource(R.string.vademecum_validator_validated_by_me),
                        level = SeverityBadgeLevel.SAFE,
                        icon = Icons.Rounded.CheckCircle,
                    )
                }
            }

            Text(
                text = pairTitle,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            if (item.clinicalConsequence.isNotBlank()) {
                Text(
                    text = item.clinicalConsequence,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.vademecum_validator_validations_count, item.totalValidations),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = stringResource(
                        R.string.vademecum_validator_consensus_breakdown,
                        item.correctCount,
                        item.correctWithNuanceCount,
                        item.incorrectCount,
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun VademecumDetailContent(
    uiState: VademecumValidationUiState,
    onRetry: () -> Unit,
    onSelectVerdict: (VademecumVerdict) -> Unit,
    onNuanceChange: (String) -> Unit,
    onRequestSubmit: () -> Unit,
    onOpenVerification: () -> Unit,
    onSessionExpired: () -> Unit,
) {
    when {
        uiState.isLoadingDetail -> {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(AutamedicaTokens.Spacing.Md),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                QueueSkeletonCard()
                QueueSkeletonCard()
            }
        }

        uiState.detailError != null -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(AutamedicaTokens.Spacing.Md),
                contentAlignment = Alignment.TopCenter,
            ) {
                QueueErrorCard(
                    error = uiState.detailError,
                    onRetry = onRetry,
                    onOpenVerification = onOpenVerification,
                    onSessionExpired = onSessionExpired,
                )
            }
        }

        uiState.detail != null -> {
            VademecumDetailBody(
                detail = uiState.detail,
                uiState = uiState,
                onSelectVerdict = onSelectVerdict,
                onNuanceChange = onNuanceChange,
                onRequestSubmit = onRequestSubmit,
                onRetry = onRetry,
                onOpenVerification = onOpenVerification,
                onSessionExpired = onSessionExpired,
            )
        }
    }
}

@Composable
private fun VademecumDetailBody(
    detail: VademecumConsensusDetail,
    uiState: VademecumValidationUiState,
    onSelectVerdict: (VademecumVerdict) -> Unit,
    onNuanceChange: (String) -> Unit,
    onRequestSubmit: () -> Unit,
    onRetry: () -> Unit,
    onOpenVerification: () -> Unit,
    onSessionExpired: () -> Unit,
) {
    val info = detail.interaction
    val targetLabel = formatTargetDisplay(
        targetType = info.targetType,
        targetDrugName = info.targetDrugNameEs,
        targetDrugId = info.targetDrugId,
        targetFamilyName = info.targetFamilyNameEs,
        targetFamilyId = info.targetFamilyId,
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        if (uiState.isOffline) {
            OfflineNoticeBanner(onRetry = onRetry)
        }

        // 1. Header & clinical sheet
        AuCard(tone = AuCardTone.ELEVATED) {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SeverityTierBadge(tier = info.severityTier)
                    SeverityBadge(
                        label = if (info.targetType == VademecumTargetType.FAMILY) {
                            stringResource(R.string.vademecum_validator_type_drug_to_family)
                        } else {
                            stringResource(R.string.vademecum_validator_type_drug_to_drug)
                        },
                        level = SeverityBadgeLevel.NEUTRAL,
                        icon = null,
                    )
                }

                Text(
                    text = "${info.drugANameEs} ↔ $targetLabel",
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )

                ClinicalFieldBlock(
                    label = stringResource(R.string.vademecum_validator_consequence_label),
                    value = info.clinicalConsequence,
                )
                ClinicalFieldBlock(
                    label = stringResource(R.string.vademecum_validator_action_now_label),
                    value = info.actionNow,
                )
                ClinicalFieldBlock(
                    label = stringResource(R.string.vademecum_validator_monitoring_label),
                    value = info.monitoringRequired,
                )
                ClinicalFieldBlock(
                    label = stringResource(R.string.vademecum_validator_mechanism_label),
                    value = info.mechanism,
                )
                ClinicalFieldBlock(
                    label = stringResource(R.string.vademecum_validator_onset_label),
                    value = info.onsetWindow,
                )
                if (info.patientRiskModifiers.isNotEmpty()) {
                    ClinicalFieldBlock(
                        label = stringResource(R.string.vademecum_validator_risk_modifiers_label),
                        value = info.patientRiskModifiers.joinToString(" · "),
                    )
                }
                val evidenceText = listOfNotNull(
                    info.evidenceLevel.takeIf { it.isNotBlank() },
                    info.bibliographicRef.takeIf { it.isNotBlank() },
                    listOf(info.sourceChapterId, info.sourcePages).filter { it.isNotBlank() }.joinToString(" · ").takeIf { it.isNotBlank() },
                ).joinToString(" — ")
                ClinicalFieldBlock(
                    label = stringResource(R.string.vademecum_validator_evidence_label),
                    value = evidenceText,
                )
            }
        }

        // 2. Consensus summary
        AuCard(tone = AuCardTone.SUBTLE) {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.vademecum_validator_consensus_title),
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    ConsensusStatChip(
                        label = stringResource(R.string.vademecum_validator_consensus_total),
                        value = detail.consensus.totalValidations,
                        bg = AutamedicaTokens.Colors.Surface,
                        fg = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    ConsensusStatChip(
                        label = stringResource(R.string.vademecum_validator_consensus_correct),
                        value = detail.consensus.correctCount,
                        bg = AutamedicaTokens.Colors.CertificateTint,
                        fg = AutamedicaTokens.Colors.CertificateText,
                        modifier = Modifier.weight(1f),
                    )
                    ConsensusStatChip(
                        label = stringResource(R.string.vademecum_validator_consensus_nuance),
                        value = detail.consensus.correctWithNuanceCount,
                        bg = AutamedicaTokens.Colors.OrdersSurface,
                        fg = AutamedicaTokens.Colors.OrdersText,
                        modifier = Modifier.weight(1f),
                    )
                    ConsensusStatChip(
                        label = stringResource(R.string.vademecum_validator_consensus_incorrect),
                        value = detail.consensus.incorrectCount,
                        bg = AutamedicaTokens.Colors.DangerTint,
                        fg = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        // 3. My previous validation (if present)
        detail.myValidation?.let { mine ->
            AuCard(
                tone = if (mine.status.isLockedForDoctorEdit) AuCardTone.DANGER else AuCardTone.SUCCESS,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_my_previous_title, mine.revisionNumber),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = verdictLabel(mine.verdict),
                        style = AutamedicaTokens.Typography.Body,
                        fontWeight = FontWeight.SemiBold,
                        color = verdictAccentColor(mine.verdict),
                    )
                    mine.nuanceComment?.takeIf { it.isNotBlank() }?.let { comment ->
                        Text(
                            text = comment,
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    if (mine.status.isLockedForDoctorEdit) {
                        Text(
                            text = stringResource(
                                R.string.vademecum_validator_locked_notice,
                                validationStatusLabel(mine.status),
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.DangerText,
                        )
                    }
                }
            }
        }

        // 4. Verdict submission section
        AuCard(tone = AuCardTone.DEFAULT) {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                Text(
                    text = if (detail.myValidation != null) {
                        stringResource(R.string.vademecum_validator_update_title)
                    } else {
                        stringResource(R.string.vademecum_validator_register_title)
                    },
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )

                // Public profile / opt-out transparency notice (#1190)
                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = if (uiState.publicProfilePreference.hasExplicitOptOut) {
                        AutamedicaTokens.Colors.SurfaceSubtle
                    } else {
                        AutamedicaTokens.Colors.RxSurface
                    },
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        if (uiState.publicProfilePreference.hasExplicitOptOut) {
                            AutamedicaTokens.Colors.BorderStrong
                        } else {
                            AutamedicaTokens.Colors.RxBorder
                        },
                    ),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(AutamedicaTokens.Spacing.Sm),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Icon(
                            imageVector = if (uiState.publicProfilePreference.hasExplicitOptOut) {
                                Icons.Rounded.Lock
                            } else {
                                Icons.Rounded.Verified
                            },
                            contentDescription = null,
                            tint = if (uiState.publicProfilePreference.hasExplicitOptOut) {
                                AutamedicaTokens.Colors.TextPrimary
                            } else {
                                AutamedicaTokens.Colors.RxText
                            },
                            modifier = Modifier.size(18.dp),
                        )
                        PublicProfileNoticeText(
                            preference = uiState.publicProfilePreference,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }

                // Exact 3 web verdicts with distinct semantic colors
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .selectableGroup(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    VademecumVerdict.entries.forEach { verdict ->
                        VerdictOptionRow(
                            verdict = verdict,
                            selected = uiState.selectedVerdict == verdict,
                            enabled = !uiState.isSubmitting && !uiState.isDetailLocked,
                            onSelect = { onSelectVerdict(verdict) },
                        )
                    }
                }

                // Optional nuance comment with visible 2000-char counter
                AuTextField(
                    value = uiState.nuanceComment,
                    onValueChange = onNuanceChange,
                    label = stringResource(R.string.vademecum_validator_nuance_label),
                    placeholder = stringResource(R.string.vademecum_validator_nuance_placeholder),
                    helperText = stringResource(
                        R.string.vademecum_validator_nuance_counter,
                        uiState.nuanceComment.trim().length,
                        VademecumValidationRules.MAX_NUANCE_LENGTH,
                    ),
                    errorText = if (uiState.nuanceError == VademecumValidationError.NuanceCommentTooLong) {
                        stringResource(R.string.vademecum_validator_nuance_too_long)
                    } else {
                        null
                    },
                    enabled = !uiState.isSubmitting && !uiState.isDetailLocked,
                    singleLine = false,
                    minLines = 3,
                    maxLines = 6,
                )

                uiState.submitError?.let { err ->
                    QueueErrorCard(
                        error = err,
                        onRetry = onRequestSubmit,
                        onOpenVerification = onOpenVerification,
                        onSessionExpired = onSessionExpired,
                    )
                }

                Text(
                    text = stringResource(R.string.vademecum_validator_immediate_rule),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )

                AuButton(
                    text = if (uiState.isSubmitting) {
                        stringResource(R.string.vademecum_validator_submitting_button)
                    } else {
                        stringResource(R.string.vademecum_validator_submit_button)
                    },
                    onClick = onRequestSubmit,
                    variant = AuButtonVariant.SKY_ACTION,
                    enabled = uiState.canRequestSubmit,
                    isLoading = uiState.isSubmitting,
                    shape = AutamedicaTokens.Shapes.Pill,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        // 5. Peer validations list
        AuCard(tone = AuCardTone.DEFAULT) {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.People,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.OrdersVivid,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.vademecum_validator_peers_title, detail.allPeerValidations.size),
                        style = AutamedicaTokens.Typography.Section,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                }
                if (detail.allPeerValidations.isEmpty()) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_peers_empty),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                } else {
                    detail.allPeerValidations.take(15).forEachIndexed { index, peer ->
                        if (index > 0) {
                            HorizontalDivider(
                                thickness = AutamedicaTokens.Sizing.BorderHairline,
                                color = AutamedicaTokens.Colors.Border,
                            )
                        }
                        Column(
                            modifier = Modifier.padding(vertical = AutamedicaTokens.Spacing.Xxs),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = peer.doctorName.ifBlank {
                                        stringResource(R.string.vademecum_validator_verified_doctor_fallback)
                                    },
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    modifier = Modifier.weight(1f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = verdictLabel(peer.verdict),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = verdictAccentColor(peer.verdict),
                                )
                            }
                            peer.nuanceComment?.takeIf { it.isNotBlank() }?.let { note ->
                                Text(
                                    text = note,
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                )
                            }
                        }
                    }
                }
            }
        }

        // 6. Validation history (if exposed by RPC)
        AuCard(tone = AuCardTone.DEFAULT) {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.History,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.SkyAction,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.vademecum_validator_history_title, detail.history.size),
                        style = AutamedicaTokens.Typography.Section,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                }
                if (detail.history.isEmpty()) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_history_empty),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                } else {
                    detail.history.take(15).forEachIndexed { index, entry ->
                        if (index > 0) {
                            HorizontalDivider(
                                thickness = AutamedicaTokens.Sizing.BorderHairline,
                                color = AutamedicaTokens.Colors.Border,
                            )
                        }
                        val transition = buildString {
                            append(historyActionLabel(entry.action))
                            entry.newVerdict?.let { nextVerdict ->
                                append(" · ")
                                entry.previousVerdict?.let { prevVerdict ->
                                    append(verdictLabel(prevVerdict))
                                    append(" → ")
                                }
                                append(verdictLabel(nextVerdict))
                            }
                            append(" · ")
                            append(stringResource(R.string.vademecum_validator_revision_short, entry.revisionNumber))
                        }
                        Column(
                            modifier = Modifier.padding(vertical = AutamedicaTokens.Spacing.Xxs),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = transition,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            entry.reason?.takeIf { it.isNotBlank() }?.let { reason ->
                                Text(
                                    text = reason,
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
    }
}

@Composable
private fun VerdictOptionRow(
    verdict: VademecumVerdict,
    selected: Boolean,
    enabled: Boolean,
    onSelect: () -> Unit,
) {
    val (icon, surfaceColor, borderColor, inkColor) = when (verdict) {
        VademecumVerdict.CORRECT -> Quad(
            Icons.Rounded.CheckCircle,
            AutamedicaTokens.Colors.CertificateTint,
            AutamedicaTokens.Colors.CertificateVivid,
            AutamedicaTokens.Colors.CertificateText,
        )
        VademecumVerdict.CORRECT_WITH_NUANCE -> Quad(
            Icons.Rounded.EditNote,
            AutamedicaTokens.Colors.OrdersSurface,
            AutamedicaTokens.Colors.OrdersVivid,
            AutamedicaTokens.Colors.OrdersText,
        )
        VademecumVerdict.INCORRECT -> Quad(
            Icons.Rounded.ReportProblem,
            AutamedicaTokens.Colors.DangerTint,
            AutamedicaTokens.Colors.DangerVivid,
            AutamedicaTokens.Colors.DangerText,
        )
    }

    val title = verdictLabel(verdict)
    val description = when (verdict) {
        VademecumVerdict.CORRECT -> stringResource(R.string.vademecum_verdict_correct_desc)
        VademecumVerdict.CORRECT_WITH_NUANCE -> stringResource(R.string.vademecum_verdict_nuance_desc)
        VademecumVerdict.INCORRECT -> stringResource(R.string.vademecum_verdict_incorrect_desc)
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = if (selected) surfaceColor else AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (selected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (selected) borderColor else AutamedicaTokens.Colors.BorderStrong,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
            .clip(AutamedicaTokens.Shapes.Card)
            .selectable(
                selected = selected,
                enabled = enabled,
                role = Role.RadioButton,
                onClick = onSelect,
            ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) inkColor else AutamedicaTokens.Colors.TextMuted,
                modifier = Modifier.size(22.dp),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = if (selected) inkColor else AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = description,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        }
    }
}

private data class Quad(
    val icon: ImageVector,
    val surface: Color,
    val border: Color,
    val ink: Color,
)

@Composable
private fun ClinicalFieldBlock(label: String, value: String) {
    if (value.isBlank()) return
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = label,
            style = AutamedicaTokens.Typography.Caption,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextMuted,
        )
        Text(
            text = value,
            style = AutamedicaTokens.Typography.Body,
            color = AutamedicaTokens.Colors.TextPrimary,
        )
    }
}

@Composable
private fun ConsensusStatChip(
    label: String,
    value: Int,
    bg: Color,
    fg: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = AutamedicaTokens.Shapes.Tag,
        color = bg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = value.toString(),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = fg,
            )
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Badge,
                color = AutamedicaTokens.Colors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun PublicProfileNoticeText(
    preference: VademecumPublicProfilePreference,
    color: Color,
) {
    val textRes = when {
        preference.hasExplicitOptOut -> R.string.vademecum_validator_public_profile_notice_opt_out
        preference.publicProfileEnabled -> R.string.vademecum_validator_public_profile_notice_enabled
        else -> R.string.vademecum_validator_public_profile_notice_default
    }
    Text(
        text = stringResource(textRes),
        style = AutamedicaTokens.Typography.Caption,
        color = color,
    )
}

@Composable
private fun SeverityTierBadge(tier: VademecumSeverityTier) {
    val (labelRes, level, icon) = when (tier) {
        VademecumSeverityTier.CONTRAINDICATED -> Triple(
            R.string.vademecum_severity_contraindicated,
            SeverityBadgeLevel.CONTRAINDICATED,
            Icons.Rounded.Warning,
        )
        VademecumSeverityTier.MAJOR_ACTION_REQUIRED -> Triple(
            R.string.vademecum_severity_major,
            SeverityBadgeLevel.MAJOR,
            Icons.Rounded.ReportProblem,
        )
        VademecumSeverityTier.MODERATE_MONITOR -> Triple(
            R.string.vademecum_severity_moderate,
            SeverityBadgeLevel.INFO,
            Icons.Outlined.Info,
        )
        VademecumSeverityTier.MINOR -> Triple(
            R.string.vademecum_severity_minor,
            SeverityBadgeLevel.NEUTRAL,
            Icons.Outlined.Info,
        )
    }
    SeverityBadge(
        label = stringResource(labelRes),
        level = level,
        icon = icon,
    )
}

@Composable
private fun OfflineNoticeBanner(onRetry: () -> Unit) {
    AuCard(
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        tone = AuCardTone.SUBTLE,
        borderColor = AutamedicaTokens.Colors.WarningBorder,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Sm),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Icon(
                imageVector = Icons.Rounded.CloudOff,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.WarningContent,
                modifier = Modifier.size(20.dp),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.vademecum_validator_offline_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.WarningContent,
                )
                Text(
                    text = stringResource(R.string.vademecum_validator_offline_body),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.WarningSecondaryText,
                )
            }
            TextButton(
                onClick = onRetry,
                modifier = Modifier.minimumInteractiveComponentSize(),
            ) {
                Text(
                    text = stringResource(R.string.vademecum_validator_retry_cta),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.SkyAction,
                )
            }
        }
    }
}

@Composable
private fun SaveFeedbackBanner(
    feedback: VademecumSaveFeedback,
    onDismiss: () -> Unit,
) {
    val message = when (feedback) {
        VademecumSaveFeedback.SAVED -> stringResource(R.string.vademecum_validator_saved_success)
        VademecumSaveFeedback.SAVED_WITH_ABUSE_REVIEW -> stringResource(R.string.vademecum_validator_saved_abuse_notice)
    }
    AuCard(
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        tone = AuCardTone.SUCCESS,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Sm),
        onClick = onDismiss,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.CertificateText,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = message,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.CertificateText,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun QueueErrorCard(
    error: VademecumValidationError,
    onRetry: () -> Unit,
    onOpenVerification: () -> Unit,
    onSessionExpired: () -> Unit,
) {
    when (error) {
        VademecumValidationError.Offline -> ActionableStateCard(
            icon = Icons.Rounded.CloudOff,
            iconContainer = AutamedicaTokens.Colors.SurfaceSubtle,
            iconTint = AutamedicaTokens.Colors.TextPrimary,
            title = stringResource(R.string.vademecum_validator_offline_title),
            body = stringResource(R.string.vademecum_validator_offline_body),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onRetry,
        )
        VademecumValidationError.SessionExpired -> ActionableStateCard(
            icon = Icons.Rounded.Lock,
            iconContainer = AutamedicaTokens.Colors.DangerTint,
            iconTint = AutamedicaTokens.Colors.DangerText,
            title = stringResource(R.string.vademecum_validator_session_expired_title),
            body = stringResource(R.string.vademecum_validator_session_expired_body),
            ctaLabel = stringResource(R.string.vademecum_validator_session_expired_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onSessionExpired,
        )
        VademecumValidationError.DoctorVerificationRequired -> ActionableStateCard(
            icon = Icons.Rounded.VerifiedUser,
            iconContainer = AutamedicaTokens.Colors.OrdersSurface,
            iconTint = AutamedicaTokens.Colors.OrdersVivid,
            title = stringResource(R.string.vademecum_validator_unverified_title),
            body = stringResource(R.string.vademecum_validator_unverified_body),
            ctaLabel = stringResource(R.string.vademecum_validator_unverified_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onOpenVerification,
        )
        VademecumValidationError.ValidationConflict -> ActionableStateCard(
            icon = Icons.Rounded.ErrorOutline,
            iconContainer = AutamedicaTokens.Colors.DangerTint,
            iconTint = AutamedicaTokens.Colors.DangerText,
            title = stringResource(R.string.vademecum_validator_conflict_title),
            body = stringResource(R.string.vademecum_validator_conflict_body),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onRetry,
        )
        VademecumValidationError.ValidationLocked -> ActionableStateCard(
            icon = Icons.Rounded.Lock,
            iconContainer = AutamedicaTokens.Colors.DangerTint,
            iconTint = AutamedicaTokens.Colors.DangerText,
            title = stringResource(R.string.vademecum_validator_conflict_title),
            body = stringResource(
                R.string.vademecum_validator_locked_notice,
                stringResource(R.string.vademecum_status_reverted),
            ),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SECONDARY,
            onCta = onRetry,
        )
        VademecumValidationError.ServiceUnavailable -> ActionableStateCard(
            icon = Icons.Rounded.ErrorOutline,
            iconContainer = AutamedicaTokens.Colors.SurfaceSubtle,
            iconTint = AutamedicaTokens.Colors.TextSecondary,
            title = stringResource(R.string.vademecum_validator_screen_title),
            body = stringResource(R.string.vademecum_validator_service_unavailable_body),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onRetry,
        )
        VademecumValidationError.InteractionNotFound,
        VademecumValidationError.InteractionNotPublished -> ActionableStateCard(
            icon = Icons.Rounded.ErrorOutline,
            iconContainer = AutamedicaTokens.Colors.SurfaceSubtle,
            iconTint = AutamedicaTokens.Colors.TextSecondary,
            title = stringResource(R.string.vademecum_validator_detail_title),
            body = stringResource(R.string.vademecum_validator_not_found_body),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SECONDARY,
            onCta = onRetry,
        )
        VademecumValidationError.Network -> ActionableStateCard(
            icon = Icons.Rounded.CloudOff,
            iconContainer = AutamedicaTokens.Colors.DangerTint,
            iconTint = AutamedicaTokens.Colors.DangerText,
            title = stringResource(R.string.vademecum_validator_offline_title),
            body = stringResource(R.string.vademecum_validator_network_error_body),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onRetry,
        )
        VademecumValidationError.NuanceCommentTooLong -> ActionableStateCard(
            icon = Icons.Rounded.ErrorOutline,
            iconContainer = AutamedicaTokens.Colors.DangerTint,
            iconTint = AutamedicaTokens.Colors.DangerText,
            title = stringResource(R.string.vademecum_validator_nuance_label),
            body = stringResource(R.string.vademecum_validator_nuance_too_long),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SECONDARY,
            onCta = onRetry,
        )
        VademecumValidationError.Unexpected -> ActionableStateCard(
            icon = Icons.Rounded.ErrorOutline,
            iconContainer = AutamedicaTokens.Colors.DangerTint,
            iconTint = AutamedicaTokens.Colors.DangerText,
            title = stringResource(R.string.vademecum_validator_screen_title),
            body = stringResource(R.string.vademecum_validator_unexpected_error_body),
            ctaLabel = stringResource(R.string.vademecum_validator_retry_cta),
            ctaVariant = AuButtonVariant.SKY_ACTION,
            onCta = onRetry,
        )
    }
}

@Composable
private fun ActionableStateCard(
    icon: ImageVector,
    iconContainer: Color,
    iconTint: Color,
    title: String,
    body: String,
    ctaLabel: String,
    ctaVariant: AuButtonVariant,
    onCta: () -> Unit,
) {
    AuCard(
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        tone = AuCardTone.DEFAULT,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(iconContainer),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = iconTint,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.weight(1f),
                )
            }
            Text(
                text = body,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
            AuButton(
                text = ctaLabel,
                onClick = onCta,
                variant = ctaVariant,
                shape = AutamedicaTokens.Shapes.Pill,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun QueueSkeletonCard() {
    AuCard(tone = AuCardTone.SUBTLE) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.35f)
                    .height(20.dp)
                    .clip(AutamedicaTokens.Shapes.Pill)
                    .background(AutamedicaTokens.Colors.SurfaceMuted),
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.85f)
                    .height(18.dp)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .background(AutamedicaTokens.Colors.SurfaceMuted),
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.65f)
                    .height(14.dp)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .background(AutamedicaTokens.Colors.SurfaceMuted),
            )
        }
    }
}

@Composable
private fun formatTargetDisplay(
    targetType: VademecumTargetType,
    targetDrugName: String?,
    targetDrugId: String?,
    targetFamilyName: String?,
    targetFamilyId: String?,
): String {
    return if (targetType == VademecumTargetType.FAMILY) {
        val base = targetFamilyName ?: targetFamilyId ?: stringResource(R.string.vademecum_validator_default_family)
        "$base ${stringResource(R.string.vademecum_validator_family_tag)}"
    } else {
        targetDrugName ?: targetDrugId ?: stringResource(R.string.vademecum_validator_default_drug)
    }
}

@Composable
private fun verdictLabel(verdict: VademecumVerdict): String = when (verdict) {
    VademecumVerdict.CORRECT -> stringResource(R.string.vademecum_verdict_correct)
    VademecumVerdict.CORRECT_WITH_NUANCE -> stringResource(R.string.vademecum_verdict_nuance)
    VademecumVerdict.INCORRECT -> stringResource(R.string.vademecum_verdict_incorrect)
}

private fun verdictAccentColor(verdict: VademecumVerdict): Color = when (verdict) {
    VademecumVerdict.CORRECT -> AutamedicaTokens.Colors.CertificateText
    VademecumVerdict.CORRECT_WITH_NUANCE -> AutamedicaTokens.Colors.OrdersText
    VademecumVerdict.INCORRECT -> AutamedicaTokens.Colors.DangerText
}

@Composable
private fun validationStatusLabel(status: VademecumValidationStatus): String = when (status) {
    VademecumValidationStatus.ACTIVE -> stringResource(R.string.vademecum_status_active)
    VademecumValidationStatus.REVERTED_BY_PEER -> stringResource(R.string.vademecum_status_reverted)
    VademecumValidationStatus.HIDDEN_ABUSE -> stringResource(R.string.vademecum_status_hidden)
}

@Composable
private fun historyActionLabel(action: String): String = when (action.trim().lowercase()) {
    "created" -> stringResource(R.string.vademecum_history_created)
    "updated" -> stringResource(R.string.vademecum_history_updated)
    "peer_disputed" -> stringResource(R.string.vademecum_history_peer_disputed)
    "peer_reverted" -> stringResource(R.string.vademecum_history_peer_reverted)
    "peer_restored" -> stringResource(R.string.vademecum_history_peer_restored)
    "abuse_flagged" -> stringResource(R.string.vademecum_history_abuse_flagged)
    "abuse_cleared" -> stringResource(R.string.vademecum_history_abuse_cleared)
    "editor_reverted" -> stringResource(R.string.vademecum_history_editor_reverted)
    "editor_restored" -> stringResource(R.string.vademecum_history_editor_restored)
    else -> stringResource(R.string.vademecum_history_fallback)
}
