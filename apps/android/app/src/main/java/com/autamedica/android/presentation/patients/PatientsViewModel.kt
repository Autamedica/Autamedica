package com.autamedica.android.presentation.patients

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.ExternalPatientRecord
import com.autamedica.android.domain.repository.loadDoctorSession
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.model.RegisterExternalPatientRequest
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorPatientWorkspaceRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.presentation.health.localizedCopy
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class PatientsUiState(
    val access: DoctorAccess = DoctorAccess.loading(),
    val patients: List<PatientSummary> = emptyList(),
    val searchQuery: String = "",
    val filter: PatientFilter = PatientFilter.ALL,
    val groups: PatientGroups = PatientGroups(),
    val totalCount: Int = 0,
    val upcomingCount: Int = 0,
    val recentCount: Int = 0,
    val externalCount: Int = 0,
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val isCreatingExternal: Boolean = false,
    val createExternalError: String? = null,
    val doctorCountryCode: String? = null,
    val error: String? = null,
) {
    val canRegisterExternal get() = access.canPractice && !isLoading && !isRefreshing &&
        !isCreatingExternal && error == null
}

@HiltViewModel
class PatientsViewModel @Inject constructor(
    private val doctorRepository: DoctorRepository,
    private val workspaceRepository: DoctorPatientWorkspaceRepository,
    private val authRepository: AuthRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(PatientsUiState())
    val uiState: StateFlow<PatientsUiState> = _uiState.asStateFlow()

    private var loadJob: Job? = null

    init {
        loadPatients()
    }

    fun refresh() {
        _uiState.update { it.copy(isRefreshing = true) }
        loadPatients()
    }

    fun onSearchQueryChange(query: String) {
        _uiState.update { recompute(it.copy(searchQuery = query)) }
    }

    fun onFilterSelected(filter: PatientFilter) {
        _uiState.update { recompute(it.copy(filter = filter)) }
    }

    fun clearCreateExternalError() {
        _uiState.update { it.copy(createExternalError = null) }
    }

    fun registerExternalPatient(
        fullName: String,
        documentNumber: String,
        gender: String,
        birthDate: String?,
        contact: String?,
        onCreated: (String) -> Unit,
    ) {
        val state = _uiState.value
        if (!state.canRegisterExternal) return
        _uiState.update { it.copy(isCreatingExternal = true, createExternalError = null) }
        viewModelScope.launch {
            val access = doctorRepository.loadDoctorSession(authRepository).access
            ensureActive()
            if (!access.canPractice || access.profile?.id != state.access.profile?.id) {
                _uiState.value = PatientsUiState(
                    access = if (access.canPractice) DoctorAccess.error(DoctorAccessError.IDENTITY) else access,
                    isLoading = false,
                )
                return@launch
            }
            if (_uiState.value.access !== state.access) {
                _uiState.update { it.copy(isCreatingExternal = false) }
                return@launch
            }
            val isPt = access.profile?.countryCode == "BR"
            workspaceRepository.registerExternalPatient(
                RegisterExternalPatientRequest(
                    fullName = fullName,
                    documentNumber = documentNumber,
                    gender = gender,
                    birthDate = birthDate,
                    contact = contact,
                ),
            ).onSuccess { created ->
                _uiState.update { it.copy(isCreatingExternal = false, createExternalError = null) }
                loadPatients()
                onCreated(created.patientId)
            }.onFailure {
                _uiState.update {
                    it.copy(
                        isCreatingExternal = false,
                        createExternalError = localizedCopy(
                            "No se pudo registrar el paciente externo",
                            "Não foi possível cadastrar o paciente externo",
                            isPt,
                        ),
                    )
                }
            }
        }
    }

    private fun loadPatients() {
        loadJob?.cancel()
        _uiState.update { it.copy(access = DoctorAccess.loading(), error = null, isCreatingExternal = false) }
        loadJob = viewModelScope.launch {
            val (user, access) = doctorRepository.loadDoctorSession(authRepository)
            ensureActive()
            val profile = access.profile
            if (!access.canPractice || profile == null) {
                _uiState.value = PatientsUiState(
                    access = access,
                    isLoading = false,
                    doctorCountryCode = profile?.countryCode,
                    error = when {
                        user == null -> "Error de autenticacion"
                        access.failure != null -> "No se pudo identificar al doctor"
                        else -> null
                    },
                )
                return@launch
            }
            val assigned = async { doctorRepository.getDoctorPatients(profile.id) }
            val external = async { workspaceRepository.getExternalPatients() }
            val result = assigned.await()
            val externalList = external.await().getOrDefault(emptyList())
            ensureActive()
            val failed = result.isFailure && externalList.isEmpty()
            _uiState.update {
                recompute(
                    it.copy(
                        access = access,
                        patients = mergePatients(result.getOrDefault(emptyList()), externalList),
                        doctorCountryCode = profile.countryCode,
                        isLoading = false,
                        isRefreshing = false,
                        error = if (failed) localizedCopy(
                            "Error al cargar pacientes", "Erro ao carregar pacientes", profile.countryCode == "BR",
                        ) else null,
                    ),
                )
            }
        }
    }

    private fun mergePatients(
        assigned: List<PatientSummary>,
        external: List<ExternalPatientRecord>,
    ): List<PatientSummary> {
        val byId = LinkedHashMap<String, PatientSummary>()
        for (p in assigned) {
            byId[p.id] = p
        }
        for (ext in external) {
            val parts = ext.fullName.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
            val firstName = parts.firstOrNull().orEmpty()
            val lastName = if (parts.size > 1) parts.drop(1).joinToString(" ") else ""
            val existing = byId[ext.patientId]
            if (existing != null) {
                byId[ext.patientId] = existing.copy(
                    firstName = existing.firstName.ifBlank { firstName },
                    lastName = existing.lastName.ifBlank { lastName },
                    birthDate = existing.birthDate ?: ext.birthDate,
                    gender = existing.gender ?: ext.gender,
                    documentNumber = existing.documentNumber ?: ext.dni,
                    isExternal = true,
                    contact = existing.contact ?: ext.contact,
                )
            } else {
                byId[ext.patientId] = PatientSummary(
                    id = ext.patientId,
                    userId = "",
                    firstName = firstName,
                    lastName = lastName,
                    birthDate = ext.birthDate,
                    gender = ext.gender,
                    appointmentCount = 0,
                    documentNumber = ext.dni,
                    isExternal = true,
                    contact = ext.contact,
                )
            }
        }
        return byId.values.toList()
    }

    private fun recompute(state: PatientsUiState): PatientsUiState {
        val groups = PatientListLogic.buildResults(state.patients, state.searchQuery, state.filter)
        return state.copy(
            groups = groups,
            totalCount = state.patients.size,
            upcomingCount = PatientListLogic.upcomingCount(state.patients),
            recentCount = PatientListLogic.recentCount(state.patients),
            externalCount = PatientListLogic.externalCount(state.patients),
        )
    }
}
