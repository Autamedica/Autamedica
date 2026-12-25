package com.autamedica.android.presentation.patients

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAccessStatus
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuFilterBar
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFloatingActionButton
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AuFilterTransition
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private val SkyPrimary = AutamedicaTokens.Colors.RxVivid
private val SkyInk = AutamedicaTokens.Colors.RxText
private val SkySurface = AutamedicaTokens.Colors.SurfaceSubtle
private val SkySurfaceActive = AutamedicaTokens.Colors.RxSurface
private val SkyBorder = AutamedicaTokens.Colors.RxBorder
private val PureWhite = AutamedicaTokens.Colors.Background
private val MinTouchTarget = AutamedicaTokens.Sizing.MinTouchTarget

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientsScreen(
    onNavigateToPatientDetail: (patientId: String) -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: PatientsViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    LaunchedEffect(viewModel) {
        if (uiState.access.status != DoctorAccessStatus.LOADING) viewModel.refresh()
    }
    if (!uiState.access.canPractice) {
        DoctorAccessScreen(uiState.access, viewModel::refresh, modifier = modifier)
        return
    }

    val moment = remember(uiState) { DoctorPatientsMomentResolver.resolve(uiState) }
    val reducedMotion = LocalReducedMotion.current
    var showSearchBar by rememberSaveable { mutableStateOf(false) }
    var showAddExternalDialog by rememberSaveable { mutableStateOf(false) }
    var expandedPatientId by rememberSaveable { mutableStateOf<String?>(null) }

    LaunchedEffect(moment.remainingPatients) {
        expandedPatientId = DoctorPatientsMomentResolver.reconcileExpandedPatientId(
            currentExpandedId = expandedPatientId,
            visiblePatients = moment.remainingPatients,
        )
    }

    val showFloatingAddAction =
        uiState.canRegisterExternal && moment.kind != DoctorPatientsMomentKind.EMPTY_ROSTER

    Scaffold(
        topBar = {
            Column(modifier = Modifier.fillMaxWidth()) {
                TopAppBar(
                    title = {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            VividFunctionIconBadge(
                                icon = Icons.Rounded.Person,
                                containerColor = SkyPrimary,
                                size = 34.dp,
                                iconSize = 18.dp,
                                cornerRadius = AutamedicaTokens.Radius.Sm,
                            )
                            Text(
                                text = stringResource(R.string.patients_screen_title),
                                style = AutamedicaTokens.Typography.Title,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.semantics { heading() },
                            )
                        }
                    },
                    actions = {
                        if (uiState.patients.isNotEmpty() && uiState.error == null) {
                            IconButton(
                                onClick = {
                                    if (showSearchBar && uiState.searchQuery.isNotEmpty()) {
                                        viewModel.onSearchQueryChange("")
                                    }
                                    showSearchBar = !showSearchBar
                                },
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .heightIn(min = MinTouchTarget),
                            ) {
                                Surface(
                                    shape = CircleShape,
                                    color = if (showSearchBar) SkySurfaceActive else PureWhite,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        if (showSearchBar) SkyPrimary else AutamedicaTokens.Colors.Border,
                                    ),
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            imageVector = if (showSearchBar) Icons.Rounded.Close else Icons.Outlined.Search,
                                            contentDescription = stringResource(
                                                if (showSearchBar) {
                                                    R.string.doctor_patients_search_close_cd
                                                } else {
                                                    R.string.patients_search_cd
                                                },
                                            ),
                                            tint = if (showSearchBar) SkyInk else AutamedicaTokens.Colors.TextSecondary,
                                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                        )
                                    }
                                }
                            }
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = PureWhite,
                    ),
                )
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }
        },
        floatingActionButton = {
            if (showFloatingAddAction) {
                AuFloatingActionButton(
                    text = stringResource(R.string.patients_add_external_fab),
                    onClick = {
                        viewModel.clearCreateExternalError()
                        showAddExternalDialog = true
                    },
                    variant = AuButtonVariant.SKY_ACTION,
                    icon = Icons.Rounded.PersonAdd,
                )
            }
        },
        containerColor = PureWhite,
        modifier = modifier,
    ) { innerPadding ->
        PullToRefreshBox(
            isRefreshing = uiState.isRefreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            val transitionKey = when (moment.kind) {
                DoctorPatientsMomentKind.LOADING -> 0
                DoctorPatientsMomentKind.ERROR -> 1
                DoctorPatientsMomentKind.EMPTY_ROSTER -> 2
                DoctorPatientsMomentKind.EMPTY_FILTER_MATCH,
                DoctorPatientsMomentKind.UPCOMING_NEXT,
                DoctorPatientsMomentKind.BROWSE_ROSTER,
                -> 3
            }
            AuStateTransition(
                targetState = transitionKey,
                label = "DoctorPatientsStateTransition",
                modifier = Modifier.fillMaxSize(),
            ) { stateKey ->
                when (stateKey) {
                    0 -> {
                        PatientsLoadingState()
                    }

                    1 -> {
                        PatientsErrorState(
                            message = uiState.error ?: stringResource(R.string.patients_error_generic),
                            onRetry = viewModel::refresh,
                        )
                    }

                    2 -> {
                        PatientsEmptyRosterState(
                            canRegisterExternal = uiState.canRegisterExternal,
                            onRegisterExternal = {
                                viewModel.clearCreateExternalError()
                                showAddExternalDialog = true
                            },
                            onRetry = viewModel::refresh,
                        )
                    }

                    else -> {
                        Column(modifier = Modifier.fillMaxSize()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(
                                        start = AutamedicaTokens.Spacing.Md,
                                        end = AutamedicaTokens.Spacing.Md,
                                        top = AutamedicaTokens.Spacing.Sm,
                                        bottom = AutamedicaTokens.Spacing.Xs,
                                    ),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                if (showSearchBar) {
                                    PatientsSearchField(
                                        query = uiState.searchQuery,
                                        onQueryChange = viewModel::onSearchQueryChange,
                                    )
                                }

                                PatientsFilterRow(
                                    selectedFilter = uiState.filter,
                                    totalCount = uiState.totalCount,
                                    upcomingCount = uiState.upcomingCount,
                                    recentCount = uiState.recentCount,
                                    externalCount = uiState.externalCount,
                                    onFilterSelected = viewModel::onFilterSelected,
                                )
                            }

                            AuFilterTransition(
                                targetState = uiState.filter to moment,
                                contentKey = { it.first },
                                label = "DoctorPatientsFilterTransition",
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f),
                            ) { (_, moment) ->
                                val displayedCount =
                                    (if (moment.heroPatient != null) 1 else 0) + moment.remainingPatients.size
                                LazyColumn(
                                    modifier = Modifier.fillMaxSize(),
                                    contentPadding = PaddingValues(
                                        start = AutamedicaTokens.Spacing.Md,
                                        end = AutamedicaTokens.Spacing.Md,
                                        top = AutamedicaTokens.Spacing.Xxs,
                                        bottom = 104.dp,
                                    ),
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                ) {
                                    if (moment.kind == DoctorPatientsMomentKind.EMPTY_FILTER_MATCH) {
                                        item(key = "empty_filter_match") {
                                            PatientsEmptyFilterCard(
                                                onResetFilters = {
                                                    viewModel.onSearchQueryChange("")
                                                    viewModel.onFilterSelected(PatientFilter.ALL)
                                                    showSearchBar = false
                                                },
                                            )
                                        }
                                    } else {
                                        moment.heroPatient?.let { hero ->
                                            item(key = "hero_section_heading") {
                                                Text(
                                                    text = stringResource(R.string.doctor_patients_next_label),
                                                    style = AutamedicaTokens.Typography.Caption,
                                                    fontWeight = FontWeight.Bold,
                                                    color = AutamedicaTokens.Colors.CertificateText,
                                                    modifier = Modifier
                                                        .padding(
                                                            start = AutamedicaTokens.Spacing.Xxs,
                                                            top = AutamedicaTokens.Spacing.Xxs,
                                                        )
                                                        .semantics { heading() },
                                                )
                                            }
                                            item(key = "hero_${hero.id}") {
                                                NextPatientHeroCard(
                                                    patient = hero,
                                                    onOpenRecord = { onNavigateToPatientDetail(hero.id) },
                                                )
                                            }
                                        }

                                        if (moment.remainingPatients.isNotEmpty()) {
                                            item(key = "roster_section_heading") {
                                                RosterSectionHeader(
                                                    count = displayedCount,
                                                    showSectionTitle = moment.heroPatient != null,
                                                )
                                            }

                                            items(moment.remainingPatients, key = { it.id }) { patient ->
                                                val isExpanded = expandedPatientId == patient.id
                                                ExpandablePatientRow(
                                                    patient = patient,
                                                    isExpanded = isExpanded,
                                                    onToggleExpand = {
                                                        expandedPatientId =
                                                            DoctorPatientsMomentResolver.toggleExpandedPatientId(
                                                                currentExpandedId = expandedPatientId,
                                                                tappedPatientId = patient.id,
                                                            )
                                                    },
                                                    onOpenRecord = { onNavigateToPatientDetail(patient.id) },
                                                    modifier = Modifier.animateItem(
                                                        fadeInSpec = AutamedicaMotion.listFadeInSpec(reducedMotion),
                                                        placementSpec = AutamedicaMotion.listPlacementSpec(reducedMotion),
                                                        fadeOutSpec = AutamedicaMotion.listFadeOutSpec(reducedMotion),
                                                    ),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddExternalDialog && uiState.access.canPractice && uiState.error == null) {
        AddExternalPatientDialog(
            isSaving = uiState.isCreatingExternal,
            errorMessage = uiState.createExternalError,
            isBrazil = uiState.doctorCountryCode == "BR",
            onDismiss = { if (!uiState.isCreatingExternal) showAddExternalDialog = false },
            onConfirm = { fullName, doc, gender, birthDate, contact ->
                viewModel.registerExternalPatient(
                    fullName = fullName,
                    documentNumber = doc,
                    gender = gender,
                    birthDate = birthDate,
                    contact = contact,
                ) { newPatientId ->
                    showAddExternalDialog = false
                    onNavigateToPatientDetail(newPatientId)
                }
            },
        )
    }
}

@Composable
private fun PatientsLoadingState() {
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        AuLoadingState(
            message = stringResource(R.string.doctor_patients_loading),
        )
    }
}

@Composable
private fun PatientsErrorState(
    message: String,
    onRetry: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        AuErrorState(
            message = message,
            retryLabel = stringResource(R.string.patients_retry),
            onRetry = onRetry,
        )
    }
}

@Composable
private fun PatientsEmptyRosterState(
    canRegisterExternal: Boolean,
    onRegisterExternal: () -> Unit,
    onRetry: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        AuEmptyState(
            icon = Icons.Rounded.Person,
            title = stringResource(R.string.patients_empty_title),
            description = stringResource(R.string.patients_empty_subtitle),
            actionLabel = stringResource(
                if (canRegisterExternal) {
                    R.string.patients_add_external_fab
                } else {
                    R.string.patients_retry
                },
            ),
            onAction = if (canRegisterExternal) onRegisterExternal else onRetry,
        )
    }
}

@Composable
private fun PatientsSearchField(
    query: String,
    onQueryChange: (String) -> Unit,
) {
    AuSearchField(
        query = query,
        onQueryChange = onQueryChange,
        placeholder = stringResource(R.string.patients_search_placeholder),
        clearContentDescription = stringResource(R.string.doctor_patients_search_clear_cd),
        accentColor = SkyPrimary,
    )
}

@Composable
private fun PatientsFilterRow(
    selectedFilter: PatientFilter,
    totalCount: Int,
    upcomingCount: Int,
    recentCount: Int,
    externalCount: Int,
    onFilterSelected: (PatientFilter) -> Unit,
) {
    val selectedStateText = stringResource(R.string.doctor_patients_filter_selected)
    val notSelectedStateText = stringResource(R.string.doctor_patients_filter_not_selected)

    AuFilterBar {
        val filterEntries = listOf(
            Triple(PatientFilter.ALL, stringResource(R.string.patients_filter_all), totalCount),
            Triple(PatientFilter.UPCOMING, stringResource(R.string.patients_filter_upcoming), upcomingCount),
            Triple(PatientFilter.RECENT, stringResource(R.string.patients_filter_recent), recentCount),
            Triple(PatientFilter.EXTERNAL, stringResource(R.string.patients_filter_external), externalCount),
        )
        filterEntries.forEach { (filterKey, label, count) ->
            val isSelected = selectedFilter == filterKey
            val (selBg, selFg, selBorder) = when (filterKey) {
                PatientFilter.ALL -> Triple(
                    AutamedicaTokens.Colors.RxSurface,
                    AutamedicaTokens.Colors.RxText,
                    AutamedicaTokens.Colors.RxVivid,
                )
                PatientFilter.UPCOMING -> Triple(
                    AutamedicaTokens.Colors.CertificateTint,
                    AutamedicaTokens.Colors.CertificateText,
                    AutamedicaTokens.Colors.CertificateVivid,
                )
                PatientFilter.RECENT -> Triple(
                    AutamedicaTokens.Colors.RxSurface,
                    AutamedicaTokens.Colors.RxText,
                    AutamedicaTokens.Colors.ImagingVivid,
                )
                PatientFilter.EXTERNAL -> Triple(
                    AutamedicaTokens.Colors.OrdersSurface,
                    AutamedicaTokens.Colors.OrdersText,
                    AutamedicaTokens.Colors.OrdersVivid,
                )
            }
            AuFilterChip(
                label = "$label ($count)",
                selected = isSelected,
                onClick = { onFilterSelected(filterKey) },
                selectedContainerColor = selBg,
                selectedContentColor = selFg,
                selectedBorderColor = selBorder,
                selectedStateDescription = selectedStateText,
                unselectedStateDescription = notSelectedStateText,
            )
        }
    }
}

@Composable
private fun PatientsEmptyFilterCard(
    onResetFilters: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = SkySurface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, SkyBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Text(
                text = stringResource(R.string.doctor_patients_empty_filter_title),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = stringResource(R.string.doctor_patients_empty_filter_subtitle),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Button(
                onClick = onResetFilters,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = SkyPrimary,
                    contentColor = PureWhite,
                ),
                modifier = Modifier.heightIn(min = MinTouchTarget),
            ) {
                Text(
                    text = stringResource(R.string.doctor_patients_clear_filters),
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        }
    }
}

@Composable
private fun RosterSectionHeader(
    count: Int,
    showSectionTitle: Boolean,
) {
    val countText = if (count == 1) {
        stringResource(R.string.patients_count_single, count)
    } else {
        stringResource(R.string.patients_count_plural, count)
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = AutamedicaTokens.Spacing.Xxs, vertical = AutamedicaTokens.Spacing.Xxs),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showSectionTitle) {
            Text(
                text = stringResource(R.string.doctor_patients_section_roster),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextSecondary,
                modifier = Modifier.semantics { heading() },
            )
        }
        Text(
            text = countText,
            style = AutamedicaTokens.Typography.Caption,
            color = AutamedicaTokens.Colors.TextMuted,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

@Composable
private fun NextPatientHeroCard(
    patient: PatientSummary,
    onOpenRecord: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalConfiguration.current.locales[0]
    val displayName = resolvePatientDisplayName(patient)
    val initials = resolvePatientInitials(patient, locale)
    val nextDate = patient.nextAppointment?.let { formatDate(it, locale) }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = PureWhite,
        border = BorderStroke(1.5.dp, SkyPrimary),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            if (!nextDate.isNullOrBlank()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = SkySurface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, SkyBorder),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = SkyPrimary,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = "${stringResource(R.string.patients_next_consultation)}: $nextDate",
                            style = AutamedicaTokens.Typography.Caption,
                            color = SkyInk,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                PatientAvatar(initials = initials, highlighted = true)
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = displayName,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = if (patientHasName(patient)) {
                                AutamedicaTokens.Colors.TextPrimary
                            } else {
                                AutamedicaTokens.Colors.TextMuted
                            },
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (patient.isExternal) {
                            ExternalPatientPill()
                        }
                    }
                    Text(
                        text = buildPatientMetadataLine(patient),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            AuButton(
                text = stringResource(R.string.doctor_patients_open_record),
                onClick = onOpenRecord,
                variant = AuButtonVariant.SKY_ACTION,
                shape = AutamedicaTokens.Shapes.Pill,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun ExpandablePatientRow(
    patient: PatientSummary,
    isExpanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenRecord: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalConfiguration.current.locales[0]
    val displayName = resolvePatientDisplayName(patient)
    val initials = resolvePatientInitials(patient, locale)
    val nextAppointment = patient.nextAppointment?.takeIf { it.isNotBlank() }
    val lastAppointment = patient.lastAppointment?.takeIf { it.isNotBlank() }
    val contact = patient.contact?.takeIf { it.isNotBlank() }
    val hasUpcoming = nextAppointment != null
    val expandedStateText = stringResource(R.string.doctor_patients_state_expanded)
    val collapsedStateText = stringResource(R.string.doctor_patients_state_collapsed)

    val summaryLine = when {
        nextAppointment != null ->
            "${stringResource(R.string.patients_next_consultation)}: ${formatDate(nextAppointment, locale)}"
        lastAppointment != null ->
            "${stringResource(R.string.patients_last_consultation)}: ${formatDate(lastAppointment, locale)}"
        else ->
            stringResource(R.string.doctor_patients_no_upcoming)
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = PureWhite,
        border = BorderStroke(
            if (isExpanded) 1.5.dp else AutamedicaTokens.Sizing.BorderHairline,
            when {
                isExpanded -> SkyPrimary
                hasUpcoming -> SkyBorder
                else -> AutamedicaTokens.Colors.Border
            },
        ),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .clickable(
                        role = Role.Button,
                        onClick = onToggleExpand,
                    )
                    .semantics {
                        stateDescription = if (isExpanded) expandedStateText else collapsedStateText
                    }
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                PatientAvatar(initials = initials, highlighted = hasUpcoming || isExpanded)

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = displayName,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = if (patientHasName(patient)) {
                                AutamedicaTokens.Colors.TextPrimary
                            } else {
                                AutamedicaTokens.Colors.TextMuted
                            },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (patient.isExternal) {
                            ExternalPatientPill()
                        }
                    }
                    Text(
                        text = summaryLine,
                        style = AutamedicaTokens.Typography.Caption,
                        color = if (hasUpcoming) SkyInk else AutamedicaTokens.Colors.TextSecondary,
                        fontWeight = if (hasUpcoming) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Icon(
                    imageVector = if (isExpanded) {
                        Icons.Rounded.KeyboardArrowUp
                    } else {
                        Icons.Rounded.KeyboardArrowDown
                    },
                    contentDescription = stringResource(
                        if (isExpanded) {
                            R.string.doctor_patients_collapse_cd
                        } else {
                            R.string.doctor_patients_expand_cd
                        },
                    ),
                    tint = if (isExpanded) SkyInk else AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(24.dp),
                )
            }

            AuExpandableContent(
                visible = isExpanded,
                label = "PatientRowDetailExpand",
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            start = AutamedicaTokens.Spacing.Md,
                            end = AutamedicaTokens.Spacing.Md,
                            bottom = AutamedicaTokens.Spacing.Md,
                        ),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    HorizontalDivider(
                        thickness = AutamedicaTokens.Sizing.BorderHairline,
                        color = AutamedicaTokens.Colors.Border,
                    )

                    if (!patientHasName(patient)) {
                        Text(
                            text = stringResource(
                                R.string.patients_record_reference,
                                patientReferenceSuffix(patient.id),
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = SkyInk,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }

                    Text(
                        text = buildPatientMetadataLine(patient),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )

                    if (contact != null) {
                        Text(
                            text = stringResource(R.string.doctor_patients_contact_prefix, contact),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }

                    if (lastAppointment != null) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.History,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = "${stringResource(R.string.patients_last_consultation)}: ${formatDate(lastAppointment, locale)}",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }

                    if (nextAppointment != null) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = SkySurface,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, SkyBorder),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CalendarMonth,
                                    contentDescription = null,
                                    tint = SkyPrimary,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = "${stringResource(R.string.patients_next_consultation)}: ${formatDate(nextAppointment, locale)}",
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = SkyInk,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }

                    AuButton(
                        text = stringResource(R.string.doctor_patients_open_record),
                        onClick = onOpenRecord,
                        variant = AuButtonVariant.SKY_ACTION,
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

@Composable
private fun PatientAvatar(
    initials: String,
    highlighted: Boolean,
) {
    if (initials.isNotBlank()) {
        Surface(
            modifier = Modifier.size(44.dp),
            shape = CircleShape,
            color = if (highlighted) SkySurfaceActive else SkySurface,
            border = BorderStroke(
                AutamedicaTokens.Sizing.BorderHairline,
                if (highlighted) SkyPrimary else SkyBorder,
            ),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(
                    text = initials,
                    color = SkyInk,
                    fontWeight = FontWeight.Bold,
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        }
    } else {
        VividFunctionIconBadge(
            icon = Icons.Rounded.Person,
            containerColor = SkyPrimary,
            size = 44.dp,
            iconSize = 20.dp,
            cornerRadius = AutamedicaTokens.Radius.Pill,
        )
    }
}

@Composable
private fun ExternalPatientPill() {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = AutamedicaTokens.Colors.OrdersSurface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.OrdersBorder),
    ) {
        Text(
            text = stringResource(R.string.patients_external_badge),
            style = AutamedicaTokens.Typography.Caption,
            color = AutamedicaTokens.Colors.OrdersText,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
        )
    }
}

@Composable
private fun AddExternalPatientDialog(
    isSaving: Boolean,
    errorMessage: String?,
    isBrazil: Boolean,
    onDismiss: () -> Unit,
    onConfirm: (fullName: String, doc: String, gender: String, birthDate: String?, contact: String?) -> Unit,
) {
    var fullName by remember { mutableStateOf("") }
    var docNumber by remember { mutableStateOf("") }
    var gender by remember { mutableStateOf("female") }
    var contact by remember { mutableStateOf("") }
    val selectedStateText = stringResource(R.string.doctor_patients_filter_selected)
    val notSelectedStateText = stringResource(R.string.doctor_patients_filter_not_selected)

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = PureWhite,
        title = {
            Text(
                text = stringResource(R.string.patients_add_external_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                Text(
                    text = stringResource(R.string.patients_add_external_subtitle),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                OutlinedTextField(
                    value = fullName,
                    onValueChange = { fullName = it },
                    label = { Text(stringResource(R.string.patients_add_external_name)) },
                    singleLine = true,
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = SkyPrimary,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = docNumber,
                    onValueChange = { raw ->
                        docNumber = raw.filter(Char::isDigit).take(if (isBrazil) 11 else 8)
                    },
                    label = {
                        Text(
                            if (isBrazil) healthText("CPF (11 dígitos)", "CPF (11 dígitos)")
                            else healthText("DNI (7-8 dígitos)", "DNI (7-8 dígitos)"),
                        )
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = SkyPrimary,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    val isFemale = gender == "female"
                    val isMale = gender == "male"
                    FilterChip(
                        selected = isFemale,
                        onClick = { gender = "female" },
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = MinTouchTarget)
                            .semantics {
                                selected = isFemale
                                stateDescription = if (isFemale) selectedStateText else notSelectedStateText
                            },
                        label = { Text(healthText("Femenino", "Feminino")) },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = PureWhite,
                            selectedContainerColor = SkySurfaceActive,
                            selectedLabelColor = SkyInk,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = isFemale,
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = SkyPrimary,
                        ),
                    )
                    FilterChip(
                        selected = isMale,
                        onClick = { gender = "male" },
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = MinTouchTarget)
                            .semantics {
                                selected = isMale
                                stateDescription = if (isMale) selectedStateText else notSelectedStateText
                            },
                        label = { Text("Masculino") },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = PureWhite,
                            selectedContainerColor = SkySurfaceActive,
                            selectedLabelColor = SkyInk,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = isMale,
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = SkyPrimary,
                        ),
                    )
                }
                OutlinedTextField(
                    value = contact,
                    onValueChange = { contact = it },
                    label = { Text(stringResource(R.string.patients_add_external_contact)) },
                    singleLine = true,
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = SkyPrimary,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (!errorMessage.isNullOrBlank()) {
                    Text(
                        text = errorMessage,
                        color = AutamedicaTokens.Colors.DangerText,
                        style = AutamedicaTokens.Typography.Caption,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onConfirm(
                        fullName,
                        docNumber,
                        gender,
                        null,
                        contact.takeIf { it.isNotBlank() },
                    )
                },
                enabled = !isSaving && fullName.trim().length >= 3 && docNumber.length >= 7,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = SkyPrimary,
                    contentColor = PureWhite,
                    disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
                modifier = Modifier.heightIn(min = MinTouchTarget),
            ) {
                Text(
                    text = if (isSaving) {
                        stringResource(R.string.patients_add_external_saving)
                    } else {
                        stringResource(R.string.patients_add_external_submit)
                    },
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isSaving,
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .heightIn(min = MinTouchTarget),
            ) {
                Text(
                    text = stringResource(R.string.common_cancel),
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        },
    )
}

private fun patientHasName(patient: PatientSummary): Boolean =
    "${patient.firstName} ${patient.lastName}".trim().isNotBlank()

@Composable
private fun resolvePatientDisplayName(patient: PatientSummary): String {
    val fullName = "${patient.firstName} ${patient.lastName}".trim()
    return fullName.ifBlank { stringResource(R.string.patients_name_not_registered) }
}

private fun resolvePatientInitials(patient: PatientSummary, locale: Locale): String =
    listOf(patient.firstName, patient.lastName)
        .map(String::trim)
        .filter(String::isNotBlank)
        .joinToString("") { it.take(1).uppercase(locale) }
        .take(2)

@Composable
private fun buildPatientMetadataLine(patient: PatientSummary): String {
    val consultationsText = if (patient.appointmentCount == 1) {
        stringResource(R.string.patients_consultations_total_single, patient.appointmentCount)
    } else {
        stringResource(R.string.patients_consultations_total_plural, patient.appointmentCount)
    }
    return listOfNotNull(
        patient.documentNumber?.takeIf { it.isNotBlank() }?.let {
            stringResource(R.string.doctor_patients_doc_prefix, it)
        },
        consultationsText,
    ).joinToString(" · ")
}

private fun formatDate(isoString: String, locale: Locale): String {
    return try {
        val dt = OffsetDateTime.parse(isoString)
        dt.format(DateTimeFormatter.ofPattern("d MMM yyyy", locale))
    } catch (_: Exception) {
        isoString
    }
}
