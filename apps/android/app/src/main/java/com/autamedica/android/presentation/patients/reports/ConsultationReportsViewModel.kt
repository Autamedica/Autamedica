package com.autamedica.android.presentation.patients.reports

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import javax.inject.Inject

data class ConsultationReport(
    val id: String,
    val date: String,
    val diagnosis: String,
    val instructions: String,
    val doctorName: String,
)

data class ConsultationReportsUiState(
    val isLoading: Boolean = true,
    val reports: List<ConsultationReport> = emptyList(),
    val error: String? = null,
)

@HiltViewModel
class ConsultationReportsViewModel @Inject constructor(
    private val supabase: SupabaseClient,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ConsultationReportsUiState())
    val uiState = _uiState.asStateFlow()

    init {
        loadReports()
    }

    fun refresh() {
        loadReports()
    }

    private fun loadReports() {
        if (_uiState.value.isLoading && _uiState.value.reports.isNotEmpty()) return
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            runCatching {
                val userId = supabase.auth.currentSessionOrNull()?.user?.id
                    ?: throw IllegalStateException("Iniciá sesión para consultar tus informes")

                val patientId = supabase.postgrest.from("patients")
                    .select(Columns.list("id")) {
                        filter {
                            eq("user_id", userId)
                            eq("active", true)
                        }
                        limit(1)
                    }
                    .decodeList<ConsultationPatientRow>()
                    .firstOrNull()?.id
                    ?: throw IllegalStateException("No se encontró un perfil de paciente activo")

                supabase.postgrest.from("medical_records")
                    .select(Columns.list("id", "title", "date_recorded", "content")) {
                        filter {
                            eq("patient_id", patientId)
                            eq("type", "consultation")
                        }
                        order("date_recorded", Order.DESCENDING)
                        limit(50)
                    }
                    .decodeList<ConsultationRecordRow>()
                    .map { row ->
                        ConsultationReport(
                            id = row.id,
                            date = row.dateRecorded.orEmpty(),
                            diagnosis = row.content.stringValue(
                                "assessment",
                                "cie10_description",
                                "subjective",
                            ) ?: row.title,
                            instructions = row.content.stringValue(
                                "plan",
                                "doctorNotes",
                                "notes",
                            ) ?: "No hay indicaciones adicionales registradas.",
                            // Do not invent professional names when the relationship is not resolved.
                            doctorName = "Profesional tratante",
                        )
                    }
            }.onSuccess { reports ->
                _uiState.update {
                    it.copy(isLoading = false, reports = reports, error = null)
                }
            }.onFailure { error ->
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = UiErrorMapper.map(error, "No se pudieron cargar los informes"),
                    )
                }
            }
        }
    }
}

@Serializable
private data class ConsultationPatientRow(val id: String)

@Serializable
private data class ConsultationRecordRow(
    val id: String,
    val title: String,
    @SerialName("date_recorded") val dateRecorded: String? = null,
    val content: JsonObject,
)

private fun JsonObject.stringValue(vararg keys: String): String? {
    for (key in keys) {
        val value = this[key] as? JsonPrimitive
        val text = value?.contentOrNull?.trim()
        if (!text.isNullOrBlank()) return text
    }
    return null
}
