package com.autamedica.android.presentation.doctors.agenda

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.presentation.dashboard.components.formatAppointmentCardTime
import com.autamedica.android.presentation.doctors.agenda.components.groupTimelineAppointmentsByHour
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale

class DoctorAgendaTimeZoneTest {

    private val spZone: ZoneId = ZoneId.of("America/Sao_Paulo")
    private val baZone: ZoneId = ZoneId.of("America/Argentina/Buenos_Aires")
    private val ptBr: Locale = Locale.forLanguageTag("pt-BR")

    private fun sampleAppointment(
        id: String,
        startTime: String,
        endTime: String,
        status: AppointmentStatus = AppointmentStatus.CONFIRMED,
    ) = Appointment(
        id = id,
        patientId = "patient-1",
        doctorId = "doctor-1",
        startTime = startTime,
        endTime = endTime,
        durationMinutes = 30,
        type = AppointmentType.TELEMEDICINE,
        status = status,
        notes = "Consulta de teste C07",
        meetingUrl = "room-c07",
    )

    @Test
    fun `QA4 C07 UTC 13-00 appointment renders as 10-00 to 10-30 in Sao Paulo matching Dashboard`() {
        val appt = sampleAppointment(
            id = "c07-1",
            startTime = "2026-12-07T13:00:00+00:00",
            endTime = "2026-12-07T13:30:00+00:00",
        )

        assertThat(formatAgendaTime(appt.startTime, zone = spZone, locale = ptBr)).isEqualTo("10:00")
        assertThat(formatAgendaTime(appt.endTime, zone = spZone, locale = ptBr)).isEqualTo("10:30")
        assertThat(formatAgendaTime(appt.startTime, zone = spZone, locale = ptBr))
            .isEqualTo(formatAppointmentCardTime(appt.startTime, targetZone = spZone, locale = ptBr))
        assertThat(agendaLocalHour(appt.startTime, zone = spZone)).isEqualTo(10)
        assertThat(agendaLocalDate(appt.startTime, zone = spZone)).isEqualTo(LocalDate.of(2026, 12, 7))

        val grouped = groupTimelineAppointmentsByHour(
            appointments = listOf(appt),
            selectedDate = LocalDate.of(2026, 12, 7),
            zone = spZone,
        )
        assertThat(grouped.keys).containsExactly(10)
        assertThat(grouped[10]).containsExactly(appt)
        assertThat(grouped[13]).isNull()
    }

    @Test
    fun `late evening UTC-3 appointment crossing UTC midnight stays on local day across Agenda and Hero`() {
        // 2026-12-07 22:30 in -03:00 is 2026-12-08T01:30:00+00:00 in UTC
        val lateEveningAppt = sampleAppointment(
            id = "c07-evening",
            startTime = "2026-12-08T01:30:00+00:00",
            endTime = "2026-12-08T02:00:00+00:00",
        )
        val localDay = LocalDate.of(2026, 12, 7)
        val nextDay = LocalDate.of(2026, 12, 8)
        val nowAt2200Sp = OffsetDateTime.parse("2026-12-08T01:00:00Z")

        assertThat(agendaLocalDate(lateEveningAppt.startTime, zone = spZone)).isEqualTo(localDay)
        assertThat(agendaLocalHour(lateEveningAppt.startTime, zone = spZone)).isEqualTo(22)
        assertThat(formatAgendaTime(lateEveningAppt.startTime, zone = baZone, locale = ptBr)).isEqualTo("22:30")
        assertThat(formatAgendaFullDate(lateEveningAppt.startTime, zone = spZone, locale = ptBr)).contains("7")

        val stateOnLocalDay = DoctorAgendaUiState(
            appointments = listOf(lateEveningAppt),
            selectedDate = localDay,
        )
        assertThat(stateOnLocalDay.filteredAppointmentsFor(nowAt2200Sp, spZone)).containsExactly(lateEveningAppt)
        assertThat(stateOnLocalDay.currentTurnoFor(localDay, nowAt2200Sp, spZone)).isEqualTo(lateEveningAppt)

        val stateOnNextDay = stateOnLocalDay.copy(selectedDate = nextDay)
        assertThat(stateOnNextDay.filteredAppointmentsFor(nowAt2200Sp, spZone)).isEmpty()
    }

    @Test
    fun `mixed UTC and local offset timestamps sort chronologically by instant`() {
        val earlierUtc = sampleAppointment(
            id = "earlier",
            startTime = "2026-12-07T12:30:00+00:00", // 09:30 -03:00
            endTime = "2026-12-07T13:00:00+00:00",
        )
        val laterOffset = sampleAppointment(
            id = "later",
            startTime = "2026-12-07T10:00:00-03:00", // 13:00 UTC
            endTime = "2026-12-07T10:30:00-03:00",
        )
        val state = DoctorAgendaUiState(
            appointments = listOf(laterOffset, earlierUtc),
            selectedDate = LocalDate.of(2026, 12, 7),
        )
        val now = OffsetDateTime.parse("2026-12-07T08:00:00-03:00")

        assertThat(state.filteredAppointmentsFor(now, spZone).map { it.id })
            .containsExactly("earlier", "later")
            .inOrder()
    }

    @Test
    fun `invalid timestamps return safe fallbacks without throwing`() {
        assertThat(agendaLocalDate("invalid", zone = spZone)).isNull()
        assertThat(agendaLocalHour("invalid", zone = spZone)).isEqualTo(-1)
        assertThat(formatAgendaTime("invalid", zone = spZone, fallback = "--:--")).isEqualTo("--:--")
        assertThat(formatAgendaFullDate("invalid", zone = spZone)).isNull()
    }
}
