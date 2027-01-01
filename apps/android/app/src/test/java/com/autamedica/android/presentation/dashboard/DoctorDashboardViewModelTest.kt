package com.autamedica.android.presentation.dashboard

import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.DoctorDutyStatus
import com.autamedica.android.domain.model.DoctorGuardApproval
import com.autamedica.android.domain.model.DoctorOnDutyPharmacyState
import com.autamedica.android.domain.model.DoctorAccessStatus
import com.autamedica.android.domain.model.DoctorPresenceConfirmation
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.DoctorStats
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.MedicalChat
import com.autamedica.android.domain.model.MedicalMessage
import com.autamedica.android.domain.model.PatientDetail
import com.autamedica.android.domain.model.PatientProfileSnapshot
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
import com.autamedica.android.domain.repository.ChatRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.domain.repository.TelemedicineSessionInfo
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.autamedica.android.util.ConnectivityObserver
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.io.IOException

private class FakeAuthRepo(
    private val currentUser: User? = User(
        id = "user-123",
        email = "doctor@autamedica.com",
        firstName = "Dr. Eduardo",
        lastName = "Marques",
        role = UserRole.DOCTOR,
    ),
) : AuthRepository {
    override fun observeSession(): Flow<User?> = flowOf(currentUser)
    override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> = Result.success(currentUser!!)
    override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> = Result.success(currentUser!!)
    override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> =
        Result.success(UserRegistrationResult(user = currentUser, requiresEmailConfirmation = false))
    override suspend fun logout() {}
    override suspend fun getCurrentUser(): User? = currentUser
}

private class FakeDoctorRepo : DoctorRepository {
    override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> = Result.success(
        DoctorProfile(
            id = "doctor-456",
            userId = userId,
            specialty = "Cardiología",
            licenseNumber = "MN-12345",
            licenseType = "MN", countryCode = "AR", sssValidationStatus = "valid",
            isLicenseValidated = true, guardApproved = true, verificationStatus = "valid",
        )
    )
    override suspend fun getDoctorStats(doctorId: String): Result<DoctorStats> = Result.success(DoctorStats())
    override suspend fun getDoctorPatients(doctorId: String): Result<List<PatientSummary>> = Result.success(emptyList())
    override suspend fun getPatientDetail(doctorId: String, patientId: String): Result<PatientDetail> = Result.failure(NotImplementedError())
}

private class FakeAppointmentRepo : AppointmentRepository {
    override suspend fun getUpcomingAppointments(): Result<List<Appointment>> = Result.success(emptyList())
    override suspend fun getAppointmentById(id: String): Result<Appointment> = Result.failure(NotImplementedError())
    override suspend fun updateAppointmentNotes(id: String, notes: String): Result<Unit> = Result.success(Unit)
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
}

private class FakeTelemedicineRepo : TelemedicineRepository {
    override suspend fun getSession(sessionId: String): Result<TelemedicineSessionInfo> = Result.failure(NotImplementedError())
    override suspend fun getJoinableAppointmentIds(appointments: List<Appointment>): Result<Set<String>> = Result.success(emptySet())
    override suspend fun updateCallStatus(callId: String, status: String): Result<Unit> = Result.success(Unit)
}

private class FakeChatRepo : ChatRepository {
    override fun observeChats(): Flow<List<MedicalChat>> = flowOf(emptyList())
    override fun observeMessages(chatId: String): Flow<List<MedicalMessage>> = flowOf(emptyList())
    override suspend fun sendMessage(chatId: String, content: String, contentType: String): Result<Unit> = Result.success(Unit)
    override suspend fun markAsRead(chatId: String): Result<Unit> = Result.success(Unit)
    override suspend fun getTotalUnreadCount(): Result<Int> = Result.success(0)
    override suspend fun cleanup() {}
}

private class FakePharmacyDispatchRepo : PharmacyDispatchRepository {
    // These fixtures represent an administratively APPROVED clinical doctor.
    // Unapproved doctors must fail closed in production.
    override suspend fun getMyGuardApproval(): Result<DoctorGuardApproval> =
        Result.success(DoctorGuardApproval(
            approved = true,
            code = "CLINICALLY_APPROVED",
            country = "AR",
            verificationStatus = "valid",
        ))

    var dutyStatus = DoctorDutyStatus(
        doctorId = "doctor-456",
        isOnDuty = true,
        activeTiers = listOf("general"),
        currentActiveRequestId = null,
    )
    val heartbeatInvocations = mutableListOf<Long>()
    var heartbeatResponse: Result<Unit> = Result.success(Unit)
    var presenceReconfirmCount = 0
    var presenceReconfirmResponse: Result<DoctorPresenceConfirmation> = Result.success(
        DoctorPresenceConfirmation(online = true, lastSeenAt = "2026-12-30T15:00:00Z"),
    )
    val searchingRequestsFlow = MutableStateFlow<List<PharmacyDispatchRequest>>(emptyList())
    val declinedOfferIds = mutableListOf<String>()
    override suspend fun declinePharmacyOffer(offerId: String): Result<Boolean> {
        declinedOfferIds += offerId
        return Result.success(true)
    }

    override suspend fun getDoctorDutyStatus(doctorId: String): Result<DoctorDutyStatus> = Result.success(dutyStatus)
    override suspend fun setDoctorDutyStatus(doctorId: String, isOnDuty: Boolean, activeTiers: List<String>): Result<Unit> {
        dutyStatus = dutyStatus.copy(isOnDuty = isOnDuty, activeTiers = activeTiers)
        return Result.success(Unit)
    }
    override suspend fun sendDoctorHeartbeat(doctorId: String): Result<Unit> {
        heartbeatInvocations.add(System.currentTimeMillis())
        return heartbeatResponse
    }
    override suspend fun reconfirmDoctorPresence(): Result<DoctorPresenceConfirmation> {
        presenceReconfirmCount += 1
        return presenceReconfirmResponse
    }
    override fun observeSearchingRequests(): StateFlow<List<PharmacyDispatchRequest>> = searchingRequestsFlow.asStateFlow()
    override fun observeIncomingOffers(): StateFlow<List<PharmacyDispatchRequest>> = searchingRequestsFlow.asStateFlow()
    override val incomingOffers: StateFlow<List<PharmacyDispatchRequest>> get() = searchingRequestsFlow.asStateFlow()
    override suspend fun claimPharmacyRequest(requestId: String, doctorId: String): Result<com.autamedica.android.domain.model.DispatchClaimResult> =
        Result.success(com.autamedica.android.domain.model.DispatchClaimResult(success = true, code = "CLAIM_SUCCESS", cloudflareRoomId = "room-$requestId"))
    override suspend fun updateDispatchRequestStatus(requestId: String, status: String): Result<Unit> = Result.success(Unit)
    override suspend fun finishPharmacyRequest(doctorId: String, requestId: String): Result<Unit> = Result.success(Unit)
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
    override suspend fun getActiveOnDutyDoctors(): Result<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> = Result.success(emptyList())
    override fun observeActiveOnDutyDoctors(): Flow<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> = flowOf(emptyList())
}

private class FakeConnectivityObserver : ConnectivityObserver {
    val statusFlow = MutableSharedFlow<ConnectivityObserver.Status>(extraBufferCapacity = 16)
    override val status: Flow<ConnectivityObserver.Status> = statusFlow
    override var isConnected: Boolean = true
}

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorDashboardViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var authRepo: FakeAuthRepo
    private lateinit var doctorRepo: FakeDoctorRepo
    private lateinit var appointmentRepo: FakeAppointmentRepo
    private lateinit var telemedicineRepo: FakeTelemedicineRepo
    private lateinit var chatRepo: FakeChatRepo
    private lateinit var dispatchRepo: FakePharmacyDispatchRepo
    private lateinit var connectivityObserver: FakeConnectivityObserver
    private val activeViewModels = mutableListOf<DoctorDashboardViewModel>()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        authRepo = FakeAuthRepo()
        doctorRepo = FakeDoctorRepo()
        appointmentRepo = FakeAppointmentRepo()
        telemedicineRepo = FakeTelemedicineRepo()
        chatRepo = FakeChatRepo()
        dispatchRepo = FakePharmacyDispatchRepo()
        connectivityObserver = FakeConnectivityObserver()
    }

    private fun dashboardWith(repository: DoctorRepository) = DoctorDashboardViewModel(
        repository, appointmentRepo, authRepo, telemedicineRepo, chatRepo, dispatchRepo,
        connectivityObserver, testDispatcher,
    ).also { activeViewModels += it }

    @Test
    fun profileFailureFinishesCheckingAndRetryRecoversApproval() = runTest(testDispatcher) {
        var failed = true
        val repo = object : DoctorRepository by doctorRepo {
            override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> =
                if (failed) Result.failure(IOException("query failure")) else doctorRepo.getDoctorProfile(userId)
        }
        val vm = dashboardWith(repo)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.access.status).isEqualTo(DoctorAccessStatus.ERROR)
        assertThat(vm.uiState.value.isLoading).isFalse()
        assertThat(dispatchRepo.heartbeatInvocations).isEmpty()
        failed = false
        vm.refresh()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.access.status).isEqualTo(DoctorAccessStatus.APPROVED)
        assertThat(vm.uiState.value.isRefreshing).isFalse()
        failed = true
        vm.refresh()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.guardApproved).isFalse()
        assertThat(vm.uiState.value.doctorId).isEmpty()
        assertThat(vm.uiState.value.access.status).isEqualTo(DoctorAccessStatus.ERROR)
    }

    @Test
    fun hungIdentityReadTimesOutEvenWhenTheNetworkNeverReplies() = runTest(testDispatcher) {
        val vm = dashboardWith(object : DoctorRepository by doctorRepo {
            override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> =
                kotlinx.coroutines.awaitCancellation()
        })
        testScheduler.advanceTimeBy(15_001)
        assertThat(vm.uiState.value.access.status).isEqualTo(DoctorAccessStatus.ERROR)
        assertThat(vm.uiState.value.isLoading).isFalse()
        assertThat(vm.uiState.value.guardApproved).isFalse()
    }

    @Test
    fun confirmedMissingDoctorCanStartOnboardingButCannotActivateDuty() = runTest(testDispatcher) {
        val vm = dashboardWith(object : DoctorRepository by doctorRepo {
            override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> =
                Result.failure(com.autamedica.android.domain.model.DoctorProfileMissingException())
        })
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.access.status).isEqualTo(DoctorAccessStatus.CREDENTIALS_REQUIRED)
        vm.togglePharmacyOnDuty(true)
        testScheduler.runCurrent()
        assertThat(dispatchRepo.heartbeatInvocations).isEmpty()
    }

    @After
    fun tearDown() {
        // Always cancel background heartbeat/FCM jobs, including when an assertion fails.
        activeViewModels.forEach { it.viewModelScope.cancel() }
        activeViewModels.clear()
        Dispatchers.resetMain()
    }

    @Test
    fun `when on duty heartbeat sends periodically every 30s`() = runTest(testDispatcher) {
        val viewModel = DoctorDashboardViewModel(
            doctorRepository = doctorRepo,
            appointmentRepository = appointmentRepo,
            authRepository = authRepo,
            telemedicineRepository = telemedicineRepo,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()
        assertThat(dispatchRepo.heartbeatInvocations.size).isAtLeast(1)

        testScheduler.advanceTimeBy(30_000L)
        testScheduler.runCurrent()
        assertThat(dispatchRepo.heartbeatInvocations.size).isAtLeast(2)

        viewModel.viewModelScope.cancel()
    }

    @Test
    fun `heartbeat failure triggers adaptive short backoff retry`() = runTest(testDispatcher) {
        val viewModel = DoctorDashboardViewModel(
            doctorRepository = doctorRepo,
            appointmentRepository = appointmentRepo,
            authRepository = authRepo,
            telemedicineRepository = telemedicineRepo,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()
        val initialCount = dispatchRepo.heartbeatInvocations.size
        assertThat(initialCount).isAtLeast(1)

        dispatchRepo.heartbeatResponse = Result.failure(IOException("Cellular timeout"))

        testScheduler.advanceTimeBy(30_000L)
        testScheduler.runCurrent()
        val afterFailureCount = dispatchRepo.heartbeatInvocations.size
        assertThat(afterFailureCount).isEqualTo(initialCount + 1)

        // Advance 4s - adaptive backoff triggers retry within 3s ± jitter
        testScheduler.advanceTimeBy(4_000L)
        testScheduler.runCurrent()

        assertThat(dispatchRepo.heartbeatInvocations.size).isGreaterThan(afterFailureCount)

        viewModel.viewModelScope.cancel()
    }

    @Test
    fun `network reconnection triggers immediate heartbeat without waiting full 30s cycle`() = runTest(testDispatcher) {
        val viewModel = DoctorDashboardViewModel(
            doctorRepository = doctorRepo,
            appointmentRepository = appointmentRepo,
            authRepository = authRepo,
            telemedicineRepository = telemedicineRepo,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()
        val initialCount = dispatchRepo.heartbeatInvocations.size
        assertThat(initialCount).isAtLeast(1)

        connectivityObserver.statusFlow.tryEmit(ConnectivityObserver.Status.Lost)
        testScheduler.advanceTimeBy(5_000L)
        testScheduler.runCurrent()

        val countBeforeReconnect = dispatchRepo.heartbeatInvocations.size

        // Phone regains network
        connectivityObserver.statusFlow.tryEmit(ConnectivityObserver.Status.Available)
        testScheduler.runCurrent()

        assertThat(dispatchRepo.heartbeatInvocations.size).isGreaterThan(countBeforeReconnect)

        viewModel.viewModelScope.cancel()
    }

    @Test
    fun `incoming dispatch offers from pharmacyDispatchRepository are delivered to doctor immediately when on duty`() = runTest(testDispatcher) {
        val viewModel = DoctorDashboardViewModel(
            doctorRepository = doctorRepo,
            appointmentRepository = appointmentRepo,
            authRepository = authRepo,
            telemedicineRepository = telemedicineRepo,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()

        val incomingRequest = PharmacyDispatchRequest(
            id = "req-real-999",
            offerId = "offer-owned-999",
            offerExpiresAt = java.time.OffsetDateTime.now().plusSeconds(30).toString(),
            careCountry = "AR",
            patientDni = "30111222",
            patientPhone = "+5491199887766",
            patientName = "Carlos Tevez",
            tierRequested = "general",
            symptomSummary = "Dolor lumbar agudo tras esfuerzo físico",
            status = "searching",
            cloudflareRoomId = "cf-room-general-999",
            createdAt = java.time.OffsetDateTime.now().toString(),
        )

        dispatchRepo.searchingRequestsFlow.value = listOf(incomingRequest)
        testScheduler.runCurrent()

        val state = viewModel.uiState.value
        assertThat(state.simulatedDispatchAlert).isNotNull()
        assertThat(state.simulatedDispatchAlert?.id).isEqualTo("req-real-999")
        assertThat(state.simulatedDispatchAlert?.patientName).isEqualTo("Carlos Tevez")
        assertThat(state.liveWaitingQueue).hasSize(1)
        assertThat(state.liveWaitingQueue.first().id).isEqualTo("req-real-999")

        // Dismiss alert
        viewModel.dismissDispatchAlert("req-real-999")
        testScheduler.runCurrent()

        assertThat(viewModel.uiState.value.simulatedDispatchAlert).isNull()
        assertThat(dispatchRepo.declinedOfferIds).containsExactly("offer-owned-999")

        viewModel.viewModelScope.cancel()
    }

    @Test
    fun `session logout cancels in-flight dashboard load before getDoctorStats runs`() = runTest(testDispatcher) {
        val doctorUser = User(
            id = "user-123",
            email = "doctor@example.invalid",
            firstName = "Dra. Sintetica",
            lastName = "Prueba",
            role = UserRole.DOCTOR,
        )
        val sessionFlow = MutableStateFlow<User?>(doctorUser)
        val reactiveAuthRepo = object : AuthRepository {
            override fun observeSession(): Flow<User?> = sessionFlow
            override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> =
                Result.success(doctorUser)
            override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> =
                Result.success(doctorUser)
            override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> =
                Result.success(UserRegistrationResult(user = doctorUser, requiresEmailConfirmation = false))
            override suspend fun logout() {
                sessionFlow.value = null
            }
            override suspend fun getCurrentUser(): User? = sessionFlow.value
        }

        val profileGate = CompletableDeferred<Result<User>>()
        val suspendingProfileRepo = object : ProfileRepository {
            override suspend fun getProfile(): Result<User> = profileGate.await()
            override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> = Result.success(null)
            override suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User> =
                Result.success(doctorUser)
            override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit> =
                Result.success(Unit)
        }

        var statsCalls = 0
        val countingDoctorRepo = object : DoctorRepository by doctorRepo {
            override suspend fun getDoctorStats(doctorId: String): Result<DoctorStats> {
                statsCalls += 1
                return Result.success(DoctorStats())
            }
        }

        val viewModel = DoctorDashboardViewModel(
            doctorRepository = countingDoctorRepo,
            appointmentRepository = appointmentRepo,
            authRepository = reactiveAuthRepo,
            telemedicineRepository = telemedicineRepo,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
            profileRepository = suspendingProfileRepo,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()
        assertThat(viewModel.uiState.value.doctorId).isEqualTo("doctor-456")
        assertThat(statsCalls).isEqualTo(0)

        // Doctor logs out while canonical profile lookup is still in flight
        sessionFlow.value = null
        testScheduler.runCurrent()

        profileGate.complete(Result.success(doctorUser))
        testScheduler.runCurrent()

        assertThat(statsCalls).isEqualTo(0)
        assertThat(viewModel.uiState.value.doctorId).isEmpty()
        assertThat(viewModel.uiState.value.statsAvailable).isFalse()
        assertThat(viewModel.uiState.value.access.status).isEqualTo(DoctorAccessStatus.ERROR)

        viewModel.viewModelScope.cancel()
    }

    @Test
    fun `saveWhatsAppPhone updates live 3-step activation checklist and rejects short inputs`() = runTest(testDispatcher) {
        var persistedPhone: String? = null
        val doctorUser = User(
            id = "user-123",
            email = "doctor@autamedica.com",
            firstName = "Eduardo",
            lastName = "Marques",
            phone = null,
            role = UserRole.DOCTOR,
        )
        val profileRepo = object : ProfileRepository {
            override suspend fun getProfile(): Result<User> = Result.success(doctorUser.copy(phone = persistedPhone))
            override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> = Result.success(null)
            override suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User> {
                persistedPhone = phone
                return Result.success(doctorUser.copy(firstName = firstName, lastName = lastName, phone = phone))
            }
            override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit> =
                Result.success(Unit)
        }

        val viewModel = DoctorDashboardViewModel(
            doctorRepository = doctorRepo,
            appointmentRepository = appointmentRepo,
            authRepository = authRepo,
            telemedicineRepository = telemedicineRepo,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
            profileRepository = profileRepo,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()
        assertThat(viewModel.uiState.value.activationChecklist.totalCount).isEqualTo(3)
        assertThat(viewModel.uiState.value.activationChecklist.completedCount).isEqualTo(0)

        viewModel.saveWhatsAppPhone("1234")
        testScheduler.runCurrent()
        assertThat(persistedPhone).isNull()
        assertThat(viewModel.uiState.value.whatsAppPhoneError).isNotNull()

        var callbackInvoked = false
        viewModel.saveWhatsAppPhone("+54 9 11 5555-6666") { callbackInvoked = true }
        testScheduler.runCurrent()

        assertThat(callbackInvoked).isTrue()
        assertThat(persistedPhone).isEqualTo("+5491155556666")
        assertThat(viewModel.uiState.value.userPhone).isEqualTo("+5491155556666")
        assertThat(viewModel.uiState.value.activationChecklist.completedCount).isEqualTo(1)
        assertThat(viewModel.uiState.value.whatsAppPhoneError).isNull()

        viewModel.viewModelScope.cancel()
    }

    @Test
    fun `reconfirmPresence, live attendance states and paid appointment notices update dashboard state`() = runTest(testDispatcher) {
        val paidNotice = PortalNotification(
            id = "notif-paid-1",
            userId = "user-123",
            audience = "doctor",
            category = "appointment",
            type = "event_appointment_payment_confirmed",
            title = "Consulta confirmada",
            body = "Paciente confirmó turno de hoy.",
            readAt = null,
        )
        val notificationsFlow = MutableStateFlow(listOf(paidNotice))
        val markedReadIds = mutableListOf<String>()
        val fakeNotificationRepo = object : NotificationRepository {
            override suspend fun registerFcmToken(token: String): Result<Unit> = Result.success(Unit)
            override suspend fun clearFcmToken(): Result<Unit> = Result.success(Unit)
            override fun getCachedToken(): String? = null
            override suspend fun getNotifications(limit: Int): Result<List<PortalNotification>> =
                Result.success(notificationsFlow.value)
            override fun observeNotifications(): StateFlow<List<PortalNotification>> = notificationsFlow.asStateFlow()
            override fun observeUnreadCount(): StateFlow<Int> = MutableStateFlow(1).asStateFlow()
            override suspend fun markAsRead(id: String): Result<Unit> {
                markedReadIds += id
                notificationsFlow.value = notificationsFlow.value.map {
                    if (it.id == id) it.copy(readAt = "2026-12-30T15:01:00Z") else it
                }
                return Result.success(Unit)
            }
            override suspend fun markAllAsRead(): Result<Unit> = Result.success(Unit)
            override suspend fun startRealtimeListener() {}
            override fun showLocalNotification(title: String, body: String, category: String, deepLink: String?) {}
        }

        val liveAppointment = Appointment(
            id = "apt-live-1",
            patientId = "pat-1",
            doctorId = "doctor-456",
            startTime = java.time.OffsetDateTime.now().plusMinutes(5).toString(),
            endTime = null,
            durationMinutes = 30,
            type = AppointmentType.TELEMEDICINE,
            status = AppointmentStatus.CONFIRMED,
            notes = "Control",
            meetingUrl = "room-live-1",
        )
        val appointmentsWithLive = object : AppointmentRepository by appointmentRepo {
            override suspend fun getUpcomingAppointments(): Result<List<Appointment>> =
                Result.success(listOf(liveAppointment))
        }
        var liveStates = mapOf(liveAppointment.id to LiveAttendanceState.WAITING_DOCTOR)
        val telemedicineWithLive = object : TelemedicineRepository by telemedicineRepo {
            override suspend fun getJoinableAppointmentIds(appointments: List<Appointment>): Result<Set<String>> =
                Result.success(setOf(liveAppointment.id))
            override suspend fun getLiveAttendanceStates(
                appointments: List<Appointment>,
            ): Result<Map<String, LiveAttendanceState>> =
                Result.success(liveStates)
        }

        val viewModel = DoctorDashboardViewModel(
            doctorRepository = doctorRepo,
            appointmentRepository = appointmentsWithLive,
            authRepository = authRepo,
            telemedicineRepository = telemedicineWithLive,
            chatRepository = chatRepo,
            pharmacyDispatchRepository = dispatchRepo,
            connectivityObserver = connectivityObserver,
            ioDispatcher = testDispatcher,
            notificationRepository = fakeNotificationRepo,
        )
        activeViewModels += viewModel

        testScheduler.runCurrent()

        assertThat(viewModel.uiState.value.liveAttendanceStates[liveAppointment.id])
            .isEqualTo(LiveAttendanceState.WAITING_DOCTOR)
        assertThat(viewModel.uiState.value.paidAppointmentNotices.map { it.id })
            .containsExactly("notif-paid-1")

        liveStates = mapOf(liveAppointment.id to LiveAttendanceState.IN_ATTENDANCE)
        viewModel.refreshLiveAttendance()
        assertThat(viewModel.uiState.value.liveAttendanceStates[liveAppointment.id])
            .isEqualTo(LiveAttendanceState.IN_ATTENDANCE)
        liveStates = emptyMap()
        viewModel.refreshLiveAttendance()
        assertThat(viewModel.uiState.value.liveAttendanceStates).isEmpty()
        assertThat(viewModel.uiState.value.joinableAppointmentIds).containsExactly(liveAppointment.id)

        viewModel.reconfirmPresence()
        testScheduler.runCurrent()
        assertThat(dispatchRepo.presenceReconfirmCount).isEqualTo(1)
        assertThat(viewModel.uiState.value.presenceLastConfirmedAt).isEqualTo("2026-12-30T15:00:00Z")
        assertThat(viewModel.uiState.value.presenceError).isNull()

        viewModel.markPaidAppointmentNoticeRead("notif-paid-1")
        testScheduler.runCurrent()
        assertThat(markedReadIds).containsExactly("notif-paid-1")
        assertThat(viewModel.uiState.value.paidAppointmentNotices).isEmpty()

        viewModel.viewModelScope.cancel()
    }
}
