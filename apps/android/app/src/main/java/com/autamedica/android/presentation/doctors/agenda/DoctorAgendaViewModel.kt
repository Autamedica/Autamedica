package com.autamedica.android.presentation.doctors.agenda

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.repository.loadDoctorSession
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentTransitionRules
import com.autamedica.android.domain.model.DoctorAvailabilitySlot
import com.autamedica.android.domain.model.DoctorOnDutyPharmacyState
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.SchedulingConflictException
import com.autamedica.android.domain.model.selectUnreadPaidAppointmentNotices
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.PharmacyOnDemandRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import androidx.annotation.StringRes
import com.autamedica.android.R
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import javax.inject.Inject

enum class AgendaFilter(@StringRes val labelResId: Int, val label: String) {
    ALL(R.string.doctor_agenda_filter_all, "Todo"),
    TODAY(R.string.doctor_agenda_filter_today, "Hoy"),
    UPCOMING(R.string.doctor_agenda_filter_upcoming, "Próximos"),
}

enum class SaveStatus {
    IDLE,
    SAVING,
    SAVED,
    ERROR,
}

data class DoctorAgendaUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val doctorId: String = "",
    val access: DoctorAccess = DoctorAccess.loading(),
    val savedSlots: List<DoctorAvailabilitySlot> = emptyList(),
    val availabilityReadFailed: Boolean = false,
    val appointments: List<Appointment> = emptyList(),
    val patientNames: Map<String, String> = emptyMap(),
    val patientContexts: Map<String, PatientClinicalContext> = emptyMap(),
    val isContextLoading: Boolean = false,
    val availabilitySlots: List<DoctorAvailabilitySlot> = emptyList(),
    val isAvailabilityOpen: Boolean = false,
    val availabilitySaveStatus: SaveStatus = SaveStatus.IDLE,
    val availabilityError: String? = null,
    val selectedAppointment: Appointment? = null,
    val isDetailsSheetOpen: Boolean = false,
    val selectedFilter: AgendaFilter = AgendaFilter.ALL,
    val selectedDate: LocalDate = LocalDate.now(),
    val showWaffleCalendar: Boolean = false,
    val isTimelineView: Boolean = true,
    val isCreateSheetOpen: Boolean = false,
    val createSheetInitialTime: String = "09:00",
    val isSubmittingAppointment: Boolean = false,
    @StringRes val createAppointmentErrorResId: Int? = null,
    val doctorPatients: List<PatientSummary> = emptyList(),
    val pharmacyOnDutyState: DoctorOnDutyPharmacyState = DoctorOnDutyPharmacyState(),
    val claimingPharmacyRequestId: String? = null,
    val liveAttendanceStates: Map<String, LiveAttendanceState> = emptyMap(),
    val paidAppointmentNotices: List<PortalNotification> = emptyList(),
    val isReconfirmingPresence: Boolean = false,
    val presenceLastConfirmedAt: String? = null,
    val presenceError: String? = null,
    val error: String? = null,
) {
    val canCreateAppointment: Boolean
        get() = access.canPractice && doctorId.isNotBlank() && doctorId == access.profile?.id &&
            !isLoading && !isRefreshing && !availabilityReadFailed &&
            availabilitySaveStatus != SaveStatus.SAVING && savedSlots.any { it.isBookable() }

    val currentTurno: Appointment?
        get() = currentTurnoFor(
            today = LocalDate.now(ZoneId.systemDefault()),
            nowDt = OffsetDateTime.now(),
            zone = ZoneId.systemDefault(),
        )

    internal fun currentTurnoFor(
        today: LocalDate,
        nowDt: OffsetDateTime,
        zone: ZoneId = ZoneId.systemDefault(),
    ): Appointment? {
        val todayAppointments = appointments.filter { appt ->
            agendaLocalDate(appt.startTime, zone) == today &&
                appt.status != AppointmentStatus.CANCELLED &&
                appt.status != AppointmentStatus.COMPLETED &&
                appt.status != AppointmentStatus.NO_SHOW
        }.sortedBy { parseAgendaLocalDateTime(it.startTime, zone)?.toInstant()?.toEpochMilli() ?: Long.MAX_VALUE }

        val inProgress = todayAppointments.find { it.status == AppointmentStatus.IN_PROGRESS }
        if (inProgress != null) return inProgress

        val upcoming = todayAppointments.find {
            runCatching {
                OffsetDateTime.parse(it.startTime).isAfter(nowDt.minusMinutes(30))
            }.getOrDefault(false)
        }
        return upcoming ?: todayAppointments.firstOrNull()
    }

    val filteredAppointments: List<Appointment>
        get() = filteredAppointmentsFor(
            nowDt = OffsetDateTime.now(),
            zone = ZoneId.systemDefault(),
        )

    internal fun filteredAppointmentsFor(
        nowDt: OffsetDateTime,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<Appointment> {
        val list = appointments.filter { appt ->
            agendaLocalDate(appt.startTime, zone) == selectedDate
        }

        return list.sortedWith { a, b ->
            val aSort = getAppointmentSortBucket(a, nowDt)
            val bSort = getAppointmentSortBucket(b, nowDt)
            if (aSort != bSort) aSort - bSort
            else {
                val aInstant = parseAgendaLocalDateTime(a.startTime, zone)?.toInstant()
                val bInstant = parseAgendaLocalDateTime(b.startTime, zone)?.toInstant()
                if (aInstant != null && bInstant != null) aInstant.compareTo(bInstant)
                else a.startTime.compareTo(b.startTime)
            }
        }
    }

    private fun getAppointmentSortBucket(appt: Appointment, nowDt: OffsetDateTime): Int {
        val startDt = runCatching { OffsetDateTime.parse(appt.startTime) }.getOrNull()
        val isFutureOrRecent = startDt?.isAfter(nowDt.minusMinutes(30)) ?: false

        return when {
            appt.status == AppointmentStatus.IN_PROGRESS -> 0
            (appt.status == AppointmentStatus.SCHEDULED || appt.status == AppointmentStatus.CONFIRMED) && isFutureOrRecent -> 1
            appt.status == AppointmentStatus.SCHEDULED || appt.status == AppointmentStatus.CONFIRMED -> 2
            appt.status == AppointmentStatus.CANCELLED || appt.status == AppointmentStatus.COMPLETED || appt.status == AppointmentStatus.NO_SHOW -> 4
            else -> 3
        }
    }
}

private fun DoctorAvailabilitySlot.isBookable() =
    isActive && dayOfWeek in 0..6 && startTime < endTime && slotDuration > 0

@HiltViewModel
class DoctorAgendaViewModel @Inject constructor(
    private val appointmentRepository: AppointmentRepository,
    private val doctorRepository: DoctorRepository,
    private val authRepository: AuthRepository,
    private val pharmacyOnDemandRepository: PharmacyOnDemandRepository,
    private val pharmacyDispatchRepository: PharmacyDispatchRepository? = null,
    private val telemedicineRepository: TelemedicineRepository? = null,
    private val notificationRepository: NotificationRepository? = null,
) : ViewModel() {

    private val _uiState = MutableStateFlow(DoctorAgendaUiState())
    val uiState: StateFlow<DoctorAgendaUiState> = _uiState.asStateFlow()

    private var identityJob: Job? = null
    private var appointmentsJob: Job? = null
    private var availabilityJob: Job? = null
    private var notificationsJob: Job? = null
    private var pendingFocusAppointmentId: String? = null

    init {
        loadInitialData()
        observePharmacyDuty()
    }

    private fun observePharmacyDuty() {
        viewModelScope.launch {
            pharmacyOnDemandRepository.observeOnDutyState().collect { state ->
                _uiState.update { it.copy(pharmacyOnDutyState = state) }
            }
        }
        viewModelScope.launch {
            pharmacyOnDemandRepository.getOnDutyStatus()
        }
    }

    fun togglePharmacyOnDuty(onDuty: Boolean) {
        if (onDuty && !_uiState.value.pharmacyOnDutyState.guardApproved) {
            return
        }
        viewModelScope.launch {
            pharmacyOnDemandRepository.toggleOnDuty(onDuty)
                .onFailure { error ->
                    SecureLog.error("[DoctorAgenda] Failed toggling pharmacy on duty", error)
                    _uiState.update {
                        it.copy(error = UiErrorMapper.map(error, copyForDoctor("No se pudo actualizar el estado de guardia", "Não foi possível atualizar o plantão")))
                    }
                }
        }
    }

    fun claimPharmacyRequest(requestId: String, onNavigateToCall: (String) -> Unit) {
        viewModelScope.launch {
            _uiState.update { it.copy(claimingPharmacyRequestId = requestId) }
            pharmacyOnDemandRepository.claimRequest(requestId)
                .onSuccess { result ->
                    _uiState.update { it.copy(claimingPharmacyRequestId = null, error = null) }
                    onNavigateToCall(result.roomId)
                }
                .onFailure { error ->
                    SecureLog.error("[DoctorAgenda] Failed claiming request $requestId", error)
                    _uiState.update { it.copy(claimingPharmacyRequestId = null, error = UiErrorMapper.map(error, copyForDoctor("No se pudo aceptar la solicitud", "Não foi possível aceitar a solicitação"))) }
                }
        }
    }

    fun reconfirmPresence() {
        val state = _uiState.value
        val dispatchRepo = pharmacyDispatchRepository ?: return
        if (!state.access.canPractice || state.doctorId.isBlank() || state.isReconfirmingPresence) return

        _uiState.update { it.copy(isReconfirmingPresence = true, presenceError = null) }
        viewModelScope.launch {
            dispatchRepo.reconfirmDoctorPresence()
                .onSuccess { confirmation ->
                    if (_uiState.value.doctorId != state.doctorId) return@onSuccess
                    _uiState.update { current ->
                        current.copy(
                            isReconfirmingPresence = false,
                            presenceLastConfirmedAt = confirmation.lastSeenAt,
                            presenceError = null,
                        )
                    }
                    if (_uiState.value.pharmacyOnDutyState.isOnDuty) {
                        runCatching { dispatchRepo.sendDoctorHeartbeat(state.doctorId) }
                    }
                }
                .onFailure {
                    if (_uiState.value.doctorId != state.doctorId) return@onFailure
                    _uiState.update { current ->
                        current.copy(
                            isReconfirmingPresence = false,
                            presenceError = copyForDoctor(
                                "No se pudo reconfirmar tu presencia",
                                "Não foi possível reconfirmar sua presença",
                            ),
                        )
                    }
                }
        }
    }

    fun markPaidAppointmentNoticeRead(notificationId: String) {
        if (notificationId.isBlank()) return
        _uiState.update { state ->
            state.copy(
                paidAppointmentNotices = state.paidAppointmentNotices.filterNot { it.id == notificationId },
            )
        }
        viewModelScope.launch {
            notificationRepository?.markAsRead(notificationId)
        }
    }

    fun refresh() {
        _uiState.update { it.copy(isRefreshing = true) }
        loadInitialData()
        viewModelScope.launch {
            pharmacyOnDemandRepository.getOnDutyStatus()
        }
    }

    fun toggleAvailabilityOpen() {
        _uiState.update { it.copy(isAvailabilityOpen = !it.isAvailabilityOpen) }
    }

    fun addSlot(dayOfWeek: Int) {
        val newSlot = DoctorAvailabilitySlot(
            dayOfWeek = dayOfWeek,
            startTime = "09:00",
            endTime = "17:00",
            slotDuration = 30,
        )
        _uiState.update {
            it.copy(
                availabilitySlots = it.availabilitySlots + newSlot,
                availabilitySaveStatus = SaveStatus.IDLE,
                availabilityError = null,
            )
        }
    }

    fun removeSlot(index: Int) {
        _uiState.update {
            val updated = it.availabilitySlots.filterIndexed { i, _ -> i != index }
            it.copy(
                availabilitySlots = updated,
                availabilitySaveStatus = SaveStatus.IDLE,
            )
        }
    }

    fun updateSlot(index: Int, startTime: String, endTime: String) {
        _uiState.update { state ->
            val updated = state.availabilitySlots.mapIndexed { i, slot ->
                if (i == index) slot.copy(startTime = startTime, endTime = endTime)
                else slot
            }
            state.copy(
                availabilitySlots = updated,
                availabilitySaveStatus = SaveStatus.IDLE,
                availabilityError = null,
            )
        }
    }

    fun applyTemplate(template: String) {
        val days = listOf(1, 2, 3, 4, 5) // Lun-Vie
        val (start, end) = if (template == "weekdays_half") "08:00" to "13:00" else "09:00" to "18:00"
        val newSlots = days.map { d ->
            DoctorAvailabilitySlot(
                dayOfWeek = d,
                startTime = start,
                endTime = end,
                slotDuration = 30,
            )
        }
        _uiState.update {
            it.copy(
                availabilitySlots = newSlots,
                availabilitySaveStatus = SaveStatus.IDLE,
                availabilityError = null,
            )
        }
    }

    private fun copyForDoctor(es: String, pt: String) =
        if (_uiState.value.access.profile?.countryCode == "BR") pt else es

    fun saveAvailability() {
        if (!_uiState.value.access.canPractice || _uiState.value.availabilityReadFailed) return
        val slots = _uiState.value.availabilitySlots
        if (slots.isEmpty()) {
            _uiState.update { it.copy(availabilityError = copyForDoctor("Agregá al menos un bloque horario", "Adicione pelo menos uma faixa de horário")) }
            return
        }

        // Validate start < end
        for (slot in slots) {
            if (slot.startTime >= slot.endTime) {
                _uiState.update {
                    it.copy(availabilityError = copyForDoctor("La hora de inicio debe ser anterior a la de fin", "O início deve ser anterior ao fim"))
                }
                return
            }
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    availabilitySaveStatus = SaveStatus.SAVING,
                    availabilityError = null,
                )
            }

            val doctorId = _uiState.value.doctorId
            doctorRepository.saveDoctorAvailability(doctorId, slots)
                .onSuccess {
                    if (_uiState.value.doctorId != doctorId) return@onSuccess
                    _uiState.update { it.copy(availabilitySaveStatus = SaveStatus.SAVED) }
                    loadAvailability()
                    delay(3000)
                    _uiState.update { it.copy(availabilitySaveStatus = SaveStatus.IDLE) }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            savedSlots = emptyList(),
                            availabilitySaveStatus = SaveStatus.ERROR,
                            availabilityError = UiErrorMapper.map(error, copyForDoctor("No se pudo guardar la disponibilidad", "Não foi possível salvar a disponibilidade")),
                        )
                    }
                }
        }
    }

    fun setFilter(filter: AgendaFilter) {
        _uiState.update { it.copy(selectedFilter = filter) }
    }

    fun selectDate(date: LocalDate?) {
        _uiState.update { it.copy(selectedDate = date ?: LocalDate.now()) }
    }

    fun toggleViewMode() {
        _uiState.update { it.copy(isTimelineView = !it.isTimelineView) }
    }

    fun openCreateAppointment(initialTime: String? = null) {
        if (!_uiState.value.canCreateAppointment) return
        _uiState.update {
            it.copy(
                isCreateSheetOpen = true,
                createSheetInitialTime = initialTime ?: "09:00",
                createAppointmentErrorResId = null,
            )
        }
        loadPatients()
    }

    fun closeCreateAppointment() {
        _uiState.update {
            it.copy(
                isCreateSheetOpen = false,
                createAppointmentErrorResId = null,
            )
        }
    }

    fun clearCreateAppointmentError() {
        if (_uiState.value.createAppointmentErrorResId != null) {
            _uiState.update { it.copy(createAppointmentErrorResId = null) }
        }
    }

    fun createDoctorAppointment(
        patientId: String?,
        guestName: String?,
        guestPhone: String?,
        startTime: String,
        endTime: String,
        type: String,
        reason: String?,
    ) {
        val state = _uiState.value
        if (!state.canCreateAppointment || !state.isCreateSheetOpen || state.isSubmittingAppointment) return
        val doctorId = state.doctorId
        _uiState.update { it.copy(isSubmittingAppointment = true, createAppointmentErrorResId = null) }
        viewModelScope.launch {
            val access = doctorRepository.loadDoctorSession(authRepository).access
            ensureActive()
            if (!access.canPractice || access.profile?.id != doctorId) {
                _uiState.value = DoctorAgendaUiState(
                    isLoading = false,
                    access = if (access.canPractice) DoctorAccess.error(DoctorAccessError.IDENTITY) else access,
                )
                return@launch
            }
            val availability = doctorRepository.getDoctorAvailability(doctorId)
            ensureActive()
            if (_uiState.value.access !== state.access || !_uiState.value.isCreateSheetOpen) {
                _uiState.update { it.copy(isSubmittingAppointment = false) }
                return@launch
            }
            if (availability.getOrNull()?.any { it.isBookable() } != true) {
                _uiState.update {
                    it.copy(
                        savedSlots = emptyList(), availabilitySlots = emptyList(), isAvailabilityOpen = true,
                        availabilityReadFailed = availability.isFailure,
                        isSubmittingAppointment = false, isCreateSheetOpen = false,
                    )
                }
                return@launch
            }
            appointmentRepository.createDoctorAppointment(
                doctorId = doctorId,
                patientId = patientId,
                startTime = startTime,
                endTime = endTime,
                type = type,
                notes = reason,
                guestName = guestName,
                guestPhone = guestPhone,
            ).onSuccess {
                _uiState.update {
                    it.copy(
                        isSubmittingAppointment = false,
                        isCreateSheetOpen = false,
                        createAppointmentErrorResId = null,
                    )
                }
                loadAppointments()
            }.onFailure { err ->
                if (SchedulingConflictException.isSchedulingConflict(err)) {
                    SecureLog.breadcrumb(
                        "appointments.doctor_create",
                        "[DoctorAgenda] Slot conflict creating appointment (SCHEDULING_CONFLICT)",
                    )
                } else {
                    SecureLog.error("[DoctorAgenda] Failed creating appointment", err)
                }
                _uiState.update {
                    it.copy(
                        isSubmittingAppointment = false,
                        createAppointmentErrorResId = mapCreateAppointmentErrorResId(err),
                    )
                }
            }
        }
    }

    fun loadPatients() {
        val doctorId = _uiState.value.doctorId
        if (doctorId.isBlank() || _uiState.value.doctorPatients.isNotEmpty()) return

        viewModelScope.launch {
            doctorRepository.getDoctorPatients(doctorId).onSuccess { patients ->
                _uiState.update { it.copy(doctorPatients = patients) }
            }
        }
    }

    fun toggleWaffleCalendar() {
        _uiState.update { it.copy(showWaffleCalendar = !it.showWaffleCalendar) }
    }

    fun focusAppointment(appointmentId: String) {
        val normalized = appointmentId.trim().takeIf { it.isNotBlank() } ?: return
        pendingFocusAppointmentId = normalized
        val state = _uiState.value
        if (!state.isLoading && state.access.canPractice) {
            resolvePendingFocusedAppointment(normalized)
        }
    }

    fun selectAppointment(appointment: Appointment?) {
        _uiState.update {
            it.copy(
                selectedAppointment = appointment,
                isDetailsSheetOpen = appointment != null,
            )
        }
        if (appointment?.patientId != null) {
            loadPatientContext(appointment.patientId)
        }
    }

    fun closeDetailsSheet() {
        _uiState.update {
            it.copy(
                selectedAppointment = null,
                isDetailsSheetOpen = false,
            )
        }
    }

    fun updateAppointmentStatus(appointmentId: String, newStatus: AppointmentStatus) {
        viewModelScope.launch {
            val currentAppointment = _uiState.value.appointments.find { it.id == appointmentId }
            if (currentAppointment == null) {
                SecureLog.warn("[DoctorAgenda] Appointment $appointmentId not found in local list")
                return@launch
            }
            if (!AppointmentTransitionRules.isTransitionAllowed(currentAppointment.status, newStatus)) {
                SecureLog.warn("[DoctorAgenda] Invalid transition ${currentAppointment.status} -> $newStatus for $appointmentId")
                return@launch
            }
            appointmentRepository.updateAppointmentStatus(appointmentId, newStatus)
                .onSuccess {
                    _uiState.update { state ->
                        val updatedList = state.appointments.map { apt ->
                            if (apt.id == appointmentId) apt.copy(status = newStatus)
                            else apt
                        }
                        val updatedSelected = if (state.selectedAppointment?.id == appointmentId) {
                            state.selectedAppointment.copy(status = newStatus)
                        } else {
                            state.selectedAppointment
                        }
                        state.copy(
                            appointments = updatedList,
                            selectedAppointment = updatedSelected,
                            liveAttendanceStates = state.liveAttendanceStates - appointmentId,
                        )
                    }
                    refreshLiveAttendance()
                }
                .onFailure { err ->
                    SecureLog.error("[DoctorAgenda] Failed updating appointment status", err)
                }
        }
    }

    fun getPatientName(
        appointment: Appointment,
        fallbackRegistered: String = "Paciente Registrado",
        fallbackGuest: String = "Invitado Externo",
    ): String {
        val notes = appointment.notes.orEmpty()
        if (appointment.patientId == null && notes.contains("[INVITADO:")) {
            val match = Regex("\\[INVITADO:\\s*([^\\]]+)\\]").find(notes)
            if (match != null) return match.groupValues[1].trim()
        }
        return _uiState.value.patientNames[appointment.id]
            ?: if (appointment.patientId != null) fallbackRegistered else fallbackGuest
    }

    private fun loadInitialData() {
        identityJob?.cancel()
        availabilityJob?.cancel()
        appointmentsJob?.cancel()
        notificationsJob?.cancel()
        _uiState.update {
            it.copy(
                isLoading = true, access = DoctorAccess.loading(), doctorId = "",
                isReconfirmingPresence = false, presenceError = null, presenceLastConfirmedAt = null,
                paidAppointmentNotices = emptyList(), liveAttendanceStates = emptyMap(),
                savedSlots = emptyList(), isCreateSheetOpen = false, isSubmittingAppointment = false,
            )
        }
        identityJob = viewModelScope.launch {
            val access = doctorRepository.loadDoctorSession(authRepository).access
            ensureActive()
            val profile = access.profile
            if (!access.canPractice || profile == null || profile.id.isBlank()) {
                _uiState.value = DoctorAgendaUiState(access = access, isLoading = false)
                return@launch
            }
            _uiState.update { it.copy(doctorId = profile.id, access = access) }
            observeAgendaUpdates(profile.userId)
            loadAppointments()
            loadAvailability()
        }
    }

    private fun observeAgendaUpdates(userId: String) {
        notificationsJob?.cancel()
        notificationsJob = viewModelScope.launch {
            launch {
                pharmacyDispatchRepository?.observeAgendaConfirmation(userId)?.collect { timestamp ->
                    _uiState.update { it.copy(presenceLastConfirmedAt = timestamp) }
                }
            }
            val repo = notificationRepository ?: return@launch
            launch {
                runCatching { repo.getNotifications() }
            }
            repo.observeNotifications().collect { notifications ->
                _uiState.update { state ->
                    state.copy(
                        paidAppointmentNotices = selectUnreadPaidAppointmentNotices(notifications, userId),
                    )
                }
            }
        }
    }

    private fun loadAppointments() {
        if (!_uiState.value.access.canPractice) return
        appointmentsJob?.cancel()
        appointmentsJob = viewModelScope.launch {
            appointmentRepository.getUpcomingAppointments()
                .onSuccess { appts ->
                    // Resolve patient names
                    val patientIds = appts.mapNotNull { it.patientId }.distinct()
                    val resolvedNames = if (patientIds.isNotEmpty()) {
                        doctorRepository.resolvePatientNames(patientIds).getOrDefault(emptyMap())
                    } else emptyMap()

                    ensureActive()
                    val nameMap = mutableMapOf<String, String>()
                    for (appt in appts) {
                        if (appt.patientId != null && resolvedNames.containsKey(appt.patientId)) {
                            nameMap[appt.id] = resolvedNames[appt.patientId].orEmpty()
                        } else if (appt.notes?.contains("[INVITADO:") == true) {
                            val match = Regex("\\[INVITADO:\\s*([^\\]]+)\\]").find(appt.notes)
                            if (match != null) {
                                nameMap[appt.id] = match.groupValues[1].trim()
                            }
                        }
                    }

                    _uiState.update {
                        it.copy(
                            appointments = appts,
                            patientNames = nameMap,
                            liveAttendanceStates = emptyMap(),
                            isLoading = false,
                            isRefreshing = false,
                            error = null,
                        )
                    }

                    // Pre-load context for hero current turno
                    _uiState.value.currentTurno?.patientId?.let { pid ->
                        loadPatientContext(pid)
                    }

                    pendingFocusAppointmentId?.let { targetId ->
                        resolvePendingFocusedAppointment(targetId)
                    }
                    refreshLiveAttendance()
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isRefreshing = false,
                            error = UiErrorMapper.map(error, copyForDoctor("No se pudo cargar la agenda médica", "Não foi possível carregar a agenda médica")),
                        )
                    }
                }
        }
    }

    private fun loadAvailability() {
        val doctorId = _uiState.value.doctorId
        if (doctorId.isBlank()) return
        availabilityJob?.cancel()
        availabilityJob = viewModelScope.launch {
            val result = doctorRepository.getDoctorAvailability(doctorId)
            ensureActive()
            if (doctorId != _uiState.value.doctorId) return@launch
            val slots = result.getOrDefault(emptyList()).filter { it.isBookable() }
            _uiState.update {
                it.copy(
                    availabilitySlots = slots,
                    savedSlots = slots,
                    isAvailabilityOpen = slots.isEmpty(),
                    availabilityReadFailed = result.isFailure,
                )
            }
        }
    }

    private fun resolvePendingFocusedAppointment(appointmentId: String) {
        val existing = _uiState.value.appointments.find { it.id == appointmentId }
        if (existing != null) {
            focusResolvedAppointment(existing)
            return
        }
        viewModelScope.launch {
            appointmentRepository.getAppointmentById(appointmentId)
                .onSuccess { fetched ->
                    ensureActive()
                    if (pendingFocusAppointmentId != appointmentId) return@onSuccess
                    val resolvedPatientName = fetched.patientId?.let { pid ->
                        doctorRepository.resolvePatientNames(listOf(pid)).getOrNull()?.get(pid)
                    }
                    _uiState.update { state ->
                        val mergedAppointments = if (state.appointments.any { it.id == fetched.id }) {
                            state.appointments
                        } else {
                            state.appointments + fetched
                        }
                        val mergedNames = if (!resolvedPatientName.isNullOrBlank()) {
                            state.patientNames + (fetched.id to resolvedPatientName)
                        } else {
                            state.patientNames
                        }
                        state.copy(
                            appointments = mergedAppointments,
                            patientNames = mergedNames,
                        )
                    }
                    focusResolvedAppointment(fetched)
                    refreshLiveAttendance()
                }
                .onFailure { error ->
                    if (error is CancellationException) throw error
                    SecureLog.warn("[DoctorAgenda] Could not resolve focused appointment", error)
                    if (pendingFocusAppointmentId == appointmentId) {
                        pendingFocusAppointmentId = null
                    }
                }
        }
    }

    private fun focusResolvedAppointment(appointment: Appointment) {
        pendingFocusAppointmentId = null
        val targetDate = agendaLocalDate(appointment.startTime) ?: _uiState.value.selectedDate
        _uiState.update { state ->
            state.copy(
                selectedDate = targetDate,
                selectedAppointment = appointment,
                isDetailsSheetOpen = true,
            )
        }
        appointment.patientId?.let { pid ->
            loadPatientContext(pid)
        }
    }

    private fun loadPatientContext(patientId: String) {
        if (_uiState.value.patientContexts.containsKey(patientId)) return

        viewModelScope.launch {
            _uiState.update { it.copy(isContextLoading = true) }
            doctorRepository.getPatientClinicalContext(patientId)
                .onSuccess { ctx ->
                    _uiState.update { state ->
                        state.copy(
                            patientContexts = state.patientContexts + (patientId to ctx),
                            isContextLoading = false,
                        )
                    }
                }
                .onFailure {
                    _uiState.update { it.copy(isContextLoading = false) }
                }
        }
    }

    suspend fun refreshLiveAttendance() {
        val repo = telemedicineRepository ?: return
        val snapshot = _uiState.value
        if (!snapshot.access.canPractice || snapshot.appointments.isEmpty()) return
        val states = repo.getLiveAttendanceStates(snapshot.appointments).getOrDefault(emptyMap())
        _uiState.update { current ->
            if (current.doctorId != snapshot.doctorId || current.appointments !== snapshot.appointments) {
                current
            } else {
                current.copy(liveAttendanceStates = states)
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        notificationsJob?.cancel()
        notificationsJob = null
    }
}

@StringRes
internal fun mapCreateAppointmentErrorResId(error: Throwable): Int {
    val message = error.message.orEmpty().lowercase()
    return when {
        message.contains("appointments_doctor_no_overlap") ||
            message.contains("23p01") ||
            message.contains("overlap") ||
            message.contains("conflict") -> R.string.doctor_agenda_create_error_overlap
        message.contains("care_country") -> R.string.doctor_agenda_create_error_country
        message.contains("42501") ||
            message.contains("row-level security") ||
            message.contains("permission") ||
            message.contains("not approved") -> R.string.doctor_agenda_create_error_permission
        else -> R.string.doctor_agenda_create_error_generic
    }
}
