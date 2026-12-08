package com.autamedica.android.presentation.doctors.agenda

import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

internal fun parseAgendaLocalDateTime(
    isoString: String?,
    zone: ZoneId = ZoneId.systemDefault(),
): ZonedDateTime? {
    val raw = isoString?.takeIf { it.isNotBlank() } ?: return null
    return runCatching {
        OffsetDateTime.parse(raw).atZoneSameInstant(zone)
    }.getOrNull()
}

internal fun agendaLocalDate(
    isoString: String?,
    zone: ZoneId = ZoneId.systemDefault(),
): LocalDate? = parseAgendaLocalDateTime(isoString, zone)?.toLocalDate()

internal fun agendaLocalHour(
    isoString: String?,
    zone: ZoneId = ZoneId.systemDefault(),
): Int = parseAgendaLocalDateTime(isoString, zone)?.hour ?: -1

internal fun formatAgendaTime(
    isoString: String?,
    zone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
    fallback: String = "",
): String = parseAgendaLocalDateTime(isoString, zone)
    ?.format(DateTimeFormatter.ofPattern("HH:mm", locale))
    ?: fallback

internal fun formatAgendaFullDate(
    isoString: String?,
    zone: ZoneId = ZoneId.systemDefault(),
    locale: Locale = Locale.getDefault(),
): String? = parseAgendaLocalDateTime(isoString, zone)
    ?.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", locale))
    ?.replaceFirstChar { it.uppercase(locale) }
