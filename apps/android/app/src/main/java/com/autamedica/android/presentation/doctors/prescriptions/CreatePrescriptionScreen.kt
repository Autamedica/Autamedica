package com.autamedica.android.presentation.doctors.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.COMMON_CIE10_DIAGNOSES
import com.autamedica.android.domain.model.COMMON_MEDICATIONS
import com.autamedica.android.domain.model.Cie10Item
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenDrugInput
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.model.resolveClinicalJurisdictionState
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.components.EventualPatientDniSelectorCard
import com.autamedica.android.presentation.doctors.components.MemedPrescriberWebView
import com.autamedica.android.presentation.doctors.components.ShareDocumentToPatientButton
import com.autamedica.android.presentation.theme.*
import kotlinx.coroutines.launch
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreatePrescriptionScreen(
    patientId: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    renewFromPrescriptionId: String = "",
    onOpenCertificateSetup: () -> Unit = {},
    viewModel: DoctorPrescriptionsViewModel = hiltViewModel(),
    clinicalVademecumViewModel: ClinicalVademecumViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val clinicalVademecumState by clinicalVademecumViewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val coroutineScope = rememberCoroutineScope()
    val diagnosisFocusRequester = remember { FocusRequester() }

    val jurisdictionState = resolveClinicalJurisdictionState(
        eligibility = uiState.doctorEligibility,
        isLoadingEligibility = uiState.isLoadingEligibility,
    )
    val isBrazil = jurisdictionState == ClinicalJurisdictionResolution.BR
    val isArgentina = jurisdictionState == ClinicalJurisdictionResolution.AR
    val effectivePatientId = uiState.selectedPatient?.patientId
        ?: uiState.patientId.takeIf { it.isNotBlank() }

    LaunchedEffect(patientId, renewFromPrescriptionId) {
        viewModel.initCreatePrescription(patientId, renewFromPrescriptionId)
    }

    LaunchedEffect(
        effectivePatientId,
        uiState.allComedications,
        uiState.patientSafetyContext,
        uiState.items.map { it.vademecumDrugId to it.medicationName },
    ) {
        clinicalVademecumViewModel.onRegimenContextUpdated(
            patientId = effectivePatientId,
            prescriptionMedicationIds = uiState.items.mapNotNull { it.vademecumDrugId },
            manualComedications = uiState.allComedications,
            patientContext = uiState.patientSafetyContext,
        )
    }

    LaunchedEffect(uiState.isDiagnosisValidationError) {
        if (uiState.isDiagnosisValidationError) {
            scrollState.animateScrollTo(scrollState.maxValue)
            runCatching { diagnosisFocusRequester.requestFocus() }
        }
    }

    Scaffold(
        modifier = modifier,
        containerColor = AuBackground,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Column {
                            Text(
                                text = stringResource(R.string.doctor_create_rx_title),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                            val headerJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
                                countryCode = uiState.doctorEligibility?.countryCode,
                                doctorLicense = uiState.doctorEligibility?.doctorLicense,
                            )
                            Text(
                                text = stringResource(
                                    com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                        .prescriptionCreateSubtitleRes(headerJurisdiction)
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                            )
                        }
                    },
                    navigationIcon = {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = stringResource(R.string.doctor_create_rx_action_back),
                                tint = AuTextPrimary,
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = AuSurface),
                )
                HorizontalDivider(color = AuBorder)
            }
        },
        bottomBar = {
            Surface(
                color = AuSurface,
                border = BorderStroke(1.dp, AuInputBorder.copy(alpha = 0.35f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    val createErrorText = when {
                        uiState.createErrorResId != null -> stringResource(
                            uiState.createErrorResId!!,
                            *uiState.createErrorArgs.toTypedArray(),
                        )
                        uiState.createError != null -> uiState.createError
                        else -> null
                    }
                    createErrorText?.let { err ->
                        PrescriptionErrorBanner(
                            message = err,
                            action = uiState.createErrorAction,
                            onActionClick = { action ->
                                when (action) {
                                    ClinicalErrorAction.ACTIVATE_CERTIFICATE -> onOpenCertificateSetup()
                                    ClinicalErrorAction.REVIEW_PATIENT -> {
                                        viewModel.onPatientSelectorExpandedChange(true)
                                        coroutineScope.launch { scrollState.animateScrollTo(0) }
                                    }
                                    ClinicalErrorAction.RETRY -> {
                                        when (jurisdictionState) {
                                            ClinicalJurisdictionResolution.BR -> viewModel.openMemedForBrazil()
                                            ClinicalJurisdictionResolution.AR -> viewModel.onSubmitPrescription()
                                            ClinicalJurisdictionResolution.LOADING,
                                            ClinicalJurisdictionResolution.UNRESOLVED, -> viewModel.loadEligibility()
                                        }
                                    }
                                    ClinicalErrorAction.NONE -> Unit
                                }
                            },
                        )
                    }

                    val canIssue = com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
                        .canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)

                    when (jurisdictionState) {
                        ClinicalJurisdictionResolution.BR -> {
                            Button(
                                onClick = { viewModel.openMemedForBrazil() },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .minimumInteractiveComponentSize()
                                    .heightIn(min = 52.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PrimaryDark,
                                    contentColor = Color.White,
                                ),
                                enabled = !uiState.isOpeningMemed && canIssue,
                            ) {
                                if (uiState.isOpeningMemed) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(20.dp),
                                        color = Color.White,
                                        strokeWidth = 2.dp
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(stringResource(R.string.doctor_create_rx_memed_opening), fontWeight = FontWeight.Bold)
                                } else {
                                    Icon(Icons.Outlined.HealthAndSafety, contentDescription = null, modifier = Modifier.size(20.dp))
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(stringResource(R.string.doctor_create_rx_memed_btn), fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        ClinicalJurisdictionResolution.AR -> {
                            Button(
                                onClick = { viewModel.onSubmitPrescription() },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .minimumInteractiveComponentSize()
                                    .heightIn(min = 52.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PrimaryDark,
                                    contentColor = Color.White,
                                ),
                                enabled = !uiState.isSubmitting && canIssue,
                            ) {
                                if (uiState.isSubmitting) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(20.dp),
                                        color = Color.White,
                                        strokeWidth = 2.dp
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(stringResource(R.string.doctor_create_rx_submitting))
                                } else {
                                    Icon(Icons.Outlined.HealthAndSafety, contentDescription = null, modifier = Modifier.size(20.dp))
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(stringResource(R.string.doctor_create_rx_submit_button), fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        ClinicalJurisdictionResolution.LOADING -> {
                            Button(
                                onClick = {},
                                enabled = false,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .minimumInteractiveComponentSize()
                                    .heightIn(min = 52.dp),
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Text(stringResource(R.string.doctor_eligibility_verifying_title), fontWeight = FontWeight.SemiBold)
                            }
                        }
                        ClinicalJurisdictionResolution.UNRESOLVED -> {
                            Button(
                                onClick = { viewModel.loadEligibility() },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .minimumInteractiveComponentSize()
                                    .heightIn(min = 52.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PrimaryDark,
                                    contentColor = Color.White,
                                ),
                            ) {
                                Text(stringResource(R.string.doctor_eligibility_retry_action), fontWeight = FontWeight.Bold)
                            }
                        }
                    }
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
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // 1. SISA / REFEPS / CFM Regulatory Verification Status Banner (fail-closed)
            DoctorRegulatoryBanner(
                eligibility = uiState.doctorEligibility,
                isLoadingEligibility = uiState.isLoadingEligibility,
                onRetryEligibility = { viewModel.loadEligibility() },
            )

            // 2. Patient Selector Card (Remote cursor-paginated search + DNI/CPF eventual lookup)
            EventualPatientDniSelectorCard(
                selectedPatient = uiState.selectedPatient,
                selectorState = uiState.patientSelector,
                isLoadingPatients = uiState.isLoadingPatients,
                searchQuery = uiState.patientSelector.searchQuery,
                onSearchQueryChange = viewModel::onPatientSelectorQueryChange,
                expanded = uiState.patientSelector.isSheetOpen,
                onExpandedChange = viewModel::onPatientSelectorExpandedChange,
                onSelectPatient = viewModel::onSelectPatient,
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

            if (isBrazil) {
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = PrimaryContainer.copy(alpha = 0.45f)),
                    border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.3f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.HealthAndSafety,
                                contentDescription = null,
                                tint = PrimaryDark,
                                modifier = Modifier.size(20.dp),
                            )
                            Text(
                                text = stringResource(R.string.doctor_create_rx_br_icp_card_title),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                        }
                        Text(
                            text = stringResource(R.string.doctor_create_rx_br_icp_card_body),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                }

                FullTreatmentSafetySection(
                    uiState = uiState,
                    isBrazil = isBrazil,
                    onComedicationQueryChange = viewModel::onManualComedicationQueryChanged,
                    onAddComedication = viewModel::onAddManualComedication,
                    onRemoveManualComedication = viewModel::onRemoveManualComedication,
                    onUpdateSafetyContext = viewModel::onUpdatePatientSafetyContext,
                    onOverrideReasonChange = viewModel::onSafetyOverrideReasonChanged,
                    onApplyAlternative = null,
                )
            } else if (isArgentina) {
                // Single Argentina clinical search + fail-closed gate (APPROVED_FOR_PUBLICATION + full regimen + evaluationGeneration)
                ClinicalVademecumSection(
                    state = clinicalVademecumState,
                    onQueryChanged = clinicalVademecumViewModel::onQueryChanged,
                    onSearch = clinicalVademecumViewModel::search,
                    onSelectItem = { item ->
                        clinicalVademecumViewModel.selectItem(item, effectivePatientId)
                    },
                    onLoadMore = clinicalVademecumViewModel::loadMore,
                    onAddSelected = { item ->
                        viewModel.onApplyApprovedClinicalMedication(
                            item = item,
                            sheetStatus = clinicalVademecumState.sheetStatus,
                            clinicalSheet = clinicalVademecumState.clinicalSheet,
                            isEvaluating = clinicalVademecumState.isEvaluating,
                            evaluation = clinicalVademecumState.evaluation,
                            evaluationMessage = clinicalVademecumState.evaluationMessage,
                            expectedPatientId = effectivePatientId,
                        )
                    },
                )

                // 3. Medications Section (Farmalink AR enforces 1 medication per electronic Rx;
                //    posology & dosing for the clinically verified candidate)
                Text(
                    text = stringResource(R.string.doctor_create_rx_items_section_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary
                )

                uiState.items.forEachIndexed { index, itemState ->
                    MedicationItemFormCard(
                        itemNumber = index + 1,
                        canDelete = uiState.items.size > 1,
                        itemState = itemState,
                        useSingleExternalVademecumSearch = true,
                        onClearMedication = {
                            viewModel.onClearMedicationSelection(index)
                            clinicalVademecumViewModel.clearSelection()
                        },
                        vademecumSuggestions = emptyList(),
                        onSelectVademecumIngredient = {},
                        onMedicationNameChange = { viewModel.onMedicationNameChanged(index, it) },
                        onGenericNameChange = { viewModel.onGenericNameChanged(index, it) },
                        onDosageChange = { viewModel.onDosageChanged(index, it) },
                        onFrequencyChange = { viewModel.onFrequencyChanged(index, it) },
                        onDurationChange = { viewModel.onDurationChanged(index, it) },
                        onInstructionsChange = { viewModel.onInstructionsChanged(index, it) },
                        onDelete = { viewModel.onRemoveMedicationItem(index) },
                    )
                }

                // Intentional Farmalink AR constraint: official AR e-prescriptions emit 1 item per Rx
                // (doctor_create_rx_farmalink_single_item_note). Full multi-drug interaction/guardia
                // validation still evaluates all baseline medications + anamnesis via Guardia below;
                // BR continues using the separate Memed / ICP-Brasil flow above.
                val maxMedicationItems = 1
                if (uiState.items.size < maxMedicationItems) {
                    OutlinedButton(
                        onClick = { viewModel.onAddMedicationItem() },
                        modifier = Modifier
                            .fillMaxWidth()
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 48.dp),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, PrimaryDark),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = PrimaryDark),
                    ) {
                        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.doctor_create_rx_add_medication, uiState.items.size),
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                } else {
                    Text(
                        text = stringResource(R.string.doctor_create_rx_farmalink_single_item_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                }

                // 4. Full-Treatment Clinical Safety Review (active prescriptions + anamnesis + computable context)
                FullTreatmentSafetySection(
                    uiState = uiState,
                    isBrazil = isBrazil,
                    onComedicationQueryChange = viewModel::onManualComedicationQueryChanged,
                    onAddComedication = viewModel::onAddManualComedication,
                    onRemoveManualComedication = viewModel::onRemoveManualComedication,
                    onUpdateSafetyContext = viewModel::onUpdatePatientSafetyContext,
                    onOverrideReasonChange = viewModel::onSafetyOverrideReasonChanged,
                    onApplyAlternative = { _, altInnEs ->
                        // Alternatives must pass through the same approved-sheet & full-regimen gate.
                        clinicalVademecumViewModel.searchAndFocus(altInnEs)
                    },
                )

                // 5. Clinical Diagnosis Section (CIE-10)
                DiagnosisSelectorSection(
                    currentDiagnosis = uiState.diagnosis,
                    isError = uiState.isDiagnosisValidationError,
                    focusRequester = diagnosisFocusRequester,
                    onDiagnosisChange = { diag, code -> viewModel.onDiagnosisChanged(diag, code) }
                )

                // 6. Notes / Observations
                OutlinedTextField(
                    value = uiState.notes,
                    onValueChange = viewModel::onNotesChanged,
                    label = { Text(stringResource(R.string.doctor_create_rx_notes_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_notes_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 2,
                    maxLines = 4,
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = AuSurface,
                        unfocusedContainerColor = AuSurface,
                        focusedBorderColor = PrimaryDark,
                        unfocusedBorderColor = AuInputBorder,
                        focusedLabelColor = PrimaryDark,
                        unfocusedLabelColor = AuTextSecondary,
                        unfocusedPlaceholderColor = AuTextSecondary,
                    )
                )
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    // Success Modal Dialog
    uiState.createdPrescription?.let { created ->
        AlertDialog(
            onDismissRequest = { /* Require explicit action */ },
            icon = {
                Icon(
                    imageVector = Icons.Outlined.CheckCircle,
                    contentDescription = null,
                    tint = AuSuccessText,
                    modifier = Modifier.size(48.dp)
                )
            },
            title = {
                Text(
                    text = stringResource(R.string.doctor_create_rx_success_title),
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                )
            },
            text = {
                Column(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = stringResource(R.string.doctor_create_rx_success_body),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary
                    )

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = AuSurfaceHover,
                        border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.3f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_create_rx_cuir_label),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = created.cuir ?: created.id,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = PrimaryDark
                            )
                            TextButton(
                                onClick = {
                                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", created.cuir ?: created.id))
                                    Toast.makeText(context, context.getString(R.string.doctor_create_rx_cuir_copied_toast), Toast.LENGTH_SHORT).show()
                                },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp), tint = PrimaryDark)
                                    Text(
                                        text = stringResource(R.string.doctor_create_rx_copy_cuir),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = PrimaryDark,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                    }

                    ShareDocumentToPatientButton(
                        patient = uiState.selectedPatient,
                        documentTitle = stringResource(R.string.doctor_create_rx_share_title),
                        cuir = created.cuir ?: created.id,
                        context = context,
                    )

                    Text(
                        text = stringResource(R.string.doctor_create_rx_success_validity),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.clearCreatedPrescription()
                        onBack()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = 48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = PrimaryDark, contentColor = Color.White)
                ) {
                    Text(stringResource(R.string.doctor_create_rx_success_button))
                }
            }
        )
    }

    uiState.memedSession?.let { memedSession ->
        MemedPrescriberWebView(
            exchangeUrl = memedSession.exchangeUrl,
            onRetryHandoff = viewModel::retryMemedHandoff,
            onClose = { viewModel.onMemedClosed() },
        )
    }
}

@Composable
private fun DoctorRegulatoryBanner(
    eligibility: com.autamedica.android.domain.model.DoctorEligibility?,
    isLoadingEligibility: Boolean = false,
    onRetryEligibility: (() -> Unit)? = null,
) {
    if (isLoadingEligibility) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = PrimaryContainer,
            border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.35f)),
            modifier = Modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Polite },
        ) {
            Row(
                modifier = Modifier.padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    color = PrimaryDark,
                    strokeWidth = 2.dp,
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_eligibility_verifying_title),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = PrimaryDark,
                    )
                    Text(
                        text = stringResource(R.string.doctor_eligibility_verifying_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                }
            }
        }
        return
    }

    if (eligibility == null) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = ErrorContainer,
            border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.35f)),
            modifier = Modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Assertive },
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Warning,
                        contentDescription = null,
                        tint = AuDangerText,
                        modifier = Modifier.size(20.dp),
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.doctor_eligibility_unresolved_title),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = AuDangerText,
                        )
                        Text(
                            text = stringResource(R.string.doctor_eligibility_unresolved_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                }
                if (onRetryEligibility != null) {
                    OutlinedButton(
                        onClick = onRetryEligibility,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 48.dp),
                        border = BorderStroke(1.dp, AuDangerText),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = AuDangerText),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_eligibility_retry_action),
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
        return
    }

    val isEligible = eligibility.isEligible
    val license = eligibility.doctorLicense ?: stringResource(R.string.doctor_create_rx_regulatory_registered)
    val jurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
        countryCode = eligibility.countryCode,
        doctorLicense = eligibility.doctorLicense,
    )

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (isEligible) SuccessContainer else ErrorContainer,
        border = BorderStroke(1.dp, if (isEligible) AuSuccessText.copy(alpha = 0.35f) else AuDangerText.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Icon(
                imageVector = if (isEligible) Icons.Outlined.CheckCircle else Icons.Default.Warning,
                contentDescription = null,
                tint = if (isEligible) AuSuccessText else AuDangerText,
                modifier = Modifier.size(20.dp)
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isEligible) {
                        stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .prescriptionEligibleTitleRes(jurisdiction)
                        )
                    } else {
                        stringResource(R.string.doctor_create_rx_regulatory_not_eligible_title)
                    },
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = if (isEligible) AuSuccessText else AuDangerText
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
                    color = AuTextSecondary
                )
            }
        }
    }
}

@Composable
private fun PrescriptionErrorBanner(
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
        shape = RoundedCornerShape(8.dp),
        color = ErrorContainer,
        border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.45f)),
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
                tint = AuDangerText,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = AuDangerText,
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
                        color = PrimaryDark,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MedicationItemFormCard(
    itemNumber: Int,
    canDelete: Boolean,
    itemState: PrescriptionItemFormState,
    useSingleExternalVademecumSearch: Boolean = false,
    onClearMedication: () -> Unit = {},
    vademecumSuggestions: List<VademecumIngredientSuggestion> = emptyList(),
    onSelectVademecumIngredient: (VademecumIngredientSuggestion) -> Unit = {},
    onMedicationNameChange: (String) -> Unit,
    onGenericNameChange: (String) -> Unit,
    onDosageChange: (String) -> Unit,
    onFrequencyChange: (String) -> Unit,
    onDurationChange: (String) -> Unit,
    onInstructionsChange: (String) -> Unit,
    onDelete: () -> Unit,
) {
    var medicationSuggestionsExpanded by remember { mutableStateOf(false) }
    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedContainerColor = AuSurface,
        unfocusedContainerColor = AuSurface,
        focusedBorderColor = PrimaryDark,
        unfocusedBorderColor = AuInputBorder,
        focusedLabelColor = PrimaryDark,
        unfocusedLabelColor = AuTextSecondary,
        unfocusedPlaceholderColor = AuTextSecondary,
    )

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = AuSurface,
        border = BorderStroke(1.dp, AuInputBorder.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Outlined.Medication, contentDescription = null, tint = PrimaryDark, modifier = Modifier.size(18.dp))
                    Text(
                        text = stringResource(R.string.doctor_create_rx_medication_item_title, itemNumber),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AuTextPrimary
                    )
                }
                if (canDelete) {
                    IconButton(
                        onClick = onDelete,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            Icons.Default.Delete,
                            contentDescription = stringResource(R.string.doctor_create_rx_delete_item_desc),
                            tint = AuDangerText,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }

            HorizontalDivider(color = AuInputBorder.copy(alpha = 0.25f))

            // 1. Medication Name (single upstream Vademecum search in AR; inline fallback when disabled)
            if (useSingleExternalVademecumSearch) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = AuSurfaceHover,
                    border = BorderStroke(1.dp, AuInputBorder.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = itemState.medicationName.ifBlank {
                                    stringResource(R.string.doctor_create_rx_no_med_selected)
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (itemState.medicationName.isNotBlank()) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (itemState.medicationName.isNotBlank()) AuTextPrimary else AuTextSecondary,
                            )
                            Text(
                                text = if (itemState.medicationName.isNotBlank()) {
                                    itemState.genericName.takeIf { it.isNotBlank() && !it.equals(itemState.medicationName, ignoreCase = true) }
                                        ?: stringResource(R.string.doctor_create_rx_vademecum_validated)
                                } else {
                                    stringResource(R.string.doctor_create_rx_vademecum_hint)
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                            )
                        }
                        if (itemState.medicationName.isNotBlank()) {
                            TextButton(onClick = onClearMedication) {
                                Text(stringResource(R.string.doctor_create_rx_med_change), color = PrimaryDark)
                            }
                        }
                    }
                }
            } else {
                Column {
                    OutlinedTextField(
                        value = itemState.medicationName,
                        onValueChange = {
                            onMedicationNameChange(it)
                            medicationSuggestionsExpanded = it.isNotBlank() && it.length >= 2
                        },
                        label = { Text(stringResource(R.string.doctor_create_rx_med_name_label)) },
                        placeholder = { Text(stringResource(R.string.doctor_create_rx_med_name_placeholder)) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = fieldColors,
                    )

                    if (medicationSuggestionsExpanded) {
                        val suggestions = remember(itemState.medicationName) {
                            val q = itemState.medicationName.lowercase()
                            COMMON_MEDICATIONS.filter { it.lowercase().contains(q) }.take(4)
                        }
                        if (vademecumSuggestions.isNotEmpty() || suggestions.isNotEmpty()) {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = AuSurfaceHover,
                                border = BorderStroke(1.dp, AuInputBorder.copy(alpha = 0.4f)),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 4.dp)
                            ) {
                                Column {
                                    vademecumSuggestions.take(5).forEach { vSuggestion ->
                                        TextButton(
                                            onClick = {
                                                onSelectVademecumIngredient(vSuggestion)
                                                medicationSuggestionsExpanded = false
                                            },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .minimumInteractiveComponentSize(),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                        ) {
                                            Column(modifier = Modifier.fillMaxWidth()) {
                                                Text(
                                                    text = "${vSuggestion.innEs}${if (vSuggestion.dcbPt != null && !vSuggestion.dcbPt.equals(vSuggestion.innEs, true)) " · ${vSuggestion.dcbPt}" else ""}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = PrimaryDark,
                                                )
                                                if (vSuggestion.category.isNotBlank()) {
                                                    Text(
                                                        text = vSuggestion.category,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = AuTextSecondary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    suggestions.forEach { suggestion ->
                                        TextButton(
                                            onClick = {
                                                onMedicationNameChange(suggestion)
                                                medicationSuggestionsExpanded = false
                                            },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .minimumInteractiveComponentSize(),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                        ) {
                                            Text(
                                                text = suggestion,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = AuTextPrimary,
                                                modifier = Modifier.fillMaxWidth()
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 2. Dosage + Preset Chips (FlowRow + FilterChip with selected state)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = itemState.dosage,
                    onValueChange = onDosageChange,
                    label = { Text(stringResource(R.string.doctor_create_rx_dosage_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_dosage_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    stringArrayResource(R.array.rx_dosage_presets).forEach { preset ->
                        SelectablePresetChip(
                            text = preset,
                            selected = itemState.dosage.trim().equals(preset, ignoreCase = true),
                            onClick = { onDosageChange(preset) },
                        )
                    }
                }
            }

            // 3. Frequency + Preset Chips (FlowRow + FilterChip with selected state)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = itemState.frequency,
                    onValueChange = onFrequencyChange,
                    label = { Text(stringResource(R.string.doctor_create_rx_frequency_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_frequency_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    stringArrayResource(R.array.rx_frequency_presets).forEach { preset ->
                        SelectablePresetChip(
                            text = preset,
                            selected = itemState.frequency.trim().equals(preset, ignoreCase = true),
                            onClick = { onFrequencyChange(preset) },
                        )
                    }
                }
            }

            // 4. Duration + Preset Chips (FlowRow + FilterChip with selected state)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = itemState.duration,
                    onValueChange = onDurationChange,
                    label = { Text(stringResource(R.string.doctor_create_rx_duration_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_duration_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    stringArrayResource(R.array.rx_duration_presets).forEach { preset ->
                        SelectablePresetChip(
                            text = preset,
                            selected = itemState.duration.trim().equals(preset, ignoreCase = true),
                            onClick = { onDurationChange(preset) },
                        )
                    }
                }
            }

            // 5. Instructions / Posología
            OutlinedTextField(
                value = itemState.instructions,
                onValueChange = onInstructionsChange,
                label = { Text(stringResource(R.string.doctor_create_rx_instructions_label)) },
                placeholder = { Text(stringResource(R.string.doctor_create_rx_instructions_placeholder)) },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                colors = fieldColors,
            )
        }
    }
}

@Composable
private fun DiagnosisSelectorSection(
    currentDiagnosis: String,
    isError: Boolean = false,
    focusRequester: FocusRequester = remember { FocusRequester() },
    onDiagnosisChange: (diagnosis: String, code: String?) -> Unit,
) {
    var diagSuggestionsExpanded by remember { mutableStateOf(false) }
    val requiredDesc = stringResource(R.string.a11y_required_field)

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = AuSurface,
        border = BorderStroke(1.dp, if (isError) AuDangerText else AuInputBorder.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = stringResource(R.string.doctor_create_rx_diagnosis_title),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
            )

            OutlinedTextField(
                value = currentDiagnosis,
                onValueChange = {
                    onDiagnosisChange(it, null)
                    diagSuggestionsExpanded = it.isNotBlank() && it.length >= 2
                },
                label = { Text(stringResource(R.string.doctor_create_rx_diagnosis_label)) },
                placeholder = { Text(stringResource(R.string.doctor_create_rx_diagnosis_placeholder)) },
                supportingText = {
                    Text(
                        text = stringResource(R.string.doctor_create_rx_diagnosis_supporting),
                        color = if (isError) AuDangerText else AuTextSecondary,
                    )
                },
                isError = isError,
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester)
                    .semantics { stateDescription = requiredDesc },
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = AuSurface,
                    unfocusedContainerColor = AuSurface,
                    focusedBorderColor = PrimaryDark,
                    unfocusedBorderColor = AuInputBorder,
                    errorBorderColor = AuDangerText,
                    errorLabelColor = AuDangerText,
                    focusedLabelColor = PrimaryDark,
                    unfocusedLabelColor = AuTextSecondary,
                    unfocusedPlaceholderColor = AuTextSecondary,
                )
            )

            if (diagSuggestionsExpanded) {
                val suggestions = remember(currentDiagnosis) {
                    val q = currentDiagnosis.lowercase()
                    COMMON_CIE10_DIAGNOSES.filter {
                        it.description.lowercase().contains(q) || it.code.lowercase().contains(q)
                    }.take(4)
                }

                if (suggestions.isNotEmpty()) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = AuSurfaceHover,
                        border = BorderStroke(1.dp, AuInputBorder.copy(alpha = 0.4f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column {
                            suggestions.forEach { cieItem ->
                                TextButton(
                                    onClick = {
                                        onDiagnosisChange(cieItem.description, cieItem.code)
                                        diagSuggestionsExpanded = false
                                    },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .minimumInteractiveComponentSize(),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = cieItem.description,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = AuTextPrimary,
                                            modifier = Modifier.weight(1f),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Surface(
                                            shape = RoundedCornerShape(4.dp),
                                            color = PrimaryContainer,
                                        ) {
                                            Text(
                                                text = cieItem.code,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = PrimaryDark,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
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

@Composable
private fun SelectablePresetChip(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        modifier = Modifier.minimumInteractiveComponentSize(),
        leadingIcon = if (selected) {
            {
                Icon(
                    imageVector = Icons.Default.Check,
                    contentDescription = null,
                    modifier = Modifier.size(FilterChipDefaults.IconSize),
                )
            }
        } else {
            null
        },
        label = {
            Text(
                text = text,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            )
        },
        shape = RoundedCornerShape(10.dp),
        colors = FilterChipDefaults.filterChipColors(
            containerColor = AuBackground,
            labelColor = AuTextPrimary,
            selectedContainerColor = PrimaryContainer,
            selectedLabelColor = PrimaryDark,
            selectedLeadingIconColor = PrimaryDark,
        ),
        border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = selected,
            borderColor = AuInputBorder,
            selectedBorderColor = PrimaryDark,
            borderWidth = 1.dp,
            selectedBorderWidth = 1.5.dp,
        ),
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FullTreatmentSafetySection(
    uiState: DoctorPrescriptionsUiState,
    isBrazil: Boolean = false,
    onComedicationQueryChange: (String) -> Unit,
    onAddComedication: (String, String?) -> Unit,
    onRemoveManualComedication: (Int) -> Unit,
    onUpdateSafetyContext: ((GuardiaPatientContextInput) -> GuardiaPatientContextInput) -> Unit,
    onOverrideReasonChange: (String) -> Unit,
    onApplyAlternative: ((drugId: String, innEs: String) -> Unit)?,
) {
    val configuration = LocalConfiguration.current
    val displayLocale = remember(isBrazil, configuration) {
        if (isBrazil) {
            Locale.forLanguageTag("pt-BR")
        } else {
            configuration.locales.takeIf { it.size() > 0 }?.get(0) ?: Locale.getDefault()
        }
    }
    var egfrText by remember(uiState.patientSafetyContext.egfrMlMin) {
        mutableStateOf(uiState.patientSafetyContext.egfrMlMin?.toInt()?.toString().orEmpty())
    }

    val eval = uiState.regimenEvaluation
    val containerColor = when (eval?.overallDecision) {
        GuardiaDecisionTier.CONTRAINDICATED, GuardiaDecisionTier.MAJOR_ACTION_REQUIRED -> ErrorContainer.copy(alpha = 0.7f)
        GuardiaDecisionTier.MODERATE_MONITOR -> AuSurfaceHover
        else -> AuSurface
    }
    val borderColor = when (eval?.overallDecision) {
        GuardiaDecisionTier.CONTRAINDICATED, GuardiaDecisionTier.MAJOR_ACTION_REQUIRED -> AuDangerText.copy(alpha = 0.55f)
        GuardiaDecisionTier.CLEAR -> AuSuccessText.copy(alpha = 0.45f)
        else -> AuInputBorder.copy(alpha = 0.4f)
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = containerColor,
        border = BorderStroke(1.dp, borderColor),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = if (eval?.overallDecision?.isBlockingOrRequiresOverride == true) {
                        Icons.Default.Warning
                    } else {
                        Icons.Outlined.HealthAndSafety
                    },
                    contentDescription = null,
                    tint = if (eval?.overallDecision?.isBlockingOrRequiresOverride == true) AuDangerText else PrimaryDark,
                    modifier = Modifier.size(20.dp),
                )
                Text(
                    text = stringResource(R.string.doctor_create_rx_safety_panel_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                    modifier = Modifier.weight(1f),
                )
                if (uiState.isEvaluatingRegimen || uiState.isLoadingTreatmentContext) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = PrimaryDark)
                }
            }

            // 1. Concomitant active medications (from previous prescriptions + anamnesis + manual additions)
            Text(
                text = stringResource(R.string.doctor_create_rx_safety_comed_label),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = AuTextSecondary,
            )

            if (uiState.allComedications.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    uiState.baselineComedications.forEach { med ->
                        InputChip(
                            selected = true,
                            onClick = {},
                            label = {
                                Text(
                                    text = "${med.rawName}${med.dosage?.let { " $it" }.orEmpty()}",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                        )
                    }
                    uiState.manualComedications.forEachIndexed { idx, med ->
                        InputChip(
                            selected = true,
                            onClick = { onRemoveManualComedication(idx) },
                            trailingIcon = {
                                Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(14.dp))
                            },
                            label = {
                                Text(
                                    text = med.rawName,
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                        )
                    }
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = uiState.manualComedicationInput,
                    onValueChange = onComedicationQueryChange,
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_safety_comed_placeholder)) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(10.dp),
                )
                FilledTonalButton(
                    onClick = { onAddComedication(uiState.manualComedicationInput, null) },
                    enabled = uiState.manualComedicationInput.trim().length >= 2,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(stringResource(R.string.doctor_create_rx_safety_add_comed))
                }
            }

            if (uiState.comedicationSuggestions.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    uiState.comedicationSuggestions.take(4).forEach { sug ->
                        val localizedName = VademecumGuardiaLocalizer.drugName(
                            innEs = sug.innEs,
                            dcbPt = sug.dcbPt,
                            locale = displayLocale,
                        )
                        TextButton(
                            onClick = { onAddComedication(localizedName, sug.id) },
                            modifier = Modifier.fillMaxWidth(),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text(
                                text = VademecumGuardiaLocalizer.suggestionLabel(sug, displayLocale),
                                style = MaterialTheme.typography.bodySmall,
                                color = PrimaryDark,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
            }

            // 2. Computable patient safety context chips & eGFR
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                SelectablePresetChip(
                    text = stringResource(R.string.doctor_create_rx_safety_pregnant),
                    selected = uiState.patientSafetyContext.isPregnant,
                    onClick = {
                        onUpdateSafetyContext { it.copy(isPregnant = !it.isPregnant) }
                    },
                )
                SelectablePresetChip(
                    text = stringResource(R.string.doctor_create_rx_safety_lactating),
                    selected = uiState.patientSafetyContext.isLactating,
                    onClick = {
                        onUpdateSafetyContext { it.copy(isLactating = !it.isLactating) }
                    },
                )
                SelectablePresetChip(
                    text = stringResource(R.string.doctor_create_rx_safety_hepatic_label),
                    selected = !uiState.patientSafetyContext.hepaticChildPugh.isNullOrBlank(),
                    onClick = {
                        onUpdateSafetyContext {
                            val next = if (it.hepaticChildPugh.isNullOrBlank()) "severe" else null
                            it.copy(hepaticChildPugh = next)
                        }
                    },
                )
            }

            OutlinedTextField(
                value = egfrText,
                onValueChange = { raw ->
                    val filtered = raw.filter { ch -> ch.isDigit() }
                    egfrText = filtered
                    val parsed = filtered.toDoubleOrNull()
                    onUpdateSafetyContext { it.copy(egfrMlMin = parsed, crclMlMin = parsed) }
                },
                label = { Text(stringResource(R.string.doctor_create_rx_safety_egfr_label)) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(10.dp),
            )

            // 3. Full-Treatment Evaluation Result Rendering
            if (uiState.regimenEvaluationError != null) {
                val errorText = if (uiState.regimenEvaluationError.isBlank()) {
                    stringResource(R.string.doctor_create_rx_safety_eval_failed)
                } else {
                    stringResource(R.string.doctor_create_rx_safety_offline_error, uiState.regimenEvaluationError)
                }
                Text(
                    text = errorText,
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                )
            } else if (eval != null) {
                when (eval.overallDecision) {
                    GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL -> {
                        Text(
                            text = stringResource(
                                R.string.doctor_create_rx_safety_pending_approval,
                                eval.pendingApprovalCount,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = AuTextSecondary,
                        )
                    }
                    GuardiaDecisionTier.INCOMPLETE_COVERAGE -> {
                        val missing = eval.unresolvedItems.joinToString(", ") { it.rawName }
                        Text(
                            text = stringResource(
                                R.string.doctor_create_rx_safety_incomplete_coverage,
                                missing,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                    GuardiaDecisionTier.CLEAR -> {
                        if (eval.resolvedCount > 0) {
                            Text(
                                text = stringResource(
                                    R.string.doctor_create_rx_safety_verified_clear,
                                    eval.resolvedCount,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = AuSuccessText,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                    else -> Unit
                }

                eval.interactions.forEach { inter ->
                    val localizedInter = VademecumGuardiaLocalizer.localizeInteraction(inter, displayLocale)
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = AuSurface,
                        border = BorderStroke(
                            1.dp,
                            if (inter.severityTier in setOf("contraindicated", "major_action_required")) AuDangerText else PrimaryDark,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                text = localizedInter.header,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = if (inter.severityTier in setOf("contraindicated", "major_action_required")) AuDangerText else AuTextPrimary,
                            )
                            Text(text = localizedInter.consequence, style = MaterialTheme.typography.bodySmall, color = AuTextPrimary)
                            Text(
                                text = stringResource(
                                    R.string.doctor_create_rx_safety_conduct_label,
                                    localizedInter.actionNow,
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                            )
                        }
                    }
                }

                eval.duplicationAlerts.forEach { dup ->
                    val localizedDup = VademecumGuardiaLocalizer.localizeDuplication(dup, displayLocale)
                    Text(
                        text = "• ${localizedDup.label}: ${localizedDup.message}",
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                        color = AuDangerText,
                    )
                }

                eval.patientContextAlerts.forEach { ctx ->
                    val localizedCtx = VademecumGuardiaLocalizer.localizeContextAlert(ctx, displayLocale)
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = AuSurface,
                        border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.6f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                text = localizedCtx.header,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = AuDangerText,
                            )
                            Text(text = localizedCtx.consequence, style = MaterialTheme.typography.bodySmall, color = AuTextPrimary)
                            Text(
                                text = stringResource(
                                    R.string.doctor_create_rx_safety_adjustment_action,
                                    localizedCtx.doseAdjustmentRule,
                                    localizedCtx.actionNow,
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                            )
                        }
                    }
                }

                eval.guardiaRedFlagAdrs.take(3).forEach { adr ->
                    val localizedAdr = VademecumGuardiaLocalizer.localizeAdr(adr, displayLocale)
                    Text(
                        text = stringResource(
                            R.string.doctor_create_rx_safety_ram_watch,
                            localizedAdr.drugName,
                            localizedAdr.reactionName,
                            localizedAdr.actionNow,
                        ),
                        style = MaterialTheme.typography.labelSmall,
                        color = AuTextSecondary,
                    )
                }

                if (eval.justifiedAlternatives.isNotEmpty() && onApplyAlternative != null) {
                    Text(
                        text = stringResource(R.string.doctor_create_rx_safety_alternatives_title),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = PrimaryDark,
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        eval.justifiedAlternatives.take(4).forEach { alt ->
                            val altName = VademecumGuardiaLocalizer.drugName(
                                innEs = alt.alternativeInnEs,
                                locale = displayLocale,
                            )
                            AssistChip(
                                onClick = { onApplyAlternative(alt.alternativeDrugId, alt.alternativeInnEs) },
                                label = {
                                    Text(
                                        stringResource(
                                            R.string.doctor_create_rx_safety_use_alternative,
                                            altName,
                                        ),
                                    )
                                },
                            )
                        }
                    }
                }

                if (eval.overallDecision.isBlockingOrRequiresOverride) {
                    OutlinedTextField(
                        value = uiState.safetyOverrideReason,
                        onValueChange = onOverrideReasonChange,
                        label = { Text(stringResource(R.string.doctor_create_rx_safety_override_label)) },
                        placeholder = { Text(stringResource(R.string.doctor_create_rx_safety_override_placeholder)) },
                        isError = uiState.safetyOverrideReason.isBlank(),
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2,
                        shape = RoundedCornerShape(10.dp),
                    )
                }
            }
        }
    }
}

@Preview(name = "Rx 360dp 1.5x Normal", widthDp = 360, fontScale = 1.5f, showBackground = true)
@Composable
private fun CreatePrescriptionPreviewNormal() {
    AutamedicaTheme {
        Column(
            modifier = Modifier
                .background(AuBackground)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            MedicationItemFormCard(
                itemNumber = 1,
                canDelete = false,
                itemState = PrescriptionItemFormState(
                    medicationName = "Dipirona 500 mg",
                    dosage = "500 mg",
                    frequency = "1x ao dia (em jejum)",
                    duration = "Por 5 dias",
                ),
                onMedicationNameChange = {},
                onGenericNameChange = {},
                onDosageChange = {},
                onFrequencyChange = {},
                onDurationChange = {},
                onInstructionsChange = {},
                onDelete = {},
            )
        }
    }
}

@Preview(name = "Rx 360dp 1.5x Error", widthDp = 360, fontScale = 1.5f, showBackground = true)
@Composable
private fun CreatePrescriptionPreviewError() {
    AutamedicaTheme {
        Column(
            modifier = Modifier
                .background(AuBackground)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            DiagnosisSelectorSection(
                currentDiagnosis = "",
                isError = true,
                onDiagnosisChange = { _, _ -> },
            )
            PrescriptionErrorBanner(
                message = stringResource(R.string.clinical_err_digital_issuer_unavailable),
                action = ClinicalErrorAction.RETRY,
                onActionClick = {},
            )
        }
    }
}
