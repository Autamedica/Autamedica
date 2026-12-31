package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.PatientSearchNormalizer
import com.autamedica.android.domain.model.PatientSelectorErrorKind
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFilterChipAccent
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuOfflineState
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.common.AuSegmentedBar
import com.autamedica.android.presentation.common.AuSegmentedTab
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTextField
import com.autamedica.android.presentation.doctors.common.PatientSelectorUiState
import com.autamedica.android.presentation.doctors.components.PatientSmallAvatar
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * Mandatory initial "Paciente primero" step for prescription issuance (Issue #1526).
 *
 * Strictly scoped to white, blue, and sky-blue tokens (zero cyan, navy, or amber):
 * - Entry point exposes two top-level modes: **Mis pacientes** (1-tap selection) and **Nuevo paciente**.
 * - **Nuevo paciente** shows exclusively DNI, Sexo, and Email o WhatsApp (with fallback name only
 *   when backend explicitly requests it or in Brazil where RENAPER does not exist).
 * - Drug search, favorites, and emission CTA stay completely hidden until a patient is confirmed.
 */
@Composable
fun RxPatientFirstStep(
    selectorState: PatientSelectorUiState,
    searchQuery: String,
    onSearchQueryChange: (String) -> Unit,
    onSelectPatient: (PrescriptionPatientItem) -> Unit,
    onLoadMore: () -> Unit,
    onRetrySearch: () -> Unit,
    isRegisteringDni: Boolean,
    dniLookupError: String?,
    needsManualName: Boolean,
    onLookupByDni: (dni: String, gender: String, contact: String, manualName: String?) -> Unit,
    isBrazil: Boolean,
    modifier: Modifier = Modifier,
) {
    var mode by rememberSaveable { mutableStateOf(PatientFirstMode.MY_PATIENTS) }
    var dniInput by rememberSaveable { mutableStateOf("") }
    var genderInput by rememberSaveable { mutableStateOf("F") }
    var contactInput by rememberSaveable { mutableStateOf("") }
    var manualNameInput by rememberSaveable { mutableStateOf("") }

    LaunchedEffect(isBrazil) {
        if (isBrazil && genderInput == "X") {
            genderInput = "F"
        }
    }

    val selectedStateText = stringResource(R.string.doctor_dni_selected_state)
    val notSelectedStateText = stringResource(R.string.doctor_dni_not_selected_state)

    Column(
        modifier = modifier
            .background(AutamedicaTokens.Colors.Background)
            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        // Clear clinical step heading
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(AutamedicaTokens.Colors.RxSurface),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Person,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(20.dp),
                )
            }
            Text(
                text = stringResource(R.string.rx_patient_first_title),
                style = AutamedicaTokens.Typography.Section,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
        }

        // Primary 1-tap mode switch: Mis pacientes | Nuevo paciente
        AuSegmentedBar {
            AuSegmentedTab(
                label = stringResource(R.string.rx_patient_first_tab_my_patients),
                icon = Icons.Rounded.Groups,
                unselectedIcon = Icons.Outlined.Groups,
                selected = mode == PatientFirstMode.MY_PATIENTS,
                onClick = { mode = PatientFirstMode.MY_PATIENTS },
                activeSurfaceColor = AutamedicaTokens.Colors.RxSurface,
                activeBorderColor = AutamedicaTokens.Colors.RxBorder,
                activeIconColor = AutamedicaTokens.Colors.SkyAction,
                activeTextColor = AutamedicaTokens.Colors.RxText,
                horizontalLayout = true,
                minHeight = 52.dp,
                selectedStateDescription = selectedStateText,
                unselectedStateDescription = notSelectedStateText,
                modifier = Modifier.weight(1f),
            )
            AuSegmentedTab(
                label = stringResource(R.string.rx_patient_first_tab_new_patient),
                icon = Icons.Rounded.PersonAdd,
                unselectedIcon = Icons.Rounded.PersonAdd,
                selected = mode == PatientFirstMode.NEW_PATIENT,
                onClick = { mode = PatientFirstMode.NEW_PATIENT },
                activeSurfaceColor = AutamedicaTokens.Colors.RxSurface,
                activeBorderColor = AutamedicaTokens.Colors.RxBorder,
                activeIconColor = AutamedicaTokens.Colors.SkyAction,
                activeTextColor = AutamedicaTokens.Colors.RxText,
                horizontalLayout = true,
                minHeight = 52.dp,
                selectedStateDescription = selectedStateText,
                unselectedStateDescription = notSelectedStateText,
                modifier = Modifier.weight(1f),
            )
        }

        AuTabTransition(
            targetState = mode,
            orderOf = { it.ordinal },
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            label = "RxPatientFirstModeTransition",
        ) { activeMode ->
            when (activeMode) {
                PatientFirstMode.MY_PATIENTS -> {
                    MyPatientsOneTapPane(
                        selectorState = selectorState,
                        searchQuery = searchQuery,
                        onSearchQueryChange = onSearchQueryChange,
                        onSelectPatient = onSelectPatient,
                        onLoadMore = onLoadMore,
                        onRetry = onRetrySearch,
                        onSwitchToNewPatient = { querySnapshot ->
                            val digits = PatientSearchNormalizer.normalizeDigits(querySnapshot)
                            if (digits.length >= 7 && dniInput.isBlank()) {
                                dniInput = digits
                            }
                            mode = PatientFirstMode.NEW_PATIENT
                        },
                        isBrazil = isBrazil,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                PatientFirstMode.NEW_PATIENT -> {
                    MinimalNewPatientPane(
                        dniInput = dniInput,
                        onDniChange = { raw ->
                            dniInput = raw.filter { ch -> ch.isDigit() || ch == '.' || ch == '-' }
                        },
                        genderInput = genderInput,
                        onGenderChange = { genderInput = it },
                        contactInput = contactInput,
                        onContactChange = { contactInput = it },
                        manualNameInput = manualNameInput,
                        onManualNameChange = { manualNameInput = it },
                        isBrazil = isBrazil,
                        needsManualName = needsManualName,
                        isRegisteringDni = isRegisteringDni,
                        dniLookupError = dniLookupError,
                        onSubmit = {
                            onLookupByDni(
                                dniInput,
                                genderInput,
                                contactInput,
                                manualNameInput.trim().takeIf { it.isNotBlank() },
                            )
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

@Composable
private fun MyPatientsOneTapPane(
    selectorState: PatientSelectorUiState,
    searchQuery: String,
    onSearchQueryChange: (String) -> Unit,
    onSelectPatient: (PrescriptionPatientItem) -> Unit,
    onLoadMore: () -> Unit,
    onRetry: () -> Unit,
    onSwitchToNewPatient: (String) -> Unit,
    isBrazil: Boolean,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()

    LaunchedEffect(
        listState,
        selectorState.items.size,
        selectorState.hasMore,
        selectorState.isLoadingMore,
        selectorState.loadMoreErrorKind,
    ) {
        snapshotFlow {
            val layoutInfo = listState.layoutInfo
            val total = layoutInfo.totalItemsCount
            val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            total > 0 && lastVisible >= (total - 5).coerceAtLeast(0)
        }
            .distinctUntilChanged()
            .collect { nearEnd ->
                if (
                    nearEnd &&
                    selectorState.hasMore &&
                    !selectorState.isInitialLoading &&
                    !selectorState.isSearching &&
                    !selectorState.isLoadingMore &&
                    selectorState.loadMoreErrorKind == null
                ) {
                    onLoadMore()
                }
            }
    }

    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        AuSearchField(
            query = searchQuery,
            onQueryChange = onSearchQueryChange,
            placeholder = stringResource(
                if (isBrazil) R.string.reg_patient_search_placeholder_br
                else R.string.reg_patient_search_placeholder_ar,
            ),
            clearContentDescription = stringResource(R.string.doctor_dni_search_clear_cd),
            accentColor = AutamedicaTokens.Colors.SkyAction,
        )

        if (selectorState.isSearching && selectorState.items.isNotEmpty()) {
            LinearProgressIndicator(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(2.dp),
                color = AutamedicaTokens.Colors.SkyAction,
                trackColor = AutamedicaTokens.Colors.RxSurface,
            )
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            when {
                (selectorState.isInitialLoading || !selectorState.hasLoadedInitialPage) &&
                    selectorState.items.isEmpty() &&
                    selectorState.errorKind == null -> {
                    AuLoadingState(
                        message = stringResource(R.string.doctor_dni_loading_initial),
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                selectorState.errorKind != null && selectorState.items.isEmpty() -> {
                    val isOffline = selectorState.errorKind == PatientSelectorErrorKind.OFFLINE
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .semantics { liveRegion = LiveRegionMode.Assertive },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isOffline) {
                            AuOfflineState(
                                title = stringResource(R.string.doctor_dni_offline_title),
                                description = stringResource(R.string.doctor_dni_offline_body),
                                retryLabel = stringResource(R.string.doctor_dni_retry_btn),
                                onRetry = onRetry,
                            )
                        } else {
                            AuErrorState(
                                title = stringResource(R.string.doctor_dni_error_title),
                                message = stringResource(R.string.doctor_dni_error_body),
                                retryLabel = stringResource(R.string.doctor_dni_retry_btn),
                                onRetry = onRetry,
                            )
                        }
                    }
                }

                selectorState.items.isEmpty() && !selectorState.isBusy -> {
                    val trimmedQuery = searchQuery.trim()
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .semantics { liveRegion = LiveRegionMode.Polite },
                        contentAlignment = Alignment.Center,
                    ) {
                        AuCard(
                            tone = AuCardTone.DEFAULT,
                            borderColor = AutamedicaTokens.Colors.RxBorder,
                            shadowElevation = AutamedicaTokens.Elevation.None,
                            contentPadding = PaddingValues(AutamedicaTokens.Spacing.Lg),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(44.dp)
                                        .clip(CircleShape)
                                        .background(AutamedicaTokens.Colors.RxSurface),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Person,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.SkyAction,
                                        modifier = Modifier.size(22.dp),
                                    )
                                }
                                Text(
                                    text = stringResource(
                                        if (trimmedQuery.isEmpty()) R.string.doctor_dni_empty_no_query_title
                                        else R.string.doctor_dni_empty_query_title,
                                    ),
                                    style = AutamedicaTokens.Typography.Section,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    textAlign = TextAlign.Center,
                                )
                                Text(
                                    text = if (trimmedQuery.isEmpty()) {
                                        stringResource(
                                            if (isBrazil) R.string.reg_patient_empty_no_query_body_br
                                            else R.string.reg_patient_empty_no_query_body_ar,
                                        )
                                    } else {
                                        stringResource(
                                            if (isBrazil) R.string.reg_patient_empty_query_body_br
                                            else R.string.reg_patient_empty_query_body_ar,
                                            trimmedQuery,
                                        )
                                    },
                                    style = AutamedicaTokens.Typography.Body,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                    textAlign = TextAlign.Center,
                                )
                                AuButton(
                                    text = stringResource(R.string.rx_patient_first_empty_cta),
                                    onClick = { onSwitchToNewPatient(trimmedQuery) },
                                    variant = AuButtonVariant.SKY_ACTION,
                                    leadingIcon = Icons.Rounded.Add,
                                    shape = AutamedicaTokens.Shapes.Pill,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }

                else -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(bottom = AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        items(
                            items = selectorState.items,
                            key = { it.patientId },
                            contentType = { "patient_first_row" },
                        ) { patient ->
                            PatientFirstOneTapRow(
                                patient = patient,
                                isBrazil = isBrazil,
                                onClick = { onSelectPatient(patient) },
                            )
                        }

                        if (selectorState.isLoadingMore) {
                            item(key = "patient_first_loading_more") {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = AutamedicaTokens.Spacing.Sm),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    AuSpinner(
                                        size = 18.dp,
                                        color = AutamedicaTokens.Colors.SkyAction,
                                        strokeWidth = 2.dp,
                                    )
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Text(
                                        text = stringResource(R.string.doctor_dni_loading_more),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                    )
                                }
                            }
                        } else if (selectorState.loadMoreErrorKind != null) {
                            item(key = "patient_first_load_more_error") {
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = AutamedicaTokens.Colors.DangerSurface,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.DangerBorder,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(
                                            horizontal = AutamedicaTokens.Spacing.Sm,
                                            vertical = AutamedicaTokens.Spacing.Xs,
                                        ),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    ) {
                                        Text(
                                            text = stringResource(R.string.doctor_dni_load_more_error),
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.DangerText,
                                            fontWeight = FontWeight.Medium,
                                            modifier = Modifier.weight(1f),
                                        )
                                        AuButton(
                                            text = stringResource(R.string.doctor_dni_retry_btn),
                                            onClick = onRetry,
                                            variant = AuButtonVariant.SECONDARY,
                                            shape = AutamedicaTokens.Shapes.Pill,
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

@Composable
private fun PatientFirstOneTapRow(
    patient: PrescriptionPatientItem,
    isBrazil: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.RxBorder,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 64.dp)
            .clip(AutamedicaTokens.Shapes.Dialog)
            .semantics { role = Role.Button }
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Md,
                vertical = AutamedicaTokens.Spacing.Sm,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            PatientSmallAvatar(
                fullName = patient.fullName,
                avatarUrl = patient.avatarUrl,
                size = 42.dp,
            )

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = patient.fullName,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                val formattedDoc = PatientSearchNormalizer.formatCpfIfApplicable(patient.dni)
                val docLabel = formattedDoc?.let {
                    stringResource(
                        if (isBrazil) R.string.reg_patient_document_prefix_br
                        else R.string.reg_patient_document_prefix_ar,
                        it,
                    )
                }.orEmpty()
                val secondaryInfo = patient.coverageName?.takeIf { it.isNotBlank() }
                    ?: patient.contact?.takeIf { it.isNotBlank() }
                val metadataLine = listOfNotNull(
                    docLabel.takeIf { it.isNotBlank() },
                    secondaryInfo,
                ).joinToString(" · ").ifBlank {
                    stringResource(R.string.doctor_dni_tap_to_select)
                }

                Text(
                    text = metadataLine,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Box(
                modifier = Modifier
                    .size(32.dp)
                    .clip(CircleShape)
                    .background(AutamedicaTokens.Colors.RxSurface),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
private fun MinimalNewPatientPane(
    dniInput: String,
    onDniChange: (String) -> Unit,
    genderInput: String,
    onGenderChange: (String) -> Unit,
    contactInput: String,
    onContactChange: (String) -> Unit,
    manualNameInput: String,
    onManualNameChange: (String) -> Unit,
    isBrazil: Boolean,
    needsManualName: Boolean,
    isRegisteringDni: Boolean,
    dniLookupError: String?,
    onSubmit: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val canSubmit = canSubmitMinimalNewPatient(
        dniInput = dniInput,
        genderInput = genderInput,
        contactInput = contactInput,
        manualNameInput = manualNameInput,
        isBrazil = isBrazil,
        needsManualName = needsManualName,
        isRegisteringDni = isRegisteringDni,
    )

    val sexOptions = if (isBrazil) {
        listOf(
            "F" to stringResource(R.string.doctor_dni_sex_f),
            "M" to stringResource(R.string.doctor_dni_sex_m),
        )
    } else {
        listOf(
            "F" to stringResource(R.string.doctor_dni_sex_f),
            "M" to stringResource(R.string.doctor_dni_sex_m),
            "X" to stringResource(R.string.doctor_dni_sex_x),
        )
    }

    Column(
        modifier = modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        AuCard(
            tone = AuCardTone.DEFAULT,
            shape = AutamedicaTokens.Shapes.Dialog,
            borderColor = AutamedicaTokens.Colors.RxBorder,
            shadowElevation = AutamedicaTokens.Elevation.None,
            contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                // 1. DNI (or CPF in Brazil)
                AuTextField(
                    value = dniInput,
                    onValueChange = onDniChange,
                    label = stringResource(
                        if (isBrazil) R.string.rx_patient_first_new_cpf_label
                        else R.string.rx_patient_first_new_dni_label,
                    ),
                    placeholder = stringResource(
                        if (isBrazil) R.string.reg_patient_placeholder_document_br
                        else R.string.reg_patient_placeholder_document_ar,
                    ),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        imeAction = ImeAction.Next,
                    ),
                    singleLine = true,
                )

                // 2. Sexo
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.rx_patient_first_new_sex_label),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        sexOptions.forEach { (code, label) ->
                            val selected = genderInput == code
                            AuFilterChip(
                                selected = selected,
                                onClick = { onGenderChange(code) },
                                accent = AuFilterChipAccent.SKY_SOLID,
                                borderColor = AutamedicaTokens.Colors.BorderStrong,
                                leadingIcon = if (selected) {
                                    {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
                                            contentDescription = null,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                } else {
                                    null
                                },
                                label = {
                                    Text(
                                        text = label,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                // 3. Email o WhatsApp
                AuTextField(
                    value = contactInput,
                    onValueChange = onContactChange,
                    label = stringResource(R.string.rx_patient_first_new_contact_label),
                    placeholder = stringResource(
                        if (isBrazil) R.string.reg_patient_placeholder_contact_br
                        else R.string.reg_patient_placeholder_contact_ar,
                    ),
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Outlined.Email,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.SkyAction,
                            modifier = Modifier.size(18.dp),
                        )
                    },
                    keyboardOptions = KeyboardOptions(
                        imeAction = if (isBrazil || needsManualName) ImeAction.Next else ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = {
                            if (canSubmit) {
                                focusManager.clearFocus()
                                keyboardController?.hide()
                                onSubmit()
                            }
                        },
                    ),
                    singleLine = true,
                )

                // Fallback name appears ONLY if backend explicitly requires it or in Brazil (no RENAPER)
                if (isBrazil || needsManualName) {
                    AuTextField(
                        value = manualNameInput,
                        onValueChange = onManualNameChange,
                        label = stringResource(R.string.doctor_dni_field_manual_name),
                        placeholder = stringResource(R.string.doctor_dni_placeholder_full_name),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                if (canSubmit) {
                                    focusManager.clearFocus()
                                    keyboardController?.hide()
                                    onSubmit()
                                }
                            },
                        ),
                        singleLine = true,
                    )
                }

                dniLookupError?.takeIf { it.isNotBlank() }?.let { err ->
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.DangerSurface,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.DangerBorder,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .semantics { liveRegion = LiveRegionMode.Assertive },
                    ) {
                        Text(
                            text = err,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.DangerText,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                        )
                    }
                }

                AuButton(
                    text = stringResource(
                        if (isRegisteringDni) R.string.doctor_dni_searching_btn
                        else R.string.rx_patient_first_new_submit,
                    ),
                    onClick = {
                        focusManager.clearFocus()
                        keyboardController?.hide()
                        onSubmit()
                    },
                    variant = AuButtonVariant.SKY_ACTION,
                    enabled = canSubmit,
                    isLoading = isRegisteringDni,
                    shape = AutamedicaTokens.Shapes.Pill,
                    minHeight = 52.dp,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
    }
}
