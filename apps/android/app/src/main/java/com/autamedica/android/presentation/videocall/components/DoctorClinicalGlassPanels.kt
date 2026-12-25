package com.autamedica.android.presentation.videocall.components

import android.content.Intent
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Assignment
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.CallClinicalGuidance
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.InCallDocumentPolicy
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.autamedica.android.presentation.videocall.DoctorClinicalCameraState
import com.autamedica.android.presentation.videocall.DoctorClinicalRailTool
import com.autamedica.android.presentation.videocall.FichaSoapSubTab
import com.autamedica.android.presentation.videocall.InCallCertificateDraft
import com.autamedica.android.presentation.videocall.InCallOrderDraft
import com.autamedica.android.presentation.videocall.InCallPrescriptionDraft
import com.autamedica.android.presentation.videocall.InCallPrescriptionDraftItem
import java.util.Locale

/**
 * Floating frosted-glass clinical panel container over full-bleed patient video (#1258).
 *
 * Key invariants:
 * - Strictly ONE clinical function open at a time (never stacks Guide + Document simultaneously).
 * - Bounded to <= 46% screen height and left of the right vertical rail so the patient's face
 *   and expression stay visible and recognizable even while issuing documents.
 * - Real neutral dark frosted glass with crisp border and shadow (never a solid white bottom bar).
 * - Full legible text inside all clinical forms and summaries.
 */
@Composable
fun DoctorClinicalGlassPanelHost(
    cameraState: DoctorClinicalCameraState,
    guidance: CallClinicalGuidance,
    clinicalContext: PatientClinicalContext?,
    patientName: String,
    chiefComplaint: String?,
    patientQuickFacts: List<String>,
    countryCode: String?,
    patientCareCountryCode: String?,
    patientLinked: Boolean,
    canIssueDocuments: Boolean,
    canIssuePrescription: Boolean,
    memedEncounterAvailable: Boolean,
    isSubmittingPrescription: Boolean,
    isSubmittingCertificate: Boolean,
    isSubmittingOrder: Boolean,
    isOpeningMemed: Boolean,
    isVerifyingMemedPrescription: Boolean,
    memedLaunchError: String?,
    memedLaunchNotice: String?,
    consultationNotes: String,
    isSavingNotes: Boolean,
    notesSaved: Boolean,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
    onOpenFullSoap: (() -> Unit)?,
    onClosePanel: () -> Unit,
    onSwitchTool: (DoctorClinicalRailTool) -> Unit,
    onSelectFichaSubTab: (FichaSoapSubTab) -> Unit,
    onUpdatePrescriptionDraft: (InCallPrescriptionDraft) -> Unit,
    onAddPrescriptionDraftItem: () -> Unit,
    onRemovePrescriptionDraftItem: (Int) -> Unit,
    onIssuePrescription: (items: List<InCallPrescriptionDraftItem>, diagnosis: String, onResult: (Boolean, String?) -> Unit) -> Unit,
    onOpenMemed: (() -> Unit)?,
    onUpdateCertificateDraft: (InCallCertificateDraft) -> Unit,
    onIssueCertificate: (type: CertificateType, daysOfRest: Int, diagnosis: String, hideDiagnosis: Boolean, onResult: (Boolean, String?) -> Unit) -> Unit,
    onUpdateOrderDraft: (InCallOrderDraft) -> Unit,
    onAddOrderPractice: () -> Unit,
    onRemoveOrderPractice: (Int) -> Unit,
    onIssueOrder: (studyType: StudyType, practices: List<PracticeItem>, diagnosis: String, notes: String?, onResult: (Boolean, String?) -> Unit) -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val maxPanelHeight = (LocalConfiguration.current.screenHeightDp * 0.46f).dp.coerceAtLeast(240.dp)

    AnimatedVisibility(
        visible = cameraState.activeTool != null,
        enter = fadeIn(AutamedicaMotion.standardTween(reducedMotion)) +
            slideInHorizontally(AutamedicaMotion.standardTween(reducedMotion)) { width -> width / 6 },
        exit = fadeOut(AutamedicaMotion.quickTween(reducedMotion)) +
            slideOutHorizontally(AutamedicaMotion.quickTween(reducedMotion)) { width -> width / 6 },
        modifier = modifier,
    ) {
        val activeTool = cameraState.activeTool ?: return@AnimatedVisibility
        val accentColor = panelAccentColor(activeTool)

        Surface(
            shape = AutamedicaTokens.Shapes.Sheet,
            color = ClinicalGlassSurface,
            border = BorderStroke(1.dp, ClinicalGlassBorder),
            shadowElevation = 14.dp,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = maxPanelHeight)
                .imePadding(),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Header with distinct semantic icon color + full title + close button
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            start = AutamedicaTokens.Spacing.Md,
                            top = AutamedicaTokens.Spacing.Sm,
                            end = AutamedicaTokens.Spacing.Xs,
                            bottom = AutamedicaTokens.Spacing.Xs,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(accentColor),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = panelHeaderIcon(activeTool),
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = panelTitle(activeTool),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = ClinicalGlassTextPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        if (patientName.isNotBlank()) {
                            Text(
                                text = patientName,
                                style = AutamedicaTokens.Typography.Badge,
                                color = ClinicalGlassTextMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    IconButton(
                        onClick = onClosePanel,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = stringResource(R.string.videocall_panel_close_cd),
                            tint = ClinicalGlassTextSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }

                // Content transitions smoothly between single active clinical functions
                AnimatedContent(
                    targetState = activeTool,
                    transitionSpec = {
                        fadeIn(AutamedicaMotion.quickTween(reducedMotion)) togetherWith
                            fadeOut(AutamedicaMotion.microTween(reducedMotion))
                    },
                    label = "ClinicalGlassPanelContent",
                ) { tool ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(
                                start = AutamedicaTokens.Spacing.Md,
                                end = AutamedicaTokens.Spacing.Md,
                                bottom = AutamedicaTokens.Spacing.Md,
                            ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        when (tool) {
                            DoctorClinicalRailTool.GUIDE -> GuideGlassContent(
                                guidance = guidance,
                                chiefComplaint = chiefComplaint,
                                patientQuickFacts = patientQuickFacts,
                                onSwitchTool = onSwitchTool,
                            )

                            DoctorClinicalRailTool.PRESCRIPTION -> PrescriptionGlassContent(
                                draft = cameraState.prescriptionDraft,
                                countryCode = countryCode,
                                patientCareCountryCode = patientCareCountryCode,
                                patientLinked = patientLinked,
                                canIssueDocuments = canIssueDocuments,
                                canIssuePrescription = canIssuePrescription,
                                memedEncounterAvailable = memedEncounterAvailable,
                                isSubmitting = isSubmittingPrescription || isOpeningMemed || isVerifyingMemedPrescription,
                                isVerifyingMemed = isVerifyingMemedPrescription,
                                memedLaunchError = memedLaunchError,
                                memedLaunchNotice = memedLaunchNotice,
                                onUpdateDraft = onUpdatePrescriptionDraft,
                                onAddDraftItem = onAddPrescriptionDraftItem,
                                onRemoveDraftItem = onRemovePrescriptionDraftItem,
                                onOpenMemed = onOpenMemed,
                                onIssuePrescription = onIssuePrescription,
                            )

                            DoctorClinicalRailTool.CERTIFICATE -> CertificateGlassContent(
                                draft = cameraState.certificateDraft,
                                chiefComplaint = chiefComplaint,
                                countryCode = countryCode,
                                patientCareCountryCode = patientCareCountryCode,
                                patientLinked = patientLinked,
                                canIssueDocuments = canIssueDocuments,
                                memedEncounterAvailable = memedEncounterAvailable,
                                isSubmitting = isSubmittingCertificate || isOpeningMemed || isVerifyingMemedPrescription,
                                memedLaunchError = memedLaunchError,
                                memedLaunchNotice = memedLaunchNotice,
                                onUpdateDraft = onUpdateCertificateDraft,
                                onOpenMemed = onOpenMemed,
                                onIssueCertificate = onIssueCertificate,
                            )

                            DoctorClinicalRailTool.ORDER -> OrderGlassContent(
                                draft = cameraState.orderDraft,
                                countryCode = countryCode,
                                patientCareCountryCode = patientCareCountryCode,
                                patientLinked = patientLinked,
                                canIssueDocuments = canIssueDocuments,
                                isSubmitting = isSubmittingOrder,
                                onUpdateDraft = onUpdateOrderDraft,
                                onAddPractice = onAddOrderPractice,
                                onRemovePractice = onRemoveOrderPractice,
                                onIssueOrder = onIssueOrder,
                            )

                            DoctorClinicalRailTool.FICHA_SOAP -> FichaSoapGlassContent(
                                selectedTab = cameraState.fichaSubTab,
                                onSelectTab = onSelectFichaSubTab,
                                clinicalContext = clinicalContext,
                                chiefComplaint = chiefComplaint,
                                consultationNotes = consultationNotes,
                                isSavingNotes = isSavingNotes,
                                notesSaved = notesSaved,
                                countryCode = countryCode,
                                onNotesChange = onNotesChange,
                                onSaveNotes = onSaveNotes,
                                onOpenFullSoap = onOpenFullSoap,
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GuideGlassContent(
    guidance: CallClinicalGuidance,
    chiefComplaint: String?,
    patientQuickFacts: List<String>,
    onSwitchTool: (DoctorClinicalRailTool) -> Unit,
) {
    val motivo = guidance.chiefComplaint?.takeIf { it.isNotBlank() }
        ?: chiefComplaint?.takeIf { it.isNotBlank() }
        ?: stringResource(R.string.videocall_guide_default_complaint)
    val questions = remember(guidance.suggestedQuestions) { guidance.suggestedQuestions.take(5) }
    var checkedQuestions by remember(questions) { mutableStateOf(setOf<Int>()) }

    Text(
        text = motivo,
        style = AutamedicaTokens.Typography.BodyStrong,
        color = ClinicalGlassTextPrimary,
    )

    // Quick facts (NEVER includes "Anamnese XX%")
    if (patientQuickFacts.isNotEmpty() || guidance.redFlags.isNotEmpty()) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            guidance.redFlags.take(2).forEach { redFlag ->
                GlassTagChip(
                    text = redFlag,
                    bg = Color(0x40DC2626),
                    border = AutamedicaTokens.Colors.DangerVivid.copy(alpha = 0.7f),
                    fg = Color(0xFFFECACA),
                )
            }
            patientQuickFacts.take(4).forEach { fact ->
                val isAllergy = fact.startsWith("Alergia", ignoreCase = true)
                GlassTagChip(
                    text = fact,
                    bg = if (isAllergy) Color(0x40DC2626) else Color(0x26FFFFFF),
                    border = if (isAllergy) AutamedicaTokens.Colors.DangerVivid.copy(alpha = 0.7f) else ClinicalGlassBorder,
                    fg = if (isAllergy) Color(0xFFFECACA) else ClinicalGlassTextSecondary,
                )
            }
        }
    }

    // Existing suggested questions checklist
    if (questions.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
            questions.forEachIndexed { idx, q ->
                val done = idx in checkedQuestions
                Surface(
                    onClick = {
                        checkedQuestions = if (done) checkedQuestions - idx else checkedQuestions + idx
                    },
                    shape = AutamedicaTokens.Shapes.Card,
                    color = if (done) Color(0x3315803D) else Color(0x1FFFFFFF),
                    border = BorderStroke(
                        1.dp,
                        if (done) AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.7f) else ClinicalGlassBorder,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = if (done) AutamedicaTokens.Colors.CertificateBright else ClinicalGlassTextMuted,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = q.question,
                            style = AutamedicaTokens.Typography.Caption,
                            color = ClinicalGlassTextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }

    // Quick clinical jumps preserving distinct semantic colors
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        GlassActionPill(
            label = stringResource(R.string.videocall_panel_prescription_title),
            accent = AutamedicaTokens.Colors.RxVivid,
            onClick = { onSwitchTool(DoctorClinicalRailTool.PRESCRIPTION) },
        )
        GlassActionPill(
            label = stringResource(R.string.videocall_panel_certificate_title),
            accent = AutamedicaTokens.Colors.CertificateVivid,
            onClick = { onSwitchTool(DoctorClinicalRailTool.CERTIFICATE) },
        )
        GlassActionPill(
            label = stringResource(R.string.videocall_panel_order_title),
            accent = AutamedicaTokens.Colors.OrdersVivid,
            onClick = { onSwitchTool(DoctorClinicalRailTool.ORDER) },
        )
        GlassActionPill(
            label = stringResource(R.string.videocall_panel_ficha_title),
            accent = AutamedicaTokens.Colors.ImagingVivid,
            onClick = { onSwitchTool(DoctorClinicalRailTool.FICHA_SOAP) },
        )
    }
}

@Composable
private fun PrescriptionGlassContent(
    draft: InCallPrescriptionDraft,
    countryCode: String?,
    patientCareCountryCode: String?,
    patientLinked: Boolean,
    canIssueDocuments: Boolean,
    canIssuePrescription: Boolean,
    memedEncounterAvailable: Boolean,
    isSubmitting: Boolean,
    isVerifyingMemed: Boolean,
    memedLaunchError: String?,
    memedLaunchNotice: String?,
    onUpdateDraft: (InCallPrescriptionDraft) -> Unit,
    onAddDraftItem: () -> Unit,
    onRemoveDraftItem: (Int) -> Unit,
    onOpenMemed: (() -> Unit)?,
    onIssuePrescription: (List<InCallPrescriptionDraftItem>, String, (Boolean, String?) -> Unit) -> Unit,
) {
    val eligible = canIssueDocuments && canIssuePrescription
    val countriesMatch = InCallDocumentPolicy.countriesMatchForDocumentIssuance(countryCode, patientCareCountryCode)
    val validationRequired = stringResource(R.string.in_call_validation_medication_diagnosis)
    val issueErrorFallback = stringResource(R.string.in_call_prescription_error)

    EligibilityBanners(patientLinked = patientLinked, eligible = eligible, countriesMatch = countriesMatch)

    if (draft.lastIssuedRef != null) {
        GlassSuccessCard(
            title = stringResource(R.string.in_call_prescription_issued),
            reference = stringResource(R.string.in_call_document_reference, draft.lastIssuedRef),
            actionLabel = stringResource(R.string.in_call_prepare_another),
            onAction = { onUpdateDraft(InCallPrescriptionDraft()) },
        )
        return
    }

    draft.errorMessage?.let { GlassErrorBanner(it) }

    if (countryCode == "BR") {
        Text(
            text = stringResource(R.string.in_call_memed_rx_title),
            style = AutamedicaTokens.Typography.BodyStrong,
            color = ClinicalGlassTextPrimary,
        )
        Text(
            text = stringResource(R.string.in_call_memed_rx_description),
            style = AutamedicaTokens.Typography.Caption,
            color = ClinicalGlassTextSecondary,
        )
        memedLaunchError?.let { GlassErrorBanner(it) }
        memedLaunchNotice?.let { GlassInfoBanner(it) }
        GlassPrimaryButton(
            text = if (isSubmitting || isVerifyingMemed) {
                stringResource(R.string.in_call_memed_rx_opening)
            } else {
                stringResource(R.string.in_call_memed_rx_open_action)
            },
            containerColor = AutamedicaTokens.Colors.RxVivid,
            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
            isLoading = isSubmitting || isVerifyingMemed,
            enabled = onOpenMemed != null && !isSubmitting && memedEncounterAvailable && countriesMatch && eligible,
            onClick = { onOpenMemed?.invoke() },
        )
        return
    }

    // AR Native Prescription form with multi-item add/remove + draft preserved across tool switches
    if (draft.items.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
            draft.items.forEachIndexed { idx, item ->
                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = Color(0x240095E8),
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxVivid.copy(alpha = 0.6f)),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = item.medicationName,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                color = ClinicalGlassTextPrimary,
                            )
                            val detailLine = listOf(item.dosage, item.instructions)
                                .filter { it.isNotBlank() }
                                .joinToString(" · ")
                            if (detailLine.isNotBlank()) {
                                Text(
                                    text = detailLine,
                                    style = AutamedicaTokens.Typography.Badge,
                                    color = ClinicalGlassTextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                        IconButton(
                            onClick = { onRemoveDraftItem(idx) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = stringResource(R.string.videocall_rx_remove_item_cd),
                                tint = ClinicalGlassTextSecondary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
            }
        }
    }

    GlassTextField(
        value = draft.medicationName,
        onValueChange = { onUpdateDraft(draft.copy(medicationName = it, errorMessage = null)) },
        label = stringResource(R.string.in_call_medication_label),
        placeholder = stringResource(R.string.in_call_medication_placeholder),
        accentColor = AutamedicaTokens.Colors.RxVivid,
        enabled = !isSubmitting,
    )
    GlassTextField(
        value = draft.dosage,
        onValueChange = { onUpdateDraft(draft.copy(dosage = it, errorMessage = null)) },
        label = stringResource(R.string.in_call_dosage_label),
        placeholder = stringResource(R.string.in_call_dosage_placeholder),
        accentColor = AutamedicaTokens.Colors.RxVivid,
        enabled = !isSubmitting,
    )
    if (draft.medicationName.isNotBlank()) {
        OutlinedButton(
            onClick = onAddDraftItem,
            enabled = !isSubmitting,
            shape = AutamedicaTokens.Shapes.Pill,
            border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxVivid),
            modifier = Modifier.heightIn(min = 48.dp),
        ) {
            Icon(Icons.Rounded.Add, contentDescription = null, tint = AutamedicaTokens.Colors.RxVivid, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text(stringResource(R.string.videocall_rx_add_item), color = ClinicalGlassTextPrimary, style = AutamedicaTokens.Typography.Caption)
        }
    }
    GlassTextField(
        value = draft.diagnosis,
        onValueChange = { onUpdateDraft(draft.copy(diagnosis = it, errorMessage = null)) },
        label = stringResource(R.string.in_call_diagnosis_required),
        placeholder = stringResource(R.string.in_call_diagnosis_placeholder),
        accentColor = AutamedicaTokens.Colors.RxVivid,
        enabled = !isSubmitting,
    )
    GlassTextField(
        value = draft.instructions,
        onValueChange = { onUpdateDraft(draft.copy(instructions = it, errorMessage = null)) },
        label = stringResource(R.string.in_call_instructions_label),
        placeholder = stringResource(R.string.in_call_instructions_placeholder),
        accentColor = AutamedicaTokens.Colors.RxVivid,
        enabled = !isSubmitting,
        singleLine = false,
    )

    val effectiveItems = buildList {
        addAll(draft.items)
        val pendingMed = draft.medicationName.trim()
        if (pendingMed.isNotEmpty()) {
            add(
                InCallPrescriptionDraftItem(
                    medicationName = pendingMed,
                    dosage = draft.dosage.trim(),
                    instructions = draft.instructions.trim(),
                ),
            )
        }
    }

    GlassPrimaryButton(
        text = if (isSubmitting) {
            stringResource(R.string.in_call_prescription_issuing)
        } else {
            stringResource(R.string.in_call_prescription_submit)
        },
        containerColor = AutamedicaTokens.Colors.RxVivid,
        contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
        isLoading = isSubmitting,
        enabled = !isSubmitting && effectiveItems.isNotEmpty() && draft.diagnosis.isNotBlank() &&
            countryCode in setOf("AR", "BR") && patientLinked && countriesMatch && eligible,
        onClick = {
            if (effectiveItems.isEmpty() || draft.diagnosis.isBlank()) {
                onUpdateDraft(draft.copy(errorMessage = validationRequired))
                return@GlassPrimaryButton
            }
            onUpdateDraft(draft.copy(errorMessage = null))
            onIssuePrescription(effectiveItems, draft.diagnosis.trim()) { ok, res ->
                if (ok) {
                    onUpdateDraft(draft.copy(lastIssuedRef = res ?: "OK", errorMessage = null))
                } else {
                    onUpdateDraft(draft.copy(errorMessage = res ?: issueErrorFallback))
                }
            }
        },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CertificateGlassContent(
    draft: InCallCertificateDraft,
    chiefComplaint: String?,
    countryCode: String?,
    patientCareCountryCode: String?,
    patientLinked: Boolean,
    canIssueDocuments: Boolean,
    memedEncounterAvailable: Boolean,
    isSubmitting: Boolean,
    memedLaunchError: String?,
    memedLaunchNotice: String?,
    onUpdateDraft: (InCallCertificateDraft) -> Unit,
    onOpenMemed: (() -> Unit)?,
    onIssueCertificate: (CertificateType, Int, String, Boolean, (Boolean, String?) -> Unit) -> Unit,
) {
    val countriesMatch = InCallDocumentPolicy.countriesMatchForDocumentIssuance(countryCode, patientCareCountryCode)
    val certErrorFallback = stringResource(R.string.in_call_certificate_error)

    EligibilityBanners(patientLinked = patientLinked, eligible = canIssueDocuments, countriesMatch = countriesMatch)

    if (draft.lastIssuedRef != null) {
        GlassSuccessCard(
            title = stringResource(R.string.in_call_certificate_draft_saved),
            reference = stringResource(R.string.in_call_document_reference, draft.lastIssuedRef),
            actionLabel = stringResource(R.string.in_call_prepare_another),
            onAction = { onUpdateDraft(InCallCertificateDraft(diagnosis = chiefComplaint.orEmpty(), hideDiagnosis = countryCode == "BR")) },
        )
        return
    }

    draft.errorMessage?.let { GlassErrorBanner(it) }

    if (countryCode == "BR") {
        Text(
            text = stringResource(R.string.in_call_memed_cert_title),
            style = AutamedicaTokens.Typography.BodyStrong,
            color = ClinicalGlassTextPrimary,
        )
        Text(
            text = stringResource(R.string.in_call_memed_cert_description),
            style = AutamedicaTokens.Typography.Caption,
            color = ClinicalGlassTextSecondary,
        )
        memedLaunchError?.let { GlassErrorBanner(it) }
        memedLaunchNotice?.let { GlassInfoBanner(it) }
        GlassPrimaryButton(
            text = stringResource(R.string.in_call_memed_cert_open_action),
            containerColor = AutamedicaTokens.Colors.CertificateBright,
            contentColor = AutamedicaTokens.Colors.TextPrimary,
            isLoading = isSubmitting,
            enabled = onOpenMemed != null && !isSubmitting && memedEncounterAvailable && countriesMatch && canIssueDocuments,
            onClick = { onOpenMemed?.invoke() },
        )
        return
    }

    // Certificate types (green semantic identity)
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        CertificateType.entries.forEach { type ->
            val selected = draft.type == type
            Surface(
                onClick = { onUpdateDraft(draft.copy(type = type, errorMessage = null)) },
                shape = AutamedicaTokens.Shapes.Pill,
                color = if (selected) AutamedicaTokens.Colors.CertificateVivid else Color(0x24FFFFFF),
                border = BorderStroke(
                    1.dp,
                    if (selected) AutamedicaTokens.Colors.CertificateBright else ClinicalGlassBorder,
                ),
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Box(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = type.displayName,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        color = ClinicalGlassTextPrimary,
                    )
                }
            }
        }
    }

    // Days of rest stepper
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = stringResource(R.string.in_call_rest_days),
            style = AutamedicaTokens.Typography.Caption,
            fontWeight = FontWeight.SemiBold,
            color = ClinicalGlassTextPrimary,
        )
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            IconButton(
                onClick = {
                    onUpdateDraft(draft.copy(daysOfRest = (draft.daysOfRest - 1).coerceAtLeast(0)))
                },
                modifier = Modifier.minimumInteractiveComponentSize(),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Remove,
                    contentDescription = stringResource(R.string.videocall_certificate_days_decrease_cd),
                    tint = ClinicalGlassTextPrimary,
                )
            }
            Text(
                text = draft.daysOfRest.toString(),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.CertificateBright,
            )
            IconButton(
                onClick = {
                    onUpdateDraft(draft.copy(daysOfRest = (draft.daysOfRest + 1).coerceAtMost(365)))
                },
                modifier = Modifier.minimumInteractiveComponentSize(),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = stringResource(R.string.videocall_certificate_days_increase_cd),
                    tint = ClinicalGlassTextPrimary,
                )
            }
        }
    }

    GlassTextField(
        value = draft.diagnosis,
        onValueChange = { onUpdateDraft(draft.copy(diagnosis = it, errorMessage = null)) },
        label = stringResource(R.string.in_call_diagnosis_required),
        placeholder = stringResource(R.string.in_call_diagnosis_placeholder),
        accentColor = AutamedicaTokens.Colors.CertificateVivid,
        enabled = !isSubmitting,
    )

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onUpdateDraft(draft.copy(hideDiagnosis = !draft.hideDiagnosis)) },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            checked = draft.hideDiagnosis,
            onCheckedChange = { onUpdateDraft(draft.copy(hideDiagnosis = it)) },
            colors = CheckboxDefaults.colors(
                checkedColor = AutamedicaTokens.Colors.CertificateVivid,
                uncheckedColor = ClinicalGlassTextSecondary,
                checkmarkColor = Color.White,
            ),
        )
        Text(
            text = stringResource(R.string.in_call_hide_diagnosis),
            style = AutamedicaTokens.Typography.Caption,
            color = ClinicalGlassTextSecondary,
        )
    }

    GlassPrimaryButton(
        text = if (isSubmitting) {
            stringResource(R.string.in_call_certificate_saving)
        } else {
            stringResource(R.string.in_call_certificate_submit)
        },
        containerColor = AutamedicaTokens.Colors.CertificateBright,
        contentColor = AutamedicaTokens.Colors.TextPrimary,
        isLoading = isSubmitting,
        enabled = !isSubmitting && draft.diagnosis.isNotBlank() && patientLinked && countriesMatch && canIssueDocuments,
        onClick = {
            onUpdateDraft(draft.copy(errorMessage = null))
            onIssueCertificate(draft.type, draft.daysOfRest, draft.diagnosis, draft.hideDiagnosis) { ok, res ->
                if (ok) {
                    onUpdateDraft(draft.copy(lastIssuedRef = res ?: "OK", errorMessage = null))
                } else {
                    onUpdateDraft(draft.copy(errorMessage = res ?: certErrorFallback))
                }
            }
        },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OrderGlassContent(
    draft: InCallOrderDraft,
    countryCode: String?,
    patientCareCountryCode: String?,
    patientLinked: Boolean,
    canIssueDocuments: Boolean,
    isSubmitting: Boolean,
    onUpdateDraft: (InCallOrderDraft) -> Unit,
    onAddPractice: () -> Unit,
    onRemovePractice: (Int) -> Unit,
    onIssueOrder: (StudyType, List<PracticeItem>, String, String?, (Boolean, String?) -> Unit) -> Unit,
) {
    val countriesMatch = InCallDocumentPolicy.countriesMatchForDocumentIssuance(countryCode, patientCareCountryCode)
    val validationRequired = stringResource(R.string.videocall_order_validation_required)
    val orderErrorFallback = stringResource(R.string.videocall_order_error_fallback)

    EligibilityBanners(patientLinked = patientLinked, eligible = canIssueDocuments, countriesMatch = countriesMatch)

    if (draft.lastIssuedRef != null) {
        GlassSuccessCard(
            title = stringResource(R.string.videocall_order_issued_success),
            reference = stringResource(R.string.in_call_document_reference, draft.lastIssuedRef),
            actionLabel = stringResource(R.string.in_call_prepare_another),
            onAction = { onUpdateDraft(InCallOrderDraft()) },
        )
        return
    }

    draft.errorMessage?.let { GlassErrorBanner(it) }

    // Violet semantic chips for StudyType (Laboratory / Imaging / Cardiology / Other)
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        StudyType.entries.forEach { studyType ->
            val selected = draft.studyType == studyType
            Surface(
                onClick = { onUpdateDraft(draft.copy(studyType = studyType, errorMessage = null)) },
                shape = AutamedicaTokens.Shapes.Pill,
                color = if (selected) AutamedicaTokens.Colors.OrdersVivid else Color(0x24FFFFFF),
                border = BorderStroke(
                    1.dp,
                    if (selected) AutamedicaTokens.Colors.OrdersBorder else ClinicalGlassBorder,
                ),
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Box(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = localizedStudyTypeLabel(studyType),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        color = ClinicalGlassTextPrimary,
                    )
                }
            }
        }
    }

    // Practice list with remove action
    if (draft.practices.isNotEmpty()) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            draft.practices.forEachIndexed { idx, practice ->
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = Color(0x406D28D9),
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.OrdersBorder.copy(alpha = 0.7f)),
                ) {
                    Row(
                        modifier = Modifier.padding(start = AutamedicaTokens.Spacing.Sm, end = 4.dp, top = 4.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = practice.name,
                            style = AutamedicaTokens.Typography.Caption,
                            color = ClinicalGlassTextPrimary,
                        )
                        IconButton(
                            onClick = { onRemovePractice(idx) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = stringResource(R.string.videocall_order_remove_practice_cd),
                                tint = ClinicalGlassTextPrimary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
            }
        }
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        GlassTextField(
            value = draft.practiceInput,
            onValueChange = { onUpdateDraft(draft.copy(practiceInput = it, errorMessage = null)) },
            label = stringResource(R.string.videocall_order_practice_label),
            placeholder = stringResource(R.string.videocall_order_practice_placeholder),
            accentColor = AutamedicaTokens.Colors.OrdersVivid,
            enabled = !isSubmitting,
            modifier = Modifier.weight(1f),
        )
        OutlinedButton(
            onClick = onAddPractice,
            enabled = !isSubmitting && draft.practiceInput.isNotBlank(),
            shape = AutamedicaTokens.Shapes.Pill,
            border = BorderStroke(1.dp, AutamedicaTokens.Colors.OrdersBorder),
            modifier = Modifier.heightIn(min = 52.dp),
        ) {
            Text(
                text = stringResource(R.string.videocall_order_add_practice),
                color = ClinicalGlassTextPrimary,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }

    GlassTextField(
        value = draft.diagnosis,
        onValueChange = { onUpdateDraft(draft.copy(diagnosis = it, errorMessage = null)) },
        label = stringResource(R.string.videocall_order_diagnosis_label),
        placeholder = stringResource(R.string.videocall_order_diagnosis_placeholder),
        accentColor = AutamedicaTokens.Colors.OrdersVivid,
        enabled = !isSubmitting,
    )

    GlassTextField(
        value = draft.notes,
        onValueChange = { onUpdateDraft(draft.copy(notes = it, errorMessage = null)) },
        label = stringResource(R.string.videocall_order_notes_label),
        placeholder = stringResource(R.string.videocall_order_notes_placeholder),
        accentColor = AutamedicaTokens.Colors.OrdersVivid,
        enabled = !isSubmitting,
        singleLine = false,
    )

    val effectivePractices = buildList {
        addAll(draft.practices)
        val pending = draft.practiceInput.trim()
        if (pending.isNotEmpty() && none { it.name.equals(pending, ignoreCase = true) }) {
            add(PracticeItem(name = pending))
        }
    }

    GlassPrimaryButton(
        text = if (isSubmitting) {
            stringResource(R.string.videocall_order_issuing)
        } else {
            stringResource(R.string.videocall_order_submit)
        },
        containerColor = AutamedicaTokens.Colors.OrdersVivid,
        contentColor = Color.White,
        isLoading = isSubmitting,
        enabled = !isSubmitting && effectivePractices.isNotEmpty() && draft.diagnosis.isNotBlank() &&
            patientLinked && countriesMatch && canIssueDocuments,
        onClick = {
            if (effectivePractices.isEmpty() || draft.diagnosis.isBlank()) {
                onUpdateDraft(draft.copy(errorMessage = validationRequired))
                return@GlassPrimaryButton
            }
            onUpdateDraft(draft.copy(errorMessage = null))
            onIssueOrder(
                draft.studyType,
                effectivePractices,
                draft.diagnosis.trim(),
                draft.notes.trim().takeIf { it.isNotEmpty() },
            ) { ok, res ->
                if (ok) {
                    onUpdateDraft(draft.copy(lastIssuedRef = res ?: "OK", errorMessage = null))
                } else {
                    onUpdateDraft(draft.copy(errorMessage = res ?: orderErrorFallback))
                }
            }
        },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FichaSoapGlassContent(
    selectedTab: FichaSoapSubTab,
    onSelectTab: (FichaSoapSubTab) -> Unit,
    clinicalContext: PatientClinicalContext?,
    chiefComplaint: String?,
    consultationNotes: String,
    isSavingNotes: Boolean,
    notesSaved: Boolean,
    countryCode: String?,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
    onOpenFullSoap: (() -> Unit)?,
) {
    // Clean sub-tab switcher inside Ficha / SOAP
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        FichaSoapSubTab.entries.forEach { tab ->
            val selected = selectedTab == tab
            Surface(
                onClick = { onSelectTab(tab) },
                shape = AutamedicaTokens.Shapes.Pill,
                color = if (selected) AutamedicaTokens.Colors.ImagingVivid else Color(0x24FFFFFF),
                border = BorderStroke(
                    1.dp,
                    if (selected) Color(0xCCFFFFFF) else ClinicalGlassBorder,
                ),
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp),
            ) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 8.dp)) {
                    Text(
                        text = when (tab) {
                            FichaSoapSubTab.SUMMARY -> stringResource(R.string.videocall_ficha_tab_summary)
                            FichaSoapSubTab.EVOLUTION_SOAP -> stringResource(R.string.videocall_ficha_tab_soap)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        color = ClinicalGlassTextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }

    when (selectedTab) {
        FichaSoapSubTab.SUMMARY -> {
            val motivo = clinicalContext?.chiefComplaint?.takeIf { it.isNotBlank() }
                ?: chiefComplaint?.takeIf { it.isNotBlank() }
                ?: stringResource(R.string.videocall_guide_default_complaint)
            Text(
                text = motivo,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = ClinicalGlassTextPrimary,
            )

            // Allergies / alerts
            val allergies = clinicalContext?.allergies.orEmpty().filter { it.isNotBlank() }
            Text(
                text = stringResource(R.string.videocall_ficha_allergies_label),
                style = AutamedicaTokens.Typography.Badge,
                color = ClinicalGlassTextMuted,
            )
            if (allergies.isEmpty()) {
                Text(
                    text = stringResource(R.string.videocall_ficha_no_allergies),
                    style = AutamedicaTokens.Typography.Caption,
                    color = ClinicalGlassTextSecondary,
                )
            } else {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    allergies.forEach { allergy ->
                        GlassTagChip(
                            text = allergy,
                            bg = Color(0x40DC2626),
                            border = AutamedicaTokens.Colors.DangerVivid.copy(alpha = 0.7f),
                            fg = Color(0xFFFECACA),
                        )
                    }
                }
            }

            val chronic = clinicalContext?.chronicDiseases.orEmpty().filter { it.isNotBlank() }
            if (chronic.isNotEmpty()) {
                Text(
                    text = stringResource(R.string.videocall_ficha_conditions_label),
                    style = AutamedicaTokens.Typography.Badge,
                    color = ClinicalGlassTextMuted,
                )
                Text(
                    text = chronic.joinToString(" · "),
                    style = AutamedicaTokens.Typography.Caption,
                    color = ClinicalGlassTextSecondary,
                )
            }

            clinicalContext?.medications?.takeIf { it.isNotBlank() }?.let { meds ->
                Text(
                    text = stringResource(R.string.videocall_ficha_medications_label),
                    style = AutamedicaTokens.Typography.Badge,
                    color = ClinicalGlassTextMuted,
                )
                Text(
                    text = meds,
                    style = AutamedicaTokens.Typography.Caption,
                    color = ClinicalGlassTextSecondary,
                )
            }
        }

        FichaSoapSubTab.EVOLUTION_SOAP -> {
            // Preserve existing voice dictation capability using Android SpeechRecognizer
            val context = LocalContext.current
            var isDictating by remember { mutableStateOf(false) }
            val speechAvailable = remember(context) { SpeechRecognizer.isRecognitionAvailable(context) }
            val recognizer = remember(context, speechAvailable) {
                if (speechAvailable) SpeechRecognizer.createSpeechRecognizer(context) else null
            }

            DisposableEffect(recognizer) {
                onDispose {
                    runCatching {
                        recognizer?.stopListening()
                        recognizer?.destroy()
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = stringResource(R.string.videocall_ficha_tab_soap),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = ClinicalGlassTextPrimary,
                )
                if (speechAvailable && recognizer != null) {
                    IconButton(
                        onClick = {
                            if (isDictating) {
                                isDictating = false
                                runCatching { recognizer.stopListening() }
                            } else {
                                isDictating = true
                                recognizer.setRecognitionListener(
                                    object : RecognitionListener {
                                        override fun onReadyForSpeech(params: android.os.Bundle?) = Unit
                                        override fun onBeginningOfSpeech() = Unit
                                        override fun onRmsChanged(rmsdB: Float) = Unit
                                        override fun onBufferReceived(buffer: ByteArray?) = Unit
                                        override fun onEndOfSpeech() { isDictating = false }
                                        override fun onError(error: Int) { isDictating = false }
                                        override fun onResults(results: android.os.Bundle?) {
                                            isDictating = false
                                            val spoken = results
                                                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                                ?.firstOrNull()
                                                ?.trim()
                                                .orEmpty()
                                            if (spoken.isNotEmpty()) {
                                                val merged = if (consultationNotes.isBlank()) {
                                                    spoken
                                                } else {
                                                    "$consultationNotes\n$spoken"
                                                }
                                                onNotesChange(merged)
                                            }
                                        }
                                        override fun onPartialResults(partialResults: android.os.Bundle?) = Unit
                                        override fun onEvent(eventType: Int, params: android.os.Bundle?) = Unit
                                    },
                                )
                                val langTag = if (countryCode.equals("BR", ignoreCase = true)) "pt-BR" else "es-AR"
                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.forLanguageTag(langTag).toLanguageTag())
                                }
                                runCatching { recognizer.startListening(intent) }.onFailure { isDictating = false }
                            }
                        },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Mic,
                            contentDescription = stringResource(
                                if (isDictating) R.string.videocall_ficha_dictate_stop_cd
                                else R.string.videocall_ficha_dictate_start_cd,
                            ),
                            tint = if (isDictating) AutamedicaTokens.Colors.DangerVivid else AutamedicaTokens.Colors.BrandCeleste,
                        )
                    }
                }
            }

            GlassTextField(
                value = consultationNotes,
                onValueChange = onNotesChange,
                label = stringResource(R.string.videocall_ficha_tab_soap),
                placeholder = stringResource(R.string.videocall_ficha_notes_placeholder),
                accentColor = AutamedicaTokens.Colors.ImagingVivid,
                enabled = !isSavingNotes,
                singleLine = false,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                GlassPrimaryButton(
                    text = if (notesSaved) {
                        stringResource(R.string.videocall_ficha_notes_saved)
                    } else {
                        stringResource(R.string.videocall_ficha_save_notes)
                    },
                    containerColor = AutamedicaTokens.Colors.ImagingVivid,
                    contentColor = Color.White,
                    isLoading = isSavingNotes,
                    enabled = !isSavingNotes && consultationNotes.isNotBlank(),
                    onClick = onSaveNotes,
                    modifier = Modifier.weight(1f),
                )
                if (onOpenFullSoap != null) {
                    OutlinedButton(
                        onClick = onOpenFullSoap,
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(1.dp, ClinicalGlassBorder),
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.videocall_ficha_soap_open_full),
                            style = AutamedicaTokens.Typography.Caption,
                            color = ClinicalGlassTextPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EligibilityBanners(
    patientLinked: Boolean,
    eligible: Boolean,
    countriesMatch: Boolean,
) {
    if (!patientLinked) {
        GlassErrorBanner(stringResource(R.string.in_call_patient_link_required))
    } else if (!eligible) {
        GlassErrorBanner(stringResource(R.string.videocall_doctor_profile_incomplete))
    } else if (!countriesMatch) {
        GlassErrorBanner(stringResource(R.string.in_call_country_mismatch))
    }
}

@Composable
private fun GlassErrorBanner(message: String) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
        shape = AutamedicaTokens.Shapes.Card,
        color = Color(0x40DC2626),
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.DangerVivid.copy(alpha = 0.7f)),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(Icons.Rounded.ErrorOutline, contentDescription = null, tint = Color(0xFFFECACA), modifier = Modifier.size(18.dp))
            Text(
                text = message,
                style = AutamedicaTokens.Typography.Caption,
                color = Color(0xFFFECACA),
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun GlassInfoBanner(message: String) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Card,
        color = Color(0x330095E8),
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxVivid.copy(alpha = 0.6f)),
    ) {
        Text(
            text = message,
            style = AutamedicaTokens.Typography.Caption,
            color = ClinicalGlassTextPrimary,
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
        )
    }
}

@Composable
private fun GlassSuccessCard(
    title: String,
    reference: String,
    actionLabel: String,
    onAction: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Card,
        color = Color(0x4015803D),
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.CertificateBright.copy(alpha = 0.7f)),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(Icons.Rounded.Check, contentDescription = null, tint = AutamedicaTokens.Colors.CertificateBright, modifier = Modifier.size(18.dp))
                Text(text = title, style = AutamedicaTokens.Typography.BodyStrong, color = ClinicalGlassTextPrimary)
            }
            Text(text = reference, style = AutamedicaTokens.Typography.Caption, color = ClinicalGlassTextSecondary)
            OutlinedButton(
                onClick = onAction,
                shape = AutamedicaTokens.Shapes.Pill,
                border = BorderStroke(1.dp, ClinicalGlassBorder),
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(text = actionLabel, color = ClinicalGlassTextPrimary, style = AutamedicaTokens.Typography.Caption)
            }
        }
    }
}

@Composable
private fun GlassTagChip(
    text: String,
    bg: Color,
    border: Color,
    fg: Color,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = bg,
        border = BorderStroke(1.dp, border),
    ) {
        Text(
            text = text,
            style = AutamedicaTokens.Typography.Badge,
            color = fg,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 4.dp),
        )
    }
}

@Composable
private fun GlassActionPill(
    label: String,
    accent: Color,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Pill,
        color = Color(0x26FFFFFF),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.85f)),
        modifier = Modifier.heightIn(min = 48.dp),
    ) {
        Box(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 6.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = ClinicalGlassTextPrimary,
            )
        }
    }
}

@Composable
private fun GlassTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    placeholder: String,
    accentColor: Color,
    enabled: Boolean = true,
    singleLine: Boolean = true,
    modifier: Modifier = Modifier,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label, color = ClinicalGlassTextMuted) },
        placeholder = { Text(placeholder, color = ClinicalGlassTextMuted.copy(alpha = 0.7f)) },
        enabled = enabled,
        singleLine = singleLine,
        minLines = if (singleLine) 1 else 2,
        maxLines = if (singleLine) 1 else 4,
        shape = AutamedicaTokens.Shapes.Card,
        textStyle = AutamedicaTokens.Typography.Body.copy(color = ClinicalGlassTextPrimary),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = ClinicalGlassTextPrimary,
            unfocusedTextColor = ClinicalGlassTextPrimary,
            focusedContainerColor = Color(0x33FFFFFF),
            unfocusedContainerColor = Color(0x1FFFFFFF),
            focusedBorderColor = accentColor,
            unfocusedBorderColor = ClinicalGlassBorder,
            cursorColor = accentColor,
        ),
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
    )
}

@Composable
private fun GlassPrimaryButton(
    text: String,
    containerColor: Color,
    contentColor: Color,
    isLoading: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !isLoading,
        shape = AutamedicaTokens.Shapes.Pill,
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = contentColor,
            disabledContainerColor = Color(0x33FFFFFF),
            disabledContentColor = ClinicalGlassTextMuted,
        ),
        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
    ) {
        if (isLoading) {
            AuSpinner(size = 18.dp, strokeWidth = 2.dp, color = contentColor)
            Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
        }
        Text(
            text = text,
            style = AutamedicaTokens.Typography.LabelButton,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

private fun panelAccentColor(tool: DoctorClinicalRailTool): Color = when (tool) {
    DoctorClinicalRailTool.GUIDE -> AutamedicaTokens.Colors.SkyAction
    DoctorClinicalRailTool.PRESCRIPTION -> AutamedicaTokens.Colors.RxVivid
    DoctorClinicalRailTool.CERTIFICATE -> AutamedicaTokens.Colors.CertificateVivid
    DoctorClinicalRailTool.ORDER -> AutamedicaTokens.Colors.OrdersVivid
    DoctorClinicalRailTool.FICHA_SOAP -> AutamedicaTokens.Colors.ImagingVivid
}

private fun panelHeaderIcon(tool: DoctorClinicalRailTool): ImageVector = when (tool) {
    DoctorClinicalRailTool.GUIDE -> Icons.Rounded.MedicalServices
    DoctorClinicalRailTool.PRESCRIPTION -> Icons.Rounded.Medication
    DoctorClinicalRailTool.CERTIFICATE -> Icons.Rounded.Description
    DoctorClinicalRailTool.ORDER -> Icons.Rounded.Science
    DoctorClinicalRailTool.FICHA_SOAP -> Icons.Rounded.Assignment
}

@Composable
private fun panelTitle(tool: DoctorClinicalRailTool): String = when (tool) {
    DoctorClinicalRailTool.GUIDE -> stringResource(R.string.videocall_panel_guide_title)
    DoctorClinicalRailTool.PRESCRIPTION -> stringResource(R.string.videocall_panel_prescription_title)
    DoctorClinicalRailTool.CERTIFICATE -> stringResource(R.string.videocall_panel_certificate_title)
    DoctorClinicalRailTool.ORDER -> stringResource(R.string.videocall_panel_order_title)
    DoctorClinicalRailTool.FICHA_SOAP -> stringResource(R.string.videocall_panel_ficha_title)
}

@Composable
private fun localizedStudyTypeLabel(studyType: StudyType): String = when (studyType) {
    StudyType.LABORATORY -> stringResource(R.string.videocall_order_study_lab)
    StudyType.IMAGING -> stringResource(R.string.videocall_order_study_imaging)
    StudyType.CARDIOLOGY -> stringResource(R.string.videocall_order_study_cardiology)
    StudyType.OTHER -> stringResource(R.string.videocall_order_study_other)
}
