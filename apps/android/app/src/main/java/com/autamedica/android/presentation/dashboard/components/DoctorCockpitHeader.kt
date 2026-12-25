package com.autamedica.android.presentation.dashboard.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Sensors
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuClinicalCredentialBadge
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.PortalDoctorsAction

/**
 * Cockpit Header para el Médico (Benchmarks: Uber Driver + Nubank + Epic Haiku).
 * 
 * Incluye:
 * - Avatar médico con anillo de guardia dinámico (Status Ring con glow esmeralda/cyan cuando está activo).
 * - Matrícula médica verificada con badge biocerámico.
 * - Switch maestro ergonómico de gran escala tipo "CONECTARSE A GUARDIA" / "DESCONECTARSE"
 *   diseñado para interacción con el pulgar (thumb-friendly) y micro-vibración háptica.
 * - Pill de telemetría de presencia continua (heartbeat cada 30s).
 */
@Composable
fun DoctorCockpitHeader(
    doctorName: String,
    specialty: String?,
    licenseNumber: String?,
    licenseType: String?,
    countryCode: String?,
    ufBrazil: String?,
    avatarUrl: String?,
    isOnDuty: Boolean,
    isLoading: Boolean,
    guardApproved: Boolean? = null,
    onToggleOnDuty: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    onOpenProfile: (() -> Unit)? = null,
) {
    val hapticFeedback = LocalHapticFeedback.current

    // Micro-animación de respiración / glow cuando la guardia está activa
    val infiniteTransition = rememberInfiniteTransition(label = "doctorStatusRingPulse")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.40f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "statusRingPulseAlpha",
    )

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        // Fila 1: Avatar con Anillo Dinámico + Info Profesional
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.weight(1f),
            ) {
                // Status Ring Container
                Box(
                    modifier = Modifier
                        .size(62.dp)
                        .then(
                            if (onOpenProfile != null) Modifier.clickable(onClick = onOpenProfile)
                            else Modifier
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    // Ring exterior cuando está en guardia
                    if (isOnDuty) {
                        Box(
                            modifier = Modifier
                                .size(62.dp)
                                .clip(CircleShape)
                                .background(AutamedicaTokens.Colors.Success.copy(alpha = pulseAlpha * 0.85f))
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .size(60.dp)
                                .clip(CircleShape)
                                .background(AutamedicaTokens.Colors.Border)
                        )
                    }

                    // Contenedor interno del avatar con borde protector
                    Box(
                        modifier = Modifier
                            .size(54.dp)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.Background)
                            .padding(2.dp)
                            .clip(CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (!avatarUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = avatarUrl,
                                contentDescription = doctorName,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(CircleShape),
                                contentScale = ContentScale.Crop,
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(AutamedicaTokens.Colors.RxSurface),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = extractDoctorInitials(doctorName),
                                    fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = if (isOnDuty) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.RxText,
                                )
                            }
                        }
                    }

                    // Dot indicador de estado vivo (esquina inferior derecha)
                    Box(
                        modifier = Modifier
                            .size(14.dp)
                            .align(Alignment.BottomEnd)
                            .clip(CircleShape)
                            .background(if (isOnDuty) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.BorderInteractive)
                            .border(2.dp, AutamedicaTokens.Colors.Background, CircleShape)
                    )
                }

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

                // Nombre del profesional y especialidad
                Column(modifier = Modifier.weight(1f)) {
                    val displayName = if (doctorName.isNotBlank()) {
                        if (doctorName.startsWith("Dr.", ignoreCase = true) || doctorName.startsWith("Dra.", ignoreCase = true)) {
                            doctorName
                        } else {
                            "Dr. $doctorName"
                        }
                    } else {
                        stringResource(R.string.ui_doctor_name_fallback)
                    }

                    Text(
                        text = displayName,
                        style = MaterialTheme.typography.titleLarge.copy(
                            fontSize = AutamedicaTokens.Typography.Section.fontSize,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = (-0.4).sp,
                        ),
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )

                    Spacer(modifier = Modifier.height(2.dp))

                    val specText = specialty?.takeIf { it.isNotBlank() } ?: stringResource(R.string.ui_doctor_specialty_fallback)
                    Text(
                        text = specText,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )

                    // Pill Biocerámico de Matrícula Verificada (AR: MN/MP, BR: CRM-UF)
                    if (guardApproved == true) {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                        AuClinicalCredentialBadge(
                            licenseNumber = licenseNumber,
                            licenseType = licenseType,
                            countryCode = countryCode,
                            ufBrazil = ufBrazil,
                        )
                    }
                }
            }
        }

        // Fila 2: SWITCH MAESTRO ERGONÓMICO LUMINOSO (Fondo blanco + borde Azul AutaMedica #0369A1 + badge Esmeralda)
        val cardBgColor by animateColorAsState(
            targetValue = Color.White,
            animationSpec = tween(350),
            label = "dutyCardBg"
        )
        val cardBorderColor by animateColorAsState(
            targetValue = if (isOnDuty) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.Border,
            animationSpec = tween(350),
            label = "dutyCardBorder"
        )

        Card(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(
                    enabled = !isLoading && (guardApproved == true || isOnDuty),
                    onClick = {
                        hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                        onToggleOnDuty(!isOnDuty)
                    }
                ),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
            colors = CardDefaults.cardColors(containerColor = cardBgColor),
            border = BorderStroke(if (isOnDuty) 1.5.dp else 1.dp, cardBorderColor),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Md),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f),
                    ) {
                        // Icono prominente con color semántico
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .clip(AutamedicaTokens.Shapes.Card)
                                .background(
                                    if (isOnDuty) AutamedicaTokens.Colors.SuccessSurface
                                    else AutamedicaTokens.Colors.SurfaceMuted
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PowerSettingsNew,
                                contentDescription = null,
                                tint = if (isOnDuty) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(24.dp),
                            )
                        }

                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = when {
                                        guardApproved != true -> stringResource(R.string.ui_doctor_guard_pending)
                                        isOnDuty -> stringResource(R.string.ui_doctor_guard_connected)
                                        else -> stringResource(R.string.ui_doctor_guard_disconnected)
                                    },
                                    style = MaterialTheme.typography.titleMedium.copy(
                                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                        fontWeight = FontWeight.Bold,
                                    ),
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                if (isOnDuty) {
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(AutamedicaTokens.Colors.Success.copy(alpha = pulseAlpha))
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(2.dp))

                            Text(
                                text = when {
                                    guardApproved != true -> stringResource(R.string.ui_doctor_guard_waiting_admin)
                                    isOnDuty -> stringResource(R.string.ui_doctor_guard_receiving_dispatches)
                                    else -> stringResource(R.string.ui_doctor_guard_activate_hint)
                                },
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = AutamedicaTokens.Typography.Caption.fontSize),
                                color = if (isOnDuty) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.TextMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                    if (isLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(28.dp),
                            strokeWidth = 2.5.dp,
                            color = PortalDoctorsAction,
                        )
                    } else {
                        Switch(
                            checked = isOnDuty,
                            enabled = guardApproved == true || isOnDuty,
                            onCheckedChange = { isChecked ->
                                hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                                onToggleOnDuty(isChecked)
                            },
                            modifier = Modifier.scale(1.15f),
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = Color.White,
                                checkedTrackColor = AutamedicaTokens.Colors.Success,
                                uncheckedThumbColor = Color.White,
                                uncheckedTrackColor = AutamedicaTokens.Colors.BorderStrong,
                                checkedBorderColor = Color.Transparent,
                                uncheckedBorderColor = Color.Transparent,
                            ),
                        )
                    }
                }

                // Fila 3: Pill de Telemetría de Presencia en tiempo real
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = if (isOnDuty) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(
                        1.dp,
                        if (isOnDuty) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.Border
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Sensors,
                            contentDescription = null,
                            tint = if (isOnDuty) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(14.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = if (isOnDuty) stringResource(R.string.ui_doctor_duty_connected)
                            else stringResource(R.string.ui_doctor_duty_disconnected),
                            style = AutamedicaTokens.Typography.Caption.copy(
                                fontWeight = if (isOnDuty) FontWeight.SemiBold else FontWeight.Normal,
                            ),
                            color = if (isOnDuty) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

private fun extractDoctorInitials(name: String): String {
    val clean = name.replace("Dr.", "", ignoreCase = true)
        .replace("Dra.", "", ignoreCase = true)
        .trim()
    val parts = clean.split(Regex("\\s+")).filter { it.isNotBlank() }
    if (parts.isEmpty()) return "MD"
    val f = parts.first().firstOrNull()?.uppercase() ?: ""
    val l = parts.getOrNull(1)?.firstOrNull()?.uppercase() ?: ""
    return (f + l).ifBlank { "MD" }
}
