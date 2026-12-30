package com.autamedica.android.presentation.videocall

import com.autamedica.android.R

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentTransitionRules
import com.autamedica.android.domain.model.VideoCallStateHolder
import com.autamedica.android.domain.model.CallClinicalGuidance
import com.autamedica.android.domain.model.CallClinicalGuidanceBuilder
import com.autamedica.android.domain.model.ChatMessage
import com.autamedica.android.domain.model.ConnectionState
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.StreamQualityLevel
import com.autamedica.android.domain.model.StreamQualitySummary
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.model.CertificateCreationValidator
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.CertificateValidationException
import com.autamedica.android.domain.model.CreateCertificateRequest
import com.autamedica.android.domain.model.CreateMedicalOrderRequest
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.InCallDocumentPolicy
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.MedicalCertificateRepository
import com.autamedica.android.domain.repository.MedicalOrderRepository
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.data.repository.MemedMobileBridgeRepository
import com.autamedica.android.data.repository.MemedMobileLaunchSession
import com.autamedica.android.data.repository.MemedEncounterTargetResolver
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.telemetry.CallTelemetry
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import com.autamedica.android.navigation.VIDEO_PREVIEW_APPOINTMENT_ID
import com.autamedica.android.presentation.common.UiErrorMapper
import com.autamedica.android.presentation.dashboard.cleanPatientName
import com.autamedica.android.presentation.doctors.prescriptions.extractBaseActiveIngredientQuery
import com.autamedica.android.presentation.doctors.prescriptions.normalizeDrugSearchText
import com.autamedica.android.presentation.doctors.prescriptions.rankArPresentationOptions
import com.autamedica.android.presentation.doctors.prescriptions.resolveVerifiedVademecumMapping
import com.autamedica.android.presentation.doctors.prescriptions.suggestTypoCorrectedQuery
import com.autamedica.android.presentation.videocall.webrtc.LightingAlert
import com.autamedica.android.presentation.videocall.webrtc.TurnManager
import com.autamedica.android.presentation.videocall.webrtc.sfu.CloudflareCallsEngine
import com.autamedica.android.presentation.videocall.webrtc.sfu.cloudflareAuthorizationMessage
import com.autamedica.android.service.CallNotificationService
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import org.webrtc.EglBase
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.VideoTrack
import com.autamedica.android.domain.repository.IceServerInfo
import com.autamedica.android.presentation.videocall.components.SoapEvolutionData
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.ZoneId
import javax.inject.Inject

data class VideoCallUiState(
    val connectionState: ConnectionState = ConnectionState.CONNECTING,
    val isVideoEnabled: Boolean = true,
    val isAudioEnabled: Boolean = true,
    val isSpeakerOn: Boolean = true,
    val chatMessages: List<ChatMessage> = emptyList(),
    val isChatOpen: Boolean = false,
    val chatReady: Boolean = false,
    val unreadChatMessages: Int = 0,
    val qualitySummary: StreamQualitySummary = StreamQualitySummary(
        "", StreamQualityLevel.UNKNOWN, emptyList()
    ),
    val callDurationSeconds: Long = 0,
    val showControls: Boolean = true,
    val hasRemoteVideo: Boolean = false,
    val isWaitingRoom: Boolean = true,
    val isPreviewOnlyMode: Boolean = false,
    val sessionStatusMessage: String? = "Esperando al médico...",
    val isAuthorizationBlocked: Boolean = false,
    val isDoctor: Boolean = false,
    val appointmentNotes: String? = null,
    val consultationNotes: String = "",
    val isSavingNotes: Boolean = false,
    val notesSaved: Boolean = false,
    val clinicalSheetPanel: ClinicalSheetPanel = ClinicalSheetPanel.GUIDANCE,
    val activeClinicalFunction: ClinicalRailFunction? = null,
    val isMediaMenuExpanded: Boolean = false,
    val prescriptionDraft: InCallPrescriptionDraft = InCallPrescriptionDraft(),
    val certificateDraft: InCallCertificateDraft = InCallCertificateDraft(),
    val orderDraft: InCallOrderDraft = InCallOrderDraft(),
    val isIssuingOrder: Boolean = false,
    val patientClinicalContext: PatientClinicalContext? = null,
    val clinicalGuidance: CallClinicalGuidance = CallClinicalGuidance(),
    val isLoadingClinicalContext: Boolean = false,
    val activeCallId: String? = null,
    val showSoapEvolution: Boolean = false,
    val soapData: SoapEvolutionData = SoapEvolutionData(),
    val isSavingSoap: Boolean = false,
    val soapSaved: Boolean = false,
    val soapError: String? = null,
    val doctorName: String = "Profesional Médico",
    val doctorRole: String = "Clínica Médica & Telemedicina",
    val doctorCrm: String = "",
    val doctorCountryCode: String? = null,
    val canIssueDocuments: Boolean = false,
    val canIssuePrescription: Boolean = false,
    val patientCareCountryCode: String? = null,
    val patientId: String = "",
    val patientName: String = "",
    val clinicName: String = "AutaMedica",
    val preconsultationReason: String = "",
    val preconsultationSymptoms: String = "",
    val preconsultationEvolution: String = "",
    val isPreconsultationSaved: Boolean = false,
    val isAutoDegradedToAudio: Boolean = false,
    val isFrontCamera: Boolean = true,
    val isTorchEnabled: Boolean = false,
    val cameraZoomRatio: Float = 1.0f,
    val lightingAlert: LightingAlert = LightingAlert.NONE,
    val isIssuingPrescription: Boolean = false,
    val isOpeningMemed: Boolean = false,
    val isVerifyingMemedPrescription: Boolean = false,
    val memedSession: MemedMobileLaunchSession? = null,
    val memedLaunchError: String? = null,
    val memedLaunchNotice: String? = null,
    val isIssuingCertificate: Boolean = false,
    val lastIssuedDocumentCuir: String? = null,
    val inCallClinicalError: String? = null,
) {
    val chiefComplaintPeek: String?
        get() = patientClinicalContext?.chiefComplaint?.takeIf { it.isNotBlank() }
            ?: appointmentNotes?.takeIf { it.isNotBlank() }
            ?: preconsultationReason.takeIf { it.isNotBlank() }

    val allergyAlerts: List<String>
        get() = patientClinicalContext?.allergies.orEmpty().filter { it.isNotBlank() }

    val safetyAlertLabel: String?
        get() = when {
            allergyAlerts.isEmpty() -> clinicalGuidance.redFlags.firstOrNull()
            allergyAlerts.size == 1 -> allergyAlerts.first()
            else -> "${allergyAlerts.size} alergias"
        }

    val safetyAlertCount: Int
        get() = allergyAlerts.size +
            (patientClinicalContext?.chronicDiseases.orEmpty().count { it.isNotBlank() })

    val isClinicalSheetExpanded: Boolean
        get() = activeClinicalFunction != null || clinicalSheetPanel != ClinicalSheetPanel.GUIDANCE

    val patientQuickFacts: List<String>
        get() {
            val usePt = CallClinicalGuidanceBuilder.shouldUsePortuguese(
                patientCareCountryCode ?: doctorCountryCode,
            )
            return buildList {
                patientClinicalContext?.ageYears?.takeIf { it > 0 }?.let {
                    add(if (usePt) "$it anos" else "$it años")
                }
                if (allergyAlerts.isNotEmpty()) {
                    add("Alergia: ${allergyAlerts.take(2).joinToString(", ")}")
                }
                val chronic = patientClinicalContext?.chronicDiseases.orEmpty().filter { it.isNotBlank() }
                if (chronic.isNotEmpty()) {
                    add("Antecedente: ${chronic.take(2).joinToString(", ")}")
                }
                patientClinicalContext?.medications?.takeIf { it.isNotBlank() }?.let {
                    add(if (usePt) "Medicação: $it" else "Medicación: $it")
                }
            }
        }
}

@HiltViewModel
class VideoCallViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val peerConnectionFactory: PeerConnectionFactory,
    private val eglBase: EglBase,
    private val json: Json,
    savedStateHandle: SavedStateHandle,
    private val authRepository: AuthRepository,
    private val telemedicineRepository: TelemedicineRepository,
    private val appointmentRepository: AppointmentRepository,
    private val doctorRepository: DoctorRepository,
    private val videoCallStateHolder: VideoCallStateHolder,
    private val supabaseClient: SupabaseClient,
    private val prescriptionRepository: PrescriptionRepository,
    private val memedMobileBridgeRepository: MemedMobileBridgeRepository,
    private val medicalCertificateRepository: MedicalCertificateRepository,
    private val medicalOrderRepository: MedicalOrderRepository,
    private val pharmacyDispatchRepository: PharmacyDispatchRepository,
) : ViewModel() {

    val appointmentId: String = savedStateHandle["appointmentId"] ?: ""
    /** roomId real de la call (room_XXXX). Si está vacío, se usa appointmentId como fallback. */
    private val incomingRoomId: String = savedStateHandle["roomId"] ?: ""
    private val previewOnlyMode: Boolean = appointmentId == VIDEO_PREVIEW_APPOINTMENT_ID

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    val engine = CloudflareCallsEngine(
        context = context,
        peerConnectionFactory = peerConnectionFactory,
        eglBase = eglBase,
        supabaseClient = supabaseClient,
        scope = viewModelScope,
        json = json,
        guestTokenProvider = { roomId ->
            pharmacyDispatchRepository.getGuestAccessTokenForRoom(roomId)
        },
        onAuthorizationError = { error ->
            val message = cloudflareAuthorizationMessage(error.httpStatus)
            if (message != null) {
                _uiState.update {
                    it.copy(
                        connectionState = ConnectionState.FAILED,
                        isWaitingRoom = true,
                        isAuthorizationBlocked = true,
                        sessionStatusMessage = message,
                    )
                }
                videoCallStateHolder.setInVideoCall(false)
                CallNotificationService.stop(context)
            }
        },
    )

    private val turnManager = TurnManager(
        fetchTurnServers = {
            telemedicineRepository.getIceServers().getOrDefault(emptyList())
        }
    )

    private val _uiState = MutableStateFlow(VideoCallUiState())
    val uiState: StateFlow<VideoCallUiState> = _uiState.asStateFlow()

    val localVideoTrack: StateFlow<VideoTrack?> = engine.localVideoTrack
    val remoteVideoTrack: StateFlow<VideoTrack?> = engine.remoteVideoTrack
    val eglContext: EglBase.Context get() = eglBase.eglBaseContext
    val currentUserId: String
        get() = callUserId

    private var callStartTimeMs: Long = 0L
    private var timerJob: kotlinx.coroutines.Job? = null
    private var sessionRetryJob: kotlinx.coroutines.Job? = null
    private var inCallArSearchJob: kotlinx.coroutines.Job? = null
    private var inCallArSearchRequestId: Long = 0L
    private var inCallArMappingJob: kotlinx.coroutines.Job? = null
    private var inCallArMappingRequestId: Long = 0L
    private var engineObserversBound = false
    private var callStarted = false
    private var callRequestedByPatient = false
    private var callUserId: String = ""
    private var callUserType: String = ""
    private var callUserName: String = ""
    private var explicitRoomId: String = ""
    private var activePharmacyDispatchId: String? = null
    private var lastMemedConfirmedDispatchId: String? = null
    private var consultationMonitorJob: kotlinx.coroutines.Job? = null
    private var reportedRemotePeerConnected = false

    init {
        viewModelScope.launch {
            val currentUser = runCatching { authRepository.getCurrentUser() }.getOrNull()
            if (currentUser?.role == UserRole.DOCTOR) {
                _uiState.update { it.copy(isDoctor = true, isWaitingRoom = false) }
            }
        }
        _uiState.update {
            it.copy(
                connectionState = ConnectionState.DISCONNECTED,
                isWaitingRoom = true,
                sessionStatusMessage = null,
            )
        }
        setupAudioForCall()
    }

    fun startCall(roomId: String = "", isIncomingCall: Boolean = false) {
        if (callStarted) return
        callStarted = true
        callRequestedByPatient = isIncomingCall
        if (roomId.isNotBlank()) explicitRoomId = roomId

        val requestedRoomIdentifier = explicitRoomId.takeIf { it.isNotBlank() }
            ?: incomingRoomId.takeIf { it.isNotBlank() }
            ?: appointmentId

        CallTelemetry.recordMilestone(null, "T2_START_CALL")

        _uiState.update {
            it.copy(
                connectionState = if (it.isDoctor || isIncomingCall) ConnectionState.CONNECTING else ConnectionState.DISCONNECTED,
                isWaitingRoom = !it.isDoctor,
                isAuthorizationBlocked = false,
                sessionStatusMessage = when {
                    it.isDoctor -> "Conectando consultorio..."
                    isIncomingCall -> "Conectando con tu consulta..."
                    else -> null
                },
            )
        }

        viewModelScope.launch {
            runCatching {
                val currentUser = authRepository.getCurrentUser()
                var effectiveRoomId = requestedRoomIdentifier
                if (
                    roomId.isBlank() &&
                    incomingRoomId.isBlank() &&
                    appointmentId.isNotBlank() &&
                    (isIncomingCall || currentUser?.role == UserRole.DOCTOR)
                ) {
                    effectiveRoomId = telemedicineRepository.getSession(appointmentId).getOrThrow().roomId
                }
                val isPharmacyRoom = effectiveRoomId.startsWith("cf-room") || effectiveRoomId.startsWith("room_pharmacy")
                val guestToken = if (currentUser == null && isPharmacyRoom) {
                    pharmacyDispatchRepository.getGuestAccessTokenForRoom(effectiveRoomId)
                } else {
                    null
                }
                if (currentUser == null && guestToken.isNullOrBlank()) {
                    throw IllegalStateException("No authenticated user available for video call")
                }
                callUserId = currentUser?.id ?: "guest:$effectiveRoomId"
                callUserType = currentUser?.role?.wireName ?: "guest"
                callUserName = currentUser?.displayName ?: "Paciente"
                val isDoc = currentUser?.role == UserRole.DOCTOR
                reportedRemotePeerConnected = false

                // 1. INICIALIZAR Y ENCENDER MEDIOS DE INMEDIATO (T0 -> T3 < 200ms)
                // Cero bloqueo por queries de base de datos
                engine.initialize(
                    CloudflareCallsEngine.Config(
                        roomId = effectiveRoomId,
                        userId = callUserId,
                        userType = callUserType,
                        userName = callUserName,
                    )
                )
                observeEngine()
                engine.startLocalMedia()
                CallTelemetry.recordMilestone(null, "T3_CAMERA_STARTED")

                val isPharmacyCall = !activePharmacyDispatchId.isNullOrBlank() || effectiveRoomId.startsWith("cf-room") || effectiveRoomId.startsWith("room_pharmacy")

                if (isDoc) {
                    videoCallStateHolder.setInVideoCall(true)
                    CallNotificationService.start(context)
                    attemptSessionConnection(manualRetry = false)
                } else if (isIncomingCall || isPharmacyCall) {
                    videoCallStateHolder.setInVideoCall(true)
                    _uiState.update { it.copy(isWaitingRoom = false) }
                    attemptSessionConnection(manualRetry = false)
                } else {
                    _uiState.update {
                        it.copy(
                            connectionState = ConnectionState.DISCONNECTED,
                            isWaitingRoom = true,
                            sessionStatusMessage = null,
                        )
                    }
                }

                // 2. CARGA ASÍNCRONA DE CONTEXTO CLÍNICO EN SEGUNDO PLANO
                // Corre en paralelo mientras el video ya se negocia y conecta con el SFU
                viewModelScope.launch(Dispatchers.IO) {
                    loadClinicalDataInBackground(currentUser, isDoc, effectiveRoomId)
                }
            }.onFailure { error ->
                SecureLog.error("Failed to start telemedicine preview", error)
                _uiState.update {
                    it.copy(
                        connectionState = ConnectionState.FAILED,
                        isWaitingRoom = false,
                        sessionStatusMessage = UiErrorMapper.map(error, "No se pudo iniciar la videollamada"),
                    )
                }
                CallNotificationService.stop(context)
                videoCallStateHolder.setInVideoCall(false)
                callStarted = false
            }
        }
    }

    private suspend fun loadClinicalDataInBackground(
        currentUser: User?,
        isDoc: Boolean,
        effectiveRoomId: String,
    ) {
        var apptNotes: String? = null
        var docName = ""
        var docRole = ""
        var docCrm = ""
        var resolvedDoctorCountry: String? = null
        var access: DoctorAccess? = null
        var preReason = ""
        var preSaved = false
        var resolvedPatientId = ""
        var resolvedPatientName = ""

        if (!previewOnlyMode && currentUser != null && appointmentId.isNotBlank()) {
            runCatching {
                val appt = appointmentRepository.getAppointmentById(appointmentId).getOrNull()
                if (appt != null) {
                    resolvedPatientId = appt.patientId.orEmpty()
                    apptNotes = appt.notes
                    appt.doctorName?.takeIf { it.isNotBlank() }?.let { docName = it }
                    appt.doctorSpecialty?.takeIf { it.isNotBlank() }?.let { docRole = it }
                    appt.doctorLicenseNumber?.takeIf { it.isNotBlank() }?.let { docCrm = it }
                    if (!appt.notes.isNullOrBlank()) {
                        preReason = appt.notes
                        preSaved = true
                    }
                    if (isDoc && AppointmentTransitionRules.canDoctorStartConsultation(appt.status)) {
                        appointmentRepository.updateAppointmentStatus(appt.id, AppointmentStatus.IN_PROGRESS)
                            .onFailure { transitionErr ->
                                SecureLog.warn(
                                    "[VideoCallVM] Deferred transition to in_progress for appointment=${appt.id}",
                                    transitionErr,
                                )
                            }
                    }
                }
            }
        }

        // Guardia on-demand: el doctor entra directo a una sala de dispatch (sin cita).
        // Cargar identidad, país de atención y motivo del paciente desde pharmacy_dispatch_requests.
        var synthesizedContext: PatientClinicalContext? = null
        var dispatchCareCountry: String? = null
        if (isDoc && !previewOnlyMode) {
            val dispatchRoom = explicitRoomId.takeIf { it.isNotBlank() }
                ?: incomingRoomId.takeIf { it.isNotBlank() }
                ?: effectiveRoomId.takeIf { it.isNotBlank() }
                ?: appointmentId
            if (InCallDocumentPolicy.isPharmacyDispatchRoom(dispatchRoom)) {
                runCatching {
                    val dispatchPatient = supabaseClient.postgrest
                        .from("pharmacy_dispatch_requests")
                        .select(Columns.list("id", "patient_name", "patient_dni", "patient_cpf", "patient_phone", "care_country", "symptom_summary", "tier_requested", "requested_by_user_id", "patient_id")) {
                            filter { eq("cloudflare_room_id", dispatchRoom) }
                            limit(1)
                        }
                        .decodeSingleOrNull<DispatchPatientContextDto>()
                    if (dispatchPatient != null) {
                        activePharmacyDispatchId = dispatchPatient.id
                        dispatchCareCountry = dispatchPatient.careCountry
                        if (dispatchPatient.patientName.isNullOrBlank().not() && resolvedPatientName.isBlank()) {
                            resolvedPatientName = cleanPatientName(dispatchPatient.patientName.orEmpty())
                        }
                        // A DNI/CPF or a claimed user ID from kiosk triage is not proof of
                        // patient ownership. Only a patient record explicitly linked by
                        // the trusted dispatch backend may enable clinical document actions.
                        if (resolvedPatientId.isBlank()) {
                            resolvedPatientId = dispatchPatient.patientId.orEmpty()
                        }
                        if (preReason.isBlank()) {
                            preReason = dispatchPatient.symptomSummary.orEmpty()
                        }
                        val docFormatted = if (dispatchPatient.careCountry.equals("BR", ignoreCase = true)) {
                            dispatchPatient.patientCpf?.takeIf { it.isNotBlank() }?.let { "CPF: $it" }
                        } else {
                            dispatchPatient.patientDni?.takeIf { it.isNotBlank() }?.let { "DNI: $it" }
                        }
                        val phoneFormatted = dispatchPatient.patientPhone?.takeIf { it.isNotBlank() }?.let { "Tel: $it" }
                        val contactInfo = listOfNotNull(docFormatted, phoneFormatted).joinToString(" • ")
                        if (apptNotes.isNullOrBlank()) {
                            apptNotes = listOfNotNull(contactInfo.takeIf { it.isNotBlank() }, preReason.takeIf { it.isNotBlank() }).joinToString(" | ")
                        }
                        preSaved = preReason.isNotBlank()

                        synthesizedContext = PatientClinicalContext(
                            hasAnamnesis = true,
                            chiefComplaint = preReason.ifBlank {
                                if (dispatchPatient.careCountry.equals("BR", ignoreCase = true)) {
                                    "Consulta de plantão on-demand"
                                } else {
                                    "Consulta de guardia on-demand"
                                }
                            },
                            presentIllness = contactInfo.ifBlank { "Paciente on-demand" },
                            medications = if (preReason.contains("Receta", ignoreCase = true) || preReason.contains("Receita", ignoreCase = true)) {
                                if (dispatchPatient.careCountry.equals("BR", ignoreCase = true)) {
                                    "Solicita renovação de prescrição médica"
                                } else {
                                    "Solicita renovación de prescripción médica"
                                }
                            } else null,
                        )

                        if (currentUser != null) {
                            val currentDocId = currentUser.id
                            runCatching {
                                val rpcParams = buildJsonObject {
                                    put("p_request_id", dispatchPatient.id)
                                    put("p_doctor_id", currentDocId)
                                }
                                supabaseClient.postgrest.rpc("claim_pharmacy_request_tier", rpcParams)
                            }
                        }
                    }
                }.onFailure {
                    SecureLog.error("[VideoCallVM] Failed resolving dispatch patient context", it)
                }
            }
        }

        if (resolvedPatientId.isNotBlank() && isDoc && resolvedPatientName.isBlank()) {
            resolvedPatientName = runCatching {
                doctorRepository.resolvePatientNames(listOf(resolvedPatientId)).getOrNull()?.get(resolvedPatientId).orEmpty()
            }.getOrDefault("")
        }

        val persistedPatientCareCountry = if (isDoc && resolvedPatientId.isNotBlank()) {
            runCatching {
                supabaseClient.postgrest.from("patients")
                    .select(Columns.list("care_country")) {
                        filter { eq("id", resolvedPatientId) }
                        limit(1)
                    }.decodeSingleOrNull<CallPatientCareCountryDto>()?.careCountry
            }.getOrNull()
        } else null
        val resolvedPatientCareCountry = InCallDocumentPolicy.resolveInCallPatientCountry(
            patientCareCountry = persistedPatientCareCountry,
            dispatchCareCountry = dispatchCareCountry,
        )

        if (isDoc && currentUser != null) {
            val profile = runCatching { doctorRepository.getDoctorProfile(currentUser.id).getOrNull() }.getOrNull()
            docName = currentUser.displayName.ifBlank { "Dr. ${currentUser.lastName}".trim().ifBlank { "Médico Tratante" } }
            docRole = profile?.specialty?.takeIf { it.isNotBlank() } ?: "Clínica Médica & Telemedicina"
            docCrm = com.autamedica.android.domain.model.formatDoctorCredentialLabel(
                licenseNumber = profile?.licenseNumber,
                licenseType = profile?.licenseType,
                countryCode = profile?.countryCode,
                ufBrazil = profile?.ufBrazil,
            ).orEmpty()
            access = profile?.let { DoctorAccess.resolve(currentUser.id, it) }
            resolvedDoctorCountry = profile?.countryCode?.takeIf { access?.canPractice == true }
        } else {
            if (docName.isBlank()) docName = "Profesional Médico"
            if (docRole.isBlank()) docRole = "Telemedicina"
            if (docCrm.isBlank()) docCrm = ""
        }

        _uiState.update {
            it.copy(
                isDoctor = isDoc,
                patientId = resolvedPatientId,
                patientName = resolvedPatientName,
                patientClinicalContext = synthesizedContext,
                appointmentNotes = apptNotes,
                consultationNotes = apptNotes.orEmpty(),
                doctorName = docName,
                doctorRole = docRole,
                doctorCrm = docCrm,
                doctorCountryCode = resolvedDoctorCountry,
                canIssueDocuments = access?.canIssue == true,
                canIssuePrescription = access?.canIssuePrescription == true,
                patientCareCountryCode = resolvedPatientCareCountry,
                preconsultationReason = if (preReason.isNotBlank()) preReason else it.preconsultationReason,
                isPreconsultationSaved = preSaved || it.isPreconsultationSaved,
                isLoadingClinicalContext = isDoc && resolvedPatientId.isNotBlank(),
                clinicalGuidance = if (isDoc) {
                    CallClinicalGuidanceBuilder.fromLocalContext(
                        context = synthesizedContext,
                        appointmentNotes = apptNotes,
                        preconsultationReason = preReason,
                        countryCode = resolvedDoctorCountry ?: resolvedPatientCareCountry,
                    )
                } else {
                    CallClinicalGuidance()
                },
            )
        }

        if (isDoc && resolvedPatientId.isNotBlank()) {
            loadPatientClinicalContext(resolvedPatientId)
        }

        startConsultationStatusMonitor(effectiveRoomId, activePharmacyDispatchId)
    }

    fun endCall() {
        disconnectCallMedia()
    }

    fun disconnectCallMedia() {
        runCatching { engine.sendCallEnded() }
        consultationMonitorJob?.cancel()
        consultationMonitorJob = null
        val callId = _uiState.value.activeCallId ?: appointmentId
        if (callId.isNotBlank() && !previewOnlyMode && callUserType != "guest") {
            viewModelScope.launch {
                if (authRepository.getCurrentUser() != null) {
                    telemedicineRepository.updateCallStatus(callId, "ended")
                }
            }
        }
        reportedRemotePeerConnected = false
        val isDoc = _uiState.value.isDoctor
        val dispatchRoom = explicitRoomId.ifBlank { incomingRoomId.ifBlank { appointmentId } }
        val isPharmacyCall = !activePharmacyDispatchId.isNullOrBlank() || dispatchRoom.startsWith("cf-room") || dispatchRoom.startsWith("room_pharmacy")
        if (isDoc && isPharmacyCall) {
            val reqId = activePharmacyDispatchId
            val docId = callUserId
            @OptIn(kotlinx.coroutines.DelicateCoroutinesApi::class)
            kotlinx.coroutines.GlobalScope.launch(kotlinx.coroutines.Dispatchers.IO) {
                runCatching {
                    val effectiveReqId = reqId ?: runCatching {
                        supabaseClient.postgrest.from("pharmacy_dispatch_requests")
                            .select(Columns.list("id")) { filter { eq("cloudflare_room_id", dispatchRoom) }; limit(1) }
                            .decodeSingleOrNull<DispatchStatusDto>()?.id
                    }.getOrNull()

                    val params = buildJsonObject {
                        if (docId.isNotBlank()) put("p_doctor_id", docId)
                        if (!effectiveReqId.isNullOrBlank()) put("p_request_id", effectiveReqId)
                    }
                    supabaseClient.postgrest.rpc("finish_pharmacy_consultation", params)
                    SecureLog.info("[VideoCall] finish_pharmacy_consultation RPC succeeded for doctor=$docId req=$effectiveReqId")
                }.onFailure { e ->
                    SecureLog.error("[VideoCall] Failed releasing doctor pharmacy duty via finish_pharmacy_consultation", e)
                }
            }
        }
        callStarted = false
        timerJob?.cancel()
        sessionRetryJob?.cancel()
        turnManager.stopTurnCredentialRefresh()
        engine.disconnect()
        restoreAudio()
        CallNotificationService.stop(context)
        videoCallStateHolder.setInVideoCall(false)
    }

    fun handleCallEnd(onNavigateBack: () -> Unit) {
        val isDoc = _uiState.value.isDoctor
        if (isDoc && !previewOnlyMode && !_uiState.value.soapSaved) {
            disconnectCallMedia()
            _uiState.update {
                it.copy(
                    showSoapEvolution = true,
                    connectionState = ConnectionState.DISCONNECTED,
                    isWaitingRoom = false,
                )
            }
        } else {
            endCall()
            onNavigateBack()
        }
    }

    fun updateSoapData(data: SoapEvolutionData) {
        _uiState.update { it.copy(soapData = data, soapError = null) }
    }

    fun openSoapEvolution() {
        _uiState.update { it.copy(showSoapEvolution = true) }
    }

    fun dismissSoapEvolution() {
        _uiState.update { it.copy(showSoapEvolution = false) }
    }

    fun saveSoapEvolution(
        targetAppointmentId: String = this.appointmentId,
        soapData: SoapEvolutionData = _uiState.value.soapData,
        finalizeConsultation: Boolean = true,
        onSuccess: (() -> Unit)? = null,
    ) {
        if (_uiState.value.isSavingSoap) return
        if (previewOnlyMode) {
            _uiState.update { it.copy(showSoapEvolution = false, soapSaved = true) }
            onSuccess?.invoke()
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSavingSoap = true, soapError = null) }
            runCatching {
                var resolvedPatientId: String? = _uiState.value.patientId.takeIf { it.isNotBlank() }
                var resolvedDoctorId: String? = null
                var resolvedAppointmentId: String? = null

                if (targetAppointmentId.isNotBlank()) {
                    val appt = appointmentRepository.getAppointmentById(targetAppointmentId).getOrNull()
                    if (appt != null) {
                        resolvedAppointmentId = appt.id
                        resolvedPatientId = appt.patientId
                        resolvedDoctorId = appt.doctorId
                    }
                }

                // Prioritize authenticated doctor record to strictly satisfy RLS medical_records_insert_doctor
                val uid = callUserId.ifBlank { authRepository.getCurrentUser()?.id.orEmpty() }
                val myDoctorProfile = if (uid.isNotBlank()) doctorRepository.getDoctorProfile(uid).getOrNull() else null
                if (myDoctorProfile != null) {
                    resolvedDoctorId = myDoctorProfile.id
                } else if (resolvedDoctorId == null && callUserId.isNotBlank()) {
                    resolvedDoctorId = runCatching {
                        supabaseClient.postgrest.from("doctors")
                            .select(Columns.list("id")) { filter { eq("user_id", callUserId) } }
                            .decodeSingleOrNull<DoctorRecordIdDto>()?.id
                    }.getOrNull()
                }

                if ((resolvedPatientId == null || resolvedAppointmentId == null) && targetAppointmentId.isNotBlank()) {
                    val session = runCatching {
                        supabaseClient.postgrest.from("telemedicine_sessions")
                            .select(Columns.list("patient_id", "doctor_id", "appointment_id")) {
                                filter {
                                    or {
                                        eq("appointment_id", targetAppointmentId)
                                        eq("id", targetAppointmentId)
                                        eq("room_id", targetAppointmentId)
                                    }
                                }
                                limit(1)
                            }
                            .decodeSingleOrNull<SessionParticipantDto>()
                    }.getOrNull()
                    if (session != null) {
                        if (resolvedPatientId == null) resolvedPatientId = session.patientId
                        if (resolvedDoctorId == null) resolvedDoctorId = session.doctorId
                        if (resolvedAppointmentId == null) resolvedAppointmentId = session.appointmentId
                    }
                }

                if (resolvedAppointmentId == null && targetAppointmentId.isNotBlank() && runCatching { java.util.UUID.fromString(targetAppointmentId) }.isSuccess) {
                    resolvedAppointmentId = targetAppointmentId
                }

                // Fallback para guardia on-demand (sin appointmentId pero con cloudflare_room_id)
                var resolvedDispatchId: String? = null
                var kioskPatientDni: String? = null
                val effectiveRoom: String = explicitRoomId.ifBlank { _uiState.value.activeCallId.orEmpty() }
                if (effectiveRoom.isNotBlank()) {
                    val dispatch = runCatching {
                        supabaseClient.postgrest.from("pharmacy_dispatch_requests")
                            .select(Columns.list("id", "assigned_doctor_id", "patient_dni", "patient_cpf", "patient_id", "symptom_summary", "requested_by_user_id")) {
                                filter { eq("cloudflare_room_id", effectiveRoom) }
                                limit(1)
                            }
                            .decodeSingleOrNull<DispatchRecordDto>()
                    }.getOrNull()
                    if (dispatch != null) {
                        resolvedDispatchId = dispatch.id
                        kioskPatientDni = dispatch.patientDni
                        if (resolvedDoctorId == null) resolvedDoctorId = dispatch.assignedDoctorId

                        if (resolvedPatientId == null) {
                            resolvedPatientId = dispatch.patientId
                                ?.takeIf { it.isNotBlank() }
                                ?: runCatching {
                                    supabaseClient.postgrest.from("patients")
                                        .select(Columns.list("id")) {
                                            filter {
                                                if (!dispatch.requestedByUserId.isNullOrBlank()) {
                                                    eq("user_id", dispatch.requestedByUserId)
                                                } else if (!dispatch.patientDni.isNullOrBlank()) {
                                                    eq("dni", dispatch.patientDni)
                                                } else if (!dispatch.patientCpf.isNullOrBlank()) {
                                                    eq("cpf", dispatch.patientCpf)
                                                }
                                            }
                                            limit(1)
                                        }.decodeSingleOrNull<PatientRecordIdDto>()?.id
                                }.getOrNull()
                        }

                        // Actualizar resumen en pharmacy_dispatch_requests
                        runCatching {
                            supabaseClient.postgrest.from("pharmacy_dispatch_requests").update(
                                buildJsonObject {
                                    put("symptom_summary", "${dispatch.symptomSummary.orEmpty()}\n[Evolución médica]: ${soapData.subjective} - ${soapData.assessment}".trim())
                                }
                            ) {
                                filter { eq("id", dispatch.id) }
                            }
                        }
                    }
                }

                // Asegurar que resolvedPatientId sea el UUID de patients.id (y no auth.users.id)
                if (resolvedPatientId != null) {
                    val verifiedPatId = runCatching {
                        supabaseClient.postgrest.from("patients")
                            .select(Columns.list("id")) {
                                filter {
                                    or {
                                        eq("id", resolvedPatientId)
                                        eq("user_id", resolvedPatientId)
                                    }
                                }
                                limit(1)
                            }.decodeSingleOrNull<PatientRecordIdDto>()?.id
                    }.getOrNull()
                    if (verifiedPatId != null) {
                        resolvedPatientId = verifiedPatId
                    }
                }

                val soapContent = buildJsonObject {
                    put("subjective", soapData.subjective)
                    put("objective", soapData.objective)
                    put("assessment", soapData.assessment)
                    put("plan", soapData.plan)
                    put("cie10_code", soapData.cie10Code)
                    put("cie10_description", soapData.cie10Description)
                    put("source", if (resolvedDispatchId != null) "on_demand_dispatch" else "telemedicine")
                    if (resolvedDispatchId != null || kioskPatientDni != null) {
                        put("dispatch_metadata", buildJsonObject {
                            if (resolvedDispatchId != null) put("dispatch_id", resolvedDispatchId)
                            if (kioskPatientDni != null) put("patient_dni", kioskPatientDni)
                        })
                    }
                }

                val insertPayload = buildJsonObject {
                    if (resolvedPatientId != null) put("patient_id", resolvedPatientId)
                    if (resolvedDoctorId != null) put("doctor_id", resolvedDoctorId)
                    if (resolvedAppointmentId != null) put("appointment_id", resolvedAppointmentId)
                    put("type", "consultation")
                    put("title", "Evolución SOAP - Consulta Telemedicina")
                    put("content", soapContent)
                }

                require(!resolvedPatientId.isNullOrBlank() && !resolvedDoctorId.isNullOrBlank()) {
                    "soap_clinical_link_missing"
                }

                runCatching {
                    supabaseClient.postgrest.from("patient_care_team")
                        .upsert(buildJsonObject {
                            put("patient_id", resolvedPatientId)
                            put("doctor_id", resolvedDoctorId)
                            put("role", "consultant")
                            put("active", true)
                        })
                }.onFailure { linkErr ->
                    SecureLog.warn("[Telemedicine] patient_care_team upsert deferred during SOAP save", linkErr)
                }
                runCatching {
                    supabaseClient.postgrest.from("doctor_patient")
                        .upsert(buildJsonObject {
                            put("patient_id", resolvedPatientId)
                            put("doctor_id", resolvedDoctorId)
                        })
                }.onFailure { linkErr ->
                    SecureLog.warn("[Telemedicine] doctor_patient upsert deferred during SOAP save", linkErr)
                }

                val existingRecordId = if (resolvedAppointmentId != null) {
                    runCatching {
                        supabaseClient.postgrest.from("medical_records")
                            .select(Columns.list("id")) {
                                filter {
                                    eq("appointment_id", resolvedAppointmentId)
                                    exact("deleted_at", null)
                                }
                                limit(1)
                            }.decodeSingleOrNull<DoctorRecordIdDto>()?.id
                    }.getOrNull()
                } else null

                if (existingRecordId != null) {
                    supabaseClient.postgrest
                        .from("medical_records")
                        .update(insertPayload) {
                            filter { eq("id", existingRecordId) }
                        }
                } else {
                    supabaseClient.postgrest
                        .from("medical_records")
                        .insert(insertPayload)
                }

                if (finalizeConsultation) {
                    val finalAppointmentIdToComplete = resolvedAppointmentId ?: targetAppointmentId.takeIf {
                        runCatching { java.util.UUID.fromString(it) }.isSuccess
                    }
                    if (finalAppointmentIdToComplete != null) {
                        appointmentRepository
                            .completeAppointmentForDoctor(finalAppointmentIdToComplete)
                            .getOrThrow()
                    }

                    val callId = _uiState.value.activeCallId ?: targetAppointmentId
                    if (callId.isNotBlank()) {
                        telemedicineRepository.updateCallStatus(callId, "ended")
                    }

                    appointmentRepository.clearCachedAppointmentsForCurrentUser()
                }
            }.onSuccess {
                SecureLog.info("[Telemedicine] SOAP evolution saved successfully for appointment=$targetAppointmentId")
                _uiState.update {
                    it.copy(
                        isSavingSoap = false,
                        soapSaved = true,
                        showSoapEvolution = if (finalizeConsultation) false else it.showSoapEvolution,
                    )
                }
                onSuccess?.invoke()
            }.onFailure { error ->
                SecureLog.error("[Telemedicine] Failed saving SOAP evolution", error)
                val rawMsg = error.message.orEmpty().lowercase(java.util.Locale.ROOT)
                val friendlyError = when {
                    "soap_clinical_link_missing" in rawMsg ->
                        context.getString(R.string.videocall_soap_error_clinical_link_missing)
                    "row-level security" in rawMsg || "42501" in rawMsg || "permission denied" in rawMsg ->
                        context.getString(R.string.videocall_soap_error_authorization)
                    else ->
                        context.getString(
                            R.string.videocall_soap_error_save_failed,
                            UiErrorMapper.map(error, context.getString(R.string.videocall_soap_error_retry)),
                        )
                }
                _uiState.update {
                    it.copy(
                        isSavingSoap = false,
                        soapError = friendlyError,
                    )
                }
            }
        }
    }

    fun joinConsultation() {
        callRequestedByPatient = true
        sessionRetryJob?.cancel()
        _uiState.update {
            it.copy(
                connectionState = ConnectionState.CONNECTING,
                isAuthorizationBlocked = false,
                sessionStatusMessage = "Llamando al médico...",
            )
        }
        if (!callStarted) {
            startCall()
            return
        }
        if (previewOnlyMode) return
        viewModelScope.launch {
            attemptSessionConnection(manualRetry = true)
        }
    }

    fun cancelCallRequest() {
        callRequestedByPatient = false
        sessionRetryJob?.cancel()
        if (!previewOnlyMode) {
            engine.disconnect()
        }
        _uiState.update {
            it.copy(
                connectionState = ConnectionState.DISCONNECTED,
                sessionStatusMessage = null,
            )
        }
    }

    fun retryConnection() {
        if (!callStarted || previewOnlyMode) return
        sessionRetryJob?.cancel()
        viewModelScope.launch {
            attemptSessionConnection(manualRetry = true)
        }
    }

    fun switchCamera() {
        engine.switchCamera()
    }

    fun toggleTorch() {
        engine.toggleTorch()
    }

    fun setCameraZoom(ratio: Float) {
        engine.setZoom(ratio)
    }

    fun focusCameraAt(normX: Float, normY: Float) {
        engine.focusOnPoint(normX, normY)
    }

    fun toggleClinicalRailFunction(function: ClinicalRailFunction) {
        _uiState.update { current ->
            val next = resolveNextClinicalRailFunction(current.activeClinicalFunction, function)
            val seededCertDraft = if (
                next == ClinicalRailFunction.CERTIFICATE &&
                current.certificateDraft.diagnosis.isBlank()
            ) {
                current.certificateDraft.copy(
                    diagnosis = current.chiefComplaintPeek.orEmpty(),
                    hideDiagnosis = current.doctorCountryCode == "BR" || current.certificateDraft.hideDiagnosis,
                )
            } else {
                current.certificateDraft
            }
            val nextSheetPanel = when (next) {
                ClinicalRailFunction.CHART_SOAP -> if (current.clinicalSheetPanel == ClinicalSheetPanel.GUIDANCE) {
                    ClinicalSheetPanel.RESUMEN
                } else {
                    current.clinicalSheetPanel
                }
                else -> current.clinicalSheetPanel
            }
            current.copy(
                activeClinicalFunction = next,
                clinicalSheetPanel = nextSheetPanel,
                certificateDraft = seededCertDraft,
                isMediaMenuExpanded = false,
                isChatOpen = if (next != null) false else current.isChatOpen,
            )
        }
    }

    fun openClinicalRailFunction(function: ClinicalRailFunction, chartSubPanel: ClinicalSheetPanel? = null) {
        _uiState.update { current ->
            val seededCertDraft = if (
                function == ClinicalRailFunction.CERTIFICATE &&
                current.certificateDraft.diagnosis.isBlank()
            ) {
                current.certificateDraft.copy(
                    diagnosis = current.chiefComplaintPeek.orEmpty(),
                    hideDiagnosis = current.doctorCountryCode == "BR" || current.certificateDraft.hideDiagnosis,
                )
            } else {
                current.certificateDraft
            }
            current.copy(
                activeClinicalFunction = function,
                clinicalSheetPanel = chartSubPanel ?: when {
                    function == ClinicalRailFunction.CHART_SOAP && current.clinicalSheetPanel == ClinicalSheetPanel.GUIDANCE ->
                        ClinicalSheetPanel.RESUMEN
                    else -> current.clinicalSheetPanel
                },
                certificateDraft = seededCertDraft,
                isMediaMenuExpanded = false,
                isChatOpen = false,
            )
        }
    }

    fun closeClinicalRailFunction() {
        _uiState.update { it.copy(activeClinicalFunction = null) }
    }

    fun toggleMediaMenu() {
        _uiState.update { current ->
            val opening = !current.isMediaMenuExpanded
            current.copy(
                isMediaMenuExpanded = opening,
                activeClinicalFunction = if (opening) null else current.activeClinicalFunction,
                isChatOpen = if (opening) false else current.isChatOpen,
            )
        }
    }

    fun closeMediaMenu() {
        _uiState.update { it.copy(isMediaMenuExpanded = false) }
    }

    fun updatePrescriptionDraft(transform: (InCallPrescriptionDraft) -> InCallPrescriptionDraft) {
        _uiState.update { current ->
            current.copy(
                prescriptionDraft = transform(current.prescriptionDraft).copy(errorMessage = null),
            )
        }
    }

    fun addPrescriptionDraftItem() {
        _uiState.update { current ->
            val items = current.prescriptionDraft.items
            if (items.size >= 5) return@update current
            current.copy(
                prescriptionDraft = current.prescriptionDraft.copy(
                    items = items + InCallPrescriptionDraftItem(),
                    errorMessage = null,
                ),
            )
        }
    }

    fun removePrescriptionDraftItem(index: Int) {
        _uiState.update { current ->
            val items = current.prescriptionDraft.items
            val nextItems = if (items.size <= 1) {
                listOf(InCallPrescriptionDraftItem())
            } else {
                items.filterIndexed { i, _ -> i != index }
            }
            current.copy(
                prescriptionDraft = current.prescriptionDraft.copy(
                    items = nextItems,
                    errorMessage = null,
                ),
            )
        }
    }

    fun updatePrescriptionDraftItem(
        index: Int,
        transform: (InCallPrescriptionDraftItem) -> InCallPrescriptionDraftItem,
    ) {
        _uiState.update { current ->
            val items = current.prescriptionDraft.items.toMutableList()
            if (index !in items.indices) return@update current
            items[index] = transform(items[index])
            current.copy(
                prescriptionDraft = current.prescriptionDraft.copy(
                    items = items,
                    errorMessage = null,
                ),
            )
        }
    }

    fun resetPrescriptionDraft() {
        inCallArSearchJob?.cancel()
        inCallArSearchRequestId++
        inCallArMappingJob?.cancel()
        inCallArMappingRequestId++
        _uiState.update { it.copy(prescriptionDraft = InCallPrescriptionDraft()) }
    }

    fun searchInCallArPresentations(index: Int, query: String) {
        if (_uiState.value.doctorCountryCode != "AR") return
        val clean = query.trim()
        inCallArSearchJob?.cancel()
        val requestId = ++inCallArSearchRequestId
        if (clean.length < 2) {
            _uiState.update { current ->
                current.copy(
                    prescriptionDraft = current.prescriptionDraft.copy(
                        arPresentationResults = emptyList(),
                        isSearchingArPresentations = false,
                        arSearchError = false,
                        arSearchLastQuery = "",
                        arSearchTargetIndex = index,
                    ),
                )
            }
            return
        }
        _uiState.update { current ->
            current.copy(
                prescriptionDraft = current.prescriptionDraft.copy(
                    isSearchingArPresentations = true,
                    arSearchError = false,
                    arSearchTargetIndex = index,
                ),
            )
        }
        inCallArSearchJob = viewModelScope.launch {
            val primary = prescriptionRepository.searchArPresentations(clean, limit = 10)
            if (inCallArSearchRequestId != requestId) return@launch
            primary
                .onSuccess { direct ->
                    val resolvedList = if (direct.isNotEmpty()) {
                        rankArPresentationOptions(clean, direct, limit = 8)
                    } else {
                        val corrected = suggestTypoCorrectedQuery(clean)
                        if (corrected != null) {
                            val fallback = prescriptionRepository
                                .searchArPresentations(corrected, limit = 10)
                                .getOrNull()
                                .orEmpty()
                            rankArPresentationOptions(corrected, fallback, limit = 8)
                        } else {
                            emptyList()
                        }
                    }
                    if (inCallArSearchRequestId != requestId) return@onSuccess
                    _uiState.update { current ->
                        current.copy(
                            prescriptionDraft = current.prescriptionDraft.copy(
                                arPresentationResults = resolvedList,
                                isSearchingArPresentations = false,
                                arSearchError = false,
                                arSearchLastQuery = clean,
                                arSearchTargetIndex = index,
                            ),
                        )
                    }
                }
                .onFailure {
                    if (inCallArSearchRequestId != requestId) return@onFailure
                    _uiState.update { current ->
                        current.copy(
                            prescriptionDraft = current.prescriptionDraft.copy(
                                arPresentationResults = emptyList(),
                                isSearchingArPresentations = false,
                                arSearchError = true,
                                arSearchLastQuery = clean,
                                arSearchTargetIndex = index,
                            ),
                        )
                    }
                }
        }
    }

    fun selectInCallArPresentation(index: Int, option: ArPresentationOption) {
        inCallArSearchJob?.cancel()
        inCallArSearchRequestId++
        inCallArMappingJob?.cancel()
        val mappingReqId = ++inCallArMappingRequestId

        _uiState.update { current ->
            val items = current.prescriptionDraft.items.toMutableList()
            if (index !in items.indices) return@update current
            items[index] = InCallPrescriptionDraftItem(
                medicationName = option.displayTitle,
                genericName = option.principioActivo,
                dosage = "",
                frequency = "",
                duration = "",
                instructions = "",
                quantity = 1,
                commercialName = option.marca,
                presentation = option.presentacion,
                laboratory = option.laboratorio,
                farmalinkCodProducto = option.codProducto,
                catalogCountry = "AR",
                catalogItemId = option.catalogItemId,
                catalogVersion = option.catalogVersion,
                vademecumDrugId = null,
                vademecumAdultDosingReference = null,
                pvpReferenceArs = option.pvpReferenceArs,
            )
            current.copy(
                prescriptionDraft = current.prescriptionDraft.copy(
                    items = items,
                    arPresentationResults = emptyList(),
                    isSearchingArPresentations = false,
                    arSearchError = false,
                    arSearchLastQuery = "",
                    errorMessage = null,
                ),
            )
        }

        inCallArMappingJob = viewModelScope.launch {
            val directCandidates = prescriptionRepository
                .searchVademecumIngredients(option.principioActivo, limit = 10)
                .getOrNull()
                .orEmpty()
            val baseQuery = extractBaseActiveIngredientQuery(option.principioActivo)
            val candidates = if (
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
            if (inCallArMappingRequestId != mappingReqId) return@launch

            val mapping = resolveVerifiedVademecumMapping(
                principioActivo = option.principioActivo,
                candidates = candidates,
                locale = java.util.Locale.forLanguageTag("es-AR"),
            )
            val matched = mapping.matchedIngredient ?: return@launch
            if (!mapping.isVerified) return@launch

            _uiState.update { current ->
                if (inCallArMappingRequestId != mappingReqId) return@update current
                val items = current.prescriptionDraft.items.toMutableList()
                if (index !in items.indices) return@update current
                val target = items[index]
                if (target.farmalinkCodProducto != option.codProducto) return@update current
                items[index] = target.copy(
                    vademecumDrugId = matched.id,
                    vademecumAdultDosingReference = mapping.dosingPrefill.referenceText,
                    dosage = target.dosage.ifBlank { mapping.dosingPrefill.dosage },
                    frequency = target.frequency.ifBlank { mapping.dosingPrefill.frequency },
                    duration = target.duration.ifBlank { mapping.dosingPrefill.duration },
                )
                current.copy(
                    prescriptionDraft = current.prescriptionDraft.copy(items = items),
                )
            }
        }
    }

    fun updateCertificateDraft(transform: (InCallCertificateDraft) -> InCallCertificateDraft) {
        _uiState.update { current ->
            current.copy(
                certificateDraft = transform(current.certificateDraft).copy(errorMessage = null),
            )
        }
    }

    fun resetCertificateDraft() {
        _uiState.update { current ->
            current.copy(
                certificateDraft = InCallCertificateDraft(
                    diagnosis = current.chiefComplaintPeek.orEmpty(),
                    hideDiagnosis = current.doctorCountryCode == "BR",
                ),
            )
        }
    }

    fun updateOrderDraft(transform: (InCallOrderDraft) -> InCallOrderDraft) {
        _uiState.update { current ->
            current.copy(
                orderDraft = transform(current.orderDraft).copy(errorMessage = null),
            )
        }
    }

    fun addOrderDraftPractice() {
        _uiState.update { current ->
            if (current.orderDraft.practices.size >= 8) return@update current
            current.copy(
                orderDraft = current.orderDraft.copy(
                    practices = current.orderDraft.practices + "",
                    errorMessage = null,
                ),
            )
        }
    }

    fun removeOrderDraftPractice(index: Int) {
        _uiState.update { current ->
            val list = current.orderDraft.practices
            val nextList = if (list.size <= 1) {
                listOf("")
            } else {
                list.filterIndexed { i, _ -> i != index }
            }
            current.copy(
                orderDraft = current.orderDraft.copy(
                    practices = nextList,
                    errorMessage = null,
                ),
            )
        }
    }

    fun updateOrderDraftPractice(index: Int, value: String) {
        _uiState.update { current ->
            val updated = current.orderDraft.practices.toMutableList()
            if (index !in updated.indices) return@update current
            updated[index] = value
            current.copy(
                orderDraft = current.orderDraft.copy(
                    practices = updated,
                    errorMessage = null,
                ),
            )
        }
    }

    fun toggleOrderSuggestedPractice(suggestion: String) {
        _uiState.update { current ->
            val updated = toggleSuggestedPractice(
                currentPractices = current.orderDraft.practices,
                suggestion = suggestion,
                maxPractices = 8,
            )
            current.copy(
                orderDraft = current.orderDraft.copy(
                    practices = updated,
                    errorMessage = null,
                ),
            )
        }
    }

    fun resetOrderDraft() {
        _uiState.update { it.copy(orderDraft = InCallOrderDraft()) }
    }

    fun toggleClinicalSheet() {
        toggleClinicalRailFunction(ClinicalRailFunction.CHART_SOAP)
    }

    fun setClinicalSheetPanel(panel: ClinicalSheetPanel) {
        _uiState.update {
            it.copy(
                clinicalSheetPanel = panel,
                activeClinicalFunction = if (panel == ClinicalSheetPanel.GUIDANCE) {
                    ClinicalRailFunction.GUIDE
                } else {
                    ClinicalRailFunction.CHART_SOAP
                },
                isMediaMenuExpanded = false,
            )
        }
    }

    fun updateConsultationNotes(text: String) {
        _uiState.update { it.copy(consultationNotes = text, notesSaved = false) }
    }

    fun saveConsultationNotes() {
        val notes = _uiState.value.consultationNotes
        if (previewOnlyMode || notes.isBlank()) return

        viewModelScope.launch {
            _uiState.update { it.copy(isSavingNotes = true) }
            runCatching {
                if (appointmentId.isNotBlank()) {
                    appointmentRepository.updateAppointmentNotes(appointmentId, notes)
                } else {
                    val effectiveRoom: String = explicitRoomId.ifBlank { _uiState.value.activeCallId.orEmpty() }
                    if (effectiveRoom.isNotBlank()) {
                        runCatching {
                            supabaseClient.postgrest.from("pharmacy_dispatch_requests").update(
                                buildJsonObject {
                                    put("symptom_summary", "[Notas]: $notes")
                                }
                            ) {
                                filter { eq("cloudflare_room_id", effectiveRoom) }
                            }
                        }
                    }
                }

                _uiState.update { current ->
                    current.copy(
                        soapData = current.soapData.copy(
                            subjective = if (current.soapData.subjective.isBlank()) notes else current.soapData.subjective
                        )
                    )
                }

                val uid = callUserId.ifBlank { authRepository.getCurrentUser()?.id.orEmpty() }
                val myDoctorProfile = if (uid.isNotBlank()) doctorRepository.getDoctorProfile(uid).getOrNull() else null
                var resolvedDoctorId = myDoctorProfile?.id
                if (resolvedDoctorId == null && uid.isNotBlank()) {
                    resolvedDoctorId = runCatching {
                        supabaseClient.postgrest.from("doctors")
                            .select(Columns.list("id")) { filter { eq("user_id", uid) } }
                            .decodeSingleOrNull<DoctorRecordIdDto>()?.id
                    }.getOrNull()
                }

                var resolvedPatientId = _uiState.value.patientId.takeIf { it.isNotBlank() }
                var resolvedAppointmentId: String? = appointmentId.takeIf {
                    runCatching { java.util.UUID.fromString(it) }.isSuccess
                }

                if (resolvedPatientId == null || resolvedAppointmentId == null) {
                    val appt = appointmentRepository.getAppointmentById(appointmentId).getOrNull()
                    if (appt != null) {
                        resolvedPatientId = appt.patientId
                        resolvedAppointmentId = appt.id
                    }
                }

                if (resolvedPatientId != null && resolvedDoctorId != null) {
                    runCatching {
                        supabaseClient.postgrest.from("patient_care_team")
                            .upsert(buildJsonObject {
                                put("patient_id", resolvedPatientId)
                                put("doctor_id", resolvedDoctorId)
                                put("role", "consultant")
                                put("active", true)
                            })
                    }

                    val contentJson = buildJsonObject {
                        put("notes", notes)
                        put("subjective", notes)
                    }
                    val insertPayload = buildJsonObject {
                        put("patient_id", resolvedPatientId)
                        put("doctor_id", resolvedDoctorId)
                        if (resolvedAppointmentId != null) put("appointment_id", resolvedAppointmentId)
                        put("type", "consultation")
                        put("title", "Evolución Clínica - Consulta Telemedicina")
                        put("content", contentJson)
                    }

                    val existingRecordId = if (resolvedAppointmentId != null) {
                        runCatching {
                            supabaseClient.postgrest.from("medical_records")
                                .select(Columns.list("id")) {
                                    filter {
                                        eq("appointment_id", resolvedAppointmentId)
                                        exact("deleted_at", null)
                                    }
                                    limit(1)
                                }.decodeSingleOrNull<DoctorRecordIdDto>()?.id
                        }.getOrNull()
                    } else null

                    if (existingRecordId != null) {
                        supabaseClient.postgrest
                            .from("medical_records")
                            .update(insertPayload) {
                                filter { eq("id", existingRecordId) }
                            }
                    } else {
                        supabaseClient.postgrest
                            .from("medical_records")
                            .insert(insertPayload)
                    }
                }
            }.onSuccess {
                _uiState.update { it.copy(isSavingNotes = false, notesSaved = true) }
            }.onFailure { error ->
                SecureLog.error("[Telemedicine] Failed saving clinical notes", error)
                _uiState.update { it.copy(isSavingNotes = false) }
            }
        }
    }

    fun toggleVideo() {
        engine.toggleVideo()
    }

    fun toggleAudio() {
        engine.toggleAudio()
    }

    fun toggleSpeaker() {
        val newState = !_uiState.value.isSpeakerOn
        setSpeakerEnabled(newState)
        _uiState.update { it.copy(isSpeakerOn = newState) }
    }

    @Suppress("DEPRECATION")
    private fun setSpeakerEnabled(enabled: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (enabled) {
                val speaker = audioManager.availableCommunicationDevices
                    .firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                if (speaker != null) audioManager.setCommunicationDevice(speaker)
            } else {
                audioManager.clearCommunicationDevice()
            }
        } else {
            audioManager.isSpeakerphoneOn = enabled
        }
    }

    fun toggleChat() {
        _uiState.update { state ->
            val opening = !state.isChatOpen
            state.copy(
                isChatOpen = opening,
                unreadChatMessages = if (opening) 0 else state.unreadChatMessages,
                activeClinicalFunction = if (opening) null else state.activeClinicalFunction,
                isMediaMenuExpanded = false,
            )
        }
    }

    private fun loadPatientClinicalContext(patientId: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingClinicalContext = true) }
            val context = doctorRepository.getPatientClinicalContext(patientId).getOrNull()
            _uiState.update { state ->
                val existing = state.patientClinicalContext
                val effectiveContext = when {
                    context == null -> existing
                    context.hasAnamnesis -> context.copy(
                        chiefComplaint = context.chiefComplaint?.takeIf { it.isNotBlank() }
                            ?: existing?.chiefComplaint,
                        presentIllness = context.presentIllness?.takeIf { it.isNotBlank() }
                            ?: existing?.presentIllness,
                        medications = context.medications?.takeIf { it.isNotBlank() }
                            ?: existing?.medications,
                    )
                    context.allergies.isNotEmpty() || context.ageYears != null || context.gender != null -> {
                        (existing ?: PatientClinicalContext()).copy(
                            allergies = (existing?.allergies.orEmpty() + context.allergies).distinct(),
                            ageYears = context.ageYears ?: existing?.ageYears,
                            gender = context.gender ?: existing?.gender,
                        )
                    }
                    else -> existing
                }
                val guidance = CallClinicalGuidanceBuilder.fromLocalContext(
                    context = effectiveContext,
                    appointmentNotes = state.appointmentNotes,
                    preconsultationReason = state.preconsultationReason,
                    countryCode = state.doctorCountryCode ?: state.patientCareCountryCode,
                )
                state.copy(
                    patientClinicalContext = effectiveContext,
                    clinicalGuidance = guidance,
                    isLoadingClinicalContext = false,
                )
            }
        }
    }

    fun sendMessage(text: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return

        if (engine.sendChatMessage(trimmed)) {
            val msg = ChatMessage(
                id = "local-${System.currentTimeMillis()}",
                text = trimmed,
                senderId = callUserId,
                senderType = callUserType,
                senderName = callUserName,
                timestamp = System.currentTimeMillis(),
            )
            _uiState.update { state ->
                state.copy(chatMessages = state.chatMessages + msg)
            }
        } else {
            val systemMessage = ChatMessage(
                id = "system-${System.currentTimeMillis()}",
                text = context.getString(R.string.in_call_chat_send_error),
                senderId = "system",
                senderType = "system",
                senderName = "Sistema",
                timestamp = System.currentTimeMillis(),
            )
            _uiState.update { state ->
                state.copy(chatMessages = state.chatMessages + systemMessage)
            }
        }
    }

    fun toggleControlsVisibility() {
        _uiState.update { it.copy(showControls = !it.showControls) }
    }

    private fun hasExternalAudioHeadsetConnected(): Boolean {
        val outputs = runCatching { audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS) }.getOrNull() ?: return false
        return outputs.any { device ->
            when (device.type) {
                AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
                AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
                AudioDeviceInfo.TYPE_WIRED_HEADSET,
                AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
                AudioDeviceInfo.TYPE_USB_HEADSET -> true
                else -> Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && (
                    device.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                        device.type == AudioDeviceInfo.TYPE_BLE_SPEAKER
                )
            }
        }
    }

    private fun setupAudioForCall() {
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        val useBuiltinSpeaker = !hasExternalAudioHeadsetConnected()
        setSpeakerEnabled(useBuiltinSpeaker)
        _uiState.update { it.copy(isSpeakerOn = useBuiltinSpeaker) }
    }

    private fun restoreAudio() {
        audioManager.mode = AudioManager.MODE_NORMAL
        setSpeakerEnabled(false)
    }

    private fun observeEngine() {
        if (engineObserversBound) return
        engineObserversBound = true

        viewModelScope.launch {
            engine.connectionState.collect { state ->
                _uiState.update { current ->
                    val isPatientWaiting = !current.isDoctor && engine.remoteVideoTrack.value == null
                    val effectiveState = if (!current.isDoctor && !callRequestedByPatient) {
                        ConnectionState.DISCONNECTED
                    } else if (isPatientWaiting && state == ConnectionState.DISCONNECTED && callRequestedByPatient) {
                        ConnectionState.CONNECTING
                    } else {
                        state
                    }
                    current.copy(
                        connectionState = effectiveState,
                        // isWaitingRoom derivado y no monotónico: cuando el estado llega a CONNECTED
                        // (médico en sala) la sala de espera cede paso a la llamada activa.
                        isWaitingRoom = isPatientWaiting && effectiveState != ConnectionState.CONNECTED,
                        sessionStatusMessage = when {
                            !current.isDoctor && !callRequestedByPatient -> null
                            effectiveState == ConnectionState.CONNECTING -> "Llamando al médico..."
                            effectiveState == ConnectionState.CONNECTED -> null
                            effectiveState == ConnectionState.RECONNECTING -> "Recuperando la conexión..."
                            else -> current.sessionStatusMessage
                        },
                    )
                }
                if (state == ConnectionState.CONNECTING) {
                    val callId = _uiState.value.activeCallId ?: appointmentId
                    if (callId.isNotBlank() && !previewOnlyMode && callUserType != "guest" && !reportedRemotePeerConnected) {
                        viewModelScope.launch {
                            telemedicineRepository.updateCallStatus(callId, "connecting")
                        }
                    }
                }
                if (state == ConnectionState.CONNECTED) {
                    CallTelemetry.recordMilestone(null, "T4_SFU_MEDIA_CONNECTED")
                    videoCallStateHolder.setInVideoCall(true)
                    CallNotificationService.start(context)
                    sessionRetryJob?.cancel()
                    // Local SFU connection only proves this participant opened a media session.
                    // Keep call status in 'connecting' until the remote peer actually joins
                    // (remote video track or peer data channel ready) or backend confirms both
                    // doctor_cf_session_id and patient_cf_session_id.
                    val callId = _uiState.value.activeCallId ?: appointmentId
                    if (callId.isNotBlank() && !previewOnlyMode && callUserType != "guest" && !reportedRemotePeerConnected) {
                        viewModelScope.launch {
                            telemedicineRepository.updateCallStatus(callId, "connecting")
                        }
                    }
                }
            }
        }

        viewModelScope.launch {
            engine.isVideoEnabled.collect { enabled ->
                _uiState.update { it.copy(isVideoEnabled = enabled) }
            }
        }

        viewModelScope.launch {
            engine.isAudioEnabled.collect { enabled ->
                _uiState.update { it.copy(isAudioEnabled = enabled) }
            }
        }

        viewModelScope.launch {
            engine.chatReady.collect { ready ->
                _uiState.update { it.copy(chatReady = ready) }
                if (ready) {
                    markRemotePeerConnectedIfNeeded()
                }
            }
        }

        viewModelScope.launch {
            engine.chatMessages.collect { msg ->
                _uiState.update { state ->
                    val isOwnMessage = msg.senderId == callUserId
                    val unreadDelta = if (!state.isChatOpen && !isOwnMessage && msg.senderType != "system") 1 else 0
                    state.copy(
                        chatMessages = state.chatMessages + msg,
                        unreadChatMessages = state.unreadChatMessages + unreadDelta,
                    )
                }
            }
        }

        viewModelScope.launch {
            engine.qualitySummary.collect { summary ->
                _uiState.update { it.copy(qualitySummary = summary) }
            }
        }

        viewModelScope.launch {
            engine.remoteVideoTrack.collect { track ->
                _uiState.update { it.copy(hasRemoteVideo = track != null) }
                if (track != null) {
                    markRemotePeerConnectedIfNeeded()
                }
            }
        }

        viewModelScope.launch {
            engine.isAutoDegradedToAudio.collect { autoDegraded ->
                _uiState.update { it.copy(isAutoDegradedToAudio = autoDegraded) }
            }
        }

        viewModelScope.launch {
            engine.isFrontCamera.collect { isFront ->
                _uiState.update { it.copy(isFrontCamera = isFront) }
            }
        }

        viewModelScope.launch {
            engine.isTorchEnabled.collect { torchOn ->
                _uiState.update { it.copy(isTorchEnabled = torchOn) }
            }
        }

        viewModelScope.launch {
            engine.zoomRatio.collect { ratio ->
                _uiState.update { it.copy(cameraZoomRatio = ratio) }
            }
        }

        viewModelScope.launch {
            engine.lightingAlert.collect { alert ->
                _uiState.update { it.copy(lightingAlert = alert) }
            }
        }
    }

    fun reactivateVideo() {
        engine.reactivateVideoAfterAutoDegrade()
    }

    fun updatePreconsultationReason(reason: String) {
        _uiState.update { it.copy(preconsultationReason = reason, isPreconsultationSaved = false) }
    }

    fun updatePreconsultationSymptoms(symptoms: String) {
        _uiState.update { it.copy(preconsultationSymptoms = symptoms, isPreconsultationSaved = false) }
    }

    fun updatePreconsultationEvolution(evolution: String) {
        _uiState.update { it.copy(preconsultationEvolution = evolution, isPreconsultationSaved = false) }
    }

    fun savePreconsultation() {
        val state = _uiState.value
        val reason = state.preconsultationReason.ifBlank { "Control o chequeo" }
        val symptoms = if (state.preconsultationSymptoms.isNotBlank()) "\nSíntomas: ${state.preconsultationSymptoms}" else ""
        val formattedSummary = "Motivo: $reason$symptoms"

        _uiState.update {
            it.copy(
                isPreconsultationSaved = true,
                consultationNotes = if (it.consultationNotes.isBlank()) formattedSummary else "${it.consultationNotes}\n\n$formattedSummary",
            )
        }

        if (appointmentId.isNotBlank() && !previewOnlyMode) {
            viewModelScope.launch {
                appointmentRepository.updateAppointmentNotes(appointmentId, formattedSummary)
            }
        }
    }

    private fun startTimer() {
        timerJob?.cancel()
        timerJob = viewModelScope.launch {
            while (true) {
                val elapsed = (System.currentTimeMillis() - callStartTimeMs) / 1000
                _uiState.update { it.copy(callDurationSeconds = elapsed) }
                kotlinx.coroutines.delay(1000)
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        disconnectCallMedia()
    }

    private fun patientStatusMessage(manualRetry: Boolean): String = when {
        manualRetry -> "Llamando al médico..."
        callRequestedByPatient -> "Conectando con tu consulta..."
        else -> "Esperando al médico..."
    }

    private suspend fun attemptSessionConnection(manualRetry: Boolean) {
        if (!callStarted) return

        val effectiveRoom = explicitRoomId.takeIf { it.isNotBlank() } ?: incomingRoomId
        val isPharmacyRoom = effectiveRoom.startsWith("cf-room") || effectiveRoom.startsWith("room_pharmacy")

        _uiState.update { current ->
            current.copy(
                connectionState = ConnectionState.CONNECTING,
                isAuthorizationBlocked = false,
                isPreviewOnlyMode = false,
                isWaitingRoom = !current.isDoctor && !isPharmacyRoom,
                sessionStatusMessage = if (!current.isDoctor) {
                    if (isPharmacyRoom) "Conectando con la sala de guardia..." else patientStatusMessage(manualRetry)
                } else if (manualRetry) {
                    "Intentando conectar con la sala..."
                } else {
                    current.sessionStatusMessage ?: "Conectando con la sala..."
                },
            )
        }

        if (effectiveRoom.isNotBlank()) {
            sessionRetryJob?.cancel()
            _uiState.update {
                it.copy(
                    activeCallId = effectiveRoom,
                    connectionState = ConnectionState.CONNECTING,
                    isPreviewOnlyMode = false,
                    isWaitingRoom = !it.isDoctor && !isPharmacyRoom,
                    sessionStatusMessage = if (it.isDoctor) "Conectando con la sala..." else if (isPharmacyRoom) "Conectando con la sala de guardia..." else patientStatusMessage(manualRetry),
                )
            }
            // Run ICE server fetching asynchronously in background so engine.connect starts immediately
            viewModelScope.launch {
                val dynamicIce = telemedicineRepository.getIceServers().getOrNull()?.map { it.toPeerConnectionIceServer() }
                if (!dynamicIce.isNullOrEmpty()) {
                    engine.updateIceServers(dynamicIce)
                }
            }
            turnManager.startTurnCredentialRefresh(
                scope = viewModelScope,
                onRefreshed = { freshServers ->
                    val ice = freshServers.map { it.toPeerConnectionIceServer() }
                    if (ice.isNotEmpty()) {
                        engine.updateIceServers(ice)
                    }
                }
            )
            engine.connect(effectiveRoom, null)
            return
        }

        val sessionResult = if (_uiState.value.isDoctor && !previewOnlyMode && appointmentId.isNotBlank()) {
            telemedicineRepository.startDoctorCall(appointmentId, _uiState.value.patientId.takeIf { it.isNotBlank() })
        } else {
            telemedicineRepository.getSession(appointmentId)
        }

        sessionResult
            .onSuccess { sessionInfo ->
                sessionRetryJob?.cancel()

                val dynamicIce = if (sessionInfo.iceServers.isNotEmpty()) {
                    sessionInfo.iceServers.map { it.toPeerConnectionIceServer() }
                } else {
                    telemedicineRepository.getIceServers().getOrNull()?.map { it.toPeerConnectionIceServer() } ?: emptyList()
                }
                if (dynamicIce.isNotEmpty()) {
                    engine.updateIceServers(dynamicIce)
                }

                turnManager.startTurnCredentialRefresh(
                    scope = viewModelScope,
                    onRefreshed = { freshServers ->
                        val ice = freshServers.map { it.toPeerConnectionIceServer() }
                        if (ice.isNotEmpty()) {
                            engine.updateIceServers(ice)
                        }
                    }
                )

                _uiState.update {
                    it.copy(
                        activeCallId = sessionInfo.sessionId,
                        connectionState = ConnectionState.CONNECTING,
                        isPreviewOnlyMode = false,
                        isWaitingRoom = !it.isDoctor,
                        sessionStatusMessage = if (it.isDoctor) "Conectando con la sala y llamando al paciente..." else patientStatusMessage(manualRetry),
                    )
                }
                engine.connect(sessionInfo.roomId, sessionInfo.signalingUrl)
            }
            .onFailure { error ->
                val logContext = if (manualRetry) {
                    "Failed resolving telemedicine session after manual retry"
                } else {
                    "Telemedicine session unavailable, keeping local preview active"
                }
                SecureLog.warn(logContext, error)
                enterWaitingRoom(error)
            }
    }

    private fun enterWaitingRoom(error: Throwable) {
        _uiState.update {
            it.copy(
                connectionState = if (it.isDoctor || callRequestedByPatient) ConnectionState.CONNECTING else ConnectionState.DISCONNECTED,
                isPreviewOnlyMode = false,
                isWaitingRoom = true,
                sessionStatusMessage = if (it.isDoctor || callRequestedByPatient) "Llamando al médico..." else null,
            )
        }
        if (_uiState.value.isDoctor || callRequestedByPatient) {
            scheduleSessionRetry()
        }
    }

    private fun scheduleSessionRetry() {
        if (!_uiState.value.isDoctor && !callRequestedByPatient) return
        if (sessionRetryJob?.isActive == true) return

        sessionRetryJob = viewModelScope.launch {
            while (callStarted && (callRequestedByPatient || _uiState.value.isDoctor)) {
                kotlinx.coroutines.delay(8_000)
                if (!_uiState.value.isWaitingRoom) break
                attemptSessionConnection(manualRetry = false)
            }
        }
    }

    private fun markRemotePeerConnectedIfNeeded() {
        if (reportedRemotePeerConnected) return
        reportedRemotePeerConnected = true
        if (callStartTimeMs == 0L) {
            sessionRetryJob?.cancel()
            callStartTimeMs = System.currentTimeMillis()
            startTimer()
        }
        val callId = _uiState.value.activeCallId ?: appointmentId
        if (callId.isNotBlank() && !previewOnlyMode && callUserType != "guest") {
            viewModelScope.launch {
                telemedicineRepository.updateCallStatus(callId, "connected")
            }
        }
    }

    private fun startConsultationStatusMonitor(effectiveRoomId: String, dispatchId: String?) {
        consultationMonitorJob?.cancel()
        if (previewOnlyMode) return

        consultationMonitorJob = viewModelScope.launch {
            var targetDispatchId = dispatchId
            val isPharmacyRoom = effectiveRoomId.startsWith("cf-room") || effectiveRoomId.startsWith("room_pharmacy")

            while (callStarted) {
                kotlinx.coroutines.delay(2_000)
                if (!callStarted) break

                if (isPharmacyRoom || !targetDispatchId.isNullOrBlank()) {
                    val isGuestSession = callUserType == "guest" || authRepository.getCurrentUser() == null
                    val status: DispatchStatusDto? = if (isGuestSession) {
                        // Never query pharmacy_dispatch_requests directly as anon (401 / clinical PII).
                        // Poll via the guest-token-bound HTTP endpoint instead.
                        runCatching {
                            pharmacyDispatchRepository.getGuestRequestStatusForRoom(effectiveRoomId)
                        }.getOrNull()?.let { guestReq ->
                            DispatchStatusDto(id = guestReq.id, status = guestReq.status)
                        }
                    } else {
                        runCatching {
                            supabaseClient.postgrest.from("pharmacy_dispatch_requests")
                                .select(Columns.list("id", "status")) {
                                    filter {
                                        if (!targetDispatchId.isNullOrBlank()) {
                                            eq("id", targetDispatchId)
                                        } else {
                                            eq("cloudflare_room_id", effectiveRoomId)
                                        }
                                    }
                                    limit(1)
                                }.decodeSingleOrNull<DispatchStatusDto>()
                        }.getOrNull()
                    }

                    if (status != null) {
                        targetDispatchId = status.id
                        if (status.status == "completed" || status.status == "cancelled" || status.status == "expired") {
                            SecureLog.info("[VideoCallVM] Pharmacy dispatch request reached ${status.status}. Terminating call.")
                            _uiState.update {
                                it.copy(
                                    connectionState = ConnectionState.DISCONNECTED,
                                    sessionStatusMessage = "La consulta ha finalizado.",
                                )
                            }
                            disconnectCallMedia()
                            break
                        }
                    }
                } else if (appointmentId.isNotBlank() && callUserType != "guest") {
                    val appt = runCatching {
                        supabaseClient.postgrest.from("appointments")
                            .select(Columns.list("status")) {
                                filter { eq("id", appointmentId) }
                                limit(1)
                            }.decodeSingleOrNull<DispatchStatusDto>()
                    }.getOrNull()

                    if (appt != null && (appt.status == "completed" || appt.status == "cancelled")) {
                        SecureLog.info("[VideoCallVM] Appointment reached ${appt.status} in DB. Terminating call.")
                        _uiState.update {
                            it.copy(
                                connectionState = ConnectionState.DISCONNECTED,
                                sessionStatusMessage = "La consulta ha finalizado.",
                            )
                        }
                        disconnectCallMedia()
                        break
                    }
                }
            }
        }
    }

    private fun waitingRoomMessage(raw: String?): String {
        val normalized = raw?.lowercase().orEmpty()
        return when {
            "network" in normalized || "timeout" in normalized ->
                "Consultorio virtual conectado. Reintentando enlace en segundo plano..."
            "no telemedicine call found" in normalized || "no telemedicine" in normalized ->
                "Consultorio conectado. El profesional está revisando tu ficha clínica previa."
            else ->
                "Sala de espera activa. El profesional ingresará a la consulta en unos momentos."
        }
    }

    private fun IceServerInfo.toPeerConnectionIceServer(): PeerConnection.IceServer {
        val builder = PeerConnection.IceServer.builder(urls)
        if (username != null) builder.setUsername(username)
        if (credential != null) builder.setPassword(credential)
        return builder.createIceServer()
    }


    /**
     * Brazil-only handoff to the official Memed browser module.
     * The server performs the authoritative doctor, patient, consent and encounter checks.
     */
    val hasMemedEncounter: Boolean
        get() = MemedEncounterTargetResolver.resolve(
            appointmentId,
            activePharmacyDispatchId,
        ) != null

    fun openMemedForBrazil() {
        val state = _uiState.value
        val target = MemedEncounterTargetResolver.resolve(
            appointmentId,
            activePharmacyDispatchId,
        )
        val serverValidatedDispatch = target?.queryKey == "requestId" &&
            activePharmacyDispatchId == target.encounterId
        if (!state.isDoctor || previewOnlyMode || target == null ||
            !state.canIssueDocuments || state.doctorCountryCode != "BR" || state.patientCareCountryCode != "BR" ||
            (state.patientId.isBlank() && !serverValidatedDispatch)
        ) {
            _uiState.update {
                it.copy(memedLaunchError = "Consulta brasileira não autorizada para emissão digital")
            }
            return
        }
        if (state.isOpeningMemed || state.isVerifyingMemedPrescription) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(isOpeningMemed = true, memedLaunchError = null, memedLaunchNotice = null, memedSession = null)
            }
            val launch = if (target.queryKey == "requestId") {
                memedMobileBridgeRepository.createLaunchForDispatch(target.encounterId)
            } else {
                memedMobileBridgeRepository.createLaunch(target.encounterId)
            }
            launch.onSuccess { session ->
                    _uiState.update { it.copy(isOpeningMemed = false, memedSession = session) }
                }
                .onFailure {
                    _uiState.update {
                        it.copy(
                            isOpeningMemed = false,
                            memedLaunchError = "Emissor digital indisponível. Verifique a habilitação e os dados da consulta.",
                        )
                    }
                }
        }
    }

    suspend fun retryMemedHandoff(
        canonicalLaunchUrl: String,
        forceRefreshSession: Boolean,
    ): Result<String> = memedMobileBridgeRepository.createSessionExchangeForLaunchUrl(
        canonicalLaunchUrl = canonicalLaunchUrl,
        forceRefreshSession = forceRefreshSession,
    )

    /** Consume the session before launching the in-call WebView to avoid duplicate overlays on recreation. */
    fun consumeMemedLaunchSession() {
        _uiState.update { it.copy(memedSession = null) }
    }

    fun reportMemedBrowserError() {
        _uiState.update {
            it.copy(memedLaunchError = "Navegador compatível não encontrado para abrir o emissor digital.", memedLaunchNotice = null)
        }
    }

    /**
     * Reconcile the browser return with the server-owned prescription record.
     * A browser close or callback alone never counts as a successful issuance.
     */
    fun verifyMemedDispatchPrescriptionOnReturn() {
        val requestId = activePharmacyDispatchId?.takeIf { it.isNotBlank() } ?: return
        val state = _uiState.value
        if (!state.isDoctor || !state.canIssueDocuments || state.doctorCountryCode != "BR" ||
            state.patientCareCountryCode != "BR" || state.isVerifyingMemedPrescription
        ) return

        viewModelScope.launch {
            _uiState.update {
                it.copy(isVerifyingMemedPrescription = true, memedLaunchError = null, memedLaunchNotice = null)
            }
            try {
                val patientId = state.patientId.takeIf { it.isNotBlank() }
                    ?: supabaseClient.postgrest
                        .from("pharmacy_dispatch_requests")
                        .select(Columns.list("id", "patient_id")) {
                            filter { eq("id", requestId) }
                            limit(1)
                        }
                        .decodeSingleOrNull<DispatchPatientContextDto>()
                        ?.patientId
                        ?.takeIf { it.isNotBlank() }
                    ?: throw IllegalStateException("Paciente vinculado à consulta não encontrado")
                _uiState.update { it.copy(patientId = patientId) }
                val userId = callUserId.ifBlank {
                    authRepository.getCurrentUser()?.id.orEmpty()
                }
                require(userId.isNotBlank()) { "Sesión médica no disponible" }
                val doctorId = supabaseClient.postgrest
                    .from("doctors")
                    .select(Columns.list("id")) {
                        filter { eq("user_id", userId) }
                    }
                    .decodeSingleOrNull<DoctorRecordIdDto>()?.id
                    ?: throw IllegalStateException("Perfil médico no encontrado")

                var confirmation: com.autamedica.android.data.repository.MemedDispatchPrescriptionConfirmation? = null
                for (attempt in 0 until 10) {
                    confirmation = memedMobileBridgeRepository.findVerifiedDispatchPrescription(
                        requestId = requestId,
                        patientId = patientId,
                        doctorId = doctorId,
                    ).getOrThrow()
                    if (confirmation != null) break
                    kotlinx.coroutines.delay(1_200L)
                }

                val confirmed = confirmation
                if (confirmed == null) {
                    _uiState.update {
                        it.copy(
                            isVerifyingMemedPrescription = false,
                            memedLaunchError = "El emisor digital no confirmó una receta nueva para esta consulta. Reabra el módulo y finalice la emisión.",
                            memedLaunchNotice = null,
                        )
                    }
                    return@launch
                }

                var notice = "Receita digital confirmada pelo emissor."
                if (lastMemedConfirmedDispatchId != requestId) {
                    val message = "O emissor digital confirmou o registro da receita nesta consulta. Identificador: ${confirmed.providerPrescriptionId}."
                    val notificationQueued = engine.sendChatMessage(message)
                    if (notificationQueued) {
                        val localMessage = ChatMessage(
                            id = "local-memed-rx-${System.currentTimeMillis()}",
                            text = message,
                            senderId = callUserId,
                            senderType = callUserType,
                            senderName = callUserName,
                            timestamp = System.currentTimeMillis(),
                        )
                        _uiState.update { current ->
                            current.copy(chatMessages = current.chatMessages + localMessage)
                        }
                        lastMemedConfirmedDispatchId = requestId
                        notice = "Receita digital confirmada. Notificação enviada ao chat da consulta."
                    } else {
                        SecureLog.warn(
                            "[Telemedicine] Memed prescription verified; consultation chat is not ready for notification",
                        )
                        notice = "Receita digital confirmada. O chat não confirmou o envio da notificação ao paciente."
                    }
                }
                _uiState.update {
                    it.copy(
                        isVerifyingMemedPrescription = false,
                        memedLaunchError = null,
                        memedLaunchNotice = notice,
                    )
                }
            } catch (error: Exception) {
                SecureLog.error("[Telemedicine] Failed reconciling Memed dispatch issuance", error)
                _uiState.update {
                    it.copy(
                        isVerifyingMemedPrescription = false,
                        memedLaunchError = "No fue posible confirmar el registro de la receta digital.",
                        memedLaunchNotice = null,
                    )
                }
            }
        }
    }

    fun issueInCallPrescription(
        medicationName: String,
        dosage: String,
        instructions: String,
        diagnosis: String,
        validationMessage: String,
        fallbackErrorMessage: String,
        patientMissingMessage: String,
        nativeIssuerUnavailableMessage: String,
        defaultDosage: String,
        defaultFrequency: String,
        defaultDuration: String,
        defaultInstructions: String,
        prescriptionNotes: String,
        onResult: (Boolean, String?) -> Unit,
    ) {
        issueInCallPrescriptionItems(
            draftItems = listOf(
                InCallPrescriptionDraftItem(
                    medicationName = medicationName,
                    dosage = dosage,
                    instructions = instructions,
                ),
            ),
            diagnosis = diagnosis,
            notes = prescriptionNotes,
            validationMessage = validationMessage,
            fallbackErrorMessage = fallbackErrorMessage,
            patientMissingMessage = patientMissingMessage,
            nativeIssuerUnavailableMessage = nativeIssuerUnavailableMessage,
            defaultDosage = defaultDosage,
            defaultFrequency = defaultFrequency,
            defaultDuration = defaultDuration,
            defaultInstructions = defaultInstructions,
            prescriptionNotes = prescriptionNotes,
            onResult = onResult,
        )
    }

    fun issueInCallPrescriptionItems(
        draftItems: List<InCallPrescriptionDraftItem>,
        diagnosis: String,
        notes: String = "",
        validationMessage: String,
        fallbackErrorMessage: String,
        patientMissingMessage: String,
        nativeIssuerUnavailableMessage: String,
        defaultDosage: String,
        defaultFrequency: String,
        defaultDuration: String,
        defaultInstructions: String,
        prescriptionNotes: String,
        onResult: (Boolean, String?) -> Unit = { _, _ -> },
    ) {
        if (_uiState.value.isIssuingPrescription) return
        val cleanedItems = draftItems
            .map { item ->
                item.copy(
                    medicationName = item.medicationName.trim(),
                    dosage = item.dosage.trim(),
                    frequency = item.frequency.trim(),
                    duration = item.duration.trim(),
                    instructions = item.instructions.trim(),
                )
            }
            .filter { it.medicationName.isNotEmpty() }
        val trimmedDiagnosis = diagnosis.trim()

        if (cleanedItems.isEmpty() || trimmedDiagnosis.isEmpty()) {
            _uiState.update {
                it.copy(
                    prescriptionDraft = it.prescriptionDraft.copy(errorMessage = validationMessage),
                )
            }
            onResult(false, validationMessage)
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isIssuingPrescription = true,
                    inCallClinicalError = null,
                    prescriptionDraft = it.prescriptionDraft.copy(errorMessage = null),
                )
            }
            runCatching {
                check(_uiState.value.canIssuePrescription) { "doctor_credentials_required" }
                val country = InCallDocumentPolicy.requireCountry(_uiState.value.doctorCountryCode)
                if (!InCallDocumentPolicy.canUseNativePrescriptionIssuer(country)) {
                    throw IllegalStateException(nativeIssuerUnavailableMessage)
                }
                var targetPatientId = _uiState.value.patientId.takeIf { it.isNotBlank() }
                if (targetPatientId == null && appointmentId.isNotBlank() && !previewOnlyMode) {
                    val appt = runCatching { appointmentRepository.getAppointmentById(appointmentId).getOrNull() }.getOrNull()
                    targetPatientId = appt?.patientId
                    if (!targetPatientId.isNullOrBlank()) {
                        _uiState.update { it.copy(patientId = targetPatientId) }
                    }
                }
                if (targetPatientId.isNullOrBlank()) {
                    throw IllegalStateException(patientMissingMessage)
                }

                val items = cleanedItems.map { item ->
                    PrescriptionItem(
                        medicationName = item.medicationName,
                        genericName = item.genericName.ifBlank { item.medicationName },
                        dosage = item.dosage.ifBlank { defaultDosage },
                        frequency = item.frequency.ifBlank { defaultFrequency },
                        duration = item.duration.ifBlank { defaultDuration },
                        instructions = item.instructions.ifBlank { defaultInstructions },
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

                val treatmentEval = runCatching {
                    val activeContext = prescriptionRepository.getPatientActiveTreatmentContext(targetPatientId).getOrNull()
                    val baseline = activeContext?.extractBaselineComedications().orEmpty()
                    val safetyCtx = activeContext?.deriveInitialPatientContext()
                        ?: com.autamedica.android.domain.model.GuardiaPatientContextInput()
                    val evalReq = com.autamedica.android.domain.model.RegimenEvaluationRequest(
                        patientId = targetPatientId,
                        candidateDrugs = items.map { item ->
                            com.autamedica.android.domain.model.RegimenDrugInput(
                                drugId = item.vademecumDrugId,
                                rawName = item.genericName.ifBlank { item.medicationName },
                                dosage = item.dosage,
                                source = "incall_prescription",
                            )
                        },
                        comedicationDrugs = baseline,
                        patientContext = safetyCtx,
                    )
                    evalReq to prescriptionRepository.evaluateTreatmentGuardia(evalReq).getOrThrow()
                }.getOrNull()

                if (treatmentEval != null && treatmentEval.second.overallDecision.isBlockingOrRequiresOverride) {
                    val blockingLocale = if (country.equals("BR", ignoreCase = true)) {
                        java.util.Locale.forLanguageTag("pt-BR")
                    } else {
                        java.util.Locale.getDefault()
                    }
                    val blockingMessage = com.autamedica.android.domain.model.VademecumGuardiaLocalizer
                        .localizeBlockingSummary(treatmentEval.second, blockingLocale)
                    throw IllegalStateException(blockingMessage)
                }

                val request = CreatePrescriptionRequest(
                    patientId = targetPatientId,
                    items = items,
                    diagnosis = trimmedDiagnosis,
                    notes = notes.trim().ifBlank { prescriptionNotes },
                    countryCode = country,
                )

                val issued = prescriptionRepository.createPrescription(request).getOrThrow()
                if (treatmentEval != null) {
                    runCatching {
                        prescriptionRepository.logVademecumRegimenEvaluation(
                            patientId = targetPatientId,
                            request = treatmentEval.first,
                            evaluation = treatmentEval.second,
                            prescriptionId = issued.id,
                        )
                    }
                }
                issued
            }.onSuccess { prescription ->
                val cuir = prescription.cuir ?: prescription.id.take(8)
                val chatMsg = if ((_uiState.value.patientCareCountryCode ?: _uiState.value.doctorCountryCode) == "BR") "📋 Receita emitida na AutaMedica. Código de validação: $cuir. PDF: ${prescription.signedPdfUrl.orEmpty()}" else "📋 Receta emitida en AutaMedica. Código de verificación: $cuir. PDF: ${prescription.signedPdfUrl.orEmpty()}"
                engine.sendChatMessage(chatMsg)
                val localMsg = ChatMessage(
                    id = "local-rx-${System.currentTimeMillis()}",
                    text = chatMsg,
                    senderId = callUserId,
                    senderType = callUserType,
                    senderName = callUserName,
                    timestamp = System.currentTimeMillis(),
                )
                _uiState.update { state ->
                    state.copy(
                        isIssuingPrescription = false,
                        lastIssuedDocumentCuir = cuir,
                        prescriptionDraft = state.prescriptionDraft.copy(
                            lastIssuedCuir = cuir,
                            errorMessage = null,
                        ),
                        chatMessages = state.chatMessages + localMsg,
                    )
                }
                onResult(true, cuir)
            }.onFailure { err ->
                val errorMsg = UiErrorMapper.map(err, fallbackErrorMessage)
                SecureLog.error("[Telemedicine] Failed issuing prescription in-call", err)
                _uiState.update { state ->
                    state.copy(
                        isIssuingPrescription = false,
                        inCallClinicalError = errorMsg,
                        prescriptionDraft = state.prescriptionDraft.copy(errorMessage = errorMsg),
                    )
                }
                onResult(false, errorMsg)
            }
        }
    }

    fun issueInCallMedicalOrder(
        studyType: StudyType,
        practices: List<String>,
        diagnosis: String,
        notes: String,
        validationMessage: String,
        fallbackErrorMessage: String,
        patientMissingMessage: String,
        onResult: (Boolean, String?) -> Unit = { _, _ -> },
    ) {
        if (_uiState.value.isIssuingOrder) return
        val practiceItems = practices
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .map { PracticeItem(name = it) }
        val trimmedDiagnosis = diagnosis.trim()

        if (practiceItems.isEmpty() || trimmedDiagnosis.isEmpty()) {
            _uiState.update {
                it.copy(orderDraft = it.orderDraft.copy(errorMessage = validationMessage))
            }
            onResult(false, validationMessage)
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isIssuingOrder = true,
                    inCallClinicalError = null,
                    orderDraft = it.orderDraft.copy(errorMessage = null),
                )
            }
            runCatching {
                check(_uiState.value.canIssueDocuments) { "doctor_credentials_required" }
                val country = InCallDocumentPolicy.requireCountry(_uiState.value.doctorCountryCode)
                InCallDocumentPolicy.requireMatchingPatientCountry(
                    patientCountry = _uiState.value.patientCareCountryCode,
                    doctorCountry = country,
                )
                var targetPatientId = _uiState.value.patientId.takeIf { it.isNotBlank() }
                if (targetPatientId == null && appointmentId.isNotBlank() && !previewOnlyMode) {
                    val appt = runCatching { appointmentRepository.getAppointmentById(appointmentId).getOrNull() }.getOrNull()
                    targetPatientId = appt?.patientId
                    if (!targetPatientId.isNullOrBlank()) {
                        _uiState.update { it.copy(patientId = targetPatientId) }
                    }
                }
                if (targetPatientId.isNullOrBlank()) {
                    throw IllegalStateException(patientMissingMessage)
                }

                val request = CreateMedicalOrderRequest(
                    patientId = targetPatientId,
                    studyType = studyType,
                    practices = practiceItems,
                    diagnosis = trimmedDiagnosis,
                    notes = notes.trim().ifBlank { null },
                )
                medicalOrderRepository.createMedicalOrder(request).getOrThrow()
            }.onSuccess { order ->
                val cuir = order.cuir ?: order.id.take(8)
                val targetCountry = _uiState.value.patientCareCountryCode ?: _uiState.value.doctorCountryCode
                val chatMsg = if (targetCountry == "BR") {
                    "📋 Pedido de exames emitido na AutaMedica. Código de validação: $cuir."
                } else {
                    "📋 Pedido de estudios emitido en AutaMedica. Código de verificación: $cuir."
                }
                engine.sendChatMessage(chatMsg)
                val localMsg = ChatMessage(
                    id = "local-order-${System.currentTimeMillis()}",
                    text = chatMsg,
                    senderId = callUserId,
                    senderType = callUserType,
                    senderName = callUserName,
                    timestamp = System.currentTimeMillis(),
                )
                _uiState.update { state ->
                    state.copy(
                        isIssuingOrder = false,
                        lastIssuedDocumentCuir = cuir,
                        orderDraft = state.orderDraft.copy(
                            lastIssuedCuir = cuir,
                            errorMessage = null,
                        ),
                        chatMessages = state.chatMessages + localMsg,
                    )
                }
                onResult(true, cuir)
            }.onFailure { err ->
                val errorMsg = UiErrorMapper.map(err, fallbackErrorMessage)
                SecureLog.error("[Telemedicine] Failed issuing medical order in-call", err)
                _uiState.update { state ->
                    state.copy(
                        isIssuingOrder = false,
                        inCallClinicalError = errorMsg,
                        orderDraft = state.orderDraft.copy(errorMessage = errorMsg),
                    )
                }
                onResult(false, errorMsg)
            }
        }
    }

    fun issueInCallCertificate(
        type: CertificateType,
        daysOfRest: Int,
        diagnosis: String,
        hideDiagnosis: Boolean,
        invalidDaysMessage: String,
        diagnosisRequiredMessage: String,
        draftObservations: String,
        fallbackErrorMessage: String,
        patientMissingMessage: String,
        onResult: (Boolean, String?) -> Unit = { _, _ -> },
    ) {
        if (_uiState.value.isIssuingCertificate) return
        val trimmedDiagnosis = diagnosis.trim()
        val effectiveRest = daysOfRest

        if (effectiveRest !in 0..365) {
            _uiState.update {
                it.copy(certificateDraft = it.certificateDraft.copy(errorMessage = invalidDaysMessage))
            }
            onResult(false, invalidDaysMessage)
            return
        }
        if (effectiveRest > 0 && trimmedDiagnosis.isBlank()) {
            _uiState.update {
                it.copy(certificateDraft = it.certificateDraft.copy(errorMessage = diagnosisRequiredMessage))
            }
            onResult(false, diagnosisRequiredMessage)
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isIssuingCertificate = true,
                    inCallClinicalError = null,
                    certificateDraft = it.certificateDraft.copy(errorMessage = null),
                )
            }
            runCatching {
                check(_uiState.value.canIssueDocuments) { "doctor_credentials_required" }
                val country = CertificateCreationValidator.requireDoctorCountry(_uiState.value.doctorCountryCode)
                if (country == "BR") {
                    throw IllegalStateException("Para o Brasil, emita o atestado pelo emissor digital oficial.")
                }
                var targetPatientId = _uiState.value.patientId.takeIf { it.isNotBlank() }
                if (targetPatientId == null && appointmentId.isNotBlank() && !previewOnlyMode) {
                    val appt = runCatching { appointmentRepository.getAppointmentById(appointmentId).getOrNull() }.getOrNull()
                    targetPatientId = appt?.patientId
                    if (!targetPatientId.isNullOrBlank()) {
                        _uiState.update { it.copy(patientId = targetPatientId) }
                    }
                }
                if (targetPatientId.isNullOrBlank()) {
                    throw IllegalStateException(patientMissingMessage)
                }

                val zoneId = if (country == "BR") ZoneId.of("America/Sao_Paulo")
                    else ZoneId.of("America/Argentina/Buenos_Aires")
                val today = java.time.LocalDate.now(zoneId)
                val startDateStr = today.toString()
                val endDateStr = InCallDocumentPolicy.inclusiveEndDate(today, effectiveRest)?.toString()

                val request = CreateCertificateRequest(
                    patientId = targetPatientId,
                    certificateType = type,
                    daysOfRest = effectiveRest,
                    startDate = startDateStr,
                    endDate = endDateStr,
                    diagnosis = trimmedDiagnosis.takeIf { it.isNotBlank() },
                    hideDiagnosis = hideDiagnosis || country == "BR",
                    observations = draftObservations,
                    countryCode = country,
                )

                medicalCertificateRepository.createCertificate(request).getOrThrow()
            }.onSuccess { certificate ->
                val cuir = certificate.cuir.ifBlank { certificate.id.take(8) }
                val restText = if (effectiveRest > 0) "$effectiveRest días de reposo" else "Sin reposo"
                val isSignedCert = certificate.isActive || certificate.status.equals("signed", ignoreCase = true)
                val targetCountry = _uiState.value.patientCareCountryCode ?: _uiState.value.doctorCountryCode
                val chatMsg = when {
                    targetCountry == "BR" && isSignedCert ->
                        "📋 Atestado médico emitido. Código de validação: $cuir."
                    targetCountry == "BR" ->
                        "📋 Rascunho de atestado médico preparado. Código de validação: $cuir. Assinatura médica pendente."
                    isSignedCert ->
                        "📋 Certificado médico emitido: ${type.displayName} ($restText). Código de verificación: $cuir."
                    else ->
                        "📋 Borrador de certificado preparado: ${type.displayName} ($restText). Código de verificación: $cuir. Firma médica pendiente."
                }
                engine.sendChatMessage(chatMsg)
                val localMsg = ChatMessage(
                    id = "local-cert-${System.currentTimeMillis()}",
                    text = chatMsg,
                    senderId = callUserId,
                    senderType = callUserType,
                    senderName = callUserName,
                    timestamp = System.currentTimeMillis(),
                )
                _uiState.update { state ->
                    state.copy(
                        isIssuingCertificate = false,
                        lastIssuedDocumentCuir = cuir,
                        certificateDraft = state.certificateDraft.copy(
                            lastIssuedCuir = cuir,
                            errorMessage = null,
                        ),
                        chatMessages = state.chatMessages + localMsg,
                    )
                }
                onResult(true, cuir)
            }.onFailure { err ->
                if (err is CancellationException) throw err
                val errorMsg = UiErrorMapper.map(err, fallbackErrorMessage)
                when {
                    CertificateValidationException.isDomainValidationError(err) -> {
                        SecureLog.breadcrumb(
                            "telemedicine.certificate",
                            "[Telemedicine] Certificate issuance rejected by domain validation",
                        )
                    }
                    err is IssuanceTwoFactorRequiredException -> {
                        SecureLog.breadcrumb(
                            "telemedicine.certificate",
                            "[Telemedicine] Certificate issuance requires two-factor confirmation (${err.reason.name})",
                        )
                    }
                    else -> {
                        SecureLog.error("[Telemedicine] Failed issuing certificate in-call", err)
                    }
                }
                _uiState.update { state ->
                    state.copy(
                        isIssuingCertificate = false,
                        inCallClinicalError = errorMsg,
                        certificateDraft = state.certificateDraft.copy(errorMessage = errorMsg),
                    )
                }
                onResult(false, errorMsg)
            }
        }
    }
}

@Serializable
private data class CallPatientCareCountryDto(
    @SerialName("care_country") val careCountry: String? = null,
)

@Serializable
private data class DoctorRecordIdDto(val id: String)

@Serializable
private data class SessionParticipantDto(
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("doctor_id") val doctorId: String? = null,
    @SerialName("appointment_id") val appointmentId: String? = null,
)

@Serializable
private data class PatientRecordIdDto(val id: String)

@Serializable
private data class DispatchRecordDto(
    val id: String,
    @SerialName("assigned_doctor_id") val assignedDoctorId: String? = null,
    @SerialName("patient_dni") val patientDni: String? = null,
    @SerialName("patient_cpf") val patientCpf: String? = null,
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("symptom_summary") val symptomSummary: String? = null,
    @SerialName("requested_by_user_id") val requestedByUserId: String? = null,
)

@Serializable
private data class DispatchPatientContextDto(
    val id: String? = null,
    @SerialName("patient_name") val patientName: String? = null,
    @SerialName("patient_dni") val patientDni: String? = null,
    @SerialName("patient_cpf") val patientCpf: String? = null,
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("patient_phone") val patientPhone: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("symptom_summary") val symptomSummary: String? = null,
    @SerialName("tier_requested") val tierRequested: String? = null,
    @SerialName("requested_by_user_id") val requestedByUserId: String? = null,
)

@Serializable
private data class DispatchStatusDto(
    val id: String = "",
    val status: String = "",
)
