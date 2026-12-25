package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import com.autamedica.android.presentation.health.healthText
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun AppointmentCard(
    appointment: Appointment,
    onJoinCall: (() -> Unit)?,
    modifier: Modifier = Modifier,
    patientName: String? = null,
    onCancel: (() -> Unit)? = null,
    onReschedule: (() -> Unit)? = null,
) {
    val statusInfo = appointment.status.toStatusInfo()
    val isTelemed = appointment.type == AppointmentType.TELEMEDICINE || appointment.meetingUrl != null
    val isCandidate = appointment.isTelemedicineJoinCandidate()
    val guestNameMatch = appointment.notes?.let { notes ->
        Regex("\\[INVITADO:\\s*([^\\]]+)\\]").find(notes)?.groupValues?.get(1)?.trim()
    }
    val mainHeading = patientName
        ?: guestNameMatch
        ?: appointment.doctorName
        ?: appointment.doctorSpecialty
        ?: healthText("Consulta Médica", "Consulta médica")

    val subHeading = if (patientName != null || guestNameMatch != null) {
        appointment.doctorName ?: healthText("Profesional asignado", "Profissional responsável")
    } else {
        appointment.doctorSpecialty ?: healthText("Medicina General", "Clínica Geral")
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (isCandidate) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
        shadowElevation = if (isCandidate) AutamedicaTokens.Elevation.Subtle else AutamedicaTokens.Elevation.None,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Top Row: Hora destacada + Type badge + Status chip
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = if (isCandidate) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        if (isCandidate) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Schedule,
                            contentDescription = null,
                            tint = if (isCandidate) AutamedicaTokens.Colors.RxVivid else AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = formatTime(appointment.startTime),
                            style = MaterialTheme.typography.titleMedium,
                            color = if (isCandidate) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                        )
                        appointment.durationMinutes?.let { dur ->
                            Text(
                                text = "· ${dur}m",
                                style = MaterialTheme.typography.labelSmall,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    TypeBadge(isTelemed = isTelemed)
                    StatusChip(statusInfo)
                }
            }

            // Main Info: Doctor/Patient Title + Specialty/Type + Date
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = mainHeading,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Text(
                        text = subHeading,
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(text = "·", color = AutamedicaTokens.Colors.TextMuted)
                    Icon(
                        imageVector = Icons.Outlined.CalendarMonth,
                        contentDescription = null,
                        modifier = Modifier.size(13.dp),
                        tint = AutamedicaTokens.Colors.TextMuted,
                    )
                    Text(
                        text = formatDate(appointment.startTime),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            // Cleaned notes or chief complaint if present
            val cleanNotes = cleanNotesContent(appointment.notes)
            if (cleanNotes.isNotBlank()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                ) {
                    Text(
                        text = cleanNotes,
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 2,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    )
                }
            }

            // Action Button: Direct Telemed Join (48dp min touch target)
            if (onJoinCall != null && isCandidate) {
                Button(
                    onClick = onJoinCall,
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = AutamedicaTokens.Sizing.MinTouchTarget),
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.BrandCeleste,
                        contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Videocam,
                        contentDescription = stringResource(R.string.pharmacy_flow_enter_call),
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.pharmacy_flow_enter_call),
                        fontWeight = FontWeight.Bold,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    )
                }
            }

            // Patient actions: Reschedule / Cancel (only when provided)
            if (onReschedule != null || onCancel != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    onReschedule?.let { reschedule ->
                        OutlinedButton(
                            onClick = reschedule,
                            modifier = Modifier
                                .weight(1f)
                                .sizeIn(minHeight = AutamedicaTokens.Sizing.MinTouchTarget),
                            shape = AutamedicaTokens.Shapes.Card,
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xs),
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = AutamedicaTokens.Colors.RxText,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Schedule,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                healthText("Reprogramar", "Reagendar"),
                                fontWeight = FontWeight.SemiBold,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                    onCancel?.let { cancel ->
                        OutlinedButton(
                            onClick = cancel,
                            modifier = Modifier
                                .weight(1f)
                                .sizeIn(minHeight = AutamedicaTokens.Sizing.MinTouchTarget),
                            shape = AutamedicaTokens.Shapes.Card,
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xs),
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = AutamedicaTokens.Colors.DangerText,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.EventBusy,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                "Cancelar",
                                fontWeight = FontWeight.SemiBold,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TypeBadge(isTelemed: Boolean) {
    if (isTelemed) {
        Surface(
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
            color = AutamedicaTokens.Colors.RxSurface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Videocam,
                    contentDescription = null,
                    modifier = Modifier.size(11.dp),
                    tint = AutamedicaTokens.Colors.RxVivid,
                )
                Text(
                    text = healthText("Video", "Vídeo"),
                    style = MaterialTheme.typography.labelSmall,
                    color = AutamedicaTokens.Colors.RxText,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    } else {
        Surface(
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
            color = AutamedicaTokens.Colors.SurfaceMuted,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.MedicalServices,
                    contentDescription = null,
                    modifier = Modifier.size(11.dp),
                    tint = AutamedicaTokens.Colors.TextMuted,
                )
                Text(
                    text = "Presencial",
                    style = MaterialTheme.typography.labelSmall,
                    color = AutamedicaTokens.Colors.TextMuted,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

private data class StatusInfo(
    val label: String,
    val color: Color,
    val containerColor: Color,
    val borderColor: Color? = null,
)

// Zero-Amber Figma v3 semantic palette
@Composable
private fun AppointmentStatus.toStatusInfo(): StatusInfo = when (this) {
    AppointmentStatus.PAYMENT_PENDING -> StatusInfo(
        label = stringResource(R.string.patient_appointment_status_payment_pending),
        color = AutamedicaTokens.Colors.WarningContent,
        containerColor = AutamedicaTokens.Colors.WarningSurface,
        borderColor = AutamedicaTokens.Colors.WarningBorder,
    )
    AppointmentStatus.SCHEDULED -> StatusInfo(stringResource(R.string.patient_appointment_status_scheduled), AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface)
    AppointmentStatus.CONFIRMED -> StatusInfo(stringResource(R.string.patient_appointment_status_confirmed), AutamedicaTokens.Colors.CertificateText, AutamedicaTokens.Colors.CertificateTint)
    AppointmentStatus.IN_PROGRESS -> StatusInfo(stringResource(R.string.patient_appointment_status_in_progress), AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface)
    AppointmentStatus.COMPLETED -> StatusInfo(stringResource(R.string.patient_appointment_status_completed), AutamedicaTokens.Colors.TextMuted, AutamedicaTokens.Colors.SurfaceMuted)
    AppointmentStatus.CANCELLED -> StatusInfo(stringResource(R.string.patient_appointment_status_cancelled), AutamedicaTokens.Colors.DangerText, AutamedicaTokens.Colors.DangerTint)
    AppointmentStatus.NO_SHOW -> StatusInfo(stringResource(R.string.patient_appointment_status_no_show), AutamedicaTokens.Colors.TextMuted, AutamedicaTokens.Colors.SurfaceSubtle)
}

@Composable
private fun StatusChip(info: StatusInfo) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
        color = info.containerColor,
        border = info.borderColor?.let { BorderStroke(AutamedicaTokens.Sizing.BorderHairline, it) },
    ) {
        Text(
            text = info.label,
            style = MaterialTheme.typography.labelSmall,
            color = info.color,
            fontWeight = FontWeight.SemiBold,
            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
        )
    }
}

private fun cleanNotesContent(notes: String?): String {
    if (notes == null) return ""
    var cleaned = notes
        .replace(Regex("\\[INVITADO:[^\\]]+\\]", RegexOption.IGNORE_CASE), "")
        .replace(Regex("(?i)^(Videoconsulta|Consulta|Turno)(?:\\s+m[eé]dica)?(?:\\s+de\\s+.*?)?\\s+con\\s+.*?$"), "")
        .trim()

    // Also remove generic system notes or headers
    if (cleaned.startsWith("Videoconsulta de", ignoreCase = true) && cleaned.contains(" con ", ignoreCase = true)) {
        return ""
    }
    if (cleaned.startsWith("Consulta de", ignoreCase = true) && cleaned.contains(" con ", ignoreCase = true)) {
        return ""
    }
    if (cleaned.equals("Consulta programada", ignoreCase = true) || cleaned.equals("Videoconsulta médica", ignoreCase = true)) {
        return ""
    }
    return cleaned
}

internal fun formatAppointmentCardDate(
    isoString: String,
    targetZone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
): String {
    return try {
        val dt = OffsetDateTime.parse(isoString).atZoneSameInstant(targetZone)
        dt.format(DateTimeFormatter.ofPattern("d 'de' MMMM, yyyy", locale))
    } catch (_: Exception) {
        isoString
    }
}

internal fun formatAppointmentCardTime(
    isoString: String,
    targetZone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
): String {
    return try {
        val dt = OffsetDateTime.parse(isoString).atZoneSameInstant(targetZone)
        dt.format(DateTimeFormatter.ofPattern("HH:mm", locale))
    } catch (_: Exception) {
        ""
    }
}

@Composable
private fun formatDate(isoString: String): String =
    formatAppointmentCardDate(isoString, locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0])

@Composable
private fun formatTime(isoString: String): String =
    formatAppointmentCardTime(isoString, locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0])
