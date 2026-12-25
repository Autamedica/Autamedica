package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.SchedulingConflictException
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

class AppointmentScheduleGuardTest {

    private fun mustFail(block: () -> Unit) {
        var failed = false
        try {
            block()
        } catch (_: IllegalArgumentException) {
            failed = true
        } catch (_: IllegalStateException) {
            failed = true
        }
        assertThat(failed).isTrue()
    }

    @Test
    fun validRescheduleWindowIsAccepted() {
        val (start, end) = AppointmentScheduleGuard.parseRescheduleWindow(
            "2026-11-01T10:00:00Z", "2026-11-01T10:30:00Z",
        )
        assertThat(end.isAfter(start)).isTrue()
    }

    @Test
    fun invalidOrReversedRescheduleWindowIsRejected() {
        mustFail {
            AppointmentScheduleGuard.parseRescheduleWindow("2026-11-01T10:00:00Z", "bad-date")
        }
        mustFail {
            AppointmentScheduleGuard.parseRescheduleWindow(
                "2026-11-01T10:30:00Z", "2026-11-01T10:00:00Z",
            )
        }
    }

    @Test
    fun overlappingOccupiedIntervalBlocksReschedule() {
        val start = OffsetDateTime.parse("2026-11-01T10:30:00Z")
        val end = OffsetDateTime.parse("2026-11-01T11:00:00Z")
        val busy = listOf("2026-11-01T10:00:00Z" to "2026-11-01T11:00:00Z")
        assertThat(AppointmentScheduleGuard.hasConflict(start, end, busy)).isTrue()
    }

    @Test
    fun AdjacentIntervalDoesNotConflict() {
        val start = OffsetDateTime.parse("2026-11-01T11:00:00Z")
        val end = OffsetDateTime.parse("2026-11-01T11:30:00Z")
        val busy = listOf("2026-11-01T10:00:00Z" to "2026-11-01T11:00:00Z")
        assertThat(AppointmentScheduleGuard.hasConflict(start, end, busy)).isFalse()
    }

    @Test
    fun malformedOrBackwardsBusyIntervalsFailClosed() {
        val start = OffsetDateTime.parse("2026-11-01T11:00:00Z")
        val end = OffsetDateTime.parse("2026-11-01T11:30:00Z")
        mustFail {
            AppointmentScheduleGuard.hasConflict(start, end, listOf("invalid" to "2026-11-01T11:00:00Z"))
        }
        mustFail {
            AppointmentScheduleGuard.hasConflict(
                start, end,
                listOf("2026-11-01T12:00:00Z" to "2026-11-01T11:00:00Z"),
            )
        }
    }

    @Test
    fun malformedAvailabilityBusyIntervalsFailClosed() {
        mustFail {
            AppointmentScheduleGuard.bookedLocalTimes(
                listOf("invalid" to "2026-11-01T11:00:00Z"),
                ZoneId.of("America/Argentina/Buenos_Aires"),
            )
        }
    }

    @Test
    fun occupiedIntervalsUseArgentinaTimezone() {
        val ranges = AppointmentScheduleGuard.bookedLocalTimes(
            listOf("2026-11-01T10:00:00Z" to "2026-11-01T11:00:00Z"),
            ZoneId.of("America/Argentina/Buenos_Aires"),
        )
        assertThat(ranges.single().first.hour).isEqualTo(7)
        assertThat(ranges.single().second.hour).isEqualTo(8)
    }

    @Test
    fun generateAvailableSlotsExcludesSlotWhoseBookingDurationOverlapsBusyAppointment() {
        val zone = ZoneId.of("America/Argentina/Buenos_Aires")
        val slots = AppointmentScheduleGuard.generateAvailableSlots(
            targetDate = LocalDate.of(2026, 12, 25),
            windows = listOf(
                AppointmentScheduleGuard.AvailabilityWindow(
                    startTime = "08:00:00",
                    endTime = "12:00:00",
                    slotDurationMinutes = 30,
                ),
            ),
            // Existing appointment at 09:30 - 10:15 (-03:00).
            // A 45-minute booking at 09:00 (09:00 - 09:45) would collide with it.
            busyIntervals = listOf("2026-12-25T12:30:00Z" to "2026-12-25T13:15:00Z"),
            zone = zone,
        )
        assertThat(slots).containsExactly("08:00", "08:30", "10:30", "11:00", "11:30").inOrder()
    }

    @Test
    fun generateAvailableSlotsHandlesUtcMidnightRolloverWithoutCrossDateLeak() {
        val zone = ZoneId.of("America/Argentina/Buenos_Aires")
        val window = listOf(
            AppointmentScheduleGuard.AvailabilityWindow(
                startTime = "20:00:00",
                endTime = "23:00:00",
                slotDurationMinutes = 30,
            ),
        )
        // 21:30 - 22:15 (-03:00) on Dec 25 is 00:30Z - 01:15Z on Dec 26 UTC.
        val eveningBusy = listOf("2026-12-26T00:30:00Z" to "2026-12-26T01:15:00Z")

        val dec25Slots = AppointmentScheduleGuard.generateAvailableSlots(
            targetDate = LocalDate.of(2026, 12, 25),
            windows = window,
            busyIntervals = eveningBusy,
            zone = zone,
        )
        assertThat(dec25Slots).containsExactly("20:00", "20:30", "22:30").inOrder()

        val dec26Slots = AppointmentScheduleGuard.generateAvailableSlots(
            targetDate = LocalDate.of(2026, 12, 26),
            windows = window,
            busyIntervals = eveningBusy,
            zone = zone,
        )
        assertThat(dec26Slots).containsExactly("20:00", "20:30", "21:00", "21:30", "22:00", "22:30").inOrder()
    }

    @Test
    fun generateAvailableSlotsTerminatesCleanlyNearMidnight() {
        val zone = ZoneId.of("America/Argentina/Buenos_Aires")
        val slots = AppointmentScheduleGuard.generateAvailableSlots(
            targetDate = LocalDate.of(2026, 12, 25),
            windows = listOf(
                AppointmentScheduleGuard.AvailabilityWindow(
                    startTime = "23:00:00",
                    endTime = "23:59:00",
                    slotDurationMinutes = 30,
                ),
            ),
            busyIntervals = emptyList(),
            zone = zone,
        )
        assertThat(slots).containsExactly("23:00")
    }

    @Test
    fun schedulingConflictDetectorMatchesDatabaseConflictsOnly() {
        assertThat(
            SchedulingConflictException.isSchedulingConflict(SchedulingConflictException()),
        ).isTrue()
        assertThat(
            SchedulingConflictException.isSchedulingConflict(
                IllegalStateException(
                    "PostgrestRestException: SCHEDULING_CONFLICT: El doctor ya tiene una cita en ese horario (2026-12-25 12:00:00+00 - 2026-12-25 12:45:00+00)",
                ),
            ),
        ).isTrue()
        assertThat(
            SchedulingConflictException.isSchedulingConflict(
                RuntimeException(
                    "wrapped",
                    IllegalStateException("violates exclusion constraint appointments_doctor_no_overlap (23P01)"),
                ),
            ),
        ).isTrue()
        assertThat(
            SchedulingConflictException.isSchedulingConflict(IllegalStateException("Network timeout")),
        ).isFalse()
        assertThat(SchedulingConflictException.isSchedulingConflict(null)).isFalse()
    }
}
