package com.autamedica.android.presentation.doctors.prescriptions

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.data.repository.MemedMobileBridgeRepository
import com.autamedica.android.data.repository.MemedMobileLaunchSession
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.EventualPatientRenaperPreview
import com.autamedica.android.domain.model.GuardiaJustifiedAlternative
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenDrugInput
import com.autamedica.android.domain.model.RegimenEvaluationRequest
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.model.canAddClinicalMedication
import com.autamedica.android.domain.model.resolveClinicalJurisdictionState
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.presentation.common.UiErrorMapper
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.PatientSelectorController
import com.autamedica.android.presentation.doctors.common.PatientSelectorUiState
import com.autamedica.android.presentation.doctors.common.PrescriptionErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class PrescriptionValidationField {
    PATIENT,
    MEDICATION_NAME,
    DOSAGE,
    FREQUENCY,
    DIAGNOSIS,
}

data class PrescriptionValidationError(
    val field: PrescriptionValidationField,
    val itemIndex: Int = 0,
    val medicationLabel: String? = null,
    val triggerId: Long = 0L,
)

data class PrescriptionItemFormState(
    val medicationName: String = "",
    val genericName: String = "",
    val dosage: String = "",
    val frequency: String = "",
    val duration: String = "",
    val instructions: String = "",
    val quantity: Int = 1,
    val vademecumDrugId: String? = null,
    val vademecumDosing: VademecumDosingPrefill = VademecumDosingPrefill(),
    val vademecumMappingVerified: Boolean = false,
    val renalAdjustmentSummary: String = "",
    val hepaticAdjustmentSummary: String = "",
    val pregnancyLactationSummary: String = "",
    val commercialName: String? = null,
    val presentation: String? = null,
    val laboratory: String? = null,
    val farmalinkCodProducto: String? = null,
    val catalogCountry: String? = null,
    val catalogItemId: String? = null,
    val catalogVersion: String? = null,
    val pvpReferenceArs: Double? = null,
    val isResolvingVademecumMapping: Boolean = false,
) {
    // Keep the ingredient's source for variant switches. Only show the compatible regimen.
    val posologySuggestions: VademecumDosingPrefill
        get() = if (vademecumMappingVerified && vademecumDrugId != null) {
            vademecumDosing.forPresentation(presentation)
        } else {
            VademecumDosingPrefill()
        }

    val vademecumAdultDosingReference: String?
        get() = if (presentation == null && !vademecumMappingVerified) {
            vademecumDosing.referenceText
        } else {
            posologySuggestions.referenceText
        }
}

/**
 * Record of a one-tap drug replacement applied from the safety panel. Keeps the previous lists so the
 * physician can undo it; dose, frequency and duration are never touched by the replacement.
 */
data class AppliedDrugReplacement(
    val fromDrugId: String,
    val fromName: String,
    val toDrugId: String,
    val toName: String,
    val previousItems: List<PrescriptionItemFormState>,
    val previousManualComedications: List<RegimenDrugInput>,
)

enum class PrescriptionStatusBucket(val filterKey: String) {
    ACTIVE("activa"),
    DRAFT("borrador"),
    DISPENSED("dispensada"),
    EXPIRED("vencida"),
    PENDING("pendiente"),
    CANCELLED("cancelada"),
}

internal fun classifyPrescriptionStatus(rx: Prescription): PrescriptionStatusBucket = when {
    rx.isCancelled -> PrescriptionStatusBucket.CANCELLED
    rx.isDispensed || rx.isCompleted -> PrescriptionStatusBucket.DISPENSED
    rx.isActive -> PrescriptionStatusBucket.ACTIVE
    rx.isExpired -> PrescriptionStatusBucket.EXPIRED
    rx.status.equals("draft", ignoreCase = true) -> PrescriptionStatusBucket.DRAFT
    else -> PrescriptionStatusBucket.PENDING
}

data class DoctorPrescriptionsUiState(
    val isLoading: Boolean = false,
    val prescriptions: List<Prescription> = emptyList(),
    val filteredPrescriptions: List<Prescription> = emptyList(),
    val selectedStatusFilter: String = "todas", // todas, activa, borrador, dispensada, vencida, pendiente, cancelada
    val searchQuery: String = "",
    val totalCount: Int = 0,
    val activeCount: Int = 0,
    val draftCount: Int = 0,
    val dispensedCount: Int = 0,
    val expiredCount: Int = 0,
    val pendingCount: Int = 0,
    val cancelledCount: Int = 0,

    // Cancellation
    val prescriptionToCancel: Prescription? = null,
    val isCancelling: Boolean = false,
    val cancellationError: String? = null,
    @StringRes val cancellationErrorResId: Int? = null,
    val cancellationErrorArgs: List<Any> = emptyList(),

    // Creation
    val patientId: String = "",
    val selectedPatient: PrescriptionPatientItem? = null,
    val isLoadingPatients: Boolean = false,
    val patientSelector: PatientSelectorUiState = PatientSelectorUiState(),
    val isRegisteringDni: Boolean = false,
    val dniLookupError: String? = null,
    @StringRes val dniLookupErrorResId: Int? = null,
    val needsManualName: Boolean = false,
    val renaperPreview: EventualPatientRenaperPreview? = null,
    val isLookingUpRenaper: Boolean = false,
    val doctorEligibility: DoctorEligibility? = null,
    val isLoadingEligibility: Boolean = false,
    val items: List<PrescriptionItemFormState> = listOf(PrescriptionItemFormState()),
    val diagnosis: String = "",
    val diagnosisCode: String? = null,
    val notes: String = "",
    val isSubmitting: Boolean = false,
    val isOpeningMemed: Boolean = false,
    val memedSession: MemedMobileLaunchSession? = null,
    val createdPrescription: Prescription? = null,
    val createError: String? = null,
    @StringRes val createErrorResId: Int? = null,
    val createErrorArgs: List<Any> = emptyList(),
    val createErrorAction: ClinicalErrorAction = ClinicalErrorAction.NONE,
    val inlineIdentityPrompt: PrescriptionInlineIdentityPrompt? = null,
    val inlineIdentityValue: String = "",
    val isSavingInlineIdentity: Boolean = false,
    val inlineIdentityError: String? = null,
    @StringRes val inlineIdentityErrorResId: Int? = null,
    val isDiagnosisValidationError: Boolean = false,
    val validationError: PrescriptionValidationError? = null,
    val userMessage: String? = null,
    @StringRes val userMessageResId: Int? = null,
    val userMessageArgs: List<String> = emptyList(),

    // Full-Treatment Clinical Vademecum Guardia CDSS
    val patientTreatmentContext: PatientActiveTreatmentContext? = null,
    val isLoadingTreatmentContext: Boolean = false,
    val baselineComedications: List<RegimenDrugInput> = emptyList(),
    val manualComedications: List<RegimenDrugInput> = emptyList(),
    val manualComedicationInput: String = "",
    val patientSafetyContext: GuardiaPatientContextInput = GuardiaPatientContextInput(),
    val ingredientSuggestionsByIndex: Map<Int, List<VademecumIngredientSuggestion>> = emptyMap(),
    val comedicationSuggestions: List<VademecumIngredientSuggestion> = emptyList(),
    val isSearchingComedications: Boolean = false,
    val comedicationSearchError: Boolean = false,
    val comedicationSearchQuery: String = "",
    val comedicationCorrectedQuery: String? = null,
    val regimenEvaluation: RegimenEvaluationResult? = null,
    val isEvaluatingRegimen: Boolean = false,
    val regimenEvaluationError: String? = null,
    val safetyOverrideReason: String = "",
    val evaluationGeneration: Long = 0L,
    val lastDrugReplacement: AppliedDrugReplacement? = null,
    val drugReplacementLog: List<String> = emptyList(),

    // Three-tap drug-first search & doctor frequent shortcuts (Issue #1474)
    val frequentDrugs: List<FrequentDoctorDrug> = emptyList(),
    val recentDrugs: List<FrequentDoctorDrug> = emptyList(),
    val drugSearchQuery: String = "",
    val drugSearchResults: List<VademecumIngredientSuggestion> = emptyList(),
    val isSearchingDrugs: Boolean = false,
    val drugSearchError: Boolean = false,
    val drugSearchLastQuery: String = "",
    val drugSearchCorrectedQuery: String? = null,
    val drugSearchResolvedBrand: String? = null,

    // Argentine Farmalink AR presentation selector via GET /api/doctors/prescriptions/ar-presentations (Issue #1488)
    val arPresentationResults: List<ArPresentationOption> = emptyList(),
    val isSearchingArPresentations: Boolean = false,
    val arPresentationSearchError: Boolean = false,
    val arPresentationLastQuery: String = "",
    val arPresentationCorrectedQuery: String? = null,
) {
    val allComedications: List<RegimenDrugInput>
        get() = baselineComedications + manualComedications
}

@HiltViewModel
class DoctorPrescriptionsViewModel private constructor(
    private val prescriptionRepository: PrescriptionRepository,
    private val memedMobileBridgeRepository: MemedMobileBridgeRepository?,
    @Suppress("UNUSED_PARAMETER") nullableMarker: Unit,
) : ViewModel() {

    @Inject
    constructor(
        prescriptionRepository: PrescriptionRepository,
        memedMobileBridgeRepository: MemedMobileBridgeRepository,
    ) : this(prescriptionRepository, memedMobileBridgeRepository, Unit)

    constructor(prescriptionRepository: PrescriptionRepository) : this(prescriptionRepository, null, Unit)

    private val _uiState = MutableStateFlow(DoctorPrescriptionsUiState())
    val uiState: StateFlow<DoctorPrescriptionsUiState> = _uiState.asStateFlow()

    private var regimenEvalJob: Job? = null
    private var ingredientSearchJob: Job? = null
    private var drugSearchJob: Job? = null
    private var drugSearchRequestId: Long = 0L
    private var arVademecumMappingJob: Job? = null
    private var arVademecumMappingRequestId: Long = 0L
    private var comedicationSearchJob: Job? = null
    private var comedicationSearchRequestId: Long = 0L
    private var validationTriggerCounter: Long = 0L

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
        loadPrescriptions()
        loadEligibility()
    }

    fun loadPrescriptions() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, cancellationError = null) }
            prescriptionRepository.getDoctorPrescriptions()
                .onSuccess { list ->
                    val shortcuts = deriveDoctorDrugShortcuts(list)
                    val buckets = list.groupingBy(::classifyPrescriptionStatus).eachCount()
                    val total = list.size
                    val active = buckets[PrescriptionStatusBucket.ACTIVE] ?: 0
                    val draft = buckets[PrescriptionStatusBucket.DRAFT] ?: 0
                    val dispensed = buckets[PrescriptionStatusBucket.DISPENSED] ?: 0
                    val expired = buckets[PrescriptionStatusBucket.EXPIRED] ?: 0
                    val pending = buckets[PrescriptionStatusBucket.PENDING] ?: 0
                    val cancelled = buckets[PrescriptionStatusBucket.CANCELLED] ?: 0

                    _uiState.update { current ->
                        val filtered = applyFilterAndSearch(list, current.selectedStatusFilter, current.searchQuery)
                        current.copy(
                            isLoading = false,
                            prescriptions = list,
                            filteredPrescriptions = filtered,
                            frequentDrugs = shortcuts.frequent,
                            recentDrugs = shortcuts.recent,
                            totalCount = total,
                            activeCount = active,
                            draftCount = draft,
                            dispensedCount = dispensed,
                            expiredCount = expired,
                            pendingCount = pending,
                            cancelledCount = cancelled,
                        )
                    }
                }
                .onFailure { error ->
                    val errMsg = UiErrorMapper.map(error, "Error desconocido")
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            userMessage = "Error al cargar recetas: $errMsg",
                            userMessageResId = R.string.doctor_rx_val_load_error,
                            userMessageArgs = listOf(errMsg),
                        )
                    }
                }
        }
    }

    fun loadEligibility() {
        eligibilityJob?.cancel()
        _uiState.update { it.copy(doctorEligibility = null, isLoadingEligibility = true) }
        eligibilityJob = viewModelScope.launch {
            val result = prescriptionRepository.getDoctorEligibility().getOrNull()
            ensureActive()
            val eligibility = result?.let {
                if (it.access?.canIssuePrescription == false) it.copy(isEligible = false) else it
            }
            _uiState.update { it.copy(doctorEligibility = eligibility, isLoadingEligibility = false) }
        }
    }

    private fun canIssue(): Boolean = _uiState.value.let {
        ClinicalIssuanceAccessPolicy.canIssueDocuments(it.doctorEligibility, it.isLoadingEligibility)
    }

    fun onSearchQueryChanged(query: String) {
        _uiState.update { current ->
            val filtered = applyFilterAndSearch(current.prescriptions, current.selectedStatusFilter, query)
            current.copy(searchQuery = query, filteredPrescriptions = filtered)
        }
    }

    fun onStatusFilterChanged(status: String) {
        _uiState.update { current ->
            val filtered = applyFilterAndSearch(current.prescriptions, status, current.searchQuery)
            current.copy(selectedStatusFilter = status, filteredPrescriptions = filtered)
        }
    }

    fun onRequestCancelPrescription(prescription: Prescription) {
        _uiState.update {
            it.copy(
                prescriptionToCancel = prescription,
                cancellationError = null,
                cancellationErrorResId = null,
                cancellationErrorArgs = emptyList(),
            )
        }
    }

    fun onDismissCancelDialog() {
        _uiState.update {
            it.copy(
                prescriptionToCancel = null,
                cancellationError = null,
                cancellationErrorResId = null,
                cancellationErrorArgs = emptyList(),
            )
        }
    }

    fun onConfirmCancelPrescription(reason: String) {
        val target = _uiState.value.prescriptionToCancel ?: return
        if (reason.isBlank()) {
            _uiState.update {
                it.copy(
                    cancellationError = "Debe indicar el motivo clínico de anulación",
                    cancellationErrorResId = R.string.doctor_rx_val_cancel_motive_required,
                    cancellationErrorArgs = emptyList(),
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isCancelling = true,
                    cancellationError = null,
                    cancellationErrorResId = null,
                    cancellationErrorArgs = emptyList(),
                )
            }
            prescriptionRepository.cancelPrescription(target.id, reason.trim())
                .onSuccess {
                    val cuirOrId = target.cuir ?: target.id.take(8)
                    _uiState.update {
                        it.copy(
                            isCancelling = false,
                            prescriptionToCancel = null,
                            userMessage = "Receta $cuirOrId cancelada correctamente",
                            userMessageResId = R.string.doctor_rx_val_cancelled_success,
                            userMessageArgs = listOf(cuirOrId),
                        )
                    }
                    loadPrescriptions()
                }
                .onFailure { error ->
                    val errMsg = UiErrorMapper.map(error, "No se pudo actualizar")
                    _uiState.update {
                        it.copy(
                            isCancelling = false,
                            cancellationError = "Error al cancelar: $errMsg",
                            cancellationErrorResId = R.string.doctor_rx_val_cancel_error,
                            cancellationErrorArgs = listOf(errMsg),
                        )
                    }
                }
        }
    }

    private var initializedForm: Pair<String, String>? = null

    fun initCreatePrescription(
        preselectedPatientId: String = "",
        renewFromPrescriptionId: String = "",
    ) {
        // A resume revalidates the route. Preserve this destination's in-memory
        // clinical draft across that check, including the return from Memed.
        val form = preselectedPatientId to renewFromPrescriptionId
        if (initializedForm == form) {
            loadEligibility()
            return
        }
        initializedForm = form
        selectorController.resetForNewForm()
        drugSearchJob?.cancel()
        drugSearchRequestId++
        arVademecumMappingJob?.cancel()
        arVademecumMappingRequestId++
        comedicationSearchJob?.cancel()
        comedicationSearchRequestId++
        val hasPreselected = preselectedPatientId.isNotBlank()
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    patientId = preselectedPatientId,
                    selectedPatient = null,
                    isLoadingPatients = hasPreselected,
                    renaperPreview = null,
                    isLookingUpRenaper = false,
                    createError = null,
                    createErrorResId = null,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.NONE,
                    isDiagnosisValidationError = false,
                    validationError = null,
                    createdPrescription = null,
                    items = listOf(PrescriptionItemFormState()),
                    diagnosis = "",
                    diagnosisCode = null,
                    notes = "",
                    patientTreatmentContext = null,
                    isLoadingTreatmentContext = false,
                    baselineComedications = emptyList(),
                    manualComedications = emptyList(),
                    manualComedicationInput = "",
                    patientSafetyContext = GuardiaPatientContextInput(),
                    ingredientSuggestionsByIndex = emptyMap(),
                    drugSearchQuery = "",
                    drugSearchResults = emptyList(),
                    isSearchingDrugs = false,
                    drugSearchError = false,
                    drugSearchLastQuery = "",
                    drugSearchCorrectedQuery = null,
                    drugSearchResolvedBrand = null,
                    arPresentationResults = emptyList(),
                    isSearchingArPresentations = false,
                    arPresentationSearchError = false,
                    arPresentationLastQuery = "",
                    arPresentationCorrectedQuery = null,
                    comedicationSuggestions = emptyList(),
                    isSearchingComedications = false,
                    comedicationSearchError = false,
                    comedicationSearchQuery = "",
                    comedicationCorrectedQuery = null,
                    regimenEvaluation = null,
                    isEvaluatingRegimen = false,
                    regimenEvaluationError = null,
                    safetyOverrideReason = "",
                    lastDrugReplacement = null,
                    drugReplacementLog = emptyList(),
                    evaluationGeneration = it.evaluationGeneration + 1,
                )
            }

            if (hasPreselected) {
                selectorController.resolvePreselectedPatient(
                    patientId = preselectedPatientId,
                    onResolved = { matchedPatient ->
                        val resolvedId = matchedPatient?.patientId ?: preselectedPatientId
                        _uiState.update {
                            it.copy(
                                patientId = resolvedId,
                                selectedPatient = matchedPatient,
                                isLoadingPatients = false,
                            )
                        }
                        loadPatientTreatmentContext(resolvedId)
                    },
                    onError = {
                        _uiState.update { it.copy(isLoadingPatients = false) }
                        loadPatientTreatmentContext(preselectedPatientId)
                    },
                )
            }

            if (renewFromPrescriptionId.isNotBlank()) {
                prescriptionRepository.getPrescriptionById(renewFromPrescriptionId)
                    .onSuccess { previous ->
                        val prefilledItems = previous.displayItems
                            .filter { it.medicationName.isNotBlank() }
                            .map { item ->
                                PrescriptionItemFormState(
                                    medicationName = item.medicationName,
                                    genericName = item.genericName,
                                    dosage = item.dosage,
                                    frequency = item.frequency,
                                    duration = item.duration,
                                    instructions = item.instructions,
                                    quantity = item.quantity.coerceIn(1, 99),
                                    vademecumDrugId = item.vademecumDrugId,
                                    commercialName = item.commercialName,
                                    presentation = item.presentation,
                                    laboratory = item.laboratory,
                                    farmalinkCodProducto = item.farmalinkCodProducto,
                                    catalogCountry = item.catalogCountry,
                                    catalogItemId = item.catalogItemId,
                                    catalogVersion = item.catalogVersion,
                                )
                            }
                            .ifEmpty { listOf(PrescriptionItemFormState()) }

                        _uiState.update {
                            it.copy(
                                items = prefilledItems,
                                diagnosis = previous.diagnosis.orEmpty().ifBlank { it.diagnosis },
                                notes = previous.notes.orEmpty().ifBlank { it.notes },
                            )
                        }
                        triggerFullTreatmentEvaluation()
                    }
            }

        }
    }

    fun onPatientSelectorExpandedChange(expanded: Boolean) {
        selectorController.setExpanded(expanded)
    }

    fun onEnsurePatientFirstListLoaded() {
        selectorController.ensureInitialPageLoaded()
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

    fun onSelectPatient(patient: PrescriptionPatientItem) {
        selectorController.closeSelector()
        regimenEvalJob?.cancel()
        _uiState.update {
            it.copy(
                patientId = patient.patientId,
                selectedPatient = patient,
                patientSafetyContext = if (patient.patientId == it.patientId) it.patientSafetyContext else GuardiaPatientContextInput(),
                patientTreatmentContext = null,
                baselineComedications = emptyList(),
                regimenEvaluation = null,
                isEvaluatingRegimen = false,
                regimenEvaluationError = null,
                evaluationGeneration = it.evaluationGeneration + 1,
                createError = null,
                createErrorResId = null,
                createErrorArgs = emptyList(),
                createErrorAction = ClinicalErrorAction.NONE,
                isDiagnosisValidationError = false,
                validationError = null,
                dniLookupError = null,
                dniLookupErrorResId = null,
                needsManualName = false,
                renaperPreview = null,
                isLookingUpRenaper = false,
            )
        }
        loadPatientTreatmentContext(patient.patientId)
    }

    fun clearEventualRenaperPreview() {
        _uiState.update {
            it.copy(
                renaperPreview = null,
                isLookingUpRenaper = false,
                dniLookupError = null,
                dniLookupErrorResId = null,
            )
        }
    }

    fun lookupEventualPatientRenaper(dni: String, gender: String) {
        if (!canIssue()) return
        val cleanDni = dni.filter(Char::isDigit)
        if (cleanDni.length !in 7..8) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLookingUpRenaper = true,
                    renaperPreview = null,
                    dniLookupError = null,
                    dniLookupErrorResId = null,
                )
            }
            prescriptionRepository.lookupEventualPatientRenaper(
                dni = cleanDni,
                gender = gender,
            ).onSuccess { preview ->
                _uiState.update { current ->
                    current.copy(
                        isLookingUpRenaper = false,
                        renaperPreview = preview,
                        needsManualName = preview.fallbackToManual,
                        dniLookupError = null,
                        dniLookupErrorResId = null,
                    )
                }
            }.onFailure { err ->
                _uiState.update { current ->
                    current.copy(
                        isLookingUpRenaper = false,
                        renaperPreview = EventualPatientRenaperPreview(
                            matched = false,
                            fallbackToManual = true,
                            identityStatus = "unverified",
                            reason = "service_unavailable",
                        ),
                        needsManualName = true,
                        dniLookupError = UiErrorMapper.map(err, "No se pudo consultar RENAPER"),
                        dniLookupErrorResId = null,
                    )
                }
            }
        }
    }

    fun registerEventualPatientByDni(
        dni: String,
        gender: String,
        contact: String,
        manualName: String? = null,
    ) {
        registerEventualPatientWithIdentity(
            dni = dni,
            gender = gender,
            contact = contact,
            manualName = manualName,
            birthDate = null,
            addressOptional = null,
            manualFallback = false,
        )
    }

    fun registerEventualPatientWithIdentity(
        dni: String,
        gender: String,
        contact: String,
        manualName: String? = null,
        birthDate: String? = null,
        addressOptional: String? = null,
        manualFallback: Boolean = false,
    ) {
        if (!canIssue()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isRegisteringDni = true, dniLookupError = null, dniLookupErrorResId = null) }
            prescriptionRepository.registerEventualPatientWithIdentity(
                documentNumber = dni,
                gender = gender,
                contact = contact,
                fullNameFallback = manualName,
                birthDate = birthDate,
                addressOptional = addressOptional,
                manualFallback = manualFallback,
            ).onSuccess { patient ->
                selectorController.prependRegisteredPatient(patient)
                regimenEvalJob?.cancel()
                _uiState.update { current ->
                    current.copy(
                        isRegisteringDni = false,
                        selectedPatient = patient,
                        patientId = patient.patientId,
                        renaperPreview = null,
                        isLookingUpRenaper = false,
                        patientSafetyContext = if (patient.patientId == current.patientId) current.patientSafetyContext else GuardiaPatientContextInput(),
                        patientTreatmentContext = null,
                        baselineComedications = emptyList(),
                        regimenEvaluation = null,
                        isEvaluatingRegimen = false,
                        regimenEvaluationError = null,
                        evaluationGeneration = current.evaluationGeneration + 1,
                        dniLookupError = null,
                        dniLookupErrorResId = null,
                        needsManualName = false,
                        createError = null,
                        createErrorResId = null,
                        createErrorArgs = emptyList(),
                        createErrorAction = ClinicalErrorAction.NONE,
                        isDiagnosisValidationError = false,
                        validationError = null,
                    )
                }
                loadPatientTreatmentContext(patient.patientId)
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

    fun onAddMedicationItem() {
        _uiState.update { current ->
            if (current.items.size < 3) {
                current.copy(
                    items = current.items + PrescriptionItemFormState(),
                    regimenEvaluation = null,
                    evaluationGeneration = current.evaluationGeneration + 1,
                )
            } else current
        }
        triggerFullTreatmentEvaluation()
    }

    fun onRemoveMedicationItem(index: Int) {
        _uiState.update { current ->
            if (current.items.size > 1 && index in current.items.indices) {
                val updated = current.items.toMutableList()
                updated.removeAt(index)
                current.copy(
                    items = updated,
                    ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - index,
                    regimenEvaluation = null,
                    evaluationGeneration = current.evaluationGeneration + 1,
                    validationError = null,
                )
            } else current
        }
        triggerFullTreatmentEvaluation()
    }

    fun onMedicationNameChanged(index: Int, name: String) {
        updateItemAt(index) { it.copy(medicationName = name, vademecumDrugId = null) }
        _uiState.update {
            it.copy(regimenEvaluation = null, evaluationGeneration = it.evaluationGeneration + 1)
        }
        searchVademecumForItem(index, name)
        triggerFullTreatmentEvaluation()
    }

    private fun isArgentinaPrescriptionFlow(): Boolean {
        val state = _uiState.value
        return resolveClinicalJurisdictionState(
            eligibility = state.doctorEligibility,
            isLoadingEligibility = state.isLoadingEligibility,
        ) == ClinicalJurisdictionResolution.AR
    }

    fun onDrugSearchQueryChanged(query: String, locale: Locale = Locale.getDefault()) {
        val clean = query.trim()
        _uiState.update { it.copy(drugSearchQuery = query) }
        if (clean.length < 2) {
            drugSearchJob?.cancel()
            drugSearchRequestId++
            _uiState.update {
                it.copy(
                    drugSearchResults = emptyList(),
                    isSearchingDrugs = false,
                    drugSearchError = false,
                    drugSearchLastQuery = "",
                    drugSearchCorrectedQuery = null,
                    drugSearchResolvedBrand = null,
                    arPresentationResults = emptyList(),
                    isSearchingArPresentations = false,
                    arPresentationSearchError = false,
                    arPresentationLastQuery = "",
                    arPresentationCorrectedQuery = null,
                )
            }
            return
        }
        if (isArgentinaPrescriptionFlow()) {
            executeArPresentationSearch(clean)
        } else {
            executeDrugSearch(clean, locale)
        }
    }

    fun onClearDrugSearch() {
        drugSearchJob?.cancel()
        drugSearchRequestId++
        _uiState.update {
            it.copy(
                drugSearchQuery = "",
                drugSearchResults = emptyList(),
                isSearchingDrugs = false,
                drugSearchError = false,
                drugSearchLastQuery = "",
                drugSearchCorrectedQuery = null,
                drugSearchResolvedBrand = null,
                arPresentationResults = emptyList(),
                isSearchingArPresentations = false,
                arPresentationSearchError = false,
                arPresentationLastQuery = "",
                arPresentationCorrectedQuery = null,
            )
        }
    }

    fun onRetryDrugSearch(locale: Locale = Locale.getDefault()) {
        val clean = _uiState.value.drugSearchQuery.trim()
        if (clean.length < 2) return
        if (isArgentinaPrescriptionFlow()) {
            executeArPresentationSearch(clean)
        } else {
            executeDrugSearch(clean, locale)
        }
    }

    private fun executeArPresentationSearch(cleanQuery: String) {
        drugSearchJob?.cancel()
        val requestId = ++drugSearchRequestId
        _uiState.update {
            it.copy(
                isSearchingDrugs = false,
                drugSearchError = false,
                drugSearchResults = emptyList(),
                isSearchingArPresentations = true,
                arPresentationSearchError = false,
                arPresentationCorrectedQuery = null,
            )
        }
        drugSearchJob = viewModelScope.launch {
            val primaryResult = prescriptionRepository.searchArPresentations(cleanQuery, limit = 15)
            currentCoroutineContext().ensureActive()
            primaryResult
                .onSuccess { directList ->
                    if (directList.isNotEmpty()) {
                        val ranked = rankArPresentationOptions(cleanQuery, directList, limit = 12)
                        _uiState.update { current ->
                            if (drugSearchRequestId != requestId) current
                            else current.copy(
                                arPresentationResults = ranked,
                                isSearchingArPresentations = false,
                                arPresentationSearchError = false,
                                arPresentationLastQuery = cleanQuery,
                                arPresentationCorrectedQuery = null,
                            )
                        }
                        return@onSuccess
                    }

                    val corrected = suggestTypoCorrectedQuery(cleanQuery)
                    if (corrected != null) {
                        val fallbackList = prescriptionRepository
                            .searchArPresentations(corrected, limit = 15)
                            .getOrNull()
                            .orEmpty()
                        currentCoroutineContext().ensureActive()
                        if (fallbackList.isNotEmpty()) {
                            val ranked = rankArPresentationOptions(corrected, fallbackList, limit = 12)
                            _uiState.update { current ->
                                if (drugSearchRequestId != requestId) current
                                else current.copy(
                                    arPresentationResults = ranked,
                                    isSearchingArPresentations = false,
                                    arPresentationSearchError = false,
                                    arPresentationLastQuery = cleanQuery,
                                    arPresentationCorrectedQuery = corrected,
                                )
                            }
                            return@onSuccess
                        }
                    }

                    _uiState.update { current ->
                        if (drugSearchRequestId != requestId) current
                        else current.copy(
                            arPresentationResults = emptyList(),
                            isSearchingArPresentations = false,
                            arPresentationSearchError = false,
                            arPresentationLastQuery = cleanQuery,
                            arPresentationCorrectedQuery = null,
                        )
                    }
                }
                .onFailure {
                    currentCoroutineContext().ensureActive()
                    _uiState.update { current ->
                        if (drugSearchRequestId != requestId) current
                        else current.copy(
                            arPresentationResults = emptyList(),
                            isSearchingArPresentations = false,
                            arPresentationSearchError = true,
                            arPresentationLastQuery = cleanQuery,
                            arPresentationCorrectedQuery = null,
                        )
                    }
                }
        }
    }

    /**
     * Selects a real Argentine presentation returned by `GET /api/doctors/prescriptions/ar-presentations`.
     *
     * Preloads editable adult dosing from the validated Vademécum ONLY when the presentation's
     * active ingredient maps uniquely to a validated monograph (`resolveVerifiedVademecumMapping`);
     * when unmapped, keeps dosage empty and never fabricates a dose.
     */
    fun onSelectArPresentation(
        index: Int = 0,
        option: ArPresentationOption,
        locale: Locale = Locale.getDefault(),
    ) {
        drugSearchJob?.cancel()
        drugSearchRequestId++
        arVademecumMappingJob?.cancel()
        val mappingReqId = ++arVademecumMappingRequestId

        updateItemAt(index) {
            PrescriptionItemFormState(
                medicationName = option.displayTitle,
                genericName = option.principioActivo,
                dosage = "",
                frequency = "",
                duration = "",
                instructions = "",
                quantity = 1,
                vademecumDrugId = null,
                vademecumMappingVerified = false,
                commercialName = option.marca,
                presentation = option.presentacion,
                laboratory = option.laboratorio,
                farmalinkCodProducto = option.codProducto,
                catalogCountry = "AR",
                catalogItemId = option.catalogItemId,
                catalogVersion = option.catalogVersion,
                pvpReferenceArs = option.pvpReferenceArs,
                isResolvingVademecumMapping = true,
            )
        }
        _uiState.update { current ->
            current.copy(
                drugSearchQuery = "",
                drugSearchResults = emptyList(),
                isSearchingDrugs = false,
                drugSearchError = false,
                drugSearchLastQuery = "",
                drugSearchCorrectedQuery = null,
                drugSearchResolvedBrand = null,
                arPresentationResults = emptyList(),
                isSearchingArPresentations = false,
                arPresentationSearchError = false,
                arPresentationLastQuery = "",
                arPresentationCorrectedQuery = null,
                ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - index,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
            )
        }
        triggerFullTreatmentEvaluation()

        arVademecumMappingJob = viewModelScope.launch {
            val directCandidates = prescriptionRepository
                .searchVademecumIngredients(option.principioActivo, limit = 10)
                .getOrNull()
                .orEmpty()
            currentCoroutineContext().ensureActive()

            val baseQuery = extractBaseActiveIngredientQuery(option.principioActivo)
            val allCandidates = if (
                directCandidates.isEmpty() &&
                baseQuery.length >= 2 &&
                !baseQuery.equals(normalizeDrugSearchText(option.principioActivo), ignoreCase = true)
            ) {
                prescriptionRepository
                    .searchVademecumIngredients(baseQuery, limit = 10)
                    .getOrNull()
                    .orEmpty()
            } else {
                directCandidates
            }
            currentCoroutineContext().ensureActive()

            val mapping = resolveVerifiedVademecumMapping(
                principioActivo = option.principioActivo,
                candidates = allCandidates,
                locale = locale,
            )

            var reevaluate = false
            _uiState.update { current ->
                if (arVademecumMappingRequestId != mappingReqId) return@update current
                if (index !in current.items.indices) return@update current
                val target = current.items[index]
                if (target.farmalinkCodProducto != option.codProducto) return@update current

                val updatedItems = current.items.toMutableList()
                val matched = mapping.matchedIngredient
                if (mapping.isVerified && matched != null) {
                    reevaluate = true
                    val mapped = target.copy(
                        vademecumDrugId = matched.id,
                        vademecumMappingVerified = true,
                        vademecumDosing = mapping.dosingPrefill,
                        renalAdjustmentSummary = matched.renalAdjustmentSummary,
                        hepaticAdjustmentSummary = matched.hepaticAdjustmentSummary,
                        pregnancyLactationSummary = matched.pregnancyLactationSummary,
                        isResolvingVademecumMapping = false,
                    )
                    // A manual edit while the lookup was in flight takes precedence.
                    updatedItems[index] = if (target.dosage.isBlank() && target.frequency.isBlank() && target.duration.isBlank()) {
                        mapped.withSuggestedPosology()
                    } else {
                        mapped
                    }
                    current.copy(
                        items = updatedItems,
                        regimenEvaluation = null,
                        evaluationGeneration = current.evaluationGeneration + 1,
                    )
                } else {
                    updatedItems[index] = target.copy(
                        vademecumDrugId = null,
                        vademecumMappingVerified = false,
                        vademecumDosing = VademecumDosingPrefill(),
                        isResolvingVademecumMapping = false,
                    )
                    current.copy(items = updatedItems)
                }
            }
            if (reevaluate) {
                triggerFullTreatmentEvaluation()
            }
        }
    }

    private fun executeDrugSearch(cleanQuery: String, locale: Locale) {
        drugSearchJob?.cancel()
        val requestId = ++drugSearchRequestId
        _uiState.update {
            it.copy(
                isSearchingDrugs = true,
                drugSearchError = false,
                drugSearchCorrectedQuery = null,
                drugSearchResolvedBrand = null,
            )
        }
        drugSearchJob = viewModelScope.launch {
            val primaryResult = prescriptionRepository.searchVademecumIngredients(cleanQuery, limit = 12)
            currentCoroutineContext().ensureActive()
            primaryResult
                .onSuccess { directList ->
                    if (directList.isNotEmpty()) {
                        val ranked = rankVademecumIngredientSuggestions(cleanQuery, directList, locale, limit = 8)
                        _uiState.update { current ->
                            if (drugSearchRequestId != requestId) current
                            else current.copy(
                                drugSearchResults = ranked,
                                isSearchingDrugs = false,
                                drugSearchError = false,
                                drugSearchLastQuery = cleanQuery,
                                drugSearchCorrectedQuery = null,
                                drugSearchResolvedBrand = null,
                            )
                        }
                        return@onSuccess
                    }

                    val brandMatch = resolveBrandMatchForVademecum(cleanQuery)
                    if (brandMatch != null) {
                        val brandList = prescriptionRepository
                            .searchVademecumIngredients(brandMatch.option.name, limit = 12)
                            .getOrNull()
                            .orEmpty()
                        currentCoroutineContext().ensureActive()
                        if (brandList.isNotEmpty()) {
                            val ranked = rankVademecumIngredientSuggestions(
                                rawQuery = brandMatch.option.name,
                                suggestions = brandList,
                                locale = locale,
                                limit = 8,
                            )
                            _uiState.update { current ->
                                if (drugSearchRequestId != requestId) current
                                else current.copy(
                                    drugSearchResults = ranked,
                                    isSearchingDrugs = false,
                                    drugSearchError = false,
                                    drugSearchLastQuery = cleanQuery,
                                    drugSearchCorrectedQuery = brandMatch.option.name,
                                    drugSearchResolvedBrand = brandMatch.matchedBrand,
                                )
                            }
                            return@onSuccess
                        }
                    }

                    val corrected = suggestTypoCorrectedQuery(cleanQuery)
                    if (corrected != null) {
                        val fallbackList = prescriptionRepository
                            .searchVademecumIngredients(corrected, limit = 12)
                            .getOrNull()
                            .orEmpty()
                        currentCoroutineContext().ensureActive()
                        if (fallbackList.isNotEmpty()) {
                            val ranked = rankVademecumIngredientSuggestions(
                                rawQuery = corrected,
                                suggestions = fallbackList,
                                locale = locale,
                                limit = 8,
                            )
                            _uiState.update { current ->
                                if (drugSearchRequestId != requestId) current
                                else current.copy(
                                    drugSearchResults = ranked,
                                    isSearchingDrugs = false,
                                    drugSearchError = false,
                                    drugSearchLastQuery = cleanQuery,
                                    drugSearchCorrectedQuery = corrected,
                                    drugSearchResolvedBrand = null,
                                )
                            }
                            return@onSuccess
                        }
                    }

                    _uiState.update { current ->
                        if (drugSearchRequestId != requestId) current
                        else current.copy(
                            drugSearchResults = emptyList(),
                            isSearchingDrugs = false,
                            drugSearchError = false,
                            drugSearchLastQuery = cleanQuery,
                            drugSearchCorrectedQuery = null,
                            drugSearchResolvedBrand = null,
                        )
                    }
                }
                .onFailure {
                    currentCoroutineContext().ensureActive()
                    _uiState.update { current ->
                        if (drugSearchRequestId != requestId) current
                        else current.copy(
                            drugSearchResults = emptyList(),
                            isSearchingDrugs = false,
                            drugSearchError = true,
                            drugSearchLastQuery = cleanQuery,
                            drugSearchCorrectedQuery = null,
                            drugSearchResolvedBrand = null,
                        )
                    }
                }
        }
    }

    /**
     * One-tap selection of a physician's recent/frequent drug shortcut.
     * Preloads its validated posology and immediately runs full-treatment Guardia evaluation.
     */
    fun onSelectFrequentDoctorDrug(drug: FrequentDoctorDrug, index: Int = 0) {
        drugSearchJob?.cancel()
        drugSearchRequestId++
        arVademecumMappingJob?.cancel()
        arVademecumMappingRequestId++
        _uiState.update { current ->
            val mutableItems = current.items.ifEmpty { listOf(PrescriptionItemFormState()) }.toMutableList()
            val safeIndex = index.coerceIn(0, mutableItems.lastIndex)
            mutableItems[safeIndex] = PrescriptionItemFormState(
                medicationName = drug.medicationName,
                genericName = drug.genericName,
                dosage = drug.dosage,
                frequency = drug.frequency,
                duration = drug.duration,
                instructions = drug.instructions,
                quantity = drug.quantity.coerceIn(1, 99),
                vademecumDrugId = drug.vademecumDrugId,
                commercialName = drug.commercialName,
                presentation = drug.presentation,
                laboratory = drug.laboratory,
                farmalinkCodProducto = drug.farmalinkCodProducto,
                catalogCountry = drug.catalogCountry,
                catalogItemId = drug.catalogItemId,
                catalogVersion = drug.catalogVersion,
            )
            current.copy(
                items = mutableItems,
                drugSearchQuery = "",
                drugSearchResults = emptyList(),
                isSearchingDrugs = false,
                drugSearchError = false,
                drugSearchLastQuery = "",
                drugSearchCorrectedQuery = null,
                drugSearchResolvedBrand = null,
                arPresentationResults = emptyList(),
                isSearchingArPresentations = false,
                arPresentationSearchError = false,
                arPresentationLastQuery = "",
                arPresentationCorrectedQuery = null,
                ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - safeIndex,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
                createError = null,
                createErrorResId = null,
                createErrorArgs = emptyList(),
                createErrorAction = ClinicalErrorAction.NONE,
                validationError = null,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    fun onUseFreeTextDrug(rawName: String, index: Int = 0) {
        val clean = rawName.trim()
        if (clean.isBlank()) return
        drugSearchJob?.cancel()
        drugSearchRequestId++
        arVademecumMappingJob?.cancel()
        arVademecumMappingRequestId++
        updateItemAt(index) {
            PrescriptionItemFormState(
                medicationName = clean,
                genericName = clean,
                vademecumDrugId = null,
            )
        }
        _uiState.update { current ->
            current.copy(
                drugSearchQuery = "",
                drugSearchResults = emptyList(),
                isSearchingDrugs = false,
                drugSearchError = false,
                drugSearchLastQuery = "",
                drugSearchCorrectedQuery = null,
                drugSearchResolvedBrand = null,
                arPresentationResults = emptyList(),
                isSearchingArPresentations = false,
                arPresentationSearchError = false,
                arPresentationLastQuery = "",
                arPresentationCorrectedQuery = null,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    fun onSelectVademecumIngredient(
        index: Int,
        suggestion: VademecumIngredientSuggestion,
        locale: Locale = Locale.getDefault(),
    ) {
        val displayName = VademecumGuardiaLocalizer.drugName(
            innEs = suggestion.innEs,
            dcbPt = suggestion.dcbPt,
            locale = locale,
        )
        val prefill = parseVademecumAdultDosing(
            rawGuardiaAdultDosing = suggestion.guardiaAdultDosing,
            isValidatedMonograph = suggestion.isValidatedMonograph,
            locale = locale,
        )
        drugSearchJob?.cancel()
        drugSearchRequestId++
        updateItemAt(index) { existing ->
            val isSameDrug = existing.vademecumDrugId == suggestion.id ||
                existing.medicationName.equals(displayName, ignoreCase = true)
            existing.copy(
                medicationName = displayName,
                genericName = suggestion.innEs,
                vademecumDrugId = suggestion.id,
                dosage = if (isSameDrug) {
                    existing.dosage.ifBlank { prefill.dosage }
                } else {
                    prefill.dosage
                },
                frequency = if (isSameDrug) {
                    existing.frequency.ifBlank { prefill.frequency }
                } else {
                    prefill.frequency
                },
                duration = if (isSameDrug) {
                    existing.duration.ifBlank { prefill.duration }
                } else {
                    prefill.duration
                },
                instructions = if (isSameDrug) existing.instructions else "",
                vademecumDosing = prefill,
                renalAdjustmentSummary = suggestion.renalAdjustmentSummary,
                hepaticAdjustmentSummary = suggestion.hepaticAdjustmentSummary,
                pregnancyLactationSummary = suggestion.pregnancyLactationSummary,
            )
        }
        _uiState.update { current ->
            current.copy(
                drugSearchQuery = "",
                drugSearchResults = emptyList(),
                isSearchingDrugs = false,
                drugSearchError = false,
                drugSearchLastQuery = "",
                drugSearchCorrectedQuery = null,
                drugSearchResolvedBrand = null,
                ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - index,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    /**
     * Direct incorporation from vademecum search suggestion or `+` action into the draft
     * prescription slot so the medication is immediately visible in "Receta a firmar" and ready
     * for dose/posology completion. Full-treatment Guardia CDSS runs immediately and remains
     * authoritative before issuance.
     */
    fun onSelectCatalogMedicationForPrescription(
        item: VademecumCatalogItem,
        index: Int = 0,
    ) {
        val cleanDisplay = item.displayName.trim()
        val resolvedGeneric = item.activeIngredients
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .joinToString(" + ")
            .ifBlank { cleanDisplay }
        val finalName = cleanDisplay.ifBlank { resolvedGeneric }
        if (finalName.isBlank()) return

        applyMedicationToPrescriptionSlot(
            medicationName = finalName,
            genericName = resolvedGeneric,
            vademecumDrugId = item.medicationId.takeIf { it.isNotBlank() },
            suggestedDosage = item.strengthText?.trim()?.takeIf { it.isNotEmpty() },
            index = index,
            removeManualComedIndex = null,
        )
    }

    /**
     * One-tap promotion of a habitual/clinical-context medication into the prescription to sign.
     * Baseline patient history is preserved read-only; manually entered comedications are moved
     * out of the comedication list to avoid false self-duplication alerts.
     */
    fun onPromoteHabitualMedicationToPrescription(
        rawName: String,
        drugId: String? = null,
        dosage: String? = null,
        removeManualComedIndex: Int? = null,
        index: Int = 0,
    ) {
        val cleanName = rawName.trim()
        if (cleanName.isBlank()) return
        applyMedicationToPrescriptionSlot(
            medicationName = cleanName,
            genericName = cleanName,
            vademecumDrugId = drugId?.takeIf { it.isNotBlank() },
            suggestedDosage = dosage?.trim()?.takeIf { it.isNotEmpty() },
            index = index,
            removeManualComedIndex = removeManualComedIndex,
        )
    }

    private fun applyMedicationToPrescriptionSlot(
        medicationName: String,
        genericName: String,
        vademecumDrugId: String?,
        suggestedDosage: String?,
        index: Int,
        removeManualComedIndex: Int?,
    ) {
        _uiState.update { current ->
            val mutableItems = current.items.ifEmpty { listOf(PrescriptionItemFormState()) }.toMutableList()
            val safeIndex = index.coerceIn(0, mutableItems.lastIndex)
            val existing = mutableItems[safeIndex]
            val existingName = existing.medicationName.trim().ifBlank { existing.genericName.trim() }
            val isSameDrug = (vademecumDrugId != null && existing.vademecumDrugId == vademecumDrugId) ||
                (existingName.isNotBlank() && existingName.equals(medicationName, ignoreCase = true))
            val isReplacingDifferentDrug = !isSameDrug && existingName.isNotBlank()

            mutableItems[safeIndex] = existing.copy(
                medicationName = medicationName,
                genericName = genericName,
                vademecumDrugId = vademecumDrugId,
                vademecumDosing = if (isReplacingDifferentDrug) VademecumDosingPrefill() else existing.vademecumDosing,
                dosage = if (isReplacingDifferentDrug) {
                    suggestedDosage.orEmpty()
                } else {
                    existing.dosage.ifBlank { suggestedDosage.orEmpty() }
                },
                frequency = if (isReplacingDifferentDrug) "" else existing.frequency,
                duration = if (isReplacingDifferentDrug) "" else existing.duration,
                instructions = if (isReplacingDifferentDrug) "" else existing.instructions,
            )

            val updatedManualComeds = if (
                removeManualComedIndex != null &&
                removeManualComedIndex in current.manualComedications.indices
            ) {
                current.manualComedications.toMutableList().apply { removeAt(removeManualComedIndex) }
            } else {
                current.manualComedications
            }

            current.copy(
                items = mutableItems,
                manualComedications = updatedManualComeds,
                ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - safeIndex,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
                createError = null,
                createErrorResId = null,
                createErrorArgs = emptyList(),
                createErrorAction = ClinicalErrorAction.NONE,
                isDiagnosisValidationError = false,
                validationError = null,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    /**
     * Fail-closed incorporation from the clinical vademecum gate: never mutates the prescription
     * unless the sheet is APPROVED_FOR_PUBLICATION and the full patient regimen is reconciled
     * for the active patient and candidate.
     */
    fun onApplyApprovedClinicalMedication(
        item: VademecumCatalogItem,
        sheetStatus: ClinicalSheetStatus,
        clinicalSheet: ClinicalDrugSheet?,
        isEvaluating: Boolean,
        evaluation: EvaluateClinicalCandidateResponse?,
        evaluationMessage: String?,
        expectedPatientId: String?,
        index: Int = 0,
    ): Boolean {
        val currentState = _uiState.value
        val activePatientId = currentState.selectedPatient?.patientId?.takeIf { it.isNotBlank() }
            ?: currentState.patientId.takeIf { it.isNotBlank() }
        if (activePatientId.isNullOrBlank() || activePatientId != expectedPatientId) {
            return false
        }
        val gateAllowed = canAddClinicalMedication(
            sheetStatus = sheetStatus,
            clinicalSheet = clinicalSheet,
            isEvaluating = isEvaluating,
            evaluation = evaluation,
            evaluationMessage = evaluationMessage,
            expectedPatientId = activePatientId,
            expectedMedicationId = item.medicationId,
        )
        if (!gateAllowed) {
            return false
        }

        val resolvedGeneric = item.activeIngredients
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .joinToString(" + ")
            .ifBlank { item.displayName }

        updateItemAt(index) {
            it.copy(
                medicationName = item.displayName,
                genericName = resolvedGeneric,
                vademecumDrugId = item.medicationId,
            )
        }
        _uiState.update { current ->
            current.copy(
                ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - index,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
                createError = null,
                createErrorResId = null,
                createErrorArgs = emptyList(),
                createErrorAction = ClinicalErrorAction.NONE,
                isDiagnosisValidationError = false,
                validationError = null,
            )
        }
        triggerFullTreatmentEvaluation()
        return true
    }

    fun onClearMedicationSelection(index: Int = 0) {
        arVademecumMappingJob?.cancel()
        arVademecumMappingRequestId++
        updateItemAt(index) {
            PrescriptionItemFormState()
        }
        _uiState.update { current ->
            current.copy(
                ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex - index,
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    // Keep the variant picker independent of the main search and its debounced results.
    internal suspend fun loadPresentationVariants(ingredient: String): Result<List<ArPresentationOption>> {
        if (!isArgentinaPrescriptionFlow() || ingredient.isBlank()) return Result.success(emptyList())
        return prescriptionRepository.searchArPresentations(ingredient, limit = 25)
            .map { filterSameActiveIngredientVariants(ingredient, it) }
    }

    internal fun onSelectPresentationVariant(index: Int, option: ArPresentationOption) {
        if (!isArgentinaPrescriptionFlow()) return
        var dosageChanged = false
        _uiState.update { current ->
            val item = current.items.getOrNull(index) ?: return@update current
            val updated = applySecondaryPresentationVariant(item, option)
            if (updated == item) return@update current
            dosageChanged = item.dosage != updated.dosage
            val items = current.items.toMutableList().apply { this[index] = updated }
            if (dosageChanged) {
                current.copy(items = items, regimenEvaluation = null, evaluationGeneration = current.evaluationGeneration + 1)
            } else {
                current.copy(items = items)
            }
        }
        if (dosageChanged) triggerFullTreatmentEvaluation()
    }

    fun onQuantityChanged(index: Int, quantity: Int) {
        updateItemAt(index) { it.copy(quantity = quantity.coerceIn(1, 99)) }
    }

    fun onGenericNameChanged(index: Int, genericName: String) {
        updateItemAt(index) { it.copy(genericName = genericName, vademecumDrugId = null) }
        _uiState.update {
            it.copy(regimenEvaluation = null, evaluationGeneration = it.evaluationGeneration + 1)
        }
        triggerFullTreatmentEvaluation()
    }

    fun onDosageChanged(index: Int, dosage: String) {
        updateItemAt(index) { it.copy(dosage = dosage) }
    }

    fun onFrequencyChanged(index: Int, frequency: String) {
        updateItemAt(index) { it.copy(frequency = frequency) }
    }

    fun onDurationChanged(index: Int, duration: String) {
        updateItemAt(index) { it.copy(duration = duration) }
    }

    fun onInstructionsChanged(index: Int, instructions: String) {
        updateItemAt(index) { it.copy(instructions = instructions) }
    }

    fun onManualComedicationQueryChanged(query: String) {
        val clean = query.trim()
        _uiState.update { it.copy(manualComedicationInput = query) }
        if (clean.length < 2) {
            comedicationSearchJob?.cancel()
            comedicationSearchRequestId++
            _uiState.update {
                it.copy(
                    comedicationSuggestions = emptyList(),
                    isSearchingComedications = false,
                    comedicationSearchError = false,
                    comedicationSearchQuery = "",
                    comedicationCorrectedQuery = null,
                )
            }
            return
        }
        executeComedicationSearch(clean)
    }

    fun onRetryComedicationSearch() {
        val clean = _uiState.value.manualComedicationInput.trim()
        if (clean.length < 2) return
        executeComedicationSearch(clean)
    }

    private fun executeComedicationSearch(cleanQuery: String) {
        comedicationSearchJob?.cancel()
        val requestId = ++comedicationSearchRequestId
        _uiState.update {
            it.copy(
                isSearchingComedications = true,
                comedicationSearchError = false,
                comedicationCorrectedQuery = null,
            )
        }
        comedicationSearchJob = viewModelScope.launch {
            val primaryResult = prescriptionRepository.searchVademecumIngredients(cleanQuery, limit = 12)
            currentCoroutineContext().ensureActive()
            primaryResult
                .onSuccess { directList ->
                    if (directList.isNotEmpty()) {
                        val ranked = rankVademecumIngredientSuggestions(cleanQuery, directList, limit = 8)
                        _uiState.update { current ->
                            if (comedicationSearchRequestId != requestId) {
                                current
                            } else {
                                current.copy(
                                    comedicationSuggestions = ranked,
                                    isSearchingComedications = false,
                                    comedicationSearchError = false,
                                    comedicationSearchQuery = cleanQuery,
                                    comedicationCorrectedQuery = null,
                                )
                            }
                        }
                        return@onSuccess
                    }

                    // Pure orthographic/brand fallback queried against the official vademecum catalog
                    val brandMatch = resolveBrandMatchForVademecum(cleanQuery)
                    if (brandMatch != null) {
                        val brandResult = prescriptionRepository
                            .searchVademecumIngredients(brandMatch.option.name, limit = 12)
                        currentCoroutineContext().ensureActive()
                        val brandList = brandResult.getOrNull().orEmpty()
                        if (brandList.isNotEmpty()) {
                            val ranked = rankVademecumIngredientSuggestions(
                                rawQuery = brandMatch.option.name,
                                suggestions = brandList,
                                limit = 8,
                            )
                            _uiState.update { current ->
                                if (comedicationSearchRequestId != requestId) {
                                    current
                                } else {
                                    current.copy(
                                        comedicationSuggestions = ranked,
                                        isSearchingComedications = false,
                                        comedicationSearchError = false,
                                        comedicationSearchQuery = cleanQuery,
                                        comedicationCorrectedQuery = brandMatch.option.name,
                                    )
                                }
                            }
                            return@onSuccess
                        }
                    }

                    val corrected = suggestTypoCorrectedQuery(cleanQuery)
                    if (corrected != null) {
                        val fallbackResult = prescriptionRepository
                            .searchVademecumIngredients(corrected, limit = 12)
                        currentCoroutineContext().ensureActive()
                        val fallbackList = fallbackResult.getOrNull().orEmpty()
                        if (fallbackList.isNotEmpty()) {
                            val ranked = rankVademecumIngredientSuggestions(
                                rawQuery = corrected,
                                suggestions = fallbackList,
                                limit = 8,
                            )
                            _uiState.update { current ->
                                if (comedicationSearchRequestId != requestId) {
                                    current
                                } else {
                                    current.copy(
                                        comedicationSuggestions = ranked,
                                        isSearchingComedications = false,
                                        comedicationSearchError = false,
                                        comedicationSearchQuery = cleanQuery,
                                        comedicationCorrectedQuery = corrected,
                                    )
                                }
                            }
                            return@onSuccess
                        }
                    }

                    _uiState.update { current ->
                        if (comedicationSearchRequestId != requestId) {
                            current
                        } else {
                            current.copy(
                                comedicationSuggestions = emptyList(),
                                isSearchingComedications = false,
                                comedicationSearchError = false,
                                comedicationSearchQuery = cleanQuery,
                                comedicationCorrectedQuery = null,
                            )
                        }
                    }
                }
                .onFailure {
                    currentCoroutineContext().ensureActive()
                    _uiState.update { current ->
                        if (comedicationSearchRequestId != requestId) {
                            current
                        } else {
                            current.copy(
                                comedicationSuggestions = emptyList(),
                                isSearchingComedications = false,
                                comedicationSearchError = true,
                                comedicationSearchQuery = cleanQuery,
                                comedicationCorrectedQuery = null,
                            )
                        }
                    }
                }
        }
    }

    fun onAddManualComedication(rawName: String, drugId: String? = null) {
        val clean = rawName.trim()
        if (clean.isBlank()) return
        val normalizedClean = normalizeDrugSearchText(clean)
        comedicationSearchJob?.cancel()
        comedicationSearchRequestId++
        _uiState.update { current ->
            val alreadyExists = current.allComedications.any {
                (drugId != null && it.drugId == drugId) ||
                    normalizeDrugSearchText(it.rawName) == normalizedClean
            }
            if (alreadyExists) {
                current.copy(
                    manualComedicationInput = "",
                    comedicationSuggestions = emptyList(),
                    isSearchingComedications = false,
                    comedicationSearchError = false,
                    comedicationSearchQuery = "",
                    comedicationCorrectedQuery = null,
                )
            } else {
                current.copy(
                    manualComedications = current.manualComedications + RegimenDrugInput(
                        drugId = drugId,
                        rawName = clean,
                        source = "manual_comedication",
                    ),
                    manualComedicationInput = "",
                    comedicationSuggestions = emptyList(),
                    isSearchingComedications = false,
                    comedicationSearchError = false,
                    comedicationSearchQuery = "",
                    comedicationCorrectedQuery = null,
                    regimenEvaluation = null,
                    evaluationGeneration = current.evaluationGeneration + 1,
                )
            }
        }
        triggerFullTreatmentEvaluation()
    }

    fun onRemoveManualComedication(index: Int) {
        _uiState.update { current ->
            if (index in current.manualComedications.indices) {
                val updated = current.manualComedications.toMutableList()
                updated.removeAt(index)
                current.copy(
                    manualComedications = updated,
                    regimenEvaluation = null,
                    evaluationGeneration = current.evaluationGeneration + 1,
                )
            } else current
        }
        triggerFullTreatmentEvaluation()
    }

    fun onUpdatePatientSafetyContext(transform: (GuardiaPatientContextInput) -> GuardiaPatientContextInput) {
        _uiState.update { current ->
            current.copy(
                patientSafetyContext = transform(current.patientSafetyContext),
                regimenEvaluation = null,
                evaluationGeneration = current.evaluationGeneration + 1,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    fun onSafetyOverrideReasonChanged(reason: String) {
        _uiState.update {
            it.copy(
                safetyOverrideReason = reason,
                createError = if (it.createErrorResId == R.string.doctor_rx_val_safety_override_required) null else it.createError,
                createErrorResId = if (it.createErrorResId == R.string.doctor_rx_val_safety_override_required) null else it.createErrorResId,
            )
        }
    }

    fun onDiagnosisChanged(diagnosis: String, code: String? = null) {
        _uiState.update {
            val cleanCode = code?.trim()?.uppercase()?.takeIf { c -> c.isNotEmpty() }
            val updatedCodes = if (cleanCode != null) {
                (it.patientSafetyContext.cie10Codes + cleanCode).distinct()
            } else {
                it.patientSafetyContext.cie10Codes
            }
            it.copy(
                diagnosis = diagnosis,
                diagnosisCode = code,
                patientSafetyContext = it.patientSafetyContext.copy(cie10Codes = updatedCodes),
                regimenEvaluation = if (updatedCodes != it.patientSafetyContext.cie10Codes) null else it.regimenEvaluation,
                evaluationGeneration = if (updatedCodes != it.patientSafetyContext.cie10Codes) it.evaluationGeneration + 1 else it.evaluationGeneration,
                createError = null,
                createErrorResId = null,
                createErrorArgs = emptyList(),
                createErrorAction = ClinicalErrorAction.NONE,
                isDiagnosisValidationError = false,
                validationError = null,
            )
        }
        triggerFullTreatmentEvaluation()
    }

    /** Never apply a stale confirmation or an unchecked catalog entry, even with an override. */
    suspend fun onApplyDrugReplacement(suggestion: SafetyAlertSuggestion): Boolean {
        val current = _uiState.value
        val alternative = current.verifiedAlternative(suggestion) ?: return false
        val proposed = current.substitute(alternative) ?: return false
        val history = prescriptionRepository.getPatientActiveTreatmentContext(current.patientId).getOrNull()
        currentCoroutineContext().ensureActive()
        if (history != current.patientTreatmentContext || !replacementIsSafe(proposed)) {
            _uiState.compareAndSet(
                current,
                current.copy(
                    regimenEvaluation = current.regimenEvaluation?.copy(verifiedAlternatives = emptyList()),
                    patientTreatmentContext = if (history == current.patientTreatmentContext) history
                        else current.patientTreatmentContext?.copy(historyComplete = false),
                ),
            )
            return false
        }
        val note = "${alternative.problematicInnEs} -> ${alternative.alternativeInnEs}"
        val applied = proposed.copy(
            regimenEvaluation = null,
            evaluationGeneration = current.evaluationGeneration + 1,
            lastDrugReplacement = AppliedDrugReplacement(
                fromDrugId = alternative.problematicDrugId,
                fromName = suggestion.problematicName,
                toDrugId = alternative.alternativeDrugId,
                toName = suggestion.alternativeName,
                previousItems = current.items,
                previousManualComedications = current.manualComedications,
            ),
            drugReplacementLog = current.drugReplacementLog + note,
            createError = null,
            createErrorResId = null,
            createErrorArgs = emptyList(),
            createErrorAction = ClinicalErrorAction.NONE,
        )
        if (!_uiState.compareAndSet(current, applied)) return false
        triggerFullTreatmentEvaluation()
        return true
    }

    // Keep probes separate from evaluateRegimenNow: they must never replace the real alerts.
    private suspend fun replacementIsSafe(proposed: DoctorPrescriptionsUiState): Boolean {
        val request = buildRegimenEvaluationRequest(proposed) ?: return false
        val check = prescriptionRepository.evaluateTreatmentGuardia(request).getOrNull()
        currentCoroutineContext().ensureActive()
        return check?.allowsReplacement == true
    }

    fun onUndoDrugReplacement() {
        val last = _uiState.value.lastDrugReplacement ?: return
        _uiState.update {
            it.copy(
                items = last.previousItems,
                manualComedications = last.previousManualComedications,
                regimenEvaluation = null,
                evaluationGeneration = it.evaluationGeneration + 1,
                lastDrugReplacement = null,
                drugReplacementLog = it.drugReplacementLog + "undo: ${last.toName} -> ${last.fromName}",
            )
        }
        SecureLog.info("[Vademecum] Drug replacement undone from safety panel")
        triggerFullTreatmentEvaluation()
    }

    fun onDismissDrugReplacementNotice() {
        _uiState.update { it.copy(lastDrugReplacement = null) }
    }

    private fun auditOverrideReason(state: DoctorPrescriptionsUiState): String {
        val reason = state.safetyOverrideReason
        if (reason.isBlank() || state.drugReplacementLog.isEmpty()) return reason
        return reason.trim() + " [replacements: " + state.drugReplacementLog.joinToString("; ") + "]"
    }

    fun onNotesChanged(notes: String) {
        _uiState.update { it.copy(notes = notes) }
    }

    fun onSubmitPrescription(onSuccess: (Prescription) -> Unit = {}) {
        val state = _uiState.value
        val effectivePatientId = state.patientId.ifBlank { state.selectedPatient?.patientId.orEmpty() }

        // Validations
        if (effectivePatientId.isBlank()) {
            val trigger = ++validationTriggerCounter
            _uiState.update {
                it.copy(
                    createError = "Debe seleccionar un paciente",
                    createErrorResId = R.string.doctor_rx_val_patient_required,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.REVIEW_PATIENT,
                    isDiagnosisValidationError = false,
                    validationError = PrescriptionValidationError(
                        field = PrescriptionValidationField.PATIENT,
                        triggerId = trigger,
                    ),
                )
            }
            return
        }

        if (state.items.isEmpty()) {
            val trigger = ++validationTriggerCounter
            _uiState.update {
                it.copy(
                    createError = "Debe indicar al menos un medicamento",
                    createErrorResId = R.string.doctor_rx_val_medication_required,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.NONE,
                    isDiagnosisValidationError = false,
                    validationError = PrescriptionValidationError(
                        field = PrescriptionValidationField.MEDICATION_NAME,
                        itemIndex = 0,
                        triggerId = trigger,
                    ),
                )
            }
            return
        }

        for ((idx, item) in state.items.withIndex()) {
            val effectiveMedName = item.medicationName.trim().ifBlank { item.genericName.trim() }
            if (effectiveMedName.isBlank()) {
                val trigger = ++validationTriggerCounter
                _uiState.update {
                    it.copy(
                        createError = "Complete el nombre del medicamento #${idx + 1}",
                        createErrorResId = R.string.doctor_rx_val_med_name_required,
                        createErrorArgs = listOf(idx + 1),
                        createErrorAction = ClinicalErrorAction.NONE,
                        isDiagnosisValidationError = false,
                        validationError = PrescriptionValidationError(
                            field = PrescriptionValidationField.MEDICATION_NAME,
                            itemIndex = idx,
                            triggerId = trigger,
                        ),
                    )
                }
                return
            }
            val medLabel = if (state.items.size > 1) "$effectiveMedName (#${idx + 1})" else effectiveMedName
            if (item.dosage.isBlank()) {
                val trigger = ++validationTriggerCounter
                _uiState.update {
                    it.copy(
                        createError = "Indique la dosis para $medLabel",
                        createErrorResId = R.string.doctor_rx_val_dosage_required,
                        createErrorArgs = listOf(medLabel),
                        createErrorAction = ClinicalErrorAction.NONE,
                        isDiagnosisValidationError = false,
                        validationError = PrescriptionValidationError(
                            field = PrescriptionValidationField.DOSAGE,
                            itemIndex = idx,
                            medicationLabel = medLabel,
                            triggerId = trigger,
                        ),
                    )
                }
                return
            }
            if (item.frequency.isBlank()) {
                val trigger = ++validationTriggerCounter
                _uiState.update {
                    it.copy(
                        createError = "Indique la frecuencia de toma para $medLabel",
                        createErrorResId = R.string.doctor_rx_val_frequency_required,
                        createErrorArgs = listOf(medLabel),
                        createErrorAction = ClinicalErrorAction.NONE,
                        isDiagnosisValidationError = false,
                        validationError = PrescriptionValidationError(
                            field = PrescriptionValidationField.FREQUENCY,
                            itemIndex = idx,
                            medicationLabel = medLabel,
                            triggerId = trigger,
                        ),
                    )
                }
                return
            }
        }

        if (state.diagnosis.isBlank()) {
            val trigger = ++validationTriggerCounter
            _uiState.update {
                it.copy(
                    createError = "Indique el diagnóstico clínico (CIE-10)",
                    createErrorResId = R.string.doctor_rx_val_diagnosis_required,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.NONE,
                    isDiagnosisValidationError = true,
                    validationError = PrescriptionValidationError(
                        field = PrescriptionValidationField.DIAGNOSIS,
                        triggerId = trigger,
                    ),
                )
            }
            return
        }

        // Fail-closed jurisdiction & regulatory check (never defaults unresolved/loading to AR)
        val jurisdictionState = com.autamedica.android.domain.model.resolveClinicalJurisdictionState(
            eligibility = state.doctorEligibility,
            isLoadingEligibility = state.isLoadingEligibility,
        )
        val resolvedCountry = when (jurisdictionState) {
            com.autamedica.android.domain.model.ClinicalJurisdictionResolution.AR -> "AR"
            com.autamedica.android.domain.model.ClinicalJurisdictionResolution.BR -> "BR"
            com.autamedica.android.domain.model.ClinicalJurisdictionResolution.LOADING,
            com.autamedica.android.domain.model.ClinicalJurisdictionResolution.UNRESOLVED, -> {
                _uiState.update {
                    it.copy(
                        createError = "Debés verificar tu habilitación médica y jurisdicción antes de emitir.",
                        createErrorResId = R.string.doctor_eligibility_required_before_issue,
                        createErrorArgs = emptyList(),
                        createErrorAction = ClinicalErrorAction.RETRY,
                        isDiagnosisValidationError = false,
                    )
                }
                return
            }
        }

        val eligibility = state.doctorEligibility
        if (com.autamedica.android.domain.model.requiresMissingLicenseClientBlock(eligibility) ||
            !ClinicalIssuanceAccessPolicy.canIssueDocuments(eligibility, state.isLoadingEligibility)
        ) {
            _uiState.update {
                it.copy(
                    createError = "Debe configurar su matrícula médica antes de emitir recetas",
                    createErrorResId = R.string.doctor_rx_val_license_required,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.ACTIVATE_CERTIFICATE,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubmitting = true,
                    createError = null,
                    createErrorResId = null,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.NONE,
                    inlineIdentityPrompt = null,
                    inlineIdentityError = null,
                    inlineIdentityErrorResId = null,
                    isDiagnosisValidationError = false,
                    validationError = null,
                )
            }

            val domainItems = state.items.map { item ->
                val resolvedName = item.medicationName.trim().ifBlank { item.genericName.trim() }
                PrescriptionItem(
                    medicationName = resolvedName,
                    genericName = item.genericName.trim().ifBlank { resolvedName },
                    dosage = item.dosage.trim(),
                    frequency = item.frequency.trim(),
                    duration = item.duration.trim(),
                    instructions = item.instructions.trim(),
                    vademecumDrugId = item.vademecumDrugId,
                    quantity = item.quantity.coerceIn(1, 99),
                    commercialName = item.commercialName,
                    presentation = item.presentation,
                    laboratory = item.laboratory,
                    farmalinkCodProducto = item.farmalinkCodProducto,
                    catalogCountry = item.catalogCountry,
                    catalogItemId = item.catalogItemId,
                    catalogVersion = item.catalogVersion,
                )
            }

            // Full-treatment safety check across ALL prescription items + ALL baseline/manual comedications
            val latestRequest = buildRegimenEvaluationRequest(_uiState.value)
            val latestEval = evaluateRegimenNow(latestRequest)
            if (latestEval != null && latestEval.overallDecision.isBlockingOrRequiresOverride && _uiState.value.safetyOverrideReason.isBlank()) {
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        createError = "El tratamiento completo presenta alertas graves o contraindicaciones. Revisá las interacciones o ingresá una justificación clínica.",
                        createErrorResId = R.string.doctor_rx_val_safety_override_required,
                        createErrorArgs = emptyList(),
                        createErrorAction = ClinicalErrorAction.NONE,
                    )
                }
                return@launch
            }

            val request = CreatePrescriptionRequest(
                patientId = effectivePatientId,
                items = domainItems,
                diagnosis = if (state.diagnosisCode != null) "${state.diagnosisCode} - ${state.diagnosis.trim()}" else state.diagnosis.trim(),
                notes = state.notes.trim().takeIf { it.isNotEmpty() },
                countryCode = resolvedCountry,
            )

            prescriptionRepository.createPrescription(request)
                .onSuccess { created ->
                    if (latestEval != null && latestRequest != null) {
                        runCatching {
                            prescriptionRepository.logVademecumRegimenEvaluation(
                                patientId = effectivePatientId,
                                request = latestRequest,
                                evaluation = latestEval,
                                overrideReason = auditOverrideReason(_uiState.value),
                                prescriptionId = created.id,
                            )
                        }
                    }
                    val cuirOrId = created.cuir ?: created.id.take(8)
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            createdPrescription = created,
                            inlineIdentityPrompt = null,
                            inlineIdentityValue = "",
                            inlineIdentityError = null,
                            inlineIdentityErrorResId = null,
                            userMessage = "Receta emitida con éxito: CUIR $cuirOrId",
                            userMessageResId = R.string.doctor_rx_val_issued_success,
                            userMessageArgs = listOf(cuirOrId),
                        )
                    }
                    loadPrescriptions()
                    onSuccess(created)
                }
                .onFailure { error ->
                    val mapped = PrescriptionErrorMapper.map(error)
                    val inlinePrompt = PrescriptionInlineIdentityPolicy.resolve(error)
                    if (mapped.isKnownCategory) {
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                createError = null,
                                createErrorResId = mapped.messageResId,
                                createErrorArgs = emptyList(),
                                createErrorAction = if (inlinePrompt != null) ClinicalErrorAction.NONE else mapped.action,
                                inlineIdentityPrompt = inlinePrompt,
                                inlineIdentityValue = if (it.inlineIdentityPrompt?.fieldKey == inlinePrompt?.fieldKey) it.inlineIdentityValue else "",
                                inlineIdentityError = null,
                                inlineIdentityErrorResId = null,
                            )
                        }
                    } else {
                        val errMsg = UiErrorMapper.map(error, "No se pudo completar la emisión")
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                createError = errMsg,
                                createErrorResId = R.string.doctor_rx_val_issue_error,
                                createErrorArgs = listOf(errMsg),
                                createErrorAction = if (inlinePrompt != null) ClinicalErrorAction.NONE else mapped.action,
                                inlineIdentityPrompt = inlinePrompt,
                                inlineIdentityValue = if (it.inlineIdentityPrompt?.fieldKey == inlinePrompt?.fieldKey) it.inlineIdentityValue else "",
                                inlineIdentityError = null,
                                inlineIdentityErrorResId = null,
                            )
                        }
                    }
                }
        }
    }

    fun onInlineIdentityValueChange(value: String) {
        _uiState.update {
            it.copy(
                inlineIdentityValue = value,
                inlineIdentityError = null,
                inlineIdentityErrorResId = null,
            )
        }
    }

    fun onSaveInlineIdentityAndRetry(onSuccess: (Prescription) -> Unit = {}) {
        val state = _uiState.value
        val prompt = state.inlineIdentityPrompt ?: return
        if (state.isSavingInlineIdentity || state.isSubmitting) return

        val normalized = PrescriptionInlineIdentityPolicy.normalizeAndValidate(
            prompt = prompt,
            rawValue = state.inlineIdentityValue,
        )
        if (normalized == null) {
            _uiState.update {
                it.copy(
                    inlineIdentityError = null,
                    inlineIdentityErrorResId = R.string.rx_inline_identity_invalid_value,
                )
            }
            return
        }

        val effectivePatientId = state.selectedPatient?.patientId ?: state.patientId
        if (prompt.target == "patient" && effectivePatientId.isBlank()) {
            _uiState.update {
                it.copy(
                    inlineIdentityError = null,
                    inlineIdentityErrorResId = R.string.rx_inline_identity_invalid_value,
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSavingInlineIdentity = true,
                    inlineIdentityError = null,
                    inlineIdentityErrorResId = null,
                )
            }

            prescriptionRepository.completeMissingIdentity(
                target = prompt.target,
                patientId = if (prompt.target == "patient") effectivePatientId else null,
                fields = mapOf(prompt.fieldKey to normalized),
            )
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isSavingInlineIdentity = false,
                            inlineIdentityPrompt = null,
                            inlineIdentityValue = "",
                            inlineIdentityError = null,
                            inlineIdentityErrorResId = null,
                        )
                    }
                    onSubmitPrescription(onSuccess)
                }
                .onFailure { error ->
                    val errMsg = UiErrorMapper.map(error, "No se pudo guardar el dato en el perfil")
                    _uiState.update {
                        it.copy(
                            isSavingInlineIdentity = false,
                            inlineIdentityError = errMsg,
                            inlineIdentityErrorResId = null,
                        )
                    }
                }
        }
    }

    fun openMemedForBrazil() {
        if (!canIssue() || _uiState.value.doctorEligibility?.countryCode != "BR") return
        val patientId = _uiState.value.selectedPatient?.patientId ?: _uiState.value.patientId
        if (patientId.isBlank()) {
            _uiState.update {
                it.copy(
                    createError = null,
                    createErrorResId = R.string.doctor_create_rx_memed_select_patient,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.REVIEW_PATIENT,
                )
            }
            return
        }
        val bridge = memedMobileBridgeRepository ?: return
        if (_uiState.value.isOpeningMemed) return
        viewModelScope.launch {
            val preMemedReq = buildRegimenEvaluationRequest(_uiState.value)
            val preMemedEval = if (preMemedReq != null) evaluateRegimenNow(preMemedReq) else null
            if (preMemedEval != null && preMemedEval.overallDecision.isBlockingOrRequiresOverride && _uiState.value.safetyOverrideReason.isBlank()) {
                _uiState.update {
                    it.copy(
                        createError = "El tratamiento actual del paciente presenta alertas graves o contraindicaciones. Ingresá una justificación clínica antes de abrir Memed.",
                        createErrorResId = R.string.doctor_rx_val_safety_override_required,
                        createErrorArgs = emptyList(),
                        createErrorAction = ClinicalErrorAction.NONE,
                    )
                }
                return@launch
            }
            if (preMemedEval != null && preMemedReq != null) {
                runCatching {
                    prescriptionRepository.logVademecumRegimenEvaluation(
                        patientId = patientId,
                        request = preMemedReq,
                        evaluation = preMemedEval,
                        overrideReason = auditOverrideReason(_uiState.value),
                        prescriptionId = null,
                    )
                }
            }
            _uiState.update {
                it.copy(
                    isOpeningMemed = true,
                    createError = null,
                    createErrorResId = null,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.NONE,
                )
            }
            bridge.createLaunchForPatient(patientId)
                .onSuccess { session ->
                    _uiState.update {
                        it.copy(
                            isOpeningMemed = false,
                            memedSession = session,
                        )
                    }
                }
                .onFailure { error ->
                    val mapped = PrescriptionErrorMapper.map(error)
                    _uiState.update {
                        it.copy(
                            isOpeningMemed = false,
                            createError = null,
                            createErrorResId = mapped.messageResId,
                            createErrorArgs = emptyList(),
                            createErrorAction = mapped.action,
                        )
                    }
                }
        }
    }

    suspend fun retryMemedHandoff(forceRefreshSession: Boolean): Result<String> {
        val bridge = memedMobileBridgeRepository
            ?: return Result.failure(IllegalStateException("Emissor digital indisponível"))
        val session = _uiState.value.memedSession
            ?: return Result.failure(IllegalStateException("Sessão do emissor digital não iniciada"))
        return bridge.createSessionExchangeForLaunchUrl(
            canonicalLaunchUrl = session.canonicalLaunchUrl,
            forceRefreshSession = forceRefreshSession,
        ).onSuccess { freshExchangeUrl ->
            _uiState.update { state ->
                state.copy(memedSession = session.copy(exchangeUrl = freshExchangeUrl))
            }
        }
    }

    fun onMemedClosed() {
        _uiState.update {
            it.copy(
                memedSession = null,
            )
        }
        loadPrescriptions()
    }

    fun clearCreatedPrescription() {
        _uiState.update { it.copy(createdPrescription = null) }
    }

    fun clearUserMessage() {
        _uiState.update {
            it.copy(
                userMessage = null,
                userMessageResId = null,
                userMessageArgs = emptyList(),
            )
        }
    }

    private fun updateItemAt(index: Int, transform: (PrescriptionItemFormState) -> PrescriptionItemFormState) {
        _uiState.update { current ->
            if (index in current.items.indices) {
                val updated = current.items.toMutableList()
                updated[index] = transform(updated[index])
                current.copy(
                    items = updated,
                    createError = null,
                    createErrorResId = null,
                    createErrorArgs = emptyList(),
                    createErrorAction = ClinicalErrorAction.NONE,
                    validationError = null,
                )
            } else current
        }
    }

    private fun loadPatientTreatmentContext(patientId: String) {
        if (patientId.isBlank()) return
        val generationAtStart = _uiState.value.evaluationGeneration
        viewModelScope.launch {
            _uiState.update { current ->
                val currentPatientId = current.patientId.ifBlank { current.selectedPatient?.patientId.orEmpty() }
                if (current.evaluationGeneration != generationAtStart || currentPatientId != patientId) current
                else current.copy(isLoadingTreatmentContext = true)
            }
            prescriptionRepository.getPatientActiveTreatmentContext(patientId)
                .onSuccess { ctx ->
                    val baseline = ctx.extractBaselineComedications()
                    val currentDiag = _uiState.value.diagnosisCode
                    val derivedSafetyCtx = ctx.deriveInitialPatientContext(currentDiag)
                    var updated = false
                    _uiState.update { current ->
                        val currentPatientId = current.patientId.ifBlank { current.selectedPatient?.patientId.orEmpty() }
                        if (current.evaluationGeneration != generationAtStart || currentPatientId != patientId) {
                            current
                        } else {
                            updated = true
                            current.copy(
                                isLoadingTreatmentContext = false,
                                patientTreatmentContext = ctx,
                                baselineComedications = baseline,
                                patientSafetyContext = derivedSafetyCtx.copy(
                                    egfrMlMin = current.patientSafetyContext.egfrMlMin ?: derivedSafetyCtx.egfrMlMin,
                                    hepaticChildPugh = current.patientSafetyContext.hepaticChildPugh ?: derivedSafetyCtx.hepaticChildPugh,
                                    isPregnant = current.patientSafetyContext.isPregnant || derivedSafetyCtx.isPregnant,
                                    pregnancyStatusKnown = current.patientSafetyContext.pregnancyStatusKnown || derivedSafetyCtx.pregnancyStatusKnown,
                                    gestationalWeeks = current.patientSafetyContext.gestationalWeeks ?: derivedSafetyCtx.gestationalWeeks,
                                    isLactating = current.patientSafetyContext.isLactating || derivedSafetyCtx.isLactating,
                                    lactationStatusKnown = current.patientSafetyContext.lactationStatusKnown || derivedSafetyCtx.lactationStatusKnown,
                                ),
                            )
                        }
                    }
                    if (updated) triggerFullTreatmentEvaluation()
                }
                .onFailure {
                    var updated = false
                    _uiState.update { current ->
                        val currentPatientId = current.patientId.ifBlank { current.selectedPatient?.patientId.orEmpty() }
                        if (current.evaluationGeneration != generationAtStart || currentPatientId != patientId) {
                            current
                        } else {
                            updated = true
                            current.copy(isLoadingTreatmentContext = false)
                        }
                    }
                    if (updated) triggerFullTreatmentEvaluation()
                }
        }
    }

    private fun searchVademecumForItem(index: Int, query: String) {
        val clean = query.trim()
        if (clean.length < 2) {
            _uiState.update { it.copy(ingredientSuggestionsByIndex = it.ingredientSuggestionsByIndex - index) }
            return
        }
        ingredientSearchJob?.cancel()
        ingredientSearchJob = viewModelScope.launch {
            prescriptionRepository.searchVademecumIngredients(clean, limit = 8)
                .onSuccess { list ->
                    _uiState.update { current ->
                        current.copy(ingredientSuggestionsByIndex = current.ingredientSuggestionsByIndex + (index to list))
                    }
                }
        }
    }

    fun triggerFullTreatmentEvaluation() {
        val snapshot = _uiState.value
        val req = buildRegimenEvaluationRequest(snapshot) ?: run {
            regimenEvalJob?.cancel()
            _uiState.update { it.copy(regimenEvaluation = null, isEvaluatingRegimen = false, regimenEvaluationError = null) }
            return
        }
        val expectedGeneration = snapshot.evaluationGeneration
        regimenEvalJob?.cancel()
        regimenEvalJob = viewModelScope.launch {
            val result = evaluateRegimenNow(req, expectedGeneration) ?: return@launch
            if (!result.hasFullCoverage || result.justifiedAlternatives.isEmpty()) return@launch
            val verified = result.justifiedAlternatives.filter(result::hasTrigger).filter { alt ->
                ensureActive()
                val proposed = snapshot.substitute(alt)
                proposed != null && replacementIsSafe(proposed)
            }
            if (verified.isEmpty()) return@launch
            _uiState.update { current ->
                if (current.evaluationGeneration == expectedGeneration && current.regimenEvaluation === result &&
                    buildRegimenEvaluationRequest(current) == req
                ) current.copy(regimenEvaluation = result.copy(verifiedAlternatives = verified))
                else current
            }
        }
    }

    private suspend fun evaluateRegimenNow(
        request: RegimenEvaluationRequest?,
        expectedGeneration: Long = _uiState.value.evaluationGeneration,
    ): RegimenEvaluationResult? {
        if (request == null) return null
        _uiState.update { current ->
            if (current.evaluationGeneration != expectedGeneration) current
            else current.copy(isEvaluatingRegimen = true, regimenEvaluationError = null)
        }
        return prescriptionRepository.evaluateTreatmentGuardia(request)
            .fold(
                onSuccess = { result ->
                    var applied = false
                    _uiState.update { current ->
                        val currentPatientId = current.patientId.ifBlank { current.selectedPatient?.patientId.orEmpty() }
                        if (current.evaluationGeneration != expectedGeneration || currentPatientId != request.patientId) {
                            current
                        } else {
                            applied = true
                            current.copy(
                                isEvaluatingRegimen = false,
                                regimenEvaluation = result,
                                regimenEvaluationError = null,
                            )
                        }
                    }
                    if (applied) result else null
                },
                onFailure = { err ->
                    _uiState.update { current ->
                        val currentPatientId = current.patientId.ifBlank { current.selectedPatient?.patientId.orEmpty() }
                        if (current.evaluationGeneration != expectedGeneration || currentPatientId != request.patientId) {
                            current
                        } else {
                            current.copy(
                                isEvaluatingRegimen = false,
                                regimenEvaluation = null,
                                regimenEvaluationError = err.message?.takeIf { it.isNotBlank() }.orEmpty(),
                            )
                        }
                    }
                    null
                },
            )
    }

    private fun buildRegimenEvaluationRequest(state: DoctorPrescriptionsUiState): RegimenEvaluationRequest? {
        val candidates = state.items
            .mapNotNull { item ->
                val raw = item.genericName.ifBlank { item.medicationName }.trim()
                if (raw.length < 2 && item.vademecumDrugId.isNullOrBlank()) return@mapNotNull null
                RegimenDrugInput(
                    drugId = item.vademecumDrugId,
                    rawName = raw,
                    dosage = item.dosage.takeIf { it.isNotBlank() },
                    source = "prescription_item",
                )
            }
        val comedications = state.allComedications
        if (candidates.isEmpty() && comedications.isEmpty()) return null
        return RegimenEvaluationRequest(
            patientId = state.patientId.ifBlank { state.selectedPatient?.patientId.orEmpty() },
            candidateDrugs = candidates,
            comedicationDrugs = comedications,
            patientContext = state.patientSafetyContext,
        )
    }

    private fun applyFilterAndSearch(
        list: List<Prescription>,
        statusFilter: String,
        searchQuery: String,
    ): List<Prescription> {
        val filteredByStatus = when (statusFilter.lowercase()) {
            "activa", "activas" -> list.filter { classifyPrescriptionStatus(it) == PrescriptionStatusBucket.ACTIVE }
            "borrador", "borradores", "draft" -> list.filter { classifyPrescriptionStatus(it) == PrescriptionStatusBucket.DRAFT }
            "dispensada", "dispensadas" -> list.filter { classifyPrescriptionStatus(it) == PrescriptionStatusBucket.DISPENSED }
            "vencida", "vencidas", "expired" -> list.filter { classifyPrescriptionStatus(it) == PrescriptionStatusBucket.EXPIRED }
            "pendiente", "pendientes", "pending" -> list.filter { classifyPrescriptionStatus(it) == PrescriptionStatusBucket.PENDING }
            "cancelada", "canceladas" -> list.filter { classifyPrescriptionStatus(it) == PrescriptionStatusBucket.CANCELLED }
            else -> list
        }

        if (searchQuery.isBlank()) return filteredByStatus

        val q = searchQuery.trim().lowercase()
        return filteredByStatus.filter { rx ->
            (rx.patientName?.lowercase()?.contains(q) == true) ||
            (rx.patientDni?.lowercase()?.contains(q) == true) ||
            (rx.cuir?.lowercase()?.contains(q) == true) ||
            (rx.medicationName.lowercase().contains(q)) ||
            (rx.diagnosis?.lowercase()?.contains(q) == true) ||
            rx.items.any { it.medicationName.lowercase().contains(q) || it.genericName.lowercase().contains(q) }
        }
    }
}

private fun DoctorPrescriptionsUiState.verifiedAlternative(s: SafetyAlertSuggestion): GuardiaJustifiedAlternative? {
    val evaluation = regimenEvaluation ?: return null
    if (isEvaluatingRegimen || isSubmitting || isOpeningMemed || !evaluation.hasFullCoverage) return null
    return evaluation.verifiedAlternatives.singleOrNull { alt ->
        alt in evaluation.justifiedAlternatives && evaluation.hasTrigger(alt) &&
            alt.matches(s.problematicDrugId, s.triggerCode) && alt.problematicInnEs == s.problematicInnEs &&
            alt.alternativeDrugId == s.alternativeDrugId && alt.alternativeInnEs == s.alternativeInnEs
    }
}

fun DoctorPrescriptionsUiState.canReplaceDrug(suggestion: SafetyAlertSuggestion): Boolean =
    verifiedAlternative(suggestion)?.let { substitute(it) } != null

/** Build exactly the same treatment for the preview and confirmation. Never edit the baseline. */
private fun DoctorPrescriptionsUiState.substitute(alt: GuardiaJustifiedAlternative): DoctorPrescriptionsUiState? {
    val history = patientTreatmentContext ?: return null
    val ctx = patientSafetyContext
    if (patientId.isBlank() || history.patientId != patientId || isLoadingTreatmentContext ||
        !history.historyComplete || history.allergies.isNotEmpty() ||
        ctx.ageYears == null || ctx.ageYears !in 0..130 ||
        (history.ageYears != null && history.ageYears != ctx.ageYears) ||
        (ctx.egfrMlMin ?: ctx.crclMlMin ?: return null) !in 0.0..300.0 ||
        !ctx.pregnancyStatusKnown || !ctx.lactationStatusKnown ||
        ctx.isPregnant != (ctx.gestationalWeeks != null) ||
        (ctx.gestationalWeeks != null && ctx.gestationalWeeks !in 0..46)
    ) return null
    val recorded = history.deriveInitialPatientContext()
    if ((recorded.isPregnant && !ctx.isPregnant) || (recorded.isLactating && !ctx.isLactating)) return null
    if (items.any { it.vademecumDrugId.isNullOrBlank() && it.genericName.ifBlank { it.medicationName }.trim().length == 1 }) return null
    val id = alt.problematicDrugId
    if (items.count { it.vademecumDrugId == id } + manualComedications.count { it.drugId == id } != 1) return null
    return copy(
        items = items.map { item ->
            if (item.vademecumDrugId != id) item else item.copy(
                medicationName = alt.alternativeInnEs,
                genericName = alt.alternativeInnEs,
                vademecumDrugId = alt.alternativeDrugId,
                vademecumDosing = VademecumDosingPrefill(),
            )
        },
        manualComedications = manualComedications.map { med ->
            if (med.drugId != id) med else med.copy(drugId = alt.alternativeDrugId, rawName = alt.alternativeInnEs)
        },
    )
}
