package com.autamedica.android.presentation.doctors.agenda.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.presentation.doctors.agenda.formatAgendaFullDate
import com.autamedica.android.presentation.doctors.agenda.formatAgendaTime
import com.autamedica.android.presentation.doctors.common.LiveAttendanceStatusChip
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.PortalDoctors

@Composable
fun TurnoActualHeroCard(
    appointment: Appointment,
    patientName: String,
    patientContext: PatientClinicalContext?,
    isContextLoading: Boolean,
    onStartCall: () -> Unit,
    onViewDetail: () -> Unit,
    modifier: Modifier = Modifier,
    liveAttendanceState: LiveAttendanceState = LiveAttendanceState.NONE,
    onOpenAnamnesis: (() -> Unit)? = null,
) {
    val locale = LocalConfiguration.current.locales[0]
    val isTelemed = appointment.type == AppointmentType.TELEMEDICINE || appointment.meetingUrl != null
    val timeStr = formatAgendaTime(appointment.startTime, locale = locale)
    val dateStr = formatAgendaFullDate(appointment.startTime, locale = locale)
        ?: stringResource(R.string.doctor_agenda_filter_today)

    val rawNotes = appointment.notes?.replace(Regex("\\[INVITADO:[^\\]]+\\]"), "")?.trim()
    val motivoText = rawNotes?.ifBlank { null } ?: stringResource(R.string.doctor_agenda_hero_reason_default)

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)), // neutral-200
        shadowElevation = AutamedicaTokens.Elevation.Card,
    ) {
        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg)) {
            // Header: TURNO ACTUAL
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.doctor_agenda_hero_title),
                    style = MaterialTheme.typography.labelSmall,
                    color = AuTextTertiary,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    letterSpacing = 2.sp,
                )
                AppointmentStatusBadge(status = appointment.status)
            }

            if (liveAttendanceState != LiveAttendanceState.NONE) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                LiveAttendanceStatusChip(state = liveAttendanceState)
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Time & Date Section (Sky themed container)
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = Color(0xFFF0F9FF), // sky-50
                border = BorderStroke(1.dp, Color(0xFFBAE6FD)), // sky-200
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        modifier = Modifier.size(52.dp),
                        shape = CircleShape,
                        color = Color(0xFFE0F2FE), // sky-100
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Schedule,
                            contentDescription = null,
                            tint = Color(0xFF0284C7), // sky-600
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        )
                    }

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

                    Column {
                        Text(
                            text = timeStr,
                            style = MaterialTheme.typography.headlineLarge,
                            color = AuTextPrimary,
                            fontWeight = FontWeight.Black,
                            fontSize = 32.sp, // Excepción #1255: glifo de display (avatar/emoji/contador), fuera de la escala de texto Figma
                        )
                        Text(
                            text = dateStr,
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Patient Info Block
            Column {
                Text(
                    text = stringResource(R.string.doctor_agenda_patient_label),
                    style = MaterialTheme.typography.labelSmall,
                    color = AuTextTertiary,
                    fontWeight = FontWeight.Bold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    letterSpacing = 1.sp,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = patientName,
                    style = MaterialTheme.typography.titleLarge,
                    color = AuTextPrimary,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = if (appointment.patientId != null) {
                        stringResource(R.string.doctor_agenda_patient_registered)
                    } else {
                        stringResource(R.string.doctor_agenda_guest_external)
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextTertiary,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = Color(0xFFF0F9FF), // sky-50
                    border = BorderStroke(1.dp, Color(0xFFE0F2FE)),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_agenda_hero_reason_prefix, motivoText),
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFF0369A1), // sky-700
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Action Button: Iniciar consulta / Videoconsulta
            Button(
                onClick = {
                    if (isTelemed) onStartCall() else onViewDetail()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                colors = ButtonDefaults.buttonColors(
                    containerColor = PortalDoctors,
                    contentColor = Color.White,
                ),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = AutamedicaTokens.Elevation.Card),
            ) {
                if (isTelemed) {
                    Icon(
                        imageVector = Icons.Rounded.Videocam,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                }
                Text(
                    text = if (isTelemed) {
                        stringResource(R.string.doctor_agenda_hero_start_consultation)
                    } else {
                        stringResource(R.string.doctor_agenda_hero_view_detail)
                    },
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.sp,
                )
            }

            Text(
                text = if (isTelemed) {
                    stringResource(R.string.doctor_agenda_type_videocall_upper)
                } else {
                    stringResource(R.string.doctor_agenda_type_in_person_upper)
                },
                style = MaterialTheme.typography.labelSmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.Bold,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                letterSpacing = 1.sp,
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .padding(top = AutamedicaTokens.Spacing.Xs),
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            HorizontalDivider(color = Color(0xFFF1F5F9))
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Integrated Clinical Context Section
            Text(
                text = stringResource(R.string.doctor_agenda_patient_context_title),
                style = MaterialTheme.typography.labelSmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.ExtraBold,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                letterSpacing = 2.sp,
                modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Sm),
            )

            ClinicalContextSummary(
                context = patientContext,
                fallbackReason = rawNotes,
                hasPatient = appointment.patientId != null,
                isLoading = isContextLoading,
                dense = true,
                onOpenAnamnesis = onOpenAnamnesis,
            )
        }
    }
}
