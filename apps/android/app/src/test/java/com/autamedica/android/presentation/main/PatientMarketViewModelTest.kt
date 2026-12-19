package com.autamedica.android.presentation.main

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.PatientClinicStore
import com.autamedica.android.domain.model.CareMarket
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.google.common.truth.Truth.assertThat
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PatientMarketViewModelTest {
    private val dispatcher = UnconfinedTestDispatcher()
    private val auth = mockk<AuthRepository>()
    private val profiles = mockk<ProfileRepository>()
    private val appointments = mockk<AppointmentRepository>()
    private val preferences = mockk<SecurePreferences>(relaxed = true)
    private val clinic = mockk<PatientClinicStore>(relaxed = true)

    @Before
    fun setup() {
        Dispatchers.setMain(dispatcher)
        coEvery { auth.getCurrentUser() } returns User("patient", "", UserRole.PATIENT)
        coEvery { profiles.getCareCountry() } returns Result.success("AR")
        coEvery { appointments.clearCachedAppointmentsForCurrentUser() } returns Result.success(Unit)
    }

    @After
    fun reset() = Dispatchers.resetMain()

    private fun create() = PatientMarketViewModel(auth, profiles, appointments, preferences) { clinic }

    @Test
    fun switchPublishesOnlyConfirmedMarketAndDropsRepeatedTaps() = runTest(dispatcher) {
        val response = CompletableDeferred<String>()
        coEvery { profiles.switchCareCountry("BR", "AR") } coAnswers { Result.success(response.await()) }
        val model = create()
        advanceUntilIdle()
        val initial = model.state.value as PatientSession.Ready
        assertThat(initial.market).isEqualTo(CareMarket.AR)
        assertThat(initial.market?.currency).isEqualTo("ARS")
        assertThat(initial.market?.languageTag).isEqualTo("es-AR")
        model.select("BR")
        model.select("AR")
        runCurrent()
        assertThat(model.state.value).isEqualTo(PatientSession.Loading)
        verify(exactly = 0) { preferences.saveNotificationCountry("patient", "BR") }
        response.complete("BR")
        advanceUntilIdle()
        val confirmed = model.state.value as PatientSession.Ready
        assertThat(confirmed.market).isEqualTo(CareMarket.BR)
        assertThat(confirmed.market?.currency).isEqualTo("BRL")
        assertThat(confirmed.market?.languageTag).isEqualTo("pt-BR")
        coVerify(exactly = 1) { profiles.switchCareCountry(any(), any()) }
        coVerify { appointments.clearCachedAppointmentsForCurrentUser() }
        verify { preferences.saveNotificationCountry("patient", "BR") }

        coEvery { profiles.switchCareCountry("AR", "BR") } returns Result.success("AR")
        model.select("AR")
        advanceUntilIdle()
        val returned = model.state.value as PatientSession.Ready
        assertThat(returned.market).isEqualTo(initial.market)
        assertThat(returned.revision).isGreaterThan(confirmed.revision)
    }

    @Test
    fun interruptedConfirmationReloadsInsteadOfGuessingWhetherWriteCommitted() = runTest(dispatcher) {
        coEvery { profiles.switchCareCountry("BR", "AR") } returns Result.failure(IllegalStateException("timeout"))
        val model = create()
        advanceUntilIdle()
        model.select("BR")
        advanceUntilIdle()
        val rejected = model.state.value as PatientSession.Ready
        assertThat(rejected.switchFailed).isTrue()
        assertThat(rejected.market).isEqualTo(CareMarket.AR)
        coEvery { profiles.getCareCountry() } returns Result.success("BR")
        model.select("BR")
        advanceUntilIdle()
        val recovered = model.state.value as PatientSession.Ready
        assertThat(recovered.market).isEqualTo(CareMarket.BR)
        assertThat(recovered.switchFailed).isFalse()
    }

    @Test
    fun offlineAfterSwitchDoesNotRemountCachedPatientData() = runTest(dispatcher) {
        val model = create()
        advanceUntilIdle()
        coEvery { profiles.switchCareCountry("BR", "AR") } returns Result.failure(IllegalStateException())
        coEvery { profiles.getCareCountry() } returns Result.failure(IllegalStateException())
        model.select("BR")
        advanceUntilIdle()
        assertThat(model.state.value).isEqualTo(PatientSession.LookupFailed)
    }
}
