package com.autamedica.android.presentation.doctors.prescriptions

import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.RegimenDrugInput
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFilterChipAccent
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTextField
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.autamedica.android.presentation.common.StickySubmitBar
import com.autamedica.android.presentation.common.StickySubmitVariant
import com.autamedica.android.presentation.common.VademecumCard
import com.autamedica.android.presentation.common.VademecumCardState
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Suppress("UNUSED_PARAMETER")
@Composable
fun rememberSafetyDisplayLocale(isBrazil: Boolean): Locale {
    val configuration = LocalConfiguration.current
    return remember(configuration) {
        configuration.locales.takeIf { it.size() > 0 }?.get(0) ?: Locale.getDefault()
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun RxInlineInteractionAlertsSection(
    uiState: DoctorPrescriptionsUiState,
    isBrazil: Boolean,
    overrideFocusRequester: FocusRequester,
    overrideBringIntoViewRequester: BringIntoViewRequester,
    overrideEditorExpanded: Boolean,
    onOverrideEditorExpandedChange: (Boolean) -> Unit,
    onOverrideReasonChange: (String) -> Unit,
    onApplyDrugReplacement: suspend (SafetyAlertSuggestion) -> Boolean,
    onUndoDrugReplacement: () -> Unit,
    onDismissReplacementNotice: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val displayLocale = rememberSafetyDisplayLocale(isBrazil)
    val eval = uiState.regimenEvaluation
    val alertsModel = remember(eval, displayLocale) {
        eval?.let { SafetyAlertsModel.from(it, displayLocale) } ?: SafetyAlertsModel.EMPTY
    }
    val hasSelectedDrug = uiState.items.any {
        it.medicationName.isNotBlank() || it.genericName.isNotBlank()
    }
    val hasCoverageOrApprovalNotice = eval != null && (
        eval.overallDecision == GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL ||
            eval.overallDecision == GuardiaDecisionTier.INCOMPLETE_COVERAGE
        )
    val hasVisibleContent = hasSelectedDrug && (
        alertsModel.cards.isNotEmpty() ||
            uiState.regimenEvaluationError != null ||
            hasCoverageOrApprovalNotice ||
            uiState.lastDrugReplacement != null
        )

    var toggledCardIds by remember(alertsModel) { mutableStateOf<Set<String>>(emptySet()) }
    val replacementScope = rememberCoroutineScope()
    var pendingReplacement by remember(uiState.evaluationGeneration, eval) {
        mutableStateOf<SafetyAlertSuggestion?>(null)
    }
    var hasInteractedWithOverride by remember(eval?.overallDecision) { mutableStateOf(false) }

    // Inline alerts appear ONLY when there is a real interaction / alert / coverage issue / undo.
    // Zero preventive safety cards when the regimen is clear or no drug is chosen.
    AuExpandableContent(
        visible = hasVisibleContent,
        modifier = modifier,
        label = "RxInlineInteractionAlertsVisibility",
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            if (uiState.lastDrugReplacement != null) {
                DrugReplacementUndoBanner(
                    replacement = uiState.lastDrugReplacement,
                    onUndo = onUndoDrugReplacement,
                    onDismiss = onDismissReplacementNotice,
                )
            }

            if (uiState.regimenEvaluationError != null) {
                NeutralStatusNotice(
                    message = stringResource(R.string.doctor_create_rx_safety_eval_failed),
                )
            } else if (eval != null) {
                when (eval.overallDecision) {
                    GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL -> {
                        NeutralStatusNotice(
                            message = stringResource(
                                R.string.doctor_create_rx_safety_pending_approval,
                                eval.pendingApprovalCount,
                            ),
                        )
                    }
                    GuardiaDecisionTier.INCOMPLETE_COVERAGE -> {
                        val missing = eval.unresolvedItems.joinToString(", ") { it.rawName }
                        NeutralStatusNotice(
                            message = stringResource(
                                R.string.doctor_create_rx_safety_incomplete_coverage,
                                missing,
                            ),
                        )
                    }
                    else -> Unit
                }

                alertsModel.cards.forEach { card ->
                    val isExpanded = if (card.kind.isDefaultExpandedAlert()) {
                        card.id !in toggledCardIds
                    } else {
                        card.id in toggledCardIds
                    }
                    val replaceableSuggestion = card.suggestions.firstOrNull { uiState.canReplaceDrug(it) }
                    SafetyAlertCardView(
                        card = card,
                        isExpanded = isExpanded,
                        replaceableSuggestion = replaceableSuggestion,
                        onToggleExpand = {
                            toggledCardIds = if (card.id in toggledCardIds) {
                                toggledCardIds - card.id
                            } else {
                                toggledCardIds + card.id
                            }
                        },
                        onRequestReplacement = { suggestion ->
                            pendingReplacement = suggestion
                        },
                    )
                }

                if (eval.overallDecision.isBlockingOrRequiresOverride) {
                    val showOverrideField = overrideEditorExpanded || uiState.safetyOverrideReason.isNotBlank()
                    val blockingTitles = remember(alertsModel) {
                        val primary = alertsModel.cards
                            .filter { it.kind == SafetyAlertKind.CONTRAINDICATED || it.kind == SafetyAlertKind.MAJOR }
                            .map { it.title }
                        primary.ifEmpty {
                            alertsModel.cards
                                .filter { it.kind == SafetyAlertKind.DUPLICATION }
                                .map { it.title }
                        }
                    }
                    LaunchedEffect(showOverrideField) {
                        if (showOverrideField && uiState.safetyOverrideReason.isBlank()) {
                            runCatching {
                                overrideBringIntoViewRequester.bringIntoView()
                                overrideFocusRequester.requestFocus()
                            }
                        }
                    }
                    Column(
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        modifier = Modifier
                            .fillMaxWidth()
                            .bringIntoViewRequester(overrideBringIntoViewRequester),
                    ) {
                        if (!showOverrideField) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                if (blockingTitles.isNotEmpty()) {
                                    Text(
                                        text = stringResource(
                                            R.string.rx_alerts_required_by,
                                            blockingTitles.joinToString(" · "),
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                } else {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                                AuButton(
                                    text = stringResource(R.string.rx_alerts_override_trigger),
                                    onClick = { onOverrideEditorExpandedChange(true) },
                                    variant = AuButtonVariant.SECONDARY,
                                    shape = AutamedicaTokens.Shapes.Pill,
                                    borderColorOverride = AutamedicaTokens.Colors.DangerVivid,
                                    contentColorOverride = AutamedicaTokens.Colors.DangerText,
                                )
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                if (blockingTitles.isNotEmpty()) {
                                    Text(
                                        text = stringResource(
                                            R.string.rx_alerts_required_by,
                                            blockingTitles.joinToString(" · "),
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.DangerText,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.weight(1f),
                                    )
                                } else {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                                if (uiState.safetyOverrideReason.isBlank()) {
                                    TextButton(
                                        onClick = { onOverrideEditorExpandedChange(false) },
                                        modifier = Modifier.minimumInteractiveComponentSize(),
                                    ) {
                                        Text(
                                            text = stringResource(R.string.rx_alerts_override_cancel),
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.TextSecondary,
                                        )
                                    }
                                }
                            }
                            AuTextField(
                                value = uiState.safetyOverrideReason,
                                onValueChange = {
                                    hasInteractedWithOverride = true
                                    onOverrideReasonChange(it)
                                },
                                label = stringResource(R.string.doctor_create_rx_safety_override_label),
                                placeholder = stringResource(R.string.doctor_create_rx_safety_override_placeholder),
                                isError = hasInteractedWithOverride && uiState.safetyOverrideReason.isBlank(),
                                singleLine = false,
                                minLines = 2,
                                fieldModifier = Modifier.focusRequester(overrideFocusRequester),
                            )
                        }
                    }
                }
            }
        }
    }

    pendingReplacement?.takeIf { uiState.canReplaceDrug(it) }?.let { suggestion ->
        AuDialog(
            onDismissRequest = { pendingReplacement = null },
            title = {
                Text(
                    text = stringResource(R.string.rx_alerts_confirm_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            },
            text = {
                Text(
                    text = stringResource(
                        R.string.rx_alerts_confirm_body,
                        suggestion.problematicName,
                        suggestion.alternativeName,
                    ),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            },
            confirmButton = {
                AuButton(
                    text = stringResource(R.string.rx_alerts_confirm_yes),
                    onClick = {
                        replacementScope.launch { onApplyDrugReplacement(suggestion) }
                        pendingReplacement = null
                    },
                    variant = AuButtonVariant.PRIMARY_ATESTADO,
                    leadingIcon = Icons.Rounded.CheckCircle,
                    shape = AutamedicaTokens.Shapes.Pill,
                )
            },
            dismissButton = {
                AuButton(
                    text = stringResource(R.string.rx_alerts_confirm_no),
                    onClick = { pendingReplacement = null },
                    variant = AuButtonVariant.SECONDARY,
                    shape = AutamedicaTokens.Shapes.Pill,
                    borderColorOverride = AutamedicaTokens.Colors.DangerBorder,
                    contentColorOverride = AutamedicaTokens.Colors.DangerText,
                )
            },
        )
    }
}

/**
 * Compact, collapsed-by-default clinical context bar preloaded from the patient chart.
 * Asks ZERO questions when the patient's chart already provides the data, and only surfaces
 * missing factors inline when they actually affect the clinical decision for the selected drug.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun RxPreloadedClinicalContextBar(
    uiState: DoctorPrescriptionsUiState,
    isBrazil: Boolean,
    missingRelevantFactors: Set<MissingContextFactor>,
    selectedDrugLabel: String,
    onComedicationQueryChange: (String) -> Unit,
    onAddComedication: (String, String?) -> Unit,
    onRemoveManualComedication: (Int) -> Unit,
    onUpdateSafetyContext: ((GuardiaPatientContextInput) -> GuardiaPatientContextInput) -> Unit,
    onRetryComedicationSearch: () -> Unit = {},
    onPromoteComedicationToPrescription: ((RegimenDrugInput, Int?) -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val displayLocale = rememberSafetyDisplayLocale(isBrazil)
    var contextExpanded by remember { mutableStateOf(false) }
    var egfrText by remember(uiState.patientSafetyContext.egfrMlMin) {
        mutableStateOf(uiState.patientSafetyContext.egfrMlMin?.toInt()?.toString().orEmpty())
    }

    val pregnantLabel = stringResource(R.string.doctor_create_rx_safety_pregnant)
    val lactatingLabel = stringResource(R.string.doctor_create_rx_safety_lactating)
    val hepaticLabel = stringResource(R.string.doctor_create_rx_safety_hepatic_label)
    val egfrFormatted = uiState.patientSafetyContext.egfrMlMin?.toInt()?.takeIf { it > 0 }?.let {
        stringResource(R.string.rx_alerts_context_egfr_chip, it)
    }
    val comedCountFormatted = if (uiState.allComedications.isNotEmpty()) {
        pluralStringResource(
            R.plurals.rx_alerts_context_comed_count,
            uiState.allComedications.size,
            uiState.allComedications.size,
        )
    } else {
        null
    }
    val contextSummaryParts = remember(
        uiState.patientSafetyContext,
        uiState.allComedications.size,
        pregnantLabel,
        lactatingLabel,
        hepaticLabel,
        egfrFormatted,
        comedCountFormatted,
    ) {
        buildClinicalContextSummaryParts(
            context = uiState.patientSafetyContext,
            comedicationCount = uiState.allComedications.size,
            pregnantLabel = pregnantLabel,
            lactatingLabel = lactatingLabel,
            hepaticLabel = hepaticLabel,
            egfrFormatter = { egfrFormatted.orEmpty() },
            comedCountFormatter = { comedCountFormatted.orEmpty() },
        ).filter { it.isNotBlank() }
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        // Targeted inline prompt ONLY when a selected drug requires a missing clinical factor
        AuExpandableContent(
            visible = missingRelevantFactors.isNotEmpty() && !contextExpanded && selectedDrugLabel.isNotBlank(),
            label = "RxMissingRelevantContextPrompt",
        ) {
            AuCard(
                tone = AuCardTone.SUBTLE,
                shape = AutamedicaTokens.Shapes.Card,
                borderColor = AutamedicaTokens.Colors.RxBorder,
                shadowElevation = AutamedicaTokens.Elevation.None,
                contentPadding = PaddingValues(AutamedicaTokens.Spacing.Sm),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.rx_flow_missing_context_title, selectedDrugLabel),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.RxText,
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        if (MissingContextFactor.PREGNANCY in missingRelevantFactors) {
                            SafetyContextFilterChip(
                                text = pregnantLabel,
                                selected = uiState.patientSafetyContext.isPregnant,
                                onClick = {
                                    onUpdateSafetyContext {
                                        it.copy(isPregnant = !it.isPregnant, pregnancyStatusKnown = true)
                                    }
                                },
                            )
                        }
                        if (MissingContextFactor.LACTATION in missingRelevantFactors) {
                            SafetyContextFilterChip(
                                text = lactatingLabel,
                                selected = uiState.patientSafetyContext.isLactating,
                                onClick = {
                                    onUpdateSafetyContext {
                                        it.copy(isLactating = !it.isLactating, lactationStatusKnown = true)
                                    }
                                },
                            )
                        }
                        if (MissingContextFactor.HEPATIC_FUNCTION in missingRelevantFactors) {
                            SafetyContextFilterChip(
                                text = hepaticLabel,
                                selected = !uiState.patientSafetyContext.hepaticChildPugh.isNullOrBlank(),
                                onClick = {
                                    onUpdateSafetyContext {
                                        val next = if (it.hepaticChildPugh.isNullOrBlank()) "severe" else null
                                        it.copy(hepaticChildPugh = next)
                                    }
                                },
                            )
                        }
                    }
                    if (MissingContextFactor.RENAL_FUNCTION in missingRelevantFactors) {
                        AuTextField(
                            value = egfrText,
                            onValueChange = { raw ->
                                val filtered = raw.filter { ch -> ch.isDigit() }
                                egfrText = filtered
                                val parsed = filtered.toDoubleOrNull()
                                onUpdateSafetyContext { it.copy(egfrMlMin = parsed, crclMlMin = parsed) }
                            },
                            label = stringResource(R.string.doctor_create_rx_safety_egfr_label),
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        )
                    }
                }
            }
        }

        // Single collapsed-by-default disclosure row for preloaded chart context
        Surface(
            shape = AutamedicaTokens.Shapes.Card,
            color = AutamedicaTokens.Colors.SurfaceSubtle,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xxs,
                ),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .clickable { contextExpanded = !contextExpanded },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.HealthAndSafety,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = if (contextSummaryParts.isEmpty()) {
                            stringResource(R.string.rx_flow_context_preloaded_empty)
                        } else {
                            stringResource(
                                R.string.rx_flow_context_preloaded_filled,
                                contextSummaryParts.joinToString(" · "),
                            )
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Medium,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (uiState.isLoadingTreatmentContext) {
                        AuSpinner(
                            size = 14.dp,
                            strokeWidth = 2.dp,
                            color = AutamedicaTokens.Colors.RxVivid,
                        )
                    } else {
                        Icon(
                            imageVector = if (contextExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                            contentDescription = stringResource(R.string.rx_flow_context_edit),
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }

                AuExpandableContent(
                    visible = contextExpanded,
                    label = "RxPreloadedClinicalContextExpand",
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                top = AutamedicaTokens.Spacing.Xs,
                                bottom = AutamedicaTokens.Spacing.Sm,
                            ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                        ComedicationSelectorBlock(
                            uiState = uiState,
                            displayLocale = displayLocale,
                            onComedicationQueryChange = onComedicationQueryChange,
                            onAddComedication = onAddComedication,
                            onRemoveManualComedication = onRemoveManualComedication,
                            onRetryComedicationSearch = onRetryComedicationSearch,
                            onPromoteComedicationToPrescription = onPromoteComedicationToPrescription,
                        )

                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            SafetyContextFilterChip(
                                text = pregnantLabel,
                                selected = uiState.patientSafetyContext.isPregnant,
                                onClick = {
                                    onUpdateSafetyContext {
                                        it.copy(isPregnant = !it.isPregnant, pregnancyStatusKnown = true)
                                    }
                                },
                            )
                            SafetyContextFilterChip(
                                text = lactatingLabel,
                                selected = uiState.patientSafetyContext.isLactating,
                                onClick = {
                                    onUpdateSafetyContext {
                                        it.copy(isLactating = !it.isLactating, lactationStatusKnown = true)
                                    }
                                },
                            )
                            SafetyContextFilterChip(
                                text = hepaticLabel,
                                selected = !uiState.patientSafetyContext.hepaticChildPugh.isNullOrBlank(),
                                onClick = {
                                    onUpdateSafetyContext {
                                        val next = if (it.hepaticChildPugh.isNullOrBlank()) "severe" else null
                                        it.copy(hepaticChildPugh = next)
                                    }
                                },
                            )
                        }

                        AuTextField(
                            value = egfrText,
                            onValueChange = { raw ->
                                val filtered = raw.filter { ch -> ch.isDigit() }
                                egfrText = filtered
                                val parsed = filtered.toDoubleOrNull()
                                onUpdateSafetyContext { it.copy(egfrMlMin = parsed, crclMlMin = parsed) }
                            },
                            label = stringResource(R.string.doctor_create_rx_safety_egfr_label),
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun RxSafetyAlertsPanel(
    uiState: DoctorPrescriptionsUiState,
    isBrazil: Boolean,
    overrideFocusRequester: FocusRequester,
    overrideBringIntoViewRequester: BringIntoViewRequester,
    onComedicationQueryChange: (String) -> Unit,
    onAddComedication: (String, String?) -> Unit,
    onRemoveManualComedication: (Int) -> Unit,
    onUpdateSafetyContext: ((GuardiaPatientContextInput) -> GuardiaPatientContextInput) -> Unit,
    onOverrideReasonChange: (String) -> Unit,
    onApplyDrugReplacement: suspend (SafetyAlertSuggestion) -> Boolean,
    onUndoDrugReplacement: () -> Unit,
    onDismissReplacementNotice: () -> Unit,
    modifier: Modifier = Modifier,
    overrideEditorExpanded: Boolean = false,
    onOverrideEditorExpandedChange: (Boolean) -> Unit = {},
    onPromoteComedicationToPrescription: ((RegimenDrugInput, Int?) -> Unit)? = null,
    onRetryComedicationSearch: () -> Unit = {},
) {
    val displayLocale = rememberSafetyDisplayLocale(isBrazil)
    val eval = uiState.regimenEvaluation
    val alertsModel = remember(eval, displayLocale) {
        eval?.let { SafetyAlertsModel.from(it, displayLocale) } ?: SafetyAlertsModel.EMPTY
    }

    var selectedKind by remember { mutableStateOf<SafetyAlertKind?>(null) }
    var toggledCardIds by remember(alertsModel) { mutableStateOf<Set<String>>(emptySet()) }
    val replacementScope = rememberCoroutineScope()
    var pendingReplacement by remember(uiState.evaluationGeneration, eval) {
        mutableStateOf<SafetyAlertSuggestion?>(null)
    }
    var contextExpanded by remember { mutableStateOf(false) }
    var hasInteractedWithOverride by remember(eval?.overallDecision) { mutableStateOf(false) }
    var egfrText by remember(uiState.patientSafetyContext.egfrMlMin) {
        mutableStateOf(uiState.patientSafetyContext.egfrMlMin?.toInt()?.toString().orEmpty())
    }

    LaunchedEffect(alertsModel) {
        val currentFilter = selectedKind
        if (currentFilter != null && alertsModel.cardsFor(currentFilter).isEmpty()) {
            selectedKind = null
        }
    }

    val visibleCards = remember(alertsModel, selectedKind) {
        alertsModel.cardsFor(selectedKind)
    }

    val headerTint: Color
    val headerIcon: ImageVector
    when {
        eval?.overallDecision?.isBlockingOrRequiresOverride == true -> {
            headerTint = AutamedicaTokens.Colors.DangerText
            headerIcon = Icons.Rounded.Warning
        }
        eval?.overallDecision == GuardiaDecisionTier.CLEAR -> {
            headerTint = AutamedicaTokens.Colors.SuccessText
            headerIcon = Icons.Outlined.CheckCircle
        }
        eval != null || uiState.regimenEvaluationError != null -> {
            headerTint = AutamedicaTokens.Colors.WarningContent
            headerIcon = Icons.Rounded.Info
        }
        else -> {
            headerTint = AutamedicaTokens.Colors.TextPrimary
            headerIcon = Icons.Outlined.HealthAndSafety
        }
    }

    AuCard(
        modifier = modifier,
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Card,
        shadowElevation = AutamedicaTokens.Elevation.None,
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = headerIcon,
                    contentDescription = null,
                    tint = headerTint,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Text(
                    text = stringResource(R.string.rx_alerts_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                if (uiState.isEvaluatingRegimen || uiState.isLoadingTreatmentContext) {
                    AuSpinner(
                        size = 16.dp,
                        strokeWidth = 2.dp,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            // 1. Summary-first Instagram-style filter strip + undo banner
            if (uiState.lastDrugReplacement != null) {
                DrugReplacementUndoBanner(
                    replacement = uiState.lastDrugReplacement,
                    onUndo = onUndoDrugReplacement,
                    onDismiss = onDismissReplacementNotice,
                )
            }

            if (uiState.regimenEvaluationError != null) {
                NeutralStatusNotice(
                    message = stringResource(R.string.doctor_create_rx_safety_eval_failed),
                )
            } else if (eval != null) {
                when (eval.overallDecision) {
                    GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL -> {
                        NeutralStatusNotice(
                            message = stringResource(
                                R.string.doctor_create_rx_safety_pending_approval,
                                eval.pendingApprovalCount,
                            ),
                        )
                    }
                    GuardiaDecisionTier.INCOMPLETE_COVERAGE -> {
                        val missing = eval.unresolvedItems.joinToString(", ") { it.rawName }
                        NeutralStatusNotice(
                            message = stringResource(
                                R.string.doctor_create_rx_safety_incomplete_coverage,
                                missing,
                            ),
                        )
                    }
                    GuardiaDecisionTier.CLEAR -> {
                        if (eval.resolvedCount > 0 && alertsModel.cards.isEmpty()) {
                            VademecumCard(
                                state = VademecumCardState.Safe(
                                    safeLabel = stringResource(
                                        R.string.doctor_create_rx_safety_verified_clear,
                                        eval.resolvedCount,
                                    ),
                                ),
                            )
                        }
                    }
                    else -> Unit
                }

                if (alertsModel.cards.isNotEmpty()) {
                    AlertSummaryFilterRow(
                        counts = alertsModel.counts,
                        selectedKind = selectedKind,
                        onSelectKind = { kind ->
                            val next = if (kind != null && selectedKind == kind) null else kind
                            selectedKind = next
                            val filtered = alertsModel.cardsFor(next)
                            if (filtered.size == 1) {
                                val single = filtered.single()
                                toggledCardIds = if (single.kind.isDefaultExpandedAlert()) {
                                    toggledCardIds - single.id
                                } else {
                                    toggledCardIds + single.id
                                }
                            }
                        },
                    )

                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        visibleCards.forEach { card ->
                            val isExpanded = if (card.kind.isDefaultExpandedAlert()) {
                                card.id !in toggledCardIds
                            } else {
                                card.id in toggledCardIds
                            }
                            val replaceableSuggestion = card.suggestions.firstOrNull { uiState.canReplaceDrug(it) }
                            SafetyAlertCardView(
                                card = card,
                                isExpanded = isExpanded,
                                replaceableSuggestion = replaceableSuggestion,
                                onToggleExpand = {
                                    toggledCardIds = if (card.id in toggledCardIds) {
                                        toggledCardIds - card.id
                                    } else {
                                        toggledCardIds + card.id
                                    }
                                },
                                onRequestReplacement = { suggestion ->
                                    pendingReplacement = suggestion
                                },
                            )
                        }
                    }
                }

                if (eval.overallDecision.isBlockingOrRequiresOverride) {
                    val showOverrideField = overrideEditorExpanded || uiState.safetyOverrideReason.isNotBlank()
                    val blockingTitles = remember(alertsModel) {
                        val primary = alertsModel.cards
                            .filter { it.kind == SafetyAlertKind.CONTRAINDICATED || it.kind == SafetyAlertKind.MAJOR }
                            .map { it.title }
                        primary.ifEmpty {
                            alertsModel.cards
                                .filter { it.kind == SafetyAlertKind.DUPLICATION }
                                .map { it.title }
                        }
                    }
                    LaunchedEffect(showOverrideField) {
                        if (showOverrideField && uiState.safetyOverrideReason.isBlank()) {
                            runCatching {
                                overrideBringIntoViewRequester.bringIntoView()
                                overrideFocusRequester.requestFocus()
                            }
                        }
                    }
                    Column(
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        modifier = Modifier
                            .fillMaxWidth()
                            .bringIntoViewRequester(overrideBringIntoViewRequester),
                    ) {
                        if (!showOverrideField) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                if (blockingTitles.isNotEmpty()) {
                                    Text(
                                        text = stringResource(
                                            R.string.rx_alerts_required_by,
                                            blockingTitles.joinToString(" · "),
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                } else {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                                AuButton(
                                    text = stringResource(R.string.rx_alerts_override_trigger),
                                    onClick = { onOverrideEditorExpandedChange(true) },
                                    variant = AuButtonVariant.SECONDARY,
                                    shape = AutamedicaTokens.Shapes.Pill,
                                    borderColorOverride = AutamedicaTokens.Colors.DangerVivid,
                                    contentColorOverride = AutamedicaTokens.Colors.DangerText,
                                )
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                if (blockingTitles.isNotEmpty()) {
                                    Text(
                                        text = stringResource(
                                            R.string.rx_alerts_required_by,
                                            blockingTitles.joinToString(" · "),
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.DangerText,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.weight(1f),
                                    )
                                } else {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                                if (uiState.safetyOverrideReason.isBlank()) {
                                    TextButton(
                                        onClick = { onOverrideEditorExpandedChange(false) },
                                        modifier = Modifier.minimumInteractiveComponentSize(),
                                    ) {
                                        Text(
                                            text = stringResource(R.string.rx_alerts_override_cancel),
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.TextSecondary,
                                        )
                                    }
                                }
                            }
                            AuTextField(
                                value = uiState.safetyOverrideReason,
                                onValueChange = {
                                    hasInteractedWithOverride = true
                                    onOverrideReasonChange(it)
                                },
                                label = stringResource(R.string.doctor_create_rx_safety_override_label),
                                placeholder = stringResource(R.string.doctor_create_rx_safety_override_placeholder),
                                isError = hasInteractedWithOverride && uiState.safetyOverrideReason.isBlank(),
                                singleLine = false,
                                minLines = 2,
                                fieldModifier = Modifier.focusRequester(overrideFocusRequester),
                            )
                        }
                    }
                }
            }

            // 2. Comedications & clinical safety context (below alerts summary so alerts come first)
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)

            val pregnantLabel = stringResource(R.string.doctor_create_rx_safety_pregnant)
            val lactatingLabel = stringResource(R.string.doctor_create_rx_safety_lactating)
            val hepaticLabel = stringResource(R.string.doctor_create_rx_safety_hepatic_label)
            val egfrFormatted = uiState.patientSafetyContext.egfrMlMin?.toInt()?.takeIf { it > 0 }?.let {
                stringResource(R.string.rx_alerts_context_egfr_chip, it)
            }
            val comedCountFormatted = if (uiState.allComedications.isNotEmpty()) {
                pluralStringResource(
                    R.plurals.rx_alerts_context_comed_count,
                    uiState.allComedications.size,
                    uiState.allComedications.size,
                )
            } else {
                null
            }
            val contextSummaryParts = remember(
                uiState.patientSafetyContext,
                uiState.allComedications.size,
                pregnantLabel,
                lactatingLabel,
                hepaticLabel,
                egfrFormatted,
                comedCountFormatted,
            ) {
                buildClinicalContextSummaryParts(
                    context = uiState.patientSafetyContext,
                    comedicationCount = uiState.allComedications.size,
                    pregnantLabel = pregnantLabel,
                    lactatingLabel = lactatingLabel,
                    hepaticLabel = hepaticLabel,
                    egfrFormatter = { egfrFormatted.orEmpty() },
                    comedCountFormatter = { comedCountFormatted.orEmpty() },
                ).filter { it.isNotBlank() }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .minimumInteractiveComponentSize()
                    .clickable { contextExpanded = !contextExpanded }
                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.rx_alerts_context_toggle),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    if (!contextExpanded) {
                        Text(
                            text = if (contextSummaryParts.isEmpty()) {
                                stringResource(R.string.rx_alerts_context_summary_empty)
                            } else {
                                stringResource(
                                    R.string.rx_alerts_context_summary_filled,
                                    contextSummaryParts.joinToString(" · "),
                                )
                            },
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Icon(
                    imageVector = if (contextExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }

            AuExpandableContent(
                visible = contextExpanded,
                label = "RxClinicalContextExpand",
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    ComedicationSelectorBlock(
                        uiState = uiState,
                        displayLocale = displayLocale,
                        onComedicationQueryChange = onComedicationQueryChange,
                        onAddComedication = onAddComedication,
                        onRemoveManualComedication = onRemoveManualComedication,
                        onRetryComedicationSearch = onRetryComedicationSearch,
                        onPromoteComedicationToPrescription = onPromoteComedicationToPrescription,
                    )

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        SafetyContextFilterChip(
                            text = stringResource(R.string.doctor_create_rx_safety_pregnant),
                            selected = uiState.patientSafetyContext.isPregnant,
                            onClick = { onUpdateSafetyContext { it.copy(isPregnant = !it.isPregnant, pregnancyStatusKnown = true) } },
                        )
                        SafetyContextFilterChip(
                            text = stringResource(R.string.doctor_create_rx_safety_lactating),
                            selected = uiState.patientSafetyContext.isLactating,
                            onClick = { onUpdateSafetyContext { it.copy(isLactating = !it.isLactating, lactationStatusKnown = true) } },
                        )
                        SafetyContextFilterChip(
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

                    AuTextField(
                        value = egfrText,
                        onValueChange = { raw ->
                            val filtered = raw.filter { ch -> ch.isDigit() }
                            egfrText = filtered
                            val parsed = filtered.toDoubleOrNull()
                            onUpdateSafetyContext { it.copy(egfrMlMin = parsed, crclMlMin = parsed) }
                        },
                        label = stringResource(R.string.doctor_create_rx_safety_egfr_label),
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    )
                }
            }
        }
    }

    pendingReplacement?.takeIf { uiState.canReplaceDrug(it) }?.let { suggestion ->
        AuDialog(
            onDismissRequest = { pendingReplacement = null },
            title = {
                Text(
                    text = stringResource(R.string.rx_alerts_confirm_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            },
            text = {
                Text(
                    text = stringResource(
                        R.string.rx_alerts_confirm_body,
                        suggestion.problematicName,
                        suggestion.alternativeName,
                    ),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            },
            confirmButton = {
                AuButton(
                    text = stringResource(R.string.rx_alerts_confirm_yes),
                    onClick = {
                        replacementScope.launch { onApplyDrugReplacement(suggestion) }
                        pendingReplacement = null
                    },
                    variant = AuButtonVariant.PRIMARY_ATESTADO,
                    leadingIcon = Icons.Rounded.CheckCircle,
                    shape = AutamedicaTokens.Shapes.Pill,
                )
            },
            dismissButton = {
                AuButton(
                    text = stringResource(R.string.rx_alerts_confirm_no),
                    onClick = { pendingReplacement = null },
                    variant = AuButtonVariant.SECONDARY,
                    shape = AutamedicaTokens.Shapes.Pill,
                    borderColorOverride = AutamedicaTokens.Colors.DangerBorder,
                    contentColorOverride = AutamedicaTokens.Colors.DangerText,
                )
            },
        )
    }
}

private enum class ComedicationSearchPanelState {
    IDLE,
    MIN_CHARS,
    LOADING,
    ERROR,
    RESULTS,
    NO_RESULTS,
}

private const val DOUBLE_TAP_GUARD_MS = 350L

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
private fun ComedicationSelectorBlock(
    uiState: DoctorPrescriptionsUiState,
    displayLocale: Locale,
    onComedicationQueryChange: (String) -> Unit,
    onAddComedication: (String, String?) -> Unit,
    onRemoveManualComedication: (Int) -> Unit,
    onRetryComedicationSearch: () -> Unit,
    onPromoteComedicationToPrescription: ((RegimenDrugInput, Int?) -> Unit)?,
) {
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val bringIntoViewRequester = remember { BringIntoViewRequester() }
    val scope = rememberCoroutineScope()
    var lastTapMs by remember { mutableLongStateOf(0L) }

    val trimmedQuery = uiState.manualComedicationInput.trim()
    val rankedSuggestions = remember(
        uiState.comedicationSuggestions,
        uiState.comedicationCorrectedQuery,
        trimmedQuery,
        displayLocale,
    ) {
        val effectiveQuery = uiState.comedicationCorrectedQuery ?: trimmedQuery
        rankVademecumIngredientSuggestions(
            rawQuery = effectiveQuery,
            suggestions = uiState.comedicationSuggestions,
            locale = displayLocale,
            limit = 5,
        )
    }

    val panelState = when {
        trimmedQuery.isEmpty() -> ComedicationSearchPanelState.IDLE
        trimmedQuery.length == 1 -> ComedicationSearchPanelState.MIN_CHARS
        uiState.isSearchingComedications -> ComedicationSearchPanelState.LOADING
        uiState.comedicationSearchError -> ComedicationSearchPanelState.ERROR
        rankedSuggestions.isNotEmpty() -> ComedicationSearchPanelState.RESULTS
        uiState.comedicationSearchQuery.equals(trimmedQuery, ignoreCase = true) -> ComedicationSearchPanelState.NO_RESULTS
        else -> ComedicationSearchPanelState.IDLE
    }

    val activeComedIds = remember(uiState.allComedications) {
        uiState.allComedications.mapNotNull { it.drugId?.takeIf(String::isNotBlank) }.toSet()
    }
    val activeComedNormalizedNames = remember(uiState.allComedications) {
        uiState.allComedications.map { normalizeDrugSearchText(it.rawName) }.filter { it.isNotEmpty() }.toSet()
    }

    fun selectDrugOnce(name: String, drugId: String?) {
        val now = SystemClock.elapsedRealtime()
        if (now - lastTapMs < DOUBLE_TAP_GUARD_MS) return
        lastTapMs = now
        onAddComedication(name, drugId)
        focusManager.clearFocus()
        keyboardController?.hide()
    }

    LaunchedEffect(panelState, rankedSuggestions.size) {
        if (panelState != ComedicationSearchPanelState.IDLE) {
            delay(80L)
            bringIntoViewRequester.bringIntoView()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .bringIntoViewRequester(bringIntoViewRequester),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        // Section header with vivid icon and semantic green active count badge
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .background(AutamedicaTokens.Colors.RxSurface),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Medication,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxVivid,
                    modifier = Modifier.size(16.dp),
                )
            }
            Text(
                text = stringResource(R.string.doctor_create_rx_safety_comed_label),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.weight(1f),
            )
            if (uiState.allComedications.isNotEmpty()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.Colors.CertificateTint,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.SuccessBorder,
                    ),
                    modifier = Modifier.wrapContentWidth(),
                ) {
                    Text(
                        text = pluralStringResource(
                            R.plurals.rx_alerts_context_comed_count,
                            uiState.allComedications.size,
                            uiState.allComedications.size,
                        ),
                        style = AutamedicaTokens.Typography.Badge,
                        color = AutamedicaTokens.Colors.CertificateText,
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Xs,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                    )
                }
            }
        }

        // Added medications list/chips — clearly visible with unambiguous remove affordance
        if (uiState.allComedications.isEmpty()) {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.Border,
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
                    Icon(
                        imageVector = Icons.Outlined.Info,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = stringResource(R.string.rx_comed_empty_hint),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        } else if (onPromoteComedicationToPrescription != null) {
            val rxIds = uiState.items.mapNotNull { it.vademecumDrugId?.takeIf(String::isNotBlank) }.toSet()
            val rxNames = uiState.items
                .map { it.medicationName.ifBlank { it.genericName }.trim() }
                .filter { it.isNotEmpty() }
                .toSet()
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                uiState.baselineComedications.forEach { med ->
                    val alreadyInRx = (med.drugId != null && med.drugId in rxIds) ||
                        rxNames.any { it.equals(med.rawName, ignoreCase = true) }
                    AddedComedicationActionRow(
                        name = "${med.rawName}${med.dosage?.let { " $it" }.orEmpty()}",
                        isBaseline = true,
                        canPromote = !alreadyInRx,
                        onPromote = { onPromoteComedicationToPrescription(med, null) },
                        onRemove = null,
                    )
                }
                uiState.manualComedications.forEachIndexed { idx, med ->
                    val alreadyInRx = (med.drugId != null && med.drugId in rxIds) ||
                        rxNames.any { it.equals(med.rawName, ignoreCase = true) }
                    AddedComedicationActionRow(
                        name = med.rawName,
                        isBaseline = false,
                        canPromote = !alreadyInRx,
                        onPromote = { onPromoteComedicationToPrescription(med, idx) },
                        onRemove = { onRemoveManualComedication(idx) },
                    )
                }
            }
        } else {
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                uiState.baselineComedications.forEach { med ->
                    AddedComedicationChip(
                        name = "${med.rawName}${med.dosage?.let { " $it" }.orEmpty()}",
                        isBaseline = true,
                        onRemove = null,
                    )
                }
                uiState.manualComedications.forEachIndexed { idx, med ->
                    AddedComedicationChip(
                        name = med.rawName,
                        isBaseline = false,
                        onRemove = { onRemoveManualComedication(idx) },
                    )
                }
            }
        }

        // Full-width search input without a competing "Adicionar" button beside catalog results
        AuTextField(
            value = uiState.manualComedicationInput,
            onValueChange = onComedicationQueryChange,
            placeholder = stringResource(R.string.doctor_create_rx_safety_comed_placeholder),
            singleLine = true,
            leadingIcon = {
                Icon(
                    imageVector = Icons.Rounded.Search,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            },
            trailingIcon = {
                when {
                    uiState.isSearchingComedications -> {
                        AuSpinner(
                            size = 18.dp,
                            strokeWidth = 2.dp,
                            color = AutamedicaTokens.Colors.SkyAction,
                        )
                    }
                    uiState.manualComedicationInput.isNotEmpty() -> {
                        IconButton(
                            onClick = { onComedicationQueryChange("") },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = stringResource(R.string.rx_comed_clear_search_cd),
                                tint = AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }
                }
            },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(
                onSearch = {
                    val exactOrTop = rankedSuggestions.firstOrNull()
                    if (exactOrTop != null) {
                        val name = VademecumGuardiaLocalizer.drugName(
                            innEs = exactOrTop.innEs,
                            dcbPt = exactOrTop.dcbPt,
                            locale = displayLocale,
                        )
                        val alreadyAdded = exactOrTop.id in activeComedIds ||
                            normalizeDrugSearchText(name) in activeComedNormalizedNames
                        if (!alreadyAdded) {
                            selectDrugOnce(name, exactOrTop.id)
                        }
                    } else if (
                        panelState == ComedicationSearchPanelState.NO_RESULTS &&
                        trimmedQuery.length >= 2
                    ) {
                        selectDrugOnce(trimmedQuery, null)
                    }
                },
            ),
            fieldModifier = Modifier.onFocusChanged { focusState ->
                if (focusState.isFocused) {
                    scope.launch {
                        delay(180L)
                        bringIntoViewRequester.bringIntoView()
                    }
                }
            },
        )

        // Motion-governed state panel: loading / error / ranked touchable cards / no results
        AuStateTransition(
            targetState = panelState,
            label = "ComedicationSearchPanel",
        ) { state ->
            when (state) {
                ComedicationSearchPanelState.IDLE -> Unit

                ComedicationSearchPanelState.MIN_CHARS -> {
                    Text(
                        text = stringResource(R.string.rx_comed_min_chars_hint),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }

                ComedicationSearchPanelState.LOADING -> {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.Border,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Sm,
                            ),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            AuSpinner(
                                size = 16.dp,
                                strokeWidth = 2.dp,
                                color = AutamedicaTokens.Colors.SkyAction,
                            )
                            Text(
                                text = stringResource(R.string.rx_comed_searching),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Medium,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }

                ComedicationSearchPanelState.ERROR -> {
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
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Warning,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.DangerVivid,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                                Text(
                                    text = stringResource(R.string.rx_comed_search_error),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.DangerText,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                AuButton(
                                    text = stringResource(R.string.rx_comed_search_retry),
                                    onClick = onRetryComedicationSearch,
                                    variant = AuButtonVariant.SKY_ACTION,
                                    leadingIcon = Icons.Rounded.Refresh,
                                    shape = AutamedicaTokens.Shapes.Pill,
                                )
                                if (trimmedQuery.length >= 2) {
                                    AuButton(
                                        text = stringResource(R.string.rx_comed_add_free_text, trimmedQuery),
                                        onClick = { selectDrugOnce(trimmedQuery, null) },
                                        variant = AuButtonVariant.SECONDARY,
                                        leadingIcon = Icons.Rounded.Add,
                                        shape = AutamedicaTokens.Shapes.Pill,
                                    )
                                }
                            }
                        }
                    }
                }

                ComedicationSearchPanelState.RESULTS -> {
                    val normalizedInput = normalizeDrugSearchText(trimmedQuery)
                    val hasExactSuggestionMatch = rankedSuggestions.any { sug ->
                        val locName = VademecumGuardiaLocalizer.drugName(sug.innEs, sug.dcbPt, displayLocale)
                        normalizeDrugSearchText(locName) == normalizedInput ||
                            normalizeDrugSearchText(sug.innEs) == normalizedInput
                    }

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        uiState.comedicationCorrectedQuery?.let { corrected ->
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = AutamedicaTokens.Colors.RxSurface,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.RxBorder,
                                ),
                            ) {
                                Text(
                                    text = stringResource(R.string.rx_vademecum_typo_hint, corrected),
                                    style = AutamedicaTokens.Typography.Badge,
                                    color = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.padding(
                                        horizontal = AutamedicaTokens.Spacing.Sm,
                                        vertical = AutamedicaTokens.Spacing.Xxs,
                                    ),
                                )
                            }
                        }

                        Text(
                            text = stringResource(R.string.rx_comed_suggestions_hint),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.RxText,
                        )

                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            rankedSuggestions.forEach { sug ->
                                val localizedName = VademecumGuardiaLocalizer.drugName(
                                    innEs = sug.innEs,
                                    dcbPt = sug.dcbPt,
                                    locale = displayLocale,
                                )
                                val localizedClass = VademecumGuardiaLocalizer.pharmacologicalClass(
                                    rawCategory = sug.category,
                                    locale = displayLocale,
                                )
                                val isAlreadyAdded = sug.id in activeComedIds ||
                                    normalizeDrugSearchText(localizedName) in activeComedNormalizedNames

                                ComedicationSuggestionCard(
                                    drugName = localizedName,
                                    pharmacologicalClass = localizedClass,
                                    isAlreadyAdded = isAlreadyAdded,
                                    onClick = {
                                        if (!isAlreadyAdded) {
                                            selectDrugOnce(localizedName, sug.id)
                                        }
                                    },
                                )
                            }
                        }

                        // Discreet free-text option only when typing >= 3 chars not matching a catalog name
                        if (trimmedQuery.length >= 3 && !hasExactSuggestionMatch) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Card,
                                color = AutamedicaTokens.Colors.SurfaceSubtle,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.Border,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(
                                            horizontal = AutamedicaTokens.Spacing.Sm,
                                            vertical = AutamedicaTokens.Spacing.Xs,
                                        ),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                ) {
                                    Text(
                                        text = stringResource(R.string.rx_comed_add_free_text_hint),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        modifier = Modifier.weight(1f),
                                    )
                                    AuButton(
                                        text = stringResource(R.string.doctor_create_rx_safety_add_comed),
                                        onClick = { selectDrugOnce(trimmedQuery, null) },
                                        variant = AuButtonVariant.SECONDARY,
                                        leadingIcon = Icons.Rounded.Add,
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        contentPadding = PaddingValues(
                                            horizontal = AutamedicaTokens.Spacing.Sm,
                                            vertical = AutamedicaTokens.Spacing.Xs,
                                        ),
                                    )
                                }
                            }
                        }
                    }
                }

                ComedicationSearchPanelState.NO_RESULTS -> {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderStrong,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Info,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.TextSecondary,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                                Text(
                                    text = stringResource(R.string.rx_comed_no_results, trimmedQuery),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Medium,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            AuButton(
                                text = stringResource(R.string.rx_comed_add_free_text, trimmedQuery),
                                onClick = { selectDrugOnce(trimmedQuery, null) },
                                variant = AuButtonVariant.SECONDARY,
                                leadingIcon = Icons.Rounded.Add,
                                shape = AutamedicaTokens.Shapes.Pill,
                                borderColorOverride = AutamedicaTokens.Colors.BorderInteractive,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ComedicationSuggestionCard(
    drugName: String,
    pharmacologicalClass: String,
    isAlreadyAdded: Boolean,
    onClick: () -> Unit,
) {
    val tapContentDescription = if (isAlreadyAdded) {
        "$drugName · ${stringResource(R.string.rx_comed_added_badge)}"
    } else {
        stringResource(R.string.rx_comed_tap_to_add_cd, drugName)
    }
    val containerColor = if (isAlreadyAdded) {
        AutamedicaTokens.Colors.CertificateTint
    } else {
        AutamedicaTokens.Colors.Surface
    }
    val borderColor = if (isAlreadyAdded) {
        AutamedicaTokens.Colors.SuccessBorder
    } else {
        AutamedicaTokens.Colors.RxBorder
    }

    Surface(
        onClick = onClick,
        enabled = !isAlreadyAdded,
        shape = AutamedicaTokens.Shapes.Card,
        color = containerColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        shadowElevation = if (isAlreadyAdded) AutamedicaTokens.Elevation.None else AutamedicaTokens.Elevation.Subtle,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .semantics {
                role = Role.Button
                contentDescription = tapContentDescription
            },
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Sm,
                ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .background(
                        if (isAlreadyAdded) {
                            AutamedicaTokens.Colors.Surface
                        } else {
                            AutamedicaTokens.Colors.RxSurface
                        },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (isAlreadyAdded) Icons.Rounded.CheckCircle else Icons.Rounded.Medication,
                    contentDescription = null,
                    tint = if (isAlreadyAdded) {
                        AutamedicaTokens.Colors.CertificateVivid
                    } else {
                        AutamedicaTokens.Colors.RxVivid
                    },
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = drugName,
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (pharmacologicalClass.isNotBlank()) {
                    Text(
                        text = pharmacologicalClass,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            if (isAlreadyAdded) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.SuccessBorder,
                    ),
                    modifier = Modifier.wrapContentWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Xs,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Check,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.CertificateText,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = stringResource(R.string.rx_comed_added_badge),
                            style = AutamedicaTokens.Typography.Badge,
                            color = AutamedicaTokens.Colors.CertificateText,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            } else {
                Surface(
                    shape = CircleShape,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.RxBorder,
                    ),
                    modifier = Modifier.size(32.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.SkyAction,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AddedComedicationChip(
    name: String,
    isBaseline: Boolean,
    onRemove: (() -> Unit)?,
) {
    val containerColor = if (isBaseline) {
        AutamedicaTokens.Colors.SurfaceSubtle
    } else {
        AutamedicaTokens.Colors.CertificateTint
    }
    val borderColor = if (isBaseline) {
        AutamedicaTokens.Colors.BorderStrong
    } else {
        AutamedicaTokens.Colors.SuccessBorder
    }
    val iconTint = if (isBaseline) {
        AutamedicaTokens.Colors.TextSecondary
    } else {
        AutamedicaTokens.Colors.CertificateVivid
    }
    val removeCd = stringResource(R.string.rx_comed_remove_drug_cd, name)

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = containerColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        modifier = if (onRemove != null) {
            Modifier
                .minimumInteractiveComponentSize()
                .semantics {
                    role = Role.Button
                    contentDescription = removeCd
                }
                .clickable(onClick = onRemove)
        } else {
            Modifier.heightIn(min = 36.dp)
        },
    ) {
        Row(
            modifier = Modifier.padding(
                start = AutamedicaTokens.Spacing.Sm,
                end = if (onRemove != null) AutamedicaTokens.Spacing.Xs else AutamedicaTokens.Spacing.Sm,
                top = AutamedicaTokens.Spacing.Xs,
                bottom = AutamedicaTokens.Spacing.Xs,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(
                imageVector = if (isBaseline) Icons.Rounded.Medication else Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text = name,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
            if (isBaseline) {
                Text(
                    text = "· ${stringResource(R.string.rx_comed_baseline_tag)}",
                    style = AutamedicaTokens.Typography.Badge,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 1,
                    softWrap = false,
                )
            } else if (onRemove != null) {
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.DangerTint),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.size(14.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun AddedComedicationActionRow(
    name: String,
    isBaseline: Boolean,
    canPromote: Boolean,
    onPromote: () -> Unit,
    onRemove: (() -> Unit)?,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = if (isBaseline) AutamedicaTokens.Colors.SurfaceSubtle else AutamedicaTokens.Colors.CertificateTint,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (isBaseline) AutamedicaTokens.Colors.Border else AutamedicaTokens.Colors.SuccessBorder,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    start = AutamedicaTokens.Spacing.Sm,
                    end = AutamedicaTokens.Spacing.Xxs,
                    top = AutamedicaTokens.Spacing.Xxs,
                    bottom = AutamedicaTokens.Spacing.Xxs,
                ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = if (isBaseline) Icons.Rounded.Medication else Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = if (isBaseline) AutamedicaTokens.Colors.TextSecondary else AutamedicaTokens.Colors.CertificateVivid,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = name,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (canPromote) {
                TextButton(
                    onClick = onPromote,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxVivid,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = stringResource(R.string.rx_vademecum_promote_to_rx),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.RxText,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
            if (onRemove != null) {
                IconButton(
                    onClick = onRemove,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.rx_comed_remove_drug_cd, name),
                        tint = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun AlertSummaryFilterRow(
    counts: SafetyAlertCounts,
    selectedKind: SafetyAlertKind?,
    onSelectKind: (SafetyAlertKind?) -> Unit,
) {
    val scrollState = rememberScrollState()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(scrollState),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SummaryFilterChip(
            label = stringResource(R.string.rx_alerts_chip_all),
            selected = selectedKind == null,
            isDanger = false,
            onClick = { onSelectKind(null) },
        )
        if (counts.contraindicated > 0) {
            SummaryFilterChip(
                label = pluralStringResource(R.plurals.rx_alerts_chip_contraindicated, counts.contraindicated, counts.contraindicated),
                selected = selectedKind == SafetyAlertKind.CONTRAINDICATED,
                isDanger = true,
                onClick = { onSelectKind(SafetyAlertKind.CONTRAINDICATED) },
            )
        }
        if (counts.major > 0) {
            SummaryFilterChip(
                label = pluralStringResource(R.plurals.rx_alerts_chip_major, counts.major, counts.major),
                selected = selectedKind == SafetyAlertKind.MAJOR,
                isDanger = true,
                onClick = { onSelectKind(SafetyAlertKind.MAJOR) },
            )
        }
        if (counts.duplication > 0) {
            SummaryFilterChip(
                label = pluralStringResource(R.plurals.rx_alerts_chip_duplication, counts.duplication, counts.duplication),
                selected = selectedKind == SafetyAlertKind.DUPLICATION,
                isDanger = false,
                onClick = { onSelectKind(SafetyAlertKind.DUPLICATION) },
            )
        }
        if (counts.moderate > 0) {
            SummaryFilterChip(
                label = pluralStringResource(R.plurals.rx_alerts_chip_moderate, counts.moderate, counts.moderate),
                selected = selectedKind == SafetyAlertKind.MODERATE,
                isDanger = false,
                onClick = { onSelectKind(SafetyAlertKind.MODERATE) },
            )
        }
        if (counts.adr > 0) {
            SummaryFilterChip(
                label = pluralStringResource(R.plurals.rx_alerts_chip_adr, counts.adr, counts.adr),
                selected = selectedKind == SafetyAlertKind.ADR,
                isDanger = false,
                onClick = { onSelectKind(SafetyAlertKind.ADR) },
            )
        }
    }
}

@Composable
private fun SummaryFilterChip(
    label: String,
    selected: Boolean,
    isDanger: Boolean,
    onClick: () -> Unit,
) {
    val containerColor = when {
        selected && isDanger -> AutamedicaTokens.Colors.DangerVivid
        selected -> AutamedicaTokens.Colors.TextPrimary
        isDanger -> AutamedicaTokens.Colors.DangerTint
        else -> AutamedicaTokens.Colors.SurfaceMuted
    }
    val contentColor = when {
        selected && isDanger -> Color.White
        selected -> AutamedicaTokens.Colors.Background
        isDanger -> AutamedicaTokens.Colors.DangerText
        else -> AutamedicaTokens.Colors.TextPrimary
    }
    val borderColor = when {
        selected && isDanger -> AutamedicaTokens.Colors.DangerVivid
        selected -> AutamedicaTokens.Colors.TextPrimary
        isDanger -> AutamedicaTokens.Colors.DangerBorder
        else -> AutamedicaTokens.Colors.BorderStrong
    }
    Surface(
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Pill,
        color = containerColor,
        contentColor = contentColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        modifier = Modifier.minimumInteractiveComponentSize(),
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
        ) {
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = contentColor,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun SafetyAlertCardView(
    card: SafetyAlertCard,
    isExpanded: Boolean,
    replaceableSuggestion: SafetyAlertSuggestion?,
    onToggleExpand: () -> Unit,
    onRequestReplacement: (SafetyAlertSuggestion) -> Unit,
) {
    val severityLevel = card.actionLabel.toSeverityBadgeLevel()
    val severityLabel = stringResource(card.actionLabel.labelRes())
    val inlineCondition = card.inlineCondition.ifBlank { card.title }

    if (card.kind.isCompactRowAlert() && !isExpanded) {
        val compactText = listOf(card.title, inlineCondition)
            .filter { it.isNotBlank() }
            .distinct()
            .joinToString(" · ")
        VademecumCard(
            state = VademecumCardState.RamCollapsed(
                summaryText = compactText,
                trailingLabel = stringResource(R.string.rx_alerts_adr_view_action),
                expandContentDescription = stringResource(R.string.rx_alerts_show_detail),
                expanded = false,
                leadingSeverity = severityLevel,
                leadingSeverityLabel = severityLabel,
                onToggleExpand = onToggleExpand,
            ),
        )
        return
    }

    val isBlockingAlert = card.actionLabel.isBlocking ||
        card.kind == SafetyAlertKind.CONTRAINDICATED ||
        card.kind == SafetyAlertKind.MAJOR
    val summaryLine = if (isExpanded) {
        listOf(card.title, card.detailConsequence).filter { it.isNotBlank() }.joinToString(" — ")
    } else {
        listOf(card.title, card.what).filter { it.isNotBlank() }.joinToString(" — ")
    }
    val conductLabel = if (isExpanded) {
        card.detailAction.takeIf { it.isNotBlank() }?.let {
            stringResource(R.string.rx_alerts_action_prefix, it)
        }
    } else {
        null
    }
    val hasMoreDetail = card.detailConsequence != card.what ||
        card.detailAction != card.action ||
        card.detailAction.isNotBlank() ||
        !card.detailAdjustment.isNullOrBlank() ||
        card.duplicationNotes.isNotEmpty() ||
        card.sourceLines.isNotEmpty() ||
        card.kind.isCompactRowAlert()

    VademecumCard(
        state = VademecumCardState.Blocking(
            severity = severityLevel,
            severityLabel = severityLabel,
            pairTitle = inlineCondition,
            riskSummary = summaryLine,
            conductText = conductLabel,
            primaryActionLabel = replaceableSuggestion?.let {
                stringResource(R.string.rx_alerts_swap_to_alternative, it.alternativeName)
            },
            primaryActionContentDescription = replaceableSuggestion?.let {
                stringResource(
                    R.string.rx_alerts_apply_button,
                    it.problematicName,
                    it.alternativeName,
                )
            },
            primaryActionIcon = Icons.Rounded.SwapHoriz,
            primaryActionVariant = if (isBlockingAlert) {
                AuButtonVariant.DANGER_SOLID
            } else {
                AuButtonVariant.PRIMARY_RECEITA
            },
            onPrimaryAction = replaceableSuggestion?.let { sug -> { onRequestReplacement(sug) } },
            maxSummaryLines = if (isExpanded) Int.MAX_VALUE else 2,
            maxConductLines = if (isExpanded) Int.MAX_VALUE else 2,
        ),
        headerExtraContent = if (card.duplicationNotes.isNotEmpty() && card.kind != SafetyAlertKind.DUPLICATION) {
            {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceMuted,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.BorderStrong,
                    ),
                ) {
                    Text(
                        text = stringResource(R.string.rx_alerts_duplication_tag),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                    )
                }
            }
        } else {
            null
        },
        detailContent = if (isExpanded) {
            {
                card.detailAdjustment?.takeIf { it.isNotBlank() }?.let { adj ->
                    Text(
                        text = stringResource(R.string.rx_alerts_detail_adjustment, adj),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
                card.duplicationNotes.forEach { dupNote ->
                    Text(
                        text = "• $dupNote",
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
                if (card.sourceLines.isNotEmpty()) {
                    Text(
                        text = stringResource(R.string.rx_alerts_source, card.sourceLines.joinToString("; ")),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }
        } else {
            null
        },
        footerExtraContent = if (hasMoreDetail) {
            {
                TextButton(
                    onClick = onToggleExpand,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                    contentPadding = PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Xs,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                ) {
                    Text(
                        text = stringResource(
                            if (isExpanded) R.string.rx_alerts_hide_detail else R.string.rx_alerts_show_detail,
                        ),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        softWrap = false,
                    )
                    Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                    Icon(
                        imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }
        } else {
            null
        },
    )
}

@Composable
private fun DrugReplacementUndoBanner(
    replacement: AppliedDrugReplacement,
    onUndo: () -> Unit,
    onDismiss: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = AutamedicaTokens.Colors.SuccessSurface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.SuccessBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.SuccessText,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Text(
                text = stringResource(
                    R.string.rx_alerts_applied,
                    replacement.fromName,
                    replacement.toName,
                ),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.SuccessText,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = onUndo,
                modifier = Modifier.minimumInteractiveComponentSize(),
                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.Undo,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SuccessText,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Text(
                    text = stringResource(R.string.rx_alerts_undo),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.SuccessText,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            IconButton(
                onClick = onDismiss,
                modifier = Modifier.minimumInteractiveComponentSize(),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = stringResource(R.string.rx_alerts_dismiss_notice),
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}

@Composable
private fun NeutralStatusNotice(message: String) {
    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = AutamedicaTokens.Colors.WarningSurface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.WarningBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Rounded.Info,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.WarningContent,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Text(
                text = message,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.WarningContent,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun SafetyContextFilterChip(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    AuFilterChip(
        selected = selected,
        onClick = onClick,
        accent = AuFilterChipAccent.NEUTRAL,
        borderColor = AutamedicaTokens.Colors.BorderInteractive,
        selectedBorderColor = AutamedicaTokens.Colors.TextPrimary,
        leadingIcon = if (selected) {
            {
                Icon(
                    imageVector = Icons.Rounded.CheckCircle,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
            }
        } else {
            null
        },
        label = {
            Text(
                text = text,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                softWrap = false,
            )
        },
    )
}

@Composable
fun RxPreSubmitSummaryAndCtaBar(
    uiState: DoctorPrescriptionsUiState,
    jurisdictionState: ClinicalJurisdictionResolution,
    canIssue: Boolean,
    isBrazil: Boolean,
    createErrorText: String?,
    onErrorActionClick: (ClinicalErrorAction) -> Unit,
    onJumpToOverride: () -> Unit,
    onOpenMemed: () -> Unit,
    onSubmitArgentina: () -> Unit,
    onRetryEligibility: () -> Unit,
    errorBannerContent: @Composable (String, ClinicalErrorAction, (ClinicalErrorAction) -> Unit) -> Unit,
    modifier: Modifier = Modifier,
    contentModifier: Modifier = Modifier,
) {
    val displayLocale = rememberSafetyDisplayLocale(isBrazil)
    val eval = uiState.regimenEvaluation
    val alertsModel = remember(eval, displayLocale) {
        eval?.let { SafetyAlertsModel.from(it, displayLocale) } ?: SafetyAlertsModel.EMPTY
    }

    val filledItems = remember(uiState.items) {
        uiState.items.filter { it.medicationName.isNotBlank() || it.genericName.isNotBlank() }
    }
    val readiness = remember(uiState, jurisdictionState, canIssue) {
        evaluatePrescriptionReadiness(
            uiState = uiState,
            jurisdictionState = jurisdictionState,
            canIssue = canIssue,
        )
    }
    val isBlockedWithoutJustification = readiness.isSafetyBlocked

    val ctaText: String
    val ctaVariant: StickySubmitVariant
    val ctaEnabled: Boolean
    val ctaLoading: Boolean
    val ctaBlocked: Boolean
    val ctaLeadingIcon: ImageVector?
    val onCtaClick: () -> Unit

    when (jurisdictionState) {
        ClinicalJurisdictionResolution.BR -> {
            ctaText = if (uiState.isOpeningMemed) {
                stringResource(R.string.doctor_create_rx_memed_opening)
            } else if (isBlockedWithoutJustification) {
                stringResource(R.string.rx_alerts_cta_blocked)
            } else {
                stringResource(R.string.doctor_create_rx_memed_btn)
            }
            ctaVariant = StickySubmitVariant.RECEITA
            ctaEnabled = !uiState.isOpeningMemed && (readiness.canEmit || isBlockedWithoutJustification)
            ctaLoading = uiState.isOpeningMemed
            ctaBlocked = isBlockedWithoutJustification
            ctaLeadingIcon = Icons.Outlined.HealthAndSafety
            onCtaClick = {
                if (isBlockedWithoutJustification) onJumpToOverride() else onOpenMemed()
            }
        }
        ClinicalJurisdictionResolution.AR -> {
            ctaText = if (uiState.isSubmitting) {
                stringResource(R.string.doctor_create_rx_submitting)
            } else if (isBlockedWithoutJustification) {
                stringResource(R.string.rx_alerts_cta_blocked)
            } else {
                stringResource(R.string.doctor_create_rx_submit_button)
            }
            ctaVariant = StickySubmitVariant.RECEITA
            ctaEnabled = !uiState.isSubmitting && (readiness.canEmit || isBlockedWithoutJustification)
            ctaLoading = uiState.isSubmitting
            ctaBlocked = isBlockedWithoutJustification
            ctaLeadingIcon = Icons.Outlined.HealthAndSafety
            onCtaClick = {
                if (isBlockedWithoutJustification) onJumpToOverride() else onSubmitArgentina()
            }
        }
        ClinicalJurisdictionResolution.LOADING -> {
            ctaText = stringResource(R.string.doctor_eligibility_verifying_title)
            ctaVariant = StickySubmitVariant.RECEITA
            ctaEnabled = false
            ctaLoading = false
            ctaBlocked = false
            ctaLeadingIcon = null
            onCtaClick = {}
        }
        ClinicalJurisdictionResolution.UNRESOLVED -> {
            ctaText = stringResource(R.string.doctor_eligibility_retry_action)
            ctaVariant = StickySubmitVariant.SKY_ACTION
            ctaEnabled = true
            ctaLoading = false
            ctaBlocked = false
            ctaLeadingIcon = null
            onCtaClick = onRetryEligibility
        }
    }

    val readinessHint = when (readiness.blocker) {
        PrescriptionReadinessBlocker.NO_MEDICATION -> stringResource(R.string.rx_flow_ready_missing_drug)
        PrescriptionReadinessBlocker.MISSING_DOSAGE -> stringResource(R.string.rx_flow_ready_missing_dosage)
        PrescriptionReadinessBlocker.MISSING_FREQUENCY -> stringResource(R.string.rx_flow_ready_missing_posology)
        PrescriptionReadinessBlocker.MISSING_PATIENT -> stringResource(R.string.rx_flow_ready_missing_patient)
        PrescriptionReadinessBlocker.MISSING_DIAGNOSIS -> stringResource(R.string.rx_flow_ready_missing_diagnosis)
        PrescriptionReadinessBlocker.NONE,
        PrescriptionReadinessBlocker.ELIGIBILITY_UNAVAILABLE,
        PrescriptionReadinessBlocker.SAFETY_BLOCKED_NEEDS_OVERRIDE, -> null
    }

    StickySubmitBar(
        ctaText = ctaText,
        onCtaClick = onCtaClick,
        modifier = modifier,
        contentModifier = contentModifier,
        variant = ctaVariant,
        enabled = ctaEnabled,
        isLoading = ctaLoading,
        isBlocked = ctaBlocked,
        leadingIcon = ctaLeadingIcon,
        headerContent = {
            createErrorText?.let { err ->
                errorBannerContent(err, uiState.createErrorAction, onErrorActionClick)
            }

            if (filledItems.isNotEmpty()) {
                RxOneLinePerMedicationSummary(
                    filledItems = filledItems,
                    patientName = uiState.selectedPatient?.fullName,
                    diagnosis = uiState.diagnosis.takeIf { it.isNotBlank() },
                )
            }

            if (readinessHint != null && createErrorText == null) {
                Text(
                    text = readinessHint,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            if (filledItems.isNotEmpty()) {
                RxEmissionStatusLine(
                    uiState = uiState,
                    alertsModel = alertsModel,
                    onJumpToOverride = onJumpToOverride,
                )
            }
        },
    )
}

@Composable
private fun RxOneLinePerMedicationSummary(
    filledItems: List<PrescriptionItemFormState>,
    patientName: String? = null,
    diagnosis: String? = null,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = DrugSelectorPalette.SkySurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            DrugSelectorPalette.SkyBorder,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Xs,
            ),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            filledItems.forEach { item ->
                val medName = item.medicationName.ifBlank { item.genericName }.trim()
                val qtyPart = if (item.catalogCountry.equals("AR", ignoreCase = true) || !item.farmalinkCodProducto.isNullOrBlank()) {
                    pluralStringResource(R.plurals.rx_ar_quantity_unit, item.quantity, item.quantity)
                } else {
                    null
                }
                val line = listOfNotNull(
                    medName,
                    item.presentation?.trim()?.takeIf { it.isNotEmpty() },
                    item.laboratory?.trim()?.takeIf { it.isNotEmpty() },
                    qtyPart,
                    item.dosage.trim().takeIf { it.isNotEmpty() },
                    item.frequency.trim().takeIf { it.isNotEmpty() },
                    item.duration.trim().takeIf { it.isNotEmpty() },
                ).joinToString(" · ")
                Text(
                    text = line,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = DrugSelectorPalette.SkyText,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            val metaLine = listOfNotNull(
                patientName?.trim()?.takeIf { it.isNotEmpty() },
                diagnosis?.trim()?.takeIf { it.isNotEmpty() },
            ).joinToString(" · ")
            if (metaLine.isNotBlank()) {
                Text(
                    text = metaLine,
                    style = AutamedicaTokens.Typography.Badge,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun RxEmissionStatusLine(
    uiState: DoctorPrescriptionsUiState,
    alertsModel: SafetyAlertsModel,
    onJumpToOverride: () -> Unit,
) {
    val eval = uiState.regimenEvaluation
    val isEvaluating = uiState.isEvaluatingRegimen || uiState.isLoadingTreatmentContext
    // Zero preventive status line when clear — only show while evaluating or when alerts exist.
    if (!isEvaluating && (eval == null || (eval.overallDecision == GuardiaDecisionTier.CLEAR && alertsModel.cards.isEmpty()))) {
        return
    }

    val containerColor: Color
    val borderColor: Color
    val textColor: Color
    val icon: ImageVector?
    val statusText: String
    val clickableJump: Boolean

    when {
        isEvaluating -> {
            containerColor = AutamedicaTokens.Colors.SurfaceSubtle
            borderColor = AutamedicaTokens.Colors.Border
            textColor = AutamedicaTokens.Colors.TextSecondary
            icon = null
            statusText = stringResource(R.string.rx_alerts_status_evaluating)
            clickableJump = false
        }
        eval?.overallDecision?.isBlockingOrRequiresOverride == true -> {
            val parts = buildList {
                if (alertsModel.counts.contraindicated > 0) {
                    add(
                        pluralStringResource(
                            R.plurals.rx_alerts_part_contraindicated,
                            alertsModel.counts.contraindicated,
                            alertsModel.counts.contraindicated,
                        ),
                    )
                }
                if (alertsModel.counts.major > 0) {
                    add(
                        pluralStringResource(
                            R.plurals.rx_alerts_part_major,
                            alertsModel.counts.major,
                            alertsModel.counts.major,
                        ),
                    )
                }
                if (isEmpty() && alertsModel.counts.duplication > 0) {
                    add(
                        pluralStringResource(
                            R.plurals.rx_alerts_chip_duplication,
                            alertsModel.counts.duplication,
                            alertsModel.counts.duplication,
                        ),
                    )
                }
            }
            val summary = parts.joinToString(" · ")
            if (uiState.safetyOverrideReason.isBlank()) {
                containerColor = AutamedicaTokens.Colors.DangerTint
                borderColor = AutamedicaTokens.Colors.DangerVivid
                textColor = AutamedicaTokens.Colors.DangerText
                icon = Icons.Rounded.Warning
                statusText = stringResource(R.string.rx_alerts_status_blocked, summary)
                clickableJump = true
            } else {
                containerColor = AutamedicaTokens.Colors.CertificateTint
                borderColor = AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.4f)
                textColor = AutamedicaTokens.Colors.CertificateText
                icon = Icons.Rounded.CheckCircle
                statusText = stringResource(R.string.rx_alerts_status_justified, summary)
                clickableJump = false
            }
        }
        eval?.overallDecision == GuardiaDecisionTier.CLEAR -> {
            containerColor = AutamedicaTokens.Colors.CertificateTint
            borderColor = AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.35f)
            textColor = AutamedicaTokens.Colors.CertificateText
            icon = Icons.Rounded.CheckCircle
            statusText = stringResource(R.string.rx_alerts_status_clear)
            clickableJump = false
        }
        else -> {
            containerColor = AutamedicaTokens.Colors.SurfaceMuted
            borderColor = AutamedicaTokens.Colors.Border
            textColor = AutamedicaTokens.Colors.TextSecondary
            icon = Icons.Rounded.Info
            statusText = stringResource(R.string.rx_alerts_status_review)
            clickableJump = false
        }
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = containerColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        modifier = Modifier
            .fillMaxWidth()
            .then(if (clickableJump) Modifier.clickable(onClick = onJumpToOverride) else Modifier),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            if (isEvaluating) {
                AuSpinner(
                    size = 14.dp,
                    strokeWidth = 2.dp,
                    color = textColor,
                )
            } else if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = textColor,
                    modifier = Modifier.size(16.dp),
                )
            }
            Text(
                text = statusText,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = textColor,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

