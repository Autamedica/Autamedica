package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.common.DoctorEmissionDomain
import com.autamedica.android.presentation.doctors.common.DoctorEmissionPrimaryButton
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.util.Locale
import kotlinx.coroutines.launch

@Suppress("UNUSED_PARAMETER")
@Composable
fun rememberSafetyDisplayLocale(isBrazil: Boolean): Locale {
    val configuration = LocalConfiguration.current
    return remember(configuration) {
        configuration.locales.takeIf { it.size() > 0 }?.get(0) ?: Locale.getDefault()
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

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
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
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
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
                            Surface(
                                shape = AutamedicaTokens.Shapes.Tag,
                                color = AutamedicaTokens.Colors.SuccessSurface,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.SuccessBorder,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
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
                                            R.string.doctor_create_rx_safety_verified_clear,
                                            eval.resolvedCount,
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.SuccessText,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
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
                                OutlinedButton(
                                    onClick = { onOverrideEditorExpandedChange(true) },
                                    shape = AutamedicaTokens.Shapes.Pill,
                                    modifier = Modifier
                                        .minimumInteractiveComponentSize()
                                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderInteractive,
                                        AutamedicaTokens.Colors.DangerVivid,
                                    ),
                                    colors = ButtonDefaults.outlinedButtonColors(
                                        contentColor = AutamedicaTokens.Colors.DangerText,
                                    ),
                                ) {
                                    Text(
                                        text = stringResource(R.string.rx_alerts_override_trigger),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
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
                            OutlinedTextField(
                                value = uiState.safetyOverrideReason,
                                onValueChange = {
                                    hasInteractedWithOverride = true
                                    onOverrideReasonChange(it)
                                },
                                label = { Text(stringResource(R.string.doctor_create_rx_safety_override_label)) },
                                placeholder = { Text(stringResource(R.string.doctor_create_rx_safety_override_placeholder)) },
                                isError = hasInteractedWithOverride && uiState.safetyOverrideReason.isBlank(),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(overrideFocusRequester),
                                minLines = 2,
                                shape = AutamedicaTokens.Shapes.Card,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedContainerColor = AutamedicaTokens.Colors.Surface,
                                    unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                                    focusedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
                                    unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                                    errorBorderColor = AutamedicaTokens.Colors.Danger,
                                    errorLabelColor = AutamedicaTokens.Colors.DangerText,
                                ),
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

            if (contextExpanded) {
                Text(
                    text = stringResource(R.string.doctor_create_rx_safety_comed_label),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )

                if (uiState.allComedications.isNotEmpty()) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        uiState.baselineComedications.forEach { med ->
                            InputChip(
                                selected = true,
                                onClick = {},
                                label = {
                                    Text(
                                        text = "${med.rawName}${med.dosage?.let { " $it" }.orEmpty()}",
                                        style = AutamedicaTokens.Typography.Caption,
                                        maxLines = 1,
                                        softWrap = false,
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
                                    Icon(
                                        imageVector = Icons.Rounded.Close,
                                        contentDescription = null,
                                        modifier = Modifier.size(14.dp),
                                    )
                                },
                                label = {
                                    Text(
                                        text = med.rawName,
                                        style = AutamedicaTokens.Typography.Caption,
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                },
                            )
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    OutlinedTextField(
                        value = uiState.manualComedicationInput,
                        onValueChange = onComedicationQueryChange,
                        placeholder = { Text(stringResource(R.string.doctor_create_rx_safety_comed_placeholder)) },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        shape = AutamedicaTokens.Shapes.Card,
                    )
                    OutlinedButton(
                        onClick = { onAddComedication(uiState.manualComedicationInput, null) },
                        enabled = uiState.manualComedicationInput.trim().length >= 2,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = AutamedicaTokens.Colors.TextPrimary,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_create_rx_safety_add_comed),
                            maxLines = 1,
                            softWrap = false,
                        )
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
                                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Text(
                                    text = VademecumGuardiaLocalizer.suggestionLabel(sug, displayLocale),
                                    style = AutamedicaTokens.Typography.Body,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }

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
                    shape = AutamedicaTokens.Shapes.Card,
                )
            }
        }
    }

    pendingReplacement?.takeIf { uiState.canReplaceDrug(it) }?.let { suggestion ->
        AlertDialog(
            onDismissRequest = { pendingReplacement = null },
            containerColor = AutamedicaTokens.Colors.Surface,
            shape = AutamedicaTokens.Shapes.Dialog,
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
                Button(
                    onClick = {
                        replacementScope.launch { onApplyDrugReplacement(suggestion) }
                        pendingReplacement = null
                    },
                    shape = AutamedicaTokens.Shapes.Pill,
                    modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.Success,
                        contentColor = AutamedicaTokens.Colors.OnSuccess,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = stringResource(R.string.rx_alerts_confirm_yes),
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            },
            dismissButton = {
                OutlinedButton(
                    onClick = { pendingReplacement = null },
                    shape = AutamedicaTokens.Shapes.Pill,
                    modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.DangerBorder,
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = AutamedicaTokens.Colors.DangerText,
                    ),
                ) {
                    Text(
                        text = stringResource(R.string.rx_alerts_confirm_no),
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            },
        )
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SafetyAlertCardView(
    card: SafetyAlertCard,
    isExpanded: Boolean,
    replaceableSuggestion: SafetyAlertSuggestion?,
    onToggleExpand: () -> Unit,
    onRequestReplacement: (SafetyAlertSuggestion) -> Unit,
) {
    if (card.kind.isCompactRowAlert() && !isExpanded) {
        val compactText = listOf(card.what, card.title).filter { it.isNotBlank() }.joinToString(" · ")
        Surface(
            onClick = onToggleExpand,
            shape = AutamedicaTokens.Shapes.Card,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            modifier = Modifier
                .fillMaxWidth()
                .minimumInteractiveComponentSize(),
        ) {
            Row(
                modifier = Modifier.padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                SeverityBadge(kind = card.kind)
                Text(
                    text = compactText,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = stringResource(R.string.rx_alerts_adr_view_action),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 1,
                    softWrap = false,
                )
                Icon(
                    imageVector = Icons.Rounded.ExpandMore,
                    contentDescription = stringResource(R.string.rx_alerts_show_detail),
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
        return
    }

    val isBlockingAlert = card.kind == SafetyAlertKind.CONTRAINDICATED ||
        card.kind == SafetyAlertKind.MAJOR
    val containerColor = when (card.kind) {
        SafetyAlertKind.CONTRAINDICATED -> AutamedicaTokens.Colors.DangerTint
        SafetyAlertKind.MAJOR -> AutamedicaTokens.Colors.DangerTint.copy(alpha = 0.65f)
        else -> AutamedicaTokens.Colors.Surface
    }
    val borderColor = when (card.kind) {
        SafetyAlertKind.CONTRAINDICATED -> AutamedicaTokens.Colors.DangerVivid
        SafetyAlertKind.MAJOR -> AutamedicaTokens.Colors.DangerBorder
        SafetyAlertKind.MODERATE,
        SafetyAlertKind.DUPLICATION -> AutamedicaTokens.Colors.BorderStrong
        SafetyAlertKind.ADR -> AutamedicaTokens.Colors.Border
    }
    val borderWidth = if (card.kind == SafetyAlertKind.CONTRAINDICATED) {
        AutamedicaTokens.Sizing.BorderInteractive
    } else {
        AutamedicaTokens.Sizing.BorderHairline
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = containerColor,
        border = BorderStroke(borderWidth, borderColor),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                SeverityBadge(kind = card.kind)
                Text(
                    text = card.title,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.weight(1f),
                )
            }

            if (card.duplicationNotes.isNotEmpty() && card.kind != SafetyAlertKind.DUPLICATION) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceMuted,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.BorderStrong),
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

            val line1 = if (isExpanded) card.detailConsequence else card.what
            if (line1.isNotBlank()) {
                Text(
                    text = line1,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = if (isExpanded) Int.MAX_VALUE else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            val line2Raw = if (isExpanded) card.detailAction else card.action
            if (line2Raw.isNotBlank()) {
                val actionLabel = stringResource(R.string.rx_alerts_action_prefix, line2Raw)
                if (isBlockingAlert) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = Color.White,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.Border,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = actionLabel,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = if (isExpanded) Int.MAX_VALUE else 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                        )
                    }
                } else {
                    Text(
                        text = actionLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = if (isExpanded) Int.MAX_VALUE else 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            if (isExpanded) {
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

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                val hasMoreDetail = card.detailConsequence != card.what ||
                    card.detailAction != card.action ||
                    !card.detailAdjustment.isNullOrBlank() ||
                    card.duplicationNotes.isNotEmpty() ||
                    card.sourceLines.isNotEmpty() ||
                    card.kind.isCompactRowAlert()

                if (hasMoreDetail) {
                    TextButton(
                        onClick = onToggleExpand,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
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

                if (replaceableSuggestion != null) {
                    val replaceDesc = stringResource(
                        R.string.rx_alerts_apply_button,
                        replaceableSuggestion.problematicName,
                        replaceableSuggestion.alternativeName,
                    )
                    Button(
                        onClick = { onRequestReplacement(replaceableSuggestion) },
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight)
                            .semantics { contentDescription = replaceDesc },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (isBlockingAlert) {
                                AutamedicaTokens.Colors.DangerVivid
                            } else {
                                AutamedicaTokens.Colors.BrandCeleste
                            },
                            contentColor = if (isBlockingAlert) {
                                Color.White
                            } else {
                                AutamedicaTokens.Colors.OnBrandCeleste
                            },
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.SwapHoriz,
                            contentDescription = null,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = stringResource(R.string.rx_alerts_swap_action),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SeverityBadge(kind: SafetyAlertKind) {
    val labelRes = when (kind) {
        SafetyAlertKind.CONTRAINDICATED -> R.string.rx_alerts_tag_contraindicated
        SafetyAlertKind.MAJOR -> R.string.rx_alerts_tag_major
        SafetyAlertKind.MODERATE -> R.string.rx_alerts_tag_moderate
        SafetyAlertKind.DUPLICATION -> R.string.rx_alerts_tag_duplication
        SafetyAlertKind.ADR -> R.string.rx_alerts_tag_adr
    }
    val containerColor: Color
    val contentColor: Color
    val borderColor: Color?
    val icon: ImageVector
    when (kind) {
        SafetyAlertKind.CONTRAINDICATED -> {
            containerColor = AutamedicaTokens.Colors.DangerVivid
            contentColor = Color.White
            borderColor = null
            icon = Icons.Rounded.Warning
        }
        SafetyAlertKind.MAJOR -> {
            containerColor = AutamedicaTokens.Colors.DangerTint
            contentColor = AutamedicaTokens.Colors.DangerText
            borderColor = AutamedicaTokens.Colors.DangerBorder
            icon = Icons.Rounded.Warning
        }
        SafetyAlertKind.MODERATE,
        SafetyAlertKind.DUPLICATION -> {
            containerColor = AutamedicaTokens.Colors.SurfaceMuted
            contentColor = AutamedicaTokens.Colors.TextPrimary
            borderColor = AutamedicaTokens.Colors.BorderStrong
            icon = Icons.Rounded.Info
        }
        SafetyAlertKind.ADR -> {
            containerColor = AutamedicaTokens.Colors.SurfaceMuted
            contentColor = AutamedicaTokens.Colors.TextSecondary
            borderColor = AutamedicaTokens.Colors.Border
            icon = Icons.Outlined.Info
        }
    }
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = containerColor,
        border = borderColor?.let { BorderStroke(AutamedicaTokens.Sizing.BorderHairline, it) },
        modifier = Modifier.wrapContentWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = contentColor,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = stringResource(labelRes),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                color = contentColor,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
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
    FilterChip(
        selected = selected,
        onClick = onClick,
        modifier = Modifier.minimumInteractiveComponentSize(),
        leadingIcon = if (selected) {
            {
                Icon(
                    imageVector = Icons.Rounded.CheckCircle,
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
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                softWrap = false,
            )
        },
        shape = AutamedicaTokens.Shapes.Pill,
        colors = FilterChipDefaults.filterChipColors(
            containerColor = AutamedicaTokens.Colors.Surface,
            labelColor = AutamedicaTokens.Colors.TextPrimary,
            selectedContainerColor = AutamedicaTokens.Colors.SurfaceMuted,
            selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
            selectedLeadingIconColor = AutamedicaTokens.Colors.TextPrimary,
        ),
        border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = selected,
            borderColor = AutamedicaTokens.Colors.BorderInteractive,
            selectedBorderColor = AutamedicaTokens.Colors.TextPrimary,
            borderWidth = AutamedicaTokens.Sizing.BorderHairline,
            selectedBorderWidth = AutamedicaTokens.Sizing.BorderInteractive,
        ),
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
    var summaryExpanded by remember { mutableStateOf(false) }

    val filledItems = remember(uiState.items) {
        uiState.items.filter { it.medicationName.isNotBlank() || it.genericName.isNotBlank() }
    }
    val showSummaryCard = isBrazil || isArgentina(jurisdictionState)
    val isBlockedWithoutJustification = eval?.overallDecision?.isBlockingOrRequiresOverride == true &&
        uiState.safetyOverrideReason.isBlank()

    Surface(
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = contentModifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            createErrorText?.let { err ->
                errorBannerContent(err, uiState.createErrorAction, onErrorActionClick)
            }

            if (showSummaryCard) {
                RxToSignSummaryCard(
                    uiState = uiState,
                    isBrazil = isBrazil,
                    filledItems = filledItems,
                    expanded = summaryExpanded,
                    onToggleExpand = { summaryExpanded = !summaryExpanded },
                )
            }

            RxEmissionStatusLine(
                uiState = uiState,
                alertsModel = alertsModel,
                onJumpToOverride = onJumpToOverride,
            )

            when (jurisdictionState) {
                ClinicalJurisdictionResolution.BR -> {
                    RxPrimaryEmitButton(
                        text = if (uiState.isOpeningMemed) {
                            stringResource(R.string.doctor_create_rx_memed_opening)
                        } else if (isBlockedWithoutJustification && canIssue) {
                            stringResource(R.string.rx_alerts_cta_blocked)
                        } else {
                            stringResource(R.string.doctor_create_rx_memed_btn)
                        },
                        isLoading = uiState.isOpeningMemed,
                        enabled = !uiState.isOpeningMemed && canIssue,
                        isBlockedGate = isBlockedWithoutJustification && canIssue,
                        onClick = {
                            if (isBlockedWithoutJustification) onJumpToOverride() else onOpenMemed()
                        },
                    )
                }
                ClinicalJurisdictionResolution.AR -> {
                    RxPrimaryEmitButton(
                        text = if (uiState.isSubmitting) {
                            stringResource(R.string.doctor_create_rx_submitting)
                        } else if (isBlockedWithoutJustification && canIssue) {
                            stringResource(R.string.rx_alerts_cta_blocked)
                        } else {
                            stringResource(R.string.doctor_create_rx_submit_button)
                        },
                        isLoading = uiState.isSubmitting,
                        enabled = !uiState.isSubmitting && canIssue,
                        isBlockedGate = isBlockedWithoutJustification && canIssue,
                        onClick = {
                            if (isBlockedWithoutJustification) onJumpToOverride() else onSubmitArgentina()
                        },
                    )
                }
                ClinicalJurisdictionResolution.LOADING -> {
                    Button(
                        onClick = {},
                        enabled = false,
                        modifier = Modifier
                            .fillMaxWidth()
                            .minimumInteractiveComponentSize()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                            disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_eligibility_verifying_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                }
                ClinicalJurisdictionResolution.UNRESOLVED -> {
                    Button(
                        onClick = onRetryEligibility,
                        modifier = Modifier
                            .fillMaxWidth()
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 52.dp),
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.SkyAction,
                            contentColor = AutamedicaTokens.Colors.OnSkyAction,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_eligibility_retry_action),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                }
            }
        }
    }
}

private fun isArgentina(jurisdictionState: ClinicalJurisdictionResolution): Boolean =
    jurisdictionState == ClinicalJurisdictionResolution.AR

@Composable
private fun RxToSignSummaryCard(
    uiState: DoctorPrescriptionsUiState,
    isBrazil: Boolean,
    filledItems: List<PrescriptionItemFormState>,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
) {
    val countOrNote = when {
        filledItems.isNotEmpty() -> pluralStringResource(
            R.plurals.rx_summary_count,
            filledItems.size,
            filledItems.size,
        )
        isBrazil -> stringResource(R.string.rx_summary_br_memed_note)
        else -> stringResource(R.string.rx_summary_empty)
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onToggleExpand),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.rx_summary_title),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = listOfNotNull(
                            uiState.selectedPatient?.fullName?.takeIf { it.isNotBlank() },
                            countOrNote,
                        ).joinToString(" · "),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Icon(
                    imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = stringResource(
                        if (expanded) R.string.rx_summary_collapse else R.string.rx_summary_expand,
                    ),
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }

            if (expanded) {
                HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 140.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    if (filledItems.isNotEmpty()) {
                        filledItems.forEachIndexed { idx, item ->
                            val label = item.medicationName.ifBlank { item.genericName }
                            val posology = listOf(item.dosage, item.frequency, item.duration)
                                .filter { it.isNotBlank() }
                                .joinToString(" · ")
                            Text(
                                text = if (posology.isNotBlank()) "${idx + 1}. $label — $posology" else "${idx + 1}. $label",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    } else {
                        Text(
                            text = countOrNote,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }

                    if (uiState.diagnosis.isNotBlank()) {
                        val diagText = uiState.diagnosisCode?.let { "$it - ${uiState.diagnosis}" } ?: uiState.diagnosis
                        Text(
                            text = stringResource(R.string.rx_summary_diagnosis, diagText),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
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
    if (!isEvaluating && eval == null && uiState.regimenEvaluationError == null) return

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
                CircularProgressIndicator(
                    modifier = Modifier.size(14.dp),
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

@Composable
private fun RxPrimaryEmitButton(
    text: String,
    isLoading: Boolean,
    enabled: Boolean,
    isBlockedGate: Boolean,
    onClick: () -> Unit,
) {
    DoctorEmissionPrimaryButton(
        text = text,
        domain = DoctorEmissionDomain.PRESCRIPTION,
        enabled = enabled,
        isLoading = isLoading,
        isBlocked = isBlockedGate,
        leadingIcon = Icons.Outlined.HealthAndSafety,
        onClick = onClick,
    )
}
