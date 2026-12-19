package com.autamedica.android.presentation.main

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.PatientClinicStore
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.CareMarket
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.google.common.truth.Truth.assertThat
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

private class FakeAuthRepository : AuthRepository {
    override fun observeSession(): Flow<User?> = flowOf(User("patient", "", UserRole.PATIENT))
    override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> =
        Result.failure(NotImplementedError())
    override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> =
        Result.failure(NotImplementedError())
    override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> =
        Result.failure(NotImplementedError())
    override suspend fun logout() = Unit
    override suspend fun getCurrentUser(): User = User("patient", "", UserRole.PATIENT)
}

private class FakeProfileRepository : ProfileRepository {
    var careCountry: Result<String?> = Result.success("AR")
    var switchResult: suspend (String, String?) -> Result<String> = { country, _ -> Result.success(country) }
    var switchCalls = 0

    override suspend fun getProfile(): Result<User> = Result.success(User("patient", "", UserRole.PATIENT))
    override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> = Result.success(null)
    override suspend fun getCareCountry(): Result<String?> = careCountry
    override suspend fun switchCareCountry(country: String, expected: String?): Result<String> {
        switchCalls++
        return switchResult(country, expected)
    }
    override suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User> =
        Result.failure(NotImplementedError())
    override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit> =
        Result.success(Unit)
}

private class FakeAppointmentRepository : AppointmentRepository {
    var clearCalls = 0
    override suspend fun getUpcomingAppointments(): Result<List<Appointment>> = Result.success(emptyList())
    override suspend fun getAppointmentById(id: String): Result<Appointment> = Result.failure(NotImplementedError())
    override suspend fun updateAppointmentNotes(id: String, notes: String): Result<Unit> = Result.success(Unit)
    override suspend fun clearCachedAppointmentsForCurrentUser(): Result<Unit> {
        clearCalls++
        return Result.success(Unit)
    }
    override suspend fun getAvailableDoctors(specialty: String?): Result<List<DoctorBookingInfo>> =
        Result.success(emptyList())
    override suspend fun bookAppointment(
        doctorId: String,
        startTime: String,
        endTime: String,
        type: String,
        reason: String?,
        paymentRequired: Boolean,
    ): Result<Appointment> = Result.failure(NotImplementedError())
}

@OptIn(ExperimentalCoroutinesApi::class)
class PatientMarketViewModelTest {
    private val dispatcher = UnconfinedTestDispatcher()
    private val profiles = FakeProfileRepository()
    private val appointments = FakeAppointmentRepository()
    private val preferences = mockk<SecurePreferences>(relaxed = true)
    private val clinic = mockk<PatientClinicStore>(relaxed = true)

    @Before
    fun setup() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun reset() = Dispatchers.resetMain()

    private fun create() = PatientMarketViewModel(
        FakeAuthRepository(),
        profiles,
        appointments,
        preferences,
    ) { clinic }

    @Test
    fun switchPublishesOnlyConfirmedMarketAndDropsRepeatedTaps() = runTest(dispatcher) {
        val response = CompletableDeferred<String>()
        profiles.switchResult = { _, _ -> Result.success(response.await()) }
        val model = create()
        val initial = model.state.value as PatientSession.Ready
        assertThat(initial.market).isEqualTo(CareMarket.AR)
        assertThat(initial.market?.currency).isEqualTo("ARS")
        assertThat(initial.market?.languageTag).isEqualTo("es-AR")
        model.select("BR")
        model.select("AR")
        assertThat(model.state.value).isEqualTo(PatientSession.Loading)
        verify(exactly = 0) { preferences.saveNotificationCountry("patient", "BR") }
        response.complete("BR")
        val confirmed = model.state.value as PatientSession.Ready
        assertThat(confirmed.market).isEqualTo(CareMarket.BR)
        assertThat(confirmed.market?.currency).isEqualTo("BRL")
        assertThat(confirmed.market?.languageTag).isEqualTo("pt-BR")
        assertThat(profiles.switchCalls).isEqualTo(1)
        assertThat(appointments.clearCalls).isAtLeast(1)
        verify { preferences.saveNotificationCountry("patient", "BR") }

        profiles.switchResult = { country, _ -> Result.success(country) }
        model.select("AR")
        val returned = model.state.value as PatientSession.Ready
        assertThat(returned.market).isEqualTo(initial.market)
        assertThat(returned.revision).isGreaterThan(confirmed.revision)
    }

    @Test
    fun interruptedConfirmationReloadsInsteadOfGuessingWhetherWriteCommitted() = runTest(dispatcher) {
        profiles.switchResult = { _, _ -> Result.failure(IllegalStateException("timeout")) }
        val model = create()
        model.select("BR")
        val rejected = model.state.value as PatientSession.Ready
        assertThat(rejected.switchFailed).isTrue()
        assertThat(rejected.market).isEqualTo(CareMarket.AR)
        profiles.careCountry = Result.success("BR")
        model.select("BR")
        val recovered = model.state.value as PatientSession.Ready
        assertThat(recovered.market).isEqualTo(CareMarket.BR)
        assertThat(recovered.switchFailed).isFalse()
    }

    @Test
    fun offlineAfterSwitchDoesNotRemountCachedPatientData() = runTest(dispatcher) {
        val model = create()
        profiles.switchResult = { _, _ -> Result.failure(IllegalStateException()) }
        profiles.careCountry = Result.failure(IllegalStateException())
        model.select("BR")
        assertThat(model.state.value).isEqualTo(PatientSession.LookupFailed)
    }
}
