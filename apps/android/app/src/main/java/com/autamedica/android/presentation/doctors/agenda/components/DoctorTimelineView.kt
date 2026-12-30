package com.autamedica.android.presentation.doctors.agenda.components

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.VideoCall
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.presentation.doctors.agenda.agendaLocalDate
import com.autamedica.android.presentation.doctors.agenda.agendaLocalHour
import com.autamedica.android.presentation.doctors.agenda.formatAgendaTime
import com.autamedica.android.presentation.doctors.common.LiveAttendanceStatusChip
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.PortalDoctors
import kotlinx.coroutines.delay
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal fun groupTimelineAppointmentsByHour(
    appointments: List<Appointment>,
    selectedDate: LocalDate,
    zone: ZoneId = ZoneId.systemDefault(),
): Map<Int, List<Appointment>> = appointments
    .filter { appt -> agendaLocalDate(appt.startTime, zone) == selectedDate }
    .groupBy { appt -> agendaLocalHour(appt.startTime, zone) }

@Composable
fun DoctorTimelineView(
    selectedDate: LocalDate,
    appointments: List<Appointment>,
    getPatientName: (Appointment) -> String,
    onSelectAppointment: (Appointment) -> Unit,
    onBookSlot: ((hourStr: String) -> Unit)?,
    onStartCall: (appointmentId: String) -> Unit,
    modifier: Modifier = Modifier,
    liveAttendanceStates: Map<String, LiveAttendanceState> = emptyMap(),
) {
    // Current time ticker (updates every 30s)
    var currentTime by remember { mutableStateOf(LocalTime.now()) }
    val isToday = selectedDate == LocalDate.now()

    LaunchedEffect(isToday) {
        if (isToday) {
            while (true) {
                currentTime = LocalTime.now()
                delay(30000)
            }
        }
    }

    // Operating hours range: 08:00 to 20:00
    val hours = remember { (8..20).toList() }

    val appointmentsByHour = remember(appointments, selectedDate) {
        groupTimelineAppointmentsByHour(appointments, selectedDate)
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Schedule,
                        contentDescription = null,
                        tint = PortalDoctors,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.doctor_agenda_timeline_title),
                        style = MaterialTheme.typography.labelSmall,
                        color = AuTextTertiary,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.2.sp,
                    )
                }

                if (isToday) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                        color = Color(0xFFE0F2FE),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_agenda_timeline_today_time, currentTime.format(DateTimeFormatter.ofPattern("HH:mm"))),
                            style = MaterialTheme.typography.labelSmall,
                            color = Color(0xFF0284C7),
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        )
                    }
                }
            }

            HorizontalDivider(color = Color(0xFFF1F5F9))

            // Hours loop
            hours.forEach { hour ->
                val hourAppointments = appointmentsByHour[hour].orEmpty()
                if (hourAppointments.isEmpty() && onBookSlot == null) return@forEach
                val isCurrentHour = isToday && currentTime.hour == hour
                val hourFormatted = String.format("%02d:00", hour)

                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    // Hour Row header & "Now" line if applicable
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = hourFormatted,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = if (isCurrentHour) FontWeight.ExtraBold else FontWeight.SemiBold,
                            color = if (isCurrentHour) PortalDoctors else AuTextTertiary,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            modifier = Modifier.width(48.dp),
                        )

                        if (isCurrentHour) {
                            // Pulsing dot + horizontal line
                            val transition = rememberInfiniteTransition(label = "now_pulse")
                            val pulseAlpha by transition.animateFloat(
                                initialValue = 0.4f,
                                targetValue = 1f,
                                animationSpec = infiniteRepeatable(
                                    animation = tween(800),
                                    repeatMode = RepeatMode.Reverse,
                                ),
                                label = "pulse",
                            )

                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .background(AuDanger.copy(alpha = pulseAlpha), CircleShape),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            HorizontalDivider(
                                modifier = Modifier.weight(1f),
                                color = AuDanger.copy(alpha = 0.8f),
                                thickness = 1.5.dp,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_agenda_timeline_now),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = AuDanger,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                letterSpacing = 1.sp,
                            )
                        } else {
                            HorizontalDivider(
                                modifier = Modifier.weight(1f),
                                color = Color(0xFFF1F5F9),
                            )
                        }
                    }

                    // Content for this hour
                    if (hourAppointments.isNotEmpty()) {
                        hourAppointments.forEach { appt ->
                            TimelineAppointmentCard(
                                appointment = appt,
                                patientName = getPatientName(appt),
                                liveAttendanceState = liveAttendanceStates[appt.id]
                                    ?: LiveAttendanceState.NONE,
                                onClick = { onSelectAppointment(appt) },
                                onStartCall = { onStartCall(appt.id) },
                            )
                        }
                    } else if (onBookSlot != null) {
                        // Empty slot: free space where doctor can create quick appointment
                        EmptyTimelineSlot(
                            hourFormatted = hourFormatted,
                            onBookSlot = { onBookSlot(hourFormatted) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TimelineAppointmentCard(
    appointment: Appointment,
    patientName: String,
    liveAttendanceState: LiveAttendanceState,
    onClick: () -> Unit,
    onStartCall: () -> Unit,
) {
    val startTime = formatAgendaTime(appointment.startTime, fallback = "--:--")
    val endTime = formatAgendaTime(appointment.endTime, fallback = "--:--")

    val isInProgress = appointment.status == AppointmentStatus.IN_PROGRESS
    val isConfirmed = appointment.status == AppointmentStatus.CONFIRMED
    val isCompleted = appointment.status == AppointmentStatus.COMPLETED

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = when {
            isInProgress -> AutamedicaTokens.Colors.CertificateTint
            isConfirmed -> Color(0xFFF8FAFC)
            isCompleted -> Color(0xFFF1F5F9)
            else -> Color(0xFFFFFFFF)
        },
        border = BorderStroke(
            1.dp,
            when {
                isInProgress -> AutamedicaTokens.Colors.SuccessBorder
                isConfirmed -> Color(0xFFCBD5E1)
                else -> Color(0xFFE2E8F0)
            },
        ),
        shadowElevation = if (isInProgress) 3.dp else AutamedicaTokens.Elevation.None,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Text(
                        text = "$startTime - $endTime",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (isInProgress) AutamedicaTokens.Colors.CertificateText else PortalDoctors,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    )

                    AppointmentStatusBadge(status = appointment.status)
                }

                if (liveAttendanceState != LiveAttendanceState.NONE) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    LiveAttendanceStatusChip(state = liveAttendanceState)
                }

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))

                Text(
                    text = patientName,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                    fontSize = AutamedicaTokens.Typography.Body.fontSize,
                )

                if (!appointment.notes.isNullOrBlank()) {
                    val cleanNotes = appointment.notes.replace(Regex("\\[INVITADO:[^\\]]+\\]"), "").trim()
                    if (cleanNotes.isNotBlank()) {
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = cleanNotes,
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                            maxLines = 1,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        )
                    }
                }
            }

            // Quick Call action button if Telemedicine
            if ((appointment.type == AppointmentType.TELEMEDICINE || appointment.meetingUrl != null) && (isInProgress || isConfirmed)) {
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Button(
                    onClick = onStartCall,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isInProgress) AutamedicaTokens.Colors.CertificateVivid else PortalDoctors,
                        contentColor = Color.White,
                    ),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.VideoCall,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = if (isInProgress) {
                                stringResource(R.string.doctor_agenda_timeline_connected)
                            } else {
                                stringResource(R.string.doctor_agenda_timeline_call)
                            },
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EmptyTimelineSlot(
    hourFormatted: String,
    onBookSlot: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        color = Color(0xFFFAFAFA),
        border = BorderStroke(1.dp, Color(0xFFE2E8F0).copy(alpha = 0.7f)),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onBookSlot),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(R.string.doctor_agenda_timeline_free_slot),
                style = MaterialTheme.typography.bodySmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.Medium,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
            )

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = null,
                    tint = PortalDoctors,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = stringResource(R.string.doctor_agenda_timeline_add_extra),
                    style = MaterialTheme.typography.labelSmall,
                    color = PortalDoctors,
                    fontWeight = FontWeight.Bold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                )
            }
        }
    }
}
