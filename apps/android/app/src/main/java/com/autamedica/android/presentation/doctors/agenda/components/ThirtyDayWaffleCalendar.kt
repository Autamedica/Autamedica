package com.autamedica.android.presentation.doctors.agenda.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.presentation.doctors.agenda.agendaLocalDate
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.LocalDate
import java.time.format.DateTimeFormatter

data class WaffleDay(
    val date: LocalDate,
    val dayNumber: Int,
    val isToday: Boolean,
    val appointmentsCount: Int,
    val label: String,
)

@Composable
fun ThirtyDayWaffleCalendar(
    appointments: List<Appointment>,
    selectedDate: LocalDate?,
    onSelectDate: (LocalDate?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val today = remember { LocalDate.now() }

    // Generate 30 rolling days
    val locale = LocalConfiguration.current.locales[0]
    val days = remember(appointments, today, locale) {
        (0 until 30).map { offset ->
            val currentDate = today.plusDays(offset.toLong())
            val count = appointments.count { appt ->
                agendaLocalDate(appt.startTime) == currentDate
            }
            val formatter = DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", locale)
            WaffleDay(
                date = currentDate,
                dayNumber = currentDate.dayOfMonth,
                isToday = offset == 0,
                appointmentsCount = count,
                label = currentDate.format(formatter).replaceFirstChar { it.uppercase() },
            )
        }
    }

    val activeDay = days.firstOrNull { it.date == selectedDate } ?: days.first()

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
    ) {
        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Surface(
                        modifier = Modifier.size(36.dp),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = Color(0xFF09090B), // neutral-900
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CalendarMonth,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                        )
                    }

                    Column {
                        Text(
                            text = stringResource(R.string.doctor_agenda_waffle_title),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = AuTextPrimary,
                        )
                        Text(
                            text = stringResource(R.string.doctor_agenda_waffle_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextTertiary,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    color = Color(0xFFF1F5F9), // neutral-100
                ) {
                    Text(
                        text = stringResource(R.string.doctor_agenda_waffle_badge),
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFF475569),
                        fontWeight = FontWeight.Bold,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // 6-Column Waffle Grid (30 blocks)
            LazyVerticalGrid(
                columns = GridCells.Fixed(6),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(190.dp),
                userScrollEnabled = false,
            ) {
                items(days) { day ->
                    val isSelected = selectedDate == day.date

                    val (bgColor, textColor, borderColor) = when {
                        day.isToday -> Triple(
                            Color(0xFF0284C7), // AutaMedica sky-600
                            Color.White,
                            Color(0xFF0369A1), // AutaMedica sky-700
                        )
                        day.appointmentsCount > 0 -> Triple(
                            Color(0xFF38BDF8), // AutaMedica sky-400
                            Color.White,
                            Color(0xFF0284C7), // AutaMedica sky-600
                        )
                        isSelected -> Triple(
                            Color(0xFFE0F2FE),
                            Color(0xFF0284C7),
                            Color(0xFF38BDF8),
                        )
                        else -> Triple(
                            Color(0xFFF8FAFC),
                            Color(0xFF334155),
                            Color(0xFFE2E8F0),
                        )
                    }

                    Surface(
                        modifier = Modifier
                            .aspectRatio(1f)
                            .clickable {
                                if (selectedDate == day.date) onSelectDate(null)
                                else onSelectDate(day.date)
                            },
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = bgColor,
                        border = BorderStroke(if (isSelected && !day.isToday) 2.dp else 1.dp, borderColor),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = day.dayNumber.toString(),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = textColor,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            )
                            // White dot indicator at bottom for consultations
                            if (day.appointmentsCount > 0) {
                                Surface(
                                    modifier = Modifier
                                        .align(Alignment.BottomCenter)
                                        .padding(bottom = 3.dp)
                                        .size(4.dp),
                                    shape = CircleShape,
                                    color = if (day.isToday || day.appointmentsCount > 0) Color.White.copy(alpha = 0.9f) else Color(0xFF0284C7),
                                ) {}
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            HorizontalDivider(color = Color(0xFFF1F5F9))
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            // Active Day Detail Info
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFFF8FAFC), RoundedCornerShape(AutamedicaTokens.Radius.Md))
                    .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column {
                    Text(
                        text = if (activeDay.isToday) {
                            stringResource(R.string.doctor_agenda_waffle_legend_today)
                        } else {
                            activeDay.label.split(" ").firstOrNull().orEmpty()
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = AuTextTertiary,
                        fontWeight = FontWeight.Bold,
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    )
                    Text(
                        text = activeDay.label,
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Group,
                        contentDescription = null,
                        tint = if (activeDay.appointmentsCount > 0) Color(0xFF38BDF8) else AuTextTertiary,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = if (activeDay.appointmentsCount == 0) {
                            stringResource(R.string.doctor_agenda_waffle_no_appointments)
                        } else if (activeDay.appointmentsCount == 1) {
                            stringResource(R.string.doctor_agenda_waffle_consultations_count_single, 1)
                        } else {
                            stringResource(R.string.doctor_agenda_waffle_consultations_count_plural, activeDay.appointmentsCount)
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (activeDay.appointmentsCount > 0) Color(0xFF0369A1) else AuTextTertiary,
                    )
                }
            }

            // Legend
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Surface(modifier = Modifier.size(8.dp), shape = CircleShape, color = Color(0xFF0284C7)) {}
                    Text(stringResource(R.string.doctor_agenda_waffle_legend_today), style = MaterialTheme.typography.labelSmall, color = AuTextTertiary, fontSize = AutamedicaTokens.Typography.Badge.fontSize)
                }
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Surface(modifier = Modifier.size(8.dp), shape = CircleShape, color = Color(0xFF38BDF8)) {}
                    Text(stringResource(R.string.doctor_agenda_waffle_legend_consultations), style = MaterialTheme.typography.labelSmall, color = AuTextTertiary, fontSize = AutamedicaTokens.Typography.Badge.fontSize)
                }
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Surface(modifier = Modifier.size(8.dp), shape = CircleShape, color = Color(0xFFE2E8F0)) {}
                    Text(stringResource(R.string.doctor_agenda_waffle_legend_free), style = MaterialTheme.typography.labelSmall, color = AuTextTertiary, fontSize = AutamedicaTokens.Typography.Badge.fontSize)
                }
            }
        }
    }
}
