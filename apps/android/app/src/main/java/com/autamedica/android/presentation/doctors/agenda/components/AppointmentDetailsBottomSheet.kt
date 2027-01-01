package com.autamedica.android.presentation.doctors.agenda.components

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Place
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentTransitionRules
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.presentation.common.AuModalBottomSheet
import com.autamedica.android.presentation.doctors.agenda.formatAgendaFullDate
import com.autamedica.android.presentation.doctors.agenda.formatAgendaTime
import com.autamedica.android.presentation.doctors.common.LiveAttendanceStatusChip
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.PortalDoctors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppointmentDetailsBottomSheet(
    appointment: Appointment,
    patientName: String,
    patientContext: PatientClinicalContext?,
    isContextLoading: Boolean,
    onDismiss: () -> Unit,
    onStartCall: () -> Unit,
    onStatusChange: (AppointmentStatus) -> Unit,
    modifier: Modifier = Modifier,
    onOpenAnamnesis: (() -> Unit)? = null,
    onNavigateToCreatePrescription: ((patientId: String) -> Unit)? = null,
    onNavigateToCreateMedicalOrder: ((patientId: String) -> Unit)? = null,
    onNavigateToCreateCertificate: ((patientId: String) -> Unit)? = null,
    onNavigateToConsultationReport: ((appointmentId: String) -> Unit)? = null,
    liveAttendanceState: LiveAttendanceState = LiveAttendanceState.NONE,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val context = LocalContext.current
    val clipboardManager = LocalClipboardManager.current

    val isTelemed = appointment.type == AppointmentType.TELEMEDICINE || appointment.meetingUrl != null
    val isGuest = appointment.patientId == null && appointment.notes?.contains("[INVITADO:") == true

    val locale = LocalConfiguration.current.locales[0]
    val timeStr = formatAgendaTime(appointment.startTime, locale = locale)
    val dateStr = formatAgendaFullDate(appointment.startTime, locale = locale).orEmpty()

    val cleanNotes = appointment.notes?.replace(Regex("\\[INVITADO:[^\\]]+\\]"), "")?.trim().orEmpty()
    val guestLink = "https://doctor.autamedica.com/calls/guest?appointment=${appointment.id}"

    AuModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Sm)
        ) {
            // Header: Status Badges & Delete Button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AppointmentStatusBadge(status = appointment.status)
                    if (isGuest) {
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = Color(0xFFE0F2FE),
                            border = BorderStroke(1.dp, Color(0xFFBAE6FD)),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_agenda_guest_external_upper),
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFF0369A1),
                                fontWeight = FontWeight.Bold,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                            )
                        }
                    }
                }

                if (AppointmentTransitionRules.isTransitionAllowed(appointment.status, AppointmentStatus.CANCELLED)) {
                    IconButton(
                        onClick = { onStatusChange(AppointmentStatus.CANCELLED) },
                        modifier = Modifier.size(36.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Delete,
                            contentDescription = stringResource(R.string.doctor_agenda_details_cancel_appointment_cd),
                            tint = AuDanger,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            if (liveAttendanceState != LiveAttendanceState.NONE) {
                LiveAttendanceStatusChip(state = liveAttendanceState)
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            }

            // Patient Name
            Text(
                text = patientName,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            // Date & Time
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CalendarMonth,
                        contentDescription = null,
                        tint = AuTextTertiary,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = dateStr,
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                        fontWeight = FontWeight.Medium,
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Schedule,
                        contentDescription = null,
                        tint = AuTextTertiary,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = stringResource(R.string.doctor_agenda_details_time_duration, timeStr, appointment.durationMinutes ?: 30),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
            HorizontalDivider(color = Color(0xFFF1F5F9))
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Section: DETALLES DE LA CONSULTA
            Text(
                text = stringResource(R.string.doctor_agenda_details_section_title),
                style = MaterialTheme.typography.labelSmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.Bold,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                letterSpacing = 1.5.sp,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = Color(0xFFF8FAFC),
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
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
                            modifier = Modifier.size(32.dp),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = Color(0xFFE2E8F0),
                        ) {
                            Icon(
                                imageVector = if (isTelemed) Icons.Rounded.Videocam else Icons.Rounded.Person,
                                contentDescription = null,
                                tint = Color(0xFF475569),
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                            )
                        }
                        Column {
                            Text(stringResource(R.string.doctor_agenda_details_modality_label), style = MaterialTheme.typography.labelSmall, color = AuTextTertiary, fontSize = AutamedicaTokens.Typography.Badge.fontSize)
                            Text(
                                if (isTelemed) stringResource(R.string.doctor_agenda_details_modality_videocall) else stringResource(R.string.doctor_agenda_details_modality_in_person),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                        }
                    }

                    HorizontalDivider(color = Color(0xFFE2E8F0))

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Surface(
                            modifier = Modifier.size(32.dp),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = Color(0xFFE2E8F0),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Place,
                                contentDescription = null,
                                tint = Color(0xFF475569),
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                            )
                        }
                        Column {
                            Text(stringResource(R.string.doctor_agenda_details_location_label), style = MaterialTheme.typography.labelSmall, color = AuTextTertiary, fontSize = AutamedicaTokens.Typography.Badge.fontSize)
                            Text(
                                if (isTelemed) stringResource(R.string.doctor_agenda_details_location_virtual) else stringResource(R.string.doctor_agenda_details_location_office),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Section: NOTAS CLÍNICAS
            Text(
                text = stringResource(R.string.doctor_agenda_details_notes_title),
                style = MaterialTheme.typography.labelSmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.Bold,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                letterSpacing = 1.5.sp,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                color = Color(0xFFF8FAFC),
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Description,
                        contentDescription = null,
                        tint = AuTextTertiary,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = cleanNotes.ifBlank { stringResource(R.string.doctor_agenda_details_no_notes) },
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (cleanNotes.isNotBlank()) AuTextPrimary else AuTextTertiary,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Section: CONTEXTO DEL PACIENTE
            Text(
                text = stringResource(R.string.doctor_agenda_patient_context_title),
                style = MaterialTheme.typography.labelSmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.Bold,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                letterSpacing = 1.5.sp,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = Color(0xFFF8FAFC),
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                    ClinicalContextSummary(
                        context = patientContext,
                        fallbackReason = cleanNotes,
                        hasPatient = appointment.patientId != null,
                        isLoading = isContextLoading,
                        dense = true,
                        onOpenAnamnesis = onOpenAnamnesis,
                    )
                }
            }

            // Section: TELEMEDICINA
            if (isTelemed) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                Text(
                    text = stringResource(R.string.doctor_agenda_details_telemed_title),
                    style = MaterialTheme.typography.labelSmall,
                    color = AuTextTertiary,
                    fontWeight = FontWeight.Bold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    letterSpacing = 1.5.sp,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    color = AutamedicaTokens.Colors.CertificateTint,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                        Text(
                            text = stringResource(R.string.doctor_agenda_details_connection_window),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        )
                        Text(
                            text = stringResource(R.string.doctor_agenda_details_telemed_ready),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.CertificateText,
                        )
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                        Button(
                            onClick = {
                                onDismiss()
                                onStartCall()
                            },
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            colors = ButtonDefaults.buttonColors(containerColor = PortalDoctors),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(Icons.Rounded.Videocam, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(stringResource(R.string.doctor_agenda_details_btn_enter_telemed), fontWeight = FontWeight.Bold)
                        }

                        // Guest share
                        if (isGuest) {
                            val guestWhatsappMsg = stringResource(R.string.doctor_agenda_details_guest_whatsapp_message, patientName, guestLink)
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                            HorizontalDivider(color = AutamedicaTokens.Colors.SuccessBorder)
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                            Text(
                                text = stringResource(R.string.doctor_agenda_details_guest_share_hint),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.CertificateText,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                                OutlinedButton(
                                    onClick = {
                                        clipboardManager.setText(AnnotatedString(guestLink))
                                    },
                                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(stringResource(R.string.doctor_agenda_details_btn_copy_link), fontSize = AutamedicaTokens.Typography.Badge.fontSize, fontWeight = FontWeight.Bold)
                                }
                                Button(
                                    onClick = {
                                        val sendIntent = Intent(Intent.ACTION_VIEW).apply {
                                            data = Uri.parse("https://wa.me/?text=" + Uri.encode(guestWhatsappMsg))
                                        }
                                        context.startActivity(sendIntent)
                                    },
                                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                    colors = ButtonDefaults.buttonColors(containerColor = AutamedicaTokens.Colors.CertificateVivid),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = null, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                    Text(stringResource(R.string.doctor_agenda_details_btn_whatsapp), fontSize = AutamedicaTokens.Typography.Badge.fontSize, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

            // Section: COCKPIT CLÍNICO (ACTO MÉDICO)
            Text(
                text = stringResource(R.string.doctor_agenda_details_cockpit_title),
                style = MaterialTheme.typography.labelSmall,
                color = AuTextTertiary,
                fontWeight = FontWeight.Bold,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                letterSpacing = 1.5.sp,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    // Receta
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = Color(0xFFF8FAFC),
                        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                        modifier = Modifier
                            .weight(1f)
                            .clickable(enabled = appointment.patientId != null) {
                                appointment.patientId?.let { pid ->
                                    onDismiss()
                                    onNavigateToCreatePrescription?.invoke(pid)
                                }
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                tint = if (appointment.patientId != null) PortalDoctors else AuTextTertiary,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_agenda_details_btn_issue_prescription),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (appointment.patientId != null) PortalDoctors else AuTextTertiary,
                            )
                        }
                    }

                    // Orden Médica
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = Color(0xFFF8FAFC),
                        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                        modifier = Modifier
                            .weight(1f)
                            .clickable(enabled = appointment.patientId != null) {
                                appointment.patientId?.let { pid ->
                                    onDismiss()
                                    onNavigateToCreateMedicalOrder?.invoke(pid)
                                }
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                tint = if (appointment.patientId != null) PortalDoctors else AuTextTertiary,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_agenda_details_btn_create_medical_order),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (appointment.patientId != null) PortalDoctors else AuTextTertiary,
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    // Certificado
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = Color(0xFFF8FAFC),
                        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                        modifier = Modifier
                            .weight(1f)
                            .clickable(enabled = appointment.patientId != null) {
                                appointment.patientId?.let { pid ->
                                    onDismiss()
                                    onNavigateToCreateCertificate?.invoke(pid)
                                }
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                tint = if (appointment.patientId != null) PortalDoctors else AuTextTertiary,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_agenda_details_btn_create_certificate),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (appointment.patientId != null) PortalDoctors else AuTextTertiary,
                            )
                        }
                    }

                    // Evolución SOAP / Reporte
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = Color(0xFFF8FAFC),
                        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                        modifier = Modifier
                            .weight(1f)
                            .clickable {
                                onDismiss()
                                onNavigateToConsultationReport?.invoke(appointment.id)
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                tint = PortalDoctors,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_agenda_details_btn_soap_evolution),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = PortalDoctors,
                            )
                        }
                    }
                }

                // Avisar Demora (+15 min)
                val delayWhatsappMsg = stringResource(R.string.doctor_agenda_details_delay_whatsapp_message, patientName)
                OutlinedButton(
                    onClick = {
                        val sendIntent = Intent(Intent.ACTION_VIEW).apply {
                            data = Uri.parse("https://wa.me/?text=" + Uri.encode(delayWhatsappMsg))
                        }
                        context.startActivity(sendIntent)
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Schedule,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.WarningContent,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.doctor_agenda_details_btn_notify_delay),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.WarningContent,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

            // Section: ACCIONES RÁPIDAS
            val validTransitions = AppointmentTransitionRules.getValidTransitions(appointment.status)
            if (validTransitions.isNotEmpty()) {
                Text(
                    text = stringResource(R.string.doctor_agenda_details_quick_actions_title),
                    style = MaterialTheme.typography.labelSmall,
                    color = AuTextTertiary,
                    fontWeight = FontWeight.Bold,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    letterSpacing = 1.5.sp,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                val hasStatusRow = AppointmentStatus.CONFIRMED in validTransitions ||
                    AppointmentStatus.IN_PROGRESS in validTransitions ||
                    AppointmentStatus.COMPLETED in validTransitions
                if (hasStatusRow) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        if (validTransitions.contains(AppointmentStatus.CONFIRMED)) {
                            OutlinedButton(
                                onClick = { onStatusChange(AppointmentStatus.CONFIRMED) },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                            ) {
                                Text(
                                    text = stringResource(R.string.doctor_agenda_details_action_confirm),
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.CertificateText,
                                )
                            }
                        }

                        if (validTransitions.contains(AppointmentStatus.IN_PROGRESS)) {
                            OutlinedButton(
                                onClick = { onStatusChange(AppointmentStatus.IN_PROGRESS) },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                            ) {
                                Text(
                                    text = stringResource(R.string.doctor_agenda_details_action_start),
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF0284C7),
                                )
                            }
                        }

                        if (validTransitions.contains(AppointmentStatus.COMPLETED)) {
                            OutlinedButton(
                                onClick = { onStatusChange(AppointmentStatus.COMPLETED) },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                            ) {
                                Text(
                                    text = stringResource(R.string.doctor_agenda_details_action_complete),
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF334155),
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                }

                if (validTransitions.contains(AppointmentStatus.NO_SHOW)) {
                    OutlinedButton(
                        onClick = { onStatusChange(AppointmentStatus.NO_SHOW) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        border = BorderStroke(1.dp, AuDanger.copy(alpha = 0.4f)),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.EventBusy,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = AuDanger,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.doctor_agenda_details_action_no_show),
                            fontWeight = FontWeight.Bold,
                            color = AuDanger,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
        }
    }
}
