package com.autamedica.android.presentation.doctors.medicalorders

import androidx.annotation.StringRes
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.domain.model.CreateMedicalOrderRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.IssuanceTwoFactorReason
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import com.autamedica.android.domain.model.IssuanceTwoFactorStatus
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
    val twoFactorStatus: IssuanceTwoFactorStatus = IssuanceTwoFactorStatus.UNKNOWN,
    val isCheckingTwoFactor: Boolean = false,
    val twoFactorErrorReason: IssuanceTwoFactorReason? = null,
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
) {
    val requiresTwoFactorSetup: Boolean
        get() = twoFactorStatus == IssuanceTwoFactorStatus.NOT_ENROLLED ||
            twoFactorStatus == IssuanceTwoFactorStatus.REVOKED
}

@HiltViewModel
class DoctorMedicalOrdersViewModel @Inject constructor(
    private val medicalOrderRepository: MedicalOrderRepository,
    private val prescriptionRepository: PrescriptionRepository,
    private val savedStateHandle: SavedStateHandle,
) : ViewModel() {

    private companion object {
        const val KEY_DRAFT_INITIALIZED_FOR = "order_draft_initialized_for"
        const val KEY_DRAFT_PATIENT_ID = "order_draft_patient_id"
        const val KEY_DRAFT_STUDY_TYPE = "order_draft_study_type"
        const val KEY_DRAFT_PRACTICES = "order_draft_practices"
        const val KEY_DRAFT_DIAGNOSIS = "order_draft_diagnosis"
        const val KEY_DRAFT_NOTES = "order_draft_notes"
    }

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
    private var twoFactorJob: Job? = null

    init {
        loadOrders()
        loadEligibility()
        loadTwoFactorStatus()
    }

    fun loadTwoFactorStatus() {
        twoFactorJob?.cancel()
        _uiState.update { it.copy(isCheckingTwoFactor = true) }
        twoFactorJob = viewModelScope.launch {
            val result = medicalOrderRepository.getIssuanceTwoFactorStatus()
            ensureActive()
            val resolvedStatus = result.getOrElse { IssuanceTwoFactorStatus.UNKNOWN }
            _uiState.update { current ->
                val resolvedReady = resolvedStatus == IssuanceTwoFactorStatus.READY
                val shouldClearTwoFactorError = resolvedReady && current.twoFactorErrorReason != null
                current.copy(
                    twoFactorStatus = resolvedStatus,
                    isCheckingTwoFactor = false,
                    twoFactorErrorReason = if (shouldClearTwoFactorError) null else current.twoFactorErrorReason,
                    errorMessage = if (shouldClearTwoFactorError) null else current.errorMessage,
                    errorMessageResId = if (shouldClearTwoFactorError) null else current.errorMessageResId,
                    errorMessageArgs = if (shouldClearTwoFactorError) emptyList() else current.errorMessageArgs,
                )
            }
        }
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
                twoFactorErrorReason = null,
                dniLookupError = null,
                dniLookupErrorResId = null,
                needsManualName = false,
            )
        }
        persistDraft()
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
                        twoFactorErrorReason = null,
                    )
                }
                persistDraft()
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
        // A resume revalidates the route. Preserve this destination's clinical
        // draft across resume and return from external 2FA activation.
        val form = patientId
        if (initializedForm == form) {
            loadEligibility()
            loadTwoFactorStatus()
            return
        }
        initializedForm = form
        selectorController.resetForNewForm()

        val hasPersistedDraft = savedStateHandle.get<String>(KEY_DRAFT_INITIALIZED_FOR) == form
        if (hasPersistedDraft) {
            val restoredPatientId = savedStateHandle.get<String>(KEY_DRAFT_PATIENT_ID)
                .orEmpty()
                .ifBlank { patientId }
            val restoredStudyType = savedStateHandle.get<String>(KEY_DRAFT_STUDY_TYPE)
                ?.let(StudyType::fromValue)
                ?: StudyType.LABORATORY
            val restoredPractices = savedStateHandle.get<List<String>>(KEY_DRAFT_PRACTICES)
                ?.takeIf { it.isNotEmpty() }
                ?: listOf("")
            val restoredDiagnosis = savedStateHandle.get<String>(KEY_DRAFT_DIAGNOSIS).orEmpty()
            val restoredNotes = savedStateHandle.get<String>(KEY_DRAFT_NOTES).orEmpty()
            val hasPreselected = restoredPatientId.isNotBlank()
            _uiState.update { current ->
                current.copy(
                    patientId = restoredPatientId,
                    selectedPatient = null,
                    isLoadingPatients = hasPreselected,
                    studyType = restoredStudyType,
                    practices = restoredPractices,
                    diagnosis = restoredDiagnosis,
                    notes = restoredNotes,
                    createdOrder = null,
                )
            }
            if (hasPreselected) {
                selectorController.resolvePreselectedPatient(
                    patientId = restoredPatientId,
                    onResolved = { matched ->
                        _uiState.update {
                            it.copy(
                                patientId = matched?.patientId ?: restoredPatientId,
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
            loadEligibility()
            loadTwoFactorStatus()
            return
        }

        savedStateHandle[KEY_DRAFT_INITIALIZED_FOR] = form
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
                twoFactorErrorReason = null,
                userMessage = null,
                userMessageResId = null,
            )
        }
        persistDraft()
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
                    persistDraft()
                },
                onError = {
                    _uiState.update { it.copy(isLoadingPatients = false) }
                },
            )
        }
        loadTwoFactorStatus()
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
        persistDraft()
    }

    fun onDiagnosisChange(diagnosis: String) {
        _uiState.update {
            it.copy(
                diagnosis = diagnosis,
                errorMessage = null,
                errorMessageResId = null,
                errorMessageArgs = emptyList(),
                errorAction = ClinicalErrorAction.NONE,
                twoFactorErrorReason = null,
                isDiagnosisValidationError = false,
            )
        }
        persistDraft()
    }

    fun onNotesChange(notes: String) {
        _uiState.update { it.copy(notes = notes) }
        persistDraft()
    }

    fun addPractice(name: String = "") {
        _uiState.update { current ->
            current.copy(practices = current.practices + name)
        }
        persistDraft()
    }

    fun removePractice(index: Int) {
        _uiState.update { current ->
            if (current.practices.size <= 1) {
                current.copy(practices = listOf(""))
            } else {
                current.copy(practices = current.practices.filterIndexed { i, _ -> i != index })
            }
        }
        persistDraft()
    }

    fun updatePractice(index: Int, value: String) {
        _uiState.update { current ->
            val updated = current.practices.toMutableList()
            if (index in updated.indices) {
                updated[index] = value
            }
            current.copy(
                practices = updated,
                errorMessage = null,
                errorMessageResId = null,
                errorMessageArgs = emptyList(),
                twoFactorErrorReason = null,
            )
        }
        persistDraft()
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

        if (state.requiresTwoFactorSetup) {
            val reason = if (state.twoFactorStatus == IssuanceTwoFactorStatus.REVOKED) {
                IssuanceTwoFactorReason.REVOKED
            } else {
                IssuanceTwoFactorReason.NOT_ENROLLED
            }
            _uiState.update {
                it.copy(
                    errorMessage = null,
                    errorMessageResId = twoFactorErrorResId(reason),
                    errorMessageArgs = emptyList(),
                    errorAction = ClinicalErrorAction.NONE,
                    twoFactorErrorReason = reason,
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
                    twoFactorErrorReason = null,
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
                    clearPersistedDraft()
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            createdOrder = created,
                            twoFactorErrorReason = null,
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
                    if (error is IssuanceTwoFactorRequiredException) {
                        val updatedStatus = when (error.reason) {
                            IssuanceTwoFactorReason.NOT_ENROLLED -> IssuanceTwoFactorStatus.NOT_ENROLLED
                            IssuanceTwoFactorReason.REVOKED -> IssuanceTwoFactorStatus.REVOKED
                            IssuanceTwoFactorReason.VERIFICATION_CANCELLED,
                            IssuanceTwoFactorReason.IN_PROGRESS,
                            -> _uiState.value.twoFactorStatus
                        }
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                twoFactorStatus = updatedStatus,
                                twoFactorErrorReason = error.reason,
                                errorMessage = null,
                                errorMessageResId = twoFactorErrorResId(error.reason),
                                errorMessageArgs = emptyList(),
                                errorAction = ClinicalErrorAction.NONE,
                            )
                        }
                        return@onFailure
                    }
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
                twoFactorErrorReason = null,
            )
        }
    }

    private fun persistDraft(state: DoctorMedicalOrdersUiState = _uiState.value) {
        savedStateHandle[KEY_DRAFT_PATIENT_ID] = state.selectedPatient?.patientId ?: state.patientId
        savedStateHandle[KEY_DRAFT_STUDY_TYPE] = state.studyType.value
        savedStateHandle[KEY_DRAFT_PRACTICES] = ArrayList(state.practices)
        savedStateHandle[KEY_DRAFT_DIAGNOSIS] = state.diagnosis
        savedStateHandle[KEY_DRAFT_NOTES] = state.notes
    }

    private fun clearPersistedDraft() {
        savedStateHandle.remove<String>(KEY_DRAFT_INITIALIZED_FOR)
        savedStateHandle.remove<String>(KEY_DRAFT_PATIENT_ID)
        savedStateHandle.remove<String>(KEY_DRAFT_STUDY_TYPE)
        savedStateHandle.remove<ArrayList<String>>(KEY_DRAFT_PRACTICES)
        savedStateHandle.remove<String>(KEY_DRAFT_DIAGNOSIS)
        savedStateHandle.remove<String>(KEY_DRAFT_NOTES)
    }

    @StringRes
    private fun twoFactorErrorResId(reason: IssuanceTwoFactorReason): Int = when (reason) {
        IssuanceTwoFactorReason.NOT_ENROLLED -> R.string.doctor_orders_2fa_err_not_enrolled
        IssuanceTwoFactorReason.REVOKED -> R.string.doctor_orders_2fa_err_revoked
        IssuanceTwoFactorReason.VERIFICATION_CANCELLED -> R.string.doctor_orders_2fa_err_verification_cancelled
        IssuanceTwoFactorReason.IN_PROGRESS -> R.string.issuer_passkey_confirm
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
