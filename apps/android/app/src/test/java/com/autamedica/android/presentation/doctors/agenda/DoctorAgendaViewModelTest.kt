package com.autamedica.android.presentation.doctors.agenda

import com.autamedica.android.R
import com.autamedica.android.presentation.doctors.agenda.components.buildScheduledAppointmentWindow
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.DispatchClaimResult
import com.autamedica.android.domain.model.DoctorAvailabilitySlot
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.DoctorDutyStatus
import com.autamedica.android.domain.model.DoctorOnDutyPharmacyState
import com.autamedica.android.domain.model.DoctorPresenceConfirmation
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.DoctorStats
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.PatientDetail
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.model.PharmacyClaimResult
import com.autamedica.android.domain.model.PharmacyConsultationRequest
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.RequestStatusResponse
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.PharmacyOnDemandRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.domain.repository.TelemedicineSessionInfo
import com.google.common.truth.Truth.assertThat
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorAgendaViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private val appointmentRepository = object : AppointmentRepository {
        var createDoctorAppointmentCalled = false
        var lastCreatedNotes: String? = null
        var createDoctorAppointmentError: Throwable? = null
        val appointments = mutableListOf<Appointment>()
        val appointmentsById = mutableMapOf<String, Appointment>()

        override suspend fun getUpcomingAppointments(): Result<List<Appointment>> = Result.success(appointments)
        override suspend fun getAppointmentById(id: String): Result<Appointment> =
            appointmentsById[id]?.let { Result.success(it) }
                ?: appointments.find { it.id == id }?.let { Result.success(it) }
                ?: Result.failure(NoSuchElementException("Appointment $id not found"))
        override suspend fun updateAppointmentNotes(id: String, notes: String): Result<Unit> = Result.success(Unit)
        override suspend fun updateAppointmentStatus(id: String, status: AppointmentStatus): Result<Unit> {
            val idx = appointments.indexOfFirst { it.id == id }
            if (idx >= 0) {
                appointments[idx] = appointments[idx].copy(status = status)
            }
            return Result.success(Unit)
        }
        override suspend fun clearCachedAppointmentsForCurrentUser(): Result<Unit> = Result.success(Unit)
        override suspend fun getAvailableDoctors(specialty: String?): Result<List<DoctorBookingInfo>> = Result.success(emptyList())
        override suspend fun bookAppointment(
            doctorId: String,
            startTime: String,
            endTime: String,
            type: String,
            reason: String?,
            paymentRequired: Boolean,
        ): Result<Appointment> = Result.failure(NotImplementedError())

        override suspend fun createDoctorAppointment(
            doctorId: String,
            patientId: String?,
            startTime: String,
            endTime: String,
            type: String,
            notes: String?,
            guestName: String?,
            guestPhone: String?,
        ): Result<Appointment> {
            createDoctorAppointmentCalled = true
            lastCreatedNotes = notes
            createDoctorAppointmentError?.let { return Result.failure(it) }
            val created = Appointment(
                id = "created-appt-1",
                patientId = patientId,
                doctorId = doctorId,
                startTime = startTime,
                endTime = endTime,
                durationMinutes = 30,
                type = AppointmentType.TELEMEDICINE,
                status = AppointmentStatus.CONFIRMED,
                notes = notes,
                meetingUrl = "room-123",
            )
            appointments.add(created)
            return Result.success(created)
        }
    }

    private var persistedSlots = listOf(DoctorAvailabilitySlot(dayOfWeek = 1, startTime = "09:00", endTime = "18:00"))
    private val doctorRepository = object : DoctorRepository {
        override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> = Result.success(
            DoctorProfile(
                id = "doc-profile-1",
                userId = userId,
                specialty = "Cardiología",
                licenseNumber = "MN 54321",
                licenseType = "MN", countryCode = "AR", sssValidationStatus = "valid",
                isLicenseValidated = true, guardApproved = true, verificationStatus = "valid",
            )
        )
        override suspend fun getDoctorStats(doctorId: String): Result<DoctorStats> = Result.success(
            DoctorStats(todayAppointments = 2, pendingAppointments = 1, completedToday = 1, totalPatients = 10, weeklyAppointments = 5, cancelledToday = 0)
        )
        override suspend fun getDoctorPatients(doctorId: String): Result<List<PatientSummary>> = Result.success(
            listOf(
                PatientSummary(id = "pat-1", userId = "u-1", firstName = "Carlos", lastName = "Pérez"),
                PatientSummary(id = "pat-2", userId = "u-2", firstName = "Ana", lastName = "Gómez"),
            )
        )
        override suspend fun getPatientDetail(doctorId: String, patientId: String): Result<PatientDetail> = Result.failure(NotImplementedError())
        override suspend fun getDoctorAvailability(doctorId: String): Result<List<DoctorAvailabilitySlot>> = Result.success(persistedSlots)
        override suspend fun saveDoctorAvailability(doctorId: String, slots: List<DoctorAvailabilitySlot>): Result<Unit> = Result.success(Unit)
        override suspend fun getPatientClinicalContext(patientId: String): Result<PatientClinicalContext> = Result.success(PatientClinicalContext())
        override suspend fun resolvePatientNames(patientIds: List<String>): Result<Map<String, String>> = Result.success(
            mapOf("pat-1" to "Carlos Pérez", "pat-2" to "Ana Gómez")
        )
    }

    private val authRepository: AuthRepository = mockk(relaxed = true) {
        coEvery { getCurrentUser() } returns User(id = "user-1", email = "doctor@autamedica.com", role = UserRole.DOCTOR)
    }

    private val pharmacyOnDemandRepository = FakePharmacyOnDemandRepository()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `initial state defaults to timeline view and today selected`() = runTest {
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.isTimelineView).isTrue()
        assertThat(state.selectedDate).isEqualTo(LocalDate.now())
        assertThat(state.doctorId).isEqualTo("doc-profile-1")
    }

    @Test
    fun `toggleViewMode switches between timeline and list view`() = runTest {
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.isTimelineView).isTrue()

        viewModel.toggleViewMode()
        assertThat(viewModel.uiState.value.isTimelineView).isFalse()

        viewModel.toggleViewMode()
        assertThat(viewModel.uiState.value.isTimelineView).isTrue()
    }

    @Test
    fun `selectDate updates selectedDate in uiState`() = runTest {
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        val tomorrow = LocalDate.now().plusDays(1)
        viewModel.selectDate(tomorrow)
        assertThat(viewModel.uiState.value.selectedDate).isEqualTo(tomorrow)
    }

    @Test
    fun `guest shortcuts and submit are blocked for empty or unsaved availability`() = runTest {
        persistedSlots = emptyList()
        val vm = DoctorAgendaViewModel(appointmentRepository, doctorRepository, authRepository, pharmacyOnDemandRepository)
        advanceUntilIdle()
        vm.addSlot(1)
        vm.openCreateAppointment("10:00")
        vm.createDoctorAppointment(null, "Synthetic", null, "10:00", "10:30", "telemedicine", null)
        advanceUntilIdle()
        assertThat(vm.uiState.value.isCreateSheetOpen).isFalse()
        assertThat(appointmentRepository.createDoctorAppointmentCalled).isFalse()
    }

    @Test
    fun `an old cached record never authorizes creation after a failed identity read`() = runTest {
        val unavailable = object : DoctorRepository by doctorRepository {
            override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> =
                Result.failure(java.io.IOException("query failed"))
        }
        val vm = DoctorAgendaViewModel(appointmentRepository, unavailable, authRepository, pharmacyOnDemandRepository)
        advanceUntilIdle()
        vm.openCreateAppointment()
        vm.createDoctorAppointment(null, "Synthetic", null, "10:00", "10:30", "telemedicine", null)
        advanceUntilIdle()
        assertThat(vm.uiState.value.doctorId).isEmpty()
        assertThat(vm.uiState.value.isCreateSheetOpen).isFalse()
        assertThat(appointmentRepository.createDoctorAppointmentCalled).isFalse()
    }

    @Test
    fun `openCreateAppointment and closeCreateAppointment manage sheet state`() = runTest {
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        viewModel.openCreateAppointment("14:30")
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.isCreateSheetOpen).isTrue()
        assertThat(state.createSheetInitialTime).isEqualTo("14:30")
        assertThat(state.doctorPatients).hasSize(2)

        viewModel.closeCreateAppointment()
        assertThat(viewModel.uiState.value.isCreateSheetOpen).isFalse()
    }

    @Test
    fun `createDoctorAppointment calls repository and closes sheet on success`() = runTest {
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        viewModel.openCreateAppointment("10:00")
        advanceUntilIdle()

        viewModel.createDoctorAppointment(
            patientId = "pat-1",
            guestName = null,
            guestPhone = null,
            startTime = "2026-09-12T10:00:00Z",
            endTime = "2026-09-12T10:30:00Z",
            type = "telemedicine",
            reason = "Chequeo de rutina",
        )
        advanceUntilIdle()

        assertThat(appointmentRepository.createDoctorAppointmentCalled).isTrue()
        assertThat(viewModel.uiState.value.isCreateSheetOpen).isFalse()
        assertThat(viewModel.uiState.value.appointments).hasSize(1)
        assertThat(viewModel.uiState.value.appointments.first().id).isEqualTo("created-appt-1")
    }

    @Test
    fun `observes pharmacy on duty state correctly`() = runTest {
        val onDutyRepo = FakePharmacyOnDemandRepository(
            initialState = DoctorOnDutyPharmacyState(isOnDuty = true, guardApproved = true, waitingQueueCount = 3),
        )
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = onDutyRepo,
        )
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.pharmacyOnDutyState.isOnDuty).isTrue()
        assertThat(viewModel.uiState.value.pharmacyOnDutyState.guardApproved).isTrue()
        assertThat(viewModel.uiState.value.pharmacyOnDutyState.waitingQueueCount).isEqualTo(3)
    }

    @Test
    fun `togglePharmacyOnDuty ignores activation when doctor is not guard approved`() = runTest {
        val pendingRepo = FakePharmacyOnDemandRepository(
            initialState = DoctorOnDutyPharmacyState(isOnDuty = false, guardApproved = false),
        )
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pendingRepo,
        )
        advanceUntilIdle()

        viewModel.togglePharmacyOnDuty(true)
        advanceUntilIdle()

        assertThat(pendingRepo.toggleCalls).isEmpty()
    }

    @Test
    fun `togglePharmacyOnDuty propagates repository error for approved doctor`() = runTest {
        val approvedRepo = FakePharmacyOnDemandRepository(
            initialState = DoctorOnDutyPharmacyState(isOnDuty = false, guardApproved = true),
            toggleResult = Result.failure(
                IllegalStateException("El servidor no confirmó el estado de la guardia."),
            ),
        )
        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = approvedRepo,
        )
        advanceUntilIdle()

        viewModel.togglePharmacyOnDuty(true)
        advanceUntilIdle()

        assertThat(approvedRepo.toggleCalls).containsExactly(true)
        assertThat(viewModel.uiState.value.error).contains("no confirmó")
    }

    @Test
    fun `createDoctorAppointment surfaces localized error instead of failing silently`() = runTest {
        appointmentRepository.createDoctorAppointmentError =
            IllegalStateException("23P01: conflicting key value violates exclusion constraint appointments_doctor_no_overlap")

        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        viewModel.openCreateAppointment("17:00")
        advanceUntilIdle()

        viewModel.createDoctorAppointment(
            patientId = null,
            guestName = "Paciente Convidado",
            guestPhone = "+5511999990000",
            startTime = "2026-12-07T17:00:00-03:00",
            endTime = "2026-12-07T17:30:00-03:00",
            type = "telemedicine",
            reason = "Retorno",
        )
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.isSubmittingAppointment).isFalse()
        assertThat(viewModel.uiState.value.isCreateSheetOpen).isTrue()
        assertThat(viewModel.uiState.value.createAppointmentErrorResId)
            .isEqualTo(R.string.doctor_agenda_create_error_overlap)

        viewModel.clearCreateAppointmentError()
        assertThat(viewModel.uiState.value.createAppointmentErrorResId).isNull()

        assertThat(mapCreateAppointmentErrorResId(IllegalStateException("42501 care_country_mismatch_or_unset")))
            .isEqualTo(R.string.doctor_agenda_create_error_country)
        assertThat(mapCreateAppointmentErrorResId(IllegalStateException("42501 new row violates row-level security policy")))
            .isEqualTo(R.string.doctor_agenda_create_error_permission)
        assertThat(mapCreateAppointmentErrorResId(IllegalStateException("unexpected failure")))
            .isEqualTo(R.string.doctor_agenda_create_error_generic)
    }

    @Test
    fun `buildScheduledAppointmentWindow uses local timezone offset instead of UTC`() {
        val (spStart, spEnd) = buildScheduledAppointmentWindow(
            selectedDate = LocalDate.of(2026, 12, 7),
            hour = 17,
            minute = 0,
            durationMinutes = 30,
            zoneId = ZoneId.of("America/Sao_Paulo"),
        )
        assertThat(spStart).isEqualTo("2026-12-07T17:00:00-03:00")
        assertThat(spEnd).isEqualTo("2026-12-07T17:30:00-03:00")

        val (arStart, arEnd) = buildScheduledAppointmentWindow(
            selectedDate = LocalDate.of(2026, 12, 7),
            hour = 14,
            minute = 15,
            durationMinutes = 45,
            zoneId = ZoneId.of("America/Argentina/Buenos_Aires"),
        )
        assertThat(arStart).isEqualTo("2026-12-07T14:15:00-03:00")
        assertThat(arEnd).isEqualTo("2026-12-07T15:00:00-03:00")
    }

    @Test
    fun `agenda surfaces 1-tap presence confirmation, live attendance state and paid notices`() = runTest {
        val liveAppointment = Appointment(
            id = "agenda-live-1",
            patientId = "pat-1",
            doctorId = "doc-profile-1",
            startTime = java.time.OffsetDateTime.now().plusMinutes(10).toString(),
            endTime = null,
            durationMinutes = 30,
            type = AppointmentType.TELEMEDICINE,
            status = AppointmentStatus.CONFIRMED,
            notes = "Control",
            meetingUrl = "room-agenda-1",
        )
        appointmentRepository.appointments.clear()
        appointmentRepository.appointments.add(liveAppointment)

        val dispatchRepo = object : PharmacyDispatchRepository {
            private val emptyOffers = MutableStateFlow<List<PharmacyDispatchRequest>>(emptyList())
            override suspend fun getDoctorDutyStatus(doctorId: String): Result<DoctorDutyStatus> =
                Result.success(DoctorDutyStatus(doctorId = doctorId))
            override suspend fun setDoctorDutyStatus(
                doctorId: String,
                isOnDuty: Boolean,
                activeTiers: List<String>,
            ): Result<Unit> = Result.success(Unit)
            override suspend fun sendDoctorHeartbeat(doctorId: String): Result<Unit> = Result.success(Unit)
            override suspend fun reconfirmDoctorPresence(): Result<DoctorPresenceConfirmation> =
                Result.success(DoctorPresenceConfirmation(online = true, lastSeenAt = "2026-12-30T16:00:00Z"))
            override fun observeSearchingRequests(): StateFlow<List<PharmacyDispatchRequest>> = emptyOffers.asStateFlow()
            override suspend fun claimPharmacyRequest(requestId: String, doctorId: String): Result<DispatchClaimResult> =
                Result.failure(NotImplementedError())
            override suspend fun updateDispatchRequestStatus(requestId: String, status: String): Result<Unit> =
                Result.success(Unit)
            override suspend fun finishPharmacyRequest(doctorId: String, requestId: String): Result<Unit> =
                Result.success(Unit)
            override suspend fun createPatientDispatchRequest(
                patientDni: String,
                patientPhone: String,
                patientName: String?,
                tierRequested: String,
                symptomSummary: String?,
                patientCpf: String?,
                careCountry: String?,
                referralCode: String?,
                acceptedTeleconsultation: Boolean,
            ): Result<PharmacyDispatchRequest> = Result.failure(NotImplementedError())
            override fun observePatientRequest(requestId: String): Flow<PharmacyDispatchRequest> = flowOf()
            override suspend fun getActiveOnDutyDoctors(): Result<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> =
                Result.success(emptyList())
            override fun observeActiveOnDutyDoctors(): Flow<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> =
                flowOf(emptyList())
        }
        val telemedicineRepo = object : TelemedicineRepository {
            override suspend fun getSession(sessionId: String): Result<TelemedicineSessionInfo> =
                Result.failure(NotImplementedError())
            override suspend fun getJoinableAppointmentIds(appointments: List<Appointment>): Result<Set<String>> =
                Result.success(setOf(liveAppointment.id))
            override suspend fun getLiveAttendanceStates(
                appointments: List<Appointment>,
            ): Result<Map<String, LiveAttendanceState>> =
                Result.success(mapOf(liveAppointment.id to LiveAttendanceState.IN_ATTENDANCE))
            override suspend fun updateCallStatus(callId: String, status: String): Result<Unit> =
                Result.success(Unit)
        }
        val noticesFlow = MutableStateFlow(
            listOf(
                PortalNotification(
                    id = "paid-agenda-1",
                    userId = "user-1",
                    audience = "doctor",
                    type = "event_appointment_payment_confirmed",
                    title = "Consulta confirmada",
                    body = "Paciente confirmó consulta pagada.",
                    readAt = null,
                ),
            ),
        )
        val notificationRepo = object : NotificationRepository {
            override suspend fun registerFcmToken(token: String): Result<Unit> = Result.success(Unit)
            override suspend fun clearFcmToken(): Result<Unit> = Result.success(Unit)
            override fun getCachedToken(): String? = null
            override suspend fun getNotifications(limit: Int): Result<List<PortalNotification>> =
                Result.success(noticesFlow.value)
            override fun observeNotifications(): StateFlow<List<PortalNotification>> = noticesFlow.asStateFlow()
            override fun observeUnreadCount(): StateFlow<Int> = MutableStateFlow(1).asStateFlow()
            override suspend fun markAsRead(id: String): Result<Unit> {
                noticesFlow.value = noticesFlow.value.map {
                    if (it.id == id) it.copy(readAt = "2026-12-30T16:05:00Z") else it
                }
                return Result.success(Unit)
            }
            override suspend fun markAllAsRead(): Result<Unit> = Result.success(Unit)
            override suspend fun startRealtimeListener() {}
            override fun showLocalNotification(title: String, body: String, category: String, deepLink: String?) {}
        }

        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
            pharmacyDispatchRepository = dispatchRepo,
            telemedicineRepository = telemedicineRepo,
            notificationRepository = notificationRepo,
        )
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.liveAttendanceStates[liveAppointment.id])
            .isEqualTo(LiveAttendanceState.IN_ATTENDANCE)
        assertThat(viewModel.uiState.value.paidAppointmentNotices.map { it.id })
            .containsExactly("paid-agenda-1")

        viewModel.reconfirmPresence()
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.presenceLastConfirmedAt).isEqualTo("2026-12-30T16:00:00Z")
        assertThat(viewModel.uiState.value.presenceError).isNull()

        viewModel.markPaidAppointmentNoticeRead("paid-agenda-1")
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.paidAppointmentNotices).isEmpty()
    }

    @Test
    fun `focusAppointment selects exact paid appointment date and opens details sheet`() = runTest {
        val paidAppointment = Appointment(
            id = "paid-appt-777",
            patientId = "pat-1",
            doctorId = "doc-profile-1",
            startTime = "2027-01-15T14:30:00Z",
            endTime = "2027-01-15T15:00:00Z",
            durationMinutes = 30,
            type = AppointmentType.TELEMEDICINE,
            status = AppointmentStatus.CONFIRMED,
            notes = "Consulta pagada",
            meetingUrl = null,
        )
        appointmentRepository.appointments.add(paidAppointment)

        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        viewModel.focusAppointment("paid-appt-777")
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.selectedAppointment).isEqualTo(paidAppointment)
        assertThat(state.isDetailsSheetOpen).isTrue()
        assertThat(state.selectedDate).isEqualTo(agendaLocalDate(paidAppointment.startTime))
    }

    @Test
    fun `focusAppointment fetches by id when paid appointment is absent from upcoming list`() = runTest {
        val paidAppointment = Appointment(
            id = "paid-appt-888",
            patientId = "pat-2",
            doctorId = "doc-profile-1",
            startTime = "2027-02-20T16:00:00Z",
            endTime = "2027-02-20T16:30:00Z",
            durationMinutes = 30,
            type = AppointmentType.TELEMEDICINE,
            status = AppointmentStatus.CONFIRMED,
            notes = "Turno confirmado por pago",
            meetingUrl = null,
        )
        appointmentRepository.appointmentsById[paidAppointment.id] = paidAppointment

        val viewModel = DoctorAgendaViewModel(
            appointmentRepository = appointmentRepository,
            doctorRepository = doctorRepository,
            authRepository = authRepository,
            pharmacyOnDemandRepository = pharmacyOnDemandRepository,
        )
        advanceUntilIdle()

        viewModel.focusAppointment("paid-appt-888")
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.appointments).contains(paidAppointment)
        assertThat(state.patientNames["paid-appt-888"]).isEqualTo("Ana Gómez")
        assertThat(state.selectedAppointment).isEqualTo(paidAppointment)
        assertThat(state.isDetailsSheetOpen).isTrue()
        assertThat(state.selectedDate).isEqualTo(agendaLocalDate(paidAppointment.startTime))
    }
}

private class FakePharmacyOnDemandRepository(
    initialState: DoctorOnDutyPharmacyState = DoctorOnDutyPharmacyState(),
    var toggleResult: Result<DoctorOnDutyPharmacyState> = Result.success(initialState),
) : PharmacyOnDemandRepository {
    private val stateFlow = MutableStateFlow(initialState)
    val toggleCalls = mutableListOf<Boolean>()

    override fun observeOnDutyState(): Flow<DoctorOnDutyPharmacyState> = stateFlow

    override suspend fun getOnDutyStatus(): Result<DoctorOnDutyPharmacyState> =
        Result.success(stateFlow.value)

    override suspend fun toggleOnDuty(onDuty: Boolean): Result<DoctorOnDutyPharmacyState> {
        toggleCalls += onDuty
        return toggleResult.onSuccess { stateFlow.value = it }
    }

    override suspend fun getPendingQueue(): Result<List<PharmacyConsultationRequest>> =
        Result.success(emptyList())

    override suspend fun claimRequest(requestId: String): Result<PharmacyClaimResult> =
        Result.failure(NotImplementedError())

    override suspend fun createRequest(
        pharmacyId: String?,
        pharmacyName: String,
        patientDni: String,
        patientName: String,
        patientPhone: String,
        reason: String,
    ): Result<PharmacyConsultationRequest> = Result.failure(NotImplementedError())

    override suspend fun getRequestStatus(requestId: String): Result<RequestStatusResponse> =
        Result.failure(NotImplementedError())

    override suspend fun cancelRequest(requestId: String): Result<Unit> = Result.success(Unit)
}
