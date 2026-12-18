package com.autamedica.android.presentation.doctors.medicalorders

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.domain.model.CreateMedicalOrderRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.domain.repository.MedicalOrderRepository
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.presentation.common.UiErrorMapper
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.OrderErrorMapper
import com.autamedica.android.presentation.doctors.common.PatientSelectorController
import com.autamedica.android.presentation.doctors.common.PatientSelectorUiState
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class OrderFilter(val label: String, val studyType: StudyType?) {
    ALL("Todas", null),
    LABORATORY("Laboratorio", StudyType.LABORATORY),
    IMAGING("Imágenes", StudyType.IMAGING),
    CARDIOLOGY("Cardiología", StudyType.CARDIOLOGY),
    OTHER("Otros", StudyType.OTHER);
}

data class DoctorMedicalOrdersUiState(
    val isLoading: Boolean = false,
    val orders: List<MedicalOrder> = emptyList(),
    val filteredOrders: List<MedicalOrder> = emptyList(),
    val selectedFilter: OrderFilter = OrderFilter.ALL,
    val searchQuery: String = "",
    val totalCount: Int = 0,
    val labCount: Int = 0,
    val imagingCount: Int = 0,
    val cardioCount: Int = 0,
    val otherCount: Int = 0,

    // Patient selection & remote selector state
    val selectedPatient: PrescriptionPatientItem? = null,
    val isLoadingPatients: Boolean = false,
    val patientSelector: PatientSelectorUiState = PatientSelectorUiState(),
    val doctorEligibility: DoctorEligibility? = null,
    val isLoadingEligibility: Boolean = false,
    val isRegisteringDni: Boolean = false,
    val dniLookupError: String? = null,
    @StringRes val dniLookupErrorResId: Int? = null,
    val needsManualName: Boolean = false,

    // Form fields for creation
    val patientId: String = "",
    val studyType: StudyType = StudyType.LABORATORY,
    val practices: List<String> = listOf(""),
    val diagnosis: String = "",
    val notes: String = "",

    val isSubmitting: Boolean = false,
    val createdOrder: MedicalOrder? = null,
    val userMessage: String? = null,
    @StringRes val userMessageResId: Int? = null,
    val userMessageArgs: List<String> = emptyList(),
    val errorMessage: String? = null,
    @StringRes val errorMessageResId: Int? = null,
    val errorMessageArgs: List<Any> = emptyList(),
    val errorAction: ClinicalErrorAction = ClinicalErrorAction.NONE,
    val isDiagnosisValidationError: Boolean = false,
)

@HiltViewModel
class DoctorMedicalOrdersViewModel @Inject constructor(
    private val medicalOrderRepository: MedicalOrderRepository,
    private val prescriptionRepository: PrescriptionRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(DoctorMedicalOrdersUiState())
    val uiState: StateFlow<DoctorMedicalOrdersUiState> = _uiState.asStateFlow()

    private val selectorController = PatientSelectorController(
        scope = viewModelScope,
        repository = prescriptionRepository,
    ) { selectorState ->
        _uiState.update { current ->
            current.copy(
                patientSelector = selectorState,
                isLoadingPatients = selectorState.isBusy,
            )
        }
    }

    private var eligibilityJob: Job? = null

    init {
        loadOrders()
        loadEligibility()
    }

    fun loadEligibility() {
        eligibilityJob?.cancel()
        _uiState.update { it.copy(doctorEligibility = null, isLoadingEligibility = true) }
        eligibilityJob = viewModelScope.launch {
            val eligibility = prescriptionRepository.getDoctorEligibility().getOrNull()
            ensureActive()
            _uiState.update { it.copy(doctorEligibility = eligibility, isLoadingEligibility = false) }
        }
    }

    private fun canIssue(): Boolean = _uiState.value.let {
        ClinicalIssuanceAccessPolicy.canIssueDocuments(it.doctorEligibility, it.isLoadingEligibility)
    }

    fun loadOrders() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null, errorMessageResId = null, errorMessageArgs = emptyList()) }
            medicalOrderRepository.getDoctorMedicalOrders()
                .onSuccess { list ->
                    val total = list.size
                    val lab = list.count { it.studyType == StudyType.LABORATORY }
                    val img = list.count { it.studyType == StudyType.IMAGING }
                    val cardio = list.count { it.studyType == StudyType.CARDIOLOGY }
                    val other = list.count { it.studyType == StudyType.OTHER }

                    _uiState.update { current ->
                        val filtered = applyFilterAndSearch(list, current.selectedFilter, current.searchQuery)
                        current.copy(
                            isLoading = false,
                            orders = list,
                            filteredOrders = filtered,
                            totalCount = total,
                            labCount = lab,
                            imagingCount = img,
                            cardioCount = cardio,
                            otherCount = other,
                        )
                    }
                }
                .onFailure { error ->
                    val detail = UiErrorMapper.map(error, "No se pudieron cargar las órdenes médicas")
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = detail,
                            errorMessageResId = R.string.doctor_orders_val_load_error,
                            errorMessageArgs = listOf(detail),
                        )
                    }
                }
        }
    }

    fun loadEligiblePatients() {
        selectorController.openSelector()
    }

    fun onPatientSelectorExpandedChange(expanded: Boolean) {
        selectorController.setExpanded(expanded)
    }

    fun onPatientSelectorQueryChange(query: String) {
        selectorController.onSearchQueryChanged(query)
    }

    fun onLoadMoreEligiblePatients() {
        selectorController.loadNextPage()
    }

    fun onRetryEligiblePatients() {
        selectorController.retry()
    }

    fun setFilter(filter: OrderFilter) {
        _uiState.update { current ->
            val filtered = applyFilterAndSearch(current.orders, filter, current.searchQuery)
            current.copy(selectedFilter = filter, filteredOrders = filtered)
        }
    }

    fun onSearchQueryChange(query: String) {
        _uiState.update { current ->
            val filtered = applyFilterAndSearch(current.orders, current.selectedFilter, query)
            current.copy(searchQuery = query, filteredOrders = filtered)
        }
    }

    fun selectPatient(patient: PrescriptionPatientItem?) {
        selectorController.closeSelector()
        _uiState.update {
            it.copy(
                selectedPatient = patient,
                patientId = patient?.patientId.orEmpty(),
                errorMessage = null,
                errorMessageResId = null,
                errorMessageArgs = emptyList(),
                errorAction = ClinicalErrorAction.NONE,
                dniLookupError = null,
                dniLookupErrorResId = null,
                needsManualName = false,
            )
        }
    }

    fun registerEventualPatientByDni(
        dni: String,
        gender: String,
        contact: String,
        manualName: String? = null,
    ) {
        if (!canIssue()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isRegisteringDni = true, dniLookupError = null, dniLookupErrorResId = null) }
            prescriptionRepository.registerOrLookupEventualPatient(
                documentNumber = dni,
                gender = gender,
                contact = contact,
                fullNameFallback = manualName,
            ).onSuccess { patient ->
                selectorController.prependRegisteredPatient(patient)
                _uiState.update { current ->
                    current.copy(
                        isRegisteringDni = false,
                        selectedPatient = patient,
                        patientId = patient.patientId,
                        dniLookupError = null,
                        dniLookupErrorResId = null,
                        needsManualName = false,
                        errorMessage = null,
                        errorMessageResId = null,
                        errorMessageArgs = emptyList(),
                        errorAction = ClinicalErrorAction.NONE,
                    )
                }
            }.onFailure { err ->
                val isNeedName = err.message == "NEED_MANUAL_NAME"
                _uiState.update {
                    it.copy(
                        isRegisteringDni = false,
                        needsManualName = isNeedName || it.needsManualName,
                        dniLookupErrorResId = if (isNeedName) R.string.doctor_dni_need_manual_name else null,
                        dniLookupError = if (isNeedName) {
                            null
                        } else {
                            UiErrorMapper.map(err, "No se pudo vincular el paciente")
                        },
                    )
                }
            }
        }
    }

    private var initializedForm: String? = null

    fun initCreateOrder(patientId: String = "") {
        // A resume revalidates the route. Preserve this destination's in-memory
        // clinical draft across that check, including the return from Memed.
        val form = patientId
        if (initializedForm == form) {
            loadEligibility()
            return
        }
        initializedForm = form
        selectorController.resetForNewForm()
        val hasPreselected = patientId.isNotBlank()
        _uiState.update { current ->
            current.copy(
                patientId = patientId,
                selectedPatient = null,
                isLoadingPatients = hasPreselected,
                studyType = StudyType.LABORATORY,
                practices = listOf(""),
                diagnosis = "",
                notes = "",
                createdOrder = null,
                errorMessage = null,
                errorMessageResId = null,
                errorMessageArgs = emptyList(),
                errorAction = ClinicalErrorAction.NONE,
                userMessage = null,
                userMessageResId = null,
            )
        }
        if (hasPreselected) {
            selectorController.resolvePreselectedPatient(
                patientId = patientId,
                onResolved = { matched ->
                    _uiState.update {
                        it.copy(
                            patientId = matched?.patientId ?: patientId,
                            selectedPatient = matched,
                            isLoadingPatients = false,
                        )
                    }
                },
                onError = {
                    _uiState.update { it.copy(isLoadingPatients = false) }
                },
            )
        }
    }

    fun selectPatientById(id: String) {
        if (id.isBlank()) return
        val currentSelected = _uiState.value.selectedPatient
        if (currentSelected?.patientId == id) return

        val found = _uiState.value.patientSelector.items.firstOrNull { it.patientId == id }
        if (found != null) {
            selectPatient(found)
        } else {
            _uiState.update { it.copy(patientId = id, isLoadingPatients = true) }
            selectorController.resolvePreselectedPatient(
                patientId = id,
                onResolved = { matched ->
                    _uiState.update {
                        it.copy(
                            patientId = matched?.patientId ?: id,
                            selectedPatient = matched,
                            isLoadingPatients = false,
                        )
                    }
                },
                onError = {
                    _uiState.update { it.copy(isLoadingPatients = false) }
                },
            )
        }
    }

    fun onStudyTypeChange(type: StudyType) {
        _uiState.update { it.copy(studyType = type) }
    }

    fun onDiagnosisChange(diagnosis: String) {
        _uiState.update {
            it.copy(
                diagnosis = diagnosis,
                errorMessage = null,
                errorMessageResId = null,
                errorMessageArgs = emptyList(),
                errorAction = ClinicalErrorAction.NONE,
                isDiagnosisValidationError = false,
            )
        }
    }

    fun onNotesChange(notes: String) {
        _uiState.update { it.copy(notes = notes) }
    }

    fun addPractice(name: String = "") {
        _uiState.update { current ->
            current.copy(practices = current.practices + name)
        }
    }

    fun removePractice(index: Int) {
        _uiState.update { current ->
            if (current.practices.size <= 1) {
                current.copy(practices = listOf(""))
            } else {
                current.copy(practices = current.practices.filterIndexed { i, _ -> i != index })
            }
        }
    }

    fun updatePractice(index: Int, value: String) {
        _uiState.update { current ->
            val updated = current.practices.toMutableList()
            if (index in updated.indices) {
                updated[index] = value
            }
            current.copy(practices = updated, errorMessage = null, errorMessageResId = null, errorMessageArgs = emptyList())
        }
    }

    fun createOrder(onSuccess: (() -> Unit)? = null) {
        val state = _uiState.value
        val patientId = state.selectedPatient?.patientId ?: state.patientId
        if (patientId.isBlank()) {
            _uiState.update {
                it.copy(
                    errorMessage = "Seleccione un paciente elegible",
                    errorMessageResId = R.string.doctor_orders_val_patient_required,
                    errorMessageArgs = emptyList(),
                    errorAction = ClinicalErrorAction.REVIEW_PATIENT,
                )
            }
            return
        }

        val practiceItems = state.practices
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .map { PracticeItem(name = it) }

        if (practiceItems.isEmpty()) {
            _uiState.update {
                it.copy(
                    errorMessage = "Ingrese al menos un estudio o práctica médica",
                    errorMessageResId = R.string.doctor_orders_val_practice_required,
                    errorMessageArgs = emptyList(),
                )
            }
            return
        }

        if (state.diagnosis.trim().isBlank()) {
            _uiState.update {
                it.copy(
                    errorMessage = "Ingrese el diagnóstico presuntivo / código CIE-10",
                    errorMessageResId = R.string.doctor_orders_val_diagnosis_required,
                    errorMessageArgs = emptyList(),
                    errorAction = ClinicalErrorAction.NONE,
                    isDiagnosisValidationError = true,
                )
            }
            return
        }

        val eligibility = state.doctorEligibility
        if (com.autamedica.android.domain.model.requiresMissingLicenseClientBlock(eligibility) ||
            !ClinicalIssuanceAccessPolicy.canIssueDocuments(eligibility, state.isLoadingEligibility)
        ) {
            _uiState.update {
                it.copy(
                    errorMessage = eligibility?.reason
                        ?: "Debe configurar su matrícula médica antes de emitir órdenes",
                    errorMessageResId = if (eligibility?.reason == null) R.string.doctor_rx_val_license_required else null,
                    errorMessageArgs = emptyList(),
                    errorAction = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        createOrder(
            patientId = patientId,
            studyType = state.studyType,
            practices = practiceItems,
            diagnosis = state.diagnosis.trim(),
            notes = state.notes.trim().ifBlank { null },
            onSuccess = onSuccess,
        )
    }

    fun createOrder(
        patientId: String,
        studyType: StudyType,
        practices: List<PracticeItem>,
        diagnosis: String,
        notes: String? = null,
        onSuccess: (() -> Unit)? = null,
    ) {
        if (!canIssue()) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubmitting = true,
                    errorMessage = null,
                    errorMessageResId = null,
                    errorMessageArgs = emptyList(),
                    errorAction = ClinicalErrorAction.NONE,
                    isDiagnosisValidationError = false,
                    userMessage = null,
                    userMessageResId = null,
                    userMessageArgs = emptyList(),
                )
            }

            val request = CreateMedicalOrderRequest(
                patientId = patientId,
                studyType = studyType,
                practices = practices,
                diagnosis = diagnosis,
                notes = notes,
            )

            medicalOrderRepository.createMedicalOrder(request)
                .onSuccess { created ->
                    val cuirText = created.cuir ?: "Emitida"
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            createdOrder = created,
                            userMessage = "Orden médica emitida con éxito (CUIR: $cuirText)",
                            userMessageResId = R.string.doctor_orders_val_issued_success,
                            userMessageArgs = listOf(cuirText),
                            // Reset creation form
                            practices = listOf(""),
                            diagnosis = "",
                            notes = "",
                        )
                    }
                    loadOrders()
                    onSuccess?.invoke()
                }
                .onFailure { error ->
                    val mapped = OrderErrorMapper.map(error)
                    if (mapped.isKnownCategory) {
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                errorMessage = null,
                                errorMessageResId = mapped.messageResId,
                                errorMessageArgs = emptyList(),
                                errorAction = mapped.action,
                            )
                        }
                    } else {
                        val detail = UiErrorMapper.map(error, "No se pudo emitir la orden médica")
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                errorMessage = detail,
                                errorMessageResId = R.string.doctor_orders_val_issue_error,
                                errorMessageArgs = listOf(detail),
                                errorAction = mapped.action,
                            )
                        }
                    }
                }
        }
    }

    fun cancelOrder(orderId: String, reason: String) {
        if (reason.isBlank()) {
            _uiState.update {
                it.copy(
                    errorMessage = "Debe especificar un motivo de cancelación",
                    errorMessageResId = R.string.doctor_orders_val_cancel_reason_required,
                    errorMessageArgs = emptyList(),
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            medicalOrderRepository.cancelMedicalOrder(orderId, reason)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            userMessage = "Orden médica cancelada",
                            userMessageResId = R.string.doctor_orders_val_cancelled_success,
                        )
                    }
                    loadOrders()
                }
                .onFailure { error ->
                    val detail = UiErrorMapper.map(error, "No se pudo cancelar la orden")
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = detail,
                            errorMessageResId = R.string.doctor_orders_val_cancel_error,
                            errorMessageArgs = listOf(detail),
                        )
                    }
                }
        }
    }

    fun clearMessages() {
        _uiState.update {
            it.copy(
                userMessage = null,
                userMessageResId = null,
                userMessageArgs = emptyList(),
                errorMessage = null,
                errorMessageResId = null,
                errorMessageArgs = emptyList(),
            )
        }
    }

    private fun applyFilterAndSearch(
        list: List<MedicalOrder>,
        filter: OrderFilter,
        query: String,
    ): List<MedicalOrder> {
        val trimmedQuery = query.trim()
        return list.filter { order ->
            val matchesFilter = filter.studyType == null || order.studyType == filter.studyType
            val matchesSearch = if (trimmedQuery.isEmpty()) {
                true
            } else {
                order.patientName?.contains(trimmedQuery, ignoreCase = true) == true ||
                        order.patientDni?.contains(trimmedQuery, ignoreCase = true) == true ||
                        order.cuir?.contains(trimmedQuery, ignoreCase = true) == true ||
                        order.diagnosis?.contains(trimmedQuery, ignoreCase = true) == true ||
                        order.practices.any { it.name.contains(trimmedQuery, ignoreCase = true) }
            }
            matchesFilter && matchesSearch
        }
    }
}
