package com.autamedica.android.presentation.doctors.certificates

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.data.repository.MemedMobileBridgeRepository
import com.autamedica.android.data.repository.MemedMobileLaunchSession
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.CreateCertificateRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.InCallDocumentPolicy
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.repository.MedicalCertificateRepository
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.presentation.common.UiErrorMapper
import com.autamedica.android.presentation.doctors.common.ClinicalErrorAction
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.PatientSelectorController
import com.autamedica.android.presentation.doctors.common.PatientSelectorUiState
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class CertificateStatusBucket(val filterKey: String) {
    VALID("validos"),
    DRAFT("borradores"),
    PENDING("pendientes"),
    CANCELLED("cancelados"),
}

internal fun classifyCertificateStatus(cert: MedicalCertificate): CertificateStatusBucket = when {
    cert.isActive -> CertificateStatusBucket.VALID
    cert.status.equals("cancelled", ignoreCase = true) -> CertificateStatusBucket.CANCELLED
    cert.status.equals("draft", ignoreCase = true) -> CertificateStatusBucket.DRAFT
    else -> CertificateStatusBucket.PENDING
}

data class DoctorCertificatesUiState(
    val isLoading: Boolean = false,
    val certificates: List<MedicalCertificate> = emptyList(),
    val filteredCertificates: List<MedicalCertificate> = emptyList(),
    val selectedStatusFilter: String = "todos", // todos, validos, borradores, pendientes, cancelados
    val searchQuery: String = "",
    val totalCount: Int = 0,
    val validCount: Int = 0,
    val draftCount: Int = 0,
    val pendingCount: Int = 0,
    val cancelledCount: Int = 0,

    // Formulario de emisión
    val patientId: String = "",
    val selectedPatient: PrescriptionPatientItem? = null,
    val isLoadingPatients: Boolean = false,
    val patientSelector: PatientSelectorUiState = PatientSelectorUiState(),
    val isRegisteringDni: Boolean = false,
    val dniLookupError: String? = null,
    val dniLookupErrorResId: Int? = null,
    val needsManualName: Boolean = false,
    val doctorEligibility: DoctorEligibility? = null,
    val isLoadingEligibility: Boolean = false,

    val certificateType: CertificateType = CertificateType.REPOSO_LABORAL,
    val daysOfRest: Int = 2,
    val restHours: Int = 0,
    val restPeriodUnit: String = "days",
    val todayDate: String = LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires")).format(DateTimeFormatter.ISO_LOCAL_DATE),
    val yesterdayDate: String = LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires")).minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE),
    val startDate: String = LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires")).format(DateTimeFormatter.ISO_LOCAL_DATE),
    val endDate: String? = InCallDocumentPolicy.inclusiveEndDate(
        LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires")),
        2,
    )?.format(DateTimeFormatter.ISO_LOCAL_DATE),
    val returnDate: String? = InCallDocumentPolicy.returnDate(
        LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires")),
        2,
    )?.format(DateTimeFormatter.ISO_LOCAL_DATE),
    val diagnosis: String = "",
    val diagnosisCode: String? = null,
    val hideDiagnosis: Boolean = false,
    val observations: String = "",

    val isSubmitting: Boolean = false,
    val isOpeningMemed: Boolean = false,
    val memedSession: MemedMobileLaunchSession? = null,
    val createdCertificate: MedicalCertificate? = null,
    val createError: String? = null,
    val createErrorRes: Int? = null,
    val createErrorArg: String? = null,
    val createErrorAction: ClinicalErrorAction = ClinicalErrorAction.NONE,
    val isDurationValidationError: Boolean = false,
    val durationError: String? = null,
    val durationErrorRes: Int? = null,
    val isStartDateValidationError: Boolean = false,
    val startDateError: String? = null,
    val startDateErrorRes: Int? = null,
    val isDiagnosisValidationError: Boolean = false,
    val userMessage: String? = null,
    val userMessageRes: Int? = null,
    val userMessageArg: String? = null,
)

@HiltViewModel
class DoctorCertificatesViewModel private constructor(
    private val certificateRepository: MedicalCertificateRepository,
    private val prescriptionRepository: PrescriptionRepository,
    private val memedMobileBridgeRepository: MemedMobileBridgeRepository?,
    @Suppress("UNUSED_PARAMETER") nullableMarker: Unit,
) : ViewModel() {

    @Inject
    constructor(
        certificateRepository: MedicalCertificateRepository,
        prescriptionRepository: PrescriptionRepository,
        memedMobileBridgeRepository: MemedMobileBridgeRepository,
    ) : this(certificateRepository, prescriptionRepository, memedMobileBridgeRepository, Unit)

    constructor(
        certificateRepository: MedicalCertificateRepository,
        prescriptionRepository: PrescriptionRepository,
    ) : this(certificateRepository, prescriptionRepository, null, Unit)

    private val _uiState = MutableStateFlow(DoctorCertificatesUiState())
    val uiState: StateFlow<DoctorCertificatesUiState> = _uiState.asStateFlow()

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
        loadCertificates()
        loadEligibility()
    }

    fun loadCertificates() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            certificateRepository.getDoctorCertificates()
                .onSuccess { list ->
                    val buckets = list.groupingBy(::classifyCertificateStatus).eachCount()
                    val total = list.size
                    val valid = buckets[CertificateStatusBucket.VALID] ?: 0
                    val draft = buckets[CertificateStatusBucket.DRAFT] ?: 0
                    val pending = buckets[CertificateStatusBucket.PENDING] ?: 0
                    val cancelled = buckets[CertificateStatusBucket.CANCELLED] ?: 0

                    _uiState.update { current ->
                        val filtered = applyFilterAndSearch(list, current.selectedStatusFilter, current.searchQuery)
                        current.copy(
                            isLoading = false,
                            certificates = list,
                            filteredCertificates = filtered,
                            totalCount = total,
                            validCount = valid,
                            draftCount = draft,
                            pendingCount = pending,
                            cancelledCount = cancelled,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            userMessage = null,
                            userMessageRes = R.string.cert_error_load_failed,
                            userMessageArg = UiErrorMapper.map(error, "No se pudieron cargar los certificados"),
                        )
                    }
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

    fun onSearchQueryChange(query: String) {
        _uiState.update { current ->
            val filtered = applyFilterAndSearch(current.certificates, current.selectedStatusFilter, query)
            current.copy(searchQuery = query, filteredCertificates = filtered)
        }
    }

    fun onSelectStatusFilter(filter: String) {
        _uiState.update { current ->
            val filtered = applyFilterAndSearch(current.certificates, filter, current.searchQuery)
            current.copy(selectedStatusFilter = filter, filteredCertificates = filtered)
        }
    }

    private var initializedForm: String? = null

    fun initCreateCertificate(patientId: String = "") {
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
        viewModelScope.launch {
            eligibilityJob?.join()
            val countryCode = _uiState.value.doctorEligibility?.countryCode
            val zoneId = when (countryCode) {
                "BR" -> ZoneId.of("America/Sao_Paulo")
                "AR" -> ZoneId.of("America/Argentina/Buenos_Aires")
                else -> ZoneId.systemDefault()
            }
            val today = LocalDate.now(zoneId)
            val todayStr = today.format(DateTimeFormatter.ISO_LOCAL_DATE)
            val yesterdayStr = today.minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE)
            val defaultEndStr = calculateInclusiveEndDate(todayStr, 2)
            val defaultReturnStr = calculateReturnDate(todayStr, 2)

            _uiState.update {
                it.copy(
                    patientId = patientId,
                    selectedPatient = null,
                    certificateType = CertificateType.REPOSO_LABORAL,
                    daysOfRest = 2,
                    restHours = 0,
                    restPeriodUnit = "days",
                    todayDate = todayStr,
                    yesterdayDate = yesterdayStr,
                    startDate = todayStr,
                    endDate = defaultEndStr,
                    returnDate = defaultReturnStr,
                    diagnosis = "",
                    diagnosisCode = null,
                    hideDiagnosis = countryCode == "BR",
                    observations = "",
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
                    createErrorAction = ClinicalErrorAction.NONE,
                    isDurationValidationError = false,
                    durationError = null,
                    durationErrorRes = null,
                    isStartDateValidationError = false,
                    startDateError = null,
                    startDateErrorRes = null,
                    isDiagnosisValidationError = false,
                    createdCertificate = null,
                    isLoadingPatients = hasPreselected,
                )
            }

            if (hasPreselected) {
                selectorController.resolvePreselectedPatient(
                    patientId = patientId,
                    onResolved = { preselected ->
                        _uiState.update {
                            it.copy(
                                isLoadingPatients = false,
                                patientId = preselected?.patientId ?: patientId,
                                selectedPatient = preselected,
                            )
                        }
                    },
                    onError = { error ->
                        _uiState.update {
                            it.copy(
                                isLoadingPatients = false,
                                createError = null,
                                createErrorRes = R.string.cert_error_load_patients,
                                createErrorArg = UiErrorMapper.map(error, "No se pudieron cargar los pacientes"),
                            )
                        }
                    },
                )
            }
        }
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

    fun onSelectPatient(patient: PrescriptionPatientItem) {
        selectorController.closeSelector()
        _uiState.update {
            it.copy(
                selectedPatient = patient,
                patientId = patient.patientId,
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
                createErrorAction = ClinicalErrorAction.NONE,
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
                        createError = null,
                        createErrorRes = null,
                        createErrorAction = ClinicalErrorAction.NONE,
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

    fun onSelectType(type: CertificateType) {
        _uiState.update { current ->
            val defaultDays = when (type) {
                CertificateType.REPOSO_LABORAL -> 2
                CertificateType.REPOSO_ESCOLAR -> 2
                CertificateType.APTITUD_FISICA -> 0
                CertificateType.CONSTANCIA_ATENCION -> 0
                CertificateType.TRATAMIENTO -> 30
                CertificateType.OTRO -> 1
            }
            val unit = if (defaultDays > 0) "days" else "none"
            val parsedStart = parseLocalDateOrNull(current.startDate)
            val calculatedEnd = if (unit == "days" && parsedStart != null) {
                InCallDocumentPolicy.inclusiveEndDate(parsedStart, defaultDays)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
            } else {
                null
            }
            val calculatedReturn = if (unit == "days" && parsedStart != null) {
                InCallDocumentPolicy.returnDate(parsedStart, defaultDays)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
            } else {
                null
            }
            val startDateInvalid = unit == "days" && parsedStart == null
            current.copy(
                certificateType = type,
                daysOfRest = defaultDays,
                restHours = 0,
                restPeriodUnit = unit,
                endDate = calculatedEnd,
                returnDate = calculatedReturn,
                isDurationValidationError = false,
                durationError = null,
                durationErrorRes = null,
                isStartDateValidationError = startDateInvalid,
                startDateError = if (startDateInvalid) INVALID_START_DATE_FALLBACK else null,
                startDateErrorRes = if (startDateInvalid) R.string.cert_error_invalid_start_date else null,
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
            )
        }
    }

    fun onRestPeriodUnitChange(unit: String) {
        require(unit in setOf("days", "hours", "none"))
        _uiState.update { current ->
            when (unit) {
                "none" -> current.copy(
                    restPeriodUnit = "none",
                    daysOfRest = 0,
                    restHours = 0,
                    endDate = null,
                    returnDate = null,
                    isDurationValidationError = false,
                    durationError = null,
                    durationErrorRes = null,
                    isStartDateValidationError = false,
                    startDateError = null,
                    startDateErrorRes = null,
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
                )
                "days" -> {
                    val days = current.daysOfRest.takeIf { it in 1..365 } ?: 0
                    val parsedStart = parseLocalDateOrNull(current.startDate)
                    val missingDuration = days == 0
                    val invalidStart = !missingDuration && parsedStart == null
                    current.copy(
                        restPeriodUnit = "days",
                        daysOfRest = days,
                        restHours = 0,
                        endDate = if (days > 0 && parsedStart != null) {
                            InCallDocumentPolicy.inclusiveEndDate(parsedStart, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
                        } else {
                            null
                        },
                        returnDate = if (days > 0 && parsedStart != null) {
                            InCallDocumentPolicy.returnDate(parsedStart, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
                        } else {
                            null
                        },
                        isDurationValidationError = missingDuration,
                        durationError = if (missingDuration) SELECT_REST_DAYS_FALLBACK else null,
                        durationErrorRes = if (missingDuration) R.string.cert_error_select_rest_days else null,
                        isStartDateValidationError = invalidStart,
                        startDateError = if (invalidStart) INVALID_START_DATE_FALLBACK else null,
                        startDateErrorRes = if (invalidStart) R.string.cert_error_invalid_start_date else null,
                        createError = null,
                        createErrorRes = null,
                        createErrorArg = null,
                    )
                }
                else -> {
                    val hours = current.restHours.takeIf { it in 1..8760 } ?: 0
                    val missingDuration = hours == 0
                    current.copy(
                        restPeriodUnit = "hours",
                        daysOfRest = 0,
                        restHours = hours,
                        endDate = null,
                        returnDate = null,
                        isDurationValidationError = missingDuration,
                        durationError = if (missingDuration) SELECT_REST_HOURS_FALLBACK else null,
                        durationErrorRes = if (missingDuration) R.string.cert_error_select_rest_hours else null,
                        createError = null,
                        createErrorRes = null,
                        createErrorArg = null,
                    )
                }
            }
        }
    }

    fun onDaysOfRestChange(days: Int) {
        _uiState.update { current ->
            if (days !in 1..365) {
                val errorRes = if (days <= 0) {
                    R.string.cert_error_select_rest_days
                } else {
                    R.string.cert_error_days_out_of_range
                }
                val errorText = if (days <= 0) {
                    SELECT_REST_DAYS_FALLBACK
                } else {
                    DAYS_OUT_OF_RANGE_FALLBACK
                }
                return@update current.copy(
                    daysOfRest = 0,
                    restHours = 0,
                    restPeriodUnit = "days",
                    endDate = null,
                    returnDate = null,
                    isDurationValidationError = true,
                    durationError = errorText,
                    durationErrorRes = errorRes,
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
                )
            }
            val parsedStart = parseLocalDateOrNull(current.startDate)
            val invalidStart = parsedStart == null
            current.copy(
                daysOfRest = days,
                restHours = 0,
                restPeriodUnit = "days",
                endDate = parsedStart?.let {
                    InCallDocumentPolicy.inclusiveEndDate(it, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
                },
                returnDate = parsedStart?.let {
                    InCallDocumentPolicy.returnDate(it, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
                },
                isDurationValidationError = false,
                durationError = null,
                durationErrorRes = null,
                isStartDateValidationError = invalidStart,
                startDateError = if (invalidStart) INVALID_START_DATE_FALLBACK else null,
                startDateErrorRes = if (invalidStart) R.string.cert_error_invalid_start_date else null,
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
            )
        }
    }

    fun onRestHoursChange(hours: Int) {
        _uiState.update { current ->
            if (hours !in 1..8760) {
                val errorRes = if (hours <= 0) {
                    R.string.cert_error_select_rest_hours
                } else {
                    R.string.cert_error_hours_out_of_range
                }
                val errorText = if (hours <= 0) {
                    SELECT_REST_HOURS_FALLBACK
                } else {
                    HOURS_OUT_OF_RANGE_FALLBACK
                }
                return@update current.copy(
                    daysOfRest = 0,
                    restHours = 0,
                    restPeriodUnit = "hours",
                    endDate = null,
                    returnDate = null,
                    isDurationValidationError = true,
                    durationError = errorText,
                    durationErrorRes = errorRes,
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
                )
            }
            current.copy(
                daysOfRest = 0,
                restHours = hours,
                restPeriodUnit = "hours",
                endDate = null,
                returnDate = null,
                isDurationValidationError = false,
                durationError = null,
                durationErrorRes = null,
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
            )
        }
    }

    fun onStartDateChange(date: String) {
        _uiState.update { current ->
            val parsedStart = parseLocalDateOrNull(date)
            if (parsedStart == null) {
                return@update current.copy(
                    startDate = date,
                    endDate = null,
                    returnDate = null,
                    isStartDateValidationError = true,
                    startDateError = INVALID_START_DATE_FALLBACK,
                    startDateErrorRes = R.string.cert_error_invalid_start_date,
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
                )
            }
            val normalizedDate = parsedStart.format(DateTimeFormatter.ISO_LOCAL_DATE)
            val missingDays = current.restPeriodUnit == "days" && current.daysOfRest !in 1..365
            val missingHours = current.restPeriodUnit == "hours" && current.restHours !in 1..8760
            val calculatedEnd = if (current.restPeriodUnit == "days" && current.daysOfRest in 1..365) {
                InCallDocumentPolicy.inclusiveEndDate(parsedStart, current.daysOfRest)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
            } else {
                null
            }
            val calculatedReturn = if (current.restPeriodUnit == "days" && current.daysOfRest in 1..365) {
                InCallDocumentPolicy.returnDate(parsedStart, current.daysOfRest)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
            } else {
                null
            }
            current.copy(
                startDate = normalizedDate,
                endDate = calculatedEnd,
                returnDate = calculatedReturn,
                isStartDateValidationError = false,
                startDateError = null,
                startDateErrorRes = null,
                isDurationValidationError = missingDays || missingHours,
                durationError = when {
                    missingDays -> SELECT_REST_DAYS_FALLBACK
                    missingHours -> SELECT_REST_HOURS_FALLBACK
                    else -> null
                },
                durationErrorRes = when {
                    missingDays -> R.string.cert_error_select_rest_days
                    missingHours -> R.string.cert_error_select_rest_hours
                    else -> null
                },
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
            )
        }
    }

    fun onDiagnosisChange(diagnosis: String, code: String? = null) {
        _uiState.update {
            it.copy(
                diagnosis = diagnosis,
                diagnosisCode = code?.trim()?.takeIf { value -> value.isNotEmpty() } ?: it.diagnosisCode,
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
                isDiagnosisValidationError = false,
            )
        }
    }

    fun onDiagnosisCodeChange(code: String) {
        _uiState.update {
            it.copy(
                diagnosisCode = code.trim().take(8).takeIf { value -> value.isNotEmpty() },
                createError = null,
                createErrorRes = null,
                createErrorArg = null,
                isDiagnosisValidationError = false,
            )
        }
    }

    fun onToggleHideDiagnosis(hide: Boolean) {
        _uiState.update { it.copy(hideDiagnosis = hide) }
    }

    fun onObservationsChange(observations: String) {
        _uiState.update { it.copy(observations = observations) }
    }

    fun onSubmitCertificate() {
        val state = _uiState.value

        val jurisdictionState = com.autamedica.android.domain.model.resolveClinicalJurisdictionState(
            eligibility = state.doctorEligibility,
            isLoadingEligibility = state.isLoadingEligibility,
        )
        if (jurisdictionState != com.autamedica.android.domain.model.ClinicalJurisdictionResolution.AR) {
            _uiState.update {
                it.copy(
                    createError = "Debés verificar tu habilitación médica y jurisdicción antes de emitir.",
                    createErrorRes = R.string.doctor_eligibility_required_before_issue,
                    createErrorArg = null,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        val patient = state.selectedPatient
        if (patient == null || state.patientId.isBlank()) {
            _uiState.update {
                it.copy(
                    createError = "Seleccione un paciente de la lista",
                    createErrorRes = R.string.cert_error_select_patient,
                    createErrorArg = null,
                    createErrorAction = ClinicalErrorAction.REVIEW_PATIENT,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        val parsedStartDate = parseLocalDateOrNull(state.startDate)
        if (parsedStartDate == null) {
            _uiState.update {
                it.copy(
                    createError = INVALID_START_DATE_FALLBACK,
                    createErrorRes = R.string.cert_error_invalid_start_date,
                    createErrorArg = null,
                    isStartDateValidationError = true,
                    startDateError = INVALID_START_DATE_FALLBACK,
                    startDateErrorRes = R.string.cert_error_invalid_start_date,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        if (state.restPeriodUnit == "days" && state.daysOfRest !in 1..365) {
            val errorRes = if (state.daysOfRest <= 0) {
                R.string.cert_error_select_rest_days
            } else {
                R.string.cert_error_days_out_of_range
            }
            val errorText = if (state.daysOfRest <= 0) {
                SELECT_REST_DAYS_FALLBACK
            } else {
                DAYS_OUT_OF_RANGE_FALLBACK
            }
            _uiState.update {
                it.copy(
                    createError = errorText,
                    createErrorRes = errorRes,
                    createErrorArg = null,
                    isDurationValidationError = true,
                    durationError = errorText,
                    durationErrorRes = errorRes,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        if (state.restPeriodUnit == "hours" && state.restHours !in 1..8760) {
            val errorRes = if (state.restHours <= 0) {
                R.string.cert_error_select_rest_hours
            } else {
                R.string.cert_error_hours_out_of_range
            }
            val errorText = if (state.restHours <= 0) {
                SELECT_REST_HOURS_FALLBACK
            } else {
                HOURS_OUT_OF_RANGE_FALLBACK
            }
            _uiState.update {
                it.copy(
                    createError = errorText,
                    createErrorRes = errorRes,
                    createErrorArg = null,
                    isDurationValidationError = true,
                    durationError = errorText,
                    durationErrorRes = errorRes,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        if (state.diagnosis.trim().isBlank()) {
            _uiState.update {
                it.copy(
                    createError = "Ingrese un diagnóstico o motivo clínico de la certificación",
                    createErrorRes = R.string.cert_error_enter_diagnosis,
                    createErrorArg = null,
                    isDurationValidationError = false,
                    isStartDateValidationError = false,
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
                    createError = eligibility?.reason ?: "El profesional no cumple los requisitos para emitir certificados",
                    createErrorRes = eligibility?.reasonResId
                        ?: if (eligibility?.reason == null) R.string.cert_error_not_eligible else null,
                    createErrorArg = null,
                    isDiagnosisValidationError = false,
                )
            }
            return
        }

        val normalizedStartDate = parsedStartDate.format(DateTimeFormatter.ISO_LOCAL_DATE)
        val effectiveDays = if (state.restPeriodUnit == "days") state.daysOfRest else 0
        val effectiveHours = if (state.restPeriodUnit == "hours") state.restHours else 0
        val canonicalEndDate = if (effectiveDays > 0) {
            InCallDocumentPolicy.inclusiveEndDate(parsedStartDate, effectiveDays)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
        } else {
            null
        }
        val canonicalReturnDate = if (effectiveDays > 0) {
            InCallDocumentPolicy.returnDate(parsedStartDate, effectiveDays)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
        } else {
            null
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubmitting = true,
                    startDate = normalizedStartDate,
                    endDate = canonicalEndDate,
                    returnDate = canonicalReturnDate,
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
                    isDurationValidationError = false,
                    durationError = null,
                    durationErrorRes = null,
                    isStartDateValidationError = false,
                    startDateError = null,
                    startDateErrorRes = null,
                    isDiagnosisValidationError = false,
                )
            }

            val countryCode = state.doctorEligibility?.countryCode.orEmpty()
            val request = CreateCertificateRequest(
                patientId = state.patientId,
                certificateType = state.certificateType,
                daysOfRest = effectiveDays,
                restHours = effectiveHours,
                startDate = normalizedStartDate,
                endDate = canonicalEndDate,
                diagnosis = state.diagnosis.trim(),
                hideDiagnosis = state.hideDiagnosis || countryCode == "BR",
                observations = state.observations.trim().ifEmpty { null },
                countryCode = countryCode,
                cid10Code = state.diagnosisCode?.trim()?.takeIf { it.isNotEmpty() },
            )

            certificateRepository.createCertificate(request)
                .onSuccess { certificate ->
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            createdCertificate = certificate,
                            userMessage = if (certificate.isActive) {
                                "Certificado emitido y firmado: ${certificate.cuir}"
                            } else {
                                "Borrador de certificado guardado, pendiente de firma: ${certificate.cuir}"
                            },
                            userMessageRes = if (certificate.isActive) {
                                R.string.cert_success_signed_cuir
                            } else {
                                R.string.cert_success_issued_cuir
                            },
                            userMessageArg = certificate.cuir,
                        )
                    }
                    loadCertificates()
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            createError = null,
                            createErrorRes = R.string.cert_error_issue_failed,
                            createErrorArg = UiErrorMapper.map(error, "No se pudo emitir el certificado"),
                        )
                    }
                }
        }
    }

    fun openCertificatePdf(
        certificate: MedicalCertificate,
        onReady: (String) -> Unit,
        onFailure: () -> Unit,
    ) {
        viewModelScope.launch {
            certificateRepository.getCertificatePdfDownloadUrl(certificate)
                .onSuccess(onReady)
                .onFailure { error ->
                    com.autamedica.android.logging.SecureLog.error(
                        "[Certificates] Authenticated doctor PDF download URL unavailable",
                        error,
                    )
                    onFailure()
                }
        }
    }

    fun openMemedForBrazilCertificate() {
        if (!canIssue() || _uiState.value.doctorEligibility?.countryCode != "BR") return
        val patientId = _uiState.value.selectedPatient?.patientId ?: _uiState.value.patientId
        if (patientId.isBlank()) {
            _uiState.update {
                it.copy(
                    createError = "Seleccione un paciente antes de abrir el emisor digital",
                    createErrorRes = R.string.cert_create_memed_select_patient,
                    createErrorArg = null,
                    createErrorAction = ClinicalErrorAction.REVIEW_PATIENT,
                )
            }
            return
        }
        val bridge = memedMobileBridgeRepository ?: return
        if (_uiState.value.isOpeningMemed) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isOpeningMemed = true,
                    createError = null,
                    createErrorRes = null,
                    createErrorArg = null,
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
                    _uiState.update {
                        it.copy(
                            isOpeningMemed = false,
                            createError = UiErrorMapper.map(error, "No se pudo abrir el emisor digital ICP-Brasil"),
                            createErrorRes = null,
                            createErrorArg = null,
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
        loadCertificates()
    }

    fun clearCreatedCertificate() {
        _uiState.update { it.copy(createdCertificate = null) }
    }

    fun clearUserMessage() {
        _uiState.update {
            it.copy(
                userMessage = null,
                userMessageRes = null,
                userMessageArg = null,
            )
        }
    }

    private fun parseLocalDateOrNull(dateStr: String): LocalDate? =
        dateStr.trim().takeIf { it.isNotEmpty() }?.let { clean ->
            runCatching { LocalDate.parse(clean, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
        }

    private fun calculateInclusiveEndDate(startDateStr: String, days: Int): String? {
        if (days !in 1..365) return null
        val start = parseLocalDateOrNull(startDateStr) ?: return null
        return InCallDocumentPolicy.inclusiveEndDate(start, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
    }

    private fun calculateReturnDate(startDateStr: String, days: Int): String? {
        if (days !in 1..365) return null
        val start = parseLocalDateOrNull(startDateStr) ?: return null
        return InCallDocumentPolicy.returnDate(start, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE)
    }

    private companion object {
        const val SELECT_REST_DAYS_FALLBACK = "Elegí la duración del reposo en días antes de emitir."
        const val SELECT_REST_HOURS_FALLBACK = "Elegí la duración del reposo en horas antes de emitir."
        const val DAYS_OUT_OF_RANGE_FALLBACK = "La duración del reposo debe estar entre 1 y 365 días."
        const val HOURS_OUT_OF_RANGE_FALLBACK = "La duración del reposo debe estar entre 1 y 8760 horas."
        const val INVALID_START_DATE_FALLBACK = "Elegí una fecha de inicio válida (Hoy o Ayer)."
    }

    private fun applyFilterAndSearch(
        list: List<MedicalCertificate>,
        statusFilter: String,
        searchQuery: String,
    ): List<MedicalCertificate> {
        return list.filter { cert ->
            val matchesFilter = when (statusFilter) {
                "validos" -> classifyCertificateStatus(cert) == CertificateStatusBucket.VALID
                "borradores" -> classifyCertificateStatus(cert) == CertificateStatusBucket.DRAFT
                "pendientes" -> classifyCertificateStatus(cert) == CertificateStatusBucket.PENDING
                "cancelados" -> classifyCertificateStatus(cert) == CertificateStatusBucket.CANCELLED
                else -> true
            }

            val query = searchQuery.trim().lowercase()
            val matchesSearch = if (query.isEmpty()) {
                true
            } else {
                cert.cuir.lowercase().contains(query) ||
                    (cert.patientName?.lowercase()?.contains(query) == true) ||
                    (cert.patientDni?.lowercase()?.contains(query) == true) ||
                    (cert.diagnosis?.lowercase()?.contains(query) == true) ||
                    cert.certificateType.displayName.lowercase().contains(query)
            }

            matchesFilter && matchesSearch
        }
    }
}
