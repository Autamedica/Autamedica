package com.autamedica.android.presentation.vademecum

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.PublicVademecum
import com.autamedica.android.domain.model.PublishedInteraction
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.repository.PublicVademecumRepository
import com.autamedica.android.presentation.doctors.prescriptions.SafetyActionLabel
import com.autamedica.android.presentation.doctors.prescriptions.SafetyAlertKind
import com.autamedica.android.presentation.doctors.prescriptions.SafetyAlertsModel
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

sealed interface PublicVademecumState {
    data object Loading : PublicVademecumState
    data object Unavailable : PublicVademecumState
    data class Ready(val catalog: PublicVademecum) : PublicVademecumState
}

@HiltViewModel
class PublicVademecumViewModel @Inject constructor(
    private val repository: PublicVademecumRepository,
) : ViewModel() {
    private val state = MutableStateFlow<PublicVademecumState>(PublicVademecumState.Loading)
    val uiState = state.asStateFlow()

    init {
        load()
    }

    fun load() {
        state.value = PublicVademecumState.Loading
        viewModelScope.launch {
            state.value = try {
                PublicVademecumState.Ready(repository.load())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                PublicVademecumState.Unavailable
            }
        }
    }
}

internal fun PublishedInteraction.actionLabel(): SafetyActionLabel =
    SafetyAlertsModel.classifySafetyActionLabel(
        kind = when (severity) {
            VademecumSeverityTier.CONTRAINDICATED -> SafetyAlertKind.CONTRAINDICATED
            VademecumSeverityTier.MAJOR_ACTION_REQUIRED -> SafetyAlertKind.MAJOR
            VademecumSeverityTier.MODERATE_MONITOR, VademecumSeverityTier.MINOR -> SafetyAlertKind.MODERATE
        },
        actionText = action,
        consequenceText = consequence,
        adjustmentText = null,
    )
