package com.autamedica.android.presentation.doctors.agenda.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAvailabilitySlot
import com.autamedica.android.presentation.doctors.agenda.SaveStatus
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.PortalDoctors

private val DAY_ABBR_RES_IDS = listOf(
    R.string.doctor_agenda_day_dom_abbr,
    R.string.doctor_agenda_day_lun_abbr,
    R.string.doctor_agenda_day_mar_abbr,
    R.string.doctor_agenda_day_mie_abbr,
    R.string.doctor_agenda_day_jue_abbr,
    R.string.doctor_agenda_day_vie_abbr,
    R.string.doctor_agenda_day_sab_abbr,
)

private val DAY_FULL_RES_IDS = listOf(
    R.string.doctor_agenda_day_sunday,
    R.string.doctor_agenda_day_monday,
    R.string.doctor_agenda_day_tuesday,
    R.string.doctor_agenda_day_wednesday,
    R.string.doctor_agenda_day_thursday,
    R.string.doctor_agenda_day_friday,
    R.string.doctor_agenda_day_saturday,
)

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun AvailabilityEditor(
    slots: List<DoctorAvailabilitySlot>,
    isOpen: Boolean,
    saveStatus: SaveStatus,
    errorMessage: String?,
    onToggleOpen: () -> Unit,
    onAddSlot: (dayOfWeek: Int) -> Unit,
    onRemoveSlot: (slotIndex: Int) -> Unit,
    onUpdateSlot: (slotIndex: Int, startTime: String, endTime: String) -> Unit,
    onApplyTemplate: (templateName: String) -> Unit,
    onSave: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val hasSlots = slots.isNotEmpty()
    var editingSlotIndex by remember { mutableStateOf<Int?>(null) }
    var editingIsStartTime by remember { mutableStateOf(true) }
    var tempTimeText by remember { mutableStateOf("") }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
    ) {
        Column {
            // Header: Accordion toggle
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onToggleOpen)
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Surface(
                        modifier = Modifier.size(36.dp),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = if (hasSlots) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.WarningSurface,
                    ) {
                        Icon(
                            imageVector = if (hasSlots) Icons.Outlined.CheckCircle else Icons.Default.Warning,
                            contentDescription = null,
                            tint = if (hasSlots) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.WarningContent,
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                        )
                    }

                    Column {
                        Text(
                            text = stringResource(R.string.doctor_agenda_availability_title),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            letterSpacing = 1.5.sp,
                        )
                        Text(
                            text = if (hasSlots) {
                                if (slots.size == 1) {
                                    stringResource(R.string.doctor_agenda_availability_blocks_single, slots.size)
                                } else {
                                    stringResource(R.string.doctor_agenda_availability_blocks_plural, slots.size)
                                }
                            } else {
                                stringResource(R.string.doctor_agenda_availability_none)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (hasSlots) AuTextPrimary else AutamedicaTokens.Colors.WarningContent,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = if (isOpen) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,
                        contentDescription = null,
                        tint = AuTextTertiary,
                    )
                }
            }

            AnimatedVisibility(visible = isOpen) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm)
                ) {
                    HorizontalDivider(color = Color(0xFFF1F5F9))
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Alert if no availability
                    if (!hasSlots) {
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            color = AutamedicaTokens.Colors.WarningSurface,
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.WarningBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Warning,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.WarningContent,
                                    modifier = Modifier.size(20.dp),
                                )
                                Column {
                                    Text(
                                        text = stringResource(R.string.doctor_agenda_availability_alert_title),
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.WarningContent,
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = stringResource(R.string.doctor_agenda_availability_alert_message),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = AutamedicaTokens.Colors.WarningSecondaryText,
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                        // Quick templates
                        Text(
                            text = stringResource(R.string.doctor_agenda_availability_templates_title),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            letterSpacing = 1.sp,
                        )
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                        Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                            OutlinedButton(
                                onClick = { onApplyTemplate("weekdays") },
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                border = BorderStroke(1.dp, PortalDoctors.copy(alpha = 0.4f)),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = PortalDoctors),
                            ) {
                                Text(
                                    text = stringResource(R.string.doctor_agenda_availability_template_weekdays),
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                            OutlinedButton(
                                onClick = { onApplyTemplate("weekdays_half") },
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                border = BorderStroke(1.dp, PortalDoctors.copy(alpha = 0.4f)),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = PortalDoctors),
                            ) {
                                Text(
                                    text = stringResource(R.string.doctor_agenda_availability_template_weekdays_half),
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                    }

                    // Days Rows (0..6)
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        (0..6).forEach { day ->
                            val daySlots = slots.mapIndexed { index, slot -> index to slot }
                                .filter { it.second.dayOfWeek == day }

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                // Day Label
                                Text(
                                    text = stringResource(DAY_ABBR_RES_IDS[day]).uppercase(),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (daySlots.isNotEmpty()) AuTextPrimary else AuTextTertiary,
                                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    modifier = Modifier.width(38.dp),
                                )

                                // Slot chips or "Sin horario"
                                Row(
                                    modifier = Modifier.weight(1f),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (daySlots.isEmpty()) {
                                        Text(
                                            text = stringResource(R.string.doctor_agenda_availability_no_schedule_day),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = AuTextTertiary.copy(alpha = 0.6f),
                                            fontStyle = FontStyle.Italic,
                                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                        )
                                    } else {
                                        FlowRow(
                                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                                        ) {
                                            daySlots.forEach { (index, slot) ->
                                                Surface(
                                                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                                                    color = Color(0xFFF8FAFC),
                                                    border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                                                    ) {
                                                        Icon(
                                                            imageVector = Icons.Outlined.Schedule,
                                                            contentDescription = null,
                                                            tint = AuTextTertiary,
                                                            modifier = Modifier.size(12.dp),
                                                        )
                                                        Text(
                                                            text = slot.startTime,
                                                            style = MaterialTheme.typography.labelMedium,
                                                            fontWeight = FontWeight.Bold,
                                                            color = AuTextPrimary,
                                                            modifier = Modifier.clickable {
                                                                editingSlotIndex = index
                                                                editingIsStartTime = true
                                                                tempTimeText = slot.startTime
                                                            },
                                                        )
                                                        Text(
                                                            text = "—",
                                                            style = MaterialTheme.typography.labelSmall,
                                                            color = AuTextTertiary,
                                                        )
                                                        Text(
                                                            text = slot.endTime,
                                                            style = MaterialTheme.typography.labelMedium,
                                                            fontWeight = FontWeight.Bold,
                                                            color = AuTextPrimary,
                                                            modifier = Modifier.clickable {
                                                                editingSlotIndex = index
                                                                editingIsStartTime = false
                                                                tempTimeText = slot.endTime
                                                            },
                                                        )
                                                        Spacer(modifier = Modifier.width(2.dp))
                                                        Icon(
                                                            imageVector = Icons.Default.Delete,
                                                            contentDescription = stringResource(R.string.doctor_agenda_availability_delete_slot_cd),
                                                            tint = Color(0xFFEF4444),
                                                            modifier = Modifier
                                                                .size(14.dp)
                                                                .clickable { onRemoveSlot(index) },
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                // Add button for this day
                                IconButton(
                                    onClick = { onAddSlot(day) },
                                    modifier = Modifier.size(28.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Add,
                                        contentDescription = stringResource(
                                            R.string.doctor_agenda_availability_add_slot_for_day,
                                            stringResource(DAY_FULL_RES_IDS[day])
                                        ),
                                        tint = PortalDoctors,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                        }
                    }

                    // Error message banner
                    if (!errorMessage.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = Color(0xFFFEF2F2),
                            border = BorderStroke(1.dp, Color(0xFFFECACA)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Warning,
                                    contentDescription = null,
                                    tint = AuDanger,
                                    modifier = Modifier.size(16.dp),
                                )
                                val localizedError = when (errorMessage) {
                                    "Agregá al menos un bloque horario" -> stringResource(R.string.doctor_agenda_availability_error_empty)
                                    "La hora de inicio debe ser anterior a la de fin" -> stringResource(R.string.doctor_agenda_availability_error_invalid_range)
                                    "No se pudo guardar la disponibilidad" -> stringResource(R.string.doctor_agenda_availability_error_save_failed)
                                    else -> errorMessage
                                }
                                Text(
                                    text = localizedError,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AuDanger,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Footer bar: Duración de turno & Botón Guardar
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_agenda_availability_slot_duration),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                        )

                        Button(
                            onClick = onSave,
                            enabled = saveStatus != SaveStatus.SAVING,
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = when (saveStatus) {
                                    SaveStatus.SAVED -> AutamedicaTokens.Colors.CertificateVivid
                                    SaveStatus.ERROR -> AuDanger
                                    else -> PortalDoctors
                                },
                                contentColor = Color.White,
                            ),
                        ) {
                            when (saveStatus) {
                                SaveStatus.SAVING -> {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(16.dp),
                                        strokeWidth = 2.dp,
                                        color = Color.White,
                                    )
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Text(stringResource(R.string.doctor_agenda_availability_btn_saving), fontWeight = FontWeight.Bold, fontSize = AutamedicaTokens.Typography.Caption.fontSize)
                                }
                                SaveStatus.SAVED -> {
                                    Icon(
                                        imageVector = Icons.Default.CheckCircle,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Text(stringResource(R.string.doctor_agenda_availability_btn_saved), fontWeight = FontWeight.Bold, fontSize = AutamedicaTokens.Typography.Caption.fontSize)
                                }
                                else -> {
                                    Icon(
                                        imageVector = Icons.Outlined.Save,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Text(stringResource(R.string.doctor_agenda_availability_btn_save), fontWeight = FontWeight.Bold, fontSize = AutamedicaTokens.Typography.Caption.fontSize)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Time Edit Dialog
    editingSlotIndex?.let { index ->
        val slot = slots.getOrNull(index)
        if (slot != null) {
            AlertDialog(
                onDismissRequest = { editingSlotIndex = null },
                title = {
                    Text(
                        text = if (editingIsStartTime) stringResource(R.string.doctor_agenda_availability_edit_start_time) else stringResource(R.string.doctor_agenda_availability_edit_end_time),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        Text(
                            text = stringResource(R.string.doctor_agenda_availability_edit_format_hint),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextTertiary,
                        )
                        OutlinedTextField(
                            value = tempTimeText,
                            onValueChange = { tempTimeText = it.take(5) },
                            singleLine = true,
                            label = { Text(stringResource(R.string.doctor_agenda_availability_edit_label)) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                },
                confirmButton = {
                    TextButton(
                        onClick = {
                            if (tempTimeText.matches(Regex("^\\d{2}:\\d{2}$"))) {
                                if (editingIsStartTime) {
                                    onUpdateSlot(index, tempTimeText, slot.endTime)
                                } else {
                                    onUpdateSlot(index, slot.startTime, tempTimeText)
                                }
                            }
                            editingSlotIndex = null
                        }
                    ) {
                        Text(stringResource(R.string.doctor_agenda_action_accept), fontWeight = FontWeight.Bold, color = PortalDoctors)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { editingSlotIndex = null }) {
                        Text(stringResource(R.string.doctor_agenda_action_cancel), color = AuTextTertiary)
                    }
                },
            )
        }
    }
}
