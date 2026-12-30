package com.autamedica.android.presentation.profile

import com.autamedica.android.R
import com.autamedica.android.data.repository.RenaperIdentityClient
import com.autamedica.android.domain.model.ArgentinePatientIdentityException
import com.autamedica.android.domain.model.ArgentinePatientIdentityReason
import com.autamedica.android.domain.model.NotificationPreferences
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.RenaperIdentity
import com.autamedica.android.domain.model.RenaperSexId
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.autamedica.android.domain.repository.WalletBalanceDetails
import com.autamedica.android.domain.repository.WalletRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Before
import org.junit.Test

private class FakeRenaperIdentityClient(
    var nextResult: Result<RenaperIdentity> = Result.failure(IllegalStateException("unused")),
) : RenaperIdentityClient(
    supabaseClient = mockk<SupabaseClient>(relaxed = true),
    sharedHttp = OkHttpClient(),
    json = Json { ignoreUnknownKeys = true },
) {
    val calls = mutableListOf<Pair<String, RenaperSexId>>()

    override suspend fun lookup(dni: String, sex: RenaperSexId): Result<RenaperIdentity> {
        calls += dni to sex
        return nextResult
    }
}

private class FakeRenaperProfileRepository(
    var user: User,
    var snapshot: PatientProfileSnapshot?,
) : ProfileRepository {
    var updateIdentityResult: Result<PatientProfileSnapshot>? = null
    var lastUpdatedDni: String? = null
    var lastUpdatedGender: String? = null
    var updateIdentityCalls: Int = 0
    var updateProfileCalls: Int = 0
    var updateDemographicsCalls: Int = 0
    var lastDemographicsBirthDate: String? = null
    var lastDemographicsGender: String? = null

    override suspend fun getProfile(): Result<User> = Result.success(user)
    override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> = Result.success(snapshot)
    override suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User> {
        updateProfileCalls++
        user = user.copy(firstName = firstName, lastName = lastName, phone = phone)
        return Result.success(user)
    }
    override suspend fun updatePatientDemographics(
        birthDate: String?,
        gender: String?,
    ): Result<PatientProfileSnapshot> {
        updateDemographicsCalls++
        lastDemographicsBirthDate = birthDate
        lastDemographicsGender = gender
        val updated = (snapshot ?: PatientProfileSnapshot()).copy(
            birthDate = birthDate,
            gender = gender ?: snapshot?.gender,
        )
        snapshot = updated
        return Result.success(updated)
    }
    override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit> =
        Result.success(Unit)

    override suspend fun updatePatientArgentineIdentity(
        dni: String,
        gender: String?,
    ): Result<PatientProfileSnapshot> {
        updateIdentityCalls++
        lastUpdatedDni = dni
        lastUpdatedGender = gender
        val custom = updateIdentityResult
        if (custom != null) return custom
        val updated = (snapshot ?: PatientProfileSnapshot(careCountry = "AR")).copy(
            dni = dni,
            gender = gender ?: snapshot?.gender,
        )
        snapshot = updated
        return Result.success(updated)
    }
}

private class FakeRenaperWalletRepository : WalletRepository {
    override suspend fun getWalletBalance(): Result<Long> = Result.success(0L)
    override suspend fun getWalletBalanceDetails(): Result<WalletBalanceDetails> =
        Result.success(WalletBalanceDetails(availableCreditCents = 0L, currency = "ARS"))
    override suspend fun createTopupPreference(amount: Double): Result<String> =
        Result.success("https://mercadopago.com.ar/checkout")
}

private class FakeRenaperAuthRepository(private val user: User) : AuthRepository {
    override fun observeSession(): Flow<User?> = flowOf(user)
    override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> =
        Result.success(user)
    override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> =
        Result.success(user)
    override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> =
        Result.success(UserRegistrationResult(user, false))
    override suspend fun logout() = Unit
    override suspend fun getCurrentUser(): User? = user
}

private class FakeRenaperNotificationRepository(
    var preferences: NotificationPreferences = NotificationPreferences(emailEnabled = true, pushEnabled = true),
    var updateError: Throwable? = null,
    var activePushToken: Boolean = true,
) : NotificationRepository {
    val updateCalls = mutableListOf<Triple<UserRole, Boolean, Boolean>>()

    override suspend fun registerFcmToken(token: String): Result<Unit> = Result.success(Unit)
    override suspend fun clearFcmToken(): Result<Unit> = Result.success(Unit)
    override fun getCachedToken(): String? = null
    override fun hasActiveFcmToken(): Boolean = activePushToken
    override suspend fun getNotifications(limit: Int): Result<List<PortalNotification>> = Result.success(emptyList())
    override fun observeNotifications(): StateFlow<List<PortalNotification>> = MutableStateFlow(emptyList())
    override fun observeUnreadCount(): StateFlow<Int> = MutableStateFlow(0)
    override suspend fun markAsRead(id: String): Result<Unit> = Result.success(Unit)
    override suspend fun markAllAsRead(): Result<Unit> = Result.success(Unit)
    override suspend fun startRealtimeListener() = Unit
    override fun showLocalNotification(title: String, body: String, category: String, deepLink: String?) = Unit

    override suspend fun getNotificationPreferences(role: UserRole): Result<NotificationPreferences> =
        Result.success(preferences)

    override suspend fun updateNotificationPreferences(
        role: UserRole,
        emailEnabled: Boolean,
        pushEnabled: Boolean,
    ): Result<NotificationPreferences> {
        updateCalls += Triple(role, emailEnabled, pushEnabled)
        updateError?.let { return Result.failure(it) }
        preferences = NotificationPreferences(emailEnabled = emailEnabled, pushEnabled = pushEnabled)
        return Result.success(preferences)
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class ProfileViewModelRenaperTest {
    private val testDispatcher = StandardTestDispatcher()

    private val patientUser = User(
        id = "patient-ar-1",
        email = "paciente@example.com",
        role = UserRole.PATIENT,
        firstName = "Ana",
        lastName = "Perez",
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun buildViewModel(
        snapshot: PatientProfileSnapshot?,
        renaperClient: FakeRenaperIdentityClient = FakeRenaperIdentityClient(),
        user: User = patientUser,
        notificationRepo: FakeRenaperNotificationRepository = FakeRenaperNotificationRepository(),
    ): Pair<ProfileViewModel, FakeRenaperProfileRepository> {
        val repo = FakeRenaperProfileRepository(user = user, snapshot = snapshot)
        val vm = ProfileViewModel(
            profileRepository = repo,
            walletRepository = FakeRenaperWalletRepository(),
            authRepository = FakeRenaperAuthRepository(user),
            renaperIdentityClient = renaperClient,
            notificationRepository = notificationRepo,
        )
        return vm to repo
    }

    @Test
    fun openDniEditorPrefillsUnlockedSnapshotAndBlocksWhenVerified() = runTest(testDispatcher) {
        val (unlockedVm, _) = buildViewModel(
            PatientProfileSnapshot(careCountry = "AR", dni = "35123456", gender = "female", identityStatus = "unverified"),
        )
        advanceUntilIdle()

        unlockedVm.openDniEditor()
        assertThat(unlockedVm.uiState.value.isDniEditorOpen).isTrue()
        assertThat(unlockedVm.uiState.value.dniInput).isEqualTo("35123456")
        assertThat(unlockedVm.uiState.value.genderInput).isEqualTo(RenaperSexId.FEMALE)

        val (lockedVm, _) = buildViewModel(
            PatientProfileSnapshot(careCountry = "AR", dni = "35123456", gender = "female", identityStatus = "verified_renaper"),
        )
        advanceUntilIdle()

        lockedVm.openDniEditor()
        assertThat(lockedVm.uiState.value.isDniEditorOpen).isFalse()
    }

    @Test
    fun saveArgentineDniValidatesInputAndPersistsNormalizedIdentity() = runTest(testDispatcher) {
        val (vm, repo) = buildViewModel(
            PatientProfileSnapshot(careCountry = "AR", dni = null, gender = null, identityStatus = "unverified"),
        )
        advanceUntilIdle()

        vm.openDniEditor()
        vm.onDniInputChange("123")
        vm.saveArgentineDni()
        assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_error_invalid)
        assertThat(repo.updateIdentityCalls).isEqualTo(0)

        vm.onDniInputChange("35.123.456abc")
        assertThat(vm.uiState.value.dniInput).isEqualTo("35.123.456")
        vm.saveArgentineDni()
        assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_sex_required)
        assertThat(repo.updateIdentityCalls).isEqualTo(0)

        vm.onGenderInputChange(RenaperSexId.FEMALE)
        vm.saveArgentineDni()
        advanceUntilIdle()

        assertThat(repo.updateIdentityCalls).isEqualTo(1)
        assertThat(repo.lastUpdatedDni).isEqualTo("35123456")
        assertThat(repo.lastUpdatedGender).isEqualTo("female")
        assertThat(vm.uiState.value.isDniEditorOpen).isFalse()
        assertThat(vm.uiState.value.dniSaveSuccess).isTrue()
        assertThat(vm.uiState.value.dniSaveErrorRes).isNull()
        assertThat(vm.uiState.value.patientSnapshot?.dni).isEqualTo("35123456")
        assertThat(vm.uiState.value.patientSnapshot?.gender).isEqualTo("female")
    }

    @Test
    fun saveArgentineDniMapsDuplicateAndLockedErrorsFromDatabase() = runTest(testDispatcher) {
        val (vm, repo) = buildViewModel(
            PatientProfileSnapshot(careCountry = "AR", dni = null, gender = "male", identityStatus = "unverified"),
        )
        advanceUntilIdle()

        vm.openDniEditor()
        vm.onDniInputChange("35123456")
        repo.updateIdentityResult = Result.failure(IllegalStateException("23505 duplicate key value violates unique constraint patients_dni_key"))
        vm.saveArgentineDni()
        advanceUntilIdle()

        assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_error_duplicate)
        assertThat(vm.uiState.value.isDniEditorOpen).isTrue()
        assertThat(vm.uiState.value.dniSaveSuccess).isFalse()

        repo.updateIdentityResult = Result.failure(IllegalStateException("verified_patient_identity_locked (42501)"))
        vm.saveArgentineDni()
        advanceUntilIdle()

        assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_error_locked)
    }

    @Test
    fun lookupRenaperClearsSavedNoticeAndRejectsSexMismatchBeforeNetwork() = runTest(testDispatcher) {
        val expectedIdentity = RenaperIdentity(
            checkedAt = "2026-12-03T00:00:00Z",
            hasPaid = false,
            identityStatus = "verified_renaper",
            firstName = "A**",
            lastName = "P****",
            cuil = "27-******-8",
            birthDate = "****-**-**",
            gender = "female",
            coverageName = "O***",
            coverageSource = "PUCO",
            coverageRnos = "1*****",
            maskedAddress = "Cal** ***, Ros****",
            photoAvailable = true,
        )
        val renaperClient = FakeRenaperIdentityClient(Result.success(expectedIdentity))

        val (vm, repo) = buildViewModel(
            PatientProfileSnapshot(careCountry = "AR", dni = null, gender = null, identityStatus = "unverified"),
            renaperClient = renaperClient,
        )
        advanceUntilIdle()

        vm.openDniEditor()
        vm.onDniInputChange("35.123.456")
        vm.onGenderInputChange(RenaperSexId.FEMALE)
        vm.saveArgentineDni()
        advanceUntilIdle()
        assertThat(vm.uiState.value.dniSaveSuccess).isTrue()

        // Mismatched sex is rejected locally without invoking RENAPER client.
        vm.lookupRenaper(RenaperSexId.MALE)
        advanceUntilIdle()
        assertThat(vm.uiState.value.renaperErrorStatus).isEqualTo(400)
        assertThat(renaperClient.calls).isEmpty()

        // Matching sex invokes RENAPER client, clears dniSaveSuccess, and refreshes snapshot.
        repo.snapshot = repo.snapshot?.copy(identityStatus = "verified_renaper", pucoCoverageName = "OSDE 210")
        vm.lookupRenaper(RenaperSexId.FEMALE)
        advanceUntilIdle()

        assertThat(renaperClient.calls).containsExactly("35123456" to RenaperSexId.FEMALE)
        assertThat(vm.uiState.value.dniSaveSuccess).isFalse()
        assertThat(vm.uiState.value.renaperErrorStatus).isNull()
        assertThat(vm.uiState.value.renaperResult).isEqualTo(expectedIdentity)
        assertThat(vm.uiState.value.patientSnapshot?.identityStatus).isEqualTo("verified_renaper")
    }

    @Test
    fun `savePatientProfile updates user fields and patient demographics`() = runTest {
        val (vm, repo) = buildViewModel(
            PatientProfileSnapshot(careCountry = "BR", birthDate = "1990-01-10", gender = "female"),
        )
        advanceUntilIdle()

        vm.openPatientProfileEditor()
        assertThat(vm.uiState.value.isPatientEditDialogOpen).isTrue()

        vm.onFirstNameChange("Ana Clara")
        vm.onLastNameChange("Souza")
        vm.onPhoneChange("+5555999990000")
        vm.onBirthDateChange("1991-05-20")
        vm.onPatientGenderChange("other")
        vm.savePatientProfile()
        advanceUntilIdle()

        assertThat(repo.updateProfileCalls).isEqualTo(1)
        assertThat(repo.updateDemographicsCalls).isEqualTo(1)
        assertThat(repo.lastDemographicsBirthDate).isEqualTo("1991-05-20")
        assertThat(repo.lastDemographicsGender).isEqualTo("other")
        val state = vm.uiState.value
        assertThat(state.isPatientEditDialogOpen).isFalse()
        assertThat(state.saveSuccess).isTrue()
        assertThat(state.user?.firstName).isEqualTo("Ana Clara")
        assertThat(state.user?.phone).isEqualTo("+5555999990000")
        assertThat(state.patientSnapshot?.birthDate).isEqualTo("1991-05-20")
        assertThat(state.patientSnapshot?.gender).isEqualTo("other")
    }

    @Test
    fun `savePatientProfile rejects invalid birthDate format without calling repositories`() = runTest {
        val (vm, repo) = buildViewModel(
            PatientProfileSnapshot(careCountry = "AR", birthDate = null, gender = "female"),
        )
        advanceUntilIdle()

        vm.openPatientProfileEditor()
        vm.onBirthDateChange("20/05/1991")
        vm.savePatientProfile()
        advanceUntilIdle()

        assertThat(repo.updateProfileCalls).isEqualTo(0)
        assertThat(repo.updateDemographicsCalls).isEqualTo(0)
        assertThat(vm.uiState.value.error).contains("AAAA-MM-DD")
        assertThat(vm.uiState.value.isPatientEditDialogOpen).isTrue()
    }

    @Test
    fun `savePatientProfile preserves verified RENAPER gender when identity is locked`() = runTest {
        val (vm, repo) = buildViewModel(
            PatientProfileSnapshot(
                careCountry = "AR",
                dni = "35123456",
                birthDate = "1990-01-10",
                gender = "female",
                identityStatus = "verified_renaper",
            ),
        )
        advanceUntilIdle()

        vm.openPatientProfileEditor()
        vm.onBirthDateChange("1990-02-15")
        vm.onPatientGenderChange("male")
        vm.savePatientProfile()
        advanceUntilIdle()

        assertThat(repo.updateDemographicsCalls).isEqualTo(1)
        assertThat(repo.lastDemographicsBirthDate).isEqualTo("1990-02-15")
        assertThat(repo.lastDemographicsGender).isEqualTo("female")
    }

    @Test
    fun `normalizeProfileGenderKey unifies Spanish, Portuguese and canonical keys`() {
        assertThat(normalizeProfileGenderKey("Masculino")).isEqualTo("male")
        assertThat(normalizeProfileGenderKey("Feminino")).isEqualTo("female")
        assertThat(normalizeProfileGenderKey("Femenino")).isEqualTo("female")
        assertThat(normalizeProfileGenderKey("outro")).isEqualTo("other")
        assertThat(normalizeProfileGenderKey("prefer_not_to_say")).isEqualTo("prefer_not_to_say")
        assertThat(normalizeProfileGenderKey("   ")).isNull()
    }

    @Test
    fun `saveArgentineDni maps typed identity exceptions and keeps generic RLS 42501 distinct from RENAPER lock`() =
        runTest(testDispatcher) {
            val (vm, repo) = buildViewModel(
                PatientProfileSnapshot(careCountry = "AR", dni = null, gender = "male", identityStatus = "unverified"),
            )
            advanceUntilIdle()

            vm.openDniEditor()
            vm.onDniInputChange("35123456")
            repo.updateIdentityResult = Result.failure(
                ArgentinePatientIdentityException(ArgentinePatientIdentityReason.DUPLICATE_DNI),
            )
            vm.saveArgentineDni()
            advanceUntilIdle()
            assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_error_duplicate)

            repo.updateIdentityResult = Result.failure(
                ArgentinePatientIdentityException(ArgentinePatientIdentityReason.IDENTITY_LOCKED),
            )
            vm.saveArgentineDni()
            advanceUntilIdle()
            assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_error_locked)

            repo.updateIdentityResult = Result.failure(
                IllegalStateException("42501 permission denied for table patients"),
            )
            vm.saveArgentineDni()
            advanceUntilIdle()
            assertThat(vm.uiState.value.dniSaveErrorRes).isEqualTo(R.string.renaper_dni_editor_error_generic)
        }

    @Test
    fun `notification preferences load and update email and push for patient`() = runTest(testDispatcher) {
        val notificationRepo = FakeRenaperNotificationRepository(
            preferences = NotificationPreferences(emailEnabled = true, pushEnabled = false),
            activePushToken = true,
        )
        val (vm, _) = buildViewModel(
            snapshot = PatientProfileSnapshot(careCountry = "AR"),
            notificationRepo = notificationRepo,
        )
        advanceUntilIdle()

        assertThat(vm.uiState.value.notificationPreferences)
            .isEqualTo(NotificationPreferences(emailEnabled = true, pushEnabled = false))
        assertThat(vm.uiState.value.hasActivePushToken).isTrue()

        vm.updatePushNotifications(true)
        advanceUntilIdle()

        assertThat(notificationRepo.updateCalls).containsExactly(Triple(UserRole.PATIENT, true, true))
        assertThat(vm.uiState.value.notificationPreferences)
            .isEqualTo(NotificationPreferences(emailEnabled = true, pushEnabled = true))
        assertThat(vm.uiState.value.notificationPreferencesSaved).isTrue()
        assertThat(vm.uiState.value.notificationPreferencesError).isNull()

        vm.updateEmailNotifications(false)
        advanceUntilIdle()

        assertThat(vm.uiState.value.notificationPreferences)
            .isEqualTo(NotificationPreferences(emailEnabled = false, pushEnabled = true))
    }

    @Test
    fun `notification preference save failure rolls back optimistic toggle`() = runTest(testDispatcher) {
        val notificationRepo = FakeRenaperNotificationRepository(
            preferences = NotificationPreferences(emailEnabled = true, pushEnabled = true),
            updateError = IllegalStateException("network_timeout"),
        )
        val (vm, _) = buildViewModel(
            snapshot = PatientProfileSnapshot(careCountry = "AR"),
            notificationRepo = notificationRepo,
        )
        advanceUntilIdle()

        vm.updateEmailNotifications(false)
        advanceUntilIdle()

        assertThat(vm.uiState.value.notificationPreferences)
            .isEqualTo(NotificationPreferences(emailEnabled = true, pushEnabled = true))
        assertThat(vm.uiState.value.notificationPreferencesSaved).isFalse()
        assertThat(vm.uiState.value.notificationPreferencesError).isNotNull()
    }

    @Test
    fun `doctor notification preferences load opt-in state and persist updates`() = runTest(testDispatcher) {
        val doctorUser = User(
            id = "doctor-1",
            email = "doctor@example.com",
            role = UserRole.DOCTOR,
            firstName = "Diego",
            lastName = "Sosa",
        )
        val notificationRepo = FakeRenaperNotificationRepository(
            preferences = NotificationPreferences.defaultsFor(UserRole.DOCTOR),
            activePushToken = false,
        )
        val (vm, _) = buildViewModel(
            snapshot = null,
            user = doctorUser,
            notificationRepo = notificationRepo,
        )
        advanceUntilIdle()

        assertThat(vm.uiState.value.notificationPreferences)
            .isEqualTo(NotificationPreferences(emailEnabled = false, pushEnabled = false))
        assertThat(vm.uiState.value.hasActivePushToken).isFalse()

        vm.updatePushNotifications(true)
        advanceUntilIdle()

        assertThat(notificationRepo.updateCalls).containsExactly(Triple(UserRole.DOCTOR, false, true))
        assertThat(vm.uiState.value.notificationPreferences)
            .isEqualTo(NotificationPreferences(emailEnabled = false, pushEnabled = true))
    }
}
