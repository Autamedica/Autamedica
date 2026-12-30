package com.autamedica.android.presentation.appointments

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.repository.PatientClinicStore
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.SchedulingConflictException
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.logging.SecureLog
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import com.autamedica.android.presentation.common.UiErrorMapper
import com.autamedica.android.presentation.payments.BricksPaymentContext
import com.autamedica.android.presentation.payments.BricksPaymentPolicy
import com.autamedica.android.presentation.payments.BricksPaymentSession
import javax.inject.Inject

internal const val SCHEDULING_CONFLICT_ERROR_KEY = "appointments_error_scheduling_conflict"

data class AppointmentsUiState(
    // Datos compartidos con Consultar (fuente única: PatientClinicStore)
    val appointments: List<Appointment> = emptyList(),
    val joinableAppointmentIds: Set<String> = emptySet(),
    val isLoading: Boolean = true,
    val error: String? = null,
    val telemedicineError: String? = null,
    val isRefreshing: Boolean = false,
    val userRole: String = "patient",
    // Flujo directo de agendamiento rápido (Colapsable y con disponibilidad real)
    val careCountry: String? = null,
    val needsCareCountry: Boolean = false,
    val isSavingCareCountry: Boolean = false,
    val isBookingExpanded: Boolean = false,
    val availableDoctors: List<DoctorBookingInfo> = emptyList(),
    val selectedDoctor: DoctorBookingInfo? = null,
    val availableDates: List<LocalDate> = emptyList(),
    val selectedDate: LocalDate = LocalDate.now(),
    val availableSlots: List<String> = emptyList(),
    val selectedSlot: String? = null,
    val isLoadingSlots: Boolean = false,
    val isBooking: Boolean = false,
    val bookingSuccessMessage: String? = null,
    val bookingPaymentMessage: String? = null,
    val bookingErrorMessage: String? = null,
    val checkoutUrlToLaunch: String? = null,
    val activeBricksPayment: BricksPaymentSession? = null,
    val pendingBricksAppointmentId: String? = null,
    val pendingBricksFallbackCheckoutUrl: String? = null,
    val pendingBricksDate: LocalDate? = null,
    val pendingBricksSlot: String? = null,
    val pendingBricksDoctorName: String? = null,
    val rescheduleSlots: List<String> = emptyList(),
    val rescheduleSelectedDate: LocalDate = LocalDate.now(),
    val rescheduleSelectedSlot: String? = null,
    val rescheduleLoading: Boolean = false,
)

@HiltViewModel
class AppointmentsViewModel @Inject constructor(
    private val clinicStore: PatientClinicStore,
    private val appointmentRepository: AppointmentRepository,
    private val authRepository: AuthRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(AppointmentsUiState())
    val uiState: StateFlow<AppointmentsUiState> = _uiState.asStateFlow()
    private var appointmentPaymentPollingJob: Job? = null
    private var slotsLoadJob: Job? = null
    private var rescheduleSlotsLoadJob: Job? = null
    private var isRescheduling: Boolean = false

    init {
        loadUserInfo()
        // Agenda observa la misma fuente única que Consultar: un solo fetch
        // actualiza ambos tabs sin peticiones duplicadas.
        viewModelScope.launch {
            clinicStore.data.collect { data ->
                _uiState.update { state ->
                    val currentSelectedDoctor = state.selectedDoctor?.takeIf { selected ->
                        data.availableDoctors.any { it.id == selected.id }
                    }
                    val doctorReset = state.selectedDoctor != null && currentSelectedDoctor == null
                    state.copy(
                        appointments = data.appointments,
                        joinableAppointmentIds = data.joinableAppointmentIds,
                        availableDoctors = data.availableDoctors,
                        selectedDoctor = currentSelectedDoctor,
                        availableSlots = if (doctorReset) emptyList() else state.availableSlots,
                        selectedSlot = if (doctorReset) null else state.selectedSlot,
                        isLoading = data.isLoading,
                        isRefreshing = data.isRefreshing,
                        error = data.error,
                        telemedicineError = data.telemedicineError,
                        availableDates = if (state.availableDates.isEmpty()) {
                            (0..13).map { LocalDate.now().plusDays(it.toLong()) }
                        } else {
                            state.availableDates
                        },
                    )
                }
            }
        }
    }

    fun selectCareCountry(country: String) {
        if (_uiState.value.isSavingCareCountry) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSavingCareCountry = true, bookingErrorMessage = null) }
            appointmentRepository.selectCareCountry(country)
                .onSuccess {
                    _uiState.update { it.copy(careCountry = country, needsCareCountry = false, isSavingCareCountry = false) }
                    clinicStore.refresh()
                }
                .onFailure { error ->
                    _uiState.update { it.copy(isSavingCareCountry = false,
                        bookingErrorMessage = UiErrorMapper.map(error, "appointments_error_country_save")) }
                }
        }
    }

    fun refresh() {
        _uiState.update { it.copy(isRefreshing = true) }
        clinicStore.refresh()
        val state = _uiState.value
        val selectedDoctor = state.selectedDoctor
        if (selectedDoctor != null) {
            loadSlotsForDoctorAndDate(selectedDoctor.id, state.selectedDate)
        }
    }

    fun cancelAppointment(appointment: Appointment) {
        viewModelScope.launch {
            appointmentRepository.cancelAppointment(appointment.id)
                .onSuccess {
                    clinicStore.applyMutation { data ->
                        data.copy(
                            appointments = data.appointments.map { apt ->
                                if (apt.id == appointment.id) apt.copy(status = AppointmentStatus.CANCELLED) else apt
                            },
                            joinableAppointmentIds = data.joinableAppointmentIds - appointment.id,
                        )
                    }
                    _uiState.update {
                        it.copy(
                            bookingSuccessMessage = formatCancelSuccessMessage(it.careCountry),
                        )
                    }
                }
                .onFailure { err ->
                    SecureLog.error("[AppointmentsVM] Failed canceling appointment", err)
                    _uiState.update {
                        it.copy(bookingErrorMessage = UiErrorMapper.map(err, "appointments_error_cancel"))
                    }
                }
        }
    }

    fun rescheduleAppointment(
        appointment: Appointment,
        newDate: LocalDate,
        newSlot: String,
    ) {
        if (newSlot.isBlank()) {
            _uiState.update { it.copy(bookingErrorMessage = "appointments_error_slot_required") }
            return
        }
        if (isRescheduling) return
        isRescheduling = true
        viewModelScope.launch {
            try {
                val timeParts = newSlot.split(":")
                val hour = timeParts.getOrNull(0)?.toIntOrNull() ?: 9
                val minute = timeParts.getOrNull(1)?.toIntOrNull() ?: 0

                val argZone = careZone(_uiState.value.careCountry)
                val startDateTime = newDate.atTime(hour, minute).atZone(argZone).toOffsetDateTime()
                val durationMinutes = appointment.durationMinutes ?: DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES.toInt()
                val endDateTime = startDateTime.plusMinutes(durationMinutes.toLong())

                val startTimeIso = startDateTime.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
                val endTimeIso = endDateTime.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)

                appointmentRepository.rescheduleAppointment(appointment.id, startTimeIso, endTimeIso)
                    .onSuccess {
                        clinicStore.refresh()
                        _uiState.update {
                            it.copy(
                                bookingErrorMessage = null,
                                bookingSuccessMessage = formatRescheduleSuccessMessage(
                                    dateLabel = formatConfirmationDate(newDate),
                                    slot = newSlot,
                                    careCountry = it.careCountry,
                                ),
                            )
                        }
                    }
                    .onFailure { err ->
                        if (err is CancellationException) throw err
                        if (SchedulingConflictException.isSchedulingConflict(err)) {
                            SecureLog.breadcrumb(
                                "appointments.reschedule",
                                "[AppointmentsVM] Reschedule slot conflict; refreshing availability",
                            )
                            _uiState.update {
                                it.copy(
                                    bookingSuccessMessage = null,
                                    bookingErrorMessage = SCHEDULING_CONFLICT_ERROR_KEY,
                                )
                            }
                            loadRescheduleSlots(appointment.doctorId, newDate)
                        } else {
                            SecureLog.error("[AppointmentsVM] Failed rescheduling appointment", err)
                            _uiState.update {
                                it.copy(bookingErrorMessage = UiErrorMapper.map(err, "appointments_error_reschedule"))
                            }
                        }
                    }
            } finally {
                isRescheduling = false
            }
        }
    }

    fun toggleBookingSection() {
        var doctorToLoad: Pair<String, LocalDate>? = null
        _uiState.update { current ->
            val nextExpanded = !current.isBookingExpanded
            doctorToLoad = if (nextExpanded && current.selectedDoctor != null) {
                current.selectedDoctor.id to current.selectedDate
            } else {
                null
            }
            current.copy(isBookingExpanded = nextExpanded)
        }
        doctorToLoad?.let { (doctorId, date) ->
            loadSlotsForDoctorAndDate(doctorId, date)
        }
    }

    fun selectDate(date: LocalDate) {
        _uiState.update { state ->
            state.copy(
                selectedDate = date,
                bookingErrorMessage = state.bookingErrorMessage.takeUnless { it == SCHEDULING_CONFLICT_ERROR_KEY },
            )
        }
        val doctor = _uiState.value.selectedDoctor
        if (doctor != null) {
            loadSlotsForDoctorAndDate(doctor.id, date)
        }
    }

    fun selectSlot(slot: String) {
        _uiState.update { state ->
            state.copy(
                selectedSlot = slot,
                bookingErrorMessage = state.bookingErrorMessage.takeUnless { it == SCHEDULING_CONFLICT_ERROR_KEY },
            )
        }
    }

    fun selectDoctor(doctor: DoctorBookingInfo) {
        val targetDate = resolveBestDateForDoctor(doctor, _uiState.value.selectedDate, _uiState.value.availableDates)
        _uiState.update { state ->
            state.copy(
                selectedDoctor = doctor,
                selectedDate = targetDate,
                bookingErrorMessage = state.bookingErrorMessage.takeUnless { it == SCHEDULING_CONFLICT_ERROR_KEY },
            )
        }
        loadSlotsForDoctorAndDate(doctor.id, targetDate)
    }

    private fun resolveBestDateForDoctor(
        doctor: DoctorBookingInfo,
        currentDate: LocalDate,
        availableDates: List<LocalDate>,
    ): LocalDate {
        if (doctor.availableDays.isEmpty()) return currentDate
        val currentDayOfWeek = dayIndex(currentDate)
        if (currentDayOfWeek in doctor.availableDays) return currentDate
        return availableDates.firstOrNull { date ->
            dayIndex(date) in doctor.availableDays
        } ?: currentDate
    }

    private fun dayIndex(date: LocalDate): Int = when (date.dayOfWeek) {
        DayOfWeek.SUNDAY -> 0
        DayOfWeek.MONDAY -> 1
        DayOfWeek.TUESDAY -> 2
        DayOfWeek.WEDNESDAY -> 3
        DayOfWeek.THURSDAY -> 4
        DayOfWeek.FRIDAY -> 5
        DayOfWeek.SATURDAY -> 6
    }

    fun loadSlotsForDoctorAndDate(doctorId: String, date: LocalDate) {
        slotsLoadJob?.cancel()
        slotsLoadJob = viewModelScope.launch {
            _uiState.update { it.copy(isLoadingSlots = true, selectedSlot = null) }
            appointmentRepository.getAvailableSlots(doctorId, date.toString())
                .onSuccess { slots ->
                    _uiState.update { state ->
                        if (state.selectedDoctor?.id != doctorId || state.selectedDate != date) {
                            return@update state
                        }
                        state.copy(
                            availableSlots = slots,
                            selectedSlot = slots.firstOrNull(),
                            isLoadingSlots = false,
                        )
                    }
                }
                .onFailure { error ->
                    if (error is CancellationException) throw error
                    SecureLog.warn("[AppointmentsVM] Error loading real slots: ${error.message}")
                    _uiState.update { state ->
                        if (state.selectedDoctor?.id != doctorId || state.selectedDate != date) {
                            return@update state
                        }
                        state.copy(
                            availableSlots = emptyList(),
                            selectedSlot = null,
                            isLoadingSlots = false,
                        )
                    }
                }
        }
    }

    fun dismissBookingMessages() {
        _uiState.update {
            it.copy(
                bookingSuccessMessage = null,
                bookingPaymentMessage = null,
                bookingErrorMessage = null,
                checkoutUrlToLaunch = null,
            )
        }
    }

    fun loadRescheduleSlots(doctorId: String?, date: LocalDate) {
        if (doctorId == null) return
        rescheduleSlotsLoadJob?.cancel()
        rescheduleSlotsLoadJob = viewModelScope.launch {
            _uiState.update { it.copy(rescheduleLoading = true, rescheduleSelectedSlot = null, rescheduleSelectedDate = date) }
            appointmentRepository.getAvailableSlots(doctorId, date.toString())
                .onSuccess { slots ->
                    _uiState.update { state ->
                        if (state.rescheduleSelectedDate != date) return@update state
                        state.copy(
                            rescheduleSlots = slots,
                            rescheduleSelectedSlot = slots.firstOrNull(),
                            rescheduleLoading = false,
                        )
                    }
                }
                .onFailure { error ->
                    if (error is CancellationException) throw error
                    SecureLog.warn("[AppointmentsVM] Error loading reschedule slots: ${error.message}")
                    _uiState.update { state ->
                        if (state.rescheduleSelectedDate != date) return@update state
                        state.copy(
                            rescheduleSlots = emptyList(),
                            rescheduleSelectedSlot = null,
                            rescheduleLoading = false,
                        )
                    }
                }
        }
    }

    fun selectRescheduleDate(date: LocalDate) {
        _uiState.update { it.copy(rescheduleSelectedDate = date, rescheduleSelectedSlot = null) }
    }

    fun selectRescheduleSlot(slot: String) {
        _uiState.update { it.copy(rescheduleSelectedSlot = slot) }
    }

    fun confirmQuickBooking() {
        val state = _uiState.value
        val doctor = state.selectedDoctor ?: run {
            _uiState.update { it.copy(bookingErrorMessage = "appointments_error_doctor_required") }
            return
        }
        val slot = state.selectedSlot ?: run {
            _uiState.update { it.copy(bookingErrorMessage = "appointments_error_slot_required") }
            return
        }

        val consultationFee = doctor.consultationFee
        if (consultationFee == null || consultationFee < 0.0) {
            _uiState.update {
                it.copy(
                    bookingErrorMessage = if (isPortugueseBookingContext(state.careCountry)) {
                        "Este profissional ainda não possui um valor de consulta configurado para agendamento."
                    } else {
                        "Este profesional aún no tiene un arancel configurado para reservar."
                    },
                    bookingSuccessMessage = null,
                    bookingPaymentMessage = null,
                )
            }
            return
        }

        if (_uiState.value.isBooking) return
        _uiState.update {
            it.copy(
                isBooking = true,
                bookingErrorMessage = null,
                bookingPaymentMessage = null,
                bookingSuccessMessage = null,
                checkoutUrlToLaunch = null,
            )
        }

        viewModelScope.launch {
            var createdAppointment: Appointment? = null
            val paymentRequired = consultationFee > 0.0
            try {
                val timeParts = slot.split(":")
                val hour = timeParts.getOrNull(0)?.toIntOrNull() ?: 9
                val minute = timeParts.getOrNull(1)?.toIntOrNull() ?: 0

                val argZone = careZone(state.careCountry)
                val startDateTime = state.selectedDate.atTime(hour, minute).atZone(argZone).toOffsetDateTime()
                val endDateTime = startDateTime.plusMinutes(DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES)

                val startTimeIso = startDateTime.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
                val endTimeIso = endDateTime.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
                val reason = if (state.careCountry == "BR") {
                    "Teleconsulta de ${doctor.specialty} com ${doctor.name}"
                } else {
                    "Videoconsulta de ${doctor.specialty} con ${doctor.name}"
                }

                createdAppointment = appointmentRepository.bookAppointment(
                    doctorId = doctor.id,
                    startTime = startTimeIso,
                    endTime = endTimeIso,
                    type = "telemedicine",
                    reason = reason,
                    paymentRequired = paymentRequired,
                ).getOrThrow()

                val appointment = requireNotNull(createdAppointment)
                val remainingSlots = state.availableSlots.filter { it != slot }

                if (!paymentRequired) {
                    clinicStore.refresh()
                    _uiState.update { current ->
                        current.copy(
                            isBooking = false,
                            isBookingExpanded = false,
                            bookingSuccessMessage = formatBookingSuccessMessage(
                                dateLabel = formatConfirmationDate(state.selectedDate),
                                slot = slot,
                                doctorName = doctor.name,
                                careCountry = state.careCountry,
                            ),
                            bookingPaymentMessage = null,
                            bookingErrorMessage = null,
                            availableSlots = remainingSlots,
                            selectedSlot = remainingSlots.firstOrNull(),
                        )
                    }
                    return@launch
                }

                // Payment is initiated only after the appointment exists in a fail-closed
                // payment_pending state. A failure below must never turn it into a free booking.
                val payment = appointmentRepository.createAppointmentPayment(appointment.id).getOrThrow()
                if (payment.status == "approved") {
                    clinicStore.refresh()
                    _uiState.update { current ->
                        current.copy(
                            isBooking = false,
                            isBookingExpanded = false,
                            bookingSuccessMessage = formatBookingSuccessMessage(
                                dateLabel = formatConfirmationDate(state.selectedDate),
                                slot = slot,
                                doctorName = doctor.name,
                                careCountry = state.careCountry,
                            ),
                            bookingPaymentMessage = null,
                            bookingErrorMessage = null,
                            availableSlots = remainingSlots,
                            selectedSlot = remainingSlots.firstOrNull(),
                        )
                    }
                    return@launch
                }

                val checkoutUrl = payment.checkoutUrl?.takeIf { it.startsWith("https://") }
                val useArBricks = BricksPaymentPolicy.shouldUseBricks(state.careCountry, payment.currency)

                if (useArBricks) {
                    val totalMinor = payment.totalAmountCents ?: Math.round(consultationFee * 100.0)
                    val walletApplied = payment.walletAppliedCents.coerceAtLeast(0L)
                    val amountMinor = payment.externalAmountCents
                        ?: payment.amountCents
                        ?: (totalMinor - walletApplied).coerceAtLeast(0L)
                    appointmentPaymentPollingJob?.cancel()
                    _uiState.update { current ->
                        current.copy(
                            isBooking = false,
                            isBookingExpanded = false,
                            bookingSuccessMessage = null,
                            bookingPaymentMessage = if (walletApplied > 0L) {
                                "Aplicamos tu saldo AutaMedica. Completá la diferencia en Mercado Pago para confirmar el turno."
                            } else {
                                "Tu reserva quedó pendiente de pago. Completá el pago para confirmar el turno."
                            },
                            bookingErrorMessage = null,
                            checkoutUrlToLaunch = null,
                            activeBricksPayment = BricksPaymentSession(
                                context = BricksPaymentContext.APPOINTMENT,
                                referenceId = appointment.id,
                                amountMinor = amountMinor,
                                totalAmountMinor = totalMinor.coerceAtLeast(amountMinor),
                                walletAppliedMinor = walletApplied,
                                currency = "ARS",
                                careCountry = "AR",
                                summaryLabel = doctor.name,
                            ),
                            pendingBricksAppointmentId = appointment.id,
                            pendingBricksFallbackCheckoutUrl = checkoutUrl,
                            pendingBricksDate = state.selectedDate,
                            pendingBricksSlot = slot,
                            pendingBricksDoctorName = doctor.name,
                            availableSlots = remainingSlots,
                            selectedSlot = remainingSlots.firstOrNull(),
                        )
                    }
                    clinicStore.refresh()
                    startAppointmentPaymentPolling(
                        appointmentId = appointment.id,
                        date = state.selectedDate,
                        slot = slot,
                        doctorName = doctor.name,
                        careCountry = state.careCountry,
                    )
                    return@launch
                }

                val validCheckoutUrl = checkoutUrl
                    ?: throw IllegalStateException("appointment_payment_checkout_url_missing")

                appointmentPaymentPollingJob?.cancel()
                _uiState.update { current ->
                    current.copy(
                        isBooking = false,
                        isBookingExpanded = false,
                        bookingSuccessMessage = null,
                        bookingPaymentMessage = if (isPortugueseBookingContext(state.careCountry)) {
                            "Sua reserva está pendente de pagamento. Conclua o pagamento para confirmar a consulta."
                        } else {
                            "Tu reserva quedó pendiente de pago. Completá Mercado Pago para confirmar el turno."
                        },
                        bookingErrorMessage = null,
                        checkoutUrlToLaunch = validCheckoutUrl,
                        availableSlots = remainingSlots,
                        selectedSlot = remainingSlots.firstOrNull(),
                    )
                }
                clinicStore.refresh()
                startAppointmentPaymentPolling(
                    appointmentId = appointment.id,
                    date = state.selectedDate,
                    slot = slot,
                    doctorName = doctor.name,
                    careCountry = state.careCountry,
                )
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (createdAppointment == null && SchedulingConflictException.isSchedulingConflict(e)) {
                    SecureLog.breadcrumb(
                        "appointments.booking",
                        "[AppointmentsVM] Booking slot conflict; refreshing availability",
                    )
                    _uiState.update { current ->
                        current.copy(
                            isBooking = false,
                            isBookingExpanded = true,
                            bookingSuccessMessage = null,
                            bookingPaymentMessage = null,
                            bookingErrorMessage = SCHEDULING_CONFLICT_ERROR_KEY,
                            checkoutUrlToLaunch = null,
                            availableSlots = current.availableSlots.filter { it != slot },
                            selectedSlot = null,
                        )
                    }
                    loadSlotsForDoctorAndDate(doctor.id, state.selectedDate)
                } else {
                    SecureLog.error("[AppointmentsVM] Failed creating booking/payment", e)
                    if (createdAppointment != null && paymentRequired) {
                        clinicStore.refresh()
                        _uiState.update { current ->
                            current.copy(
                                isBooking = false,
                                isBookingExpanded = false,
                                bookingSuccessMessage = null,
                                bookingPaymentMessage = null,
                                bookingErrorMessage = if (isPortugueseBookingContext(state.careCountry)) {
                                    "A reserva ficou pendente. Não foi possível iniciar o pagamento; tente novamente em Consultar."
                                } else {
                                    "La reserva quedó pendiente. No se pudo iniciar el pago; reintentá desde Consultar."
                                },
                            )
                        }
                    } else {
                        _uiState.update {
                            it.copy(
                                isBooking = false,
                                bookingErrorMessage = UiErrorMapper.map(e, "appointments_error_booking"),
                            )
                        }
                    }
                }
            }
        }
    }

    fun clearCheckoutUrl() {
        _uiState.update { it.copy(checkoutUrlToLaunch = null) }
    }

    suspend fun submitBricksPayment(
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> {
        val state = _uiState.value
        val appointmentId = state.pendingBricksAppointmentId
            ?: state.activeBricksPayment?.referenceId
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
                clinicStore.refresh()
                val date = state.pendingBricksDate ?: state.selectedDate
                val slot = state.pendingBricksSlot ?: state.selectedSlot.orEmpty()
                val doctorName = state.pendingBricksDoctorName ?: state.selectedDoctor?.name.orEmpty()
                _uiState.update { current ->
                    current.copy(
                        bookingSuccessMessage = formatBookingSuccessMessage(
                            dateLabel = formatConfirmationDate(date),
                            slot = slot,
                            doctorName = doctorName,
                            careCountry = current.careCountry,
                        ),
                        bookingPaymentMessage = null,
                        bookingErrorMessage = null,
                    )
                }
            } else if (serverStatus in setOf("pending", "in_process", "authorized")) {
                startAppointmentPaymentPolling(
                    appointmentId = appointmentId,
                    date = state.pendingBricksDate ?: state.selectedDate,
                    slot = state.pendingBricksSlot ?: state.selectedSlot.orEmpty(),
                    doctorName = state.pendingBricksDoctorName ?: state.selectedDoctor?.name.orEmpty(),
                    careCountry = state.careCountry,
                )
            }
            submission.copy(
                status = serverStatus,
                reconciled = submission.reconciled || serverStatus == "approved",
            )
        }
    }

    fun fallbackToCheckoutProFromBricks() {
        val state = _uiState.value
        val appointmentId = state.pendingBricksAppointmentId
            ?: state.activeBricksPayment?.referenceId
            ?: return
        val cachedCheckoutUrl = state.pendingBricksFallbackCheckoutUrl?.takeIf { it.startsWith("https://") }
        _uiState.update { it.copy(activeBricksPayment = null) }
        if (cachedCheckoutUrl != null) {
            _uiState.update { current ->
                current.copy(
                    checkoutUrlToLaunch = cachedCheckoutUrl,
                    bookingPaymentMessage = if (isPortugueseBookingContext(current.careCountry)) {
                        "Sua reserva está pendente de pagamento. Conclua o pagamento para confirmar a consulta."
                    } else {
                        "Tu reserva quedó pendiente de pago. Completá Mercado Pago para confirmar el turno."
                    },
                    bookingErrorMessage = null,
                )
            }
            return
        }
        viewModelScope.launch {
            appointmentRepository.createAppointmentPayment(appointmentId)
                .onSuccess { execution ->
                    val url = execution.checkoutUrl?.takeIf { it.startsWith("https://") }
                    if (execution.status == "approved") {
                        clinicStore.refresh()
                        _uiState.update { current ->
                            current.copy(
                                bookingPaymentMessage = null,
                                bookingErrorMessage = null,
                            )
                        }
                    } else if (url != null) {
                        _uiState.update { it.copy(checkoutUrlToLaunch = url, bookingErrorMessage = null) }
                    } else {
                        onCheckoutLaunchFailed()
                    }
                }
                .onFailure {
                    onCheckoutLaunchFailed()
                }
        }
    }

    fun dismissBricksPayment() {
        _uiState.update { it.copy(activeBricksPayment = null) }
    }

    private fun startAppointmentPaymentPolling(
        appointmentId: String,
        date: LocalDate,
        slot: String,
        doctorName: String,
        careCountry: String?,
    ) {
        appointmentPaymentPollingJob?.cancel()
        appointmentPaymentPollingJob = viewModelScope.launch {
            repeat(24) {
                delay(2_500L)
                when (appointmentRepository.getAppointmentPaymentStatus(appointmentId).getOrNull()) {
                    "approved" -> {
                        clinicStore.refresh()
                        _uiState.update { current ->
                            current.copy(
                                bookingSuccessMessage = formatBookingSuccessMessage(
                                    dateLabel = formatConfirmationDate(date),
                                    slot = slot,
                                    doctorName = doctorName,
                                    careCountry = careCountry,
                                ),
                                bookingPaymentMessage = null,
                                bookingErrorMessage = null,
                            )
                        }
                        return@launch
                    }
                    "rejected", "cancelled", "failed" -> {
                        _uiState.update { current ->
                            current.copy(
                                bookingPaymentMessage = if (isPortugueseBookingContext(careCountry)) {
                                    "O pagamento não foi aprovado. A reserva permanece pendente."
                                } else {
                                    "El pago no fue aprobado. La reserva permanece pendiente."
                                },
                            )
                        }
                        clinicStore.refresh()
                        return@launch
                    }
                }
            }
            clinicStore.refresh()
        }
    }

    fun onCheckoutLaunchFailed() {
        _uiState.update {
            it.copy(
                bookingPaymentMessage = null,
                bookingErrorMessage = if (isPortugueseBookingContext(it.careCountry)) {
                    "A reserva continua pendente. Não foi possível abrir o checkout."
                } else {
                    "La reserva sigue pendiente. No se pudo abrir Mercado Pago."
                },
            )
        }
    }

    private fun careZone(country: String?): ZoneId =
        if (country == "BR") ZoneId.of("America/Sao_Paulo")
        else ZoneId.of("America/Argentina/Buenos_Aires")

    private fun careLocale(country: String?): Locale =
        if (country == "BR") Locale.forLanguageTag("pt-BR")
        else Locale.forLanguageTag("es-AR")

    private fun formatConfirmationDate(date: LocalDate): String =
        date.format(
            DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
                .withLocale(careLocale(_uiState.value.careCountry))
        )

    private fun loadUserInfo() {
        viewModelScope.launch {
            val user = authRepository.getCurrentUser()
            clinicStore.syncSessionUser(user?.id)
            if (user != null) {
                _uiState.update { state ->
                    state.copy(userRole = user.role.wireName)
                }
                if (user.role.wireName == "patient") {
                    appointmentRepository.getCareCountry()
                        .onSuccess { country ->
                            _uiState.update { it.copy(careCountry = country, needsCareCountry = country != "AR" && country != "BR") }
                        }
                        .onFailure { error ->
                            _uiState.update { it.copy(bookingErrorMessage = UiErrorMapper.map(error, "appointments_error_country_lookup")) }
                        }
                }
            }
        }
    }
}

internal fun isPortugueseBookingContext(
    careCountry: String?,
    locale: Locale = Locale.getDefault(),
): Boolean = careCountry.equals("BR", ignoreCase = true) ||
    (careCountry.isNullOrBlank() && locale.language.equals("pt", ignoreCase = true))

internal fun formatBookingSuccessMessage(
    dateLabel: String,
    slot: String,
    doctorName: String,
    careCountry: String?,
    locale: Locale = Locale.getDefault(),
): String = if (isPortugueseBookingContext(careCountry, locale)) {
    "Consulta confirmada para $dateLabel às $slot h com $doctorName!"
} else {
    "¡Turno confirmado para el $dateLabel a las $slot hs con $doctorName!"
}

internal fun formatRescheduleSuccessMessage(
    dateLabel: String,
    slot: String,
    careCountry: String?,
    locale: Locale = Locale.getDefault(),
): String = if (isPortugueseBookingContext(careCountry, locale)) {
    "Consulta reagendada para $dateLabel às $slot h."
} else {
    "Turno reprogramado correctamente para el $dateLabel a las $slot hs."
}

internal fun formatCancelSuccessMessage(
    careCountry: String?,
    locale: Locale = Locale.getDefault(),
): String = if (isPortugueseBookingContext(careCountry, locale)) {
    "Consulta cancelada com sucesso."
} else {
    "Turno cancelado correctamente."
}
