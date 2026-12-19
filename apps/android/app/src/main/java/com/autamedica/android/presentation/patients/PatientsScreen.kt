package com.autamedica.android.presentation.patients

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAccessStatus
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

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
    var showSearchBar by remember { mutableStateOf(false) }
    var showAddExternalDialog by remember { mutableStateOf(false) }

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
                                containerColor = AutamedicaTokens.Colors.RxVivid,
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
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Surface(
                                    shape = CircleShape,
                                    color = if (showSearchBar) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        if (showSearchBar) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
                                    ),
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            imageVector = if (showSearchBar) Icons.Rounded.Close else Icons.Outlined.Search,
                                            contentDescription = stringResource(R.string.patients_search_cd),
                                            tint = if (showSearchBar) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                        )
                                    }
                                }
                            }
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = AutamedicaTokens.Colors.Background,
                    ),
                )
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }
        },
        floatingActionButton = {
            if (uiState.canRegisterExternal) {
                ExtendedFloatingActionButton(
                    onClick = {
                        viewModel.clearCreateExternalError()
                        showAddExternalDialog = true
                    },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                    icon = {
                        Icon(
                            imageVector = Icons.Rounded.PersonAdd,
                            contentDescription = null,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                    },
                    text = {
                        Text(
                            text = stringResource(R.string.patients_add_external_fab),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    },
                )
            }
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        PullToRefreshBox(
            isRefreshing = uiState.isRefreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            when {
                uiState.isLoading -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            color = AutamedicaTokens.Colors.RxVivid,
                            strokeWidth = 2.dp,
                        )
                    }
                }

                uiState.error != null -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                        ) {
                            VividFunctionIconBadge(
                                icon = Icons.Outlined.Badge,
                                containerColor = AutamedicaTokens.Colors.Danger,
                                size = 56.dp,
                                iconSize = 26.dp,
                                cornerRadius = AutamedicaTokens.Radius.Lg,
                            )
                            Text(
                                text = uiState.error ?: stringResource(R.string.patients_error_generic),
                                color = AutamedicaTokens.Colors.DangerText,
                                style = AutamedicaTokens.Typography.BodyStrong,
                            )
                            Button(
                                onClick = viewModel::refresh,
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                ),
                                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                            ) {
                                Text(
                                    text = stringResource(R.string.patients_retry),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }

                uiState.patients.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                        ) {
                            VividFunctionIconBadge(
                                icon = Icons.Rounded.Person,
                                containerColor = AutamedicaTokens.Colors.RxVivid,
                                size = 56.dp,
                                iconSize = 26.dp,
                                cornerRadius = AutamedicaTokens.Radius.Lg,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = stringResource(R.string.patients_empty_title),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            Text(
                                text = stringResource(R.string.patients_empty_subtitle),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Button(
                                onClick = viewModel::refresh,
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                ),
                                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                            ) {
                                Text(
                                    text = stringResource(R.string.patients_retry),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }

                else -> {
                    val displayedPatients = uiState.groups.allItems
                    LazyColumn(
                        contentPadding = PaddingValues(
                            start = AutamedicaTokens.Spacing.Md,
                            end = AutamedicaTokens.Spacing.Md,
                            top = AutamedicaTokens.Spacing.Sm,
                            bottom = 96.dp,
                        ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        if (showSearchBar) {
                            item {
                                OutlinedTextField(
                                    value = uiState.searchQuery,
                                    onValueChange = viewModel::onSearchQueryChange,
                                    singleLine = true,
                                    placeholder = {
                                        Text(
                                            text = stringResource(R.string.patients_search_placeholder),
                                            color = AutamedicaTokens.Colors.TextMuted,
                                        )
                                    },
                                    leadingIcon = {
                                        Icon(
                                            imageVector = Icons.Outlined.Search,
                                            contentDescription = null,
                                            tint = AutamedicaTokens.Colors.TextSecondary,
                                        )
                                    },
                                    trailingIcon = {
                                        if (uiState.searchQuery.isNotEmpty()) {
                                            IconButton(
                                                onClick = { viewModel.onSearchQueryChange("") },
                                                modifier = Modifier.minimumInteractiveComponentSize(),
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Close,
                                                    contentDescription = stringResource(R.string.patients_search_cd),
                                                    tint = AutamedicaTokens.Colors.TextSecondary,
                                                )
                                            }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = AutamedicaTokens.Shapes.Card,
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedContainerColor = AutamedicaTokens.Colors.Surface,
                                        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                                        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
                                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                                    ),
                                )
                            }
                        }

                        item {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                val filterEntries = listOf(
                                    Triple(
                                        PatientFilter.ALL,
                                        stringResource(R.string.patients_filter_all),
                                        uiState.totalCount,
                                    ),
                                    Triple(
                                        PatientFilter.UPCOMING,
                                        stringResource(R.string.patients_filter_upcoming),
                                        uiState.upcomingCount,
                                    ),
                                    Triple(
                                        PatientFilter.RECENT,
                                        stringResource(R.string.patients_filter_recent),
                                        uiState.recentCount,
                                    ),
                                    Triple(
                                        PatientFilter.EXTERNAL,
                                        stringResource(R.string.patients_filter_external),
                                        uiState.externalCount,
                                    ),
                                )
                                filterEntries.forEach { (filterKey, label, count) ->
                                    val selected = uiState.filter == filterKey
                                    val (accentColor, accentSurface, accentBorder) = when (filterKey) {
                                        PatientFilter.UPCOMING -> Triple(
                                            AutamedicaTokens.Colors.CertificateText,
                                            AutamedicaTokens.Colors.CertificateTint,
                                            AutamedicaTokens.Colors.CertificateVivid,
                                        )
                                        PatientFilter.EXTERNAL -> Triple(
                                            AutamedicaTokens.Colors.OrdersText,
                                            AutamedicaTokens.Colors.OrdersSurface,
                                            AutamedicaTokens.Colors.OrdersVivid,
                                        )
                                        PatientFilter.ALL, PatientFilter.RECENT -> Triple(
                                            AutamedicaTokens.Colors.RxText,
                                            AutamedicaTokens.Colors.RxSurface,
                                            AutamedicaTokens.Colors.RxVivid,
                                        )
                                    }
                                    FilterChip(
                                        selected = selected,
                                        onClick = { viewModel.onFilterSelected(filterKey) },
                                        modifier = Modifier.minimumInteractiveComponentSize(),
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        label = {
                                            Text(
                                                text = "$label ($count)",
                                                style = AutamedicaTokens.Typography.Caption,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                                                maxLines = 1,
                                                softWrap = false,
                                            )
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            containerColor = AutamedicaTokens.Colors.Surface,
                                            labelColor = AutamedicaTokens.Colors.TextSecondary,
                                            selectedContainerColor = accentSurface,
                                            selectedLabelColor = accentColor,
                                        ),
                                        border = FilterChipDefaults.filterChipBorder(
                                            enabled = true,
                                            selected = selected,
                                            borderColor = AutamedicaTokens.Colors.Border,
                                            selectedBorderColor = accentBorder,
                                        ),
                                    )
                                }
                            }
                        }

                        item {
                            val countText = if (displayedPatients.size == 1) {
                                stringResource(R.string.patients_count_single, displayedPatients.size)
                            } else {
                                stringResource(R.string.patients_count_plural, displayedPatients.size)
                            }
                            Text(
                                text = countText,
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xxs),
                            )
                        }

                        items(displayedPatients, key = { it.id }) { patient ->
                            PatientCard(
                                patient = patient,
                                onClick = { onNavigateToPatientDetail(patient.id) },
                            )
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

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = AutamedicaTokens.Colors.Surface,
        title = {
            Text(
                text = stringResource(R.string.patients_add_external_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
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
                        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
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
                        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    FilterChip(
                        selected = gender == "female",
                        onClick = { gender = "female" },
                        shape = AutamedicaTokens.Shapes.Pill,
                        label = { Text(healthText("Femenino", "Feminino")) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                            selectedLabelColor = AutamedicaTokens.Colors.RxText,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = gender == "female",
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        ),
                    )
                    FilterChip(
                        selected = gender == "male",
                        onClick = { gender = "male" },
                        shape = AutamedicaTokens.Shapes.Pill,
                        label = { Text("Masculino") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                            selectedLabelColor = AutamedicaTokens.Colors.RxText,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = gender == "male",
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = AutamedicaTokens.Colors.RxVivid,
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
                        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (!errorMessage.isNullOrBlank()) {
                    Text(
                        text = errorMessage,
                        color = AutamedicaTokens.Colors.DangerText,
                        style = AutamedicaTokens.Typography.Caption,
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
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                    disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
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
                modifier = Modifier.minimumInteractiveComponentSize(),
            ) {
                Text(
                    text = stringResource(R.string.common_cancel),
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        },
    )
}

@Composable
private fun PatientCard(
    patient: PatientSummary,
    onClick: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val hasUpcoming = !patient.nextAppointment.isNullOrBlank()
    val avatarBg = if (patient.isExternal) AutamedicaTokens.Colors.OrdersSurface else AutamedicaTokens.Colors.RxSurface
    val avatarBorder = if (patient.isExternal) AutamedicaTokens.Colors.OrdersBorder else AutamedicaTokens.Colors.RxBorder
    val avatarInk = if (patient.isExternal) AutamedicaTokens.Colors.OrdersText else AutamedicaTokens.Colors.RxText
    val avatarVivid = if (patient.isExternal) AutamedicaTokens.Colors.OrdersVivid else AutamedicaTokens.Colors.RxVivid

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            when {
                hasUpcoming -> AutamedicaTokens.Colors.SuccessBorder
                patient.isExternal -> AutamedicaTokens.Colors.OrdersBorder
                else -> AutamedicaTokens.Colors.Border
            },
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            val locale = LocalConfiguration.current.locales[0]
            val patientName = "${patient.firstName} ${patient.lastName}".trim()
            val patientInitials = listOf(patient.firstName, patient.lastName)
                .map(String::trim)
                .filter(String::isNotBlank)
                .joinToString("") { it.take(1).uppercase(locale) }
                .take(2)

            Row(verticalAlignment = Alignment.CenterVertically) {
                if (patientInitials.isNotBlank()) {
                    Surface(
                        modifier = Modifier.size(46.dp),
                        shape = CircleShape,
                        color = avatarBg,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, avatarBorder),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = patientInitials,
                                color = avatarInk,
                                fontWeight = FontWeight.Bold,
                                style = AutamedicaTokens.Typography.BodyStrong,
                            )
                        }
                    }
                } else {
                    VividFunctionIconBadge(
                        icon = Icons.Rounded.Person,
                        containerColor = avatarVivid,
                        size = 46.dp,
                        iconSize = 22.dp,
                        cornerRadius = AutamedicaTokens.Radius.Pill,
                    )
                }

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        if (patientName.isBlank()) {
                            Text(
                                text = stringResource(R.string.patients_name_not_registered),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                        } else {
                            Text(
                                text = patientName,
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                        }
                        if (patient.isExternal) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = AutamedicaTokens.Colors.OrdersSurface,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.OrdersBorder,
                                ),
                            ) {
                                Text(
                                    text = stringResource(R.string.patients_external_badge),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.OrdersText,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                )
                            }
                        }
                    }
                    if (patientName.isBlank()) {
                        Text(
                            text = stringResource(
                                R.string.patients_record_reference,
                                patientReferenceSuffix(patient.id),
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    val consultationsText = if (patient.appointmentCount == 1) {
                        stringResource(R.string.patients_consultations_total_single, patient.appointmentCount)
                    } else {
                        stringResource(R.string.patients_consultations_total_plural, patient.appointmentCount)
                    }
                    val subtitleText = listOfNotNull(
                        patient.documentNumber?.takeIf { it.isNotBlank() }?.let { "Doc: $it" },
                        consultationsText,
                    ).joinToString(" · ")
                    Text(
                        text = subtitleText,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }

            if (patient.lastAppointment != null || patient.nextAppointment != null) {
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (patient.lastAppointment != null) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.History,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = "${stringResource(R.string.patients_last_consultation)}: ${formatDate(patient.lastAppointment, locale)}",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    } else {
                        Spacer(modifier = Modifier.width(1.dp))
                    }
                    if (patient.nextAppointment != null) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.CertificateTint,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.SuccessBorder,
                            ),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CalendarMonth,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.CertificateVivid,
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = "${stringResource(R.string.patients_next_consultation)}: ${formatDate(patient.nextAppointment, locale)}",
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.CertificateText,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun formatDate(isoString: String, locale: Locale): String {
    return try {
        val dt = OffsetDateTime.parse(isoString)
        dt.format(DateTimeFormatter.ofPattern("d MMM yyyy", locale))
    } catch (_: Exception) {
        isoString
    }
}
