package com.autamedica.android.presentation.appointments

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.OffsetDateTime
import java.time.ZoneId

class PatientAgendaUiHelpersTest {

    private val testZone = ZoneId.of("America/Argentina/Buenos_Aires")
    private val fixedNow = OffsetDateTime.parse("2026-12-20T10:00:00-03:00")

    private fun sampleAppointment(
        id: String,
        startTime: String,
        status: AppointmentStatus = AppointmentStatus.SCHEDULED,
        type: AppointmentType = AppointmentType.TELEMEDICINE,
        notes: String? = null,
        meetingUrl: String? = null,
    ) = Appointment(
        id = id,
        patientId = "patient-test",
        doctorId = "doctor-test",
        startTime = startTime,
        endTime = null,
        durationMinutes = 30,
        type = type,
        status = status,
        notes = notes,
        meetingUrl = meetingUrl,
        doctorName = "Profesional de prueba",
        doctorSpecialty = "Clínica Médica",
    )

    private fun sampleDoctor() = DoctorBookingInfo(
        id = "doc-test",
        userId = "user-doc-test",
        name = "Profesional de prueba",
        specialty = "Clínica Médica",
        licenseNumber = "MN 00000",
        consultationFee = 10000.0,
    )

    @Test
    fun `partitionPatientAppointments prioritizes joinable appointment as JOIN_NOW moment`() {
        val soonerScheduled = sampleAppointment(
            id = "apt-sooner",
            startTime = "2026-12-20T11:00:00-03:00",
            status = AppointmentStatus.SCHEDULED,
        )
        val joinableNow = sampleAppointment(
            id = "apt-joinable",
            startTime = "2026-12-20T12:00:00-03:00",
            status = AppointmentStatus.CONFIRMED,
        )

        val partition = partitionPatientAppointments(
            appointments = listOf(soonerScheduled, joinableNow),
            joinableAppointmentIds = setOf("apt-joinable"),
            now = fixedNow,
            targetZone = testZone,
        )

        assertThat(partition.moment).isEqualTo(PatientAgendaMoment.JOIN_NOW)
        assertThat(partition.nextAppointment?.id).isEqualTo("apt-joinable")
        assertThat(partition.otherUpcomingAppointments.map { it.id }).containsExactly("apt-sooner")
        assertThat(partition.pastAppointments).isEmpty()
    }

    @Test
    fun `partitionPatientAppointments orders active appointments chronologically and separates history`() {
        val laterUpcoming = sampleAppointment(
            id = "apt-later",
            startTime = "2026-12-22T15:00:00-03:00",
            status = AppointmentStatus.CONFIRMED,
        )
        val nextUpcoming = sampleAppointment(
            id = "apt-next",
            startTime = "2026-12-21T09:00:00-03:00",
            status = AppointmentStatus.SCHEDULED,
        )
        val olderPast = sampleAppointment(
            id = "apt-past-older",
            startTime = "2026-12-10T10:00:00-03:00",
            status = AppointmentStatus.COMPLETED,
        )
        val newerPast = sampleAppointment(
            id = "apt-past-newer",
            startTime = "2026-12-19T14:00:00-03:00",
            status = AppointmentStatus.CANCELLED,
        )
        val expiredScheduled = sampleAppointment(
            id = "apt-expired",
            startTime = "2026-12-20T09:00:00-03:00",
            status = AppointmentStatus.SCHEDULED,
            type = AppointmentType.CHECKUP,
        )

        val partition = partitionPatientAppointments(
            appointments = listOf(laterUpcoming, olderPast, nextUpcoming, newerPast, expiredScheduled),
            joinableAppointmentIds = emptySet(),
            now = fixedNow,
            targetZone = testZone,
        )

        assertThat(partition.moment).isEqualTo(PatientAgendaMoment.NEXT_APPOINTMENT)
        assertThat(partition.nextAppointment?.id).isEqualTo("apt-next")
        assertThat(partition.otherUpcomingAppointments.map { it.id }).containsExactly("apt-later")
        assertThat(partition.pastAppointments.map { it.id })
            .containsExactly("apt-expired", "apt-past-newer", "apt-past-older")
            .inOrder()
    }

    @Test
    fun `partitionPatientAppointments keeps IN_PROGRESS appointment active past 30 minute cutoff`() {
        val inProgress = sampleAppointment(
            id = "apt-active-call",
            startTime = "2026-12-20T09:00:00-03:00",
            status = AppointmentStatus.IN_PROGRESS,
        )

        val partition = partitionPatientAppointments(
            appointments = listOf(inProgress),
            joinableAppointmentIds = emptySet(),
            now = fixedNow,
            targetZone = testZone,
        )

        assertThat(partition.nextAppointment?.id).isEqualTo("apt-active-call")
        assertThat(partition.pastAppointments).isEmpty()
    }

    @Test
    fun `partitionPatientAppointments returns EMPTY_BOOKING when no active appointments exist`() {
        val completed = sampleAppointment(
            id = "apt-done",
            startTime = "2026-12-18T11:00:00-03:00",
            status = AppointmentStatus.COMPLETED,
        )

        val partition = partitionPatientAppointments(
            appointments = listOf(completed),
            joinableAppointmentIds = emptySet(),
            now = fixedNow,
            targetZone = testZone,
        )

        assertThat(partition.moment).isEqualTo(PatientAgendaMoment.EMPTY_BOOKING)
        assertThat(partition.nextAppointment).isNull()
        assertThat(partition.otherUpcomingAppointments).isEmpty()
        assertThat(partition.pastAppointments).hasSize(1)
    }

    @Test
    fun `resolveBookingDecisionStage guides one decision at a time`() {
        assertThat(resolveBookingDecisionStage(selectedDoctor = null, selectedSlot = null))
            .isEqualTo(BookingDecisionStage.SELECT_DOCTOR)
        assertThat(resolveBookingDecisionStage(selectedDoctor = sampleDoctor(), selectedSlot = null))
            .isEqualTo(BookingDecisionStage.SELECT_DATE_AND_SLOT)
        assertThat(resolveBookingDecisionStage(selectedDoctor = sampleDoctor(), selectedSlot = "10:00"))
            .isEqualTo(BookingDecisionStage.CONFIRM_BOOKING)
    }

    @Test
    fun `shouldAutoExpandBooking expands only once for patient with empty active agenda`() {
        assertThat(
            shouldAutoExpandBooking(
                isDoctor = false,
                isLoading = false,
                hasActiveAppointments = false,
                hasAutoExpanded = false,
            )
        ).isTrue()

        assertThat(
            shouldAutoExpandBooking(
                isDoctor = false,
                isLoading = false,
                hasActiveAppointments = true,
                hasAutoExpanded = false,
            )
        ).isFalse()

        assertThat(
            shouldAutoExpandBooking(
                isDoctor = true,
                isLoading = false,
                hasActiveAppointments = false,
                hasAutoExpanded = false,
            )
        ).isFalse()

        assertThat(
            shouldAutoExpandBooking(
                isDoctor = false,
                isLoading = false,
                hasActiveAppointments = false,
                hasAutoExpanded = true,
            )
        ).isFalse()
    }

    @Test
    fun `cleanPatientAppointmentNotes removes system boilerplate and keeps patient reason`() {
        assertThat(cleanPatientAppointmentNotes("Videoconsulta de Clínica con Profesional")).isEmpty()
        assertThat(cleanPatientAppointmentNotes("Teleconsulta de Clínica com Profissional")).isEmpty()
        assertThat(cleanPatientAppointmentNotes("Consulta programada")).isEmpty()
        assertThat(cleanPatientAppointmentNotes("[INVITADO: Test] Control de presión")).isEqualTo("Control de presión")
        assertThat(cleanPatientAppointmentNotes(null)).isEmpty()
    }
}
