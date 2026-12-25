package com.autamedica.android.presentation.doctors.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.COMMON_CIE10_DIAGNOSES
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.DrugSearchMatchKind
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.model.resolveClinicalJurisdictionState
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.doctors.medicalorders.openTwoFactorSetup
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.DoctorEmissionTopBar
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.doctors.components.EventualPatientDniSelectorCard
import com.autamedica.android.presentation.doctors.components.MemedPrescriberWebView
import com.autamedica.android.presentation.doctors.components.ShareDocumentToPatientButton
import com.autamedica.android.presentation.theme.*
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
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
    val vademecumSearchFocusRequester = remember { FocusRequester() }
    val vademecumSearchBringIntoViewRequester = remember { BringIntoViewRequester() }
    val dosageFocusRequesters = remember { List(3) { FocusRequester() } }
    val dosageBringIntoViewRequesters = remember { List(3) { BringIntoViewRequester() } }
    val frequencyFocusRequesters = remember { List(3) { FocusRequester() } }
    val frequencyBringIntoViewRequesters = remember { List(3) { BringIntoViewRequester() } }
    val diagnosisFocusRequester = remember { FocusRequester() }
    val diagnosisBringIntoViewRequester = remember { BringIntoViewRequester() }
    val overrideFocusRequester = remember { FocusRequester() }
    val overrideBringIntoViewRequester = remember { BringIntoViewRequester() }
    var showRegulatoryInfoDialog by remember { mutableStateOf(false) }
    var overrideEditorRequested by remember { mutableStateOf(false) }
    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }

    val focusPosologyForItem: (Int, Boolean) -> Unit = { idx, hasDosage ->
        val safeIdx = idx.coerceIn(0, dosageFocusRequesters.lastIndex)
        coroutineScope.launch {
            if (!hasDosage) {
                runCatching {
                    dosageBringIntoViewRequesters[safeIdx].bringIntoView()
                    dosageFocusRequesters[safeIdx].requestFocus()
                }
            } else {
                runCatching {
                    frequencyBringIntoViewRequesters[safeIdx].bringIntoView()
                    frequencyFocusRequesters[safeIdx].requestFocus()
                }
            }
        }
    }

    val jurisdictionState = resolveClinicalJurisdictionState(
        eligibility = uiState.doctorEligibility,
        isLoadingEligibility = uiState.isLoadingEligibility,
    )
    val isBrazil = jurisdictionState == ClinicalJurisdictionResolution.BR
    val isArgentina = jurisdictionState == ClinicalJurisdictionResolution.AR
    val isImeVisible = WindowInsets.isImeVisible
    val effectivePatientId = uiState.selectedPatient?.patientId
        ?: uiState.patientId.takeIf { it.isNotBlank() }

    LaunchedEffect(uiState.regimenEvaluation?.overallDecision) {
        if (uiState.regimenEvaluation?.overallDecision?.isBlockingOrRequiresOverride != true) {
            overrideEditorRequested = false
        }
    }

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

    LaunchedEffect(uiState.validationError) {
        val error = uiState.validationError ?: return@LaunchedEffect
        when (error.field) {
            PrescriptionValidationField.PATIENT -> {
                scrollState.animateScrollTo(0)
            }
            PrescriptionValidationField.MEDICATION_NAME -> {
                runCatching {
                    vademecumSearchBringIntoViewRequester.bringIntoView()
                    vademecumSearchFocusRequester.requestFocus()
                }
            }
            PrescriptionValidationField.DOSAGE -> {
                val safeIdx = error.itemIndex.coerceIn(0, dosageFocusRequesters.lastIndex)
                runCatching {
                    dosageBringIntoViewRequesters[safeIdx].bringIntoView()
                    dosageFocusRequesters[safeIdx].requestFocus()
                }
            }
            PrescriptionValidationField.FREQUENCY -> {
                val safeIdx = error.itemIndex.coerceIn(0, frequencyFocusRequesters.lastIndex)
                runCatching {
                    frequencyBringIntoViewRequesters[safeIdx].bringIntoView()
                    frequencyFocusRequesters[safeIdx].requestFocus()
                }
            }
            PrescriptionValidationField.DIAGNOSIS -> {
                runCatching {
                    diagnosisBringIntoViewRequester.bringIntoView()
                    diagnosisFocusRequester.requestFocus()
                }
            }
        }
    }

    if (!ClinicalIssuanceAccessPolicy.canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)) {
        DoctorDocumentBlock(
            uiState.doctorEligibility, uiState.isLoadingEligibility, viewModel::loadEligibility, onBack,
            prescription = true,
        )
        return
    }

    Scaffold(
        modifier = modifier,
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            DoctorEmissionTopBar(
                title = stringResource(R.string.doctor_create_rx_title),
                backContentDescription = stringResource(R.string.doctor_create_rx_action_back),
                onBack = onBack,
                infoContentDescription = stringResource(R.string.rx_regulatory_info_action),
                onInfoClick = { showRegulatoryInfoDialog = true },
            )
        },
        bottomBar = {
            val createErrorText = when {
                uiState.createErrorResId != null -> stringResource(
                    uiState.createErrorResId!!,
                    *uiState.createErrorArgs.toTypedArray(),
                )
                uiState.createError != null -> uiState.createError
                else -> null
            }
            val canIssue = com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
                .canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)

            // Collapse the sticky summary + submit bar while the IME is open so drug suggestions
            // and active inputs always have full breathing room above the keyboard (Issue #1273).
            AuExpandableContent(
                visible = !isImeVisible,
                label = "RxStickySubmitBarVisibility",
            ) {
                RxPreSubmitSummaryAndCtaBar(
                    uiState = uiState,
                    jurisdictionState = jurisdictionState,
                    canIssue = canIssue,
                    isBrazil = isBrazil,
                    createErrorText = createErrorText,
                    contentModifier = Modifier
                        .navigationBarsPadding(),
                onErrorActionClick = { action ->
                    when (action) {
                        ClinicalErrorAction.ACTIVATE_CERTIFICATE -> onOpenCertificateSetup()
                        ClinicalErrorAction.CONFIGURE_PASSKEY -> openTwoFactorSetup(context)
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
                onJumpToOverride = {
                    overrideEditorRequested = true
                    coroutineScope.launch {
                        overrideBringIntoViewRequester.bringIntoView()
                        runCatching { overrideFocusRequester.requestFocus() }
                    }
                },
                onOpenMemed = viewModel::openMemedForBrazil,
                onSubmitArgentina = { viewModel.onSubmitPrescription() },
                onRetryEligibility = viewModel::loadEligibility,
                errorBannerContent = { msg, errAction, onAction ->
                    PrescriptionErrorBanner(
                        message = msg,
                        action = errAction,
                        onActionClick = onAction,
                    )
                },
            )
            }
        }
    ) { paddingValues ->
        val resolvedDniError = uiState.dniLookupErrorResId?.let { stringResource(it) } ?: uiState.dniLookupError
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .consumeWindowInsets(paddingValues)
                .imePadding()
                .fillMaxSize()
                .verticalScroll(scrollState)
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md)
        ) {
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
                RxSafetyAlertsPanel(
                    uiState = uiState,
                    isBrazil = isBrazil,
                    overrideFocusRequester = overrideFocusRequester,
                    overrideBringIntoViewRequester = overrideBringIntoViewRequester,
                    overrideEditorExpanded = overrideEditorRequested,
                    onOverrideEditorExpandedChange = { overrideEditorRequested = it },
                    onComedicationQueryChange = viewModel::onManualComedicationQueryChanged,
                    onAddComedication = viewModel::onAddManualComedication,
                    onRemoveManualComedication = viewModel::onRemoveManualComedication,
                    onRetryComedicationSearch = viewModel::onRetryComedicationSearch,
                    onUpdateSafetyContext = viewModel::onUpdatePatientSafetyContext,
                    onOverrideReasonChange = viewModel::onSafetyOverrideReasonChanged,
                    onApplyDrugReplacement = viewModel::onApplyDrugReplacement,
                    onUndoDrugReplacement = viewModel::onUndoDrugReplacement,
                    onDismissReplacementNotice = viewModel::onDismissDrugReplacementNotice,
                )
            } else if (isArgentina) {
                val prescriptionMedIds = remember(uiState.items) {
                    uiState.items.mapNotNull { it.vademecumDrugId?.takeIf(String::isNotBlank) }.toSet()
                }
                val prescriptionMedNames = remember(uiState.items) {
                    uiState.items
                        .map { it.medicationName.ifBlank { it.genericName }.trim() }
                        .filter { it.isNotEmpty() }
                        .toSet()
                }
                val activeDrugChips = remember(
                    uiState.items,
                    uiState.baselineComedications,
                    uiState.manualComedications,
                    prescriptionMedIds,
                    prescriptionMedNames,
                ) {
                    buildList {
                        uiState.items.forEachIndexed { idx, item ->
                            val label = item.medicationName.ifBlank { item.genericName }.trim()
                            if (label.isNotEmpty()) {
                                add(
                                    ActiveDrugChipUi(
                                        id = "rx-$idx-${item.vademecumDrugId ?: label}",
                                        label = label,
                                        isPrescriptionItem = true,
                                        removable = true,
                                        drugId = item.vademecumDrugId,
                                        dosage = item.dosage.takeIf { it.isNotBlank() },
                                        isAlreadyInPrescription = true,
                                        rxItemIndex = idx,
                                    ),
                                )
                            }
                        }
                        uiState.baselineComedications.forEachIndexed { idx, med ->
                            val inRx = (med.drugId != null && med.drugId in prescriptionMedIds) ||
                                prescriptionMedNames.any { it.equals(med.rawName, ignoreCase = true) }
                            add(
                                ActiveDrugChipUi(
                                    id = "base-$idx-${med.drugId ?: med.rawName}",
                                    label = med.rawName,
                                    isPrescriptionItem = false,
                                    removable = false,
                                    drugId = med.drugId,
                                    dosage = med.dosage,
                                    isAlreadyInPrescription = inRx,
                                ),
                            )
                        }
                        uiState.manualComedications.forEachIndexed { idx, med ->
                            val inRx = (med.drugId != null && med.drugId in prescriptionMedIds) ||
                                prescriptionMedNames.any { it.equals(med.rawName, ignoreCase = true) }
                            add(
                                ActiveDrugChipUi(
                                    id = "manual-$idx-${med.drugId ?: med.rawName}",
                                    label = med.rawName,
                                    isPrescriptionItem = false,
                                    removable = true,
                                    drugId = med.drugId,
                                    dosage = med.dosage,
                                    isAlreadyInPrescription = inRx,
                                    manualComedIndex = idx,
                                ),
                            )
                        }
                    }
                }
                val firstItem = uiState.items.firstOrNull()
                val firstItemNeedsPosology = firstItem == null ||
                    firstItem.dosage.isBlank() ||
                    firstItem.frequency.isBlank()

                ClinicalVademecumSection(
                    state = clinicalVademecumState,
                    onQueryChanged = clinicalVademecumViewModel::onQueryChanged,
                    onClearQuery = clinicalVademecumViewModel::clearQuery,
                    onSearch = clinicalVademecumViewModel::search,
                    onSelectItem = { item ->
                        viewModel.onSelectCatalogMedicationForPrescription(item)
                        clinicalVademecumViewModel.selectItem(item, effectivePatientId)
                    },
                    onLoadMore = clinicalVademecumViewModel::loadMore,
                    onAddSelected = { item ->
                        viewModel.onSelectCatalogMedicationForPrescription(item)
                        focusPosologyForItem(0, !item.strengthText.isNullOrBlank())
                    },
                    onAddToPrescription = { item ->
                        viewModel.onSelectCatalogMedicationForPrescription(item)
                        clinicalVademecumViewModel.selectItem(item, effectivePatientId)
                        focusPosologyForItem(0, !item.strengthText.isNullOrBlank())
                    },
                    activeDrugChips = activeDrugChips,
                    onRemoveDrugChip = { chip ->
                        when {
                            chip.rxItemIndex != null -> {
                                viewModel.onClearMedicationSelection(chip.rxItemIndex)
                                clinicalVademecumViewModel.clearSelection()
                            }
                            chip.manualComedIndex != null -> {
                                viewModel.onRemoveManualComedication(chip.manualComedIndex)
                            }
                        }
                    },
                    onPromoteHabitualToPrescription = { chip ->
                        viewModel.onPromoteHabitualMedicationToPrescription(
                            rawName = chip.label,
                            drugId = chip.drugId,
                            dosage = chip.dosage,
                            removeManualComedIndex = chip.manualComedIndex,
                        )
                        focusPosologyForItem(0, !chip.dosage.isNullOrBlank())
                    },
                    onAddAsComedication = { item ->
                        viewModel.onAddManualComedication(item.displayName, item.medicationId)
                    },
                    prescriptionMedicationIds = prescriptionMedIds,
                    prescriptionMedicationNames = prescriptionMedNames,
                    selectedNeedsPosology = firstItemNeedsPosology,
                    onFocusPosology = {
                        focusPosologyForItem(0, firstItem?.dosage?.isNotBlank() == true)
                    },
                    searchFocusRequester = vademecumSearchFocusRequester,
                    searchBringIntoViewRequester = vademecumSearchBringIntoViewRequester,
                    isSearchError = uiState.validationError?.field == PrescriptionValidationField.MEDICATION_NAME,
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
                    val safeIdx = index.coerceIn(0, dosageFocusRequesters.lastIndex)
                    val validationErr = uiState.validationError
                    MedicationItemFormCard(
                        itemNumber = index + 1,
                        canDelete = uiState.items.size > 1,
                        itemState = itemState,
                        useSingleExternalVademecumSearch = true,
                        isNameError = validationErr?.field == PrescriptionValidationField.MEDICATION_NAME &&
                            validationErr.itemIndex == index,
                        isDosageError = validationErr?.field == PrescriptionValidationField.DOSAGE &&
                            validationErr.itemIndex == index,
                        isFrequencyError = validationErr?.field == PrescriptionValidationField.FREQUENCY &&
                            validationErr.itemIndex == index,
                        dosageFocusRequester = dosageFocusRequesters[safeIdx],
                        dosageBringIntoViewRequester = dosageBringIntoViewRequesters[safeIdx],
                        frequencyFocusRequester = frequencyFocusRequesters[safeIdx],
                        frequencyBringIntoViewRequester = frequencyBringIntoViewRequesters[safeIdx],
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
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxVivid),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = AutamedicaTokens.Colors.RxText),
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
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
                RxSafetyAlertsPanel(
                    uiState = uiState,
                    isBrazil = isBrazil,
                    overrideFocusRequester = overrideFocusRequester,
                    overrideBringIntoViewRequester = overrideBringIntoViewRequester,
                    overrideEditorExpanded = overrideEditorRequested,
                    onOverrideEditorExpandedChange = { overrideEditorRequested = it },
                    onComedicationQueryChange = viewModel::onManualComedicationQueryChanged,
                    onAddComedication = viewModel::onAddManualComedication,
                    onRemoveManualComedication = viewModel::onRemoveManualComedication,
                    onRetryComedicationSearch = viewModel::onRetryComedicationSearch,
                    onUpdateSafetyContext = viewModel::onUpdatePatientSafetyContext,
                    onOverrideReasonChange = viewModel::onSafetyOverrideReasonChanged,
                    onApplyDrugReplacement = viewModel::onApplyDrugReplacement,
                    onUndoDrugReplacement = viewModel::onUndoDrugReplacement,
                    onDismissReplacementNotice = viewModel::onDismissDrugReplacementNotice,
                    onPromoteComedicationToPrescription = { med, manualIdx ->
                        viewModel.onPromoteHabitualMedicationToPrescription(
                            rawName = med.rawName,
                            drugId = med.drugId,
                            dosage = med.dosage,
                            removeManualComedIndex = manualIdx,
                        )
                        focusPosologyForItem(0, !med.dosage.isNullOrBlank())
                    },
                )

                // 5. Clinical Diagnosis Section (CIE-10)
                DiagnosisSelectorSection(
                    currentDiagnosis = uiState.diagnosis,
                    isError = uiState.isDiagnosisValidationError,
                    focusRequester = diagnosisFocusRequester,
                    bringIntoViewRequester = diagnosisBringIntoViewRequester,
                    onDiagnosisChange = { diag, code -> viewModel.onDiagnosisChanged(diag, code) }
                )

                // 6. Notes / Observations
                OutlinedTextField(
                    value = uiState.notes,
                    onValueChange = viewModel::onNotesChanged,
                    label = { Text(stringResource(R.string.doctor_create_rx_notes_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_notes_placeholder)) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(rememberBringIntoViewOnFocusModifier()),
                    minLines = 2,
                    maxLines = 4,
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = DrugSelectorPalette.White,
                        unfocusedContainerColor = DrugSelectorPalette.White,
                        focusedBorderColor = DrugSelectorPalette.SkyBlue,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                        focusedLabelColor = DrugSelectorPalette.SkyText,
                        unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                        unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                        cursorColor = DrugSelectorPalette.SkyBlue,
                    )
                )
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
        }
    }

    // Success Modal Dialog
    uiState.createdPrescription?.let { created ->
        AuDialog(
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
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = stringResource(R.string.doctor_create_rx_success_body),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary
                    )

                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = AuSurfaceHover,
                        border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.3f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)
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
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                                    Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp), tint = PrimaryDark)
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

                    val dispatchNoticeRes = when {
                        created.farmalinkDispatchStatus == "farmalink_confirmed" ||
                            created.vendorName == "farmalink" ->
                            R.string.doctor_create_rx_farmalink_confirmed_note
                        created.farmalinkDispatchStatus == "farmalink_credentials_pending" ||
                            created.farmalinkDispatchStatus == "farmalink_unavailable_local_issued" ||
                            created.vendorName == "autamedica_renapdis" ->
                            R.string.doctor_create_rx_farmalink_credentials_pending_note
                        else -> null
                    }
                    if (dispatchNoticeRes != null) {
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = stringResource(dispatchNoticeRes),
                                style = MaterialTheme.typography.bodySmall,
                                color = AuTextPrimary,
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            )
                        }
                    }

                    created.signedPdfUrl?.takeIf { it.isNotBlank() }?.let { pdfUrl ->
                        OutlinedButton(
                            onClick = {
                                activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                                    url = pdfUrl,
                                    title = context.getString(R.string.doctor_rx_title),
                                    fileName = "Receta_${created.cuir ?: created.id.take(8)}.pdf",
                                )
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .minimumInteractiveComponentSize()
                                .heightIn(min = 48.dp),
                            shape = AutamedicaTokens.Shapes.Pill,
                            border = BorderStroke(1.dp, PrimaryDark),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = PrimaryDark),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_create_rx_view_pdf),
                                fontWeight = FontWeight.SemiBold,
                            )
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

    activeDocumentViewer?.let { docSource ->
        InAppDocumentViewerDialog(
            source = docSource,
            onDismiss = { activeDocumentViewer = null },
        )
    }

    uiState.memedSession?.let { memedSession ->
        MemedPrescriberWebView(
            exchangeUrl = memedSession.exchangeUrl,
            onRetryHandoff = viewModel::retryMemedHandoff,
            onClose = { viewModel.onMemedClosed() },
        )
    }

    if (showRegulatoryInfoDialog) {
        val headerJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
            countryCode = uiState.doctorEligibility?.countryCode,
            doctorLicense = uiState.doctorEligibility?.doctorLicense,
        )
        val eligibility = uiState.doctorEligibility
        AuDialog(
            onDismissRequest = { showRegulatoryInfoDialog = false },
            icon = {
                Icon(
                    imageVector = Icons.Outlined.Info,
                    contentDescription = null,
                    tint = AuSuccessText,
                )
            },
            title = {
                Text(
                    text = stringResource(R.string.rx_regulatory_info_title),
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                    Text(
                        text = stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .prescriptionCreateSubtitleRes(headerJurisdiction)
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                    if (eligibility?.isEligible == true) {
                        val license = eligibility.doctorLicense
                            ?: stringResource(R.string.doctor_create_rx_regulatory_registered)
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            color = SuccessContainer,
                            border = BorderStroke(1.dp, AuSuccessText.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = stringResource(
                                        com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                            .prescriptionEligibleTitleRes(headerJurisdiction)
                                    ),
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = AuSuccessText,
                                )
                                Text(
                                    text = stringResource(
                                        com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                            .prescriptionLicenseInfoRes(headerJurisdiction),
                                        license,
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AuTextSecondary,
                                )
                            }
                        }
                    }
                    if (isBrazil) {
                        HorizontalDivider(color = AuBorder)
                        Text(
                            text = stringResource(R.string.doctor_create_rx_br_icp_card_title),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = AuTextPrimary,
                        )
                        Text(
                            text = stringResource(R.string.doctor_create_rx_br_icp_card_body),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = { showRegulatoryInfoDialog = false },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.rx_regulatory_info_close),
                        fontWeight = FontWeight.Bold,
                        color = PrimaryDark,
                    )
                }
            },
        )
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
        ClinicalErrorAction.CONFIGURE_PASSKEY -> R.string.clinical_err_action_configure_passkey
        ClinicalErrorAction.REVIEW_PATIENT -> R.string.clinical_err_action_review_patient
        ClinicalErrorAction.RETRY -> R.string.clinical_err_action_retry
        ClinicalErrorAction.NONE -> null
    }
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
        color = ErrorContainer,
        border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.45f)),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Rounded.Warning,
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
                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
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

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
private fun MedicationItemFormCard(
    itemNumber: Int,
    canDelete: Boolean,
    itemState: PrescriptionItemFormState,
    useSingleExternalVademecumSearch: Boolean = false,
    isNameError: Boolean = false,
    isDosageError: Boolean = false,
    isFrequencyError: Boolean = false,
    dosageFocusRequester: FocusRequester = remember { FocusRequester() },
    dosageBringIntoViewRequester: BringIntoViewRequester = remember { BringIntoViewRequester() },
    frequencyFocusRequester: FocusRequester = remember { FocusRequester() },
    frequencyBringIntoViewRequester: BringIntoViewRequester = remember { BringIntoViewRequester() },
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
        focusedContainerColor = DrugSelectorPalette.White,
        unfocusedContainerColor = DrugSelectorPalette.White,
        focusedBorderColor = DrugSelectorPalette.SkyBlue,
        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
        errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
        errorLabelColor = AutamedicaTokens.Colors.DangerVivid,
        focusedLabelColor = DrugSelectorPalette.SkyText,
        unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
        unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
        cursorColor = DrugSelectorPalette.SkyBlue,
    )
    val posologyPreview = remember(
        itemState.dosage,
        itemState.frequency,
        itemState.duration,
        itemState.instructions,
    ) {
        formatPosologyPreview(
            dosage = itemState.dosage,
            frequency = itemState.frequency,
            duration = itemState.duration,
            instructions = itemState.instructions,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = DrugSelectorPalette.White,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    VividFunctionIconBadge(
                        icon = Icons.Outlined.Medication,
                        containerColor = DrugSelectorPalette.SkyBlue,
                        size = 32.dp,
                        iconSize = 18.dp,
                        cornerRadius = AutamedicaTokens.Radius.Sm,
                    )
                    Text(
                        text = stringResource(R.string.doctor_create_rx_medication_item_title, itemNumber),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary
                    )
                }
                if (canDelete) {
                    IconButton(
                        onClick = onDelete,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            Icons.Rounded.Delete,
                            contentDescription = stringResource(R.string.doctor_create_rx_delete_item_desc),
                            tint = AutamedicaTokens.Colors.DangerVivid,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }

            HorizontalDivider(color = AutamedicaTokens.Colors.Border)

            // 1. Medication Name (single upstream Vademecum search in AR; inline fallback when disabled)
            val resolvedMedicationDisplay = itemState.medicationName.ifBlank { itemState.genericName }.trim()
            if (useSingleExternalVademecumSearch) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = when {
                        isNameError -> AutamedicaTokens.Colors.DangerSurface
                        resolvedMedicationDisplay.isNotBlank() -> DrugSelectorPalette.SkySurface
                        else -> AutamedicaTokens.Colors.SurfaceMuted
                    },
                    border = BorderStroke(
                        if (isNameError) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
                        when {
                            isNameError -> AutamedicaTokens.Colors.DangerVivid
                            resolvedMedicationDisplay.isNotBlank() -> DrugSelectorPalette.SkyBorder
                            else -> AutamedicaTokens.Colors.Border
                        },
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = resolvedMedicationDisplay.ifBlank {
                                    stringResource(R.string.doctor_create_rx_no_med_selected)
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (resolvedMedicationDisplay.isNotBlank()) FontWeight.SemiBold else FontWeight.Normal,
                                color = when {
                                    isNameError -> AutamedicaTokens.Colors.DangerText
                                    resolvedMedicationDisplay.isNotBlank() -> AutamedicaTokens.Colors.TextPrimary
                                    else -> AutamedicaTokens.Colors.TextSecondary
                                },
                            )
                            Text(
                                text = if (resolvedMedicationDisplay.isNotBlank()) {
                                    itemState.genericName.takeIf { it.isNotBlank() && !it.equals(resolvedMedicationDisplay, ignoreCase = true) }
                                        ?: if (itemState.dosage.isBlank() || itemState.frequency.isBlank()) {
                                            stringResource(R.string.doctor_create_rx_vademecum_selected)
                                        } else {
                                            stringResource(R.string.doctor_create_rx_vademecum_validated)
                                        }
                                } else {
                                    stringResource(R.string.doctor_create_rx_vademecum_hint)
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = when {
                                    isNameError -> AutamedicaTokens.Colors.DangerText
                                    resolvedMedicationDisplay.isNotBlank() -> DrugSelectorPalette.SkyText
                                    else -> AutamedicaTokens.Colors.TextSecondary
                                },
                            )
                        }
                        if (resolvedMedicationDisplay.isNotBlank()) {
                            TextButton(onClick = onClearMedication) {
                                Text(stringResource(R.string.doctor_create_rx_med_change), color = DrugSelectorPalette.SkyBlueDark)
                            }
                        }
                    }
                }
            } else {
                Column(modifier = rememberBringIntoViewOnFocusModifier()) {
                    OutlinedTextField(
                        value = itemState.medicationName,
                        onValueChange = {
                            onMedicationNameChange(it)
                            medicationSuggestionsExpanded = it.isNotBlank() && it.length >= 2
                        },
                        label = { Text(stringResource(R.string.doctor_create_rx_med_name_label)) },
                        placeholder = { Text(stringResource(R.string.doctor_create_rx_med_name_placeholder)) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        colors = fieldColors,
                    )

                    if (medicationSuggestionsExpanded) {
                        val catalogMatches = remember(itemState.medicationName) {
                            searchDrugMatches(itemState.medicationName, limit = 6)
                        }
                        if (vademecumSuggestions.isNotEmpty() || catalogMatches.isNotEmpty()) {
                            Surface(
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                                color = DrugSelectorPalette.White,
                                border = BorderStroke(1.dp, DrugSelectorPalette.SkyBorder),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = AutamedicaTokens.Spacing.Xxs)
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
                                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs)
                                        ) {
                                            Column(modifier = Modifier.fillMaxWidth()) {
                                                Text(
                                                    text = "${vSuggestion.innEs}${if (vSuggestion.dcbPt != null && !vSuggestion.dcbPt.equals(vSuggestion.innEs, true)) " · ${vSuggestion.dcbPt}" else ""}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = DrugSelectorPalette.SkyText,
                                                )
                                                if (vSuggestion.category.isNotBlank()) {
                                                    Text(
                                                        text = vSuggestion.category,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = AutamedicaTokens.Colors.TextSecondary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    catalogMatches.forEach { match ->
                                        val matchedBrand = match.matchedBrand
                                        TextButton(
                                            onClick = {
                                                onMedicationNameChange(match.option.name)
                                                if (itemState.dosage.isBlank() && match.option.defaultDosage.isNotBlank()) {
                                                    onDosageChange(match.option.defaultDosage)
                                                }
                                                medicationSuggestionsExpanded = false
                                            },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .minimumInteractiveComponentSize(),
                                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Column(
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .padding(end = AutamedicaTokens.Spacing.Xs),
                                                ) {
                                                    Text(
                                                        text = match.option.name,
                                                        style = MaterialTheme.typography.bodySmall,
                                                        fontWeight = FontWeight.SemiBold,
                                                        color = AutamedicaTokens.Colors.TextPrimary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    val matchLabel = if (
                                                        match.matchKind == DrugSearchMatchKind.BRAND &&
                                                        !matchedBrand.isNullOrBlank()
                                                    ) {
                                                        stringResource(R.string.rx_vademecum_match_brand, matchedBrand)
                                                    } else {
                                                        stringResource(R.string.rx_vademecum_match_generic)
                                                    }
                                                    Text(
                                                        text = matchLabel,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        fontWeight = FontWeight.Medium,
                                                        color = if (match.matchKind == DrugSearchMatchKind.BRAND) {
                                                            AutamedicaTokens.Colors.TextMuted
                                                        } else {
                                                            DrugSelectorPalette.SkyText
                                                        },
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                                Surface(
                                                    shape = AutamedicaTokens.Shapes.Pill,
                                                    color = DrugSelectorPalette.SkySurface,
                                                    border = BorderStroke(
                                                        AutamedicaTokens.Sizing.BorderHairline,
                                                        DrugSelectorPalette.SkyBorder,
                                                    ),
                                                ) {
                                                    Text(
                                                        text = match.option.defaultDosage,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        fontWeight = FontWeight.Medium,
                                                        color = DrugSelectorPalette.SkyText,
                                                        maxLines = 1,
                                                        softWrap = false,
                                                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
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

            if (posologyPreview.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = DrugSelectorPalette.SkySurface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.rx_posology_preview_label),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = DrugSelectorPalette.SkyText,
                        )
                        Text(
                            text = posologyPreview,
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }

            // 2. Dosage + Preset Chips (FlowRow + FilterChip with selected state)
            Column(
                modifier = Modifier
                    .bringIntoViewRequester(dosageBringIntoViewRequester)
                    .then(rememberBringIntoViewOnFocusModifier()),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                OutlinedTextField(
                    value = itemState.dosage,
                    onValueChange = onDosageChange,
                    label = { Text(stringResource(R.string.doctor_create_rx_dosage_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_dosage_placeholder)) },
                    isError = isDosageError,
                    supportingText = if (isDosageError && resolvedMedicationDisplay.isNotBlank()) {
                        {
                            Text(
                                text = stringResource(
                                    R.string.doctor_create_rx_dosage_error_supporting,
                                    resolvedMedicationDisplay,
                                ),
                                color = AutamedicaTokens.Colors.DangerVivid,
                            )
                        }
                    } else {
                        null
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(dosageFocusRequester),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
            Column(
                modifier = Modifier
                    .bringIntoViewRequester(frequencyBringIntoViewRequester)
                    .then(rememberBringIntoViewOnFocusModifier()),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                OutlinedTextField(
                    value = itemState.frequency,
                    onValueChange = onFrequencyChange,
                    label = { Text(stringResource(R.string.doctor_create_rx_frequency_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_frequency_placeholder)) },
                    isError = isFrequencyError,
                    supportingText = if (isFrequencyError && resolvedMedicationDisplay.isNotBlank()) {
                        {
                            Text(
                                text = stringResource(
                                    R.string.doctor_create_rx_frequency_error_supporting,
                                    resolvedMedicationDisplay,
                                ),
                                color = AutamedicaTokens.Colors.DangerVivid,
                            )
                        }
                    } else {
                        null
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(frequencyFocusRequester),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
            Column(
                modifier = rememberBringIntoViewOnFocusModifier(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                OutlinedTextField(
                    value = itemState.duration,
                    onValueChange = onDurationChange,
                    label = { Text(stringResource(R.string.doctor_create_rx_duration_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_duration_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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

            // 5. Recommendations / Instructions + Multi-select Preset Chips
            Column(
                modifier = rememberBringIntoViewOnFocusModifier(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                OutlinedTextField(
                    value = itemState.instructions,
                    onValueChange = onInstructionsChange,
                    label = { Text(stringResource(R.string.rx_posology_recommendations_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_create_rx_instructions_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = fieldColors,
                )
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    stringArrayResource(R.array.rx_recommendation_presets).forEach { rec ->
                        SelectablePresetChip(
                            text = rec,
                            selected = hasRecommendationSelected(itemState.instructions, rec),
                            onClick = {
                                onInstructionsChange(
                                    toggleRecommendationInInstructions(itemState.instructions, rec),
                                )
                            },
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DiagnosisSelectorSection(
    currentDiagnosis: String,
    isError: Boolean = false,
    focusRequester: FocusRequester = remember { FocusRequester() },
    bringIntoViewRequester: BringIntoViewRequester = remember { BringIntoViewRequester() },
    onDiagnosisChange: (diagnosis: String, code: String?) -> Unit,
) {
    var diagSuggestionsExpanded by remember { mutableStateOf(false) }
    val requiredDesc = stringResource(R.string.a11y_required_field)

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isError) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isError) AutamedicaTokens.Colors.DangerVivid else AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .bringIntoViewRequester(bringIntoViewRequester),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
        ) {
            Text(
                text = stringResource(R.string.doctor_create_rx_diagnosis_title),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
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
                        color = if (isError) AutamedicaTokens.Colors.DangerVivid else AutamedicaTokens.Colors.TextMuted,
                    )
                },
                isError = isError,
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester)
                    .then(rememberBringIntoViewOnFocusModifier())
                    .semantics { stateDescription = requiredDesc },
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = DrugSelectorPalette.White,
                    unfocusedContainerColor = DrugSelectorPalette.White,
                    focusedBorderColor = DrugSelectorPalette.SkyBlue,
                    unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
                    errorLabelColor = AutamedicaTokens.Colors.DangerVivid,
                    focusedLabelColor = DrugSelectorPalette.SkyText,
                    unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                    unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                    cursorColor = DrugSelectorPalette.SkyBlue,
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
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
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
                                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs)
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
                                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                                            color = PrimaryContainer,
                                        ) {
                                            Text(
                                                text = cieItem.code,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = PrimaryDark,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp)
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
    AuFilterChip(
        selected = selected,
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Card,
        containerColor = DrugSelectorPalette.White,
        selectedContainerColor = DrugSelectorPalette.SkySurfaceActive,
        selectedLabelColor = DrugSelectorPalette.SkyText,
        selectedIconColor = DrugSelectorPalette.SkyBlue,
        selectedBorderColor = DrugSelectorPalette.SkyBlue,
        leadingIcon = if (selected) {
            {
                Icon(
                    imageVector = Icons.Rounded.Check,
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
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Preview(name = "Rx 360dp 1.5x Normal", widthDp = 360, fontScale = 1.5f, showBackground = true)
@Composable
private fun CreatePrescriptionPreviewNormal() {
    AutamedicaTheme {
        Column(
            modifier = Modifier
                .background(AuBackground)
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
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

@OptIn(ExperimentalFoundationApi::class)
@Preview(name = "Rx 360dp 1.5x Error", widthDp = 360, fontScale = 1.5f, showBackground = true)
@Composable
private fun CreatePrescriptionPreviewError() {
    AutamedicaTheme {
        Column(
            modifier = Modifier
                .background(AuBackground)
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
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
