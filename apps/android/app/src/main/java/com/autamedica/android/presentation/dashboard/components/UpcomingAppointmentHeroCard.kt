package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.health.isPortugueseUi
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun UpcomingAppointmentHeroCard(
    appointment: Appointment,
    isJoinableNow: Boolean,
    onJoinCall: () -> Unit,
    onViewDetails: () -> Unit,
    joinError: String? = null,
    modifier: Modifier = Modifier,
) {
    val isInProgress = appointment.status.name.equals("in_progress", ignoreCase = true)
    val isPortuguese = isPortugueseUi()

    val badgeContainer = when {
        isInProgress -> AutamedicaTokens.Colors.SuccessSurface
        isJoinableNow -> AutamedicaTokens.Colors.RxSurface
        else -> AutamedicaTokens.Colors.SurfaceSubtle
    }
    val badgeBorder = when {
        isInProgress -> AutamedicaTokens.Colors.SuccessBorder
        isJoinableNow -> AutamedicaTokens.Colors.RxBorder
        else -> AutamedicaTokens.Colors.Border
    }
    val badgeContent = when {
        isInProgress -> AutamedicaTokens.Colors.SuccessText
        isJoinableNow -> AutamedicaTokens.Colors.RxText
        else -> AutamedicaTokens.Colors.TextSecondary
    }
    val badgeLabel = when {
        isInProgress -> healthText("En vivo · Sala activa", "Ao vivo · Sala ativa")
        isJoinableNow -> healthText("Sala lista", "Sala pronta")
        else -> healthText("Próxima consulta", "Próxima consulta")
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isJoinableNow) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isJoinableNow) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.Border,
        ),
        shadowElevation = 0.dp,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = badgeContainer,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, badgeBorder),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Sm,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = if (isJoinableNow) Icons.Rounded.Videocam else Icons.Outlined.CalendarMonth,
                            contentDescription = null,
                            tint = badgeContent,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = badgeLabel,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = badgeContent,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(
                            if (isJoinableNow) {
                                AutamedicaTokens.Colors.CertificateVivid
                            } else {
                                AutamedicaTokens.Colors.RxVivid
                            },
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (isJoinableNow) Icons.Rounded.Videocam else Icons.Rounded.CalendarMonth,
                        contentDescription = if (isJoinableNow) {
                            healthText("Sala de videoconsulta disponible", "Sala de videoconsulta disponível")
                        } else {
                            healthText("Fecha de consulta", "Data da consulta")
                        },
                        tint = AutamedicaTokens.Colors.Surface,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = appointment.type.displayName(isPortuguese),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (isJoinableNow) {
                        healthText("Sala lista para ingresar", "Sala pronta para entrar")
                    } else {
                        healthText("Consulta programada", "Consulta agendada")
                    },
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = if (isJoinableNow) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.RxText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = healthText("Fecha y horario", "Data e horário"),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
                Text(
                    text = "${formatDate(appointment.startTime)} · ${formatTime(appointment.startTime)}" +
                        (appointment.durationMinutes?.let { " ($it min)" } ?: ""),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            if (isJoinableNow) {
                Button(
                    onClick = onJoinCall,
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.Success,
                        contentColor = AutamedicaTokens.Colors.OnSuccess,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    contentPadding = PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Md,
                        vertical = AutamedicaTokens.Spacing.Sm,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Videocam,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = healthText("Entrar a la consulta", "Entrar na consulta"),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            } else {
                OutlinedButton(
                    onClick = onViewDetails,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderInteractive,
                        AutamedicaTokens.Colors.BorderInteractive,
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = AutamedicaTokens.Colors.Surface,
                        contentColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    contentPadding = PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Md,
                        vertical = AutamedicaTokens.Spacing.Sm,
                    ),
                ) {
                    Text(
                        text = healthText("Ver detalles", "Ver detalhes"),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        maxLines = 1,
                        softWrap = false,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }

            if (joinError != null) {
                Text(
                    text = joinError,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.DangerText,
                )
            }
        }
    }
}

internal fun formatHeroAppointmentDate(
    isoString: String,
    targetZone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
): String = try {
    val dt = OffsetDateTime.parse(isoString).atZoneSameInstant(targetZone)
    val formatter = DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", locale)
    dt.format(formatter).replaceFirstChar { it.uppercase(locale) }
} catch (_: Exception) {
    isoString.take(10)
}

internal fun formatHeroAppointmentTime(
    isoString: String,
    targetZone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
): String = try {
    val dt = OffsetDateTime.parse(isoString).atZoneSameInstant(targetZone)
    val pattern = if (locale.language.equals("pt", ignoreCase = true)) "HH:mm 'h'" else "HH:mm 'hs'"
    val formatter = DateTimeFormatter.ofPattern(pattern, locale)
    dt.format(formatter)
} catch (_: Exception) {
    ""
}

private fun formatDate(isoString: String): String = formatHeroAppointmentDate(isoString)

private fun formatTime(isoString: String): String = formatHeroAppointmentTime(isoString)

private fun AppointmentType.displayName(isPortuguese: Boolean): String = when (this) {
    AppointmentType.TELEMEDICINE -> "Videoconsulta clínica"
    AppointmentType.CONSULTATION -> "Consulta médica"
    AppointmentType.FOLLOW_UP -> if (isPortuguese) "Consulta de retorno" else "Control de seguimiento"
    AppointmentType.EMERGENCY -> if (isPortuguese) "Pronto atendimento" else "Guardia médica"
    AppointmentType.LAB_TEST -> if (isPortuguese) "Exame laboratorial" else "Estudio de laboratorio"
    AppointmentType.CHECKUP -> if (isPortuguese) "Check-up de rotina" else "Chequeo de rutina"
}
