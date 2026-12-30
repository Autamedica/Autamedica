package com.autamedica.android.presentation.consultation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.repository.PatientClinicData
import com.autamedica.android.data.repository.PatientClinicStore
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.presentation.payments.BricksPaymentContext
import com.autamedica.android.presentation.payments.BricksPaymentPolicy
import com.autamedica.android.presentation.payments.BricksPaymentSession
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ConsultationHubUiState(
    // Datos compartidos con Agenda (fuente única: PatientClinicStore)
    val joinableAppointmentIds: Set<String> = emptySet(),
    val availableDoctors: List<DoctorBookingInfo> = emptyList(),
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val error: String? = null,
    val telemedicineError: String? = null,
    // Estado transitorio de acción (pago y guardia)
    val careCountry: String? = null,
    val isEmergencyQueueLoading: Boolean = false,
    val payingAppointmentId: String? = null,
    val paymentMessage: String? = null,
    val checkoutUrlToLaunch: String? = null,
    val activeBricksPayment: BricksPaymentSession? = null,
    val pendingBricksFallbackCheckoutUrl: String? = null,
    val activeTelemedicineAppointment: Appointment? = null,
    val pendingPaymentAppointment: Appointment? = null,
)

@HiltViewModel
class ConsultationHubViewModel @Inject constructor(
    private val clinicStore: PatientClinicStore,
    private val appointmentRepository: AppointmentRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ConsultationHubUiState())
    val uiState: StateFlow<ConsultationHubUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            appointmentRepository.getCareCountry().onSuccess { country ->
                _uiState.update { it.copy(careCountry = country) }
            }
        }
        // Consultar observa la misma fuente única que Agenda: un solo fetch
        // alimenta ambos tabs y las mutaciones de pago/guardia se reflejan al instante.
        viewModelScope.launch {
            clinicStore.data.collect { data ->
                _uiState.value = buildUiState(data)
            }
        }
    }

    private fun buildUiState(data: PatientClinicData): ConsultationHubUiState {
        val telemedicineApts = data.appointments.filter { apt ->
            apt.type == AppointmentType.TELEMEDICINE || apt.meetingUrl != null
        }

        // Turno activo / joinable: en progreso o confirmado dentro de la ventana de ingreso
        val liveApt = telemedicineApts.firstOrNull { it.status == AppointmentStatus.IN_PROGRESS }
        val activeApt = liveApt ?: telemedicineApts.firstOrNull { apt ->
            (apt.status == AppointmentStatus.CONFIRMED || apt.id in data.joinableAppointmentIds) &&
                apt.isTelemedicineJoinCandidate()
        }
        val pendingPaymentApt = telemedicineApts.firstOrNull { it.status == AppointmentStatus.PAYMENT_PENDING }

        return ConsultationHubUiState(
            joinableAppointmentIds = data.joinableAppointmentIds,
            availableDoctors = data.availableDoctors,
            isLoading = data.isLoading,
            isRefreshing = data.isRefreshing,
            error = data.error,
            telemedicineError = data.telemedicineError,
            careCountry = _uiState.value.careCountry,
            isEmergencyQueueLoading = _uiState.value.isEmergencyQueueLoading,
            payingAppointmentId = _uiState.value.payingAppointmentId,
            paymentMessage = _uiState.value.paymentMessage,
            checkoutUrlToLaunch = _uiState.value.checkoutUrlToLaunch,
            activeBricksPayment = _uiState.value.activeBricksPayment,
            pendingBricksFallbackCheckoutUrl = _uiState.value.pendingBricksFallbackCheckoutUrl,
            activeTelemedicineAppointment = activeApt,
            pendingPaymentAppointment = pendingPaymentApt,
        )
    }

    fun refresh() {
        _uiState.update { it.copy(isRefreshing = true) }
        clinicStore.refresh()
    }

    fun clearPaymentMessage() {
        _uiState.update { it.copy(paymentMessage = null) }
    }

    fun clearCheckoutUrl() {
        _uiState.update { it.copy(checkoutUrlToLaunch = null) }
    }

    private var paymentPollingJob: Job? = null

    fun payAppointment(appointment: Appointment) {
        if (_uiState.value.payingAppointmentId != null || _uiState.value.activeBricksPayment != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(payingAppointmentId = appointment.id) }
            val execution = appointmentRepository.createAppointmentPayment(appointment.id).getOrNull()

            if (execution == null) {
                _uiState.update {
                    it.copy(
                        payingAppointmentId = null,
                        paymentMessage = "No se pudo iniciar el proceso de pago. Verificá tu conexión.",
                    )
                }
                return@launch
            }

            if (execution.status == "approved") {
                clinicStore.applyMutation { data ->
                    data.copy(appointments = data.appointments.map { apt ->
                        if (apt.id == appointment.id) apt.copy(status = AppointmentStatus.CONFIRMED) else apt
                    })
                }
                _uiState.update {
                    it.copy(
                        payingAppointmentId = null,
                        paymentMessage = "Pago confirmado. Tu consulta ya está asegurada.",
                    )
                }
                return@launch
            }

            if (BricksPaymentPolicy.shouldUseBricks(_uiState.value.careCountry, execution.currency)) {
                val amountMinor = execution.amountCents
                    ?: Math.round((appointment.doctorFee ?: 15000.0) * 100.0)
                _uiState.update {
                    it.copy(
                        payingAppointmentId = null,
                        pendingBricksFallbackCheckoutUrl = execution.checkoutUrl?.takeIf { u -> u.startsWith("https://") },
                        activeBricksPayment = BricksPaymentSession(
                            context = BricksPaymentContext.APPOINTMENT,
                            referenceId = appointment.id,
                            amountMinor = amountMinor,
                            currency = "ARS",
                            careCountry = "AR",
                            summaryLabel = appointment.doctorName ?: "Turno médico",
                        ),
                    )
                }
                startConsultationPaymentPolling(appointment.id)
                return@launch
            }

            if (!execution.checkoutUrl.isNullOrBlank()) {
                _uiState.update {
                    it.copy(
                        checkoutUrlToLaunch = execution.checkoutUrl,
                        paymentMessage = "Completá el pago en MercadoPago. Verificando confirmación...",
                    )
                }
                startConsultationPaymentPolling(appointment.id)
            } else {
                _uiState.update {
                    it.copy(
                        payingAppointmentId = null,
                        paymentMessage = "No se pudo obtener el enlace de pago. Por favor intentá nuevamente.",
                    )
                }
            }
        }
    }

    suspend fun submitBricksPayment(
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> {
        val appointmentId = _uiState.value.activeBricksPayment?.referenceId
            ?: _uiState.value.pendingPaymentAppointment?.id
            ?: return Result.failure(IllegalStateException("appointment_not_found"))

        val result = appointmentRepository.submitAppointmentBricksPayment(
            appointmentId = appointmentId,
            idempotencyKey = idempotencyKey,
            formData = formData,
        )
        return result.map { submission ->
            val serverStatus = if (submission.fundedByCredit) {
                "approved"
            } else {
                appointmentRepository.getAppointmentPaymentStatus(appointmentId).getOrNull()
                    ?: if (submission.status == "approved" && submission.reconciled) "approved"
                    else if (submission.status == "approved") "pending"
                    else submission.status
            }
            if (serverStatus == "approved") {
                clinicStore.applyMutation { data ->
                    data.copy(appointments = data.appointments.map { apt ->
                        if (apt.id == appointmentId) apt.copy(status = AppointmentStatus.CONFIRMED) else apt
                    })
                }
                _uiState.update {
                    it.copy(
                        payingAppointmentId = null,
                        paymentMessage = "Pago confirmado correctamente. Tu consulta ya está asegurada.",
                    )
                }
                clinicStore.refresh()
            } else if (serverStatus in setOf("pending", "in_process", "authorized")) {
                _uiState.update {
                    it.copy(paymentMessage = "Completá el pago en MercadoPago. Verificando confirmación...")
                }
                startConsultationPaymentPolling(appointmentId)
            }
            submission.copy(
                status = serverStatus,
                reconciled = submission.reconciled || serverStatus == "approved",
            )
        }
    }

    fun fallbackToCheckoutProFromBricks() {
        val appointmentId = _uiState.value.activeBricksPayment?.referenceId ?: return
        val cachedUrl = _uiState.value.pendingBricksFallbackCheckoutUrl?.takeIf { it.startsWith("https://") }
        _uiState.update { it.copy(activeBricksPayment = null) }
        if (cachedUrl != null) {
            _uiState.update {
                it.copy(
                    checkoutUrlToLaunch = cachedUrl,
                    paymentMessage = "Completá el pago en MercadoPago. Verificando confirmación...",
                )
            }
            startConsultationPaymentPolling(appointmentId)
            return
        }
        viewModelScope.launch {
            val execution = appointmentRepository.createAppointmentPayment(appointmentId).getOrNull()
            val url = execution?.checkoutUrl?.takeIf { it.startsWith("https://") }
            if (execution?.status == "approved") {
                clinicStore.refresh()
                _uiState.update {
                    it.copy(paymentMessage = "Pago confirmado. Tu consulta ya está asegurada.")
                }
            } else if (url != null) {
                _uiState.update {
                    it.copy(
                        checkoutUrlToLaunch = url,
                        paymentMessage = "Completá el pago en MercadoPago. Verificando confirmación...",
                    )
                }
                startConsultationPaymentPolling(appointmentId)
            } else {
                _uiState.update {
                    it.copy(paymentMessage = "No se pudo obtener el enlace de pago. Por favor intentá nuevamente.")
                }
            }
        }
    }

    fun dismissBricksPayment() {
        _uiState.update { it.copy(activeBricksPayment = null) }
    }

    private fun startConsultationPaymentPolling(appointmentId: String) {
        paymentPollingJob?.cancel()
        paymentPollingJob = viewModelScope.launch {
            val startPollTime = System.currentTimeMillis()
            while (System.currentTimeMillis() - startPollTime < 60_000L) {
                delay(2500L)
                val status = appointmentRepository.getAppointmentPaymentStatus(appointmentId).getOrNull()
                if (status == "approved") {
                    clinicStore.applyMutation { data ->
                        data.copy(appointments = data.appointments.map { apt ->
                            if (apt.id == appointmentId) apt.copy(status = AppointmentStatus.CONFIRMED) else apt
                        })
                    }
                    _uiState.update {
                        it.copy(
                            payingAppointmentId = null,
                            paymentMessage = "Pago confirmado correctamente. Tu consulta ya está asegurada.",
                        )
                    }
                    break
                }
            }
            if (_uiState.value.payingAppointmentId == appointmentId) {
                _uiState.update { it.copy(payingAppointmentId = null) }
            }
            clinicStore.refresh()
        }
    }
}
