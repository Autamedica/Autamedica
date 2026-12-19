package com.autamedica.android.presentation.dashboard

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorMomentResolverTest {

    private fun appointment(
        id: String,
        status: AppointmentStatus = AppointmentStatus.CONFIRMED,
    ): Appointment = Appointment(
        id = id,
        patientId = "patient-1",
        doctorId = "doctor-1",
        startTime = "2026-12-19T15:00:00Z",
        endTime = null,
        durationMinutes = 30,
        type = AppointmentType.TELEMEDICINE,
        status = status,
        notes = "Control general",
        meetingUrl = null,
    )

    @Test
    fun acceptedDispatchCallAlwaysTakesHighestPriority() {
        val next = appointment("appt-1", AppointmentStatus.IN_PROGRESS)
        val focus = resolveDoctorMomentFocus(
            acceptedDispatchRoomId = "room-99",
            nextAppointment = next,
            joinableAppointmentIds = setOf("appt-1"),
            isOnDuty = true,
            waitingQueueCount = 3,
        )

        assertThat(focus).isEqualTo(DoctorMomentFocus.RESUME_ACCEPTED_CALL)
    }

    @Test
    fun joinableAppointmentPrioritizesNextPatientFirst() {
        val next = appointment("appt-live", AppointmentStatus.CONFIRMED)
        val focus = resolveDoctorMomentFocus(
            acceptedDispatchRoomId = null,
            nextAppointment = next,
            joinableAppointmentIds = setOf("appt-live"),
            isOnDuty = true,
            waitingQueueCount = 2,
        )

        assertThat(focus).isEqualTo(DoctorMomentFocus.JOIN_ACTIVE_APPOINTMENT)
        assertThat(
            resolveDoctorMomentSectionOrder(
                focus = focus,
                isOnDuty = true,
                hasNextAppointment = true,
            ),
        ).containsExactly(
            DoctorDashboardSection.NEXT_PATIENT,
            DoctorDashboardSection.LIVE_RADAR,
            DoctorDashboardSection.TODAY_AGENDA,
            DoctorDashboardSection.QUICK_ACTIONS,
        ).inOrder()
    }

    @Test
    fun onDutyWithWaitingQueuePrioritizesRadarBeforeNonJoinableAppointment() {
        val next = appointment("appt-later", AppointmentStatus.SCHEDULED)
        val focus = resolveDoctorMomentFocus(
            acceptedDispatchRoomId = null,
            nextAppointment = next,
            joinableAppointmentIds = emptySet(),
            isOnDuty = true,
            waitingQueueCount = 1,
        )

        assertThat(focus).isEqualTo(DoctorMomentFocus.ATTEND_LIVE_RADAR)
        assertThat(
            resolveDoctorMomentSectionOrder(
                focus = focus,
                isOnDuty = true,
                hasNextAppointment = true,
            ),
        ).containsExactly(
            DoctorDashboardSection.LIVE_RADAR,
            DoctorDashboardSection.NEXT_PATIENT,
            DoctorDashboardSection.TODAY_AGENDA,
            DoctorDashboardSection.QUICK_ACTIONS,
        ).inOrder()
    }

    @Test
    fun offDutyUpcomingAppointmentPlacesNextPatientAndAgendaAheadOfQuickActions() {
        val next = appointment("appt-next", AppointmentStatus.CONFIRMED)
        val focus = resolveDoctorMomentFocus(
            acceptedDispatchRoomId = null,
            nextAppointment = next,
            joinableAppointmentIds = emptySet(),
            isOnDuty = false,
            waitingQueueCount = 0,
        )

        assertThat(focus).isEqualTo(DoctorMomentFocus.PREPARE_NEXT_APPOINTMENT)
        assertThat(
            resolveDoctorMomentSectionOrder(
                focus = focus,
                isOnDuty = false,
                hasNextAppointment = true,
            ),
        ).containsExactly(
            DoctorDashboardSection.NEXT_PATIENT,
            DoctorDashboardSection.TODAY_AGENDA,
            DoctorDashboardSection.QUICK_ACTIONS,
        ).inOrder()
    }

    @Test
    fun clearDayShowsQuickActionsFirstAndOmitsRadarWhenOffDuty() {
        val focus = resolveDoctorMomentFocus(
            acceptedDispatchRoomId = null,
            nextAppointment = null,
            joinableAppointmentIds = emptySet(),
            isOnDuty = false,
            waitingQueueCount = 0,
        )

        assertThat(focus).isEqualTo(DoctorMomentFocus.DAY_CLEAR)
        assertThat(
            resolveDoctorMomentSectionOrder(
                focus = focus,
                isOnDuty = false,
                hasNextAppointment = false,
            ),
        ).containsExactly(
            DoctorDashboardSection.QUICK_ACTIONS,
            DoctorDashboardSection.TODAY_AGENDA,
        ).inOrder()
    }

    @Test
    fun selectNextActiveAppointmentSkipsCompletedAndCancelledItems() {
        val appointments = listOf(
            appointment("done", AppointmentStatus.COMPLETED),
            appointment("cancelled", AppointmentStatus.CANCELLED),
            appointment("active", AppointmentStatus.CONFIRMED),
            appointment("later", AppointmentStatus.SCHEDULED),
        )

        assertThat(selectNextActiveAppointment(appointments)?.id).isEqualTo("active")
    }

    @Test
    fun visibleErrorPrefersPrimaryErrorAndIgnoresBlanks() {
        assertThat(resolveVisibleError("   ", "Error de sala"))
            .isEqualTo("Error de sala")
        assertThat(resolveVisibleError("Error de guardia", "Error de sala"))
            .isEqualTo("Error de guardia")
        assertThat(resolveVisibleError(null, "  ")).isNull()
    }

    @Test
    fun initialLoadingOnlyTriggersWhenEmptyAndNotRefreshing() {
        assertThat(shouldShowInitialLoading(isLoading = true, isRefreshing = false, appointments = emptyList()))
            .isTrue()
        assertThat(shouldShowInitialLoading(isLoading = true, isRefreshing = true, appointments = emptyList()))
            .isFalse()
        assertThat(
            shouldShowInitialLoading(
                isLoading = true,
                isRefreshing = false,
                appointments = listOf(appointment("a1")),
            ),
        ).isFalse()
    }
}
