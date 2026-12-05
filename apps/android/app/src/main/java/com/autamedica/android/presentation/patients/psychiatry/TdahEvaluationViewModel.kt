package com.autamedica.android.presentation.patients.psychiatry

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.remote.invokeEdgeFunctionJson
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
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import javax.inject.Inject

data class TdahQuestion(
    val id: Int,
    val text: String,
    val score: Int? = null,
)

data class TdahState(
    val isLoading: Boolean = false,
    val isCompleted: Boolean = false,
    val savedMessage: String? = null,
    val error: String? = null,
    val questions: List<TdahQuestion> = listOf(
        TdahQuestion(1, "¿Con qué frecuencia tiene dificultad para terminar los detalles finales de un proyecto?"),
        TdahQuestion(2, "¿Con qué frecuencia tiene dificultad para ordenar las cosas en tareas organizativas?"),
        TdahQuestion(3, "¿Con qué frecuencia tiene problemas para recordar citas u obligaciones?"),
        TdahQuestion(4, "¿Cuándo tiene una tarea que requiere pensar mucho, con qué frecuencia la evita o posterga?"),
        TdahQuestion(5, "¿Con qué frecuencia mueve o retuerce las manos o los pies al tener que permanecer sentado?"),
        TdahQuestion(6, "¿Con qué frecuencia se siente demasiado activo o impulsado por un motor interno?"),
    ),
)

@HiltViewModel
class TdahEvaluationViewModel @Inject constructor(
    private val supabase: SupabaseClient,
) : ViewModel() {
    private val _state = MutableStateFlow(TdahState())
    val state: StateFlow<TdahState> = _state.asStateFlow()

    fun updateScore(questionId: Int, score: Int) {
        if (score !in 0..4) return
        _state.update { current ->
            current.copy(
                questions = current.questions.map { q ->
                    if (q.id == questionId) q.copy(score = score) else q
                },
                error = null,
            )
        }
    }

    fun submitEvaluation() {
        val snapshot = _state.value
        if (snapshot.isLoading || snapshot.isCompleted) return
        if (snapshot.questions.any { it.score == null }) {
            _state.update { it.copy(error = "Respondé las seis preguntas para guardar la autoevaluación.") }
            return
        }

        _state.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            try {
                val userId = supabase.auth.currentSessionOrNull()?.user?.id
                    ?: throw IllegalStateException("Iniciá sesión para guardar las respuestas")
                val patientId = supabase.postgrest.from("patients")
                    .select(Columns.list("id")) {
                        filter {
                            eq("user_id", userId)
                            eq("active", true)
                        }
                        limit(1)
                    }
                    .decodeList<TdahPatientRow>()
                    .firstOrNull()?.id
                    ?: throw IllegalStateException("No se encontró un perfil de paciente activo")

                val intake = supabase.postgrest.from("psychiatry_intakes")
                    .select(Columns.list("id", "locked", "deleted_at")) {
                        filter { eq("patient_id", patientId) }
                        limit(1)
                    }
                    .decodeList<TdahIntakeRow>()
                    .firstOrNull { it.deletedAt == null }

                if (intake?.locked == true) {
                    throw IllegalStateException("La admisión está cerrada y no admite nuevas respuestas.")
                }

                val intakeId = intake?.id ?: run {
                    supabase.postgrest.from("psychiatry_intakes").insert(
                        buildJsonObject {
                            put("patient_id", patientId)
                            put("status", "in_progress")
                            put("treatment_context", "tdah_stimulants")
                            put("last_phase", "wizard_intake")
                            put("completion_percentage", 0)
                            put("sections_status", buildJsonObject { put("wizard_intake", false) })
                            put("privacy_accepted", false)
                            put("terms_accepted", false)
                        }
                    )
                    supabase.postgrest.from("psychiatry_intakes")
                        .select(Columns.list("id")) {
                            filter { eq("patient_id", patientId) }
                            limit(1)
                        }
                        .decodeList<TdahPatientRow>()
                        .firstOrNull()?.id
                        ?: throw IllegalStateException("No se pudo crear la admisión")
                }

                val responseData = buildJsonArray {
                    snapshot.questions.forEach { question ->
                        add(buildJsonObject {
                            put("question_id", question.id)
                            put("response_value", requireNotNull(question.score))
                        })
                    }
                }
                val data = buildJsonObject {
                    put("instrument", "patient_self_report_6_items")
                    put("instrument_version", "1")
                    put("diagnostic_interpretation", "none")
                    put("responses", responseData)
                }

                val section = supabase.postgrest.from("psychiatry_intake_sections")
                    .select(Columns.list("id")) {
                        filter {
                            eq("intake_id", intakeId)
                            eq("section", "tdah_screening")
                        }
                        limit(1)
                    }
                    .decodeList<TdahSectionIdRow>()
                    .firstOrNull()

                val now = java.time.Instant.now().toString()
                if (section == null) {
                    supabase.postgrest.from("psychiatry_intake_sections").insert(
                        buildJsonObject {
                            put("intake_id", intakeId)
                            put("section", "tdah_screening")
                            put("phase", "conversational_symptoms")
                            put("data", data)
                            put("completed", false)
                            put("updated_at", now)
                        }
                    )
                } else {
                    supabase.postgrest.from("psychiatry_intake_sections").update(
                        buildJsonObject {
                            put("data", data)
                            put("phase", "conversational_symptoms")
                            put("completed", false)
                            put("completed_at", null as String?)
                            put("updated_at", now)
                        }
                    ) {
                        filter { eq("id", section.id) }
                    }
                }

                val persisted = supabase.postgrest.from("psychiatry_intake_sections")
                    .select(Columns.list("data", "completed")) {
                        filter {
                            eq("intake_id", intakeId)
                            eq("section", "tdah_screening")
                        }
                        limit(1)
                    }
                    .decodeList<TdahSectionDataRow>()
                    .firstOrNull()
                check(persisted?.data?.get("responses") != null && persisted.completed == false) {
                    "No se pudo confirmar el guardado de las respuestas"
                }

                _state.update {
                    it.copy(
                        isLoading = false,
                        isCompleted = true,
                        savedMessage = "Tus respuestas quedaron guardadas como autoevaluación informativa. No confirma ni descarta TDAH y no reemplaza una evaluación profesional.",
                        error = null,
                    )
                }
            } catch (error: Exception) {
                _state.update {
                    it.copy(
                        isLoading = false,
                        isCompleted = false,
                        error = UiErrorMapper.map(error, "No se pudieron guardar las respuestas"),
                    )
                }
            }
        }
    }
}

@kotlinx.serialization.Serializable
private data class TdahPatientRow(val id: String)

@kotlinx.serialization.Serializable
private data class TdahIntakeRow(
    val id: String,
    val locked: Boolean = false,
    @kotlinx.serialization.SerialName("deleted_at") val deletedAt: String? = null,
)

@kotlinx.serialization.Serializable
private data class TdahSectionIdRow(val id: String)

@kotlinx.serialization.Serializable
private data class TdahSectionDataRow(
    val data: JsonObject,
    val completed: Boolean = false,
)
