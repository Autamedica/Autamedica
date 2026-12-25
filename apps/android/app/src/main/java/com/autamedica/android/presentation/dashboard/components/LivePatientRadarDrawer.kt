package com.autamedica.android.presentation.dashboard.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Sensors
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.presentation.dashboard.QueuedPatient
import com.autamedica.android.presentation.dashboard.TriageLevel
import com.autamedica.android.presentation.dashboard.cleanPatientName
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Live Patient Radar & Waiting Drawer para el Cockpit Médico (Uber Driver + Epic Haiku).
 * 
 * Características:
 * - Animación de Radar Clínico con barrido de frecuencia continua y ondas concéntricas.
 * - Triaje Estricto Zero-Yellow Gate:
 *     * Carmesí (Urgencia)
 *     * Cyan Quirúrgico (Prioritario)
 *     * Esmeralda (En Atención)
 *     * Deep Blue (Control Programado)
 * - Drawer colapsable/expandible con física elástica `spring(dampingRatio = Spring.DampingRatioMediumBouncy)`.
 * - Tarjetas estructuradas con acceso de 1 toque a la Ficha Clínica de Pre-Consulta (20s).
 */
@Composable
fun LivePatientRadarDrawer(
    isOnDuty: Boolean,
    liveWaitingQueue: List<QueuedPatient>,
    activelyDispatchedPatientId: String?,
    onViewPatientChart: (QueuedPatient) -> Unit,
    modifier: Modifier = Modifier,
    onNavigateToRadarDetail: (() -> Unit)? = null,
) {
    val hapticFeedback = LocalHapticFeedback.current
    var isExpanded by remember { mutableStateOf(true) }

    // Pulso constante del radar
    val infiniteTransition = rememberInfiniteTransition(label = "radarLivePulse")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.35f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1300, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "radarPulseAlpha",
    )
    val radarSweepAngle by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(4000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "radarSweepAngle",
    )

    AnimatedVisibility(
        visible = isOnDuty,
        enter = fadeIn(tween(350)) + slideInVertically(tween(350)) { -it / 3 },
        exit = fadeOut(tween(250)) + slideOutVertically(tween(250)) { -it / 3 },
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Cabecera interactiva del Radar Drawer
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        isExpanded = !isExpanded
                    },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    // Mini icono de Radar Animado
                    Box(
                        modifier = Modifier
                            .size(24.dp)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.RxSurface),
                        contentAlignment = Alignment.Center,
                    ) {
                        Canvas(modifier = Modifier.size(16.dp)) {
                            val center = Offset(size.width / 2f, size.height / 2f)
                            drawCircle(
                                color = AutamedicaTokens.Colors.RxVivid.copy(alpha = 0.35f),
                                radius = size.width / 2f,
                                style = Stroke(width = 1.dp.toPx())
                            )
                            rotate(radarSweepAngle, pivot = center) {
                                drawLine(
                                    brush = Brush.radialGradient(
                                        listOf(AutamedicaTokens.Colors.RxVivid, Color.Transparent),
                                        center = center,
                                        radius = size.width / 2f
                                    ),
                                    start = center,
                                    end = Offset(size.width, center.y),
                                    strokeWidth = 2.dp.toPx(),
                                    cap = StrokeCap.Round
                                )
                            }
                        }
                    }

                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = stringResource(R.string.ui_medical_radar_title),
                                style = AutamedicaTokens.Typography.Caption.copy(
                                    fontWeight = FontWeight.ExtraBold,
                                    letterSpacing = 1.sp,
                                ),
                                color = AutamedicaTokens.Colors.RxText,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Box(
                                modifier = Modifier
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(AutamedicaTokens.Colors.Success.copy(alpha = pulseAlpha))
                            )
                        }
                        Text(
                            text = if (liveWaitingQueue.isEmpty()) stringResource(R.string.ui_medical_radar_scanning)
                            else stringResource(R.string.ui_medical_radar_patient_waiting, liveWaitingQueue.size),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    if (liveWaitingQueue.isNotEmpty()) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.SuccessSurface,
                            border = BorderStroke(0.5.dp, AutamedicaTokens.Colors.SuccessBorder),
                        ) {
                            Text(
                                text = stringResource(R.string.ui_medical_radar_queue_count, liveWaitingQueue.size),
                                color = AutamedicaTokens.Colors.SuccessText,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                            )
                        }
                    }

                    Icon(
                        imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = stringResource(R.string.ui_medical_radar_toggle),
                        tint = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }

            // Contenido expandible del Drawer
            AnimatedVisibility(
                visible = isExpanded,
                enter = fadeIn(spring(dampingRatio = Spring.DampingRatioMediumBouncy)) + slideInVertically(),
                exit = fadeOut(tween(200)),
            ) {
                if (liveWaitingQueue.isEmpty()) {
                    // Estado vacío: Escuchando radar
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = AutamedicaTokens.Shapes.Dialog,
                        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
                        elevation = CardDefaults.cardElevation(defaultElevation = AutamedicaTokens.Elevation.Card),
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(AutamedicaTokens.Spacing.Md),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(46.dp)
                                    .clip(CircleShape)
                                    .background(AutamedicaTokens.Colors.RxSurface),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Sensors,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.size(24.dp),
                                )
                            }

                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = stringResource(R.string.ui_medical_radar_empty_title),
                                    style = MaterialTheme.typography.titleSmall.copy(
                                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                        fontWeight = FontWeight.Bold,
                                    ),
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(
                                    text = stringResource(R.string.ui_medical_radar_empty_body),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                            }
                        }
                    }
                } else {
                    // Carrusel de pacientes en espera
                    val pagerState = rememberPagerState(pageCount = { liveWaitingQueue.size })

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        HorizontalPager(
                            state = pagerState,
                            modifier = Modifier.fillMaxWidth(),
                            pageSpacing = 12.dp,
                            key = { index -> liveWaitingQueue.getOrNull(index)?.id ?: index },
                        ) { pageIndex ->
                            val patient = liveWaitingQueue[pageIndex]
                            RadarPatientCard(
                                patient = patient,
                                isActivelyOffered = patient.id == activelyDispatchedPatientId,
                                onViewChart = { onViewPatientChart(patient) },
                            )
                        }

                        // Indicador de páginas con animación elástica
                        if (liveWaitingQueue.size > 1) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = AutamedicaTokens.Spacing.Xxs),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                repeat(liveWaitingQueue.size) { index ->
                                    val isSelected = pagerState.currentPage == index
                                    val dotWidth by animateDpAsState(
                                        targetValue = if (isSelected) 22.dp else 6.dp,
                                        animationSpec = spring(
                                            dampingRatio = Spring.DampingRatioMediumBouncy,
                                            stiffness = Spring.StiffnessLow
                                        ),
                                        label = "dotWidth"
                                    )
                                    val dotColor by animateColorAsState(
                                        targetValue = if (isSelected) AutamedicaTokens.Colors.RxVivid else AutamedicaTokens.Colors.BorderStrong,
                                        animationSpec = tween(250),
                                        label = "dotColor"
                                    )
                                    Box(
                                        modifier = Modifier
                                            .padding(horizontal = 3.dp)
                                            .height(5.dp)
                                            .width(dotWidth)
                                            .clip(CircleShape)
                                            .background(dotColor)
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

@Composable
private fun RadarPatientCard(
    patient: QueuedPatient,
    isActivelyOffered: Boolean,
    onViewChart: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val hapticFeedback = LocalHapticFeedback.current
    val isUrgent = patient.triage == TriageLevel.URGENCY

    // Color clínico del triaje Zero-Amber & Zero-Cyan
    val (triageBadgeColor, triageBadgeBg, triageBorderColor) = when (patient.triage) {
        TriageLevel.URGENCY -> Triple(AutamedicaTokens.Colors.DangerText, AutamedicaTokens.Colors.DangerSurface, AutamedicaTokens.Colors.Danger)
        TriageLevel.PRIORITY -> Triple(AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface, AutamedicaTokens.Colors.RxVivid)
        TriageLevel.CONTROL -> Triple(AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface, AutamedicaTokens.Colors.RxBorder)
        TriageLevel.STABLE -> Triple(AutamedicaTokens.Colors.SuccessText, AutamedicaTokens.Colors.SuccessSurface, AutamedicaTokens.Colors.Success)
    }

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        elevation = CardDefaults.cardElevation(
            defaultElevation = if (isActivelyOffered || isUrgent) AutamedicaTokens.Elevation.Card else AutamedicaTokens.Elevation.Subtle,
        ),
        border = BorderStroke(
            1.dp,
            if (isActivelyOffered) AutamedicaTokens.Colors.RxVivid
            else if (isUrgent) AutamedicaTokens.Colors.DangerBorder
            else AutamedicaTokens.Colors.Border
        ),
    ) {
        Row(modifier = Modifier.fillMaxWidth()) {
            // Tira lateral con el color del triaje
            Box(
                modifier = Modifier
                    .width(6.dp)
                    .height(175.dp)
                    .background(triageBorderColor)
            )

            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(AutamedicaTokens.Spacing.Md),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                // Fila 1: Nombre del paciente + Badge de Triaje
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val cleanName = cleanPatientName(patient.name)
                    val patientDisplayName = if (patient.age > 0) stringResource(R.string.doctor_patient_name_with_age, cleanName, patient.age) else cleanName
                    Text(
                        text = patientDisplayName,
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = AutamedicaTokens.Typography.Section.fontSize,
                            letterSpacing = (-0.3).sp,
                        ),
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

                    Surface(
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = triageBadgeBg,
                        border = BorderStroke(0.5.dp, triageBorderColor.copy(alpha = 0.5f)),
                    ) {
                        Text(
                            text = patient.triageScale,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.ExtraBold,
                            color = triageBadgeColor,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                        )
                    }
                }

                // Motivo clínico
                Text(
                    text = patient.reason,
                    style = MaterialTheme.typography.bodySmall.copy(
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        fontWeight = FontWeight.Medium,
                    ),
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                // Signos vitales resumidos
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                ) {
                    Text(
                        text = patient.vitals,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                        maxLines = 1,
                    )
                }

                // Fila inferior: Tiempo de espera + Botón VER FICHA CLÍNICA (20s)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Timer,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(13.dp),
                        )
                        Text(
                            text = stringResource(R.string.ui_medical_radar_wait_minutes, patient.waitMinutes),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }

                    OutlinedButton(
                        onClick = {
                            hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onViewChart()
                        },
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Description,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxText,
                            modifier = Modifier.size(14.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = stringResource(R.string.ui_medical_radar_open_chart),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.ExtraBold,
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }
            }
        }
    }
}
