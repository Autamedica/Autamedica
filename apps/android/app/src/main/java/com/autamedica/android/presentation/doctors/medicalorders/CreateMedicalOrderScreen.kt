package com.autamedica.android.presentation.doctors.medicalorders

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.common.DoctorEmissionDomain
import com.autamedica.android.presentation.doctors.common.DoctorEmissionPrimaryButton
import com.autamedica.android.presentation.doctors.common.DoctorEmissionTopBar
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.doctors.common.vividIconAndColors
import com.autamedica.android.presentation.doctors.components.EventualPatientDniSelectorCard
import com.autamedica.android.presentation.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateMedicalOrderScreen(
    patientId: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    onOpenCertificateSetup: () -> Unit = {},
    viewModel: DoctorMedicalOrdersViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val coroutineScope = rememberCoroutineScope()
    val diagnosisFocusRequester = remember { FocusRequester() }
    var showCredentialInfoDialog by remember { mutableStateOf(false) }
    val orderJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
        countryCode = uiState.doctorEligibility?.countryCode,
        doctorLicense = uiState.doctorEligibility?.doctorLicense,
    )
    val isBrazil = uiState.doctorEligibility?.countryCode.equals("BR", ignoreCase = true) ||
        orderJurisdiction == com.autamedica.android.domain.model.RegulatoryJurisdiction.BR

    LaunchedEffect(patientId) {
        viewModel.initCreateOrder(patientId)
    }

    LaunchedEffect(uiState.isDiagnosisValidationError) {
        if (uiState.isDiagnosisValidationError) {
            scrollState.animateScrollTo(scrollState.maxValue)
            runCatching { diagnosisFocusRequester.requestFocus() }
        }
    }

    Scaffold(
        modifier = modifier,
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            DoctorEmissionTopBar(
                title = stringResource(R.string.doctor_create_order_title),
                backContentDescription = stringResource(R.string.doctor_create_order_action_back),
                onBack = onBack,
                infoContentDescription = stringResource(R.string.clinical_info_action),
                onInfoClick = { showCredentialInfoDialog = true },
            )
        },
        bottomBar = {
            Surface(
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    val errorMessageText = when {
                        uiState.errorMessageResId != null -> stringResource(
                            uiState.errorMessageResId!!,
                            *uiState.errorMessageArgs.toTypedArray(),
                        )
                        uiState.errorMessage != null -> uiState.errorMessage
                        else -> null
                    }
                    errorMessageText?.let { err ->
                        OrderErrorBanner(
                            message = err,
                            action = uiState.errorAction,
                            onActionClick = { action ->
                                when (action) {
                                    ClinicalErrorAction.ACTIVATE_CERTIFICATE -> onOpenCertificateSetup()
                                    ClinicalErrorAction.REVIEW_PATIENT -> {
                                        viewModel.onPatientSelectorExpandedChange(true)
                                        coroutineScope.launch { scrollState.animateScrollTo(0) }
                                    }
                                    ClinicalErrorAction.RETRY -> {
                                        viewModel.createOrder(
                                            onSuccess = {
                                                Toast.makeText(
                                                    context,
                                                    context.getString(R.string.doctor_create_order_success_toast),
                                                    Toast.LENGTH_SHORT,
                                                ).show()
                                                onBack()
                                            },
                                        )
                                    }
                                    ClinicalErrorAction.NONE -> Unit
                                }
                            },
                        )
                    }

                    val canIssue = com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
                        .canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)

                    DoctorEmissionPrimaryButton(
                        text = stringResource(
                            if (uiState.isSubmitting) {
                                R.string.doctor_create_order_submitting
                            } else {
                                R.string.doctor_create_order_submit_button
                            },
                        ),
                        domain = DoctorEmissionDomain.ORDER,
                        enabled = !uiState.isSubmitting && canIssue,
                        isLoading = uiState.isSubmitting,
                        leadingIcon = Icons.Outlined.HealthAndSafety,
                        onClick = {
                            viewModel.createOrder(
                                onSuccess = {
                                    Toast.makeText(
                                        context,
                                        context.getString(R.string.doctor_create_order_success_toast),
                                        Toast.LENGTH_SHORT,
                                    ).show()
                                    onBack()
                                },
                            )
                        },
                    )
                }
            }
        }
    ) { paddingValues ->
        val resolvedDniError = uiState.dniLookupErrorResId?.let { stringResource(it) } ?: uiState.dniLookupError
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize()
                .verticalScroll(scrollState)
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            uiState.doctorEligibility?.takeIf { !it.isEligible }?.let { eligibility ->
                DoctorOrderCredentialBanner(eligibility = eligibility)
            }

            // 1. Selector de Paciente Elegible (Búsqueda remota paginada + Emisión rápida por DNI/CPF)
            EventualPatientDniSelectorCard(
                selectedPatient = uiState.selectedPatient,
                selectorState = uiState.patientSelector,
                isLoadingPatients = uiState.isLoadingPatients,
                searchQuery = uiState.patientSelector.searchQuery,
                onSearchQueryChange = viewModel::onPatientSelectorQueryChange,
                expanded = uiState.patientSelector.isSheetOpen,
                onExpandedChange = viewModel::onPatientSelectorExpandedChange,
                onSelectPatient = viewModel::selectPatient,
                isRegisteringDni = uiState.isRegisteringDni,
                dniLookupError = resolvedDniError,
                needsManualName = uiState.needsManualName,
                onLookupByDni = { dni, gender, contact, manualName ->
                    viewModel.registerEventualPatientByDni(dni, gender, contact, manualName)
                },
                onLoadMore = viewModel::onLoadMoreEligiblePatients,
                onRetrySearch = viewModel::onRetryEligiblePatients,
                isBrazil = isBrazil,
            )

            // 2. Selector de Tipo de Estudio
            StudyTypeSelectorCard(
                selectedStudyType = uiState.studyType,
                onSelectStudyType = { viewModel.onStudyTypeChange(it) },
            )

            // 3. Lista Dinámica de Prácticas
            DynamicPracticesCard(
                studyType = uiState.studyType,
                practices = uiState.practices,
                onUpdatePractice = { index, text -> viewModel.updatePractice(index, text) },
                onAddPractice = { viewModel.addPractice(it) },
                onRemovePractice = { viewModel.removePractice(it) },
            )

            // 4. Diagnóstico Presuntivo / CIE-10
            DiagnosisCard(
                diagnosis = uiState.diagnosis,
                isError = uiState.isDiagnosisValidationError,
                focusRequester = diagnosisFocusRequester,
                onDiagnosisChange = { viewModel.onDiagnosisChange(it) },
            )

            // 5. Preparación e Indicaciones Clínicas
            PreparationNotesCard(
                notes = uiState.notes,
                onNotesChange = { viewModel.onNotesChange(it) },
            )

            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    if (showCredentialInfoDialog) {
        val license = uiState.doctorEligibility?.doctorLicense
            ?: stringResource(R.string.doctor_create_rx_regulatory_registered)
        AlertDialog(
            onDismissRequest = { showCredentialInfoDialog = false },
            title = {
                Text(
                    text = stringResource(R.string.doctor_create_order_title),
                    fontWeight = FontWeight.Bold,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = stringResource(R.string.doctor_create_order_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    if (uiState.doctorEligibility?.isEligible == true) {
                        Text(
                            text = stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .prescriptionLicenseInfoRes(orderJurisdiction),
                                license,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.OrdersText,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = { showCredentialInfoDialog = false },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.rx_regulatory_info_close),
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.OrdersText,
                    )
                }
            },
        )
    }
}

@Composable
private fun DoctorOrderCredentialBanner(
    eligibility: com.autamedica.android.domain.model.DoctorEligibility,
) {
    val isEligible = eligibility.isEligible
    val license = eligibility.doctorLicense ?: stringResource(R.string.doctor_create_rx_regulatory_registered)
    val jurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
        countryCode = eligibility.countryCode,
        doctorLicense = eligibility.doctorLicense,
    )
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (isEligible) SuccessContainer else ErrorContainer,
        border = BorderStroke(
            1.dp,
            if (isEligible) AuSuccessText.copy(alpha = 0.35f) else AuDangerText.copy(alpha = 0.35f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = if (isEligible) Icons.Outlined.CheckCircle else Icons.Default.Warning,
                contentDescription = null,
                tint = if (isEligible) AuSuccessText else AuDangerText,
                modifier = Modifier.size(20.dp),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isEligible) {
                        stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .prescriptionEligibleTitleRes(jurisdiction)
                        )
                    } else {
                        stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .certificatePendingTitleRes(jurisdiction)
                        )
                    },
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = if (isEligible) AuSuccessText else AuDangerText,
                )
                Text(
                    text = if (isEligible) {
                        stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .prescriptionLicenseInfoRes(jurisdiction),
                            license,
                        )
                    } else {
                        eligibility.reasonResId?.let { stringResource(it) }
                            ?: eligibility.reason
                            ?: stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .prescriptionFallbackReasonRes(jurisdiction)
                            )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                )
            }
        }
    }
}

@Composable
private fun StudyTypeSelectorCard(
    selectedStudyType: StudyType,
    onSelectStudyType: (StudyType) -> Unit,
) {
    Card(
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                VividFunctionIconBadge(
                    icon = Icons.Outlined.MedicalServices,
                    containerColor = AutamedicaTokens.Colors.OrdersVivid,
                    size = 32.dp,
                    iconSize = 18.dp,
                    cornerRadius = AutamedicaTokens.Radius.Sm,
                )
                Text(
                    text = stringResource(R.string.doctor_create_order_study_type_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                StudyType.entries.chunked(2).forEach { rowTypes ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        rowTypes.forEach { type ->
                            val isSelected = selectedStudyType == type
                            val (icon, vividColor, softSurface) = type.vividIconAndColors()
                            val typeName = when (type) {
                                StudyType.LABORATORY -> stringResource(R.string.doctor_create_order_type_lab_name)
                                StudyType.IMAGING -> stringResource(R.string.doctor_create_order_type_imaging_name)
                                StudyType.CARDIOLOGY -> stringResource(R.string.doctor_create_order_type_cardiology_name)
                                StudyType.OTHER -> stringResource(R.string.doctor_create_order_type_other_name)
                            }

                            Surface(
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                color = if (isSelected) softSurface else AutamedicaTokens.Colors.Background,
                                border = BorderStroke(
                                    width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
                                    color = if (isSelected) vividColor else AutamedicaTokens.Colors.Border,
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .minimumInteractiveComponentSize()
                                    .heightIn(min = 84.dp)
                                    .selectable(
                                        selected = isSelected,
                                        role = Role.RadioButton,
                                        onClick = { onSelectStudyType(type) },
                                    ),
                            ) {
                                Column(
                                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    horizontalAlignment = Alignment.Start,
                                ) {
                                    VividFunctionIconBadge(
                                        icon = icon,
                                        containerColor = vividColor,
                                        size = 36.dp,
                                        iconSize = 18.dp,
                                        cornerRadius = AutamedicaTokens.Radius.Sm,
                                    )
                                    Text(
                                        text = typeName,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DynamicPracticesCard(
    studyType: StudyType,
    practices: List<String>,
    onUpdatePractice: (Int, String) -> Unit,
    onAddPractice: (String) -> Unit,
    onRemovePractice: (Int) -> Unit,
) {
    val suggestions = when (studyType) {
        StudyType.LABORATORY -> stringArrayResource(R.array.order_suggestions_lab)
        StudyType.IMAGING -> stringArrayResource(R.array.order_suggestions_imaging)
        StudyType.CARDIOLOGY -> stringArrayResource(R.array.order_suggestions_cardiology)
        StudyType.OTHER -> stringArrayResource(R.array.order_suggestions_other)
    }

    Card(
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(Icons.Outlined.Description, contentDescription = null, tint = AutamedicaTokens.Colors.OrdersVivid)
                Text(
                    text = stringResource(R.string.doctor_create_order_practices_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            }

            // Quick suggestions chips with FlowRow and real selected state
            if (suggestions.isNotEmpty()) {
                Text(
                    text = stringResource(R.string.doctor_create_order_suggestions_title),
                    style = MaterialTheme.typography.labelSmall,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    fontWeight = FontWeight.SemiBold,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    suggestions.forEach { suggestion ->
                        val isSelected = practices.any { it.trim().equals(suggestion, ignoreCase = true) }
                        FilterChip(
                            selected = isSelected,
                            onClick = {
                                val existingIdx = practices.indexOfFirst { it.trim().equals(suggestion, ignoreCase = true) }
                                if (existingIdx != -1) {
                                    onRemovePractice(existingIdx)
                                } else {
                                    val emptyIndex = practices.indexOfFirst { it.isBlank() }
                                    if (emptyIndex != -1) {
                                        onUpdatePractice(emptyIndex, suggestion)
                                    } else {
                                        onAddPractice(suggestion)
                                    }
                                }
                            },
                            modifier = Modifier
                                .minimumInteractiveComponentSize()
                                .heightIn(min = 48.dp),
                            leadingIcon = {
                                Icon(
                                    imageVector = if (isSelected) Icons.Default.Check else Icons.Default.Add,
                                    contentDescription = null,
                                    modifier = Modifier.size(FilterChipDefaults.IconSize),
                                )
                            },
                            label = {
                                Text(
                                    text = suggestion,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            colors = FilterChipDefaults.filterChipColors(
                                containerColor = AutamedicaTokens.Colors.Background,
                                labelColor = AutamedicaTokens.Colors.TextPrimary,
                                iconColor = AutamedicaTokens.Colors.OrdersVivid,
                                selectedContainerColor = AutamedicaTokens.Colors.OrdersSurface,
                                selectedLabelColor = AutamedicaTokens.Colors.OrdersText,
                                selectedLeadingIconColor = AutamedicaTokens.Colors.OrdersVivid,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = isSelected,
                                borderColor = AutamedicaTokens.Colors.Border,
                                selectedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                                borderWidth = AutamedicaTokens.Sizing.BorderHairline,
                                selectedBorderWidth = AutamedicaTokens.Sizing.BorderInteractive,
                            ),
                        )
                    }
                }
            }

            // Dynamic Inputs
            practices.forEachIndexed { index, practiceText ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = practiceText,
                        onValueChange = { onUpdatePractice(index, it) },
                        label = { Text(stringResource(R.string.doctor_create_order_practice_label, index + 1)) },
                        placeholder = { Text(stringResource(R.string.doctor_create_order_practice_placeholder)) },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedContainerColor = AutamedicaTokens.Colors.Surface,
                            unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                            focusedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                            unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                            focusedLabelColor = AutamedicaTokens.Colors.OrdersText,
                            unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                            unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                        )
                    )

                    if (practices.size > 1) {
                        IconButton(
                            onClick = { onRemovePractice(index) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                Icons.Default.Delete,
                                contentDescription = stringResource(R.string.doctor_create_order_delete_practice_desc),
                                tint = AutamedicaTokens.Colors.DangerVivid,
                            )
                        }
                    }
                }
            }

            OutlinedButton(
                onClick = { onAddPractice("") },
                modifier = Modifier
                    .fillMaxWidth()
                    .minimumInteractiveComponentSize()
                    .heightIn(min = 48.dp),
                shape = AutamedicaTokens.Shapes.Pill,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.OrdersVivid),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = AutamedicaTokens.Colors.OrdersText),
            ) {
                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = stringResource(R.string.doctor_create_order_add_practice),
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun DiagnosisCard(
    diagnosis: String,
    isError: Boolean = false,
    focusRequester: FocusRequester = remember { FocusRequester() },
    onDiagnosisChange: (String) -> Unit,
) {
    val requiredDesc = stringResource(R.string.a11y_required_field)
    Card(
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        border = BorderStroke(
            width = if (isError) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isError) AutamedicaTokens.Colors.DangerVivid else AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = stringResource(R.string.doctor_create_order_diagnosis_title),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            OutlinedTextField(
                value = diagnosis,
                onValueChange = onDiagnosisChange,
                label = { Text(stringResource(R.string.doctor_create_order_diagnosis_label)) },
                placeholder = { Text(stringResource(R.string.doctor_create_order_diagnosis_placeholder)) },
                supportingText = {
                    Text(
                        text = stringResource(R.string.doctor_create_order_diagnosis_supporting),
                        color = if (isError) AutamedicaTokens.Colors.DangerVivid else AutamedicaTokens.Colors.TextMuted,
                    )
                },
                isError = isError,
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester)
                    .semantics { stateDescription = requiredDesc },
                singleLine = false,
                minLines = 2,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = AutamedicaTokens.Colors.Surface,
                    unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                    focusedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                    unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
                    errorLabelColor = AutamedicaTokens.Colors.DangerVivid,
                    focusedLabelColor = AutamedicaTokens.Colors.OrdersText,
                    unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                    unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                )
            )
        }
    }
}

@Composable
private fun PreparationNotesCard(
    notes: String,
    onNotesChange: (String) -> Unit,
) {
    Card(
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = stringResource(R.string.doctor_create_order_notes_title),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            OutlinedTextField(
                value = notes,
                onValueChange = onNotesChange,
                label = { Text(stringResource(R.string.doctor_create_order_notes_label)) },
                placeholder = { Text(stringResource(R.string.doctor_create_order_notes_placeholder)) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = false,
                minLines = 2,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = AutamedicaTokens.Colors.Surface,
                    unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                    focusedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                    unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    focusedLabelColor = AutamedicaTokens.Colors.OrdersText,
                    unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                    unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                )
            )
        }
    }
}

@Composable
private fun OrderErrorBanner(
    message: String,
    action: ClinicalErrorAction,
    onActionClick: (ClinicalErrorAction) -> Unit,
) {
    val actionLabelRes = when (action) {
        ClinicalErrorAction.ACTIVATE_CERTIFICATE -> R.string.clinical_err_action_activate_certificate
        ClinicalErrorAction.REVIEW_PATIENT -> R.string.clinical_err_action_review_patient
        ClinicalErrorAction.RETRY -> R.string.clinical_err_action_retry
        ClinicalErrorAction.NONE -> null
    }
    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = AutamedicaTokens.Colors.DangerTint,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Default.Warning,
                contentDescription = stringResource(R.string.a11y_error_banner_prefix),
                tint = AutamedicaTokens.Colors.DangerVivid,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.DangerText,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f),
            )
            if (actionLabelRes != null) {
                TextButton(
                    onClick = { onActionClick(action) },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = stringResource(actionLabelRes),
                        style = MaterialTheme.typography.labelSmall,
                        color = AutamedicaTokens.Colors.OrdersText,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

@Preview(name = "Order 360dp 1.5x Normal", widthDp = 360, fontScale = 1.5f, showBackground = true)
@Composable
private fun CreateMedicalOrderPreviewNormal() {
    AutamedicaTheme {
        Column(
            modifier = Modifier
                .background(AuBackground)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            DynamicPracticesCard(
                studyType = StudyType.IMAGING,
                practices = listOf("Radiografia de tórax (PA e Perfil)"),
                onUpdatePractice = { _, _ -> },
                onAddPractice = {},
                onRemovePractice = {},
            )
            DiagnosisCard(
                diagnosis = "R05 - Tosse",
                isError = false,
                onDiagnosisChange = {},
            )
        }
    }
}

@Preview(name = "Order 360dp 1.5x Error", widthDp = 360, fontScale = 1.5f, showBackground = true)
@Composable
private fun CreateMedicalOrderPreviewError() {
    AutamedicaTheme {
        Column(
            modifier = Modifier
                .background(AuBackground)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            DiagnosisCard(
                diagnosis = "",
                isError = true,
                onDiagnosisChange = {},
            )
            OrderErrorBanner(
                message = stringResource(R.string.clinical_err_order_issue_failed),
                action = ClinicalErrorAction.RETRY,
                onActionClick = {},
            )
        }
    }
}
