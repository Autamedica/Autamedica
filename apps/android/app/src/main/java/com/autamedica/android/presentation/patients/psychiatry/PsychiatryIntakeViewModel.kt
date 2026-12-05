package com.autamedica.android.presentation.patients.psychiatry

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import javax.inject.Inject

data class PsychiatryIntakeUiState(
    val reasonForVisit: String = "",
    val currentMedication: String = "",
    val previousHistory: String = "",
    val isLoading: Boolean = false,
    val isSubmitted: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class PsychiatryIntakeViewModel @Inject constructor(
    private val supabase: SupabaseClient,
) : ViewModel() {

    private val _uiState = MutableStateFlow(PsychiatryIntakeUiState())
    val uiState: StateFlow<PsychiatryIntakeUiState> = _uiState.asStateFlow()

    fun onReasonForVisitChanged(reason: String) {
        _uiState.update { it.copy(reasonForVisit = reason, error = null) }
    }

    fun onCurrentMedicationChanged(medication: String) {
        _uiState.update { it.copy(currentMedication = medication, error = null) }
    }

    fun onPreviousHistoryChanged(history: String) {
        _uiState.update { it.copy(previousHistory = history, error = null) }
    }

    fun submitIntake() {
        val snapshot = _uiState.value
        if (snapshot.isLoading || snapshot.reasonForVisit.isBlank()) return

        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            try {
                val userId = supabase.auth.currentSessionOrNull()?.user?.id
                    ?: throw IllegalStateException("Iniciá sesión para guardar la evaluación")

                val patientId = supabase.postgrest.from("patients")
                    .select(Columns.list("id")) {
                        filter {
                            eq("user_id", userId)
                            eq("active", true)
                        }
                        limit(1)
                    }
                    .decodeList<PsychiatryPatientRow>()
                    .firstOrNull()?.id
                    ?: throw IllegalStateException("No se encontró un perfil de paciente activo")

                val existingIntake = supabase.postgrest.from("psychiatry_intakes")
                    .select(Columns.list("id", "deleted_at")) {
                        filter { eq("patient_id", patientId) }
                    }
                    .decodeList<PsychiatryIntakeRow>()
                    .firstOrNull { it.deletedAt == null }

                val intakeId = existingIntake?.id ?: run {
                    supabase.postgrest.from("psychiatry_intakes").insert(
                        buildJsonObject {
                            put("patient_id", patientId)
                            put("status", "in_progress")
                            put("treatment_context", "tdah_stimulants")
                            put("last_phase", "wizard_intake")
                            put("completion_percentage", 0)
                            put("sections_status", buildJsonObject { put("completed", false) })
                            // Privacy and clinical terms are not accepted by this autosave.
                            put("privacy_accepted", false)
                            put("terms_accepted", false)
                        }
                    )
                    supabase.postgrest.from("psychiatry_intakes")
                        .select(Columns.list("id")) {
                            filter { eq("patient_id", patientId) }
                            limit(1)
                        }
                        .decodeList<PsychiatryPatientRow>()
                        .firstOrNull()?.id
                        ?: throw IllegalStateException("No se pudo confirmar la admisión psiquiátrica")
                }

                val existingSection = supabase.postgrest.from("psychiatry_intake_sections")
                    .select(Columns.list("id", "data")) {
                        filter {
                            eq("intake_id", intakeId)
                            eq("section", "wizard_intake")
                        }
                        limit(1)
                    }
                    .decodeList<PsychiatryIntakeSectionRow>()
                    .firstOrNull()

                val mergedData = buildJsonObject {
                    existingSection?.data?.forEach { (key, value) -> put(key, value) }
                    put("reason_for_visit", snapshot.reasonForVisit.trim())
                    put("current_medication", snapshot.currentMedication.trim())
                    put("previous_history", snapshot.previousHistory.trim())
                    put("saved_at", Instant.now().toString())
                    put("source", "android_patient_intake")
                }
                val now = Instant.now().toString()
                if (existingSection == null) {
                    supabase.postgrest.from("psychiatry_intake_sections").insert(
                        buildJsonObject {
                            put("intake_id", intakeId)
                            put("section", "wizard_intake")
                            put("phase", "wizard_intake")
                            put("data", mergedData)
                            put("completed", false)
                            put("updated_at", now)
                        }
                    )
                } else {
                    supabase.postgrest.from("psychiatry_intake_sections").update(
                        buildJsonObject {
                            put("phase", "wizard_intake")
                            put("data", mergedData)
                            put("completed", false)
                            put("completed_at", null as String?)
                            put("updated_at", now)
                        }
                    ) {
                        filter { eq("id", existingSection.id) }
                    }
                }

                supabase.postgrest.from("psychiatry_intakes").update(
                    buildJsonObject {
                        put("status", "in_progress")
                        put("last_phase", "wizard_intake")
                        put("updated_at", now)
                    }
                ) {
                    filter { eq("id", intakeId) }
                }

                val persisted = supabase.postgrest.from("psychiatry_intake_sections")
                    .select(Columns.list("id", "data", "completed")) {
                        filter {
                            eq("intake_id", intakeId)
                            eq("section", "wizard_intake")
                        }
                        limit(1)
                    }
                    .decodeList<PsychiatryIntakeSectionRow>()
                    .firstOrNull()

                check(
                    persisted != null &&
                        persisted.data["reason_for_visit"] != null &&
                        persisted.completed == false
                ) { "No se confirmó el guardado del borrador" }

                _uiState.update { it.copy(isLoading = false, isSubmitted = true, error = null) }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isSubmitted = false,
                        error = UiErrorMapper.map(error, "No se pudo guardar el borrador"),
                    )
                }
            }
        }
    }
}

@Serializable
private data class PsychiatryPatientRow(val id: String)

@Serializable
private data class PsychiatryIntakeRow(
    val id: String,
    @SerialName("deleted_at") val deletedAt: String? = null,
)

@Serializable
private data class PsychiatryIntakeSectionRow(
    val id: String,
    val data: JsonObject,
    val completed: Boolean = false,
)
