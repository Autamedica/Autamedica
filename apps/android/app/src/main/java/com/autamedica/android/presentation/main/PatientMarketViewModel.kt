package com.autamedica.android.presentation.main

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.PatientClinicStore
import dagger.Lazy
import com.autamedica.android.domain.model.CareCountrySwitchBlockReason
import com.autamedica.android.domain.model.CareCountrySwitchFailure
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
        val switchFailure: CareCountrySwitchFailure? = null,
        val switchedFromMarket: CareMarket? = null,
        val revision: Long = 0,
    ) : PatientSession {
        val switchFailed: Boolean get() = switchFailure != null
    }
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
        val previousMarket = ready.market
        // Withdraw every destination (including its retained booking and PDF state)
        // before the RPC can commit. A second tap cannot start a competing request.
        session.value = PatientSession.Loading
        clinic.get().clear()
        viewModelScope.launch {
            val result = profiles.switchCareCountry(country, previousMarket?.name)
            appointments.clearCachedAppointmentsForCurrentUser()
            // An interrupted response does not imply rollback. Read back before rendering.
            if (result.getOrNull() == country) {
                publish(
                    patient = patient,
                    result = result,
                    switchedFrom = previousMarket?.takeIf { it.name != country },
                )
            } else {
                val failureReason = CareCountrySwitchBlockReason.fromThrowable(result.exceptionOrNull())
                publish(
                    patient = patient,
                    result = profiles.getCareCountry(),
                    requested = country,
                    failureReason = failureReason,
                    switchedFrom = previousMarket?.takeIf { it.name != country },
                )
            }
        }
    }

    fun cancelPendingDispatchAndRetry() {
        val ready = session.value as? PatientSession.Ready ?: return
        val patient = ready.patient ?: return
        val failure = ready.switchFailure ?: return
        if (!failure.reason.canCancelPendingDispatch) return
        val targetCountry = failure.targetCountry
        val previousMarket = ready.market
        if (CareMarket.from(targetCountry) == null) return

        session.value = PatientSession.Loading
        clinic.get().clear()
        viewModelScope.launch {
            val cancelResult = profiles.cancelPendingPaymentDispatches()
            if (cancelResult.isFailure) {
                publish(
                    patient = patient,
                    result = profiles.getCareCountry(),
                    requested = targetCountry,
                    failureReason = CareCountrySwitchBlockReason.fromThrowable(cancelResult.exceptionOrNull()),
                )
                return@launch
            }
            val switchResult = profiles.switchCareCountry(targetCountry, previousMarket?.name)
            appointments.clearCachedAppointmentsForCurrentUser()
            if (switchResult.getOrNull() == targetCountry) {
                publish(
                    patient = patient,
                    result = switchResult,
                    switchedFrom = previousMarket?.takeIf { it.name != targetCountry },
                )
            } else {
                publish(
                    patient = patient,
                    result = profiles.getCareCountry(),
                    requested = targetCountry,
                    failureReason = CareCountrySwitchBlockReason.fromThrowable(switchResult.exceptionOrNull()),
                    switchedFrom = previousMarket?.takeIf { it.name != targetCountry },
                )
            }
        }
    }

    private fun publish(
        patient: String,
        result: Result<String?>,
        requested: String? = null,
        failureReason: CareCountrySwitchBlockReason? = null,
        switchedFrom: CareMarket? = null,
    ) {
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
        val failed = requested != null && requested != country
        val effectiveSwitchedFrom = if (!failed && switchedFrom != null && market != null && switchedFrom != market) {
            switchedFrom
        } else {
            null
        }
        session.value = PatientSession.Ready(
            route = Route.Main,
            patient = patient,
            market = market,
            switchFailure = if (failed) {
                CareCountrySwitchFailure(
                    targetCountry = requested,
                    reason = failureReason ?: CareCountrySwitchBlockReason.UNKNOWN,
                )
            } else {
                null
            },
            switchedFromMarket = effectiveSwitchedFrom,
            revision = revision,
        )
    }

    fun dismissError() {
        val ready = session.value as? PatientSession.Ready ?: return
        session.value = ready.copy(switchFailure = null)
    }

    fun dismissSwitchNotice() {
        val ready = session.value as? PatientSession.Ready ?: return
        session.value = ready.copy(switchedFromMarket = null)
    }
}
