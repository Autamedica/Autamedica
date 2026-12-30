package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.presentation.common.AuModalBottomSheet
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.dashboard.QueuedPatient
import com.autamedica.android.presentation.dashboard.TriageLevel
import com.autamedica.android.presentation.dashboard.cleanPatientName
import com.autamedica.android.presentation.dashboard.scheduledAppointmentsForLocalDay
import com.autamedica.android.presentation.doctors.common.LiveAttendanceStatusChip
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
internal fun UberEatsLiveAgendaSection(
    appointments: List<Appointment>,
    joinableAppointmentIds: Set<String>,
    patientsMap: Map<String, PatientSummary>,
    onJoinCall: (appointmentId: String) -> Unit,
    onViewAll: () -> Unit,
    onNavigateToCreateAppointment: () -> Unit,
    modifier: Modifier = Modifier,
    liveAttendanceStates: Map<String, LiveAttendanceState> = emptyMap(),
) {
    val todayScheduled = scheduledAppointmentsForLocalDay(
        appointments,
        LocalDate.now(),
        ZoneId.systemDefault(),
    )
    var expandedAppointmentId by remember(todayScheduled) { mutableStateOf<String?>(null) }
    val countText = if (todayScheduled.size == 1) {
        stringResource(R.string.doctor_schedule_count_single, todayScheduled.size)
    } else {
        stringResource(R.string.doctor_schedule_count_plural, todayScheduled.size)
    }

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.doctor_schedule_today_title),
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = (-0.4).sp,
                    ),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = countText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
            TextButton(
                onClick = onViewAll,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_schedule_view_all),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = AutamedicaTokens.Colors.RxText,
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(16.dp),
                )
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
        if (todayScheduled.isEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = AutamedicaTokens.Shapes.Dialog,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_moment_empty_agenda),
                        style = MaterialTheme.typography.bodyMedium,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    OutlinedButton(
                        onClick = onNavigateToCreateAppointment,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxText,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.doctor_schedule_new),
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }
            }
        } else {
            val fallbackPatientName = stringResource(R.string.doctor_patient_fallback_name)
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = AutamedicaTokens.Shapes.Dialog,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                ) {
                    todayScheduled.forEachIndexed { index, appointment ->
                        val patient = appointment.patientId?.let { patientsMap[it] }
                        val patientName = patient?.let {
                            "${it.firstName} ${it.lastName}".trim().ifBlank { fallbackPatientName }
                        } ?: fallbackPatientName
                        val isJoinable = appointment.id in joinableAppointmentIds
                        val isExpanded = expandedAppointmentId == appointment.id
                        UberEatsLiveRowItem(
                            appointment = appointment,
                            patientName = patientName,
                            reason = resolveConsultationReason(appointment.notes, appointment.type),
                            typeLabel = appointmentTypeLabel(appointment.type),
                            time = formatDashboardTime(appointment.startTime),
                            avatarUrl = patient?.avatarUrl,
                            isJoinable = isJoinable,
                            liveAttendanceState = liveAttendanceStates[appointment.id]
                                ?: LiveAttendanceState.NONE,
                            isExpanded = isExpanded,
                            onToggleExpand = {
                                expandedAppointmentId = if (isExpanded) null else appointment.id
                            },
                            onJoinCall = { if (isJoinable) onJoinCall(appointment.id) },
                            onOpenAgenda = onViewAll,
                        )
                        if (index < todayScheduled.lastIndex) {
                            HorizontalDivider(
                                modifier = Modifier.padding(start = 56.dp),
                                color = AutamedicaTokens.Colors.Border.copy(alpha = 0.7f),
                                thickness = 0.5.dp,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            TextButton(
                onClick = onNavigateToCreateAppointment,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = stringResource(R.string.doctor_schedule_create_appointment_cd),
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Text(
                    text = stringResource(R.string.doctor_schedule_new),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = AutamedicaTokens.Colors.RxText,
                )
            }
        }
    }
}

@Composable
private fun UberEatsLiveRowItem(
    appointment: Appointment,
    patientName: String,
    reason: String,
    typeLabel: String,
    time: String,
    avatarUrl: String?,
    isJoinable: Boolean,
    liveAttendanceState: LiveAttendanceState,
    isExpanded: Boolean,
    onToggleExpand: () -> Unit,
    onJoinCall: () -> Unit,
    onOpenAgenda: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val detailStateLabel = if (isExpanded) {
        stringResource(R.string.doctor_moment_detail_expanded)
    } else {
        stringResource(R.string.doctor_moment_detail_collapsed)
    }
    val statusText = if (isJoinable) {
        stringResource(R.string.doctor_moment_status_ready)
    } else {
        stringResource(R.string.doctor_moment_status_scheduled)
    }

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 56.dp)
                .clip(AutamedicaTokens.Shapes.Card)
                .semantics {
                    selected = isExpanded
                    stateDescription = detailStateLabel
                }
                .clickable(onClick = onToggleExpand)
                .padding(vertical = AutamedicaTokens.Spacing.Sm, horizontal = AutamedicaTokens.Spacing.Xxs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(if (isJoinable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted),
                contentAlignment = Alignment.Center,
            ) {
                if (!avatarUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = avatarUrl,
                        contentDescription = patientName,
                        modifier = Modifier
                            .fillMaxSize()
                            .clip(CircleShape),
                        contentScale = ContentScale.Crop,
                    )
                } else {
                    Text(
                        text = initialsOf(patientName),
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                        color = if (isJoinable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                    )
                }

                if (isJoinable) {
                    Box(
                        modifier = Modifier
                            .size(11.dp)
                            .align(Alignment.BottomEnd)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.BrandCeleste)
                            .border(1.5.dp, Color.White, CircleShape),
                    )
                }
            }

            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = patientName,
                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = reason,
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (liveAttendanceState != LiveAttendanceState.NONE) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    LiveAttendanceStatusChip(state = liveAttendanceState)
                }
            }

            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = time,
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = if (isJoinable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                )
                Icon(
                    imageVector = if (isExpanded) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(18.dp),
                )
            }
        }

        AuExpandableContent(visible = isExpanded, label = "AgendaRowDetailExpand") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 54.dp, end = AutamedicaTokens.Spacing.Xxs, bottom = AutamedicaTokens.Spacing.Sm),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = if (isJoinable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted,
                    ) {
                        Text(
                            text = statusText,
                            style = AutamedicaTokens.Typography.Caption.copy(fontWeight = FontWeight.Bold),
                            color = if (isJoinable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                        )
                    }
                    Text(
                        text = appointment.durationMinutes?.let { "$typeLabel · ${stringResource(R.string.doctor_moment_duration_minutes, it)}" } ?: typeLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }

                Text(
                    text = reason,
                    style = MaterialTheme.typography.bodyMedium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )

                if (isJoinable) {
                    AuPrimaryAction(
                        text = stringResource(R.string.doctor_consult_start_now),
                        onClick = onJoinCall,
                        icon = Icons.Rounded.Videocam,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    OutlinedButton(
                        onClick = onOpenAgenda,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_moment_open_agenda),
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun HeroNextInQueueCard(
    appointment: Appointment,
    patientName: String,
    avatarUrl: String?,
    reason: String,
    typeLabel: String,
    isJoinable: Boolean,
    onJoinCall: () -> Unit,
    modifier: Modifier = Modifier,
    liveAttendanceState: LiveAttendanceState = LiveAttendanceState.NONE,
) {
    var detailExpanded by remember(appointment.id) { mutableStateOf(false) }
    val detailStateLabel = if (detailExpanded) {
        stringResource(R.string.doctor_moment_detail_expanded)
    } else {
        stringResource(R.string.doctor_moment_detail_collapsed)
    }
    val statusText = if (isJoinable) {
        stringResource(R.string.doctor_moment_status_ready)
    } else {
        stringResource(R.string.doctor_moment_status_scheduled)
    }

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        elevation = CardDefaults.cardElevation(defaultElevation = AutamedicaTokens.Elevation.Card),
        border = BorderStroke(
            width = 1.dp,
            color = if (isJoinable) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.MedicalServices,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = stringResource(R.string.doctor_next_waiting),
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.6.sp,
                        ),
                        color = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.semantics { heading() },
                    )
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = if (isJoinable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted,
                ) {
                    Text(
                        text = stringResource(
                            R.string.doctor_appointment_time_label,
                            formatDashboardTime(appointment.startTime),
                        ),
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                        color = if (isJoinable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }
            }

            if (liveAttendanceState != LiveAttendanceState.NONE) {
                LiveAttendanceStatusChip(state = liveAttendanceState)
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 56.dp)
                    .clip(AutamedicaTokens.Shapes.Card)
                    .semantics {
                        selected = detailExpanded
                        stateDescription = detailStateLabel
                    }
                    .clickable { detailExpanded = !detailExpanded }
                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.RxSurface),
                    contentAlignment = Alignment.Center,
                ) {
                    if (!avatarUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = avatarUrl,
                            contentDescription = patientName,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(CircleShape),
                            contentScale = ContentScale.Crop,
                        )
                    } else {
                        Text(
                            text = initialsOf(patientName),
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = patientName,
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.ExtraBold),
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = reason,
                        style = MaterialTheme.typography.bodyMedium,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = if (detailExpanded) Int.MAX_VALUE else 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Icon(
                    imageVector = if (detailExpanded) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(20.dp),
                )
            }

            AuExpandableContent(visible = detailExpanded, label = "HeroNextDetailExpand") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = if (isJoinable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted,
                    ) {
                        Text(
                            text = statusText,
                            style = AutamedicaTokens.Typography.Caption.copy(fontWeight = FontWeight.Bold),
                            color = if (isJoinable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                        )
                    }
                    Text(
                        text = appointment.durationMinutes?.let { "$typeLabel · ${stringResource(R.string.doctor_moment_duration_minutes, it)}" } ?: typeLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            val hapticFeedback = LocalHapticFeedback.current

            AuPrimaryAction(
                text = if (isJoinable) stringResource(R.string.doctor_consult_start_now) else stringResource(R.string.doctor_consult_open),
                onClick = {
                    hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                    onJoinCall()
                },
                icon = Icons.Rounded.Videocam,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PreConsultationBottomSheet(
    patient: QueuedPatient,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    AuModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Xs)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            val (triageLabel, triageColor, triageBg) = when (patient.triage) {
                TriageLevel.URGENCY -> Triple("URGENCIA", AutamedicaTokens.Colors.DangerText, AutamedicaTokens.Colors.DangerSurface)
                TriageLevel.PRIORITY -> Triple("PRIORITARIO", AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface)
                TriageLevel.CONTROL -> Triple("CONTROL", AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface)
                TriageLevel.STABLE -> Triple("SEGUIMIENTO", AutamedicaTokens.Colors.SuccessText, AutamedicaTokens.Colors.SuccessSurface)
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = triageBg,
                ) {
                    Text(
                        text = "$triageLabel • ${patient.triageScale}",
                        color = triageColor,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }

                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.doctor_moment_close),
                        tint = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            val cleanPreConsultName = cleanPatientName(patient.name)
            val preConsultDisplayName = if (patient.age > 0) stringResource(R.string.doctor_patient_name_with_age, cleanPreConsultName, patient.age) else cleanPreConsultName
            Column {
                Text(
                    text = preConsultDisplayName,
                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.ExtraBold),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = stringResource(R.string.doctor_preconsultation_summary),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.doctor_vitals_recorded),
                    style = AutamedicaTokens.Typography.Caption.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = AutamedicaTokens.Colors.TextMuted,
                )
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceMuted,
                ) {
                    Text(
                        text = patient.vitals,
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.ExtraBold),
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.doctor_intake_anamnesis),
                    style = AutamedicaTokens.Typography.Caption.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = AutamedicaTokens.Colors.TextMuted,
                )
                Text(
                    text = patient.intakeSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.doctor_history_medication),
                    style = AutamedicaTokens.Typography.Caption.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = AutamedicaTokens.Colors.TextMuted,
                )
                Text(
                    text = patient.antecedents,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            AuPrimaryAction(
                text = stringResource(R.string.doctor_close_record),
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth(),
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
        }
    }
}

@Composable
internal fun resolveConsultationReason(notes: String?, type: AppointmentType): String {
    val recordedReason = notes.orEmpty().trim().removePrefix("Motivo:").trim()
    if (recordedReason.isNotBlank() &&
        !recordedReason.startsWith("http://", ignoreCase = true) &&
        !recordedReason.startsWith("https://", ignoreCase = true)
    ) {
        return recordedReason
    }
    return appointmentTypeLabel(type)
}

@Composable
internal fun appointmentTypeLabel(type: AppointmentType): String = when (type) {
    AppointmentType.FOLLOW_UP -> stringResource(R.string.doctor_moment_type_follow_up)
    AppointmentType.EMERGENCY -> stringResource(R.string.doctor_moment_type_emergency)
    AppointmentType.LAB_TEST -> stringResource(R.string.doctor_moment_type_lab_test)
    AppointmentType.CHECKUP -> stringResource(R.string.doctor_moment_type_checkup)
    AppointmentType.TELEMEDICINE -> stringResource(R.string.doctor_moment_type_telemedicine)
    AppointmentType.CONSULTATION -> stringResource(R.string.doctor_moment_type_consultation)
}

private fun initialsOf(raw: String): String {
    val parts = raw.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    if (parts.isEmpty()) return "?"
    val first = parts.first().firstOrNull()?.uppercase() ?: ""
    val last = parts.getOrNull(1)?.firstOrNull()?.uppercase() ?: ""
    return (first + last).ifBlank { "?" }
}

private fun formatDashboardTime(isoString: String): String {
    return try {
        val dt = OffsetDateTime.parse(isoString).atZoneSameInstant(ZoneId.systemDefault())
        dt.format(DateTimeFormatter.ofPattern("HH:mm", Locale.getDefault()))
    } catch (_: Exception) {
        ""
    }
}
