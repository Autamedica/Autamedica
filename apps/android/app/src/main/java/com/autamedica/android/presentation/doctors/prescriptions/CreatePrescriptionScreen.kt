package com.autamedica.android.presentation.doctors.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.COMMON_CIE10_DIAGNOSES
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.model.resolveClinicalJurisdictionState
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTextField
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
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
import java.util.Locale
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
    var showNoDarConfirmDialog by remember { mutableStateOf(false) }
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
    val screenDisplayLocale = rememberSafetyDisplayLocale(isBrazil)
    val hasActiveNoDar = remember(uiState.regimenEvaluation, screenDisplayLocale) {
        hasNoDarAlert(uiState.regimenEvaluation, screenDisplayLocale)
    }
    val isImeVisible = WindowInsets.isImeVisible
    val effectivePatientId = uiState.selectedPatient?.patientId
        ?: uiState.patientId.takeIf { it.isNotBlank() }
    val entryStep = resolvePrescriptionEntryStep(
        selectedPatient = uiState.selectedPatient,
        patientId = uiState.patientId,
        initialPatientId = patientId,
    )

    LaunchedEffect(uiState.regimenEvaluation?.overallDecision) {
        if (uiState.regimenEvaluation?.overallDecision?.isBlockingOrRequiresOverride != true) {
            overrideEditorRequested = false
        }
    }

    LaunchedEffect(patientId, renewFromPrescriptionId) {
        viewModel.initCreatePrescription(patientId, renewFromPrescriptionId)
    }

    LaunchedEffect(
        entryStep,
        uiState.patientSelector.hasLoadedInitialPage,
        uiState.patientSelector.isBusy,
        uiState.patientSelector.errorKind,
    ) {
        if (
            entryStep == PrescriptionEntryStep.PATIENT_FIRST &&
            !uiState.patientSelector.hasLoadedInitialPage &&
            !uiState.patientSelector.isBusy &&
            uiState.patientSelector.errorKind == null
        ) {
            viewModel.onEnsurePatientFirstListLoaded()
        }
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

            // Keep the Emitir CTA pinned and always visible once a patient is confirmed (#1529); only
            // the patient-first step hides it so drug actions stay hidden until then (Issue #1526).
            // While the IME is open the bar collapses to CTA + actionable alert only.
            AuExpandableContent(
                visible = entryStep == PrescriptionEntryStep.MEDICATION,
                label = "RxStickySubmitBarVisibility",
            ) {
                RxPreSubmitSummaryAndCtaBar(
                    uiState = uiState,
                    jurisdictionState = jurisdictionState,
                    canIssue = canIssue,
                    isBrazil = isBrazil,
                    createErrorText = createErrorText,
                    compact = isImeVisible,
                    contentModifier = Modifier
                        .navigationBarsPadding(),
                onErrorActionClick = { action ->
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
                        ClinicalErrorAction.NONE, ClinicalErrorAction.CONFIGURE_PASSKEY -> Unit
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
                onSubmitArgentina = {
                    if (hasActiveNoDar) {
                        showNoDarConfirmDialog = true
                    } else {
                        viewModel.onSubmitPrescription()
                    }
                },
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

        if (entryStep == PrescriptionEntryStep.PATIENT_FIRST) {
            RxPatientFirstStep(
                selectorState = uiState.patientSelector,
                searchQuery = uiState.patientSelector.searchQuery,
                onSearchQueryChange = viewModel::onPatientSelectorQueryChange,
                onSelectPatient = viewModel::onSelectPatient,
                onLoadMore = viewModel::onLoadMoreEligiblePatients,
                onRetrySearch = viewModel::onRetryEligiblePatients,
                isRegisteringDni = uiState.isRegisteringDni,
                dniLookupError = resolvedDniError,
                needsManualName = uiState.needsManualName,
                onLookupByDni = { dni, gender, contact, manualName ->
                    viewModel.registerEventualPatientByDni(dni, gender, contact, manualName)
                },
                isBrazil = isBrazil,
                modifier = Modifier
                    .padding(paddingValues)
                    .consumeWindowInsets(paddingValues)
                    .navigationBarsPadding()
                    .imePadding()
                    .fillMaxSize(),
            )
        } else {
            val displayLocale = rememberSafetyDisplayLocale(isBrazil)
            val firstItem = uiState.items.firstOrNull()
            val hasSelectedDrug = uiState.items.any {
                it.medicationName.isNotBlank() || it.genericName.isNotBlank()
            }
            val searchIndex = drugSearchItemIndex(uiState.items)
            var focusSearchOnChange by remember { mutableStateOf(false) }
            LaunchedEffect(searchIndex) {
                if (searchIndex == null) {
                    // A result may have been selected far down the scrollable search list.
                    scrollState.scrollTo(0)
                } else if (focusSearchOnChange) {
                    focusSearchOnChange = false
                    scrollState.scrollTo(0)
                    vademecumSearchFocusRequester.requestFocus()
                }
            }
            val selectedDrugLabel = firstItem?.let {
                it.medicationName.ifBlank { it.genericName }.trim()
            }.orEmpty()
            val missingRelevantFactors = remember(
                firstItem,
                uiState.patientSafetyContext,
                uiState.patientTreatmentContext,
                clinicalVademecumState.evaluation?.missingPatientFactors,
            ) {
                computeMissingRelevantContextFactors(
                    selectedItem = firstItem,
                    patientContext = uiState.patientSafetyContext,
                    treatmentContext = uiState.patientTreatmentContext,
                    missingBackendFactors = clinicalVademecumState.evaluation?.missingPatientFactors.orEmpty(),
                )
            }

            LaunchedEffect(uiState.inlineIdentityPrompt) {
                if (uiState.inlineIdentityPrompt != null) {
                    scrollState.animateScrollTo(0)
                }
            }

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
            val inlinePrompt = uiState.inlineIdentityPrompt
            if (inlinePrompt != null) {
                val inlineErrorText = uiState.inlineIdentityErrorResId?.let { stringResource(it) }
                    ?: uiState.inlineIdentityError
                PrescriptionInlineIdentityCard(
                    prompt = inlinePrompt,
                    value = uiState.inlineIdentityValue,
                    errorText = inlineErrorText,
                    isSaving = uiState.isSavingInlineIdentity || uiState.isSubmitting,
                    onValueChange = viewModel::onInlineIdentityValueChange,
                    onSaveAndContinue = { viewModel.onSaveInlineIdentityAndRetry() },
                )
            }

            // Remove the entire search (including animated results) as soon as the slot is filled.
            if (searchIndex != null) {
                RxDrugFirstSearchCard(
                    uiState = uiState,
                    displayLocale = displayLocale,
                    isArgentina = isArgentina,
                    searchFocusRequester = vademecumSearchFocusRequester,
                    searchBringIntoViewRequester = vademecumSearchBringIntoViewRequester,
                    isSearchError = uiState.validationError?.field == PrescriptionValidationField.MEDICATION_NAME,
                    onQueryChanged = { query ->
                        viewModel.onDrugSearchQueryChanged(query, displayLocale)
                    },
                    onClearQuery = viewModel::onClearDrugSearch,
                    onRetrySearch = { viewModel.onRetryDrugSearch(displayLocale) },
                    onSelectArPresentation = { option ->
                        viewModel.onSelectArPresentation(searchIndex, option, displayLocale)
                    },
                    onSelectSuggestion = { suggestion ->
                        viewModel.onSelectVademecumIngredient(searchIndex, suggestion, displayLocale)
                        val prefill = parseVademecumAdultDosing(
                            rawGuardiaAdultDosing = suggestion.guardiaAdultDosing,
                            isValidatedMonograph = suggestion.isValidatedMonograph,
                            locale = displayLocale,
                        )
                        if (prefill.dosage.isBlank()) {
                            focusPosologyForItem(searchIndex, false)
                        }
                    },
                    onSelectFrequentDrug = { drug ->
                        viewModel.onSelectFrequentDoctorDrug(drug, index = searchIndex)
                    },
                    onUseFreeTextDrug = { rawName ->
                        viewModel.onUseFreeTextDrug(rawName, index = searchIndex)
                        focusPosologyForItem(searchIndex, false)
                    },
                )
            }

            // The patient stays below search until selection, then heads the prescription.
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
                compactSecondaryEventualMode = true,
                compactHeaderMode = hasSelectedDrug,
                renaperPreview = uiState.renaperPreview,
                isLookingUpRenaper = uiState.isLookingUpRenaper,
                onPreviewRenaper = if (isArgentina) {
                    { dni, gender -> viewModel.lookupEventualPatientRenaper(dni, gender) }
                } else {
                    null
                },
                onClearRenaperPreview = viewModel::clearEventualRenaperPreview,
                onConfirmEventualPatientWithDetails = { dni, gender, contact, manualName, birthDate, addressOptional, manualFallback ->
                    viewModel.registerEventualPatientWithIdentity(
                        dni = dni,
                        gender = gender,
                        contact = contact,
                        manualName = manualName,
                        birthDate = birthDate,
                        addressOptional = addressOptional,
                        manualFallback = manualFallback,
                    )
                },
            )

            // 2. PRELOADED & EDITABLE POSOLOGY (visible once a drug is selected; dose gate intact)
            AuExpandableContent(
                visible = hasSelectedDrug,
                label = "RxSelectedDrugPosologyVisibility",
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    uiState.items.forEachIndexed { index, itemState ->
                        val safeIdx = index.coerceIn(0, dosageFocusRequesters.lastIndex)
                        val validationErr = uiState.validationError
                        MedicationItemFormCard(
                            itemNumber = index + 1,
                            canDelete = uiState.items.size > 1,
                            itemState = itemState,
                            notes = uiState.notes,
                            onNotesChange = viewModel::onNotesChanged,
                            showNotesField = isArgentina && index == uiState.items.lastIndex,
                            isArgentina = isArgentina,
                            loadVariants = viewModel::loadPresentationVariants,
                            onSelectVariant = { viewModel.onSelectPresentationVariant(index, it) },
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
                                focusSearchOnChange = true
                            },
                            onDosageChange = { viewModel.onDosageChanged(index, it) },
                            onFrequencyChange = { viewModel.onFrequencyChanged(index, it) },
                            onDurationChange = { viewModel.onDurationChanged(index, it) },
                            onQuantityChange = { viewModel.onQuantityChanged(index, it) },
                            onInstructionsChange = { viewModel.onInstructionsChanged(index, it) },
                            onDelete = { viewModel.onRemoveMedicationItem(index) },
                        )
                    }
                }
            }

            // 3. INLINE INTERACTION ALERTS — ONLY when a real interaction / context alert / block exists
            RxInlineInteractionAlertsSection(
                uiState = uiState,
                isBrazil = isBrazil,
                overrideFocusRequester = overrideFocusRequester,
                overrideBringIntoViewRequester = overrideBringIntoViewRequester,
                overrideEditorExpanded = overrideEditorRequested,
                onOverrideEditorExpandedChange = { overrideEditorRequested = it },
                onOverrideReasonChange = viewModel::onSafetyOverrideReasonChanged,
                onApplyDrugReplacement = viewModel::onApplyDrugReplacement,
                onUndoDrugReplacement = viewModel::onUndoDrugReplacement,
                onDismissReplacementNotice = viewModel::onDismissDrugReplacementNotice,
            )

            // 4. CLINICAL DIAGNOSIS (AR required; appears cleanly once drug is chosen, with 1-tap chips)
            AuExpandableContent(
                visible = isArgentina && hasSelectedDrug,
                label = "RxDiagnosisVisibility",
            ) {
                DiagnosisSelectorSection(
                    currentDiagnosis = uiState.diagnosis,
                    isError = uiState.isDiagnosisValidationError,
                    focusRequester = diagnosisFocusRequester,
                    bringIntoViewRequester = diagnosisBringIntoViewRequester,
                    onDiagnosisChange = { diag, code -> viewModel.onDiagnosisChanged(diag, code) },
                )
            }

            // 5. PRELOADED CLINICAL CONTEXT (collapsed by default; asks ONLY missing relevant factors)
            RxPreloadedClinicalContextBar(
                uiState = uiState,
                isBrazil = isBrazil,
                missingRelevantFactors = missingRelevantFactors,
                selectedDrugLabel = selectedDrugLabel,
                onComedicationQueryChange = viewModel::onManualComedicationQueryChanged,
                onAddComedication = viewModel::onAddManualComedication,
                onRemoveManualComedication = viewModel::onRemoveManualComedication,
                onRetryComedicationSearch = viewModel::onRetryComedicationSearch,
                onUpdateSafetyContext = viewModel::onUpdatePatientSafetyContext,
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

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            }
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

    if (showNoDarConfirmDialog && hasActiveNoDar) {
        val noDarCards = remember(uiState.regimenEvaluation, screenDisplayLocale) {
            uiState.regimenEvaluation
                ?.let { SafetyAlertsModel.from(it, screenDisplayLocale).cards }
                .orEmpty()
                .filter { it.actionLabel == SafetyActionLabel.NO_DAR || it.kind == SafetyAlertKind.CONTRAINDICATED }
        }
        AuDialog(
            onDismissRequest = { showNoDarConfirmDialog = false },
            icon = {
                Icon(
                    imageVector = Icons.Rounded.Warning,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.DangerVivid,
                    modifier = Modifier.size(36.dp),
                )
            },
            title = {
                Text(
                    text = stringResource(R.string.rx_no_dar_confirm_title),
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.DangerText,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.rx_no_dar_confirm_body),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    noDarCards.take(3).forEach { card ->
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.DangerTint,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.DangerBorder,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = "${stringResource(R.string.rx_action_label_no_dar)} · ${card.title}",
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.DangerText,
                                )
                                val detail = card.inlineCondition.ifBlank { card.what }
                                if (detail.isNotBlank()) {
                                    Text(
                                        text = detail,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                AuButton(
                    text = stringResource(R.string.rx_no_dar_confirm_action),
                    onClick = {
                        showNoDarConfirmDialog = false
                        viewModel.onSubmitPrescription()
                    },
                    variant = AuButtonVariant.DANGER_SOLID,
                    shape = AutamedicaTokens.Shapes.Pill,
                )
            },
            dismissButton = {
                AuButton(
                    text = stringResource(R.string.rx_no_dar_confirm_cancel),
                    onClick = { showNoDarConfirmDialog = false },
                    variant = AuButtonVariant.SECONDARY,
                    shape = AutamedicaTokens.Shapes.Pill,
                )
            },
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
private fun PrescriptionInlineIdentityCard(
    prompt: PrescriptionInlineIdentityPrompt,
    value: String,
    errorText: String?,
    isSaving: Boolean,
    onValueChange: (String) -> Unit,
    onSaveAndContinue: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.45f)),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.rx_inline_identity_title),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
            )
            Text(
                text = stringResource(R.string.rx_inline_identity_subtitle),
                style = MaterialTheme.typography.bodySmall,
                color = AuTextSecondary,
            )
            OutlinedTextField(
                value = value,
                onValueChange = onValueChange,
                label = { Text(stringResource(prompt.labelResId)) },
                placeholder = { Text(stringResource(prompt.placeholderResId)) },
                singleLine = true,
                isError = errorText != null,
                supportingText = if (errorText != null) {
                    { Text(text = errorText, color = AuDangerText) }
                } else {
                    null
                },
                keyboardOptions = KeyboardOptions(
                    keyboardType = if (prompt.isNumeric) KeyboardType.Number else KeyboardType.Text,
                    imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(
                    onDone = {
                        if (!isSaving) onSaveAndContinue()
                    },
                ),
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = onSaveAndContinue,
                enabled = !isSaving,
                modifier = Modifier
                    .fillMaxWidth()
                    .minimumInteractiveComponentSize(),
            ) {
                Text(
                    text = stringResource(
                        if (isSaving) R.string.rx_inline_identity_saving
                        else R.string.rx_inline_identity_save_continue,
                    ),
                    fontWeight = FontWeight.Bold,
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
        ClinicalErrorAction.NONE, ClinicalErrorAction.CONFIGURE_PASSKEY -> null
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

private enum class DrugFirstSearchPanelState {
    IDLE,
    MIN_CHARS,
    LOADING,
    ERROR,
    RESULTS,
    NO_RESULTS,
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
private fun RxDrugFirstSearchCard(
    uiState: DoctorPrescriptionsUiState,
    displayLocale: Locale,
    isArgentina: Boolean,
    searchFocusRequester: FocusRequester,
    searchBringIntoViewRequester: BringIntoViewRequester,
    isSearchError: Boolean,
    onQueryChanged: (String) -> Unit,
    onClearQuery: () -> Unit,
    onRetrySearch: () -> Unit,
    onSelectArPresentation: (ArPresentationOption) -> Unit,
    onSelectSuggestion: (VademecumIngredientSuggestion) -> Unit,
    onSelectFrequentDrug: (FrequentDoctorDrug) -> Unit,
    onUseFreeTextDrug: (String) -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val trimmedQuery = uiState.drugSearchQuery.trim()
    val isSearching = if (isArgentina) uiState.isSearchingArPresentations else uiState.isSearchingDrugs
    val hasSearchError = if (isArgentina) uiState.arPresentationSearchError else uiState.drugSearchError
    val hasResults = if (isArgentina) uiState.arPresentationResults.isNotEmpty() else uiState.drugSearchResults.isNotEmpty()
    val lastQuery = if (isArgentina) uiState.arPresentationLastQuery else uiState.drugSearchLastQuery
    val panelState = when {
        trimmedQuery.isEmpty() -> DrugFirstSearchPanelState.IDLE
        trimmedQuery.length == 1 -> DrugFirstSearchPanelState.MIN_CHARS
        isSearching -> DrugFirstSearchPanelState.LOADING
        hasSearchError -> DrugFirstSearchPanelState.ERROR
        hasResults -> DrugFirstSearchPanelState.RESULTS
        lastQuery.equals(trimmedQuery, ignoreCase = true) -> DrugFirstSearchPanelState.NO_RESULTS
        else -> DrugFirstSearchPanelState.IDLE
    }

    AuCard(
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Card,
        borderColor = if (isSearchError) AutamedicaTokens.Colors.DangerVivid else DrugSelectorPalette.SkyBorder,
        shadowElevation = AutamedicaTokens.Elevation.None,
        modifier = Modifier.bringIntoViewRequester(searchBringIntoViewRequester),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                VividFunctionIconBadge(
                    icon = Icons.Outlined.Medication,
                    containerColor = DrugSelectorPalette.SkyBlue,
                    size = 32.dp,
                    iconSize = 18.dp,
                    cornerRadius = AutamedicaTokens.Radius.Sm,
                )
                Text(
                    text = stringResource(R.string.rx_flow_drug_search_title),
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.weight(1f),
                )
            }

            AuTextField(
                value = uiState.drugSearchQuery,
                onValueChange = onQueryChanged,
                placeholder = stringResource(
                    if (isArgentina) R.string.rx_ar_search_placeholder else R.string.rx_flow_drug_search_placeholder,
                ),
                isError = isSearchError,
                errorText = if (isSearchError) {
                    stringResource(R.string.doctor_create_rx_med_name_error_supporting)
                } else {
                    null
                },
                singleLine = true,
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Rounded.Search,
                        contentDescription = null,
                        tint = if (isSearchError) AutamedicaTokens.Colors.DangerVivid else DrugSelectorPalette.SkyBlue,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                },
                trailingIcon = {
                    when {
                        isSearching -> AuSpinner(
                            size = 18.dp,
                            strokeWidth = 2.dp,
                            color = DrugSelectorPalette.SkyBlue,
                        )
                        uiState.drugSearchQuery.isNotEmpty() -> IconButton(
                            onClick = onClearQuery,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = stringResource(R.string.rx_vademecum_clear_cd),
                                tint = AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(
                    onSearch = {
                        if (isArgentina) {
                            val topAr = uiState.arPresentationResults.firstOrNull()
                            if (topAr != null) {
                                onSelectArPresentation(topAr)
                                focusManager.clearFocus()
                                keyboardController?.hide()
                            } else if (
                                panelState == DrugFirstSearchPanelState.NO_RESULTS &&
                                trimmedQuery.length >= 2
                            ) {
                                onUseFreeTextDrug(trimmedQuery)
                                focusManager.clearFocus()
                                keyboardController?.hide()
                            }
                        } else {
                            val top = uiState.drugSearchResults.firstOrNull()
                            if (top != null) {
                                onSelectSuggestion(top)
                                focusManager.clearFocus()
                                keyboardController?.hide()
                            } else if (
                                panelState == DrugFirstSearchPanelState.NO_RESULTS &&
                                trimmedQuery.length >= 2
                            ) {
                                onUseFreeTextDrug(trimmedQuery)
                                focusManager.clearFocus()
                                keyboardController?.hide()
                            }
                        }
                    },
                ),
                fieldModifier = Modifier
                    .focusRequester(searchFocusRequester)
                    .then(rememberBringIntoViewOnFocusModifier()),
            )

            // 1-tap Frequent / Recent doctor drugs right below search when no active search query
            AuExpandableContent(
                visible = uiState.frequentDrugs.isNotEmpty() && trimmedQuery.isEmpty(),
                label = "RxFrequentDrugsShortcuts",
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.rx_flow_frequent_drugs_label),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = DrugSelectorPalette.SkyText,
                    )
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        uiState.frequentDrugs.forEach { drug ->
                            AuFilterChip(
                                label = drug.chipLabel,
                                selected = false,
                                onClick = {
                                    onSelectFrequentDrug(drug)
                                    focusManager.clearFocus()
                                    keyboardController?.hide()
                                },
                                selectedContainerColor = DrugSelectorPalette.SkySurfaceActive,
                                selectedContentColor = DrugSelectorPalette.SkyText,
                                selectedBorderColor = DrugSelectorPalette.SkyBlue,
                            )
                        }
                    }
                }
            }

            // Motion-governed fuzzy search results
            AuStateTransition(
                targetState = panelState,
                label = "DrugFirstSearchPanel",
            ) { state ->
                when (state) {
                    DrugFirstSearchPanelState.IDLE -> Unit

                    DrugFirstSearchPanelState.MIN_CHARS -> {
                        Text(
                            text = stringResource(R.string.rx_comed_min_chars_hint),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }

                    DrugFirstSearchPanelState.LOADING -> {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            modifier = Modifier.padding(vertical = AutamedicaTokens.Spacing.Xxs),
                        ) {
                            AuSpinner(
                                size = 16.dp,
                                strokeWidth = 2.dp,
                                color = DrugSelectorPalette.SkyBlue,
                            )
                            Text(
                                text = stringResource(R.string.rx_comed_searching),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }

                    DrugFirstSearchPanelState.ERROR -> {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.DangerTint,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.DangerBorder,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Text(
                                    text = stringResource(
                                        if (isArgentina) R.string.rx_ar_search_error else R.string.rx_flow_drug_search_error,
                                    ),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.DangerText,
                                )
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                ) {
                                    AuButton(
                                        text = stringResource(R.string.rx_comed_search_retry),
                                        onClick = onRetrySearch,
                                        variant = AuButtonVariant.SKY_ACTION,
                                        leadingIcon = Icons.Rounded.Refresh,
                                        shape = AutamedicaTokens.Shapes.Pill,
                                    )
                                    if (trimmedQuery.length >= 2) {
                                        AuButton(
                                            text = stringResource(R.string.rx_flow_add_drug_free_text, trimmedQuery),
                                            onClick = {
                                                onUseFreeTextDrug(trimmedQuery)
                                                focusManager.clearFocus()
                                                keyboardController?.hide()
                                            },
                                            variant = AuButtonVariant.SECONDARY,
                                            leadingIcon = Icons.Rounded.Add,
                                            shape = AutamedicaTokens.Shapes.Pill,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    DrugFirstSearchPanelState.RESULTS -> {
                        if (isArgentina) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                uiState.arPresentationCorrectedQuery?.let { corrected ->
                                    Text(
                                        text = stringResource(R.string.rx_vademecum_typo_hint, corrected),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.SemiBold,
                                        color = DrugSelectorPalette.SkyText,
                                    )
                                }

                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = DrugSelectorPalette.White,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        DrugSelectorPalette.SkyBorder,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column {
                                        uiState.arPresentationResults.take(8).forEachIndexed { idx, option ->
                                            if (idx > 0) {
                                                HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                                            }
                                            val formattedPvp = remember(option.pvpReferenceArs) {
                                                formatArPvpReference(option.pvpReferenceArs)
                                            }
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .minimumInteractiveComponentSize()
                                                    .heightIn(min = 60.dp)
                                                    .clickable {
                                                        onSelectArPresentation(option)
                                                        focusManager.clearFocus()
                                                        keyboardController?.hide()
                                                    }
                                                    .padding(
                                                        horizontal = AutamedicaTokens.Spacing.Sm,
                                                        vertical = AutamedicaTokens.Spacing.Xs,
                                                    ),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                            ) {
                                                Column(
                                                    modifier = Modifier.weight(1f),
                                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                                ) {
                                                    Text(
                                                        text = option.displayTitle,
                                                        style = AutamedicaTokens.Typography.BodyStrong,
                                                        color = AutamedicaTokens.Colors.TextPrimary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    if (option.hasDistinctBrand) {
                                                        Text(
                                                            text = option.principioActivo,
                                                            style = AutamedicaTokens.Typography.Caption,
                                                            fontWeight = FontWeight.Medium,
                                                            color = DrugSelectorPalette.SkyText,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                    }
                                                    Text(
                                                        text = listOfNotNull(
                                                            option.presentacion.takeIf { it.isNotBlank() },
                                                            option.laboratorio?.takeIf { it.isNotBlank() },
                                                        ).joinToString(" · "),
                                                        style = AutamedicaTokens.Typography.Caption,
                                                        color = AutamedicaTokens.Colors.TextSecondary,
                                                        maxLines = 2,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    if (formattedPvp != null) {
                                                        Text(
                                                            text = stringResource(
                                                                R.string.rx_ar_pvp_reference_line,
                                                                formattedPvp,
                                                            ),
                                                            style = AutamedicaTokens.Typography.Caption,
                                                            fontWeight = FontWeight.SemiBold,
                                                            color = DrugSelectorPalette.SkyText,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                        Text(
                                                            text = stringResource(R.string.rx_ar_pvp_legend),
                                                            style = AutamedicaTokens.Typography.Badge,
                                                            color = AutamedicaTokens.Colors.TextMuted,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                    }
                                                }
                                                Box(
                                                    modifier = Modifier
                                                        .size(30.dp)
                                                        .clip(CircleShape)
                                                        .background(DrugSelectorPalette.SkySurface),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        imageVector = Icons.Rounded.Add,
                                                        contentDescription = stringResource(R.string.rx_vademecum_add_to_rx_cd),
                                                        tint = DrugSelectorPalette.SkyBlue,
                                                        modifier = Modifier.size(18.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                val resolvedBrand = uiState.drugSearchResolvedBrand
                                val corrected = uiState.drugSearchCorrectedQuery
                                if (resolvedBrand != null && corrected != null) {
                                    Text(
                                        text = stringResource(
                                            R.string.rx_vademecum_brand_resolved_hint,
                                            resolvedBrand,
                                            corrected,
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.SemiBold,
                                        color = DrugSelectorPalette.SkyText,
                                    )
                                } else if (corrected != null) {
                                    Text(
                                        text = stringResource(R.string.rx_vademecum_typo_hint, corrected),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.SemiBold,
                                        color = DrugSelectorPalette.SkyText,
                                    )
                                }

                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = DrugSelectorPalette.White,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        DrugSelectorPalette.SkyBorder,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column {
                                        uiState.drugSearchResults.take(6).forEachIndexed { idx, sug ->
                                            if (idx > 0) {
                                                HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                                            }
                                            val drugName = VademecumGuardiaLocalizer.drugName(
                                                innEs = sug.innEs,
                                                dcbPt = sug.dcbPt,
                                                locale = displayLocale,
                                            )
                                            val drugClass = VademecumGuardiaLocalizer.pharmacologicalClass(
                                                rawCategory = sug.category,
                                                locale = displayLocale,
                                            )
                                            val prefill = remember(sug.id, sug.guardiaAdultDosing, displayLocale) {
                                                parseVademecumAdultDosing(
                                                    rawGuardiaAdultDosing = sug.guardiaAdultDosing,
                                                    isValidatedMonograph = sug.isValidatedMonograph,
                                                    locale = displayLocale,
                                                )
                                            }
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .minimumInteractiveComponentSize()
                                                    .heightIn(min = 52.dp)
                                                    .clickable {
                                                        onSelectSuggestion(sug)
                                                        focusManager.clearFocus()
                                                        keyboardController?.hide()
                                                    }
                                                    .padding(
                                                        horizontal = AutamedicaTokens.Spacing.Sm,
                                                        vertical = AutamedicaTokens.Spacing.Xs,
                                                    ),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                            ) {
                                                Column(
                                                    modifier = Modifier.weight(1f),
                                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                                ) {
                                                    Text(
                                                        text = drugName,
                                                        style = AutamedicaTokens.Typography.BodyStrong,
                                                        color = AutamedicaTokens.Colors.TextPrimary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    val meta = listOfNotNull(
                                                        prefill.dosage.takeIf { it.isNotBlank() },
                                                        prefill.frequency.takeIf { it.isNotBlank() },
                                                        drugClass.takeIf { it.isNotBlank() },
                                                    ).joinToString(" · ")
                                                    if (meta.isNotBlank()) {
                                                        Text(
                                                            text = meta,
                                                            style = AutamedicaTokens.Typography.Caption,
                                                            color = AutamedicaTokens.Colors.TextSecondary,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                    }
                                                }
                                                Box(
                                                    modifier = Modifier
                                                        .size(30.dp)
                                                        .clip(CircleShape)
                                                        .background(DrugSelectorPalette.SkySurface),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        imageVector = Icons.Rounded.Add,
                                                        contentDescription = stringResource(R.string.rx_vademecum_add_to_rx_cd),
                                                        tint = DrugSelectorPalette.SkyBlue,
                                                        modifier = Modifier.size(18.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    DrugFirstSearchPanelState.NO_RESULTS -> {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Text(
                                    text = stringResource(
                                        if (isArgentina) R.string.rx_ar_search_no_results else R.string.rx_flow_drug_no_results,
                                        trimmedQuery,
                                    ),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                )
                                AuButton(
                                    text = stringResource(R.string.rx_flow_add_drug_free_text, trimmedQuery),
                                    onClick = {
                                        onUseFreeTextDrug(trimmedQuery)
                                        focusManager.clearFocus()
                                        keyboardController?.hide()
                                    },
                                    variant = AuButtonVariant.SECONDARY,
                                    leadingIcon = Icons.Rounded.Add,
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

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
private fun MedicationItemFormCard(
    itemNumber: Int,
    canDelete: Boolean,
    itemState: PrescriptionItemFormState,
    notes: String = "",
    onNotesChange: (String) -> Unit = {},
    showNotesField: Boolean = false,
    isArgentina: Boolean = false,
    loadVariants: suspend (String) -> Result<List<ArPresentationOption>> = { Result.success(emptyList()) },
    onSelectVariant: (ArPresentationOption) -> Unit = {},
    isNameError: Boolean = false,
    isDosageError: Boolean = false,
    isFrequencyError: Boolean = false,
    dosageFocusRequester: FocusRequester = remember { FocusRequester() },
    dosageBringIntoViewRequester: BringIntoViewRequester = remember { BringIntoViewRequester() },
    frequencyFocusRequester: FocusRequester = remember { FocusRequester() },
    frequencyBringIntoViewRequester: BringIntoViewRequester = remember { BringIntoViewRequester() },
    onClearMedication: () -> Unit = {},
    onDosageChange: (String) -> Unit,
    onFrequencyChange: (String) -> Unit,
    onDurationChange: (String) -> Unit,
    onQuantityChange: (Int) -> Unit = {},
    onInstructionsChange: (String) -> Unit,
    onDelete: () -> Unit,
) {
    var extraIndicationsExpanded by remember { mutableStateOf(false) }
    val needsPosology = shouldExpandPosologyEditorByDefault(
        dosage = itemState.dosage,
        frequency = itemState.frequency,
        isArgentina = isArgentina,
        isDosageError = isDosageError,
        isFrequencyError = isFrequencyError,
    )
    // Keep the editor open as the user fills in a missing dose or frequency.
    var editingPosology by remember(itemState.genericName, itemState.isResolvingVademecumMapping) {
        mutableStateOf(needsPosology)
    }
    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = DrugSelectorPalette.SkyText,
        unfocusedTextColor = DrugSelectorPalette.SkyText,
        focusedContainerColor = DrugSelectorPalette.White,
        unfocusedContainerColor = DrugSelectorPalette.White,
        focusedBorderColor = DrugSelectorPalette.SkyBlue,
        unfocusedBorderColor = DrugSelectorPalette.SkyBorder,
        errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
        errorLabelColor = AutamedicaTokens.Colors.DangerVivid,
        focusedLabelColor = DrugSelectorPalette.SkyText,
        unfocusedLabelColor = DrugSelectorPalette.SkyText,
        unfocusedPlaceholderColor = DrugSelectorPalette.SkyText,
        cursorColor = DrugSelectorPalette.SkyBlue,
    )
    val resolvedMedicationDisplay = itemState.medicationName.ifBlank { itemState.genericName }.trim()

    AuCard(
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Card,
        borderColor = if (isNameError) AutamedicaTokens.Colors.DangerVivid else DrugSelectorPalette.SkyBorder,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Sm),
        shadowElevation = AutamedicaTokens.Elevation.None,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Selected Drug Header with 1-tap Change
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = DrugSelectorPalette.SkySurface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(
                        start = AutamedicaTokens.Spacing.Sm,
                        end = AutamedicaTokens.Spacing.Xxs,
                        top = AutamedicaTokens.Spacing.Xs,
                        bottom = AutamedicaTokens.Spacing.Xs,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = resolvedMedicationDisplay.ifBlank {
                                stringResource(R.string.doctor_create_rx_medication_item_title, itemNumber)
                            },
                            style = RxPostSelectionTypeScale.DrugHeroStyle,
                            color = DrugSelectorPalette.SkyText,
                        )
                        val genericSubtitle = itemState.genericName.trim()
                            .takeIf { it.isNotEmpty() && !it.equals(resolvedMedicationDisplay, ignoreCase = true) }
                        if (genericSubtitle != null) {
                            Text(
                                text = genericSubtitle,
                                style = RxPostSelectionTypeScale.SecondaryMetaStyle,
                                color = DrugSelectorPalette.SkyText,
                            )
                        }
                    }
                    TextButton(
                        onClick = onClearMedication,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_create_rx_med_change),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = DrugSelectorPalette.SkyText,
                            maxLines = 1,
                            softWrap = false,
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
            }

            if (itemState.isResolvingVademecumMapping) {
                Text(
                    text = stringResource(R.string.rx_ar_vademecum_checking),
                    style = RxPostSelectionTypeScale.SecondaryMetaStyle,
                    color = DrugSelectorPalette.SkyText,
                )
            }

            val showPosologyEditor = editingPosology || needsPosology
            if (!showPosologyEditor) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(
                            onClickLabel = stringResource(R.string.rx_post_select_edit_dose),
                            onClick = { editingPosology = true },
                        )
                        .minimumInteractiveComponentSize()
                        .padding(horizontal = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = listOf(itemState.dosage, itemState.frequency, itemState.duration)
                            .filter { it.isNotBlank() }.joinToString(" · "),
                        style = RxPostSelectionTypeScale.DoseSecondaryStyle,
                        color = DrugSelectorPalette.SkyText,
                        modifier = Modifier.weight(1f),
                    )
                    Icon(
                        imageVector = Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = DrugSelectorPalette.SkyText,
                    )
                }
            } else {
                // 1. Dosage + Preset Chips
                Column(
                    modifier = Modifier
                        .bringIntoViewRequester(dosageBringIntoViewRequester)
                        .then(rememberBringIntoViewOnFocusModifier()),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    OutlinedTextField(
                        value = itemState.dosage,
                        textStyle = RxPostSelectionTypeScale.DoseSecondaryStyle,
                        trailingIcon = if (!needsPosology) {
                            {
                                IconButton(onClick = { editingPosology = false }) {
                                    Icon(
                                        imageVector = Icons.Rounded.ExpandLess,
                                        contentDescription = stringResource(R.string.rx_post_select_done_dose),
                                        tint = DrugSelectorPalette.SkyText,
                                    )
                                }
                            }
                        } else {
                            null
                        },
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
                        singleLine = true,
                        shape = AutamedicaTokens.Shapes.Card,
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
            }

            if (!itemState.isResolvingVademecumMapping) {
                itemState.vademecumAdultDosingReference?.takeIf { it.isNotBlank() }?.let { dosingRef ->
                    Text(
                        text = stringResource(R.string.rx_flow_vademecum_dosing_source, dosingRef),
                        style = RxPostSelectionTypeScale.SecondaryMetaStyle,
                        color = DrugSelectorPalette.SkyText,
                    )
                }
            }

            PrescriptionSecondaryAttributes(
                item = itemState,
                isArgentina = isArgentina,
                loadVariants = loadVariants,
                onSelectVariant = onSelectVariant,
            )

            if (showPosologyEditor) {
                // 2. Frequency + Preset Chips
                Column(
                    modifier = Modifier
                        .bringIntoViewRequester(frequencyBringIntoViewRequester)
                        .then(rememberBringIntoViewOnFocusModifier()),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    OutlinedTextField(
                        value = itemState.frequency,
                        textStyle = RxPostSelectionTypeScale.DoseSecondaryStyle,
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
                        singleLine = true,
                        shape = AutamedicaTokens.Shapes.Card,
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

                // 3. Duration + Preset Chips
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
                        singleLine = true,
                        shape = AutamedicaTokens.Shapes.Card,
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
            }

            if (isArgentina) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.rx_ar_quantity_label),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        listOf(1, 2, 3).forEach { qty ->
                            SelectablePresetChip(
                                text = pluralStringResource(R.plurals.rx_ar_quantity_unit, qty, qty),
                                selected = itemState.quantity == qty,
                                onClick = { onQuantityChange(qty) },
                            )
                        }
                    }
                }
            }

            // 4. Optional Indications & Pharmacy Notes (collapsed by default)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .minimumInteractiveComponentSize()
                    .clickable { extraIndicationsExpanded = !extraIndicationsExpanded },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = stringResource(
                        if (extraIndicationsExpanded) R.string.rx_flow_less_options else R.string.rx_flow_more_options,
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = DrugSelectorPalette.SkyText,
                )
                Icon(
                    imageVector = if (extraIndicationsExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = DrugSelectorPalette.SkyText,
                    modifier = Modifier.size(18.dp),
                )
            }

            AuExpandableContent(
                visible = extraIndicationsExpanded,
                label = "RxExtraIndicationsExpand",
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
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
                            shape = AutamedicaTokens.Shapes.Card,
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

                    if (showNotesField) {
                        OutlinedTextField(
                            value = notes,
                            onValueChange = onNotesChange,
                            label = { Text(stringResource(R.string.doctor_create_rx_notes_label)) },
                            placeholder = { Text(stringResource(R.string.doctor_create_rx_notes_placeholder)) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .then(rememberBringIntoViewOnFocusModifier()),
                            minLines = 2,
                            maxLines = 4,
                            shape = AutamedicaTokens.Shapes.Card,
                            colors = fieldColors,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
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
    val quickDiagnoses = remember { COMMON_CIE10_DIAGNOSES.take(4) }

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

            if (currentDiagnosis.isBlank()) {
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    quickDiagnoses.forEach { cieItem ->
                        SelectablePresetChip(
                            text = "${cieItem.code} · ${cieItem.description.substringBefore(" (")}",
                            selected = false,
                            onClick = {
                                onDiagnosisChange(cieItem.description, cieItem.code)
                                diagSuggestionsExpanded = false
                            },
                        )
                    }
                }
            }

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
                    vademecumAdultDosingReference = "500 mg a 1 g a cada 6-8 h",
                ),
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
