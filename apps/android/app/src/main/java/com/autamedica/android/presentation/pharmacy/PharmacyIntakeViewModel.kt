package com.autamedica.android.presentation.pharmacy

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.CareMarket
import com.autamedica.android.domain.model.DEFAULT_DISPATCH_AVG_CONSULT_MINUTES
import com.autamedica.android.domain.model.PatientDocumentKind
import com.autamedica.android.domain.model.PatientIdentityDocument
import com.autamedica.android.domain.model.PharmacyConsultationStatus
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PharmacyQueueStatus
import com.autamedica.android.domain.model.dispatchRequestRequiresPayment
import com.autamedica.android.domain.model.shouldRecoverCompletedDispatchRequest
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.PharmacyEncounterDocument
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.presentation.payments.BricksPaymentContext
import com.autamedica.android.presentation.payments.BricksPaymentPolicy
import com.autamedica.android.presentation.payments.BricksPaymentSession
import java.time.Instant
import java.time.Duration
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class PharmacyIntakeUiState(
    val pharmacyId: String = "",
    val referralCode: String = "",
    val activeReferralPartnerId: String? = null,
    val paymentStatus: String = "not_started",
    val isPaymentLoading: Boolean = false,
    val paymentCheckoutUrl: String? = null,
    val activeBricksPayment: BricksPaymentSession? = null,
    val paymentError: String? = null,
    val fundedByCredit: Boolean = false,
    val walletAppliedMinor: Long = 0L,
    val externalAmountMinor: Long? = null,
    val walletReleased: Boolean = false,
    val pharmacyName: String = "Farmacia de Turno",
    val patientName: String = "",
    val patientPhone: String = "",
    val patientDni: String = "",
    val hasAcceptedLgpdConsent: Boolean = false,
    val careCountry: String? = null,
    val careCountryPersisted: Boolean = false,
    val isPersistingCareCountry: Boolean = false,
    val pendingSubmitAfterCountryPersistence: Boolean = false,
    val currency: String? = null,
    val priceMinor: Int? = null,
    val selectedReasonChip: String? = null,
    val reasonText: String = "",
    val isAuthenticated: Boolean = false,
    val isLoadingProfile: Boolean = true,
    val isRestoringRequest: Boolean = true,
    val isSubmitting: Boolean = false,
    val error: String? = null,
    // Normal queue outcomes are informational, not validation/network errors.
    val statusNotice: String? = null,
    val activeRequestId: String? = null,
    val searchStartedAt: Instant? = null,
    val waitingSeconds: Int = 0,
    val status: PharmacyConsultationStatus? = null,
    val documents: List<PharmacyEncounterDocument> = emptyList(),
    val isLoadingDocuments: Boolean = false,
    val documentsError: String? = null,
    val queuePosition: Int = 0,
    val queueRequestsAhead: Int = 0,
    val queuePositionBasis: String? = null,
    val queuePresentDoctorsCount: Int? = null,
    val queueAttendingDoctorsCount: Int? = null,
    val queueFreeDoctorsCount: Int? = null,
    val queueAssumedAvgMinutes: Int = DEFAULT_DISPATCH_AVG_CONSULT_MINUTES,
    val estimatedMinutes: Int = 0,
    val queueEstimateBasis: String? = null,
    val isQueueStatusUnavailable: Boolean = false,
    val assignedDoctorName: String? = null,
    val assignedDoctorSpecialty: String? = null,
    val roomId: String? = null,
    val readyToJoinCall: Boolean = false,
    val hasJoinedCall: Boolean = false,
    val activeDoctors: List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo> = emptyList(),
    // Count of clinically approved, on-duty doctors eligible for dispatch in this care country.
    // Null means unavailable/unknown, not zero; this is not a count of every signed-in doctor.
    val availableDoctorsInMarket: Int? = null,
) {
    val canCancelRequest: Boolean
        get() = activeRequestId != null &&
            status in setOf(PharmacyConsultationStatus.PENDING, PharmacyConsultationStatus.EXPIRED) &&
            waitingSeconds >= 15 * 60 &&
            (!requiresDispatchPayment || paymentStatus == "approved")

    /**
     * An expired paid-tier request with no confirmed or pending payment cannot
     * start checkout and cannot be cancelled under the 15-minute paid-queue
     * contract. Expose a clean reset path so the patient is never deadlocked.
     */
    val isExpiredWithoutConfirmedPayment: Boolean
        get() = activeRequestId != null &&
            status == PharmacyConsultationStatus.EXPIRED &&
            requiresDispatchPayment &&
            paymentStatus !in setOf("approved", "pending", "unknown")

    val canStartNewConsultation: Boolean
        get() = status == PharmacyConsultationStatus.COMPLETED || isExpiredWithoutConfirmedPayment ||
            (status == PharmacyConsultationStatus.EXPIRED && !requiresDispatchPayment && !fundedByCredit)

    /** The live queue radar only exists while the request is actually waiting. */
    val showsQueueRadar: Boolean
        get() = activeRequestId != null && !readyToJoinCall && status in setOf(
            PharmacyConsultationStatus.PENDING,
            PharmacyConsultationStatus.ASSIGNED,
            PharmacyConsultationStatus.IN_CALL,
        )

    val isTerminalRequest: Boolean
        get() = status in setOf(
            PharmacyConsultationStatus.EXPIRED,
            PharmacyConsultationStatus.COMPLETED,
            PharmacyConsultationStatus.CANCELLED,
        )

    /** The signed backend resolves partner provenance; recovery must not bypass payment. */
    val requiresDispatchPayment: Boolean
        get() = !fundedByCredit && careCountry in setOf("AR", "BR") &&
            ((priceMinor != null && priceMinor > 0 && currency in setOf("ARS", "BRL")) ||
                referralCode == "JORDAN" || activeReferralPartnerId != null)

    // Backward-compatible alias for existing call sites and tests.
    val requiresBrazilianPayment: Boolean
        get() = requiresDispatchPayment

    val effectiveReason: String
        get() = when {
            reasonText.isNotBlank() && selectedReasonChip != null && !reasonText.contains(selectedReasonChip) ->
                "$selectedReasonChip - $reasonText"
            reasonText.isNotBlank() -> reasonText
            selectedReasonChip != null -> selectedReasonChip
            else -> ""
        }

    val isFormValid: Boolean
        get() = patientName.trim().isNotBlank() &&
            patientPhone.trim().length >= 6 &&
            careCountry in setOf("AR", "BR") &&
            // The document is the person's own (DNI or CPF) and valid in both countries.
            PatientIdentityDocument.classify(patientDni) != null &&
            (careCountry != "BR" || hasAcceptedLgpdConsent) &&
            effectiveReason.trim().isNotBlank()

    val canSubmitRequest: Boolean
        get() = isFormValid && !isLoadingProfile && !isRestoringRequest &&
            !isSubmitting && !isPersistingCareCountry
}

@HiltViewModel
class PharmacyIntakeViewModel @Inject constructor(
    private val savedStateHandle: SavedStateHandle,
    private val authRepository: AuthRepository,
    private val profileRepository: ProfileRepository,
    private val pharmacyDispatchRepository: PharmacyDispatchRepository,
) : ViewModel() {

    private val pharmacyIdParam: String = savedStateHandle["pharmacyId"] ?: ""
    private val referralCodeParam: String = (savedStateHandle.get<String>("referralCode") ?: "")
        .trim().uppercase(java.util.Locale.ROOT)
        .takeIf { it.matches(Regex("^[A-Z0-9_-]{3,32}$")) } ?: ""
    private val careCountryParam: String = (savedStateHandle.get<String>("careCountry") ?: "")
        .trim().uppercase(java.util.Locale.ROOT)
        .takeIf { it == "AR" || it == "BR" } ?: ""

    private val _uiState = MutableStateFlow(
        PharmacyIntakeUiState(
            pharmacyId = pharmacyIdParam,
            referralCode = referralCodeParam,
            careCountry = careCountryParam.takeIf(String::isNotBlank),
        )
    )
    val uiState: StateFlow<PharmacyIntakeUiState> = _uiState.asStateFlow()

    private var statusPollingJob: Job? = null
    private var documentsPollingJob: Job? = null
    private var observeActiveDoctorsJob: Job? = null
    private var marketCapacityJob: Job? = null
    private var queueStatusJob: Job? = null

    private fun refreshQueueStatus(requestId: String) {
        queueStatusJob?.cancel()
        queueStatusJob = viewModelScope.launch {
            pharmacyDispatchRepository.getPatientQueueStatus(requestId)
                .onSuccess { queueStatus ->
                    _uiState.update { state ->
                        if (state.activeRequestId != requestId) state
                        else applyQueueStatus(
                            state = state,
                            incoming = queueStatus,
                            nextStatus = state.status,
                            markUnavailableWhenMissing = true,
                        )
                    }
                }
                .onFailure {
                    _uiState.update { state ->
                        if (state.activeRequestId != requestId) state
                        else applyQueueStatus(
                            state = state,
                            incoming = null,
                            nextStatus = state.status,
                            markUnavailableWhenMissing = true,
                        )
                    }
                }
        }
    }

    private fun applyQueueStatus(
        state: PharmacyIntakeUiState,
        incoming: PharmacyQueueStatus?,
        nextStatus: PharmacyConsultationStatus?,
        markUnavailableWhenMissing: Boolean,
    ): PharmacyIntakeUiState {
        val isWaitingStatus = nextStatus in setOf(
            PharmacyConsultationStatus.PENDING,
            PharmacyConsultationStatus.ASSIGNED,
        )
        if (!isWaitingStatus) {
            return state.copy(
                queuePosition = 0,
                queueRequestsAhead = 0,
                queuePositionBasis = null,
                queuePresentDoctorsCount = null,
                queueAttendingDoctorsCount = null,
                queueFreeDoctorsCount = null,
                queueAssumedAvgMinutes = DEFAULT_DISPATCH_AVG_CONSULT_MINUTES,
                estimatedMinutes = 0,
                queueEstimateBasis = null,
                isQueueStatusUnavailable = false,
            )
        }
        if (incoming != null && incoming.queuePosition > 0) {
            return state.copy(
                queuePosition = incoming.queuePosition,
                queueRequestsAhead = incoming.requestsAhead,
                queuePositionBasis = incoming.positionBasis,
                queuePresentDoctorsCount = incoming.presentDoctorsCount,
                queueAttendingDoctorsCount = incoming.attendingDoctorsCount,
                queueFreeDoctorsCount = incoming.freeDoctorsCount,
                queueAssumedAvgMinutes = incoming.assumedAvgMinutes,
                estimatedMinutes = incoming.estimatedMinutes,
                queueEstimateBasis = incoming.estimateBasis,
                isQueueStatusUnavailable = false,
            )
        }
        // Preserve the last confirmed server values across transient poll gaps.
        return if (state.queuePosition > 0) {
            state
        } else {
            state.copy(isQueueStatusUnavailable = markUnavailableWhenMissing)
        }
    }

    private fun clearQueueFields(state: PharmacyIntakeUiState): PharmacyIntakeUiState =
        state.copy(
            queuePosition = 0,
            queueRequestsAhead = 0,
            queuePositionBasis = null,
            queuePresentDoctorsCount = null,
            queueAttendingDoctorsCount = null,
            queueFreeDoctorsCount = null,
            queueAssumedAvgMinutes = DEFAULT_DISPATCH_AVG_CONSULT_MINUTES,
            estimatedMinutes = 0,
            queueEstimateBasis = null,
            isQueueStatusUnavailable = false,
        )

    private fun refreshCountryDoctorCount(country: String?) {
        if (country !in setOf("AR", "BR")) return
        marketCapacityJob?.cancel()
        marketCapacityJob = viewModelScope.launch {
            pharmacyDispatchRepository.getCountryOnDutyCapacity(requireNotNull(country))
                .onSuccess { count ->
                    _uiState.update { state ->
                        if (state.careCountry == country) {
                            state.copy(availableDoctorsInMarket = count.coerceAtLeast(0))
                        } else state
                    }
                }
                .onFailure {
                    _uiState.update { state ->
                        if (state.careCountry == country) state.copy(availableDoctorsInMarket = null)
                        else state
                    }
                }
        }
    }

    val reasonChips: List<String> = listOf(
        "Renovación de Receta",
        "Presión / Hipertensión",
        "Gripe / Fiebre",
        "Alergia",
        "Dolor Muscular"
    )

    init {
        loadUserProfile()
        observeActiveDoctors()
    }

    fun observeActiveDoctors() {
        observeActiveDoctorsJob?.cancel()
        observeActiveDoctorsJob = viewModelScope.launch {
            pharmacyDispatchRepository.observeActiveOnDutyDoctors().collect { docs ->
                _uiState.update { it.copy(activeDoctors = docs.ifEmpty { emptyList() }) }
            }
        }
    }

    fun loadActiveDoctors() {
        observeActiveDoctors()
    }

    private fun persistSelectedCareCountry(country: String) {
        if (country !in setOf("AR", "BR")) return
        _uiState.update {
            it.copy(
                isPersistingCareCountry = true,
                careCountryPersisted = false,
                error = null,
            )
        }
        viewModelScope.launch {
            var submitAfterPersistence = false
            profileRepository.persistCareCountry(country)
                .onSuccess { confirmedCountry ->
                    _uiState.update { state ->
                        if (state.careCountry != country || confirmedCountry != country) {
                            state.copy(
                                isPersistingCareCountry = false,
                                careCountryPersisted = false,
                                pendingSubmitAfterCountryPersistence = false,
                                error = "pharmacy_flow_error_country_persist",
                            )
                        } else {
                            submitAfterPersistence = state.pendingSubmitAfterCountryPersistence
                            state.copy(
                                isPersistingCareCountry = false,
                                careCountryPersisted = true,
                                pendingSubmitAfterCountryPersistence = false,
                                error = null,
                            )
                        }
                    }
                    if (submitAfterPersistence) submitRequest()
                }
                .onFailure { error ->
                    SecureLog.error("[PharmacyIntakeVM] Failed persisting patient care country", error)
                    _uiState.update {
                        it.copy(
                            isPersistingCareCountry = false,
                            careCountryPersisted = false,
                            pendingSubmitAfterCountryPersistence = false,
                            error = classifyCareCountryPersistenceFailure(error),
                        )
                    }
                }
        }
    }

    fun loadUserProfile() {
        viewModelScope.launch {
            _uiState.update { it.copy(isRestoringRequest = true) }
            _uiState.update { it.copy(isLoadingProfile = true, error = null) }
            runCatching {
                val currentUser = authRepository.getCurrentUser()
                val profile = profileRepository.getProfile().getOrNull()
                val snapshot = profileRepository.getPatientProfileSnapshot().getOrNull()

                if (currentUser != null) {
                    val rawDisplayName = profile?.displayName?.takeIf { it.isNotBlank() }
                        ?: currentUser.displayName
                    val cleanDisplayName = when {
                        rawDisplayName.contains("@") -> com.autamedica.android.domain.model.formatCleanNameFromEmail(rawDisplayName)
                        rawDisplayName.isNotBlank() -> com.autamedica.android.domain.model.formatCleanName(rawDisplayName)
                        else -> ""
                    }
                    val phone = profile?.phone?.takeIf { it.isNotBlank() }
                        ?: currentUser.phone.orEmpty()
                    val careCountryResult = profileRepository.getCareCountry()
                    val persistedCareCountry = careCountryResult
                        .onFailure {
                            SecureLog.warn("[PharmacyIntakeVM] Active patient care_country query failed; falling back to snapshot")
                        }
                        .getOrNull()
                        ?.takeIf { it == "AR" || it == "BR" }
                        ?: snapshot?.careCountry?.takeIf { it == "AR" || it == "BR" }
                    val resolvedCareCountry = persistedCareCountry
                        ?: careCountryParam.takeIf(String::isNotBlank)
                        ?: if (referralCodeParam == "JORDAN") "BR" else null
                    // The stored document is the person's own, whichever country attends them.
                    val initialDocument = snapshot?.dni?.takeIf { it.isNotBlank() } ?: snapshot?.cpf.orEmpty()

                    _uiState.update { state ->
                        val currentName = state.patientName
                        val resolvedPatientName = when {
                            currentName.isBlank() -> cleanDisplayName
                            currentName.contains("@") -> com.autamedica.android.domain.model.formatCleanNameFromEmail(currentName)
                            else -> currentName
                        }
                        state.copy(
                            isAuthenticated = true,
                            patientName = resolvedPatientName,
                            patientPhone = if (state.patientPhone.isBlank()) phone else state.patientPhone,
                            patientDni = if (state.patientDni.isBlank()) initialDocument else state.patientDni,
                            // A patient's saved clinical jurisdiction wins over the QR market.
                            // The QR market is the guest fallback; Jordan's legacy QR defaults to BR.
                            careCountry = persistedCareCountry ?: resolvedCareCountry ?: state.careCountry,
                            careCountryPersisted = persistedCareCountry != null,
                            isLoadingProfile = false,
                        )
                    }
                    if (persistedCareCountry == null && resolvedCareCountry != null) {
                        persistSelectedCareCountry(resolvedCareCountry)
                    }
                } else {
                    _uiState.update { state ->
                        state.copy(
                            isAuthenticated = false,
                            isLoadingProfile = false,
                            careCountry = state.careCountry
                                ?: careCountryParam.takeIf(String::isNotBlank)
                                ?: if (referralCodeParam == "JORDAN") "BR" else null,
                            careCountryPersisted = false,
                        )
                    }
                }
            }.onFailure { e ->
                SecureLog.error("[PharmacyIntakeVM] Failed loading user profile", e)
                _uiState.update { it.copy(isLoadingProfile = false) }
            }

            // The active queue lives on the server, not in a transient Compose
            // screen. Recover the same country/request after app restart.
            // Both logged-in patients and guests with an encrypted device
            // recovery credential restore the SAME request after app restart.
            if (_uiState.value.activeRequestId == null) {
                val recovered = pharmacyDispatchRepository.getActivePatientDispatchRequest()
                recovered.onFailure { error ->
                    SecureLog.warn("[PharmacyIntakeVM] Queue recovery unavailable: ${error.message}")
                }
                val request = recovered.getOrNull()
                if (request != null && _uiState.value.activeRequestId == null &&
                    request.matchesMarket(_uiState.value.careCountry)) {
                    val completedOutsideWindow = request.status == "completed" &&
                        !shouldRecoverCompletedDispatchRequest(request)
                    // An expired request only stays on screen when a payment is
                    // confirmed/pending (anti double-checkout) or its payment
                    // state is still unknown. Expired without payment is a
                    // finished request: prefill the form, never resurrect it
                    // as an active queue entry.
                    var recoveredPaymentStatus: String? = null
                    var resurrectExpired = true
                    if (request.status == "expired") {
                        when {
                            request.fundedByCredit -> recoveredPaymentStatus = "approved"
                            !dispatchRequestRequiresPayment(request, referralCodeParam) ->
                                resurrectExpired = false
                            else -> {
                                val payment = pharmacyDispatchRepository
                                    .getDispatchPaymentStatus(request.id).getOrNull()
                                recoveredPaymentStatus = when {
                                    payment == null -> "unknown"
                                    payment.fundedByCredit -> "approved"
                                    else -> payment.status
                                }
                                resurrectExpired = recoveredPaymentStatus in
                                    setOf("approved", "pending", "unknown")
                            }
                        }
                    }
                    if (completedOutsideWindow || !resurrectExpired) {
                        _uiState.update {
                            it.copy(
                                patientName = request.patientName ?: it.patientName,
                                patientDni = request.patientDni.ifBlank { it.patientDni },
                                patientPhone = request.patientPhone.ifBlank { it.patientPhone },
                                reasonText = request.symptomSummary ?: it.reasonText,
                                careCountry = request.careCountry ?: it.careCountry,
                                statusNotice = if (request.status == "expired") {
                                    "pharmacy_flow_notice_expired"
                                } else {
                                    null
                                },
                                error = null,
                            )
                        }
                    } else {
                        _uiState.update {
                            val nextStatus = mapDispatchStatus(request.status)
                            applyQueueStatus(
                                state = it.copy(
                                    activeRequestId = request.id,
                                    searchStartedAt = parseSearchStartedAt(request),
                                    waitingSeconds = elapsedSearchSeconds(parseSearchStartedAt(request)),
                                    careCountry = request.careCountry ?: it.careCountry,
                                    currency = request.currency,
                                    priceMinor = request.priceMinor,
                                    activeReferralPartnerId = request.referralPartnerId,
                                    fundedByCredit = request.fundedByCredit,
                                    paymentStatus = recoveredPaymentStatus
                                        ?: if (request.fundedByCredit) "approved" else it.paymentStatus,
                                    paymentCheckoutUrl = if (request.fundedByCredit) null else it.paymentCheckoutUrl,
                                    paymentError = if (request.fundedByCredit) null else it.paymentError,
                                    patientName = request.patientName ?: it.patientName,
                                    patientDni = request.patientDni,
                                    patientPhone = request.patientPhone,
                                    reasonText = request.symptomSummary ?: it.reasonText,
                                    status = nextStatus,
                                    roomId = request.cloudflareRoomId.takeIf(String::isNotBlank),
                                    statusNotice = when (request.status) {
                                        "completed" -> "pharmacy_flow_notice_completed"
                                        "expired" -> "pharmacy_flow_notice_expired"
                                        else -> null
                                    },
                                    hasJoinedCall = request.status == "completed",
                                    // Dispatch state alone never authorizes a Jordan video call after process death.
                                    readyToJoinCall = request.status == "in_call" && request.doctorAttendedCall &&
                                        request.cloudflareRoomId.isNotBlank() &&
                                        (request.fundedByCredit || !(
                                            (request.priceMinor != null && request.priceMinor > 0 &&
                                                request.currency in setOf("ARS", "BRL")) ||
                                                referralCodeParam == "JORDAN" || request.referralPartnerId != null
                                        )),
                                    error = null,
                                ),
                                incoming = request.queueStatus,
                                nextStatus = nextStatus,
                                markUnavailableWhenMissing = false,
                            )
                        }
                        refreshCountryDoctorCount(request.careCountry)
                        if (request.status in setOf("pending_payment", "searching", "matched") &&
                            request.queueStatus == null) {
                            refreshQueueStatus(request.id)
                        }
                        // Observe the request even if the doctor already attended: payment is independent.
                        startStatusPolling(request.id)
                        if (request.status == "completed") refreshEncounterDocuments(request.id)
                    }
                }
            }
            _uiState.update { it.copy(isRestoringRequest = false) }
        }
    }

    fun onPatientNameChanged(name: String) {
        _uiState.update { it.copy(patientName = name, error = null, statusNotice = null) }
    }

    fun onPatientPhoneChanged(phone: String) {
        _uiState.update { it.copy(patientPhone = phone, error = null) }
    }

    fun onPatientDniChanged(dni: String) {
        _uiState.update { it.copy(patientDni = dni, error = null) }
    }

    fun onLgpdConsentChanged(accepted: Boolean) {
        _uiState.update { it.copy(hasAcceptedLgpdConsent = accepted, error = null) }
    }

    fun onCountrySelected(country: String) {
        require(country == "AR" || country == "BR")
        val previous = _uiState.value
        // Only the session selector can change a confirmed country.
        if (previous.careCountryPersisted && previous.careCountry != country) return
        if (previous.careCountry == country &&
            (previous.careCountryPersisted || previous.isPersistingCareCountry)) return
        // Keep an initialized QR in its own market. The same partner can operate in AR and BR.
        if (previous.referralCode == "JORDAN" && previous.careCountry != null && country != previous.careCountry) return
        _uiState.update { state ->
            // Initial selection is not a switch between clinical markets.
            val countryChanged = state.careCountry != null && state.careCountry != country
            val reasonWasAutoFilled = state.selectedReasonChip != null &&
                state.reasonText == state.selectedReasonChip
            state.copy(
                careCountry = country,
                // Consent belongs to the selected market. The identity document stays unchanged.
                hasAcceptedLgpdConsent = if (countryChanged) false else state.hasAcceptedLgpdConsent,
                // A localized reason chip must never travel to the other country's intake.
                selectedReasonChip = if (countryChanged) null else state.selectedReasonChip,
                reasonText = if (countryChanged && reasonWasAutoFilled) "" else state.reasonText,
                error = null,
                availableDoctorsInMarket = null,
                // Guest country stays request-scoped; it is not persisted to public.patients.
                careCountryPersisted = false,
                isPersistingCareCountry = state.isAuthenticated,
            )
        }
        if (previous.isAuthenticated) {
            persistSelectedCareCountry(country)
        }
        refreshCountryDoctorCount(country)
    }

    fun onReasonChipSelected(chip: String) {
        _uiState.update { state ->
            val isSame = state.selectedReasonChip == chip
            val newChip = if (isSame) null else chip
            // A previous auto-filled chip is never a second clinical reason.
            // Preserve only genuinely custom text entered by the patient.
            val previousWasAutoFilled = state.reasonText == state.selectedReasonChip
            val newText = when {
                newChip != null && (state.reasonText.isBlank() || previousWasAutoFilled) -> newChip
                newChip == null && previousWasAutoFilled -> ""
                else -> state.reasonText
            }
            state.copy(selectedReasonChip = newChip, reasonText = newText, error = null)
        }
    }

    fun onReasonTextChanged(text: String) {
        _uiState.update { it.copy(reasonText = text, error = null) }
    }

    fun submitRequest() {
        val state = _uiState.value
        if (state.isRestoringRequest || state.isSubmitting || state.activeRequestId != null) return
        if (state.isPersistingCareCountry) {
            _uiState.update { it.copy(pendingSubmitAfterCountryPersistence = true) }
            return
        }
        if (state.isAuthenticated && state.careCountry in setOf("AR", "BR") && !state.careCountryPersisted) {
            _uiState.update { it.copy(pendingSubmitAfterCountryPersistence = true) }
            persistSelectedCareCountry(requireNotNull(state.careCountry))
            return
        }
        if (!state.isFormValid) {
            _uiState.update {
                it.copy(
                    error = when {
                        state.patientName.isBlank() -> "pharmacy_error_patient_name"
                        state.careCountry !in setOf("AR", "BR") -> "pharmacy_error_country"
                        PatientIdentityDocument.classify(state.patientDni) == null &&
                            PatientIdentityDocument.digitsOf(state.patientDni).length == 11 ->
                            "pharmacy_error_cpf_checksum"
                        state.careCountry == "BR" && !state.hasAcceptedLgpdConsent ->
                            "pharmacy_error_lgpd_required"
                        PatientIdentityDocument.classify(state.patientDni) == null -> "pharmacy_error_dni"
                        state.patientPhone.length < 6 -> "pharmacy_error_phone"
                        state.effectiveReason.isBlank() -> "pharmacy_error_reason"
                        else -> "pharmacy_error_complete"
                    }
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, error = null, statusNotice = null) }
            try {
                if (state.careCountry == "BR" && state.isAuthenticated) {
                    val userId = authRepository.getCurrentUser()?.id
                        ?: throw IllegalStateException("pharmacy_error_lgpd_login")
                    val acceptedAt = Instant.now().toString()
                    profileRepository.persistLgpdConsent(
                        userId = userId,
                        acceptedAt = acceptedAt,
                        version = "1.0",
                    ).getOrThrow()
                }
            } catch (consentError: Exception) {
                SecureLog.error("[PharmacyIntakeVM] LGPD consent persistence failed", consentError)
                _uiState.update { it.copy(isSubmitting = false, error = "pharmacy_error_lgpd_persist") }
                return@launch
            }
            pharmacyDispatchRepository.createPatientDispatchRequest(
                patientDni = state.patientDni.trim(),
                patientPhone = state.patientPhone.trim(),
                patientName = state.patientName.trim(),
                tierRequested = "general",
                symptomSummary = state.effectiveReason.trim(),
                patientCpf = PatientIdentityDocument.classify(state.patientDni)
                    ?.takeIf { it.kind == PatientDocumentKind.CPF }
                    ?.digits,
                careCountry = state.careCountry,
                referralCode = state.referralCode.ifBlank { null },
                acceptedTeleconsultation = state.hasAcceptedLgpdConsent,
            ).onSuccess { request ->
                if (!request.matchesMarket(state.careCountry)) {
                    _uiState.update { it.copy(isSubmitting = false, error = "pharmacy_flow_error_country_mismatch") }
                    return@onSuccess
                }
                val hasRoom = request.cloudflareRoomId.isNotBlank()
                _uiState.update {
                    val nextStatus = mapDispatchStatus(request.status) ?: PharmacyConsultationStatus.PENDING
                    applyQueueStatus(
                        state = clearQueueFields(it).copy(
                            isSubmitting = false,
                            activeRequestId = request.id,
                            searchStartedAt = parseSearchStartedAt(request),
                            waitingSeconds = elapsedSearchSeconds(parseSearchStartedAt(request)),
                            careCountry = request.careCountry ?: state.careCountry,
                            currency = request.currency,
                            priceMinor = request.priceMinor,
                            activeReferralPartnerId = request.referralPartnerId,
                            fundedByCredit = request.fundedByCredit,
                            paymentStatus = if (request.fundedByCredit) "approved" else "not_started",
                            paymentCheckoutUrl = null,
                            paymentError = null,
                            status = nextStatus,
                            roomId = if (hasRoom) request.cloudflareRoomId else null,
                            readyToJoinCall = false,
                            hasJoinedCall = false,
                            statusNotice = null,
                            error = null,
                        ),
                        incoming = request.queueStatus,
                        nextStatus = nextStatus,
                        markUnavailableWhenMissing = false,
                    )
                }
                // La espera queda activa (radar) mientras el request está searching/matched.
                // readyToJoinCall solo se enciende cuando el médico atiende (in_call) y la sala existe.
                if (request.queueStatus == null) refreshQueueStatus(request.id)
                startStatusPolling(request.id)
                refreshCountryDoctorCount(request.careCountry ?: state.careCountry)
            }.onFailure { err ->
                SecureLog.error("[PharmacyIntakeVM] Failed creating request", err)
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        error = classifyIntakeCreationFailure(err),
                    )
                }
            }
        }
    }

    // AR uses embedded Mercado Pago Checkout Bricks when ARS quote is ready,
    // keeping Checkout Pro as fallback; BR keeps MLB Checkout Pro / PIX untouched.
    // Capacity never blocks payment: paid without attention becomes a credit.
    fun beginDispatchCheckout() {
        val state = _uiState.value
        val requestId = state.activeRequestId ?: return
        if (state.fundedByCredit || !state.requiresDispatchPayment || state.isPaymentLoading ||
            state.activeBricksPayment != null ||
            state.status !in setOf(PharmacyConsultationStatus.PENDING, PharmacyConsultationStatus.ASSIGNED, PharmacyConsultationStatus.IN_CALL)) return

        val totalAmountMinor = state.priceMinor?.toLong() ?: 0L
        val walletApplied = state.walletAppliedMinor.coerceAtLeast(0L)
        val externalMinor = state.externalAmountMinor ?: (totalAmountMinor - walletApplied).coerceAtLeast(0L)

        // When the patient's wallet covers 100% of the consultation, settle directly
        // through /api/pharmacy/dispatch/payment/create without mounting Bricks or MP.
        if (walletApplied > 0L && externalMinor == 0L) {
            launchDispatchCheckoutPro(requestId = requestId, expectedCareCountry = state.careCountry)
            return
        }

        if (BricksPaymentPolicy.shouldUseBricks(state.careCountry, state.currency) && externalMinor > 0L) {
            _uiState.update { current ->
                if (current.activeRequestId != requestId || current.fundedByCredit) return@update current
                current.copy(
                    paymentError = null,
                    walletReleased = false,
                    activeBricksPayment = BricksPaymentSession(
                        context = BricksPaymentContext.GUARDIA,
                        referenceId = requestId,
                        amountMinor = externalMinor,
                        totalAmountMinor = totalAmountMinor.coerceAtLeast(externalMinor),
                        walletAppliedMinor = walletApplied,
                        currency = "ARS",
                        careCountry = "AR",
                        summaryLabel = current.pharmacyName,
                    ),
                )
            }
            return
        }

        launchDispatchCheckoutPro(requestId = requestId, expectedCareCountry = state.careCountry)
    }

    suspend fun submitBricksPayment(
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> {
        val state = _uiState.value
        val requestId = state.activeRequestId
            ?: return Result.failure(IllegalStateException("pharmacy_payment_request_not_payable"))
        if (state.fundedByCredit) {
            return Result.success(
                BricksSubmissionResult(
                    status = "approved",
                    amountCents = 0L,
                    currency = "ARS",
                    fundedByCredit = true,
                    reconciled = true,
                ),
            )
        }
        val result = pharmacyDispatchRepository.submitDispatchBricksPayment(
            requestId = requestId,
            idempotencyKey = idempotencyKey,
            formData = formData,
        )
        return result.map { submission ->
            // Client/Brick submission return never unlocks the consultation by itself:
            // re-verify authoritative server payment status before transitioning readyToJoinCall.
            val serverVerification = if (submission.fundedByCredit) {
                null
            } else {
                pharmacyDispatchRepository.getDispatchPaymentStatus(requestId).getOrNull()
            }
            val verifiedFunded = submission.fundedByCredit || (serverVerification?.fundedByCredit == true)
            val verifiedStatus = when {
                verifiedFunded -> "approved"
                serverVerification != null -> serverVerification.status
                submission.status == "approved" && submission.reconciled -> "approved"
                submission.status == "approved" -> "pending"
                else -> submission.status
            }
            _uiState.update { current ->
                if (current.activeRequestId != requestId) return@update current
                val monotonicStatus = if (current.paymentStatus == "approved") "approved" else verifiedStatus
                current.copy(
                    fundedByCredit = current.fundedByCredit || verifiedFunded,
                    paymentStatus = monotonicStatus,
                    walletAppliedMinor = if (submission.walletAppliedCents > 0L) submission.walletAppliedCents else current.walletAppliedMinor,
                    externalAmountMinor = submission.externalAmountCents ?: current.externalAmountMinor,
                    walletReleased = submission.walletReleased || (serverVerification?.walletReleased == true),
                    paymentCheckoutUrl = if (verifiedFunded || monotonicStatus == "approved") null else current.paymentCheckoutUrl,
                    paymentError = null,
                    readyToJoinCall = current.status == PharmacyConsultationStatus.IN_CALL &&
                        !current.hasJoinedCall &&
                        !current.roomId.isNullOrBlank() &&
                        monotonicStatus == "approved",
                )
            }
            if (verifiedStatus !in setOf("approved", "rejected", "refunded", "cancelled", "expired", "failed")) {
                startStatusPolling(requestId)
            }
            submission.copy(
                status = verifiedStatus,
                fundedByCredit = verifiedFunded,
                reconciled = submission.reconciled || verifiedFunded || serverVerification?.status == "approved",
            )
        }
    }

    fun fallbackToCheckoutProFromBricks() {
        val state = _uiState.value
        val requestId = state.activeRequestId ?: return
        _uiState.update { it.copy(activeBricksPayment = null, paymentError = null) }
        launchDispatchCheckoutPro(requestId = requestId, expectedCareCountry = state.careCountry)
    }

    fun dismissBricksPayment() {
        _uiState.update { it.copy(activeBricksPayment = null) }
    }

    private fun launchDispatchCheckoutPro(requestId: String, expectedCareCountry: String?) {
        val state = _uiState.value
        if (state.fundedByCredit || !state.requiresDispatchPayment || state.isPaymentLoading ||
            state.status !in setOf(PharmacyConsultationStatus.PENDING, PharmacyConsultationStatus.ASSIGNED, PharmacyConsultationStatus.IN_CALL)) return
        viewModelScope.launch {
            _uiState.update { it.copy(isPaymentLoading = true, paymentError = null) }
            pharmacyDispatchRepository.startDispatchCheckout(requestId)
                .onSuccess { payment ->
                    _uiState.update { current ->
                        if (current.activeRequestId != requestId || current.careCountry != expectedCareCountry) return@update current
                        current.copy(
                            isPaymentLoading = false,
                            fundedByCredit = current.fundedByCredit || payment.fundedByCredit,
                            paymentStatus = payment.status,
                            paymentCheckoutUrl = if (payment.fundedByCredit) null else payment.checkoutUrl,
                            paymentError = if (payment.fundedByCredit) null else current.paymentError,
                            // Only server-verified approval may unlock a joined call.
                            readyToJoinCall = current.status == PharmacyConsultationStatus.IN_CALL &&
                                !current.roomId.isNullOrBlank() && payment.status == "approved",
                        )
                    }
                }.onFailure { err ->
                    SecureLog.warn("[PharmacyIntakeVM] Checkout failed", err)
                    val msg = err.message.orEmpty()
                    val safeCode = Regex("""\[([a-z0-9_]{2,80})]""").find(msg)?.groupValues?.getOrNull(1)
                    val isAr = expectedCareCountry == "AR"
                    val baseError = when {
                        "pharmacy_checkout_not_enabled" in msg ||
                            "pharmacy_commercial_channel_paused" in msg ||
                            "pharmacy_financial_rail_unavailable" in msg ||
                            "mercadopago_access_not_configured" in msg ->
                            if (isAr) "El pago online está temporalmente no disponible. Probá de nuevo en unos minutos."
                            else "O pagamento online está temporariamente indisponível. Tente novamente em instantes."
                        "checkout_requires_manual_reconciliation" in msg ->
                            if (isAr) "Hay un pago anterior en verificación para esta solicitud. Esperá o contactá soporte."
                            else "Há um pagamento anterior em verificação para esta solicitação. Aguarde ou contate o suporte."
                        "pharmacy_request_token_required" in msg ||
                            "Signed payment credential unavailable" in msg ->
                            if (isAr) "Tu sesión venció. Salí y entrá de nuevo para seguir con el pago."
                            else "Sua sessão expirou. Saia e entre novamente para continuar o pagamento."
                        else -> if (isAr) "No se pudo iniciar el pago. Volvé a intentar."
                            else "Não foi possível iniciar ou confirmar o pagamento. Tente novamente."
                    }
                    val userError = if (safeCode != null) "$baseError (Código: $safeCode)" else baseError
                    _uiState.update {
                        if (it.activeRequestId != requestId || it.careCountry != expectedCareCountry) return@update it
                        it.copy(
                            isPaymentLoading = false,
                            paymentError = userError,
                        )
                    }
                }
        }
    }

    fun clearCheckoutUrl() {
        _uiState.update { it.copy(paymentCheckoutUrl = null) }
    }

    private fun refreshEncounterDocuments(requestId: String) {
        documentsPollingJob?.cancel()
        documentsPollingJob = viewModelScope.launch {
            _uiState.update { state ->
                if (state.activeRequestId == requestId) state.copy(isLoadingDocuments = true, documentsError = null)
                else state
            }
            var lastError: String? = null
            repeat(12) { attempt ->
                pharmacyDispatchRepository.getPharmacyDispatchDocuments(requestId)
                    .onSuccess { documents ->
                        _uiState.update { state ->
                            if (state.activeRequestId == requestId) state.copy(documents = documents)
                            else state
                        }
                    }
                    .onFailure { error -> lastError = error.message }
                if (attempt < 11) delay(2_500L)
            }
            _uiState.update { state ->
                if (state.activeRequestId != requestId) state
                else state.copy(
                    isLoadingDocuments = false,
                    documentsError = if (state.documents.isEmpty()) {
                        lastError ?: "Los documentos todavía no están disponibles."
                    } else null,
                )
            }
        }
    }

    fun retryEncounterDocuments() {
        val state = _uiState.value
        val requestId = state.activeRequestId ?: return
        if (state.status == PharmacyConsultationStatus.COMPLETED && !state.isLoadingDocuments) {
            refreshEncounterDocuments(requestId)
        }
    }

    private fun startStatusPolling(requestId: String) {
        statusPollingJob?.cancel()
        statusPollingJob = viewModelScope.launch {
            // Dispatch transitions and PSP reconciliation must not share one
            // event clock. An idle Realtime stream cannot stop payment polling.
            launch {
                pharmacyDispatchRepository.observePatientRequest(requestId).collect { request ->
                    if (!request.matchesMarket(_uiState.value.careCountry)) {
                        _uiState.update { it.copy(readyToJoinCall = false, error = "pharmacy_flow_error_country_mismatch") }
                        return@collect
                    }
                    val joinable = request.status == "in_call" && request.doctorAttendedCall
                    val completed = request.status == "completed"
                    val terminal = request.status == "cancelled"
                    val hasRoom = request.cloudflareRoomId.isNotBlank()
                    val paymentRequired = !request.fundedByCredit &&
                        ((request.priceMinor != null && request.priceMinor > 0 &&
                            request.currency in setOf("ARS", "BRL")) ||
                            _uiState.value.referralCode == "JORDAN" || request.referralPartnerId != null)

                    if (request.status == "pending_payment" || request.status == "searching" || request.status == "matched") {
                        refreshCountryDoctorCount(_uiState.value.careCountry)
                    }
                    _uiState.update { state ->
                        val nextStatus = mapDispatchStatus(request.status)
                        applyQueueStatus(
                            state = state.copy(
                                status = nextStatus,
                                searchStartedAt = parseSearchStartedAt(request) ?: state.searchStartedAt,
                                waitingSeconds = elapsedSearchSeconds(parseSearchStartedAt(request) ?: state.searchStartedAt),
                                activeReferralPartnerId = request.referralPartnerId ?: state.activeReferralPartnerId,
                                fundedByCredit = state.fundedByCredit || request.fundedByCredit,
                                paymentStatus = if (request.fundedByCredit) "approved" else state.paymentStatus,
                                paymentCheckoutUrl = if (request.fundedByCredit) null else state.paymentCheckoutUrl,
                                paymentError = if (request.fundedByCredit) null else state.paymentError,
                                currency = request.currency ?: state.currency,
                                priceMinor = request.priceMinor ?: state.priceMinor,
                                roomId = if (hasRoom) request.cloudflareRoomId else state.roomId,
                                readyToJoinCall = joinable && hasRoom && !state.hasJoinedCall &&
                                    (!paymentRequired || request.fundedByCredit || state.paymentStatus == "approved"),
                                statusNotice = if (completed) "pharmacy_flow_notice_completed" else state.statusNotice,
                            ),
                            incoming = request.queueStatus,
                            nextStatus = nextStatus,
                            markUnavailableWhenMissing = true,
                        )
                    }
                    if (joinable && hasRoom && !_uiState.value.hasJoinedCall &&
                        (!paymentRequired || request.fundedByCredit || _uiState.value.paymentStatus == "approved")) {
                        statusPollingJob?.cancel()
                    }
                    if (completed) {
                        refreshEncounterDocuments(requestId)
                        statusPollingJob?.cancel()
                    }
                    if (terminal) {
                        statusPollingJob?.cancel()
                        queueStatusJob?.cancel()
                        _uiState.update {
                            clearQueueFields(it).copy(
                                error = null,
                                statusNotice = "La solicitud fue cancelada.",
                                activeRequestId = null,
                                roomId = null,
                                readyToJoinCall = false,
                            )
                        }
                    }
                }
            }

            launch {
                val terminalPayments = setOf(
                    "approved", "rejected", "refunded", "cancelled", "expired", "failed",
                )
                while (currentCoroutineContext().isActive) {
                    val state = _uiState.value
                    if (state.activeRequestId != requestId) break
                    val eligible = (state.requiresDispatchPayment || state.fundedByCredit) && state.status in setOf(
                        PharmacyConsultationStatus.PENDING,
                        PharmacyConsultationStatus.ASSIGNED,
                        PharmacyConsultationStatus.IN_CALL,
                        PharmacyConsultationStatus.EXPIRED,
                        PharmacyConsultationStatus.COMPLETED,
                    )
                    if (eligible && state.paymentStatus !in terminalPayments) {
                        pharmacyDispatchRepository.getDispatchPaymentStatus(requestId)
                            .onSuccess { payment ->
                                _uiState.update { current ->
                                    if (current.activeRequestId != requestId) current
                                    else {
                                        // Monotonic: a late not_started poll never
                                        // degrades an approved/accredited payment.
                                        val nextStatus = if (current.paymentStatus == "approved") "approved" else payment.status
                                        current.copy(
                                            fundedByCredit = current.fundedByCredit || payment.fundedByCredit,
                                            paymentStatus = nextStatus,
                                            walletAppliedMinor = payment.walletAppliedCents,
                                            externalAmountMinor = payment.externalAmountCents ?: current.externalAmountMinor,
                                            walletReleased = payment.walletReleased,
                                            paymentCheckoutUrl = if (payment.fundedByCredit) null else current.paymentCheckoutUrl,
                                            paymentError = if (payment.fundedByCredit) null else current.paymentError,
                                            readyToJoinCall = current.status == PharmacyConsultationStatus.IN_CALL &&
                                                !current.hasJoinedCall && !current.roomId.isNullOrBlank() && nextStatus == "approved",
                                        )
                                    }
                                }
                            }
                            .onFailure { error ->
                                SecureLog.warn("[PharmacyIntakeVM] PSP status poll failed: ${error.message}")
                            }
                    }
                    if (_uiState.value.activeRequestId != requestId ||
                        _uiState.value.paymentStatus in terminalPayments) break
                    delay(5_000L)
                }
            }
        }
    }

    fun startNewConsultation() {
        val state = _uiState.value
        if (!state.canStartNewConsultation && state.activeRequestId != null) return
        statusPollingJob?.cancel()
        statusPollingJob = null
        queueStatusJob?.cancel()
        queueStatusJob = null
        _uiState.update {
            clearQueueFields(it).copy(
                activeRequestId = null,
                searchStartedAt = null,
                waitingSeconds = 0,
                status = null,
                assignedDoctorName = null,
                assignedDoctorSpecialty = null,
                roomId = null,
                readyToJoinCall = false,
                hasJoinedCall = false,
                paymentStatus = "not_started",
                fundedByCredit = false,
                paymentCheckoutUrl = null,
                activeBricksPayment = null,
                paymentError = null,
                documents = emptyList(),
                isLoadingDocuments = false,
                documentsError = null,
                statusNotice = null,
                error = null,
            )
        }
    }

    fun refreshActiveRequest() {
        val requestId = _uiState.value.activeRequestId ?: return
        startStatusPolling(requestId)
    }

    fun onCallNavigated() {
        // Keep the request identity under VideoCall; do not relaunch it on back navigation.
        _uiState.update {
            it.copy(
                readyToJoinCall = false,
                hasJoinedCall = true,
            )
        }
    }

    private fun parseSearchStartedAt(request: PharmacyDispatchRequest): Instant? {
        val raw = request.searchStartedAt
            ?: request.createdAt.takeIf {
                request.status == "pending_payment" || request.status == "searching" || request.status == "expired"
            }
            ?: return null
        return runCatching { Instant.parse(raw) }.getOrNull()
    }

    private fun elapsedSearchSeconds(startedAt: Instant?): Int {
        if (startedAt == null) return 0
        return Duration.between(startedAt, Instant.now()).seconds
            .coerceAtLeast(0)
            .coerceAtMost(Int.MAX_VALUE.toLong())
            .toInt()
    }

    private fun mapDispatchStatus(dispatchStatus: String): PharmacyConsultationStatus? = when (dispatchStatus) {
        "pending_payment", "searching" -> PharmacyConsultationStatus.PENDING
        "matched" -> PharmacyConsultationStatus.ASSIGNED
        "in_call" -> PharmacyConsultationStatus.IN_CALL
        "completed" -> PharmacyConsultationStatus.COMPLETED
        "cancelled" -> PharmacyConsultationStatus.CANCELLED
        "expired" -> PharmacyConsultationStatus.EXPIRED
        else -> null
    }

    fun cancelActiveRequest() {
        val state = _uiState.value
        val reqId = state.activeRequestId ?: return
        if (state.isSubmitting || !state.canCancelRequest) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, error = null) }
            pharmacyDispatchRepository.cancelPatientDispatchRequest(reqId)
                .onSuccess { cancelled ->
                    if (cancelled) {
                        statusPollingJob?.cancel()
                        statusPollingJob = null
                        queueStatusJob?.cancel()
                        queueStatusJob = null
                        _uiState.update {
                            clearQueueFields(it).copy(
                                isSubmitting = false,
                                activeRequestId = null,
                                searchStartedAt = null,
                                waitingSeconds = 0,
                                status = null,
                                assignedDoctorName = null,
                                assignedDoctorSpecialty = null,
                                roomId = null,
                                readyToJoinCall = false,
                                hasJoinedCall = false,
                                paymentStatus = "not_started",
                                fundedByCredit = false,
                                paymentCheckoutUrl = null,
                                paymentError = null,
                                error = null,
                            )
                        }
                    } else {
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                error = "No se confirmó la cancelación. Es posible que la solicitud ya haya sido asignada; verificá su estado.",
                            )
                        }
                    }
                }
                .onFailure { error ->
                    SecureLog.error("[PharmacyIntakeVM] Patient cancellation failed", error)
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            error = "No pudimos cancelar la solicitud. Verificá tu conexión e intentá nuevamente.",
                        )
                    }
                }
        }
    }

    override fun onCleared() {
        super.onCleared()
        statusPollingJob?.cancel()
        queueStatusJob?.cancel()
        observeActiveDoctorsJob?.cancel()
    }
}

internal fun classifyCareCountryPersistenceFailure(error: Throwable): String {
    val message = error.message.orEmpty().lowercase(java.util.Locale.ROOT)
    return when {
        "patient_profile_missing" in message ||
            "care_country_or_patient_profile_required" in message ->
            "pharmacy_flow_error_patient_profile"
        "care_country_dispatch_mismatch" in message ||
            "care_country_already_selected" in message ->
            "pharmacy_flow_error_country_mismatch"
        "invalid_mobile_session" in message ||
            "http 401" in message ||
            "jwt expired" in message ->
            "pharmacy_flow_error_session"
        "pharmacy_dispatch_pricing_configs" in message ||
            "permission denied for table" in message ||
            "permission denied for relation" in message ->
            "pharmacy_flow_error_server_permission"
        else -> "pharmacy_flow_error_country_persist"
    }
}

/**
 * Only public, allowlisted failure categories reach the UI. Never show
 * PostgREST exception details: they can include patient documents or symptoms.
 *
 * Explicitly separates:
 * - Identity / session authentication failures
 * - Missing patient profile vs missing care_country vs country mismatch
 * - Internal SQL table/trigger permission defects (e.g. SQLSTATE 42501 on pricing table)
 * - Row-level authorization denials
 */
internal fun classifyIntakeCreationFailure(error: Throwable): String {
    val message = error.message.orEmpty().lowercase(java.util.Locale.ROOT)
    val baseError = when {
        "lgpd_consent_required" in message ->
            "pharmacy_error_lgpd_required"
        "pharmacy_error_cpf_checksum" in message ->
            "pharmacy_error_cpf_checksum"
        "no_doctors_available_now" in message ->
            "pharmacy_flow_error_no_doctors"
        "dispatch_patient_role_required" in message ->
            "pharmacy_flow_error_patient_role"
        "patient_profile_missing" in message ||
            "care_country_or_patient_profile_required" in message ->
            "Necesitás completar tu perfil de paciente para solicitar una consulta."
        "care_country_required" in message ||
            "pharmacy_dispatch_country_required" in message ->
            "pharmacy_flow_error_country_required"
        "care_country_dispatch_mismatch" in message ||
            "care_country_required_or_mismatched" in message ||
            "patient_inactive_or_country_mismatch" in message ||
            "care_country_already_selected" in message ->
            "El país de la consulta no coincide con tu perfil de paciente."
        "invalid_mobile_session" in message || "dispatch_request_identity_denied" in message ||
            "mobile_session_conflicts_with_cookie_session" in message ||
            "http 401" in message || "jwt expired" in message ->
            "No pudimos validar tu sesión. Iniciá sesión nuevamente."
        "pharmacy_dispatch_pricing_configs" in message ||
            "permission denied for table" in message ||
            "permission denied for relation" in message ->
            "pharmacy_flow_error_server_permission"
        "pharmacy_express_payments_disabled" in message ||
            "global_pix_mp_payments_disabled" in message ||
            "jordan_checkout_not_ready" in message ||
            "pharmacy_dispatch_pricing_not_configured" in message ||
            "pharmacy_checkout_guest_security_not_configured" in message ||
            "patient_consent_persistence_failed" in message ||
            "doctor_availability_unavailable" in message ||
            "guest_token_not_configured" in message ||
            "guest_queue_recovery_unavailable" in message ||
            "http 503" in message || "dispatch_service_unavailable" in message ->
            "El servicio de consultas no está disponible temporalmente. Intentá más tarde."
        "permission denied" in message || "http 403" in message ||
            "42501" in message ->
            "No se pudo autorizar la solicitud. Revisá tus datos de paciente."
        "unable to resolve host" in message || "unknownhost" in message ||
            "socket" in message || "timeout" in message ||
            "connection" in message || "network" in message ->
            "No pudimos crear la solicitud. Verificá tu conexión e intentá nuevamente."
        else ->
            "No pudimos registrar tu consulta. Intentá nuevamente o contactá soporte."
    }
    // Same contract as checkout: surface the allowlisted backend safeCode
    // instead of discarding it behind a generic service-unavailable message.
    val safeCode = Regex("""\[([a-z0-9_]{2,80})]""").find(message)?.groupValues?.getOrNull(1)
    return if (safeCode != null) "$baseError (Código: $safeCode)" else baseError
}

@kotlinx.serialization.Serializable
private data class PharmacyLgpdConsentDto(
    @kotlinx.serialization.SerialName("lgpd_consent") val lgpdConsent: Boolean = false,
    @kotlinx.serialization.SerialName("lgpd_consent_date") val lgpdConsentDate: String? = null,
    @kotlinx.serialization.SerialName("lgpd_consent_version") val lgpdConsentVersion: String? = null,
)

internal fun PharmacyDispatchRequest.matchesMarket(expected: String?): Boolean {
    if (careCountry != null && expected != null && careCountry != expected) return false
    val market = CareMarket.from(careCountry ?: expected)
    return if (currency == null) priceMinor == null || priceMinor <= 0 else market?.currency == currency
}
