package com.autamedica.android.presentation.appointments

import com.autamedica.android.data.repository.PatientClinicStore
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AppointmentPaymentExecution
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.domain.repository.TelemedicineSessionInfo
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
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

private class TestAppointmentRepository : AppointmentRepository {
    var upcomingAppointmentsResult: Result<List<Appointment>> = Result.success(emptyList())
    var availableDoctorsResult: Result<List<DoctorBookingInfo>> = Result.success(
        listOf(
            DoctorBookingInfo(
                id = "doc-1",
                userId = "user-doc-1",
                name = "Dra. Sofía Martínez",
                specialty = "Medicina General",
                licenseNumber = "MN 12345",
                subspecialty = "Atención Primaria",
                avatarUrl = null,
                consultationFee = 15000.0,
            )
        )
    )
    var availableSlotsResult: Result<List<String>> = Result.success(listOf("09:00", "10:00", "11:00"))
    var bookAppointmentResult: Result<Appointment>? = null
    var paymentResult: Result<AppointmentPaymentExecution> =
        Result.success(AppointmentPaymentExecution(status = "approved"))
    var paymentCalls = 0
    var lastPaymentRequired: Boolean? = null
    var lastBookedDoctorId: String? = null
    var lastBookedStartTime: String? = null

    override suspend fun getUpcomingAppointments(): Result<List<Appointment>> = upcomingAppointmentsResult
    override suspend fun getAppointmentById(id: String): Result<Appointment> = Result.failure(NotImplementedError())
    override suspend fun updateAppointmentNotes(id: String, notes: String): Result<Unit> = Result.success(Unit)
    override suspend fun updateAppointmentStatus(id: String, status: AppointmentStatus): Result<Unit> = Result.success(Unit)
    override suspend fun clearCachedAppointmentsForCurrentUser(): Result<Unit> = Result.success(Unit)
    override suspend fun getAvailableDoctors(specialty: String?): Result<List<DoctorBookingInfo>> = availableDoctorsResult
    override suspend fun getAvailableSlots(doctorId: String, date: String): Result<List<String>> = availableSlotsResult

    override suspend fun bookAppointment(
        doctorId: String,
        startTime: String,
        endTime: String,
        type: String,
        reason: String?,
        paymentRequired: Boolean,
    ): Result<Appointment> {
        lastBookedDoctorId = doctorId
        lastBookedStartTime = startTime
        lastPaymentRequired = paymentRequired
        return bookAppointmentResult ?: Result.success(
            Appointment(
                id = "apt-new-123",
                patientId = "patient-1",
                doctorId = doctorId,
                startTime = startTime,
                endTime = endTime,
                durationMinutes = 45,
                type = AppointmentType.TELEMEDICINE,
                status = if (paymentRequired) AppointmentStatus.PAYMENT_PENDING else AppointmentStatus.SCHEDULED,
                notes = reason,
                meetingUrl = "room-test",
            )
        )
    }

    override suspend fun createAppointmentPayment(appointmentId: String): Result<AppointmentPaymentExecution> {
        paymentCalls += 1
        return paymentResult
    }

    override suspend fun getAppointmentPaymentStatus(appointmentId: String): Result<String?> =
        Result.success("pending")
}

private class TestAuthRepository : AuthRepository {
    override fun observeSession(): Flow<User?> = flowOf(null)
    override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> = Result.failure(NotImplementedError())
    override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> = Result.failure(NotImplementedError())
    override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> = Result.failure(NotImplementedError())
    override suspend fun logout() {}
    override suspend fun getCurrentUser(): User? = User(
        id = "user-123",
        email = "paciente@autamedica.com",
        role = UserRole.PATIENT,
        firstName = "Juan",
        lastName = "Pérez",
    )
}

private class TestTelemedicineRepository : TelemedicineRepository {
    override suspend fun getSession(sessionId: String): Result<TelemedicineSessionInfo> = Result.failure(NotImplementedError())
    override suspend fun getJoinableAppointmentIds(appointments: List<Appointment>): Result<Set<String>> = Result.success(emptySet())
    override suspend fun updateCallStatus(callId: String, status: String): Result<Unit> = Result.success(Unit)
}

@OptIn(ExperimentalCoroutinesApi::class)
class AppointmentsViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var appointmentRepository: TestAppointmentRepository
    private lateinit var authRepository: TestAuthRepository
    private lateinit var telemedicineRepository: TestTelemedicineRepository
    private lateinit var clinicStore: PatientClinicStore

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        appointmentRepository = TestAppointmentRepository()
        authRepository = TestAuthRepository()
        telemedicineRepository = TestTelemedicineRepository()
        clinicStore = PatientClinicStore(appointmentRepository, telemedicineRepository, testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun createViewModel(): AppointmentsViewModel =
        AppointmentsViewModel(clinicStore, appointmentRepository, authRepository)

    @Test
    fun `initializes with available dates and doctors, selectedDoctor is null by default`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.availableDates).isNotEmpty()
        assertThat(state.availableDoctors).isNotEmpty()
        assertThat(state.selectedDoctor).isNull()
        assertThat(state.isBookingExpanded).isFalse()
    }

    @Test
    fun `selecting a doctor loads available slots from repository`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()

        val doctor = viewModel.uiState.value.availableDoctors.first()
        viewModel.selectDoctor(doctor)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.selectedDoctor).isEqualTo(doctor)
        assertThat(state.availableSlots).containsExactly("09:00", "10:00", "11:00")
        assertThat(state.selectedSlot).isEqualTo("09:00")
    }

    @Test
    fun `selecting another date updates slots from backend`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()
        val doctor = viewModel.uiState.value.availableDoctors.first()
        viewModel.selectDoctor(doctor)
        advanceUntilIdle()

        val tomorrow = LocalDate.now().plusDays(1)
        viewModel.selectDate(tomorrow)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.selectedDate).isEqualTo(tomorrow)
        assertThat(state.availableSlots).isNotEmpty()
        assertThat(state.selectedSlot).isEqualTo(state.availableSlots.first())
    }

    @Test
    fun `toggleBookingSection expands and collapses booking section`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.isBookingExpanded).isFalse()

        viewModel.toggleBookingSection()
        assertThat(viewModel.uiState.value.isBookingExpanded).isTrue()

        viewModel.toggleBookingSection()
        assertThat(viewModel.uiState.value.isBookingExpanded).isFalse()
    }

    @Test
    fun `confirmQuickBooking creates appointment and collapses booking section`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()
        viewModel.toggleBookingSection()
        val doctor = viewModel.uiState.value.availableDoctors.first()
        viewModel.selectDoctor(doctor)
        advanceUntilIdle()

        val selectedSlot = viewModel.uiState.value.selectedSlot
        assertThat(selectedSlot).isNotNull()

        viewModel.confirmQuickBooking()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(state.isBooking).isFalse()
        assertThat(state.bookingSuccessMessage).isNotNull()
        assertThat(state.bookingErrorMessage).isNull()
        assertThat(state.isBookingExpanded).isFalse()
        assertThat(appointmentRepository.lastBookedDoctorId).isEqualTo(doctor.id)
        assertThat(appointmentRepository.lastPaymentRequired).isTrue()
        assertThat(appointmentRepository.paymentCalls).isEqualTo(1)
    }

    @Test
    fun `confirmQuickBooking keeps paid reservation pending and opens Mercado Pago checkout`() = runTest(testDispatcher) {
        appointmentRepository.paymentResult = Result.success(
            AppointmentPaymentExecution(
                status = "pending",
                checkoutUrl = "https://www.mercadopago.com/checkout/test",
            )
        )
        val viewModel = createViewModel()
        advanceUntilIdle()
        viewModel.toggleBookingSection()
        viewModel.selectDoctor(viewModel.uiState.value.availableDoctors.first())
        advanceUntilIdle()

        viewModel.confirmQuickBooking()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(appointmentRepository.lastPaymentRequired).isTrue()
        assertThat(state.checkoutUrlToLaunch).isEqualTo("https://www.mercadopago.com/checkout/test")
        assertThat(state.bookingPaymentMessage).contains("pendiente")
        assertThat(state.bookingSuccessMessage).isNull()
    }

    @Test
    fun `confirmQuickBooking does not confirm paid appointment when payment creation fails`() = runTest(testDispatcher) {
        appointmentRepository.paymentResult = Result.failure(IllegalStateException("Mercado Pago unavailable"))
        val viewModel = createViewModel()
        advanceUntilIdle()
        viewModel.toggleBookingSection()
        viewModel.selectDoctor(viewModel.uiState.value.availableDoctors.first())
        advanceUntilIdle()

        viewModel.confirmQuickBooking()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(appointmentRepository.lastPaymentRequired).isTrue()
        assertThat(state.bookingSuccessMessage).isNull()
        assertThat(state.bookingErrorMessage).contains("pendiente")
    }

    @Test
    fun `confirmQuickBooking does not call payment endpoint for free reservation`() = runTest(testDispatcher) {
        val freeDoctor = appointmentRepository.availableDoctorsResult.getOrThrow().first().copy(consultationFee = 0.0)
        appointmentRepository.availableDoctorsResult = Result.success(listOf(freeDoctor))
        val viewModel = createViewModel()
        advanceUntilIdle()
        viewModel.toggleBookingSection()
        // Select the exact zero-fee instance used by this test. PatientClinicStore
        // performs its own asynchronous initial refresh and may still hold its
        // previously loaded doctor snapshot when the fixture is replaced.
        viewModel.selectDoctor(freeDoctor)
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.selectedDoctor?.consultationFee).isEqualTo(0.0)

        viewModel.confirmQuickBooking()
        advanceUntilIdle()

        assertThat(appointmentRepository.lastPaymentRequired).isFalse()
        assertThat(appointmentRepository.paymentCalls).isEqualTo(0)
        assertThat(viewModel.uiState.value.bookingSuccessMessage).isNotNull()
    }

    @Test
    fun `confirmQuickBooking rejects doctor with null consultation fee instead of treating it as free`() = runTest(testDispatcher) {
        val unconfiguredDoctor = appointmentRepository.availableDoctorsResult.getOrThrow().first().copy(consultationFee = null)
        appointmentRepository.availableDoctorsResult = Result.success(listOf(unconfiguredDoctor))
        val viewModel = createViewModel()
        advanceUntilIdle()
        viewModel.toggleBookingSection()
        viewModel.selectDoctor(unconfiguredDoctor)
        advanceUntilIdle()

        viewModel.confirmQuickBooking()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertThat(appointmentRepository.lastBookedDoctorId).isNull()
        assertThat(appointmentRepository.paymentCalls).isEqualTo(0)
        assertThat(state.bookingSuccessMessage).isNull()
        assertThat(state.bookingErrorMessage).isNotNull()
    }

    @Test
    fun `confirmQuickBooking fails if no doctor is selected`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()
        assertThat(viewModel.uiState.value.selectedDoctor).isNull()

        viewModel.confirmQuickBooking()

        val state = viewModel.uiState.value
        assertThat(state.bookingErrorMessage).isNotNull()
        assertThat(state.bookingSuccessMessage).isNull()
    }

    @Test
    fun `dismissBookingMessages clears message banners`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()
        val doctor = viewModel.uiState.value.availableDoctors.first()
        viewModel.selectDoctor(doctor)
        advanceUntilIdle()
        viewModel.confirmQuickBooking()
        advanceUntilIdle()

        assertThat(viewModel.uiState.value.bookingSuccessMessage).isNotNull()
        viewModel.dismissBookingMessages()
        assertThat(viewModel.uiState.value.bookingSuccessMessage).isNull()
    }

    @Test
    fun `PatientClinicStore clear and syncSessionUser isolate cached doctors between accounts`() = runTest(testDispatcher) {
        val viewModel = createViewModel()
        advanceUntilIdle()
        assertThat(clinicStore.data.value.availableDoctors).hasSize(1)
        assertThat(clinicStore.data.value.availableDoctors.first().id).isEqualTo("doc-1")

        // Simula logout
        clinicStore.clear()
        assertThat(clinicStore.data.value.availableDoctors).isEmpty()
        assertThat(clinicStore.data.value.appointments).isEmpty()

        // Simula nueva cuenta BR con otro catálogo de médicos
        val brDoctor = DoctorBookingInfo(
            id = "doc-br-1",
            userId = "user-doc-br-1",
            name = "Dr. Eduardo Marques",
            specialty = "Clínica Médica",
            licenseNumber = "CRM-RS 006402",
            subspecialty = null,
            avatarUrl = null,
            consultationFee = 150.0,
        )
        appointmentRepository.availableDoctorsResult = Result.success(listOf(brDoctor))
        clinicStore.syncSessionUser("user-br-456")
        advanceUntilIdle()

        assertThat(clinicStore.data.value.availableDoctors).containsExactly(brDoctor)
        assertThat(viewModel.uiState.value.availableDoctors).containsExactly(brDoctor)
    }

    @Test
    fun `parseAppointmentDateTime converts UTC timestamps to local care timezone without +3h drift`() {
        val spZone = java.time.ZoneId.of("America/Sao_Paulo")
        val baZone = java.time.ZoneId.of("America/Argentina/Buenos_Aires")

        val brMorning = parseAppointmentDateTime("2026-12-05T12:00:00Z", targetZone = spZone)
        assertThat(brMorning).isNotNull()
        assertThat(brMorning!!.hour).isEqualTo(9)
        assertThat(brMorning.minute).isEqualTo(0)

        val arAfternoon = parseAppointmentDateTime("2026-12-05T18:00:00+00:00", targetZone = baZone)
        assertThat(arAfternoon).isNotNull()
        assertThat(arAfternoon!!.hour).isEqualTo(15)
        assertThat(arAfternoon.minute).isEqualTo(0)

        // Turno nocturno local (22:00 -03 -> 01:00Z día siguiente) debe conservar el día local
        val nightSlot = parseAppointmentDateTime("2026-12-06T01:00:00Z", targetZone = baZone)
        assertThat(nightSlot).isNotNull()
        assertThat(nightSlot!!.toLocalDate()).isEqualTo(LocalDate.of(2026, 12, 5))
        assertThat(nightSlot.hour).isEqualTo(22)
    }

    @Test
    fun `booking banners localize in Portuguese for Brazil and Spanish for Argentina`() {
        val brConfirm = formatBookingSuccessMessage(
            dateLabel = "5 de dez.",
            slot = "09:00",
            doctorName = "Dr. Eduardo",
            careCountry = "BR",
            locale = java.util.Locale("es", "AR"),
        )
        assertThat(brConfirm).contains("Consulta confirmada")
        assertThat(brConfirm).contains("09:00 h")
        assertThat(brConfirm).doesNotContain("Turno")

        val arConfirm = formatBookingSuccessMessage(
            dateLabel = "5 dic.",
            slot = "15:00",
            doctorName = "Dra. Sofía",
            careCountry = "AR",
            locale = java.util.Locale("pt", "BR"),
        )
        assertThat(arConfirm).contains("Turno confirmado")
        assertThat(arConfirm).contains("15:00 hs")

        assertThat(formatRescheduleSuccessMessage("6 de dez.", "10:00", "BR")).contains("reagendada")
        assertThat(formatCancelSuccessMessage("BR")).contains("cancelada com sucesso")
        assertThat(formatCancelSuccessMessage("AR")).contains("Turno cancelado")
    }
}