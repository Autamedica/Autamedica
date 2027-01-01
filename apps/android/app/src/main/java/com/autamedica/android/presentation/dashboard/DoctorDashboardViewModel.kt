package com.autamedica.android.presentation.dashboard

import android.content.Context
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.service.DoctorDutyHeartbeatService
import com.autamedica.android.service.IncomingCallNotificationManager
import com.google.firebase.messaging.FirebaseMessaging
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.tasks.await
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.ChatStatus
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.DoctorActivationChecklist
import com.autamedica.android.domain.model.normalizeDoctorWhatsAppPhone
import com.autamedica.android.domain.model.resolveDoctorActivationChecklist
import com.autamedica.android.domain.repository.loadDoctorSession
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withTimeoutOrNull
import com.autamedica.android.domain.model.DoctorStats
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.MedicalChat
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import com.autamedica.android.domain.model.selectUnreadPaidAppointmentNotices
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.ChatRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.update
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.DoctorOnDutyPharmacyState
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import java.time.OffsetDateTime
import java.time.ZoneId
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

data class DoctorDashboardUiState(
    val access: DoctorAccess = DoctorAccess.loading(),
    val stats: DoctorStats = DoctorStats(),
    val statsAvailable: Boolean = false,
    val todayAppointments: List<Appointment> = emptyList(),
    val joinableAppointmentIds: Set<String> = emptySet(),
    val liveAttendanceStates: Map<String, LiveAttendanceState> = emptyMap(),
    val paidAppointmentNotices: List<PortalNotification> = emptyList(),
    val isReconfirmingPresence: Boolean = false,
    val presenceLastConfirmedAt: String? = null,
    val presenceError: String? = null,
    val unreadMessagesCount: Int = 0,
    val urgentChats: List<MedicalChat> = emptyList(),
    val recentPatients: List<PatientSummary> = emptyList(),
    val patientNames: Map<String, String> = emptyMap(),
    val patientsMap: Map<String, PatientSummary> = emptyMap(),
    val pharmacyOnDutyState: DoctorOnDutyPharmacyState = DoctorOnDutyPharmacyState(),
    val claimingPharmacyRequestId: String? = null,
    val claimErrorMessage: String? = null,
    val acceptedDispatchRequestId: String? = null,
    val acceptedDispatchRoomId: String? = null,
    val simulatedDispatchAlert: PharmacyDispatchRequest? = null,
    val activelyDispatchedPatientId: String? = null,
    val liveWaitingQueue: List<QueuedPatient> = emptyList(),
    val dismissedRequestIds: Set<String> = emptySet(),
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val error: String? = null,
    val telemedicineError: String? = null,
    val userId: String = "",
    val userName: String = "",
    val userAvatarUrl: String? = null,
    val userPhone: String? = null,
    val sssMatriculaNacional: String? = null,
    val isSavingWhatsAppPhone: Boolean = false,
    val whatsAppPhoneError: String? = null,
    val doctorId: String = "",
) {
    val doctorProfile get() = access.profile
    val guardApproved get() = access.canPractice
    val activationChecklist: DoctorActivationChecklist
        get() = resolveDoctorActivationChecklist(
            access = access,
            phone = userPhone,
            sssMatriculaNacional = sssMatriculaNacional,
        )
}

@HiltViewModel
class DoctorDashboardViewModel @Inject constructor(
    private val doctorRepository: DoctorRepository,
    private val appointmentRepository: AppointmentRepository,
    private val authRepository: AuthRepository,
    private val telemedicineRepository: TelemedicineRepository,
    private val chatRepository: ChatRepository,
    private val pharmacyDispatchRepository: PharmacyDispatchRepository,
    private val connectivityObserver: com.autamedica.android.util.ConnectivityObserver,
    @IoDispatcher private val ioDispatcher: CoroutineDispatcher,
    @ApplicationContext private val applicationContext: Context? = null,
    private val notificationRepository: NotificationRepository? = null,
    private val profileRepository: ProfileRepository? = null,
) : ViewModel() {

    private val _uiState = MutableStateFlow(DoctorDashboardUiState())
    val uiState: StateFlow<DoctorDashboardUiState> = _uiState.asStateFlow()

    private val _dismissedRequestIds = MutableStateFlow<Set<String>>(emptySet())
    private val _isOnDuty = MutableStateFlow(false)
    private var incomingOffersJob: Job? = null
    private var loadJob: Job? = null
    private var dutyJob: Job? = null
    private var chatsJob: Job? = null
    private var notificationsJob: Job? = null

    init {
        observeAuthSession()
        loadAll()
    }

    private fun observeAuthSession() {
        viewModelScope.launch {
            var lastAuthenticatedUserId: String? = null
            authRepository.observeSession().collect { user ->
                val currentUserId = user?.id?.takeIf { it.isNotBlank() }
                val sessionEndedOrSwitched = when {
                    user == null || user.role != UserRole.DOCTOR || currentUserId == null -> true
                    lastAuthenticatedUserId != null && lastAuthenticatedUserId != currentUserId -> true
                    else -> false
                }
                if (sessionEndedOrSwitched) {
                    val hasActiveDoctorWork = lastAuthenticatedUserId != null ||
                        _uiState.value.doctorId.isNotBlank() ||
                        _uiState.value.userId.isNotBlank() ||
                        loadJob?.isActive == true
                    if (hasActiveDoctorWork) {
                        teardownDoctorSessionState()
                    }
                    lastAuthenticatedUserId = null
                } else {
                    lastAuthenticatedUserId = currentUserId
                }
            }
        }
    }

    private fun teardownDoctorSessionState() {
        loadJob?.cancel()
        loadJob = null
        dutyJob?.cancel()
        dutyJob = null
        chatsJob?.cancel()
        chatsJob = null
        notificationsJob?.cancel()
        notificationsJob = null
        incomingOffersJob?.cancel()
        incomingOffersJob = null
        stopGuardFcmRegistration()
        stopHeartbeat()
        stopPersistentGuardHeartbeat()
        _isOnDuty.value = false
        _uiState.value = DoctorDashboardUiState(
            access = DoctorAccess.error(DoctorAccessError.SESSION),
            isLoading = false,
            isRefreshing = false,
        )
    }

    fun refresh() {
        _uiState.update { it.copy(isRefreshing = true) }
        loadAll()
    }

    private fun loadAll() {
        loadJob?.cancel()
        dutyJob?.cancel()
        _uiState.update { it.copy(access = DoctorAccess.loading(), doctorId = "", error = null) }
        loadJob = viewModelScope.launch {
            val (user, access) = doctorRepository.loadDoctorSession(authRepository)
            ensureActive()
            val profile = access.profile
            if (user == null || profile == null || !access.canPractice) {
                stopGuardFcmRegistration()
                stopHeartbeat()
                stopPersistentGuardHeartbeat()
                _isOnDuty.value = false
                incomingOffersJob?.cancel()
                chatsJob?.cancel()
                notificationsJob?.cancel()
                _uiState.value = DoctorDashboardUiState(
                    access = access,
                    userId = user?.id.orEmpty(),
                    userName = user?.displayName.orEmpty(),
                    userPhone = user?.phone,
                    sssMatriculaNacional = user?.sssMatriculaNacional,
                    isLoading = false,
                    isRefreshing = false,
                )
                if (user != null && access.failure == null && profileRepository != null) {
                    val canonical = withTimeoutOrNull(5_000L) {
                        profileRepository.getProfile().getOrNull()?.takeIf { it.id == user.id }
                    }
                    ensureActive()
                    if (canonical != null) {
                        _uiState.update { state ->
                            if (state.userId != user.id) state else state.copy(
                                userPhone = canonical.phone?.takeIf { it.isNotBlank() } ?: state.userPhone,
                                sssMatriculaNacional = canonical.sssMatriculaNacional?.takeIf { it.isNotBlank() }
                                    ?: state.sssMatriculaNacional,
                            )
                        }
                    }
                }
                return@launch
            }

            // Publish the authorization before the independent dashboard reads. The
            // optional contact profile, stats, queue and FCM do not decide access.
            _uiState.update {
                it.copy(
                    access = access, doctorId = profile.id, userId = user.id,
                    userName = user.displayName, userAvatarUrl = user.avatarUrl,
                    userPhone = user.phone, sssMatriculaNacional = user.sssMatriculaNacional,
                    isLoading = false, isRefreshing = false,
                )
            }
            observeChatSummary()
            observeAgendaUpdates(user.id)
            observeIncomingOffers()
            loadPharmacyDuty(profile.id)
            val canonicalProfile = withTimeoutOrNull(5_000L) {
                profileRepository?.getProfile()?.getOrNull()?.takeIf { it.id == user.id }
            }
            ensureActive()
            val canonicalDoctorName = canonicalProfile
                ?.let { listOf(it.firstName, it.lastName).filter(String::isNotBlank).joinToString(" ") }
                ?.takeIf { it.isNotBlank() }
                ?: user.displayName
            val canonicalAvatarUrl = canonicalProfile?.avatarUrl?.takeIf { it.isNotBlank() }
                ?: user.avatarUrl?.takeIf { it.isNotBlank() }
            val canonicalPhone = canonicalProfile?.phone?.takeIf { it.isNotBlank() }
                ?: user.phone?.takeIf { it.isNotBlank() }
            val canonicalSssMatricula = canonicalProfile?.sssMatriculaNacional?.takeIf { it.isNotBlank() }
                ?: user.sssMatriculaNacional?.takeIf { it.isNotBlank() }

            _uiState.update { state ->
                state.copy(
                    userId = user.id,
                    userName = canonicalDoctorName,
                    userAvatarUrl = canonicalAvatarUrl,
                    userPhone = canonicalPhone,
                    sssMatriculaNacional = canonicalSssMatricula,
                )
            }

            // Register a fresh FCM destination as soon as the doctor signs in.
            // Guard activation refreshes and confirms the same token again before
            // the backend marks the device reachable/on duty.
            if (applicationContext != null && notificationRepository != null) {
                viewModelScope.launch {
                    runCatching { registerGuardFcmToken() }
                        .onFailure { error ->
                            SecureLog.warn("[DoctorDashboard] Login FCM token registration failed: ${error.message}")
                        }
                }
            }

            // Load stats, appointments and patients in parallel
            val statsDeferred = async { doctorRepository.getDoctorStats(profile.id) }
            val appointmentsDeferred = async { appointmentRepository.getUpcomingAppointments() }
            val patientsDeferred = async { doctorRepository.getDoctorPatients(profile.id) }

            val stats = statsDeferred.await()
            val appointments = appointmentsDeferred.await()
            val patients = patientsDeferred.await()
            val allAppointments = appointments.getOrDefault(emptyList())
            val patientsList = patients.getOrDefault(emptyList())

            val missingPatientIds = allAppointments.mapNotNull { it.patientId }.distinct().filter { id ->
                patientsList.none { it.id == id || it.userId == id }
            }
            val extraPatientsMap = if (missingPatientIds.isNotEmpty()) {
                doctorRepository.resolvePatientSummaries(missingPatientIds).getOrDefault(emptyMap())
            } else emptyMap()

            val allPatientsMap = buildMap<String, PatientSummary> {
                patientsList.forEach { p ->
                    put(p.id, p)
                    if (p.userId.isNotBlank()) put(p.userId, p)
                }
                extraPatientsMap.forEach { (k, v) ->
                    put(k, v)
                }
            }
            val patientNamesMap = allPatientsMap.mapValues { (_, p) ->
                "${p.firstName} ${p.lastName}".trim()
            }
            val joinableResult = resolveJoinableAppointmentIds(allAppointments)
            ensureActive()

            _uiState.update { state ->
                state.copy(
                    stats = stats.getOrDefault(DoctorStats()),
                    statsAvailable = stats.isSuccess,
                    todayAppointments = prioritizeToday(allAppointments),
                    joinableAppointmentIds = joinableResult.first,
                    liveAttendanceStates = emptyMap(),
                    recentPatients = patientsList.take(5),
                    patientNames = patientNamesMap,
                    patientsMap = allPatientsMap,
                    isLoading = false,
                    isRefreshing = false,
                    error = null,
                    telemedicineError = joinableResult.second,
                )
            }
            refreshLiveAttendance()
        }
    }

    companion object {
        private const val HEARTBEAT_NORMAL_INTERVAL_MS = 30_000L
        private const val HEARTBEAT_INITIAL_RETRY_MS = 3_000L
        private const val HEARTBEAT_MAX_RETRY_MS = 15_000L
    }

    private var dispatchEngineJob: Job? = null
    private var heartbeatJob: Job? = null
    private var networkObservationJob: Job? = null
    private var fcmRegistrationJob: Job? = null
    private val heartbeatTrigger = kotlinx.coroutines.channels.Channel<Unit>(kotlinx.coroutines.channels.Channel.CONFLATED)

    private fun startHeartbeat(doctorIdParam: String? = null) {
        val doctorId = doctorIdParam?.takeIf { it.isNotBlank() } ?: _uiState.value.doctorId
        if (doctorId.isBlank()) return

        stopHeartbeat()

        // 1. Escuchar reconexión de red para emitir heartbeat de inmediato sin esperar los 30s
        networkObservationJob = viewModelScope.launch(ioDispatcher) {
            var wasDisconnected = false
            connectivityObserver.status.collect { status ->
                if (status == com.autamedica.android.util.ConnectivityObserver.Status.Available) {
                    if (wasDisconnected) {
                        SecureLog.info("[DoctorDashboard] Red reconectada (Available); disparando heartbeat inmediato para doctorId=$doctorId")
                        heartbeatTrigger.trySend(Unit)
                    }
                    wasDisconnected = false
                } else {
                    wasDisconnected = true
                }
            }
        }

        // 2. Loop de heartbeat con backoff adaptativo + jitter ante fallos transitorios
        heartbeatJob = viewModelScope.launch(ioDispatcher) {
            var failureCount = 0
            while (isActive) {
                val result = pharmacyDispatchRepository.sendDoctorHeartbeat(doctorId)
                val isSuccess = result.isSuccess

                val nextDelayMs = if (isSuccess) {
                    failureCount = 0
                    HEARTBEAT_NORMAL_INTERVAL_MS
                } else {
                    failureCount++
                    // Backoff exponencial corto (3s, 6s, 12s...) con jitter aleatorio (±20%), tope en 15s
                    val baseBackoff = (HEARTBEAT_INITIAL_RETRY_MS * (1L shl (failureCount - 1).coerceAtMost(3)))
                        .coerceAtMost(HEARTBEAT_MAX_RETRY_MS)
                    val jitterFactor = 0.8 + (Math.random() * 0.4) // 80%..120%
                    val backoffWithJitter = (baseBackoff * jitterFactor).toLong()
                    SecureLog.warn("[DoctorDashboard] Heartbeat falló (intento #$failureCount). Reintentando en ${backoffWithJitter}ms (base=${baseBackoff}ms)")
                    backoffWithJitter
                }

                // Espera el delay completo O se despierta de inmediato si hay reconexión de red
                kotlinx.coroutines.withTimeoutOrNull(nextDelayMs) {
                    heartbeatTrigger.receive()
                }
            }
        }
    }

    private fun stopHeartbeat() {
        heartbeatJob?.cancel()
        heartbeatJob = null
        networkObservationJob?.cancel()
        networkObservationJob = null
    }

    private suspend fun registerGuardFcmToken() {
        // Tests without an Android application context keep the existing pure-VM path.
        applicationContext ?: return
        val notifications = notificationRepository
            ?: error("NotificationRepository unavailable for guard activation")
        val token = kotlinx.coroutines.withTimeout(10_000L) {
            FirebaseMessaging.getInstance().token.await()
        }.takeIf { it.isNotBlank() }
            ?: error("Firebase did not return a usable registration token")
        notifications.registerFcmToken(token).getOrThrow()
        SecureLog.info("[DoctorDashboard] Guard FCM destination registered")
    }

    /** FCM is optional for activation; retry transient failures while the foreground service maintains heartbeat. */
    private fun scheduleGuardFcmRegistration() {
        if (applicationContext == null || notificationRepository == null) return
        fcmRegistrationJob?.cancel()
        fcmRegistrationJob = viewModelScope.launch(ioDispatcher) {
            var attempt = 0
            while (isActive && _isOnDuty.value) {
                runCatching { registerGuardFcmToken() }
                    .onSuccess {
                        SecureLog.info("[DoctorDashboard] Background guard FCM registration succeeded")
                        return@launch
                    }
                    .onFailure { error ->
                        attempt++
                        val waitMs = (3_000L * (1L shl (attempt - 1).coerceAtMost(3)))
                            .coerceAtMost(15_000L)
                        SecureLog.warn("[DoctorDashboard] Guard remains active; FCM retry #$attempt in ${waitMs}ms: ${error.message}")
                        delay(waitMs)
                    }
            }
        }
    }

    private fun stopGuardFcmRegistration() {
        fcmRegistrationJob?.cancel()
        fcmRegistrationJob = null
    }

    private fun startPersistentGuardHeartbeat(doctorId: String) {
        applicationContext?.let { context ->
            DoctorDutyHeartbeatService.start(context, doctorId).getOrThrow()
        }
    }

    private fun stopPersistentGuardHeartbeat() {
        applicationContext?.let { context -> DoctorDutyHeartbeatService.stop(context) }
    }

    private fun observeIncomingOffers() {
        incomingOffersJob?.cancel()
        incomingOffersJob = viewModelScope.launch {
            combine(
                pharmacyDispatchRepository.observeIncomingOffers(),
                _dismissedRequestIds,
                _isOnDuty,
            ) { requests, dismissed, onDuty ->
                Triple(requests.filter { "${it.id}:${it.offerExpiresAt}" !in dismissed }, dismissed, onDuty)
            }.collect { (activeOffers, _, onDuty) ->
                val nextAlert = if (onDuty) activeOffers.firstOrNull() else null
                val mappedQueue = activeOffers.map { it.toQueuedPatient() }
                val mappedConsultations = activeOffers.map { it.toConsultationRequest() }

                _uiState.update { state ->
                    state.copy(
                        simulatedDispatchAlert = nextAlert,
                        activelyDispatchedPatientId = nextAlert?.id,
                        liveWaitingQueue = mappedQueue,
                        pharmacyOnDutyState = state.pharmacyOnDutyState.copy(
                            waitingQueueCount = activeOffers.size,
                            pendingRequests = mappedConsultations,
                        ),
                    )
                }
            }
        }
    }

    fun dismissDispatchAlert(requestId: String? = null) {
        val offer = _uiState.value.simulatedDispatchAlert
            ?.takeIf { requestId == null || it.id == requestId }
        if (offer == null || offer.offerId.isNullOrBlank()) {
            _uiState.update { it.copy(claimErrorMessage = "Esta oferta ya no está disponible.") }
            return
        }
        applicationContext?.let { IncomingCallNotificationManager.dismissDispatchAlert(it) }
        viewModelScope.launch {
            pharmacyDispatchRepository.declinePharmacyOffer(requireNotNull(offer.offerId))
                .onSuccess { declined ->
                    if (declined) {
                        _dismissedRequestIds.update { it + "${offer.id}:${offer.offerExpiresAt}" }
                        _uiState.update {
                            it.copy(simulatedDispatchAlert = null, activelyDispatchedPatientId = null,
                                dismissedRequestIds = it.dismissedRequestIds + "${offer.id}:${offer.offerExpiresAt}")
                        }
                    } else {
                        _uiState.update { it.copy(claimErrorMessage = "La oferta ya venció o fue asignada.") }
                    }
                }
                .onFailure { error ->
                    SecureLog.error("[DoctorDashboard] Offer refusal failed", error)
                    _uiState.update { it.copy(claimErrorMessage = "No se pudo rechazar la oferta.") }
                }
        }
    }

    fun togglePharmacyOnDuty(onDuty: Boolean) {
        val doctorId = _uiState.value.doctorId
        if (doctorId.isBlank()) return

        viewModelScope.launch {
            _uiState.update { it.copy(pharmacyOnDutyState = it.pharmacyOnDutyState.copy(isLoading = true)) }
            try {
                if (onDuty) {
                    val (_, access) = doctorRepository.loadDoctorSession(authRepository)
                    if (!access.canPractice || access.profile?.id != doctorId) {
                        stopHeartbeat()
                        stopPersistentGuardHeartbeat()
                        _isOnDuty.value = false
                        _uiState.update {
                            it.copy(
                                access = if (access.canPractice) DoctorAccess.error(DoctorAccessError.IDENTITY) else access,
                                doctorId = "",
                                pharmacyOnDutyState = DoctorOnDutyPharmacyState(),
                            )
                        }
                        return@launch
                    }
                }

                pharmacyDispatchRepository.setDoctorDutyStatus(
                    doctorId = doctorId,
                    isOnDuty = onDuty,
                    activeTiers = listOf("general"),
                ).getOrThrow()

                if (onDuty) {
                    // Activate first. The foreground service maintains the 30s heartbeat
                    // independently while FCM registration retries in the background.
                    startPersistentGuardHeartbeat(doctorId)
                    startHeartbeat(doctorId)
                    _isOnDuty.value = true
                    runCatching { pharmacyDispatchRepository.sendDoctorHeartbeat(doctorId) }
                        .onFailure { error ->
                            SecureLog.warn("[DoctorDashboard] Initial heartbeat delegated to foreground service: ${error.message}")
                        }
                    scheduleGuardFcmRegistration()
                } else {
                    stopGuardFcmRegistration()
                    stopHeartbeat()
                    stopPersistentGuardHeartbeat()
                }

                _isOnDuty.value = onDuty
                _uiState.update { state ->
                    state.copy(
                        pharmacyOnDutyState = state.pharmacyOnDutyState.copy(
                            isOnDuty = onDuty,
                            isLoading = false,
                        ),
                        error = null,
                    )
                }
            } catch (error: Exception) {
                SecureLog.error("[DoctorDashboard] Error toggling pharmacy duty", error)
                if (onDuty) {
                    // Only failure to persist/start guard rolls it back. FCM is retried separately.
                    stopGuardFcmRegistration()
                    runCatching {
                        pharmacyDispatchRepository.setDoctorDutyStatus(
                            doctorId = doctorId,
                            isOnDuty = false,
                            activeTiers = listOf("general"),
                        )
                    }
                    stopHeartbeat()
                    stopPersistentGuardHeartbeat()
                    _isOnDuty.value = false
                }
                _uiState.update { state ->
                    state.copy(
                        pharmacyOnDutyState = state.pharmacyOnDutyState.copy(
                            isOnDuty = if (onDuty) false else state.pharmacyOnDutyState.isOnDuty,
                            isLoading = false,
                        ),
                        error = if (onDuty) {
                            "No se pudo activar la guardia. Volvé a intentar."
                        } else {
                            "No se pudo actualizar el estado de guardia."
                        },
                    )
                }
                if (!onDuty) loadPharmacyDuty(doctorId)
            }
        }
    }

    fun claimPharmacyRequest(requestId: String, onNavigateToVideoCall: (String) -> Unit) {
        val doctorId = _uiState.value.doctorId
        if (!_uiState.value.access.canPractice || doctorId.isBlank() || requestId.isBlank()) {
            _uiState.update { it.copy(claimErrorMessage = "No hay un médico o solicitud válida.") }
            return
        }
        if (_uiState.value.claimingPharmacyRequestId != null) return
        val incoming = _uiState.value.simulatedDispatchAlert
        if (!_uiState.value.pharmacyOnDutyState.isOnDuty
            || incoming?.id != requestId || incoming.offerId.isNullOrBlank()) {
            _uiState.update { it.copy(claimErrorMessage = "La oferta no está vigente. Revisá el radar.") }
            return
        }

        val traceId = "trace-" + java.util.UUID.randomUUID().toString().substring(0, 8)
        com.autamedica.android.telemetry.CallTelemetry.recordMilestone(traceId, "T0_TAP_INGRESAR")
        applicationContext?.let { IncomingCallNotificationManager.dismissDispatchAlert(it) }
        _uiState.update { it.copy(claimingPharmacyRequestId = requestId, claimErrorMessage = null) }

        // Claim atomically first. Never open a call for unconfirmed/synthetic offers.
        viewModelScope.launch {
            pharmacyDispatchRepository.claimPharmacyRequest(requestId, doctorId)
                .onSuccess { claim ->
                    val roomId = claim.cloudflareRoomId?.takeIf { it.isNotBlank() }
                    if (claim.success && roomId != null) {
                        _dismissedRequestIds.update { it + "${incoming.id}:${incoming.offerExpiresAt}" }
                        _uiState.update { state ->
                            state.copy(
                                claimingPharmacyRequestId = null,
                                simulatedDispatchAlert = null,
                                activelyDispatchedPatientId = null,
                                liveWaitingQueue = state.liveWaitingQueue.filter { it.id != requestId },
                                dismissedRequestIds = state.dismissedRequestIds + requestId,
                            )
                        }
                        _uiState.update {
                            it.copy(acceptedDispatchRequestId = requestId, acceptedDispatchRoomId = roomId)
                        }
                        // Both phones must observe the same authoritative status
                        // before opening the call. A failed update is not success.
                        pharmacyDispatchRepository.updateDispatchRequestStatus(requestId, "in_call")
                            .onSuccess {
                                com.autamedica.android.telemetry.CallTelemetry.recordMilestone(
                                    traceId, "T1_BACKEND_CLAIM", mapOf("success" to true)
                                )
                                _uiState.update { state -> state.copy(claimErrorMessage = null) }
                                onNavigateToVideoCall(roomId)
                            }
                            .onFailure { error ->
                                SecureLog.error("[DoctorDashboard] Cannot confirm in_call", error)
                                _uiState.update {
                                    it.copy(claimErrorMessage = "Consulta aceptada. Reintentá el ingreso a la videollamada.")
                                }
                            }
                    } else {
                        val reason = claim.message?.takeIf { it.isNotBlank() }
                            ?: "La consulta no está disponible o no tiene sala asignada."
                        _uiState.update {
                            it.copy(claimingPharmacyRequestId = null, claimErrorMessage = reason)
                        }
                    }
                }
                .onFailure { error ->
                    SecureLog.error("[DoctorDashboard] Error claiming pharmacy request", error)
                    _uiState.update {
                        it.copy(
                            claimingPharmacyRequestId = null,
                            claimErrorMessage = UiErrorMapper.map(error, "No se pudo aceptar la solicitud"),
                        )
                    }
                }
        }
    }

    fun retryAcceptedVideo(onNavigateToVideoCall: (String) -> Unit) {
        val requestId = _uiState.value.acceptedDispatchRequestId ?: return
        val roomId = _uiState.value.acceptedDispatchRoomId ?: return
        viewModelScope.launch {
            pharmacyDispatchRepository.updateDispatchRequestStatus(requestId, "in_call")
                .onSuccess {
                    _uiState.update { it.copy(claimErrorMessage = null) }
                    onNavigateToVideoCall(roomId)
                }
                .onFailure {
                    _uiState.update { state ->
                        state.copy(claimErrorMessage = "No se confirmó el ingreso. Volvé a intentarlo.")
                    }
                }
        }
    }

    private fun loadPharmacyDuty(doctorId: String) {
        if (doctorId.isBlank() || !_uiState.value.access.canPractice) return
        dutyJob?.cancel()
        dutyJob = viewModelScope.launch {
            pharmacyDispatchRepository.getDoctorDutyStatus(doctorId)
                .onSuccess { duty ->
                    ensureActive()
                    if (_uiState.value.doctorId != doctorId || !_uiState.value.access.canPractice) return@onSuccess
                    val active = duty.isOnDuty
                    if (active && applicationContext != null) {
                        try {
                            startPersistentGuardHeartbeat(doctorId)
                            startHeartbeat(doctorId)
                            _isOnDuty.value = true
                            runCatching { pharmacyDispatchRepository.sendDoctorHeartbeat(doctorId) }
                                .onFailure { error ->
                                    SecureLog.warn("[DoctorDashboard] Restored guard heartbeat delegated to foreground service: ${error.message}")
                                }
                            scheduleGuardFcmRegistration()
                        } catch (error: Exception) {
                            SecureLog.error("[DoctorDashboard] Could not restore persistent guard heartbeat", error)
                            stopHeartbeat()
                            stopPersistentGuardHeartbeat()
                            _isOnDuty.value = false
                            _uiState.update { state ->
                                state.copy(
                                    pharmacyOnDutyState = state.pharmacyOnDutyState.copy(
                                        isOnDuty = false,
                                        isLoading = false,
                                    ),
                                    error = "No se pudo restaurar la guardia activa.",
                                )
                            }
                            return@onSuccess
                        }
                    } else if (active) {
                        startHeartbeat(doctorId)
                    } else {
                        stopGuardFcmRegistration()
                        stopHeartbeat()
                        stopPersistentGuardHeartbeat()
                    }

                    _isOnDuty.value = active
                    _uiState.update { state ->
                        state.copy(
                            pharmacyOnDutyState = state.pharmacyOnDutyState.copy(
                                isOnDuty = active,
                                isLoading = false,
                            ),
                        )
                    }
                }
                .onFailure { error ->
                    SecureLog.warn("[DoctorDashboard] Failed loading pharmacy duty status: ${error.message}")
                    _uiState.update { state ->
                        state.copy(
                            pharmacyOnDutyState = state.pharmacyOnDutyState.copy(isLoading = false),
                        )
                    }
                }
        }
    }

    private fun observeChatSummary() {
        chatsJob?.cancel()
        chatsJob = viewModelScope.launch {
            chatRepository.observeChats()
                .catch { error ->
                    SecureLog.error("[DoctorDashboard] Error observing chats", error)
                }
                .collect { chats ->
                    _uiState.update { state ->
                        state.copy(
                            unreadMessagesCount = chats.sumOf { it.unreadCount },
                            urgentChats = chats
                                .filter { it.isUrgent && it.status == ChatStatus.ACTIVE }
                                .sortedByDescending { it.lastMessageAt }
                                .take(3),
                        )
                    }
                }
        }
    }

    /**
     * Orders today's appointments by clinical priority ahead of future ones,
     * matching the agenda's scan path: in progress → upcoming (<=30 min) →
     * scheduled → everything else.
     */
    private fun prioritizeToday(appointments: List<Appointment>): List<Appointment> {
        val now = OffsetDateTime.now()
        return appointments.sortedWith { a, b ->
            val aBucket = appointmentUrgencyBucket(a, now)
            val bBucket = appointmentUrgencyBucket(b, now)
            if (aBucket != bBucket) aBucket - bBucket
            else a.startTime.compareTo(b.startTime)
        }
    }

    private fun appointmentUrgencyBucket(
        appointment: Appointment,
        now: OffsetDateTime,
        zone: ZoneId = ZoneId.systemDefault(),
    ): Int {
        val start = runCatching { OffsetDateTime.parse(appointment.startTime) }.getOrNull()
        val isToday = start?.atZoneSameInstant(zone)?.toLocalDate() == now.atZoneSameInstant(zone).toLocalDate()
        if (!isToday) return 9

        val isScheduled = appointment.status == AppointmentStatus.SCHEDULED ||
            appointment.status == AppointmentStatus.CONFIRMED
        return when {
            appointment.status == AppointmentStatus.IN_PROGRESS -> 0
            isScheduled && start?.isAfter(now.minusMinutes(30)) == true -> 1
            isScheduled -> 2
            appointment.status == AppointmentStatus.PAYMENT_PENDING -> 3
            isToday -> 4
            else -> 9
        }
    }

    private suspend fun resolveJoinableAppointmentIds(
        appointments: List<Appointment>,
    ): Pair<Set<String>, String?> {
        val candidates = appointments.filter { it.isTelemedicineJoinCandidate() }
        if (candidates.isEmpty()) return emptySet<String>() to null

        return telemedicineRepository.getJoinableAppointmentIds(candidates).fold(
            onSuccess = { ids -> ids to null },
            onFailure = { error ->
                SecureLog.error("[DoctorDashboard] Failed validating telemedicine sessions", error)
                emptySet<String>() to "No se pudo validar la sala de telemedicina."
            },
        )
    }

    fun clearWhatsAppPhoneError() {
        _uiState.update { it.copy(whatsAppPhoneError = null) }
    }

    fun saveWhatsAppPhone(
        rawPhone: String,
        onSaved: () -> Unit = {},
    ) {
        val current = _uiState.value
        if (current.isSavingWhatsAppPhone) return
        val normalized = normalizeDoctorWhatsAppPhone(rawPhone)
        val isBrazil = current.doctorProfile?.countryCode == "BR"
        if (normalized == null) {
            _uiState.update {
                it.copy(
                    whatsAppPhoneError = if (isBrazil) {
                        "Informe um número de WhatsApp válido (mínimo 8 dígitos)."
                    } else {
                        "Ingresá un número de WhatsApp válido (mínimo 8 dígitos)."
                    },
                )
            }
            return
        }
        val repo = profileRepository
        if (repo == null) {
            _uiState.update {
                it.copy(
                    whatsAppPhoneError = if (isBrazil) {
                        "Não foi possível salvar o telefone agora."
                    } else {
                        "No se pudo guardar el teléfono ahora."
                    },
                )
            }
            return
        }

        _uiState.update { it.copy(isSavingWhatsAppPhone = true, whatsAppPhoneError = null) }
        viewModelScope.launch {
            val existingProfile = withTimeoutOrNull(5_000L) { repo.getProfile().getOrNull() }
            val fallbackParts = current.userName.trim().split(Regex("\\s+")).filter(String::isNotBlank)
            val firstName = existingProfile?.firstName?.trim()?.takeIf { it.isNotBlank() }
                ?: fallbackParts.firstOrNull().orEmpty()
            val lastName = existingProfile?.lastName?.trim()?.takeIf { it.isNotBlank() }
                ?: fallbackParts.drop(1).joinToString(" ")

            repo.updateProfile(
                firstName = firstName,
                lastName = lastName,
                phone = normalized,
            ).fold(
                onSuccess = { updated ->
                    _uiState.update { state ->
                        state.copy(
                            userPhone = updated.phone?.takeIf { it.isNotBlank() } ?: normalized,
                            isSavingWhatsAppPhone = false,
                            whatsAppPhoneError = null,
                        )
                    }
                    onSaved()
                },
                onFailure = { error ->
                    if (error is kotlinx.coroutines.CancellationException) throw error
                    SecureLog.warn("[DoctorDashboard] Failed saving doctor WhatsApp phone")
                    _uiState.update {
                        it.copy(
                            isSavingWhatsAppPhone = false,
                            whatsAppPhoneError = UiErrorMapper.map(
                                error,
                                if (isBrazil) {
                                    "Não foi possível salvar o WhatsApp. Tente novamente."
                                } else {
                                    "No se pudo guardar el WhatsApp. Intentá nuevamente."
                                },
                            ),
                        )
                    }
                },
            )
        }
    }

    fun reconfirmPresence() {
        val state = _uiState.value
        if (!state.access.canPractice || state.doctorId.isBlank() || state.isReconfirmingPresence) return

        _uiState.update { it.copy(isReconfirmingPresence = true, presenceError = null) }
        viewModelScope.launch {
            pharmacyDispatchRepository.reconfirmDoctorPresence()
                .onSuccess { confirmation ->
                    if (_uiState.value.userId != state.userId) return@onSuccess
                    _uiState.update { current ->
                        current.copy(
                            isReconfirmingPresence = false,
                            presenceLastConfirmedAt = confirmation.lastSeenAt,
                            presenceError = null,
                        )
                    }
                    if (_isOnDuty.value) {
                        runCatching { pharmacyDispatchRepository.sendDoctorHeartbeat(state.doctorId) }
                            .onFailure { error ->
                                SecureLog.warn("[DoctorDashboard] Duty heartbeat refresh after presence confirm failed: ${error.message}")
                            }
                    }
                }
                .onFailure {
                    if (_uiState.value.userId != state.userId) return@onFailure
                    _uiState.update { current ->
                        current.copy(
                            isReconfirmingPresence = false,
                            presenceError = if (state.doctorProfile?.countryCode == "BR") {
                                "Não foi possível reconfirmar sua presença"
                            } else {
                                "No se pudo reconfirmar tu presencia"
                            },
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

    private fun observeAgendaUpdates(userId: String) {
        notificationsJob?.cancel()
        notificationsJob = viewModelScope.launch {
            launch {
                pharmacyDispatchRepository.observeAgendaConfirmation(userId).collect { timestamp ->
                    _uiState.update { it.copy(presenceLastConfirmedAt = timestamp) }
                }
            }
            val repo = notificationRepository ?: return@launch
            launch {
                runCatching { repo.getNotifications() }
            }
            repo.observeNotifications()
                .catch { error ->
                    SecureLog.warn("[DoctorDashboard] Error observing paid appointment notices: ${error.message}")
                }
                .collect { notifications ->
                    _uiState.update { state ->
                        state.copy(
                            paidAppointmentNotices = selectUnreadPaidAppointmentNotices(notifications, userId),
                        )
                    }
                }
        }
    }

    suspend fun refreshLiveAttendance() {
        val snapshot = _uiState.value
        if (!snapshot.access.canPractice || snapshot.todayAppointments.isEmpty()) return
        val states = telemedicineRepository.getLiveAttendanceStates(snapshot.todayAppointments)
            .getOrDefault(emptyMap())
        _uiState.update { current ->
            if (current.doctorId != snapshot.doctorId || current.todayAppointments !== snapshot.todayAppointments) {
                current
            } else {
                current.copy(liveAttendanceStates = states)
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        stopHeartbeat()
        notificationsJob?.cancel()
        notificationsJob = null
        incomingOffersJob?.cancel()
        incomingOffersJob = null
    }
}
