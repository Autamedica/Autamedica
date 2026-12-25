package com.autamedica.android.presentation.videocall.components

import android.content.Intent
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.domain.model.CallClinicalGuidance
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.videocall.ClinicalSheetPanel
import java.util.Locale

// Translucent Clinical Glassmorphism palette
private val HudBg = Color(0xB80F172A)
private val HudBorder = Color(0x4DE0F2FE)
private val HudAccent = Color(0xFF38BDF8)
private val HudTeal = Color(0xFF0369A1)
private val HudAmber = Color(0xFF009CD8)
private val HudAmberText = Color(0xFFE0F2FE)
private val HudDanger = Color(0xFFEF4444)
private val HudSlate = Color(0xFFCBD5E1)
private val HudSlateLight = Color(0xFFF1F5F9)
private val HudChipBg = Color(0x22FFFFFF)
private val HudChipBorder = Color(0x38E0F2FE)
private val HudSurfaceAlt = Color(0x8C1E293B)

/** Banda inferior reservada para el dock de controles (colgar siempre accesible). */
private val ReservedDockDp = 160.dp

/**
 * HUD clínico del médico durante la call.
 *
 * - [ClinicalSheetPanel.GUIDANCE]: reposo compacto (DoctorClinicalGuidePanel canónico,
 *   0 taps). El chevron sube al detent.
 * - RESUMEN / PREGUNTAS / NOTAS: sheet NO modal con pestañas que morfea desde el reposo
 *   y deja el video visible arriba. Drag del header: abajo→detent medio (44%), más→colapsa
 *   al reposo; arriba→detent completo (85%).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ClinicalHudLayer(
    panel: ClinicalSheetPanel,
    guidance: CallClinicalGuidance,
    clinicalContext: PatientClinicalContext?,
    fallbackMotivo: String?,
    patientName: String,
    hasPatient: Boolean,
    isLoading: Boolean,
    consultationNotes: String,
    initialNotes: String?,
    isSavingNotes: Boolean,
    notesSaved: Boolean,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
    onRequestPanelChange: (ClinicalSheetPanel) -> Unit,
    modifier: Modifier = Modifier,
    onOpenSoap: (() -> Unit)? = null,
    onEmitPrescription: (() -> Unit)? = null,
    onEmitCertificate: (() -> Unit)? = null,
    patientQuickFacts: List<String> = emptyList(),
    countryCode: String? = null,
) {
    val isSheet = panel != ClinicalSheetPanel.GUIDANCE
    val sheetFullH = (LocalConfiguration.current.screenHeightDp.dp - ReservedDockDp)
    val sheetMidH = (LocalConfiguration.current.screenHeightDp * 0.44f).dp
    val density = LocalDensity.current
    val midOffsetPx = with(density) { (sheetFullH - sheetMidH).toPx() }

    var anchorFull by remember { mutableStateOf(true) }
    var dragAccumPx by remember { mutableFloatStateOf(0f) }

    val baseOffsetPx by animateFloatAsState(
        targetValue = if (anchorFull) 0f else midOffsetPx,
        animationSpec = spring(stiffness = 500f),
        label = "clinicalSheetBase",
    )
    val visualOffsetPx = baseOffsetPx + dragAccumPx

    // Al abrir el sheet (desde reposo) arranca en detent medio.
    LaunchedEffect(isSheet) {
        if (isSheet) anchorFull = false
    }

    fun settle() {
        val total = baseOffsetPx + dragAccumPx
        dragAccumPx = 0f
        when {
            // Jalado muy abajo desde el detent medio: colapsa al reposo.
            !anchorFull && total > midOffsetPx + midOffsetPx * 0.55f -> {
                anchorFull = false
                onRequestPanelChange(ClinicalSheetPanel.GUIDANCE)
            }
            !anchorFull && total < midOffsetPx * 0.25f -> anchorFull = true
            anchorFull && total > midOffsetPx * 0.55f -> anchorFull = false
        }
    }

    // El drag vive SOLO en el header: el contenido (scroll/pestañas/notas) mantiene
    // sus gestos propios sin conflicto.
    val headerDragModifier = Modifier.pointerInput(isSheet) {
        if (!isSheet) return@pointerInput
        detectVerticalDragGestures(
            onVerticalDrag = { _, dragAmount ->
                dragAccumPx = (dragAccumPx + dragAmount)
                    .coerceIn(-midOffsetPx, midOffsetPx * 2f)
            },
            onDragEnd = { settle() },
            onDragCancel = { dragAccumPx = 0f },
        )
    }

    val motivo = guidance.chiefComplaint?.takeIf { it.isNotBlank() }
        ?: fallbackMotivo?.takeIf { it.isNotBlank() }
        ?: stringResource(R.string.videocall_guide_default_complaint)

    Box(modifier = modifier.fillMaxWidth()) {
        AnimatedVisibility(
            visible = !isSheet,
            enter = fadeIn(),
            exit = fadeOut() + slideOutVertically { it / 3 },
            modifier = Modifier.fillMaxWidth(),
        ) {
            DoctorClinicalGuidePanel(
                guidance = guidance,
                onOpenFicha = { onRequestPanelChange(ClinicalSheetPanel.RESUMEN) },
                patientName = patientName,
                patientDetail = consultationNotes.takeIf { it.isNotBlank() } ?: clinicalContext?.presentIllness.orEmpty(),
                patientQuickFacts = patientQuickFacts,
                countryCode = countryCode,
                onEmitPrescription = onEmitPrescription,
                onEmitCertificate = onEmitCertificate,
                onOpenNotes = { onRequestPanelChange(ClinicalSheetPanel.NOTAS) },
            )
        }

        AnimatedVisibility(
            visible = isSheet,
            enter = fadeIn() + slideInVertically { it / 3 },
            exit = fadeOut(),
            modifier = Modifier.fillMaxWidth(),
        ) {
            SheetSurface(
                panel = panel,
                guidance = guidance,
                clinicalContext = clinicalContext,
                motivo = motivo,
                patientName = patientName,
                hasPatient = hasPatient,
                isLoading = isLoading,
                consultationNotes = consultationNotes,
                initialNotes = initialNotes,
                isSavingNotes = isSavingNotes,
                notesSaved = notesSaved,
                onNotesChange = onNotesChange,
                onSaveNotes = onSaveNotes,
                onRequestPanelChange = onRequestPanelChange,
                anchorFull = anchorFull,
                onExpand = { anchorFull = true },
                onCollapse = {
                    if (anchorFull) anchorFull = false else onRequestPanelChange(ClinicalSheetPanel.GUIDANCE)
                },
                onClose = { onRequestPanelChange(ClinicalSheetPanel.GUIDANCE) },
                onOpenSoap = onOpenSoap,
                onEmitPrescription = {
                    onRequestPanelChange(ClinicalSheetPanel.GUIDANCE)
                    onEmitPrescription?.invoke()
                },
                onEmitCertificate = {
                    onRequestPanelChange(ClinicalSheetPanel.GUIDANCE)
                    onEmitCertificate?.invoke()
                },
                countryCode = countryCode,
                headerDragModifier = headerDragModifier,
                modifier = Modifier
                    .graphicsLayer { translationY = visualOffsetPx }
                    .height(if (isSheet) sheetFullH else 0.dp),
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SheetSurface(
    panel: ClinicalSheetPanel,
    guidance: CallClinicalGuidance,
    clinicalContext: PatientClinicalContext?,
    motivo: String,
    patientName: String,
    hasPatient: Boolean,
    isLoading: Boolean,
    consultationNotes: String,
    initialNotes: String?,
    isSavingNotes: Boolean,
    notesSaved: Boolean,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
    onRequestPanelChange: (ClinicalSheetPanel) -> Unit,
    anchorFull: Boolean,
    onExpand: () -> Unit,
    onCollapse: () -> Unit,
    onClose: () -> Unit,
    onOpenSoap: (() -> Unit)?,
    onEmitPrescription: () -> Unit,
    onEmitCertificate: () -> Unit,
    countryCode: String?,
    headerDragModifier: Modifier,
    modifier: Modifier = Modifier,
) {
    val isBrazil = countryCode.equals("BR", ignoreCase = true)
    val prescriptionLabel = if (isBrazil) {
        stringResource(R.string.videocall_guide_action_prescription_br)
    } else {
        stringResource(R.string.videocall_guide_action_prescription)
    }
    val certificateLabel = if (isBrazil) {
        stringResource(R.string.videocall_guide_action_certificate_br)
    } else {
        stringResource(R.string.videocall_guide_action_certificate_ar)
    }
    Surface(
        shape = RoundedCornerShape(topStart = AutamedicaTokens.Radius.Sheet, topEnd = AutamedicaTokens.Radius.Sheet),
        color = HudBg,
        border = BorderStroke(1.dp, HudBorder),
        shadowElevation = 20.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth().imePadding()) {
            val panelScroll = remember(panel) { ScrollState(0) }
            LaunchedEffect(panelScroll.value, panelScroll.maxValue, anchorFull) {
                if (!anchorFull && panelScroll.maxValue > 0 &&
                    panelScroll.value >= panelScroll.maxValue - 2
                ) {
                    onExpand()
                }
            }
            SheetHeader(
                patientName = patientName,
                motivo = motivo,
                clinicalContext = clinicalContext,
                isLoading = isLoading,
                anchorFull = anchorFull,
                onExpand = onExpand,
                onCollapse = onCollapse,
                onClose = onClose,
                dragModifier = headerDragModifier,
            )

            SheetTabs(
                panel = panel,
                onSelectTab = onRequestPanelChange,
            )

            // Pinned 1-Tap Clinical Action Bar always visible below tabs (no scrolling needed)
            Box(modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs)) {
                SheetActionsRow(
                    onEmitPrescription = onEmitPrescription,
                    onEmitCertificate = onEmitCertificate,
                    prescriptionLabel = prescriptionLabel,
                    certificateLabel = certificateLabel,
                    onOpenNotes = if (panel != ClinicalSheetPanel.NOTAS) {
                        { onRequestPanelChange(ClinicalSheetPanel.NOTAS) }
                    } else null,
                )
            }

            when (panel) {
                ClinicalSheetPanel.RESUMEN -> SheetResumen(
                    context = clinicalContext,
                    motivo = motivo,
                    scrollState = panelScroll,
                    onEmitPrescription = onEmitPrescription,
                    onEmitCertificate = onEmitCertificate,
                    prescriptionLabel = prescriptionLabel,
                    certificateLabel = certificateLabel,
                )
                ClinicalSheetPanel.PREGUNTAS -> SheetPreguntas(
                    guidance = guidance,
                    scrollState = panelScroll,
                    onEmitPrescription = onEmitPrescription,
                    onEmitCertificate = onEmitCertificate,
                    prescriptionLabel = prescriptionLabel,
                    certificateLabel = certificateLabel,
                )
                ClinicalSheetPanel.NOTAS -> SheetNotas(
                    consultationNotes = consultationNotes,
                    initialNotes = initialNotes,
                    isSaving = isSavingNotes,
                    isSaved = notesSaved,
                    onNotesChange = onNotesChange,
                    onSaveNotes = onSaveNotes,
                    onOpenSoap = onOpenSoap,
                    onClose = onClose,
                    countryCode = countryCode,
                )
                ClinicalSheetPanel.GUIDANCE -> Unit
            }
        }
    }
}

@Composable
private fun SheetHeader(
    patientName: String,
    motivo: String,
    clinicalContext: PatientClinicalContext?,
    isLoading: Boolean,
    anchorFull: Boolean,
    onExpand: () -> Unit,
    onCollapse: () -> Unit,
    onClose: () -> Unit,
    dragModifier: Modifier = Modifier,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(dragModifier)
            .padding(start = AutamedicaTokens.Spacing.Md, top = AutamedicaTokens.Spacing.Sm, end = AutamedicaTokens.Spacing.Xs, bottom = AutamedicaTokens.Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.videocall_hud_consultation_guide_title),
                    color = HudAccent,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.sp,
                )
                if (isLoading) {
                    CircularProgressIndicator(modifier = Modifier.size(10.dp), strokeWidth = 1.5.dp, color = HudAccent)
                }
            }
            Text(
                text = patientName.ifBlank { stringResource(R.string.videocall_hud_patient_fallback) },
                color = Color.White,
                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = motivo,
                    color = HudSlateLight,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                clinicalContext?.ageYears?.let { age ->
                    HudChip(text = stringResource(R.string.videocall_hud_age_years, age), borderColor = HudBorder)
                }
                clinicalContext?.anamnesisCompletion?.takeIf { it > 0 }?.let { pct ->
                    HudChip(
                        text = stringResource(R.string.videocall_hud_anamnesis_pct, pct),
                        borderColor = HudAccent.copy(alpha = 0.6f),
                        textColor = HudAccent,
                    )
                }
            }
        }

        IconButton(onClick = if (anchorFull) onCollapse else onExpand) {
            Icon(
                imageVector = if (anchorFull) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowUp,
                contentDescription = stringResource(
                    if (anchorFull) R.string.videocall_hud_collapse_cd else R.string.videocall_hud_expand_cd,
                ),
                tint = HudSlate,
            )
        }
        IconButton(onClick = onClose) {
            Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = stringResource(R.string.videocall_hud_back_to_compact_cd),
                tint = HudSlate,
            )
        }
    }
}

@Composable
private fun SheetTabs(
    panel: ClinicalSheetPanel,
    onSelectTab: (ClinicalSheetPanel) -> Unit,
) {
    val tabs = listOf(
        ClinicalSheetPanel.RESUMEN to stringResource(R.string.videocall_hud_tab_summary),
        ClinicalSheetPanel.PREGUNTAS to stringResource(R.string.videocall_hud_tab_questions),
        ClinicalSheetPanel.NOTAS to stringResource(R.string.videocall_hud_tab_notes),
    )
    Row(modifier = Modifier.fillMaxWidth()) {
        tabs.forEach { (tab, label) ->
            val selected = panel == tab
            Column(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(topStart = AutamedicaTokens.Radius.Md, topEnd = AutamedicaTokens.Radius.Md))
                    .background(if (selected) HudChipBg else Color.Transparent)
                    .clickable { onSelectTab(tab) }
                    .padding(vertical = AutamedicaTokens.Spacing.Xs),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = label,
                    color = if (selected) Color.White else HudSlate,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                )
                Spacer(modifier = Modifier.height(3.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth(0.45f)
                        .height(2.dp)
                        .clip(CircleShape)
                        .background(if (selected) HudAccent else Color.Transparent),
                )
            }
        }
    }
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(HudChipBorder),
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SheetResumen(
    context: PatientClinicalContext?,
    motivo: String,
    scrollState: ScrollState,
    onEmitPrescription: () -> Unit,
    onEmitCertificate: () -> Unit,
    prescriptionLabel: String,
    certificateLabel: String,
) {
    val defaultComplaint = stringResource(R.string.videocall_guide_default_complaint)
    val emptyPresentIllness = stringResource(R.string.videocall_hud_empty_present_illness)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(scrollState)
            .padding(horizontal = AutamedicaTokens.Spacing.Md)
            .padding(bottom = AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        SheetSection(
            title = stringResource(R.string.videocall_hud_section_present_illness),
            accent = HudAccent,
            icon = Icons.Outlined.MedicalServices,
        ) {
            val actualRelato = context?.presentIllness?.takeIf { it.isNotBlank() }
                ?: context?.chiefComplaint?.takeIf { it.isNotBlank() }
                ?: motivo.takeIf { it != defaultComplaint }
            Text(
                text = actualRelato ?: emptyPresentIllness,
                color = if (actualRelato == null) HudSlate else Color.White,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                fontStyle = if (actualRelato == null) FontStyle.Italic else FontStyle.Normal,
            )
        }

        SheetSection(
            title = stringResource(R.string.videocall_hud_section_physiological),
            accent = HudTeal,
            icon = Icons.Outlined.MedicalServices,
        ) {
            SheetListChips(items = context?.physiologicalHistory.orEmpty())
        }

        SheetSection(
            title = stringResource(R.string.videocall_hud_section_pathological),
            accent = HudTeal,
            icon = Icons.Outlined.MedicalServices,
        ) {
            SheetListChips(items = context?.pathologicalHistory.orEmpty())
        }

        SheetSection(
            title = stringResource(R.string.videocall_hud_section_family),
            accent = HudTeal,
            icon = Icons.Outlined.MedicalServices,
        ) {
            SheetListChips(items = context?.familyHistory.orEmpty())
        }

        SheetSection(
            title = stringResource(R.string.videocall_hud_section_medications),
            accent = HudAccent,
            icon = Icons.Outlined.Medication,
        ) {
            val med = context?.medications?.takeIf { it.isNotBlank() }
            val medFallback = if (context?.hasAnamnesis == true) {
                stringResource(R.string.videocall_hud_empty_medications)
            } else {
                stringResource(R.string.videocall_hud_empty_anamnesis)
            }
            Text(
                text = med ?: medFallback,
                color = if (med != null) Color.White else HudSlate,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                fontStyle = if (med != null) FontStyle.Normal else FontStyle.Italic,
            )
        }

        SheetSection(
            title = stringResource(R.string.videocall_hud_section_allergies),
            accent = HudDanger,
            icon = Icons.Rounded.Warning,
        ) {
            val allergies = context?.allergies.orEmpty().filter { it.isNotBlank() }
            if (allergies.isEmpty()) {
                Text(
                    text = stringResource(R.string.videocall_hud_empty_allergies),
                    color = HudSlate,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontStyle = FontStyle.Italic,
                )
            } else {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    allergies.forEach { allergy ->
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                            color = HudDanger.copy(alpha = 0.14f),
                            border = BorderStroke(1.dp, HudDanger.copy(alpha = 0.55f)),
                        ) {
                            Text(
                                text = allergy,
                                color = Color(0xFFFCA5A5),
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                            )
                        }
                    }
                }
            }
        }

        SheetActionsRow(
            onEmitPrescription = onEmitPrescription,
            onEmitCertificate = onEmitCertificate,
            prescriptionLabel = prescriptionLabel,
            certificateLabel = certificateLabel,
        )
    }
}

@Composable
private fun SheetPreguntas(
    guidance: CallClinicalGuidance,
    scrollState: ScrollState,
    onEmitPrescription: () -> Unit,
    onEmitCertificate: () -> Unit,
    prescriptionLabel: String,
    certificateLabel: String,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(scrollState)
            .padding(horizontal = AutamedicaTokens.Spacing.Md)
            .padding(bottom = AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        if (guidance.suggestedQuestions.isEmpty()) {
            Text(
                text = stringResource(R.string.videocall_hud_empty_questions),
                color = HudSlate,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                fontStyle = FontStyle.Italic,
            )
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                guidance.suggestedQuestions.forEach { q ->
                    val accent = when (q.priority) {
                        "critical" -> HudDanger
                        "high" -> HudAmber
                        else -> HudAccent
                    }
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = HudChipBg,
                        border = BorderStroke(1.dp, HudChipBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Box(
                                modifier = Modifier
                                    .padding(top = AutamedicaTokens.Spacing.Xxs)
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(accent),
                            )
                            Text(
                                text = q.question,
                                color = HudSlateLight,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }

        SheetActionsRow(
            onEmitPrescription = onEmitPrescription,
            onEmitCertificate = onEmitCertificate,
            prescriptionLabel = prescriptionLabel,
            certificateLabel = certificateLabel,
        )
    }
}

@Composable
private fun SheetActionsRow(
    onEmitPrescription: () -> Unit,
    onEmitCertificate: () -> Unit,
    prescriptionLabel: String,
    certificateLabel: String,
    onOpenNotes: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        Button(
            onClick = onEmitPrescription,
            modifier = Modifier.weight(1f),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
            colors = ButtonDefaults.buttonColors(
                containerColor = Color(0xFF0284C7),
                contentColor = Color.White,
            ),
        ) {
            Icon(Icons.Outlined.Medication, contentDescription = null, modifier = Modifier.size(15.dp))
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
            Text(prescriptionLabel, fontSize = AutamedicaTokens.Typography.Caption.fontSize, fontWeight = FontWeight.Bold)
        }
        OutlinedButton(
            onClick = onEmitCertificate,
            modifier = Modifier.weight(1f),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
            border = BorderStroke(1.dp, HudBorder),
        ) {
            Icon(Icons.Outlined.Description, contentDescription = null, modifier = Modifier.size(15.dp))
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
            Text(certificateLabel, fontSize = AutamedicaTokens.Typography.Caption.fontSize, fontWeight = FontWeight.SemiBold)
        }
        if (onOpenNotes != null) {
            OutlinedButton(
                onClick = onOpenNotes,
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFCCFBF1)),
                border = BorderStroke(1.dp, Color(0x662DD4BF)),
            ) {
                Icon(Icons.Rounded.Mic, contentDescription = null, modifier = Modifier.size(15.dp))
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Text(
                    text = stringResource(R.string.videocall_guide_action_dictate_short),
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun SheetNotas(
    consultationNotes: String,
    initialNotes: String?,
    isSaving: Boolean,
    isSaved: Boolean,
    onNotesChange: (String) -> Unit,
    onSaveNotes: () -> Unit,
    onOpenSoap: (() -> Unit)?,
    onClose: () -> Unit,
    countryCode: String? = null,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = AutamedicaTokens.Spacing.Md)
            .padding(bottom = AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        if (!initialNotes.isNullOrBlank()) {
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                color = HudSurfaceAlt,
                border = BorderStroke(1.dp, HudBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm)) {
                    Text(
                        text = stringResource(R.string.videocall_reason_reported),
                        color = HudSlate,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.sp,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = initialNotes,
                        color = HudSlateLight,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                    )
                }
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            val dictation = rememberLiveDictation(
                countryCode = countryCode,
                onFinalText = { final ->
                    onNotesChange(
                        consultationNotes.let { if (it.isBlank()) final else "$it $final" },
                    )
                },
            )
            IconButton(
                onClick = dictation.toggle,
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(
                        when (dictation.state.value) {
                            DictationState.LISTENING -> HudDanger.copy(alpha = 0.85f)
                            DictationState.UNAVAILABLE -> HudSurfaceAlt
                            DictationState.IDLE -> HudChipBg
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
                    tint = when (dictation.state.value) {
                        DictationState.LISTENING -> Color.White
                        DictationState.UNAVAILABLE -> HudSlate
                        DictationState.IDLE -> Color.White
                    },
                    modifier = Modifier.size(20.dp),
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
                    color = if (dictation.state.value == DictationState.LISTENING) Color.White else HudSlateLight,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.SemiBold,
                )
                when (dictation.state.value) {
                    DictationState.UNAVAILABLE -> Text(
                        text = stringResource(R.string.videocall_hud_dictation_unavailable),
                        color = HudAmberText,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    )
                    DictationState.LISTENING -> Text(
                        text = dictation.liveText.value.ifBlank {
                            stringResource(R.string.videocall_hud_dictation_speak_hint)
                        },
                        color = HudSlate,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    DictationState.IDLE -> Text(
                        text = "${stringResource(R.string.videocall_clinical_notes_title)} • ${stringResource(R.string.videocall_clinical_notes_subtitle)}",
                        color = HudSlate,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    )
                }
            }
        }

        OutlinedTextField(
            value = consultationNotes,
            onValueChange = onNotesChange,
            modifier = Modifier
                .fillMaxWidth()
                .height(160.dp),
            placeholder = {
                Text(
                    text = stringResource(R.string.videocall_notes_input_placeholder),
                    color = HudSlate,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                )
            },
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = Color.White,
                unfocusedTextColor = Color.White,
                focusedContainerColor = HudSurfaceAlt,
                unfocusedContainerColor = HudSurfaceAlt,
                focusedBorderColor = HudAccent,
                unfocusedBorderColor = HudBorder,
            ),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                if (isSaved) {
                    Text(stringResource(R.string.videocall_saved_in_record), color = Color(0xFF22C55E), fontSize = AutamedicaTokens.Typography.Badge.fontSize, fontWeight = FontWeight.Medium)
                } else {
                    Text(stringResource(R.string.videocall_encrypted_record), color = HudSlate, fontSize = AutamedicaTokens.Typography.Badge.fontSize)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs), verticalAlignment = Alignment.CenterVertically) {
                if (onOpenSoap != null) {
                    OutlinedButton(
                        onClick = onOpenSoap,
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        border = BorderStroke(1.dp, HudAccent),
                    ) {
                        Text("SOAP", color = HudAccent, fontSize = AutamedicaTokens.Typography.Caption.fontSize, fontWeight = FontWeight.SemiBold)
                    }
                }
                Button(
                    onClick = onSaveNotes,
                    enabled = !isSaving && consultationNotes.isNotBlank(),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = ButtonDefaults.buttonColors(containerColor = HudTeal, contentColor = Color.White),
                ) {
                    if (isSaving) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                    } else {
                        Text(stringResource(R.string.videocall_save_evolution), fontSize = AutamedicaTokens.Typography.Caption.fontSize, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
    }
}

@Composable
private fun SheetSection(
    title: String,
    accent: Color,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    content: @Composable () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            Icon(imageVector = icon, contentDescription = null, tint = accent, modifier = Modifier.size(14.dp))
            Text(
                text = title,
                color = accent,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp,
            )
        }
        content()
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SheetListChips(items: List<String>) {
    val filtered = items.filter { it.isNotBlank() }
    if (filtered.isEmpty()) {
        Text(
            text = stringResource(R.string.videocall_hud_empty_history),
            color = HudSlate,
            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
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
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                color = HudChipBg,
                border = BorderStroke(1.dp, HudChipBorder),
            ) {
                Text(
                    text = item,
                    color = HudSlateLight,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                )
            }
        }
    }
}

@Composable
private fun HudChip(
    text: String,
    borderColor: Color = HudBorder,
    textColor: Color = HudSlateLight,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
        color = HudChipBg,
        border = BorderStroke(1.dp, borderColor),
    ) {
        Text(
            text = text,
            color = textColor,
            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
        )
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