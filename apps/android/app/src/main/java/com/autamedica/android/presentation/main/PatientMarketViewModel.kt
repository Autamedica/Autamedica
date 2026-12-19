package com.autamedica.android.presentation.main

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.PatientClinicStore
import dagger.Lazy
import com.autamedica.android.domain.model.CareMarket
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.navigation.Route
import com.autamedica.android.navigation.resolveStartupRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal sealed interface PatientSession {
    data object Loading : PatientSession
    data object LookupFailed : PatientSession
    data class Ready(
        val route: Route,
        val patient: String? = null,
        val market: CareMarket? = null,
        val switchFailed: Boolean = false,
        val revision: Long = 0,
    ) : PatientSession
}

@HiltViewModel
internal class PatientMarketViewModel @Inject constructor(
    private val auth: AuthRepository,
    private val profiles: ProfileRepository,
    private val appointments: AppointmentRepository,
    private val preferences: SecurePreferences,
    private val clinic: Lazy<PatientClinicStore>,
) : ViewModel() {
    private val session = MutableStateFlow<PatientSession>(PatientSession.Loading)
    val state = session.asStateFlow()
    private var revision = 0L

    init { reload() }

    fun reload() {
        session.value = PatientSession.Loading
        viewModelScope.launch {
            var user: User? = null
            val route = resolveStartupRoute { auth.getCurrentUser().also { user = it } }
            val patient = user?.takeIf { route == Route.Main && it.role == UserRole.PATIENT }
            if (patient == null) {
                preferences.saveNotificationCountry(null, null)
                session.value = PatientSession.Ready(route)
            } else {
                publish(patient.id, profiles.getCareCountry())
            }
        }
    }

    fun select(country: String) {
        val ready = session.value as? PatientSession.Ready ?: return
        val patient = ready.patient ?: return
        if (CareMarket.from(country) == null || country == ready.market?.name) return
        // Withdraw every destination (including its retained booking and PDF state)
        // before the RPC can commit. A second tap cannot start a competing request.
        session.value = PatientSession.Loading
        clinic.get().clear()
        viewModelScope.launch {
            val result = profiles.switchCareCountry(country, ready.market?.name)
            appointments.clearCachedAppointmentsForCurrentUser()
            // An interrupted response does not imply rollback. Read back before rendering.
            if (result.getOrNull() == country) {
                publish(patient, result)
            } else {
                publish(patient, profiles.getCareCountry(), requested = country)
            }
        }
    }

    private fun publish(patient: String, result: Result<String?>, requested: String? = null) {
        val country = result.getOrNull()
        val market = CareMarket.from(country)
        if (result.isFailure || (country != null && market == null)) {
            session.value = PatientSession.LookupFailed
            return
        }
        if (market != null) {
            clinic.get().apply {
                clear()
                syncSessionUser(patient)
            }
        }
        preferences.saveNotificationCountry(patient, country)
        revision++
        session.value = PatientSession.Ready(
            route = Route.Main,
            patient = patient,
            market = market,
            switchFailed = requested != null && requested != country,
            revision = revision,
        )
    }

    fun dismissError() {
        val ready = session.value as? PatientSession.Ready ?: return
        session.value = ready.copy(switchFailed = false)
    }
}
