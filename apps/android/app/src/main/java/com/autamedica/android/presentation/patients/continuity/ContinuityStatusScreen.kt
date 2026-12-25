package com.autamedica.android.presentation.patients.continuity

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.ThumbDown
import androidx.compose.material.icons.rounded.ThumbUp
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.AccessTime
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.HourglassEmpty
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens

// ── Design Tokens AutaMedica ──
private val InkPrimary = AutamedicaTokens.Colors.TextPrimary
private val LightCanvasBg = AutamedicaTokens.Colors.SurfaceSubtle
private val SuccessPrimary = AutamedicaTokens.Colors.Success
private val SuccessSoft = AutamedicaTokens.Colors.SuccessSurface
private val WarningPrimary = AutamedicaTokens.Colors.WarningContent
private val WarningSoft = AutamedicaTokens.Colors.WarningSurface
private val DangerPrimary = AutamedicaTokens.Colors.Danger
private val DangerSoft = AutamedicaTokens.Colors.DangerSurface
private val SkyPrimary = AutamedicaTokens.Colors.SkyAction
private val SkySoft = AutamedicaTokens.Colors.RxSurface

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContinuityStatusScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: ContinuityStatusViewModel = hiltViewModel(),
    onNavigateToVideoCall: (String) -> Unit = {},
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(uiState.feedbackMessage) {
        uiState.feedbackMessage?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            viewModel.clearFeedbackMessage()
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        containerColor = LightCanvasBg,
        snackbarHost = { SnackbarHost(snackbarHostState) },
    ) { paddingValues ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues),
        ) {
            val continuityStateKey = when {
                uiState.isLoading -> 0
                uiState.error != null && uiState.request == null -> 1
                uiState.status == "none" || uiState.request == null -> 2
                else -> 3
            }
            AuStateTransition(
                targetState = continuityStateKey,
                label = "ContinuityStatusStateTransition",
                modifier = Modifier.fillMaxSize(),
            ) { stateKey ->
                when (stateKey) {
                    0 -> {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            IconButton(
                                onClick = onBack,
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .statusBarsPadding()
                                    .padding(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                    contentDescription = stringResource(R.string.continuity_back_cd),
                                    tint = InkPrimary,
                                )
                            }
                            AuLoadingState(
                                message = stringResource(R.string.continuity_loading_sync),
                            )
                        }
                    }
                    1 -> {
                        ContinuityErrorState(
                            message = uiState.error.orEmpty(),
                            onRetry = viewModel::fetchStatus,
                            onBack = onBack,
                        )
                    }
                    2 -> {
                        // ── ESTADO VACÍO CLÍNICO IMPECABLE ──
                        EmptyContinuityState(
                            onBack = onBack,
                            onRequestNew = viewModel::requestNewContinuity,
                        )
                    }
                    else -> {
                        val request = uiState.request ?: return@AuStateTransition

                        LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = AutamedicaTokens.Spacing.Xxl),
                ) {
                    // 1. Header Hero Clínico Obsidian
                    item {
                        ContinuityHeroHeader(
                            request = request,
                            onBack = onBack,
                            onRefresh = viewModel::fetchStatus,
                        )
                    }

                    // 2. Contenido Principal en Tarjetas
                    item {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = AutamedicaTokens.Spacing.Md)
                                .padding(top = AutamedicaTokens.Spacing.Md),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                        ) {
                            // Alerta de Escalamiento / Riesgo Clínico (si aplica)
                            if (request.isEscalatedAlertActive || request.triageStatus == "escalated") {
                                EscalatedClinicalAlertCard(
                                    onContactEmergency = { /* Acción directa */ },
                                    onOpenVideoCall = { onNavigateToVideoCall("emergency_room") },
                                )
                            }

                            // A. Tarjeta de Solicitud de Continuidad & Timeline
                            ContinuityTimelineCard(request = request)

                            // B. Tarjeta de Medicación & Adherencia a 30 Días (Línea 4)
                            request.medication?.let { med ->
                                MedicationAdherenceCard(
                                    medication = med,
                                    adherenceScore = request.adherenceScore,
                                    dosesTaken = request.dosesTakenInCycle,
                                    totalDoses = request.totalDosesInCycle,
                                    riskOfInterruption = request.riskOfInterruption,
                                    onRecordDose = viewModel::recordDoseToday,
                                )
                            }

                            // C. Módulo de Check-in Post-Consulta a 48 Horas (Línea 4)
                            PostConsultationCheckInCard(
                                currentStatus = request.postConsultationCheckInState,
                                isSubmitting = uiState.isSubmittingCheckIn,
                                onSelectState = viewModel::submitPostConsultationCheckIn,
                            )

                            // D. Plazo de Resolución y Contacto Médico Garantizado
                            ResolutionDeadlineCard(
                                deadline = request.resolutionDeadline,
                                assignedDoctor = request.assignedDoctor,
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

// ── COMPONENTE: HERO HEADER OBSIDIAN ──
@Composable
private fun ContinuityHeroHeader(
    request: ContinuityRequest,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(AutamedicaTokens.Colors.Surface)
            .statusBarsPadding()
            .padding(top = AutamedicaTokens.Spacing.Sm, bottom = AutamedicaTokens.Spacing.Lg, start = AutamedicaTokens.Spacing.Md, end = AutamedicaTokens.Spacing.Md),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md)) {
            // Barra Superior de Navegación
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.RxSurface),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = stringResource(R.string.continuity_back_cd),
                        tint = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                }

                // Badge de Estado Clínico
                val (statusLabel, badgeBg, badgeTextColor, badgeBorder) = when (request.triageStatus) {
                    "pending" -> Quadruple(stringResource(R.string.continuity_status_pending), SkySoft, SkyPrimary, AutamedicaTokens.Colors.RxBorder)
                    "acknowledged" -> Quadruple(stringResource(R.string.continuity_status_acknowledged), WarningSoft, WarningPrimary, AutamedicaTokens.Colors.WarningBorder)
                    "in_progress" -> Quadruple(stringResource(R.string.continuity_status_in_progress), SkySoft, SkyPrimary, AutamedicaTokens.Colors.RxBorder)
                    "resolved" -> Quadruple(stringResource(R.string.continuity_status_resolved), SuccessSoft, SuccessPrimary, AutamedicaTokens.Colors.SuccessBorder)
                    "escalated" -> Quadruple(stringResource(R.string.continuity_status_escalated), DangerSoft, DangerPrimary, AutamedicaTokens.Colors.DangerBorder)
                    else -> Quadruple(stringResource(R.string.continuity_status_default), SkySoft, SkyPrimary, AutamedicaTokens.Colors.RxBorder)
                }

                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    color = badgeBg,
                    border = BorderStroke(1.dp, badgeBorder),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(badgeTextColor),
                        )
                        Text(
                            text = statusLabel,
                            color = badgeTextColor,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.RxSurface),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = stringResource(R.string.continuity_refresh_cd),
                        tint = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }

            // Título Principal
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = stringResource(R.string.continuity_hero_title),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontSize = AutamedicaTokens.Typography.Title.fontSize,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.5).sp,
                )
                Text(
                    text = request.intent,
                    color = AutamedicaTokens.Colors.TextMuted,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.Normal,
                )
            }
        }
    }
}

// ── COMPONENTE: TARJETA DE LÍNEA DE TIEMPO CLÍNICA ──
@Composable
private fun ContinuityTimelineCard(request: ContinuityRequest) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.continuity_timeline_card_title),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = InkPrimary,
                )
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.SurfaceMuted,
                ) {
                    Text(
                        text = stringResource(R.string.continuity_timeline_id_badge, request.id),
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        fontFamily = FontFamily.Monospace,
                        color = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                    )
                }
            }

            // Pasos de la Timeline
            val isStep1Done = true
            val isStep2Done = request.acknowledgedAt != null || request.triageStatus in listOf("acknowledged", "in_progress", "resolved")
            val isStep3Done = request.inProgressAt != null || request.triageStatus in listOf("in_progress", "resolved")
            val isStep4Done = request.resolvedAt != null || request.triageStatus == "resolved"

            val step2Subtitle = if (request.assignedDoctor != null) {
                stringResource(
                    R.string.continuity_step2_desc_assigned,
                    request.assignedDoctor.name,
                    request.assignedDoctor.specialty,
                    request.assignedDoctor.licenseNumber,
                )
            } else {
                stringResource(R.string.continuity_step2_desc_assigning)
            }

            Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
                TimelineStepRow(
                    stepNumber = "1",
                    title = stringResource(R.string.continuity_step1_title),
                    subtitle = stringResource(R.string.continuity_step1_desc),
                    timestamp = request.createdAt,
                    isDone = isStep1Done,
                    isLast = false,
                )
                TimelineStepRow(
                    stepNumber = "2",
                    title = stringResource(R.string.continuity_step2_title),
                    subtitle = step2Subtitle,
                    timestamp = request.acknowledgedAt,
                    isDone = isStep2Done,
                    isLast = false,
                )
                TimelineStepRow(
                    stepNumber = "3",
                    title = stringResource(R.string.continuity_step3_title),
                    subtitle = stringResource(R.string.continuity_step3_desc),
                    timestamp = request.inProgressAt,
                    isDone = isStep3Done,
                    isLast = false,
                )
                TimelineStepRow(
                    stepNumber = "4",
                    title = stringResource(R.string.continuity_step4_title),
                    subtitle = stringResource(R.string.continuity_step4_desc),
                    timestamp = request.resolvedAt,
                    isDone = isStep4Done,
                    isLast = true,
                )
            }
        }
    }
}

@Composable
private fun TimelineStepRow(
    stepNumber: String,
    title: String,
    subtitle: String,
    timestamp: String?,
    isDone: Boolean,
    isLast: Boolean,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        // Columna de Ícono / Línea
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(if (isDone) SuccessSoft else AutamedicaTokens.Colors.SurfaceMuted)
                    .border(
                        1.dp,
                        if (isDone) SuccessPrimary else AutamedicaTokens.Colors.BorderStrong,
                        CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                if (isDone) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = null,
                        tint = SuccessPrimary,
                        modifier = Modifier.size(16.dp),
                    )
                } else {
                    Text(
                        text = stepNumber,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            if (!isLast) {
                Box(
                    modifier = Modifier
                        .width(2.dp)
                        .height(38.dp)
                        .background(if (isDone) SuccessPrimary.copy(alpha = 0.4f) else AutamedicaTokens.Colors.Border),
                )
            }
        }

        // Columna de Contenido
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(bottom = if (isLast) 0.dp else AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = if (isDone) FontWeight.SemiBold else FontWeight.Medium,
                    color = if (isDone) InkPrimary else AutamedicaTokens.Colors.TextMuted,
                )
                if (timestamp != null) {
                    Text(
                        text = timestamp.take(10),
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        color = AutamedicaTokens.Colors.TextMuted,
                        fontFamily = FontFamily.Monospace,
                    )
                }
            }
            Text(
                text = subtitle,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                color = AutamedicaTokens.Colors.TextMuted,
                lineHeight = AutamedicaTokens.Typography.Badge.lineHeight,
            )
        }
    }
}

// ── COMPONENTE: MEDICACIÓN Y SCORE DE ADHERENCIA A 30 DÍAS ──
@Composable
private fun MedicationAdherenceCard(
    medication: Medication,
    adherenceScore: Int,
    dosesTaken: Int,
    totalDoses: Int,
    riskOfInterruption: String,
    onRecordDose: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Header del fármaco
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = SkySoft,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                        modifier = Modifier.size(44.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Outlined.Medication,
                                contentDescription = null,
                                tint = SkyPrimary,
                                modifier = Modifier.size(24.dp),
                            )
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = medication.name,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = InkPrimary,
                        )
                        Text(
                            text = "${medication.dose} • ${medication.frequency}",
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }

                // Badge de Riesgo de Suministro
                val (riskText, riskBg, riskColor) = when (riskOfInterruption) {
                    "critical" -> Triple(stringResource(R.string.continuity_risk_critical), DangerSoft, DangerPrimary)
                    "moderate" -> Triple(stringResource(R.string.continuity_risk_moderate), WarningSoft, WarningPrimary)
                    else -> Triple(stringResource(R.string.continuity_risk_ok), SuccessSoft, SuccessPrimary)
                }
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = riskBg,
                ) {
                    Text(
                        text = riskText,
                        color = riskColor,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                    )
                }
            }

            // Días restantes de medicación
            medication.daysRemaining?.let { days ->
                val daysColor = if (days <= 2) DangerPrimary else if (days <= 5) WarningPrimary else SuccessPrimary
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.AccessTime,
                                contentDescription = null,
                                tint = daysColor,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                text = stringResource(R.string.continuity_supply_label),
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                        val supplyDaysText = if (days == 0) {
                            stringResource(R.string.continuity_supply_no_stock)
                        } else {
                            stringResource(R.string.continuity_supply_days_remaining, days)
                        }
                        Text(
                            text = supplyDaysText,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = daysColor,
                        )
                    }
                }
            }

            // Score de Adherencia a 30 Días
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.continuity_adherence_title),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        fontWeight = FontWeight.SemiBold,
                        color = InkPrimary,
                    )
                    Text(
                        text = stringResource(R.string.continuity_adherence_stat, adherenceScore, dosesTaken, totalDoses),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = if (adherenceScore >= 80) SuccessPrimary else if (adherenceScore >= 60) WarningPrimary else DangerPrimary,
                    )
                }

                LinearProgressIndicator(
                    progress = { (adherenceScore / 100f).coerceIn(0f, 1f) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sm)),
                    color = if (adherenceScore >= 80) SuccessPrimary else if (adherenceScore >= 60) WarningPrimary else DangerPrimary,
                    trackColor = AutamedicaTokens.Colors.Border,
                )

                Text(
                    text = if (adherenceScore >= 80) {
                        stringResource(R.string.continuity_adherence_hint_optimal)
                    } else {
                        stringResource(R.string.continuity_adherence_hint_warning)
                    },
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    color = AutamedicaTokens.Colors.TextMuted,
                    lineHeight = AutamedicaTokens.Typography.Badge.lineHeight,
                )
            }

            // Botón interactivo: Registrar toma de hoy
            if (medication.isTakenToday) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = SuccessSoft,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = SuccessPrimary,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.continuity_dose_recorded_success),
                            color = SuccessPrimary,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            } else {
                Button(
                    onClick = onRecordDose,
                    colors = ButtonDefaults.buttonColors(containerColor = SkyPrimary),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.continuity_record_dose_btn),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

// ── COMPONENTE: CHECK-IN POST-CONSULTA A 48 HORAS (LÍNEA 4 AUTAMEDICA) ──
@Composable
private fun PostConsultationCheckInCard(
    currentStatus: String?,
    isSubmitting: Boolean,
    onSelectState: (String) -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Shield,
                        contentDescription = null,
                        tint = SkyPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.continuity_checkin_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = InkPrimary,
                    )
                }
                Text(
                    text = stringResource(R.string.continuity_checkin_question),
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    color = AutamedicaTokens.Colors.TextMuted,
                    fontWeight = FontWeight.Medium,
                )
            }

            // 3 Opciones Rápidas de Evolución
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                // Opción: Mejor
                CheckInOptionButton(
                    label = stringResource(R.string.continuity_checkin_option_better),
                    icon = Icons.Rounded.ThumbUp,
                    isSelected = currentStatus.equals("better", ignoreCase = true),
                    activeColor = SuccessPrimary,
                    activeBg = SuccessSoft,
                    onClick = { onSelectState("better") },
                    modifier = Modifier.weight(1f),
                )

                // Opción: Igual
                CheckInOptionButton(
                    label = stringResource(R.string.continuity_checkin_option_stable),
                    icon = Icons.Outlined.HourglassEmpty,
                    isSelected = currentStatus.equals("stable", ignoreCase = true),
                    activeColor = SkyPrimary,
                    activeBg = SkySoft,
                    onClick = { onSelectState("stable") },
                    modifier = Modifier.weight(1.2f),
                )

                // Opción: Empeoré / Dudas
                CheckInOptionButton(
                    label = stringResource(R.string.continuity_checkin_option_worse),
                    icon = Icons.Rounded.ThumbDown,
                    isSelected = currentStatus.equals("worse", ignoreCase = true),
                    activeColor = DangerPrimary,
                    activeBg = DangerSoft,
                    onClick = { onSelectState("worse") },
                    modifier = Modifier.weight(1.3f),
                )
            }

            if (isSubmitting) {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth().height(3.dp),
                    color = SkyPrimary,
                )
            }
        }
    }
}

@Composable
private fun CheckInOptionButton(
    label: String,
    icon: ImageVector,
    isSelected: Boolean,
    activeColor: Color,
    activeBg: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        color = if (isSelected) activeBg else AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            width = if (isSelected) 1.5.dp else 1.dp,
            color = if (isSelected) activeColor else AutamedicaTokens.Colors.Border,
        ),
        modifier = modifier.clickable { onClick() },
    ) {
        Column(
            modifier = Modifier.padding(vertical = AutamedicaTokens.Spacing.Sm, horizontal = AutamedicaTokens.Spacing.Xs),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (isSelected) activeColor else AutamedicaTokens.Colors.TextMuted,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = label,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                color = if (isSelected) activeColor else AutamedicaTokens.Colors.TextMuted,
                textAlign = TextAlign.Center,
                maxLines = 1,
            )
        }
    }
}

// ── COMPONENTE: ALERTA DE ESCALAMIENTO CLÍNICO INMEDIATO ──
@Composable
private fun EscalatedClinicalAlertCard(
    onContactEmergency: () -> Unit,
    onOpenVideoCall: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = DangerSoft,
        border = BorderStroke(1.5.dp, DangerPrimary.copy(alpha = 0.4f)),
        shadowElevation = 4.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = CircleShape,
                    color = DangerPrimary,
                    modifier = Modifier.size(32.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.Warning,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.OnDanger,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                Text(
                    text = stringResource(R.string.continuity_escalated_title),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = DangerPrimary,
                )
            }

            Text(
                text = stringResource(R.string.continuity_escalated_desc),
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                color = AutamedicaTokens.Colors.DangerText,
                lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Button(
                    onClick = onOpenVideoCall,
                    colors = ButtonDefaults.buttonColors(containerColor = DangerPrimary),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.MedicalServices,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.continuity_escalated_action_btn),
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

// ── COMPONENTE: PLAZO DE RESOLUCIÓN MÉDICA Y PROFESIONAL ASIGNADO ──
@Composable
private fun ResolutionDeadlineCard(
    deadline: String?,
    assignedDoctor: AssignedDoctorInfo?,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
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
                Icon(
                    imageVector = Icons.Outlined.CheckCircle,
                    contentDescription = null,
                    tint = SuccessPrimary,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = stringResource(R.string.continuity_deadline_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = InkPrimary,
                )
            }

            if (deadline != null) {
                Text(
                    text = stringResource(R.string.continuity_deadline_desc, deadline),
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    color = AutamedicaTokens.Colors.TextMuted,
                    lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                )
            }

            if (assignedDoctor != null) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = SkySoft,
                            modifier = Modifier.size(36.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = null,
                                    tint = SkyPrimary,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = assignedDoctor.name,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                fontWeight = FontWeight.Bold,
                                color = InkPrimary,
                            )
                            Text(
                                text = "${assignedDoctor.specialty} • ${assignedDoctor.licenseNumber}",
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }
                }
            }
        }
    }
}

// ── COMPONENTE: ESTADO VACÍO CLÍNICO ──
@Composable
private fun EmptyContinuityState(
    onBack: () -> Unit,
    onRequestNew: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Surface(
                shape = CircleShape,
                color = SkySoft,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                modifier = Modifier.size(72.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Outlined.AccessTime,
                        contentDescription = null,
                        tint = SkyPrimary,
                        modifier = Modifier.size(36.dp),
                    )
                }
            }

            Text(
                text = stringResource(R.string.continuity_empty_title),
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = InkPrimary,
                textAlign = TextAlign.Center,
            )

            Text(
                text = stringResource(R.string.continuity_empty_desc),
                style = MaterialTheme.typography.bodyMedium,
                color = AutamedicaTokens.Colors.TextMuted,
                textAlign = TextAlign.Center,
                lineHeight = MaterialTheme.typography.bodyMedium.lineHeight,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            Button(
                onClick = onRequestNew,
                colors = ButtonDefaults.buttonColors(containerColor = SkyPrimary),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                modifier = Modifier.fillMaxWidth(0.85f),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Medication,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(stringResource(R.string.continuity_empty_request_btn))
            }

            OutlinedButton(
                onClick = onBack,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                modifier = Modifier.fillMaxWidth(0.85f),
            ) {
                Text(stringResource(R.string.continuity_empty_back_btn))
            }
        }
    }
}

@Composable
private fun ContinuityErrorState(
    message: String,
    onRetry: () -> Unit,
    onBack: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Surface(
                shape = CircleShape,
                color = DangerSoft,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.DangerBorder),
                modifier = Modifier.size(72.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.Warning,
                        contentDescription = null,
                        tint = DangerPrimary,
                        modifier = Modifier.size(34.dp),
                    )
                }
            }

            Text(
                text = healthText(
                    "No pudimos sincronizar tu estado clínico",
                    "Não foi possível sincronizar seu estado clínico",
                ),
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = InkPrimary,
                textAlign = TextAlign.Center,
            )

            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = AutamedicaTokens.Colors.TextMuted,
                textAlign = TextAlign.Center,
                lineHeight = MaterialTheme.typography.bodyMedium.lineHeight,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            Button(
                onClick = onRetry,
                colors = ButtonDefaults.buttonColors(containerColor = SkyPrimary),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                modifier = Modifier.fillMaxWidth(0.85f),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(healthText("Reintentar", "Tentar novamente"))
            }

            OutlinedButton(
                onClick = onBack,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                modifier = Modifier.fillMaxWidth(0.85f),
            ) {
                Text(stringResource(R.string.continuity_empty_back_btn))
            }
        }
    }
}

private data class Quadruple<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)
