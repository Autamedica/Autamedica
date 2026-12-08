package com.autamedica.android.data.repository

import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

class DoctorStatsCalculatorTest {

    private val saoPauloZone: ZoneId = ZoneId.of("America/Sao_Paulo")

    @Test
    fun `tomorrow appointment does not inflate Hoje counter while remaining in Pendentes`() {
        val tomorrowAppt = DoctorStatsAppointmentSample(
            id = "appt-tomorrow",
            status = "scheduled",
            startTime = "2026-12-08T13:00:00+00:00", // 2026-12-08 10:00 -03:00
        )

        val statsOnDec06 = computeDoctorStats(
            appointments = listOf(tomorrowAppt),
            completedDispatches = emptyList(),
            totalPatients = 3,
            today = LocalDate.of(2026, 12, 6),
            now = OffsetDateTime.parse("2026-12-06T12:00:00-03:00").toInstant(),
            zone = saoPauloZone,
        )
        assertThat(statsOnDec06.todayAppointments).isEqualTo(0)
        assertThat(statsOnDec06.pendingAppointments).isEqualTo(1)
        assertThat(statsOnDec06.completedToday).isEqualTo(0)
        assertThat(statsOnDec06.cancelledToday).isEqualTo(0)
        assertThat(statsOnDec06.weeklyAppointments).isEqualTo(0)

        val statsOnDec07 = computeDoctorStats(
            appointments = listOf(tomorrowAppt),
            completedDispatches = emptyList(),
            totalPatients = 3,
            today = LocalDate.of(2026, 12, 7),
            now = OffsetDateTime.parse("2026-12-07T15:00:00-03:00").toInstant(),
            zone = saoPauloZone,
        )
        assertThat(statsOnDec07.todayAppointments).isEqualTo(0)
        assertThat(statsOnDec07.pendingAppointments).isEqualTo(1)
        assertThat(statsOnDec07.weeklyAppointments).isEqualTo(0)
    }

    @Test
    fun `local day boundaries include late evening crossing UTC midnight and exclude next midnight`() {
        val today = LocalDate.of(2026, 12, 7)
        val now = OffsetDateTime.parse("2026-12-07T14:00:00-03:00").toInstant()

        val appointments = listOf(
            // Exact start of local day: 2026-12-07 00:00 -03:00 -> included in today
            DoctorStatsAppointmentSample(
                id = "start-of-day",
                status = "completed",
                startTime = "2026-12-07T03:00:00+00:00",
            ),
            // Late evening local day: 2026-12-07 22:30 -03:00 (2026-12-08 01:30 UTC) -> included in today & pending
            DoctorStatsAppointmentSample(
                id = "late-evening-today",
                status = "confirmed",
                startTime = "2026-12-08T01:30:00+00:00",
            ),
            // Exact start of tomorrow local day: 2026-12-08 00:00 -03:00 -> excluded from today, included in pending
            DoctorStatsAppointmentSample(
                id = "start-of-tomorrow",
                status = "scheduled",
                startTime = "2026-12-08T03:00:00+00:00",
            ),
            // Cancelled today -> counted only in cancelledToday
            DoctorStatsAppointmentSample(
                id = "cancelled-today",
                status = "cancelled",
                startTime = "2026-12-07T18:00:00+00:00",
            ),
            // Cancelled tomorrow -> excluded from cancelledToday and weeklyAppointments
            DoctorStatsAppointmentSample(
                id = "cancelled-tomorrow",
                status = "cancelled",
                startTime = "2026-12-08T18:00:00+00:00",
            ),
            // 3 days ago -> included in weeklyAppointments, excluded from today
            DoctorStatsAppointmentSample(
                id = "three-days-ago",
                status = "completed",
                startTime = "2026-12-04T15:00:00+00:00",
            ),
            // 8 days ago -> outside 7-day rolling window
            DoctorStatsAppointmentSample(
                id = "eight-days-ago",
                status = "completed",
                startTime = "2026-11-29T15:00:00+00:00",
            ),
        )

        val dispatches = listOf(
            // Completed today
            DoctorStatsDispatchSample(id = "d-today", callEndedAt = "2026-12-07T20:00:00+00:00"),
            // Completed late evening today (next day UTC, still Dec 7 in -03:00)
            DoctorStatsDispatchSample(id = "d-late-today", callEndedAt = "2026-12-08T02:30:00+00:00"),
            // Completed tomorrow (upper bound exclusion)
            DoctorStatsDispatchSample(id = "d-tomorrow", callEndedAt = "2026-12-08T03:00:00+00:00"),
            // Null / malformed timestamps ignored safely
            DoctorStatsDispatchSample(id = "d-null", callEndedAt = null),
            DoctorStatsDispatchSample(id = "d-bad", callEndedAt = "not-a-timestamp"),
        )

        val stats = computeDoctorStats(
            appointments = appointments,
            completedDispatches = dispatches,
            totalPatients = 12,
            today = today,
            now = now,
            zone = saoPauloZone,
        )

        assertThat(stats.todayAppointments).isEqualTo(2) // start-of-day + late-evening-today
        assertThat(stats.completedToday).isEqualTo(3) // 1 completed appt + 2 completed dispatches today
        assertThat(stats.cancelledToday).isEqualTo(1) // cancelled-today only
        assertThat(stats.pendingAppointments).isEqualTo(2) // late-evening-today + start-of-tomorrow
        assertThat(stats.weeklyAppointments).isEqualTo(3) // three-days-ago + start-of-day + late-evening-today
        assertThat(stats.totalPatients).isEqualTo(12)
    }

    @Test
    fun `invalid appointment timestamps are ignored without throwing`() {
        val stats = computeDoctorStats(
            appointments = listOf(
                DoctorStatsAppointmentSample(id = "bad-1", status = "scheduled", startTime = "invalid"),
                DoctorStatsAppointmentSample(id = "bad-2", status = "confirmed", startTime = null),
            ),
            completedDispatches = emptyList(),
            totalPatients = 0,
            today = LocalDate.of(2026, 12, 7),
            now = OffsetDateTime.parse("2026-12-07T10:00:00-03:00").toInstant(),
            zone = saoPauloZone,
        )

        assertThat(stats.todayAppointments).isEqualTo(0)
        assertThat(stats.pendingAppointments).isEqualTo(0)
        assertThat(stats.completedToday).isEqualTo(0)
        assertThat(stats.cancelledToday).isEqualTo(0)
        assertThat(stats.weeklyAppointments).isEqualTo(0)
    }
}
