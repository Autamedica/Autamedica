package com.autamedica.android.presentation.health

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.remote.invokeEdgeFunctionJson
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.SupabaseClient
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.LocalDate
import javax.inject.Inject

@HiltViewModel
class AdverseEventsViewModel @Inject constructor(
    private val supabase: SupabaseClient,
) : ViewModel() {
    private val _uiState = MutableStateFlow(AdverseEventsUiState())
    val uiState = _uiState.asStateFlow()

    fun onMedicationChange(value: String) {
        _uiState.update { it.copy(medication = value, error = null) }
    }

    fun onSeverityChange(value: String) {
        _uiState.update { it.copy(severity = value, error = null) }
    }

    fun onDescriptionChange(value: String) {
        _uiState.update { it.copy(description = value, error = null) }
    }

    fun onOnsetDateChange(value: String) {
        _uiState.update { it.copy(onsetDate = value, error = null) }
    }

    fun submitReport() {
        val state = _uiState.value
        if (state.isSubmitting || state.isSubmitted) return
        if (state.medication.isBlank() || state.description.isBlank() ||
            runCatching { LocalDate.parse(state.onsetDate) }.isFailure
        ) {
            _uiState.update {
                it.copy(error = "Completá medicamento, fecha de inicio (AAAA-MM-DD) y síntomas.")
            }
            return
        }

        _uiState.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            runCatching {
                val severity = when (state.severity) {
                    "Leve" -> "mild"
                    "Moderada" -> "moderate"
                    else -> "severe"
                }
                val payload = buildJsonObject {
                    put("suspectedDrug", state.medication.trim())
                    put("onsetDate", state.onsetDate)
                    put("severity", severity)
                    put("symptomsDescription", state.description.trim())
                }
                supabase.invokeEdgeFunctionJson("report-adverse-event", payload)
            }.onSuccess {
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        isSubmitted = true,
                        successMessage = "Reporte enviado para revisión clínica. Todavía no se determinó causalidad.",
                        error = null,
                    )
                }
            }.onFailure { error ->
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        error = UiErrorMapper.map(error, "No se pudo enviar el reporte"),
                    )
                }
            }
        }
    }
}

data class AdverseEventsUiState(
    val medication: String = "",
    val severity: String = "Leve",
    val onsetDate: String = LocalDate.now().toString(),
    val description: String = "",
    val isSubmitting: Boolean = false,
    val isSubmitted: Boolean = false,
    val successMessage: String? = null,
    val error: String? = null,
)
