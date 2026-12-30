package com.autamedica.android.presentation.videocall.components

import android.content.Intent
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.videocall.ClinicalSheetPanel
import java.util.Locale

/**
 * Frosted glass Ficha / Notas / SOAP panel floating over the lower portion of the live patient video.
 * Semantic accent: Magenta ([AutamedicaTokens.Colors.OtherOrdersVivid]) so Ficha/SOAP is clearly
 * distinct from Receita (sky), Atestado (green), Pedido (violet), and Guía (white).
 */
@Composable
fun ClinicalChartSoapGlassPanel(
    panel: ClinicalSheetPanel,
    clinicalContext: PatientClinicalContext?,
    fallbackMotivo: String?,
    patientName: String,
    isLoading: Boolean,
    consultationNotes: String,
    initialNotes: String?,
    isSavingNotes: Boolean,
    notesSaved: Boolean,
    soapData: SoapEvolutionData,
    isSavingSoap: Boolean,
    soapSaved: Boolean,
    soapError: String?,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
    onSoapDataChange: (SoapEvolutionData) -> Unit,
    onSaveSoapInCall: () -> Unit,
    onSelectTab: (ClinicalSheetPanel) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    countryCode: String? = null,
) {
    val activeTab = when (panel) {
        ClinicalSheetPanel.NOTAS -> ClinicalSheetPanel.NOTAS
        ClinicalSheetPanel.SOAP -> ClinicalSheetPanel.SOAP
        else -> ClinicalSheetPanel.RESUMEN
    }
    val motivo = clinicalContext?.chiefComplaint?.takeIf { it.isNotBlank() }
        ?: fallbackMotivo?.takeIf { it.isNotBlank() }
        ?: stringResource(R.string.videocall_guide_default_complaint)
    val accent = AutamedicaTokens.Colors.OtherOrdersVivid

    Surface(
        shape = AutamedicaTokens.Shapes.Sheet,
        color = AutamedicaTokens.VideoOverlay.GlassPanel,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
        modifier = modifier
            .fillMaxWidth()
            .floatingGlassShadow(
                shape = AutamedicaTokens.Shapes.Sheet,
                elevation = AutamedicaTokens.VideoOverlay.FloatingPanelShadowElevation,
            ),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
        ) {
            // Header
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
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = CircleShape,
                    color = accent,
                    modifier = Modifier.size(40.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Outlined.Assignment,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.OnSuccess,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                    }
                }
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = patientName.ifBlank { stringResource(R.string.videocall_hud_patient_fallback) },
                            color = AutamedicaTokens.VideoOverlay.OnScrim,
                            style = AutamedicaTokens.Typography.Section,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (isLoading) {
                            AuSpinner(
                                size = 14.dp,
                                strokeWidth = 2.dp,
                                color = AutamedicaTokens.Colors.BrandCeleste,
                            )
                        }
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = motivo,
                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                            style = AutamedicaTokens.Typography.Caption,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        clinicalContext?.ageYears?.takeIf { it > 0 }?.let { age ->
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = AutamedicaTokens.VideoOverlay.GlassCard,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.VideoOverlay.GlassBorder,
                                ),
                            ) {
                                Text(
                                    text = stringResource(R.string.videocall_hud_age_years, age),
                                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                                    style = AutamedicaTokens.Typography.Badge,
                                    modifier = Modifier.padding(
                                        horizontal = AutamedicaTokens.Spacing.Xs,
                                        vertical = 2.dp,
                                    ),
                                )
                            }
                        }
                    }
                }

                IconButton(
                    onClick = onClose,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.VideoOverlay.GlassControl),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.in_call_close),
                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }

            // Segmented Tabs: Resumen / Notas / SOAP
            ChartSoapTabs(
                activeTab = activeTab,
                accentColor = accent,
                onSelectTab = onSelectTab,
            )

            AuTabTransition(
                targetState = activeTab,
                orderOf = { tab ->
                    when (tab) {
                        ClinicalSheetPanel.RESUMEN -> 0
                        ClinicalSheetPanel.NOTAS -> 1
                        ClinicalSheetPanel.SOAP -> 2
                        else -> 0
                    }
                },
                label = "chartSoapTabTransition",
            ) { tab ->
                when (tab) {
                    ClinicalSheetPanel.RESUMEN -> FrostedChartResumenContent(
                        context = clinicalContext,
                        motivo = motivo,
                        accentColor = accent,
                    )
                    ClinicalSheetPanel.NOTAS -> FrostedNotesContent(
                        consultationNotes = consultationNotes,
                        initialNotes = initialNotes,
                        isSaving = isSavingNotes,
                        isSaved = notesSaved,
                        accentColor = accent,
                        countryCode = countryCode,
                        onNotesChange = onNotesChange,
                        onSaveNotes = onSaveNotes,
                    )
                    ClinicalSheetPanel.SOAP -> FrostedInlineSoapContent(
                        soapData = soapData,
                        isSaving = isSavingSoap,
                        isSaved = soapSaved,
                        errorMessage = soapError,
                        accentColor = accent,
                        onSoapDataChange = onSoapDataChange,
                        onSaveSoap = onSaveSoapInCall,
                    )
                    else -> Unit
                }
            }
        }
    }
}

@Composable
private fun ChartSoapTabs(
    activeTab: ClinicalSheetPanel,
    accentColor: Color,
    onSelectTab: (ClinicalSheetPanel) -> Unit,
) {
    val tabs = listOf(
        ClinicalSheetPanel.RESUMEN to stringResource(R.string.videocall_hud_tab_summary),
        ClinicalSheetPanel.NOTAS to stringResource(R.string.videocall_hud_tab_notes),
        ClinicalSheetPanel.SOAP to stringResource(R.string.videocall_hud_tab_soap),
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        tabs.forEach { (tab, label) ->
            val isSelected = activeTab == tab
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = if (isSelected) accentColor else AutamedicaTokens.VideoOverlay.GlassCard,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    if (isSelected) AutamedicaTokens.VideoOverlay.GlassBorderStrong else AutamedicaTokens.VideoOverlay.GlassBorder,
                ),
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(AutamedicaTokens.Shapes.Pill)
                    .semantics {
                        role = Role.Tab
                        selected = isSelected
                    }
                    .clickable { onSelectTab(tab) },
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text(
                        text = label,
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FrostedChartResumenContent(
    context: PatientClinicalContext?,
    motivo: String,
    accentColor: Color,
) {
    val defaultComplaint = stringResource(R.string.videocall_guide_default_complaint)
    val emptyPresentIllness = stringResource(R.string.videocall_hud_empty_present_illness)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        FrostedChartSection(
            title = stringResource(R.string.videocall_hud_section_present_illness),
            accent = AutamedicaTokens.Colors.BrandCeleste,
            icon = Icons.Outlined.MedicalServices,
        ) {
            val actualRelato = context?.presentIllness?.takeIf { it.isNotBlank() }
                ?: context?.chiefComplaint?.takeIf { it.isNotBlank() }
                ?: motivo.takeIf { it != defaultComplaint }
            Text(
                text = actualRelato ?: emptyPresentIllness,
                color = if (actualRelato == null) AutamedicaTokens.VideoOverlay.OnScrimMuted else AutamedicaTokens.VideoOverlay.OnScrim,
                style = AutamedicaTokens.Typography.Caption,
                fontStyle = if (actualRelato == null) FontStyle.Italic else FontStyle.Normal,
            )
        }

        FrostedChartSection(
            title = stringResource(R.string.videocall_hud_section_allergies),
            accent = AutamedicaTokens.VideoOverlay.AlertText,
            icon = Icons.Rounded.Warning,
        ) {
            val allergies = context?.allergies.orEmpty().filter { it.isNotBlank() }
            if (allergies.isEmpty()) {
                Text(
                    text = stringResource(R.string.videocall_hud_empty_allergies),
                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                    style = AutamedicaTokens.Typography.Caption,
                    fontStyle = FontStyle.Italic,
                )
            } else {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    allergies.forEach { allergy ->
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = AutamedicaTokens.VideoOverlay.AlertSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.AlertBorder,
                            ),
                        ) {
                            Text(
                                text = allergy,
                                color = AutamedicaTokens.VideoOverlay.AlertText,
                                style = AutamedicaTokens.Typography.Badge,
                                modifier = Modifier.padding(
                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                    vertical = AutamedicaTokens.Spacing.Xxs,
                                ),
                            )
                        }
                    }
                }
            }
        }

        FrostedChartSection(
            title = stringResource(R.string.videocall_hud_section_medications),
            accent = AutamedicaTokens.Colors.BrandCeleste,
            icon = Icons.Outlined.Medication,
        ) {
            val med = context?.medications?.takeIf { it.isNotBlank() }
            val fallback = if (context?.hasAnamnesis == true) {
                stringResource(R.string.videocall_hud_empty_medications)
            } else {
                stringResource(R.string.videocall_hud_empty_anamnesis)
            }
            Text(
                text = med ?: fallback,
                color = if (med != null) AutamedicaTokens.VideoOverlay.OnScrim else AutamedicaTokens.VideoOverlay.OnScrimMuted,
                style = AutamedicaTokens.Typography.Caption,
                fontStyle = if (med != null) FontStyle.Normal else FontStyle.Italic,
            )
        }

        FrostedChartSection(
            title = stringResource(R.string.videocall_hud_section_pathological),
            accent = accentColor,
            icon = Icons.Outlined.MedicalServices,
        ) {
            val pathologicalItems = remember(context?.pathologicalHistory, context?.chronicDiseases) {
                (context?.pathologicalHistory.orEmpty() + context?.chronicDiseases.orEmpty())
                    .map { it.trim() }
                    .filter { it.isNotBlank() }
                    .distinct()
            }
            FrostedHistoryChips(items = pathologicalItems)
        }

        FrostedChartSection(
            title = stringResource(R.string.videocall_hud_section_physiological),
            accent = accentColor,
            icon = Icons.Outlined.MedicalServices,
        ) {
            FrostedHistoryChips(items = context?.physiologicalHistory.orEmpty())
        }

        FrostedChartSection(
            title = stringResource(R.string.videocall_hud_section_family),
            accent = accentColor,
            icon = Icons.Outlined.MedicalServices,
        ) {
            FrostedHistoryChips(items = context?.familyHistory.orEmpty())
        }
    }
}

@Composable
private fun FrostedNotesContent(
    consultationNotes: String,
    initialNotes: String?,
    isSaving: Boolean,
    isSaved: Boolean,
    accentColor: Color,
    countryCode: String?,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        if (!initialNotes.isNullOrBlank()) {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.VideoOverlay.GlassCard,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.VideoOverlay.GlassBorder,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm)) {
                    Text(
                        text = stringResource(R.string.videocall_reason_reported),
                        color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                        style = AutamedicaTokens.Typography.Badge,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = initialNotes,
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                        style = AutamedicaTokens.Typography.Caption,
                    )
                }
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            val dictation = rememberLiveDictation(
                countryCode = countryCode,
                onFinalText = { finalText ->
                    onNotesChange(
                        consultationNotes.let { if (it.isBlank()) finalText else "$it $finalText" },
                    )
                },
            )
            IconButton(
                onClick = dictation.toggle,
                modifier = Modifier
                    .size(AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(CircleShape)
                    .background(
                        when (dictation.state.value) {
                            DictationState.LISTENING -> AutamedicaTokens.Colors.Danger
                            DictationState.UNAVAILABLE -> AutamedicaTokens.VideoOverlay.GlassControl
                            DictationState.IDLE -> accentColor
                        },
                    ),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Mic,
                    contentDescription = stringResource(
                        if (dictation.state.value == DictationState.LISTENING) {
                            R.string.videocall_hud_dictation_stop_cd
                        } else {
                            R.string.videocall_hud_dictation_start_cd
                        },
                    ),
                    tint = AutamedicaTokens.VideoOverlay.OnScrim,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(
                        if (dictation.state.value == DictationState.LISTENING) {
                            R.string.videocall_hud_dictation_listening
                        } else {
                            R.string.videocall_hud_dictation_live_title
                        },
                    ),
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = when (dictation.state.value) {
                        DictationState.UNAVAILABLE -> stringResource(R.string.videocall_hud_dictation_unavailable)
                        DictationState.LISTENING -> dictation.liveText.value.ifBlank {
                            stringResource(R.string.videocall_hud_dictation_speak_hint)
                        }
                        DictationState.IDLE -> stringResource(R.string.videocall_clinical_notes_subtitle)
                    },
                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                    style = AutamedicaTokens.Typography.Badge,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        OutlinedTextField(
            value = consultationNotes,
            onValueChange = onNotesChange,
            modifier = Modifier
                .fillMaxWidth()
                .height(120.dp),
            placeholder = {
                Text(
                    text = stringResource(R.string.videocall_notes_input_placeholder),
                    style = AutamedicaTokens.Typography.Caption,
                )
            },
            colors = frostedTextFieldColors(accentColor),
            shape = AutamedicaTokens.Shapes.Card,
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(
                    if (isSaved) R.string.videocall_saved_in_record else R.string.videocall_encrypted_record,
                ),
                color = if (isSaved) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.VideoOverlay.OnScrimMuted,
                style = AutamedicaTokens.Typography.Badge,
            )
            Button(
                onClick = onSaveNotes,
                enabled = !isSaving && consultationNotes.isNotBlank(),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = accentColor,
                    contentColor = AutamedicaTokens.Colors.OnSuccess,
                ),
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                if (isSaving) {
                    AuSpinner(size = 18.dp, color = AutamedicaTokens.Colors.OnSuccess, strokeWidth = 2.dp)
                } else {
                    Text(
                        text = stringResource(R.string.videocall_save_evolution),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FrostedInlineSoapContent(
    soapData: SoapEvolutionData,
    isSaving: Boolean,
    isSaved: Boolean,
    errorMessage: String?,
    accentColor: Color,
    onSoapDataChange: (SoapEvolutionData) -> Unit,
    onSaveSoap: () -> Unit,
) {
    val activeLocale = LocalConfiguration.current.locales.get(0) ?: Locale.getDefault()
    val commonDiagnoses = remember(activeLocale) { localizedCommonCie10Diagnoses(activeLocale).take(6) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        if (!errorMessage.isNullOrBlank()) {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.VideoOverlay.AlertSurface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.VideoOverlay.AlertBorder,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { liveRegion = LiveRegionMode.Assertive },
            ) {
                Text(
                    text = errorMessage,
                    color = AutamedicaTokens.VideoOverlay.AlertText,
                    style = AutamedicaTokens.Typography.Caption,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                )
            }
        }

        OutlinedTextField(
            value = soapData.subjective,
            onValueChange = { onSoapDataChange(soapData.copy(subjective = it)) },
            label = { Text(stringResource(R.string.videocall_soap_s_title)) },
            placeholder = { Text(stringResource(R.string.videocall_soap_s_placeholder)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 3,
            enabled = !isSaving,
            colors = frostedTextFieldColors(accentColor),
            shape = AutamedicaTokens.Shapes.Card,
        )

        OutlinedTextField(
            value = soapData.objective,
            onValueChange = { onSoapDataChange(soapData.copy(objective = it)) },
            label = { Text(stringResource(R.string.videocall_soap_o_title)) },
            placeholder = { Text(stringResource(R.string.videocall_soap_o_placeholder)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 3,
            enabled = !isSaving,
            colors = frostedTextFieldColors(accentColor),
            shape = AutamedicaTokens.Shapes.Card,
        )

        OutlinedTextField(
            value = soapData.assessment,
            onValueChange = { onSoapDataChange(soapData.copy(assessment = it)) },
            label = { Text(stringResource(R.string.videocall_soap_a_title)) },
            placeholder = { Text(stringResource(R.string.videocall_soap_a_placeholder)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 3,
            enabled = !isSaving,
            colors = frostedTextFieldColors(accentColor),
            shape = AutamedicaTokens.Shapes.Card,
        )

        Text(
            text = stringResource(R.string.videocall_soap_cie10_label),
            style = AutamedicaTokens.Typography.Badge,
            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            commonDiagnoses.forEach { diag ->
                val isSelected = soapData.cie10Code.equals(diag.code, ignoreCase = true)
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = if (isSelected) accentColor else AutamedicaTokens.VideoOverlay.GlassCard,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        if (isSelected) AutamedicaTokens.VideoOverlay.GlassBorderStrong else AutamedicaTokens.VideoOverlay.GlassBorder,
                    ),
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .clickable(enabled = !isSaving) {
                            onSoapDataChange(
                                soapData.copy(
                                    cie10Code = diag.code,
                                    cie10Description = diag.description,
                                ),
                            )
                        },
                ) {
                    Text(
                        text = "${diag.code} · ${diag.description}",
                        style = AutamedicaTokens.Typography.Badge,
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Sm,
                            vertical = AutamedicaTokens.Spacing.Xs,
                        ),
                    )
                }
            }
        }

        OutlinedTextField(
            value = soapData.plan,
            onValueChange = { onSoapDataChange(soapData.copy(plan = it)) },
            label = { Text(stringResource(R.string.videocall_soap_p_title)) },
            placeholder = { Text(stringResource(R.string.videocall_soap_p_placeholder)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 3,
            enabled = !isSaving,
            colors = frostedTextFieldColors(accentColor),
            shape = AutamedicaTokens.Shapes.Card,
        )

        Button(
            onClick = onSaveSoap,
            enabled = !isSaving,
            shape = AutamedicaTokens.Shapes.Pill,
            colors = ButtonDefaults.buttonColors(
                containerColor = accentColor,
                contentColor = AutamedicaTokens.Colors.OnSuccess,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .minimumInteractiveComponentSize()
                .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
        ) {
            if (isSaving) {
                AuSpinner(size = 18.dp, color = AutamedicaTokens.Colors.OnSuccess, strokeWidth = 2.dp)
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.videocall_soap_saving),
                    style = AutamedicaTokens.Typography.LabelButton,
                )
            } else if (isSaved) {
                Icon(
                    imageVector = Icons.Rounded.Check,
                    contentDescription = null,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.videocall_soap_saved),
                    style = AutamedicaTokens.Typography.LabelButton,
                )
            } else {
                Text(
                    text = stringResource(R.string.videocall_save_evolution),
                    style = AutamedicaTokens.Typography.LabelButton,
                )
            }
        }
    }
}

@Composable
private fun FrostedChartSection(
    title: String,
    accent: Color,
    icon: ImageVector,
    content: @Composable () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = accent,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text = title,
                color = accent,
                style = AutamedicaTokens.Typography.Badge,
            )
        }
        content()
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FrostedHistoryChips(items: List<String>) {
    val filtered = items.filter { it.isNotBlank() }
    if (filtered.isEmpty()) {
        Text(
            text = stringResource(R.string.videocall_hud_empty_history),
            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
            style = AutamedicaTokens.Typography.Caption,
            fontStyle = FontStyle.Italic,
        )
        return
    }
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        filtered.forEach { item ->
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.VideoOverlay.GlassCard,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.VideoOverlay.GlassBorder,
                ),
            ) {
                Text(
                    text = item,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                    style = AutamedicaTokens.Typography.Badge,
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                )
            }
        }
    }
}

private enum class DictationState { IDLE, LISTENING, UNAVAILABLE }

private class LiveDictationHandler(
    val state: androidx.compose.runtime.MutableState<DictationState>,
    val liveText: androidx.compose.runtime.MutableState<String>,
    val onToggle: () -> Unit,
) {
    val toggle: () -> Unit get() = onToggle
}

@Composable
private fun rememberLiveDictation(
    countryCode: String? = null,
    onFinalText: (String) -> Unit,
): LiveDictationHandler {
    val context = LocalContext.current
    val state = remember { mutableStateOf(DictationState.IDLE) }
    val liveText = remember { mutableStateOf("") }

    val recognizer = remember {
        runCatching { SpeechRecognizer.createSpeechRecognizer(context) }.getOrNull()
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { recognizer?.destroy() }
        }
    }

    val recognitionListener = remember(state, liveText) {
        object : RecognitionListener {
            override fun onReadyForSpeech(params: android.os.Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: android.os.Bundle?) {
                val partials = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = partials?.lastOrNull()?.takeIf { it.isNotBlank() }
                if (text != null) liveText.value = text
            }
            override fun onEvent(eventType: Int, params: android.os.Bundle?) {}
            override fun onResults(results: android.os.Bundle?) {
                val finals = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = finals?.firstOrNull()?.takeIf { it.isNotBlank() }
                state.value = DictationState.IDLE
                liveText.value = ""
                if (text != null) onFinalText(text)
            }
            override fun onError(error: Int) {
                state.value = if (error in unavailableCodes) DictationState.UNAVAILABLE else DictationState.IDLE
                liveText.value = ""
            }
        }
    }

    DisposableEffect(recognizer, recognitionListener) {
        recognizer?.setRecognitionListener(recognitionListener)
        onDispose {
            runCatching { recognizer?.setRecognitionListener(null) }
        }
    }

    fun toggle() {
        when (state.value) {
            DictationState.LISTENING -> {
                runCatching { recognizer?.stopListening() }
                state.value = DictationState.IDLE
            }
            DictationState.UNAVAILABLE -> state.value = DictationState.IDLE
            DictationState.IDLE -> {
                if (recognizer == null) {
                    state.value = DictationState.UNAVAILABLE
                    return
                }
                val speechLanguage = when {
                    countryCode.equals("BR", ignoreCase = true) -> "pt-BR"
                    countryCode.equals("AR", ignoreCase = true) -> "es-AR"
                    Locale.getDefault().language.equals("pt", ignoreCase = true) -> "pt-BR"
                    else -> "es-AR"
                }
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, speechLanguage)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                }
                runCatching {
                    recognizer.startListening(intent)
                    state.value = DictationState.LISTENING
                    liveText.value = ""
                }.onFailure {
                    state.value = DictationState.UNAVAILABLE
                }
            }
        }
    }

    return remember(state, recognizer) {
        LiveDictationHandler(
            state = state,
            liveText = liveText,
            onToggle = { toggle() },
        )
    }
}

private val unavailableCodes = setOf(
    SpeechRecognizer.ERROR_AUDIO,
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS,
    SpeechRecognizer.ERROR_NETWORK,
    SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY,
    SpeechRecognizer.ERROR_SERVER,
)
