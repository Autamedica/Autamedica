package com.autamedica.android.presentation.pharmacy

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.DispatchClaimResult
import com.autamedica.android.domain.model.DoctorDutyStatus
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.PharmacyConsultationStatus
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PharmacyQueueStatus
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.DispatchCheckoutResult
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import java.time.Instant
import kotlinx.coroutines.cancel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

private class FakeAuthRepository(var user: User? = null) : AuthRepository {
    override fun observeSession(): Flow<User?> = flowOf(user)
    override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> =
        user?.let { Result.success(it) } ?: Result.failure(Exception("No user"))
    override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> =
        user?.let { Result.success(it) } ?: Result.failure(Exception("No user"))
    override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> =
        Result.success(UserRegistrationResult(user, false))
    override suspend fun logout() { user = null }
    override suspend fun getCurrentUser(): User? = user
}

private class FakeProfileRepository(
    var user: User? = null,
    var snapshot: PatientProfileSnapshot? = null,
    var careCountry: String? = null,
    var getCareCountryResult: Result<String?>? = null,
    var persistCountryResult: Result<String>? = null,
    var operationLog: MutableList<String>? = null,
) : ProfileRepository {
    val persistedCountries = mutableListOf<String>()
    override suspend fun getProfile(): Result<User> =
        user?.let { Result.success(it) } ?: Result.failure(Exception("No profile"))
    override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> =
        Result.success(snapshot)
    override suspend fun getCareCountry(): Result<String?> =
        getCareCountryResult ?: Result.success(careCountry)
    override suspend fun persistCareCountry(country: String): Result<String> {
        persistedCountries += country
        operationLog?.add("persist:$country")
        val result = persistCountryResult ?: Result.success(country)
        result.onSuccess { careCountry = it }
        return result
    }
    override suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User> =
        user?.let { Result.success(it) } ?: Result.failure(Exception("No profile"))
    override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit> =
        Result.success(Unit)
}

private class FakePharmacyDispatchRepository(
    val requestFlow: MutableStateFlow<PharmacyDispatchRequest?> = MutableStateFlow(null),
) : PharmacyDispatchRepository {
    var createResult: Result<PharmacyDispatchRequest> = Result.failure(Exception("Not set"))
    var createCount: Int = 0
    var operationLog: MutableList<String>? = null
    var lastCreatedDni: String? = null
    var lastCreatedPhone: String? = null
    var lastCreatedName: String? = null
    var lastCreatedTier: String? = null
    var lastCreatedSummary: String? = null
    var lastCreatedCountry: String? = null
    var lastReferralCode: String? = null
    val statusUpdates = mutableListOf<Pair<String, String>>()
    var cancelResult: Result<Boolean> = Result.success(true)
    var checkoutResult: Result<DispatchCheckoutResult> = Result.success(DispatchCheckoutResult("pending","https://www.mercadopago.com.br/checkout"))
    var paymentStatusResult: Result<DispatchCheckoutResult> = Result.success(DispatchCheckoutResult("not_started"))
    var paymentCheckCount: Int = 0
    var activeRequestResult: Result<PharmacyDispatchRequest?> = Result.success(null)
    val cancellationAttempts = mutableListOf<String>()

    var checkoutGate: CompletableDeferred<Unit>? = null
    var checkoutCount = 0
    override suspend fun startDispatchCheckout(
        requestId: String,
        expectedExternalAmountCents: Long?,
    ): Result<DispatchCheckoutResult> {
        checkoutCount++
        checkoutGate?.await()
        return checkoutResult
    }

    override suspend fun getActivePatientDispatchRequest(): Result<PharmacyDispatchRequest?> = activeRequestResult

    override suspend fun getDispatchPaymentStatus(requestId: String): Result<DispatchCheckoutResult> {
        paymentCheckCount++
        return paymentStatusResult
    }

    override suspend fun cancelPatientDispatchRequest(requestId: String): Result<Boolean> {
        cancellationAttempts.add(requestId)
        return cancelResult
    }

    override suspend fun getDoctorDutyStatus(doctorId: String): Result<DoctorDutyStatus> =
        Result.success(DoctorDutyStatus(doctorId = doctorId))

    override suspend fun setDoctorDutyStatus(
        doctorId: String,
        isOnDuty: Boolean,
        activeTiers: List<String>,
    ): Result<Unit> = Result.success(Unit)

    override suspend fun sendDoctorHeartbeat(doctorId: String): Result<Unit> = Result.success(Unit)

    override fun observeSearchingRequests(): StateFlow<List<PharmacyDispatchRequest>> =
        MutableStateFlow(emptyList())

    override suspend fun claimPharmacyRequest(
        requestId: String,
        doctorId: String,
    ): Result<DispatchClaimResult> =
        Result.success(DispatchClaimResult(success = true, code = "MATCH_SUCCESSFUL", requestId = requestId))

    override suspend fun updateDispatchRequestStatus(
        requestId: String,
        status: String,
    ): Result<Unit> {
        statusUpdates.add(requestId to status)
        return Result.success(Unit)
    }

    override suspend fun finishPharmacyRequest(
        doctorId: String,
        requestId: String,
    ): Result<Unit> = Result.success(Unit)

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
    ): Result<PharmacyDispatchRequest> {
        createCount++
        operationLog?.add("create:$careCountry")
        lastCreatedDni = patientDni
        lastCreatedPhone = patientPhone
        lastCreatedName = patientName
        lastCreatedTier = tierRequested
        lastCreatedSummary = symptomSummary
        lastCreatedCountry = careCountry
        lastReferralCode = referralCode
        createResult.getOrNull()?.let { requestFlow.value = it }
        return createResult
    }

    val activeDoctorsFlow: MutableStateFlow<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> = MutableStateFlow(emptyList())

    override fun observePatientRequest(requestId: String): Flow<PharmacyDispatchRequest> =
        requestFlow.filterNotNull()

    override suspend fun getActiveOnDutyDoctors(): Result<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> =
        Result.success(activeDoctorsFlow.value)

    override fun observeActiveOnDutyDoctors(): Flow<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> =
        activeDoctorsFlow
}

@OptIn(ExperimentalCoroutinesApi::class)
class PharmacyIntakeViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var authRepo: FakeAuthRepository
    private lateinit var profileRepo: FakeProfileRepository
    private lateinit var pharmacyRepo: FakePharmacyDispatchRepository
    private val activeViewModels = mutableListOf<PharmacyIntakeViewModel>()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        authRepo = FakeAuthRepository()
        profileRepo = FakeProfileRepository()
        pharmacyRepo = FakePharmacyDispatchRepository()
    }

    @After
    fun tearDown() {
        // Intake status/payment polling intentionally remains active while a request is pending.
        // Stop every ViewModel even when an assertion fails, so runTest can finish deterministically.
        activeViewModels.forEach { it.viewModelScope.cancel() }
        activeViewModels.clear()
        Dispatchers.resetMain()
    }

    @Test
    fun `intake failures distinguish profile session permission and network errors`() {
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("care_country_or_patient_profile_required")
        )).contains("perfil de paciente")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("care_country_dispatch_mismatch")
        )).contains("país")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Guest dispatch API rejected intake (HTTP 401)")
        )).contains("sesión")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("permission denied for function")
        )).contains("autorizar")
        assertThat(classifyIntakeCreationFailure(
            java.net.UnknownHostException("unable to resolve host")
        )).contains("conexión")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Unexpected database rejection: private information")
        )).doesNotContain("private information")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Guest dispatch API rejected intake (HTTP 409) [no_doctors_available_now]")
        )).isEqualTo("pharmacy_flow_error_no_doctors (Código: no_doctors_available_now)")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Guest dispatch API rejected intake (HTTP 400) [lgpd_consent_required]")
        )).isEqualTo("pharmacy_error_lgpd_required (Código: lgpd_consent_required)")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Guest dispatch API rejected intake (HTTP 503) [doctor_availability_unavailable]")
        )).contains("(Código: doctor_availability_unavailable)")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Guest dispatch API rejected intake (HTTP 403) [patient_inactive_or_country_mismatch]")
        )).contains("país")
        assertThat(classifyIntakeCreationFailure(
            IllegalStateException("Guest dispatch API rejected intake (HTTP 503) [pharmacy_express_payments_disabled]")
        )).contains("temporalmente")
    }

    @Test
    fun `intake submission exposes actionable profile error without submitting twice`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo, profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onCountrySelected("AR")
        vm.onPatientNameChanged("Paciente de prueba")
        vm.onPatientDniChanged("12345678")
        vm.onPatientPhoneChanged("+5491198765432")
        vm.onReasonTextChanged("Consulta general")
        pharmacyRepo.createResult = Result.failure(
            IllegalStateException("care_country_or_patient_profile_required")
        )
        assertThat(vm.uiState.value.isFormValid).isTrue()
        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.error).contains("perfil de paciente")
        assertThat(vm.uiState.value.error).doesNotContain("conexión")
        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.isSubmitting).isFalse()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `logged in user autofills patientName, phone, and DNI from profile`() = runTest(testDispatcher) {
        val testUser = User(
            id = "user-abc",
            email = "paciente@autamedica.com",
            firstName = "Carlos",
            lastName = "Gómez",
            phone = "+5491155554321",
            role = UserRole.PATIENT,
        )
        val testSnapshot = PatientProfileSnapshot(
            dni = "35123456",
        )
        authRepo.user = testUser
        profileRepo.user = testUser
        profileRepo.snapshot = testSnapshot

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("pharmacyId" to "farmacia-central")),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm

        advanceUntilIdle()

        val state = vm.uiState.value
        assertThat(state.isAuthenticated).isTrue()
        assertThat(state.patientName).isEqualTo("Carlos Gómez")
        assertThat(state.patientPhone).isEqualTo("+5491155554321")
        assertThat(state.patientDni).isEqualTo("35123456")
        assertThat(state.pharmacyId).isEqualTo("farmacia-central")
        assertThat(state.isLoadingProfile).isFalse()
    }

    @Test
    fun authenticatedCountryIsPersistedBeforeDispatchCreation() = runTest(testDispatcher) {
        val user = User(
            id = "patient-country-user",
            email = "patient@autamedica.test",
            firstName = "Paciente",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        authRepo.user = user
        profileRepo.user = user
        profileRepo.snapshot = PatientProfileSnapshot(dni = "28999888")
        val operations = mutableListOf<String>()
        profileRepo.operationLog = operations
        pharmacyRepo.operationLog = operations
        pharmacyRepo.createResult = Result.success(
            PharmacyDispatchRequest(
                id = "req-country-confirmed",
                patientDni = "28999888",
                patientPhone = "+5491122334455",
                patientName = "Paciente",
                tierRequested = "general",
                status = "searching",
                cloudflareRoomId = "cf-room-country-confirmed",
                createdAt = "2026-11-19T00:00:00Z",
                careCountry = "AR",
            )
        )

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonTextChanged("Consulta de prueba")
        vm.onCountrySelected("AR")

        assertThat(vm.uiState.value.isPersistingCareCountry).isTrue()
        vm.submitRequest()
        assertThat(pharmacyRepo.createCount).isEqualTo(0)

        testScheduler.runCurrent()
        assertThat(vm.uiState.value.careCountryPersisted).isTrue()
        assertThat(profileRepo.persistedCountries).containsExactly("AR")

        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.createCount).isEqualTo(1)
        assertThat(vm.uiState.value.activeRequestId).isEqualTo("req-country-confirmed")
        assertThat(operations).containsExactly("persist:AR", "create:AR").inOrder()
        vm.viewModelScope.cancel()
    }

    @Test
    fun authorization42501DuringCountryPersistenceRetainsPatientContextAndBlocksDispatch() = runTest(testDispatcher) {
        val user = User(
            id = "patient-country-denied",
            email = "patient@autamedica.test",
            firstName = "Paciente",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        authRepo.user = user
        profileRepo.user = user
        profileRepo.snapshot = PatientProfileSnapshot(dni = "28999888")
        profileRepo.persistCountryResult = Result.failure(
            IllegalStateException("42501 care_country_or_patient_profile_required")
        )

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente persistencia")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonTextChanged("Renovación de receta")
        vm.onCountrySelected("AR")
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.error).isNotNull()
        assertThat(vm.uiState.value.patientName).isEqualTo("Paciente persistencia")
        assertThat(vm.uiState.value.patientDni).isEqualTo("28999888")
        assertThat(vm.uiState.value.reasonText).isEqualTo("Renovación de receta")
        assertThat(vm.uiState.value.careCountryPersisted).isFalse()
        assertThat(pharmacyRepo.createCount).isEqualTo(0)

        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.createCount).isEqualTo(0)
        assertThat(vm.uiState.value.patientName).isEqualTo("Paciente persistencia")
        assertThat(vm.uiState.value.activeRequestId).isNull()
        vm.viewModelScope.cancel()
    }

    @Test
    fun authorization42501FromDispatchInsertRetainsTheCompleteIntakeForm() = runTest(testDispatcher) {
        val user = User(
            id = "patient-dispatch-denied",
            email = "patient@autamedica.test",
            firstName = "Paciente",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        authRepo.user = user
        profileRepo.user = user
        profileRepo.snapshot = PatientProfileSnapshot(dni = "28999888")
        pharmacyRepo.createResult = Result.failure(
            IllegalStateException("42501 permission denied for pharmacy_dispatch_requests")
        )

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente despacho")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonTextChanged("Renovación de receta")
        vm.onCountrySelected("AR")
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.careCountryPersisted).isTrue()
        vm.submitRequest()
        testScheduler.runCurrent()

        assertThat(pharmacyRepo.createCount).isEqualTo(1)
        assertThat(vm.uiState.value.error).contains("autorizar")
        assertThat(vm.uiState.value.patientName).isEqualTo("Paciente despacho")
        assertThat(vm.uiState.value.patientDni).isEqualTo("28999888")
        assertThat(vm.uiState.value.patientPhone).isEqualTo("+5491122334455")
        assertThat(vm.uiState.value.reasonText).isEqualTo("Renovación de receta")
        assertThat(vm.uiState.value.careCountry).isEqualTo("AR")
        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.isSubmitting).isFalse()
        vm.viewModelScope.cancel()
    }

    @Test
    fun returningFromVideoPreservesRequestAndRefreshesCompletedStatusWithoutRejoining() = runTest(testDispatcher) {
        val created = PharmacyDispatchRequest(
            id = "req-video-return",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "Paciente video",
            tierRequested = "general",
            status = "searching",
            cloudflareRoomId = "cf-room-video-return",
            createdAt = "2026-11-19T00:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(created)
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente video")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonTextChanged("Consulta de prueba")
        vm.onCountrySelected("AR")
        vm.submitRequest()
        testScheduler.runCurrent()

        pharmacyRepo.requestFlow.value = created.copy(status = "in_call")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.readyToJoinCall).isTrue()

        vm.onCallNavigated()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.roomId).isEqualTo(created.cloudflareRoomId)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.IN_CALL)
        assertThat(vm.uiState.value.hasJoinedCall).isTrue()
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()

        vm.refreshActiveRequest()
        pharmacyRepo.requestFlow.value = created.copy(status = "completed")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.COMPLETED)
        assertThat(vm.uiState.value.statusNotice).isEqualTo("pharmacy_flow_notice_completed")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `unauthenticated user has empty autofill and isAuthenticated false`() = runTest(testDispatcher) {
        authRepo.user = null
        profileRepo.user = null
        profileRepo.snapshot = null

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm

        advanceUntilIdle()

        val state = vm.uiState.value
        assertThat(state.isAuthenticated).isFalse()
        assertThat(state.patientName).isEmpty()
        assertThat(state.patientPhone).isEmpty()
        assertThat(state.patientDni).isEmpty()
        assertThat(state.isLoadingProfile).isFalse()
    }

    @Test
    fun `Jordan QR presets Brazil and forwards referral code to signed dispatch`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN")),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        assertThat(vm.uiState.value.careCountry).isEqualTo("BR")
        vm.onCountrySelected("AR")
        assertThat(vm.uiState.value.careCountry).isEqualTo("BR")
        vm.onPatientNameChanged("Paciente brasileiro")
        vm.onPatientPhoneChanged("+5551987654321")
        vm.onPatientDniChanged("52998224725")
        vm.onLgpdConsentChanged(true)
        vm.onReasonTextChanged("Consulta geral")
        pharmacyRepo.createResult = Result.success(
            PharmacyDispatchRequest(
                id = "guest-jordan-br", patientDni = "52998224725",
                patientPhone = "+5551987654321", patientName = "Paciente brasileiro",
                tierRequested = "general", status = "searching",
                cloudflareRoomId = "cf-room-br", createdAt = "2026-11-05T18:00:00Z",
                careCountry = "BR",
            )
        )
        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.lastCreatedCountry).isEqualTo("BR")
        assertThat(pharmacyRepo.lastReferralCode).isEqualTo("JORDAN")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `explicit QR market initializes guest clinical jurisdiction independently of language`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN", "careCountry" to "AR")),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        assertThat(vm.uiState.value.careCountry).isEqualTo("AR")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `saved patient jurisdiction overrides the default Jordan Brazil market`() = runTest(testDispatcher) {
        authRepo.user = User(
            id = "patient-jordan-ar",
            email = "paciente.ar@example.test",
            firstName = "Paciente",
            lastName = "Argentina",
            phone = "+5491122223333",
            role = UserRole.PATIENT,
        )
        profileRepo.user = authRepo.user
        profileRepo.careCountry = "AR"

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN", "careCountry" to "BR")),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        assertThat(vm.uiState.value.careCountry).isEqualTo("AR")
        vm.viewModelScope.cancel()
    }

    @Test
    fun foreignIdentityNeverSelectsACurrencyOrBypassesConsent() {
        val state = PharmacyIntakeUiState(
            patientName = "Synthetic",
            patientPhone = "00000000",
            patientDni = "12345678",
            reasonText = "Consulta",
            careCountry = "BR",
        )
        assertThat(state.isFormValid).isFalse()
        assertThat(state.copy(hasAcceptedLgpdConsent = true).isFormValid).isTrue()
        assertThat(state.copy(careCountry = "AR", patientDni = "12345678909").isFormValid).isTrue()
        assertThat(state.copy(careCountry = "AR", patientDni = "11111111111").isFormValid).isFalse()
        val request = PharmacyDispatchRequest(
            id = "fixture", patientDni = "12345678", patientPhone = "00000000",
            cloudflareRoomId = "", createdAt = "", careCountry = "BR", currency = "BRL", priceMinor = 7900,
        )
        assertThat(request.matchesMarket("BR")).isTrue()
        assertThat(request.matchesMarket("AR")).isFalse()
        assertThat(request.copy(currency = "ARS").matchesMarket("BR")).isFalse()
        assertThat(request.copy(careCountry = "AR").matchesMarket("AR")).isFalse()
    }

    @Test
    fun `brazil form accepts CPF and passes explicit country`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("PACIENTE DEMO")
        vm.onPatientPhoneChanged("+5551987654321")
        vm.onReasonTextChanged("Consulta de demonstração")
        vm.onCountrySelected("BR")
        vm.onPatientDniChanged("52998224725")
        vm.onLgpdConsentChanged(true)
        assertThat(vm.uiState.value.isFormValid).isTrue()

        pharmacyRepo.createResult = Result.success(
            PharmacyDispatchRequest(
                id = "guest-br-synthetic",
                patientDni = "",
                patientPhone = "+5551987654321",
                patientName = "PACIENTE DEMO",
                tierRequested = "general",
                status = "searching",
                cloudflareRoomId = "cf-room-general-demo",
                createdAt = "2026-11-04T12:00:00Z",
            )
        )
        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.lastCreatedCountry).isEqualTo("BR")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `reason chip selection populates reason text and chip state`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onReasonChipSelected("Renovación de Receta")
        assertThat(vm.uiState.value.selectedReasonChip).isEqualTo("Renovación de Receta")
        assertThat(vm.uiState.value.reasonText).isEqualTo("Renovación de Receta")
        assertThat(vm.uiState.value.effectiveReason).isEqualTo("Renovación de Receta")

        // Unselecting toggles off chip
        vm.onReasonChipSelected("Renovación de Receta")
        assertThat(vm.uiState.value.selectedReasonChip).isNull()
    }

    @Test
    fun `changing country preserves identity and typed text but clears localized reason`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onCountrySelected("AR")
        vm.onPatientDniChanged("35123456")
        vm.onReasonChipSelected("Renovación de Receta")
        vm.onCountrySelected("BR")

        assertThat(vm.uiState.value.careCountry).isEqualTo("BR")
        assertThat(vm.uiState.value.patientDni).isEqualTo("35123456")
        assertThat(vm.uiState.value.selectedReasonChip).isNull()
        assertThat(vm.uiState.value.reasonText).isEmpty()

        vm.onPatientDniChanged("52998224725")
        vm.onReasonTextChanged("Consulta particular")
        vm.onCountrySelected("AR")

        assertThat(vm.uiState.value.patientDni).isEqualTo("52998224725")
        assertThat(vm.uiState.value.selectedReasonChip).isNull()
        assertThat(vm.uiState.value.reasonText).isEqualTo("Consulta particular")
    }

    @Test
    fun `authenticated patient keeps persisted clinical country immutable`() = runTest(testDispatcher) {
        val user = User(
            id = "patient-country-immutable",
            email = "patient@autamedica.test",
            firstName = "Paciente",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        authRepo.user = user
        profileRepo.user = user
        profileRepo.careCountry = "AR"
        profileRepo.snapshot = PatientProfileSnapshot(dni = "28999888")

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        assertThat(vm.uiState.value.careCountry).isEqualTo("AR")
        assertThat(vm.uiState.value.careCountryPersisted).isTrue()
        vm.onPatientDniChanged("28999888")
        vm.onReasonChipSelected("Renovación de Receta")
        vm.onCountrySelected("BR")

        assertThat(vm.uiState.value.careCountry).isEqualTo("AR")
        assertThat(vm.uiState.value.careCountryPersisted).isTrue()
        assertThat(vm.uiState.value.patientDni).isEqualTo("28999888")
        assertThat(vm.uiState.value.selectedReasonChip).isEqualTo("Renovación de Receta")
        assertThat(profileRepo.persistedCountries).isEmpty()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `submitting without required fields sets validation error`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onCountrySelected("AR")
        vm.submitRequest()
        assertThat(vm.uiState.value.error).isNotNull()
        assertThat(vm.uiState.value.activeRequestId).isNull()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `choosing another clinical reason never sends the previous auto selected chip`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onReasonChipSelected("Renovación de Receta")
        assertThat(vm.uiState.value.effectiveReason).isEqualTo("Renovación de Receta")
        vm.onReasonChipSelected("Presión / Hipertensión")
        assertThat(vm.uiState.value.reasonText).isEqualTo("Presión / Hipertensión")
        assertThat(vm.uiState.value.effectiveReason).isEqualTo("Presión / Hipertensión")
        vm.onReasonChipSelected("Presión / Hipertensión")
        assertThat(vm.uiState.value.reasonText).isEmpty()
    }

    @Test
    fun `submitting valid form creates dispatch request and keeps radar alive while searching`() = runTest(testDispatcher) {
        authRepo.user = User(
            id = "user-abc",
            email = "paciente@autamedica.com",
            firstName = "María",
            lastName = "López",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        profileRepo.user = authRepo.user
        profileRepo.snapshot = PatientProfileSnapshot(
            dni = "28999888",
        )

        val fakeCreatedRequest = PharmacyDispatchRequest(
            id = "req-999",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "María López",
            tierRequested = "general",
            symptomSummary = "Presión / Hipertensión",
            status = "searching",
            cloudflareRoomId = "cf-room-general-9888",
            createdAt = "2026-09-21T00:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(fakeCreatedRequest)

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onReasonChipSelected("Presión / Hipertensión")
        vm.onCountrySelected("AR")
        vm.submitRequest()
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.activeRequestId).isEqualTo("req-999")
        assertThat(pharmacyRepo.lastCreatedName).isEqualTo("María López")
        assertThat(pharmacyRepo.lastCreatedDni).isEqualTo("28999888")
        assertThat(pharmacyRepo.lastCreatedSummary).isEqualTo("Presión / Hipertensión")
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.PENDING)
        // La espera (radar) queda activa: la sala existe pero el médico aún no atendió la llamada.
        assertThat(vm.uiState.value.roomId).isEqualTo("cf-room-general-9888")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        // Close the synthetic request so realtime and PSP polling stop deterministically.
        pharmacyRepo.requestFlow.value = fakeCreatedRequest.copy(status = "expired")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `loadUserProfile cleans email to format clean patientName in title case`() = runTest(testDispatcher) {
        val userWithEmail = User(
            id = "u-email",
            email = "jaqueline42marques@GMAIL.COM",
            role = UserRole.PATIENT,
        )
        authRepo.user = userWithEmail
        profileRepo.user = userWithEmail

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        assertThat(vm.uiState.value.patientName).isEqualTo("Jaqueline Marques")
        assertThat(vm.uiState.value.isAuthenticated).isTrue()
    }

    @Test
    fun `radar stays active while searching and matched and cuts only when doctor attends (in_call)`() = runTest(testDispatcher) {
        authRepo.user = User(
            id = "user-abc",
            email = "paciente@autamedica.com",
            firstName = "María",
            lastName = "López",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        profileRepo.user = authRepo.user
        profileRepo.snapshot = PatientProfileSnapshot(
            dni = "28999888",
        )

        val fakeCreatedRequest = PharmacyDispatchRequest(
            id = "req-race-1",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "María López",
            tierRequested = "general",
            symptomSummary = "Presión / Hipertensión",
            status = "searching",
            cloudflareRoomId = "cf-room-general-race1",
            createdAt = "2026-09-21T00:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(fakeCreatedRequest)

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onPatientNameChanged("María López")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonChipSelected("Presión / Hipertensión")
        vm.onCountrySelected("AR")
        vm.submitRequest()
        testScheduler.runCurrent()

        // searching: radar de espera activo, sin navegación
        assertThat(vm.uiState.value.activeRequestId).isEqualTo("req-race-1")
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.PENDING)
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()

        // matched: el médico fue asignado por el claim pero aún no atiende; el radar sigue vivo
        pharmacyRepo.requestFlow.value = fakeCreatedRequest.copy(status = "matched", assignedDoctorId = "doc-1")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.ASSIGNED)
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()

        // in_call: el médico atendió la llamada; se corta la espera y queda lista la navegación
        pharmacyRepo.requestFlow.value = fakeCreatedRequest.copy(status = "in_call", assignedDoctorId = "doc-1")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.IN_CALL)
        assertThat(vm.uiState.value.readyToJoinCall).isTrue()
        assertThat(vm.uiState.value.roomId).isEqualTo("cf-room-general-race1")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `confirmed cancellation displays the terminal action before resetting`() = runTest(testDispatcher) {
        val fakeCreatedRequest = PharmacyDispatchRequest(
            id = "req-cancel-123",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "Carlos Gómez",
            tierRequested = "general",
            symptomSummary = "Dolor Muscular",
            status = "searching",
            cloudflareRoomId = "cf-room-general-9888",
            createdAt = "2026-09-21T00:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(fakeCreatedRequest)

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onPatientNameChanged("Carlos Gómez")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonChipSelected("Dolor Muscular")
        vm.onCountrySelected("AR")
        vm.submitRequest()
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.activeRequestId).isEqualTo("req-cancel-123")

        // User chooses to cancel
        vm.cancelActiveRequest()
        advanceUntilIdle()

        assertThat(pharmacyRepo.cancellationAttempts).containsExactly("req-cancel-123")
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.CANCELLED)
        assertThat(vm.uiState.value.canStartNewConsultation).isTrue()
        vm.startNewConsultation()
        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.status).isNull()
        assertThat(vm.uiState.value.queuePosition).isEqualTo(0)
        assertThat(vm.uiState.value.isSubmitting).isFalse()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `cancelActiveRequest does not contact the backend before 15 minutes`() = runTest(testDispatcher) {
        val created = PharmacyDispatchRequest(
            id = "req-cancel-too-early",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "Paciente sintético",
            tierRequested = "general",
            status = "searching",
            cloudflareRoomId = "cf-room-early",
            createdAt = Instant.now().minusSeconds(14 * 60L + 59).toString(),
            searchStartedAt = Instant.now().minusSeconds(14 * 60L + 59).toString(),
        )
        pharmacyRepo.createResult = Result.success(created)
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente sintético")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onCountrySelected("AR")
        vm.onReasonTextChanged("Prueba de ventana")
        vm.submitRequest()
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.canCancelRequest).isFalse()
        vm.cancelActiveRequest()
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.cancellationAttempts).isEmpty()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        vm.viewModelScope.cancel()
    }

    @Test
    fun `cancelActiveRequest when no active request does not call repository and leaves form intact`() = runTest(testDispatcher) {
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onPatientNameChanged("Esteban Quito")
        vm.cancelActiveRequest()
        advanceUntilIdle()

        assertThat(pharmacyRepo.cancellationAttempts).isEmpty()
        assertThat(vm.uiState.value.patientName).isEqualTo("Esteban Quito")
        assertThat(vm.uiState.value.activeRequestId).isNull()
    }

    @Test
    fun `refused or failed cancellation preserves active request and displays error`() = runTest(testDispatcher) {
        val created = PharmacyDispatchRequest(
            id = "req-no-cancel-123",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "Paciente sintético",
            tierRequested = "general",
            symptomSummary = "Prueba sintética",
            status = "searching",
            cloudflareRoomId = "cf-room-uncancelled",
            createdAt = "2026-11-04T00:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(created)
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente sintético")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onCountrySelected("AR")
        vm.onReasonTextChanged("Prueba sintética")
        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.queuePosition).isEqualTo(0)
        assertThat(vm.uiState.value.estimatedMinutes).isEqualTo(0)

        pharmacyRepo.cancelResult = Result.success(false)
        vm.cancelActiveRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.error).contains("No se confirmó")
        assertThat(vm.uiState.value.isSubmitting).isFalse()

        pharmacyRepo.cancelResult = Result.failure(IllegalStateException("Synthetic network error"))
        vm.cancelActiveRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.error).contains("No pudimos cancelar")
        assertThat(vm.uiState.value.isSubmitting).isFalse()
        assertThat(pharmacyRepo.cancellationAttempts).containsExactly(created.id, created.id)
        vm.viewModelScope.cancel()
    }

    @Test
    fun `Jordan consultation does not enter video until payment provider approves`() = runTest(testDispatcher) {
        val req = PharmacyDispatchRequest(
            id = "synthetic-jordan-br", careCountry = "BR", referralPartnerId = "partner-jordan-br",
            patientDni = "52998224725", patientPhone = "+5551987654321",
            patientName = "Paciente BR", status = "searching",
            cloudflareRoomId = "cf-room-br-test", createdAt = "2026-11-05T18:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(req)
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("pending"))
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN")),
            authRepository = authRepo, profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente BR")
        vm.onPatientPhoneChanged("+5551987654321")
        vm.onPatientDniChanged("52998224725")
        vm.onLgpdConsentChanged(true)
        vm.onReasonTextChanged("Consulta geral")
        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.PENDING)
        assertThat(vm.uiState.value.requiresBrazilianPayment).isTrue()
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("pending")
        // Pay-first: the patient can open checkout while the dispatch is still searching.
        vm.beginDispatchCheckout()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentCheckoutUrl).startsWith("https://")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        assertThat(pharmacyRepo.paymentCheckCount).isGreaterThan(0)

        // PSP approval alone does not enter the call while no doctor has accepted.
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("approved"))
        // The PSP is polled independently every five seconds while dispatch is searching.
        advanceTimeBy(5_000)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("approved")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()

        // A later physician assignment/call state may unlock media only with PSP approval.
        pharmacyRepo.requestFlow.value = req.copy(status = "in_call", patientName = "Paciente BR aprovado")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.readyToJoinCall).isTrue()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `Jordan app restore keeps in-call patient on checkout while payment is pending and polls PSP`() = runTest(testDispatcher) {
        val restored = PharmacyDispatchRequest(
            id = "restored-jordan-pending", careCountry = "BR", referralPartnerId = "partner-jordan-br",
            patientDni = "52998224725", patientPhone = "+5551987654321", patientName = "Paciente BR",
            status = "in_call", cloudflareRoomId = "cf-room-restored-jordan",
            createdAt = "2026-11-12T00:00:00Z",
        )
        pharmacyRepo.activeRequestResult = Result.success(restored)
        pharmacyRepo.requestFlow.value = restored
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("pending"))
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN")),
            authRepository = authRepo, profileRepository = profileRepo, pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(restored.id)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.IN_CALL)
        assertThat(vm.uiState.value.requiresBrazilianPayment).isTrue()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("pending")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        val initialChecks = pharmacyRepo.paymentCheckCount
        assertThat(initialChecks).isGreaterThan(0)
        advanceTimeBy(5_000)
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.paymentCheckCount).isGreaterThan(initialChecks)
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()

        // An in-call request is not patient-cancelable. The PSP poller must
        // continue while payment is pending and stop only on a terminal result.
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("rejected"))
        advanceTimeBy(5_000)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("rejected")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        val checksAfterTerminalResult = pharmacyRepo.paymentCheckCount
        advanceTimeBy(10_000)
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.paymentCheckCount).isEqualTo(checksAfterTerminalResult)
        vm.viewModelScope.cancel()
    }

    @Test
    fun `Jordan app restore unlocks in-call navigation only after PSP approval`() = runTest(testDispatcher) {
        val restored = PharmacyDispatchRequest(
            id = "restored-jordan-approved", careCountry = "BR", referralPartnerId = "partner-jordan-br",
            patientDni = "52998224725", patientPhone = "+5551987654321", patientName = "Paciente BR",
            status = "in_call", cloudflareRoomId = "cf-room-restored-approved",
            createdAt = "2026-11-12T00:00:00Z",
        )
        pharmacyRepo.activeRequestResult = Result.success(restored)
        pharmacyRepo.requestFlow.value = restored
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("approved"))
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN")),
            authRepository = authRepo, profileRepository = profileRepo, pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("approved")
        assertThat(vm.uiState.value.readyToJoinCall).isTrue()
        assertThat(pharmacyRepo.paymentCheckCount).isGreaterThan(0)
    }

    @Test
    fun `Jordan app restore never unlocks in-call navigation for refunded payment`() = runTest(testDispatcher) {
        val restored = PharmacyDispatchRequest(
            id = "restored-jordan-refunded", careCountry = "BR", referralPartnerId = "partner-jordan-br",
            patientDni = "52998224725", patientPhone = "+5551987654321", patientName = "Paciente BR",
            status = "in_call", cloudflareRoomId = "cf-room-restored-refunded",
            createdAt = "2026-11-12T00:00:00Z",
        )
        pharmacyRepo.activeRequestResult = Result.success(restored)
        pharmacyRepo.requestFlow.value = restored
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("refunded"))
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(mapOf("referralCode" to "JORDAN")),
            authRepository = authRepo, profileRepository = profileRepo, pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("refunded")
        assertThat(vm.uiState.value.readyToJoinCall).isFalse()
        assertThat(pharmacyRepo.paymentCheckCount).isGreaterThan(0)
    }

    @Test
    fun `no online doctors keeps queue active until expiration offers a new consultation`() = runTest(testDispatcher) {
        val created = PharmacyDispatchRequest(
            id = "req-persistent-ar-1",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "Paciente sintético AR",
            tierRequested = "general",
            symptomSummary = "Renovación de receta",
            status = "searching",
            cloudflareRoomId = "cf-room-persistent-ar",
            createdAt = "2026-11-05T00:00:00Z",
        )
        pharmacyRepo.createResult = Result.success(created)
        pharmacyRepo.activeDoctorsFlow.value = emptyList()
        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente sintético AR")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onCountrySelected("AR")
        vm.onReasonTextChanged("Renovación de receta")
        vm.submitRequest()
        testScheduler.runCurrent()
        pharmacyRepo.requestFlow.value = created
        testScheduler.runCurrent()

        // Zero active physicians must not turn a valid queue into an error.
        assertThat(vm.uiState.value.careCountry).isEqualTo("AR")
        assertThat(vm.uiState.value.activeDoctors).isEmpty()
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.PENDING)
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.error).isNull()
        assertThat(vm.uiState.value.statusNotice).isNull()

        // Even past the cancellation window a terminal request only offers a fresh start.
        pharmacyRepo.requestFlow.value = created.copy(
            status = "expired",
            searchStartedAt = Instant.now().minusSeconds(15 * 60L + 1).toString(),
        )
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(created.id)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.EXPIRED)
        assertThat(vm.uiState.value.canCancelRequest).isFalse()
        assertThat(vm.uiState.value.canStartNewConsultation).isTrue()
        assertThat(vm.uiState.value.error).isNull()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `observeActiveOnDutyDoctors updates activeDoctors dynamically on connection and disconnection`() = runTest(testDispatcher) {
        val doctor1 = com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo(
            id = "doc-1",
            name = "Dr. Roberto Méndez",
            shortName = "Dr. Méndez",
            specialty = "Medicina General",
            initials = "RM",
            isAvailable = true,
        )
        pharmacyRepo.activeDoctorsFlow.value = listOf(doctor1)

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        // Doctor is online
        assertThat(vm.uiState.value.activeDoctors).containsExactly(doctor1)

        // Doctor goes offline (disables real-time duty switch)
        pharmacyRepo.activeDoctorsFlow.value = emptyList()
        advanceUntilIdle()

        // Immediately updates to empty list
        assertThat(vm.uiState.value.activeDoctors).isEmpty()
    }
    @Test
    fun `configured ARS quote enables dispatch payment in Argentina`() {
        val state = PharmacyIntakeUiState(
            careCountry = "AR",
            currency = "ARS",
            priceMinor = 1_500_000,
        )
        assertThat(state.requiresDispatchPayment).isTrue()
        val accredited = state.copy(fundedByCredit = true, paymentStatus = "approved")
        assertThat(accredited.requiresDispatchPayment).isFalse()
        assertThat(accredited.fundedByCredit).isTrue()
        assertThat(state.requiresBrazilianPayment).isTrue()
    }

    @Test
    fun `intake classifier separates SQL table permission 42501 from identity, profile, and country errors`() {
        assertThat(
            classifyIntakeCreationFailure(
                IllegalStateException("42501 permission denied for table pharmacy_dispatch_pricing_configs"),
            ),
        ).isEqualTo("pharmacy_flow_error_server_permission")
        assertThat(
            classifyIntakeCreationFailure(IllegalStateException("care_country_required")),
        ).isEqualTo("pharmacy_flow_error_country_required")
        assertThat(
            classifyIntakeCreationFailure(IllegalStateException("patient_profile_missing")),
        ).contains("perfil de paciente")
        assertThat(
            classifyCareCountryPersistenceFailure(IllegalStateException("patient_profile_missing")),
        ).isEqualTo("pharmacy_flow_error_patient_profile")
        assertThat(
            classifyCareCountryPersistenceFailure(IllegalStateException("care_country_already_selected")),
        ).isEqualTo("pharmacy_flow_error_country_mismatch")
        assertThat(
            classifyCareCountryPersistenceFailure(IllegalStateException("invalid_mobile_session")),
        ).isEqualTo("pharmacy_flow_error_session")
        assertThat(
            classifyCareCountryPersistenceFailure(
                IllegalStateException("permission denied for table pharmacy_dispatch_pricing_configs"),
            ),
        ).isEqualTo("pharmacy_flow_error_server_permission")
    }

    @Test
    fun `retrying submitRequest after failed country persist automatically submits once country confirms`() = runTest(testDispatcher) {
        val user = User(
            id = "patient-retry-country",
            email = "retry@autamedica.test",
            firstName = "Reina",
            lastName = "Mosquera",
            phone = "+5491122334455",
            role = UserRole.PATIENT,
        )
        authRepo.user = user
        profileRepo.user = user
        profileRepo.snapshot = PatientProfileSnapshot(dni = "28999888")
        profileRepo.persistCountryResult = Result.failure(IllegalStateException("timeout"))
        pharmacyRepo.createResult = Result.success(
            PharmacyDispatchRequest(
                id = "req-retry-ok",
                patientDni = "28999888",
                patientPhone = "+5491122334455",
                patientName = "Reina Mosquera",
                tierRequested = "general",
                status = "searching",
                cloudflareRoomId = "cf-room-retry-ok",
                createdAt = "2026-12-02T23:00:00Z",
                careCountry = "AR",
            ),
        )

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        vm.onPatientNameChanged("Reina Mosquera")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onReasonTextChanged("Renovación de Receta")
        vm.onCountrySelected("AR")
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.careCountryPersisted).isFalse()
        assertThat(pharmacyRepo.createCount).isEqualTo(0)

        profileRepo.persistCountryResult = Result.success("AR")
        vm.submitRequest()
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.careCountryPersisted).isTrue()
        assertThat(pharmacyRepo.createCount).isEqualTo(1)
        assertThat(vm.uiState.value.activeRequestId).isEqualTo("req-retry-ok")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `transient getCareCountry failure preserves authenticated state and prefills Brazilian CPF from snapshot`() = runTest(testDispatcher) {
        val brUser = User(
            id = "patient-br-fallback",
            email = "maria.br@autamedica.test",
            firstName = "Maria",
            lastName = "Silva",
            phone = "+5511999998888",
            role = UserRole.PATIENT,
        )
        authRepo.user = brUser
        profileRepo.user = brUser
        profileRepo.snapshot = PatientProfileSnapshot(
            cpf = "52998224725",
            careCountry = "BR",
        )
        profileRepo.getCareCountryResult = Result.failure(IllegalStateException("network timeout"))

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()

        assertThat(vm.uiState.value.isAuthenticated).isTrue()
        assertThat(vm.uiState.value.careCountry).isEqualTo("BR")
        assertThat(vm.uiState.value.careCountryPersisted).isTrue()
        assertThat(vm.uiState.value.patientDni).isEqualTo("52998224725")
        vm.viewModelScope.cancel()
    }

    private fun restoreDispatch(status: String, funded: Boolean = false): PharmacyIntakeViewModel {
        val request = PharmacyDispatchRequest(
            id = "dispatch",
            status = status,
            careCountry = "AR",
            currency = "ARS",
            priceMinor = 3_800_000,
            patientDni = "",
            patientPhone = "",
            cloudflareRoomId = "",
            createdAt = Instant.now().toString(),
            fundedByCredit = funded,
            paymentFundingSource = if (funded) "patient_wallet" else null,
        )
        pharmacyRepo.activeRequestResult = Result.success(request)
        pharmacyRepo.requestFlow.value = request
        return PharmacyIntakeViewModel(SavedStateHandle(), authRepo, profileRepo, pharmacyRepo)
            .also { activeViewModels.add(it) }
    }

    @Test
    fun `cancelled approved wallet reconciles once and never opens either checkout`() = runTest(testDispatcher) {
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("approved", fundedByCredit = true))
        val vm = restoreDispatch("cancelled", funded = true)
        testScheduler.runCurrent()
        vm.refreshActiveRequest()
        vm.beginDispatchCheckout()
        vm.fallbackToCheckoutProFromBricks()
        advanceTimeBy(15_000)
        testScheduler.runCurrent()
        val state = vm.uiState.value
        assertThat(state.canStartNewConsultation).isTrue()
        assertThat(state.fundedByCredit).isTrue()
        assertThat(state.requiresDispatchPayment).isFalse()
        assertThat(state.activeBricksPayment).isNull()
        assertThat(state.paymentCheckoutUrl).isNull()
        assertThat(pharmacyRepo.paymentCheckCount).isEqualTo(1)
        assertThat(pharmacyRepo.checkoutCount).isEqualTo(0)
        vm.startNewConsultation()
        assertThat(vm.uiState.value.previousPayment?.fundedByCredit).isTrue()
        assertThat(vm.uiState.value.fundedByCredit).isFalse()
    }

    @Test
    fun `cancelled and expired pending recheck on new consultation and report released wallet`() = runTest(testDispatcher) {
        for (status in listOf("cancelled", "expired")) {
            pharmacyRepo.paymentCheckCount = 0
            pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("pending"))
            val vm = restoreDispatch(status)
            testScheduler.runCurrent()
            assertThat(vm.uiState.value.paymentStatus).isEqualTo("pending")
            assertThat(vm.uiState.value.canStartNewConsultation).isTrue()
            pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("failed", walletReleased = true))
            vm.beginDispatchCheckout()
            vm.startNewConsultation()
            vm.startNewConsultation()
            testScheduler.runCurrent()
            val form = vm.uiState.value
            assertThat(form.activeRequestId).isNull()
            assertThat(form.previousPayment?.status).isEqualTo("failed")
            assertThat(form.previousPayment?.walletReleased).isTrue()
            assertThat(form.previousPayment?.needsVerification).isFalse()
            assertThat(form.walletAppliedMinor).isEqualTo(0L)
            assertThat(form.externalAmountMinor).isNull()
            assertThat(pharmacyRepo.paymentCheckCount).isEqualTo(2)
            assertThat(pharmacyRepo.checkoutCount).isEqualTo(0)
            assertThat(pharmacyRepo.cancellationAttempts).isEmpty()
            assertThat(pharmacyRepo.createCount).isEqualTo(0)
        }
    }

    @Test
    fun `expired unknown opens form and subsequent checks never create or cancel a payment`() = runTest(testDispatcher) {
        pharmacyRepo.paymentStatusResult = Result.failure(IllegalStateException("offline"))
        val vm = restoreDispatch("expired")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("unknown")
        vm.startNewConsultation()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.previousPayment?.needsVerification).isTrue()
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("pending"))
        vm.submitRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.previousPayment?.status).isEqualTo("pending")
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("approved", fundedByCredit = true))
        vm.refreshActiveRequest()
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.previousPayment?.fundedByCredit).isTrue()
        assertThat(vm.uiState.value.previousPayment?.needsVerification).isFalse()
        assertThat(pharmacyRepo.checkoutCount).isEqualTo(0)
        assertThat(pharmacyRepo.cancellationAttempts).isEmpty()
        assertThat(pharmacyRepo.createCount).isEqualTo(0)
    }

    @Test
    fun `expired funded retains credit evidence despite stale not started and resets safely`() = runTest(testDispatcher) {
        val vm = restoreDispatch("expired", funded = true)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("approved")
        vm.startNewConsultation()
        assertThat(vm.uiState.value.previousPayment?.fundedByCredit).isTrue()
        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.canStartCheckout).isFalse()
    }

    @Test
    fun `live cancellation dismisses Bricks and only checks terminal payment once`() = runTest(testDispatcher) {
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult(
            "not_started", walletAppliedCents = 2_000_000, externalAmountCents = 1_800_000,
        ))
        val vm = restoreDispatch("pending_payment")
        testScheduler.runCurrent()
        vm.beginDispatchCheckout()
        assertThat(vm.uiState.value.activeBricksPayment).isNotNull()
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("approved", fundedByCredit = true))
        pharmacyRepo.requestFlow.value = pharmacyRepo.requestFlow.value!!.copy(status = "cancelled")
        testScheduler.runCurrent()
        vm.fallbackToCheckoutProFromBricks()
        advanceTimeBy(15_000)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.CANCELLED)
        assertThat(vm.uiState.value.activeBricksPayment).isNull()
        assertThat(vm.uiState.value.fundedByCredit).isTrue()
        assertThat(pharmacyRepo.paymentCheckCount).isEqualTo(2)
        assertThat(pharmacyRepo.checkoutCount).isEqualTo(0)
    }

    @Test
    fun `late checkout response cannot reopen a terminal request or contaminate a new form`() = runTest(testDispatcher) {
        val gate = CompletableDeferred<Unit>()
        pharmacyRepo.checkoutGate = gate
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult(
            "not_started", walletAppliedCents = 2_000_000, externalAmountCents = 1_800_000,
        ))
        pharmacyRepo.checkoutResult = Result.success(DispatchCheckoutResult(
            "pending", checkoutUrl = "https://example.invalid/pay",
            walletAppliedCents = 2_000_000, externalAmountCents = 1_800_000,
        ))
        val vm = restoreDispatch("pending_payment")
        testScheduler.runCurrent()
        vm.beginDispatchCheckout()
        vm.fallbackToCheckoutProFromBricks()
        testScheduler.runCurrent()
        assertThat(pharmacyRepo.checkoutCount).isEqualTo(1)
        pharmacyRepo.requestFlow.value = pharmacyRepo.requestFlow.value!!.copy(status = "expired")
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.canStartNewConsultation).isTrue()
        vm.startNewConsultation()
        gate.complete(Unit)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.paymentCheckoutUrl).isNull()
        assertThat(vm.uiState.value.activeBricksPayment).isNull()
        assertThat(vm.uiState.value.externalAmountMinor).isNull()
        assertThat(vm.uiState.value.walletAppliedMinor).isEqualTo(0L)
        assertThat(vm.uiState.value.isPaymentLoading).isFalse()
    }

    @Test
    fun `restored expired unpaid BR request is not resurrected as active queue entry`() = runTest(testDispatcher) {
        val expiredUnpaid = PharmacyDispatchRequest(
            id = "restored-br-expired-unpaid",
            careCountry = "BR",
            currency = "BRL",
            priceMinor = 7900,
            patientDni = "52998224725",
            patientPhone = "+5551987654321",
            patientName = "Paciente BR",
            status = "expired",
            cloudflareRoomId = "",
            createdAt = "2026-12-03T18:00:00Z",
        )
        pharmacyRepo.activeRequestResult = Result.success(expiredUnpaid)
        pharmacyRepo.requestFlow.value = expiredUnpaid
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("not_started"))

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()

        assertThat(pharmacyRepo.paymentCheckCount).isGreaterThan(0)
        assertThat(vm.uiState.value.activeRequestId).isEqualTo(expiredUnpaid.id)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.EXPIRED)
        assertThat(vm.uiState.value.canStartNewConsultation).isTrue()
        assertThat(vm.uiState.value.showsQueueRadar).isFalse()
        assertThat(vm.uiState.value.statusNotice).isEqualTo("pharmacy_flow_notice_expired")
        vm.viewModelScope.cancel()
    }

    @Test
    fun `restored expired BR request with approved payment resets without charging again`() = runTest(testDispatcher) {
        val expiredApproved = PharmacyDispatchRequest(
            id = "restored-br-expired-approved",
            careCountry = "BR",
            currency = "BRL",
            priceMinor = 7900,
            patientDni = "52998224725",
            patientPhone = "+5551987654321",
            patientName = "Paciente BR",
            status = "expired",
            cloudflareRoomId = "",
            createdAt = "2026-12-03T18:00:00Z",
        )
        pharmacyRepo.activeRequestResult = Result.success(expiredApproved)
        pharmacyRepo.requestFlow.value = expiredApproved
        pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult("approved"))

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.EXPIRED)
        assertThat(vm.uiState.value.showsQueueRadar).isFalse()
        assertThat(vm.uiState.value.paymentStatus).isEqualTo("approved")
        assertThat(vm.uiState.value.canStartNewConsultation).isTrue()

        vm.startNewConsultation()
        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.previousPayment?.status).isEqualTo("approved")
        assertThat(pharmacyRepo.checkoutCount).isEqualTo(0)
        vm.viewModelScope.cancel()
    }

    @Test
    fun `restored recent completed request keeps documents without queue radar`() = runTest(testDispatcher) {
        val completed = PharmacyDispatchRequest(
            id = "restored-completed-recent",
            careCountry = "AR",
            currency = "ARS",
            priceMinor = 3_800_000,
            patientDni = "30111222",
            patientPhone = "+5491100000000",
            patientName = "Paciente AR",
            status = "completed",
            cloudflareRoomId = "room-completed",
            createdAt = Instant.now().minusSeconds(3600).toString(),
            updatedAt = Instant.now().minusSeconds(1800).toString(),
        )
        pharmacyRepo.activeRequestResult = Result.success(completed)
        pharmacyRepo.requestFlow.value = completed

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.activeRequestId).isEqualTo(completed.id)
        assertThat(vm.uiState.value.status).isEqualTo(PharmacyConsultationStatus.COMPLETED)
        assertThat(vm.uiState.value.showsQueueRadar).isFalse()
        assertThat(vm.uiState.value.canStartNewConsultation).isTrue()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `restored old completed request is not resurrected as active queue entry`() = runTest(testDispatcher) {
        val completed = PharmacyDispatchRequest(
            id = "restored-completed-old",
            careCountry = "AR",
            currency = "ARS",
            priceMinor = 3_800_000,
            patientDni = "30111222",
            patientPhone = "+5491100000000",
            patientName = "Paciente AR",
            status = "completed",
            cloudflareRoomId = "room-completed-old",
            createdAt = Instant.now().minusSeconds(72 * 3600).toString(),
            updatedAt = Instant.now().minusSeconds(71 * 3600).toString(),
        )
        pharmacyRepo.activeRequestResult = Result.success(completed)
        pharmacyRepo.requestFlow.value = completed

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.activeRequestId).isNull()
        assertThat(vm.uiState.value.status).isNull()
        assertThat(vm.uiState.value.showsQueueRadar).isFalse()
        vm.viewModelScope.cancel()
    }

    @Test
    fun `queue position and estimate update across polls and survive transient missing payloads`() = runTest(testDispatcher) {
        val initialQueue = PharmacyQueueStatus(
            requestId = "req-queue-live-1",
            status = "searching",
            queuePosition = 3,
            requestsAhead = 2,
            positionBasis = "searching_fifo",
            presentDoctorsCount = 0,
            attendingDoctorsCount = 0,
            freeDoctorsCount = 0,
            assumedAvgMinutes = 8,
            estimatedMinutes = 24,
            estimateBasis = "no_present_doctors_baseline",
        )
        val created = PharmacyDispatchRequest(
            id = "req-queue-live-1",
            patientDni = "28999888",
            patientPhone = "+5491122334455",
            patientName = "Paciente Cola",
            tierRequested = "general",
            status = "searching",
            cloudflareRoomId = "cf-room-queue-live-1",
            createdAt = "2026-12-19T23:00:00Z",
            careCountry = "AR",
            queueStatus = initialQueue,
        )
        pharmacyRepo.createResult = Result.success(created)

        val vm = PharmacyIntakeViewModel(
            savedStateHandle = SavedStateHandle(),
            authRepository = authRepo,
            profileRepository = profileRepo,
            pharmacyDispatchRepository = pharmacyRepo,
        )
        activeViewModels += vm
        advanceUntilIdle()
        vm.onPatientNameChanged("Paciente Cola")
        vm.onPatientDniChanged("28999888")
        vm.onPatientPhoneChanged("+5491122334455")
        vm.onCountrySelected("AR")
        vm.onReasonTextChanged("Consulta general")
        vm.submitRequest()
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.queuePosition).isEqualTo(3)
        assertThat(vm.uiState.value.estimatedMinutes).isEqualTo(24)
        assertThat(vm.uiState.value.queueEstimateBasis).isEqualTo("no_present_doctors_baseline")
        assertThat(vm.uiState.value.queuePresentDoctorsCount).isEqualTo(0)
        assertThat(vm.uiState.value.queueAttendingDoctorsCount).isEqualTo(0)
        assertThat(vm.uiState.value.isQueueStatusUnavailable).isFalse()

        // Next poll advances to position 2 with 2 present doctors (1 attending, 1 free).
        val advancedQueue = initialQueue.copy(
            queuePosition = 2,
            requestsAhead = 1,
            presentDoctorsCount = 2,
            attendingDoctorsCount = 1,
            freeDoctorsCount = 1,
            estimatedMinutes = 4,
            estimateBasis = "present_doctors_formula",
        )
        pharmacyRepo.requestFlow.value = created.copy(queueStatus = advancedQueue)
        testScheduler.runCurrent()

        assertThat(vm.uiState.value.queuePosition).isEqualTo(2)
        assertThat(vm.uiState.value.estimatedMinutes).isEqualTo(4)
        assertThat(vm.uiState.value.queuePresentDoctorsCount).isEqualTo(2)
        assertThat(vm.uiState.value.queueAttendingDoctorsCount).isEqualTo(1)
        assertThat(vm.uiState.value.queueFreeDoctorsCount).isEqualTo(1)
        assertThat(vm.uiState.value.queueEstimateBasis).isEqualTo("present_doctors_formula")

        // Transient poll without queueStatus must keep the last confirmed server values.
        pharmacyRepo.requestFlow.value = created.copy(queueStatus = null)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.queuePosition).isEqualTo(2)
        assertThat(vm.uiState.value.estimatedMinutes).isEqualTo(4)
        assertThat(vm.uiState.value.queueEstimateBasis).isEqualTo("present_doctors_formula")

        // Next poll reaches position 1 with a free doctor.
        pharmacyRepo.requestFlow.value = created.copy(
            queueStatus = advancedQueue.copy(
                queuePosition = 1,
                requestsAhead = 0,
                estimatedMinutes = 2,
                estimateBasis = "free_doctor_available",
            ),
        )
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.queuePosition).isEqualTo(1)
        assertThat(vm.uiState.value.estimatedMinutes).isEqualTo(2)
        assertThat(vm.uiState.value.queueEstimateBasis).isEqualTo("free_doctor_available")

        // Entering the call clears waiting-queue fields.
        pharmacyRepo.requestFlow.value = created.copy(status = "in_call", queueStatus = null)
        testScheduler.runCurrent()
        assertThat(vm.uiState.value.queuePosition).isEqualTo(0)
        assertThat(vm.uiState.value.estimatedMinutes).isEqualTo(0)
        vm.viewModelScope.cancel()
    }
}
