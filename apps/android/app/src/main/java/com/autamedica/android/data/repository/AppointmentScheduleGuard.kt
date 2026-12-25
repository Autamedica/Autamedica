package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES
import java.time.LocalDate
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId

/**
 * Enforces fail-closed handling of scheduling windows. Callers must never turn a
 * backend error or malformed busy interval into an available appointment slot.
 *
 * Client checks are only advisory: the database must also enforce conflicts
 * atomically when appointments are written.
 */
internal object AppointmentScheduleGuard {

    const val DEFAULT_SLOT_DURATION_MINUTES = 30L

    data class AvailabilityWindow(
        val startTime: String,
        val endTime: String,
        val slotDurationMinutes: Int = DEFAULT_SLOT_DURATION_MINUTES.toInt(),
    )

    fun parseRescheduleWindow(startText: String, endText: String): Pair<OffsetDateTime, OffsetDateTime> {
        val start = runCatching { OffsetDateTime.parse(startText) }
            .getOrElse { throw IllegalArgumentException("start_time is invalid", it) }
        val end = runCatching { OffsetDateTime.parse(endText) }
            .getOrElse { throw IllegalArgumentException("end_time is invalid", it) }

        require(end.isAfter(start)) { "La hora de finalización debe ser posterior al inicio" }
        return start to end
    }

    fun hasConflict(
        proposedStart: OffsetDateTime,
        proposedEnd: OffsetDateTime,
        busyIntervals: List<Pair<String, String>>,
    ): Boolean {
        require(proposedEnd.isAfter(proposedStart)) { "Invalid proposed appointment interval" }
        return busyIntervals.any { (startText, endText) ->
            val (busyStart, busyEnd) = parseBusyRange(startText, endText)
            proposedStart.isBefore(busyEnd) && proposedEnd.isAfter(busyStart)
        }
    }

    fun bookedLocalTimes(
        busyIntervals: List<Pair<String, String>>,
        zone: ZoneId,
    ): List<Pair<LocalTime, LocalTime>> =
        busyIntervals.map { (startText, endText) ->
            val (busyStart, busyEnd) = parseBusyRange(startText, endText)
            busyStart.atZoneSameInstant(zone).toLocalTime() to
                busyEnd.atZoneSameInstant(zone).toLocalTime()
        }

    /**
     * Generates bookable HH:mm slots for [targetDate] in [zone], comparing full
     * [OffsetDateTime] intervals against [busyIntervals] using at least
     * [bookingDurationMinutes] so a 30-minute grid never offers a slot whose
     * actual booking window overlaps an existing appointment (e.g. 09:00-09:45
     * colliding with an existing 09:30 appointment) and UTC day rollovers never
     * leak across adjacent local dates.
     */
    fun generateAvailableSlots(
        targetDate: LocalDate,
        windows: List<AvailabilityWindow>,
        busyIntervals: List<Pair<String, String>>,
        zone: ZoneId,
        bookingDurationMinutes: Long = DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES,
    ): List<String> {
        val parsedBusy = busyIntervals.map { (startText, endText) ->
            parseBusyRange(startText, endText)
        }

        val generatedSlots = mutableListOf<String>()

        for (avail in windows) {
            val startParts = avail.startTime.split(":")
            val endParts = avail.endTime.split(":")
            val startH = startParts.getOrNull(0)?.toIntOrNull() ?: 9
            val startM = startParts.getOrNull(1)?.toIntOrNull() ?: 0
            val endH = endParts.getOrNull(0)?.toIntOrNull() ?: 18
            val endM = endParts.getOrNull(1)?.toIntOrNull() ?: 0

            var current = LocalTime.of(startH, startM)
            val end = LocalTime.of(endH, endM)
            val stepMinutes = if (avail.slotDurationMinutes > 0) {
                avail.slotDurationMinutes.toLong()
            } else {
                DEFAULT_SLOT_DURATION_MINUTES
            }
            val effectiveBookingMinutes = maxOf(stepMinutes, bookingDurationMinutes)

            while (true) {
                val stepEnd = current.plusMinutes(stepMinutes)
                if (!stepEnd.isAfter(current) || stepEnd > end) break

                val slotStartDateTime = targetDate.atTime(current).atZone(zone).toOffsetDateTime()
                val slotEndDateTime = slotStartDateTime.plusMinutes(effectiveBookingMinutes)

                val isBusy = parsedBusy.any { (busyStart, busyEnd) ->
                    slotStartDateTime.isBefore(busyEnd) && slotEndDateTime.isAfter(busyStart)
                }

                if (!isBusy) {
                    generatedSlots.add("%02d:%02d".format(current.hour, current.minute))
                }

                current = stepEnd
            }
        }

        return generatedSlots.distinct().sorted()
    }

    private fun parseBusyRange(startText: String, endText: String): Pair<OffsetDateTime, OffsetDateTime> {
        val start = runCatching { OffsetDateTime.parse(startText) }
            .getOrElse { throw IllegalStateException("El servicio devolvió un horario ocupado inválido", it) }
        val end = runCatching { OffsetDateTime.parse(endText) }
            .getOrElse { throw IllegalStateException("El servicio devolvió un horario ocupado inválido", it) }

        check(end.isAfter(start)) { "El servicio devolvió un intervalo ocupado inválido" }
        return start to end
    }
}
