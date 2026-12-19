package com.autamedica.android.presentation.dashboard

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.MedicalServices
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.autamedica.android.R
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import androidx.compose.material3.minimumInteractiveComponentSize
import com.autamedica.android.presentation.dashboard.components.DoctorCockpitHeader
import com.autamedica.android.presentation.dashboard.components.LivePatientRadarDrawer
import com.autamedica.android.presentation.dashboard.components.QuickClinicalActionsBar
import com.autamedica.android.presentation.dashboard.components.UberIncomingDispatchAlert
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.service.DispatchAlertReadiness
import com.autamedica.android.service.DispatchAlertReadinessStatus
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val DOCTOR_TAB_PATIENTS = 2
private const val DOCTOR_TAB_PROFILE = 3

// =============================================================================
// DESIGN TOKENS "AUTAMEDICA OS v2 — UBER DRIVER PARA TELEMEDICINA" (MATERIAL 3)
// Sensación: "Hay pacientes esperando ahora mismo y yo puedo aceptarlos."
// Apple + Uber + Nubank + Linear | M3 | Glassmorphism sutil
// Card radius: 20 dp | Botón principal: 20 dp radius, 58 dp altura
private val AutaBlue = Color(0xFF0EA5E9)      // AutaMedica sky-500
private val AutaGreen = AutamedicaTokens.Colors.CertificateVivid
private val AutaRed = AutamedicaTokens.Colors.DangerVivid
private val MedicalBlue = AutaBlue            // Alias de compatibilidad
private val MedicalSky = Color(0xFF0284C7)   // AutaMedica sky-600
private val SoftBlueBg = AutamedicaTokens.Colors.RxSurface
private val SoftGreenBg = AutamedicaTokens.Colors.CertificateTint
private val SoftRedBg = AutamedicaTokens.Colors.DangerTint
private val SoftSkyBg = Color(0xFFF0F9FF)
private val GlassBorder = Color(0x1E0EA5E9)   // Glassmorphism borde sutil
private val Slate50 = Color(0xFFF8FAFC)
private val Slate100 = Color(0xFFF1F5F9)
private val Slate200 = Color(0xFFE2E8F0)
private val Slate500 = Color(0xFF64748B)
private val Slate700 = Color(0xFF334155)
private val Slate800 = Color(0xFF1E293B)
private val Slate900 = Color(0xFF0F172A)
private val CardRadius = 20.dp

/**
 * Modificador de sombra ultra-suave con glow azul AutaMedica (#0EA5E9)
 */
private fun Modifier.auSoftShadow(radius: Dp = CardRadius): Modifier = this.shadow(
    elevation = 3.dp,
    shape = RoundedCornerShape(radius),
    ambientColor = Color(0x0A000000),
    spotColor = AutaBlue.copy(alpha = 0.10f),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorDashboardScreen(
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToTab: (Int) -> Unit = {},
    onNavigateToDoctorPrescriptions: () -> Unit = {},
    onNavigateToDoctorCertificates: () -> Unit = {},
    onNavigateToDoctorMedicalOrders: () -> Unit = {},
    onNavigateToCreatePrescription: () -> Unit = onNavigateToDoctorPrescriptions,
    onNavigateToCreateCertificate: () -> Unit = onNavigateToDoctorCertificates,
    onNavigateToCreateMedicalOrder: () -> Unit = onNavigateToDoctorMedicalOrders,
    onNavigateToDoctorOnDemand: () -> Unit = {},
    onNavigateToDoctorAgenda: () -> Unit = {},
    onNavigateToDoctorMessages: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: DoctorDashboardViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(RoundedCornerShape(11.dp))
                                .background(com.autamedica.android.presentation.theme.PortalPatientsAction),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Filled.MedicalServices,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Column {
                            Text(
                                text = "AutaMedica",
                                style = MaterialTheme.typography.titleLarge,
                                color = AuTextPrimary,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = (-0.6).sp,
                            )
                            Text(
                                text = stringResource(R.string.doctor_portal_title),
                                style = MaterialTheme.typography.labelSmall,
                                color = com.autamedica.android.presentation.theme.PortalPatientsAction,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                },
                actions = {
                    IconButton(
                        onClick = onNavigateToDoctorAgenda,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color(0xFFE0F2FE)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Default.CalendarMonth,
                                contentDescription = stringResource(R.string.doctor_header_agenda_cd),
                                tint = Color(0xFF0284C7),
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                    IconButton(
                        onClick = onNavigateToDoctorMessages,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(AutamedicaTokens.Colors.OrdersSurface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Email,
                                contentDescription = stringResource(R.string.doctor_header_messages_cd),
                                tint = AutamedicaTokens.Colors.OrdersVivid,
                                modifier = Modifier.size(20.dp),
                            )
                            if (uiState.unreadMessagesCount > 0) {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .align(Alignment.TopEnd)
                                        .clip(CircleShape)
                                        .background(AutamedicaTokens.Colors.Danger),
                                )
                            }
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = AuBackground,
                ),
            )
        },
        bottomBar = {
            // The server has explicitly offered this exact patient to this
            // logged-in doctor. Never derive a room ID from a request ID.
            val incomingAlert: PharmacyDispatchRequest? =
                uiState.simulatedDispatchAlert?.takeIf {
                    uiState.access.canPractice &&
                        uiState.pharmacyOnDutyState.isOnDuty && !it.offerId.isNullOrBlank()
                }
            UberIncomingDispatchAlert(
                request = incomingAlert,
                isClaiming = uiState.claimingPharmacyRequestId == incomingAlert?.id,
                errorMessage = uiState.claimErrorMessage,
                onAccept = { reqId ->
                    viewModel.claimPharmacyRequest(reqId, onNavigateToVideoCall)
                },
                onDismiss = {
                    incomingAlert?.id?.let { viewModel.dismissDispatchAlert(it) } ?: viewModel.dismissDispatchAlert()
                },
                totalSeconds = 30,
            )
        },
        containerColor = AuBackground,
        modifier = modifier,
    ) { innerPadding ->
        PullToRefreshBox(
            isRefreshing = uiState.isRefreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            when {
                !uiState.access.canPractice -> DoctorAccessScreen(
                    access = uiState.access,
                    onRetry = viewModel::refresh,
                )

                else -> {
                    // The next patient must be an actual appointment, never a synthetic one.
                    val nextInQueue = selectNextActiveAppointment(uiState.todayAppointments)
                    val nextSummary = nextInQueue?.patientId?.let { uiState.patientsMap[it] }
                    val fallbackPatientName = stringResource(R.string.doctor_patient_fallback_name)
                    val nextName = nextSummary?.let {
                        "${it.firstName} ${it.lastName}".trim().ifBlank { fallbackPatientName }
                    } ?: fallbackPatientName
                    val nextReason = nextInQueue?.let { resolveConsultationReason(it.notes, it.type) }.orEmpty()
                    val nextTypeLabel = nextInQueue?.let { appointmentTypeLabel(it.type) }.orEmpty()
                    val isNextJoinable = nextInQueue?.let { it.id in uiState.joinableAppointmentIds } ?: false
                    val momentFocus = resolveDoctorMomentFocus(
                        acceptedDispatchRoomId = uiState.acceptedDispatchRoomId,
                        nextAppointment = nextInQueue,
                        joinableAppointmentIds = uiState.joinableAppointmentIds,
                        isOnDuty = uiState.pharmacyOnDutyState.isOnDuty,
                        waitingQueueCount = uiState.liveWaitingQueue.size,
                    )
                    val sectionOrder = resolveDoctorMomentSectionOrder(
                        focus = momentFocus,
                        isOnDuty = uiState.pharmacyOnDutyState.isOnDuty,
                        hasNextAppointment = nextInQueue != null,
                    )
                    val visibleError = resolveVisibleError(uiState.error, uiState.telemedicineError)
                    val showInitialLoading = shouldShowInitialLoading(
                        isLoading = uiState.isLoading,
                        isRefreshing = uiState.isRefreshing,
                        appointments = uiState.todayAppointments,
                    )

                    var inspectingPatient by remember { mutableStateOf<QueuedPatient?>(null) }
                    val context = LocalContext.current
                    val dashboardLifecycleOwner = LocalLifecycleOwner.current
                    var alertReadiness by remember {
                        mutableStateOf(DispatchAlertReadiness.inspect(context))
                    }
                    DisposableEffect(dashboardLifecycleOwner, uiState.pharmacyOnDutyState.isOnDuty) {
                        if (uiState.pharmacyOnDutyState.isOnDuty) {
                            alertReadiness = DispatchAlertReadiness.inspect(context)
                        }
                        val observer = LifecycleEventObserver { _, event ->
                            if (event == Lifecycle.Event.ON_RESUME && uiState.pharmacyOnDutyState.isOnDuty) {
                                alertReadiness = DispatchAlertReadiness.inspect(context)
                            }
                        }
                        dashboardLifecycleOwner.lifecycle.addObserver(observer)
                        onDispose {
                            dashboardLifecycleOwner.lifecycle.removeObserver(observer)
                        }
                    }

                    inspectingPatient?.let { patient ->
                        PreConsultationBottomSheet(
                            patient = patient,
                            onDismiss = { inspectingPatient = null },
                        )
                    }

                    LazyColumn(
                        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 140.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        // Interruption that changes the immediate decision: accepted dispatch call waiting.
                        if (!uiState.acceptedDispatchRoomId.isNullOrBlank()) {
                            item(key = "resume_accepted_call") {
                                DoctorMomentResumeCallCard(
                                    onRetryCall = { viewModel.retryAcceptedVideo(onNavigateToVideoCall) },
                                )
                            }
                        }

                        // Compact doctor identity + duty switch.
                        item(key = "cockpit_header") {
                            DoctorCockpitHeader(
                                doctorName = uiState.userName,
                                specialty = uiState.doctorProfile?.specialty?.let { raw ->
                                    formatDoctorSpecialty(raw, stringResource(R.string.doctor_specialty_general))
                                },
                                licenseNumber = uiState.doctorProfile?.licenseNumber,
                                licenseType = uiState.doctorProfile?.licenseType,
                                countryCode = uiState.doctorProfile?.countryCode,
                                ufBrazil = uiState.doctorProfile?.ufBrazil,
                                avatarUrl = uiState.userAvatarUrl,
                                isOnDuty = uiState.pharmacyOnDutyState.isOnDuty,
                                isLoading = uiState.pharmacyOnDutyState.isLoading,
                                guardApproved = uiState.guardApproved,
                                onToggleOnDuty = viewModel::togglePharmacyOnDuty,
                                onOpenProfile = { onNavigateToTab(DOCTOR_TAB_PROFILE) },
                            )
                        }

                        // Only interrupt with readiness settings when on duty and no accepted call is pending.
                        if (uiState.pharmacyOnDutyState.isOnDuty &&
                            alertReadiness.needsAttention &&
                            uiState.acceptedDispatchRoomId.isNullOrBlank()
                        ) {
                            item(key = "alert_readiness") {
                                DispatchAlertReadinessBanner(
                                    status = alertReadiness,
                                    onConfigure = {
                                        DispatchAlertReadiness.openSettings(context, alertReadiness)
                                    },
                                )
                            }
                        }

                        if (visibleError != null) {
                            item(key = "moment_error") {
                                DoctorMomentErrorCard(
                                    message = visibleError,
                                    onRetry = viewModel::refresh,
                                )
                            }
                        }

                        if (showInitialLoading) {
                            item(key = "moment_loading") {
                                DoctorMomentLoadingCard()
                            }
                        }

                        // Moment-ordered sections: next action of the moment first.
                        sectionOrder.forEach { section ->
                            when (section) {
                                DoctorDashboardSection.NEXT_PATIENT -> {
                                    if (nextInQueue != null) {
                                        item(key = "next_patient") {
                                            HeroNextInQueueCard(
                                                appointment = nextInQueue,
                                                patientName = nextName,
                                                avatarUrl = nextSummary?.avatarUrl,
                                                reason = nextReason,
                                                typeLabel = nextTypeLabel,
                                                isJoinable = isNextJoinable,
                                                onJoinCall = { onNavigateToVideoCall(nextInQueue.id) },
                                            )
                                        }
                                    }
                                }

                                DoctorDashboardSection.LIVE_RADAR -> {
                                    if (uiState.pharmacyOnDutyState.isOnDuty) {
                                        item(key = "live_radar") {
                                            LivePatientRadarDrawer(
                                                isOnDuty = true,
                                                liveWaitingQueue = uiState.liveWaitingQueue,
                                                activelyDispatchedPatientId = uiState.activelyDispatchedPatientId,
                                                onViewPatientChart = { patient ->
                                                    inspectingPatient = patient
                                                },
                                                onNavigateToRadarDetail = onNavigateToDoctorOnDemand,
                                            )
                                        }
                                    }
                                }

                                DoctorDashboardSection.TODAY_AGENDA -> {
                                    item(key = "today_agenda") {
                                        UberEatsLiveAgendaSection(
                                            appointments = uiState.todayAppointments,
                                            joinableAppointmentIds = uiState.joinableAppointmentIds,
                                            patientsMap = uiState.patientsMap,
                                            onJoinCall = onNavigateToVideoCall,
                                            onViewAll = onNavigateToDoctorAgenda,
                                            onNavigateToCreateAppointment = onNavigateToDoctorAgenda,
                                        )
                                    }
                                }

                                DoctorDashboardSection.QUICK_ACTIONS -> {
                                    item(key = "quick_actions") {
                                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                            Text(
                                                text = stringResource(R.string.doctor_moment_actions_title),
                                                style = MaterialTheme.typography.titleMedium.copy(
                                                    fontWeight = FontWeight.Bold,
                                                ),
                                                color = Slate900,
                                                modifier = Modifier.semantics { heading() },
                                            )
                                            QuickClinicalActionsBar(
                                                access = uiState.access,
                                                onNavigateToPrescriptions = onNavigateToCreatePrescription,
                                                onNavigateToCertificates = onNavigateToCreateCertificate,
                                                onNavigateToMedicalOrders = onNavigateToCreateMedicalOrder,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTES JETPACK COMPOSE MATERIAL 3
// ─────────────────────────────────────────────────────────────────────────────

@Composable
private fun DoctorMomentResumeCallCard(
    onRetryCall: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
        shape = RoundedCornerShape(CardRadius),
        color = Color.White,
        border = BorderStroke(1.5.dp, AutaBlue),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = stringResource(R.string.doctor_moment_resume_call_title),
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = Slate900,
                modifier = Modifier.semantics { heading() },
            )
            Button(
                onClick = onRetryCall,
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 52.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutaBlue,
                    contentColor = Color.White,
                ),
            ) {
                Icon(
                    imageVector = Icons.Filled.Videocam,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = stringResource(R.string.ui_doctor_retry_video),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                )
            }
        }
    }
}

@Composable
private fun DoctorMomentLoadingCard() {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(CardRadius),
        color = Color.White,
        border = BorderStroke(1.dp, Slate200),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp),
                strokeWidth = 2.dp,
                color = AutaBlue,
            )
            Text(
                text = stringResource(R.string.doctor_moment_loading),
                style = MaterialTheme.typography.bodyMedium,
                color = Slate700,
            )
        }
    }
}

@Composable
private fun DoctorMomentErrorCard(
    message: String,
    onRetry: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(CardRadius),
        color = Color.White,
        border = BorderStroke(1.dp, AutaRed.copy(alpha = 0.4f)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = Slate900,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = onRetry,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_moment_retry),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = MedicalSky,
                )
            }
        }
    }
}

@Composable
private fun DispatchAlertReadinessBanner(
    status: DispatchAlertReadinessStatus,
    onConfigure: () -> Unit,
) {
    val bodyText = when {
        !status.notificationsEnabled ->
            stringResource(R.string.doctor_guard_alert_readiness_body_notifications)
        !status.canUseFullScreenIntent ->
            stringResource(R.string.doctor_guard_alert_readiness_body_fullscreen)
        else ->
            stringResource(R.string.doctor_guard_alert_readiness_body_battery)
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(16.dp),
        color = SoftSkyBg,
        border = BorderStroke(1.dp, Color(0xFFBAE6FD)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color(0xFFE0F2FE)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.NotificationsActive,
                    contentDescription = null,
                    tint = MedicalSky,
                    modifier = Modifier.size(20.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_guard_alert_readiness_title),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = bodyText,
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
            TextButton(
                onClick = onConfigure,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_guard_alert_readiness_cta),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = MedicalSky,
                )
            }
        }
    }
}

/**
 * 1. Cabecera médica con nombre y matrícula
 */
@Composable
private fun DoctorGreetingHeader(
    name: String,
    licenseNumber: String?,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (name.isNotBlank()) stringResource(R.string.doctor_greeting_name, name.split(" ").first()) else stringResource(R.string.doctor_greeting_fallback),
                style = MaterialTheme.typography.headlineMedium.copy(
                    fontSize = 24.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = (-0.4).sp,
                ),
                color = AuTextPrimary,
            )

            if (licenseNumber != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = SoftBlueBg,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            modifier = Modifier.size(13.dp),
                            tint = MedicalBlue,
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.doctor_license_badge, licenseNumber),
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                            ),
                            color = MedicalBlue,
                        )
                    }
                }
            }
        }
    }
}

/**
 * 2. COCKPIT DE GUARDIA UBER DRIVER (Telemedicina On-Demand)
 * Card radius: 28dp | Háptica inmediata | Presencia telemetría | Zero-Yellow Gate
 */
@Composable
private fun AutaMedicaOsDutyHero(
    isOnDuty: Boolean,
    isLoading: Boolean,
    guardApproved: Boolean?,
    onToggleOnDuty: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val hapticFeedback = LocalHapticFeedback.current
    val infiniteTransition = rememberInfiniteTransition(label = "heroPulse")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.35f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "heroPulseAlpha",
    )

    Card(
        modifier = modifier
            .fillMaxWidth()
            .auSoftShadow(CardRadius),
        shape = RoundedCornerShape(CardRadius),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(
            1.dp,
            if (isOnDuty) AutaGreen.copy(alpha = 0.5f + (pulseAlpha * 0.3f)) else Color(0xFFE2E8F0)
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(if (isOnDuty) SoftGreenBg else Color.White)
                .padding(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f),
                ) {
                    // Indicador de estado (Verde vivo / Cyan vivo pulsante)
                    Box(
                        modifier = Modifier
                            .size(12.dp)
                            .clip(CircleShape)
                            .background(
                                if (isOnDuty) AutaGreen.copy(alpha = pulseAlpha)
                                else Color(0xFF94A3B8)
                            )
                    )
                    Spacer(modifier = Modifier.width(14.dp))
                    Column {
                        Text(
                            text = when {
                                guardApproved != true -> stringResource(R.string.doctor_duty_label_pending)
                                isOnDuty -> stringResource(R.string.doctor_duty_label_active)
                                else -> stringResource(R.string.doctor_duty_label_paused)
                            },
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = (-0.2).sp,
                            ),
                            color = if (isOnDuty) Color(0xFF0F172A) else Color(0xFF475569),
                        )
                        Text(
                            text = when {
                                guardApproved != true -> stringResource(R.string.ui_doctor_duty_requires_approval)
                                isOnDuty -> stringResource(R.string.ui_doctor_duty_receiving)
                                else -> stringResource(R.string.ui_doctor_duty_activate)
                            },
                            style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp),
                            color = if (isOnDuty) AutamedicaTokens.Colors.CertificateText else Slate500,
                        )
                    }
                }

                Spacer(modifier = Modifier.width(12.dp))

                // Switch táctil con háptica inmediata
                Switch(
                    checked = isOnDuty,
                    onCheckedChange = { isChecked ->
                        hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                        onToggleOnDuty(isChecked)
                    },
                    enabled = !isLoading && (guardApproved == true || isOnDuty),
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = AutaGreen,
                        uncheckedThumbColor = Color.White,
                        uncheckedTrackColor = Color(0xFFCBD5E1),
                        checkedBorderColor = Color.Transparent,
                        uncheckedBorderColor = Color.Transparent,
                    ),
                )
            }

            // Pill de Telemetría de Presencia
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = if (isOnDuty) SoftSkyBg else Slate100,
                border = BorderStroke(
                    0.5.dp,
                    if (isOnDuty) MedicalSky.copy(alpha = 0.3f) else Slate200
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Filled.Sensors,
                        contentDescription = null,
                        tint = if (isOnDuty) MedicalSky else Slate500,
                        modifier = Modifier.size(13.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (isOnDuty) stringResource(R.string.doctor_duty_connected) else stringResource(R.string.doctor_duty_disconnected),
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 11.sp,
                            fontWeight = if (isOnDuty) FontWeight.Bold else FontWeight.Medium,
                            color = if (isOnDuty) MedicalSky else Slate700,
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/**
 * 3. QUICK ACTIONS BAR MÉDICA
 * Card radius: 28dp | Iconografía Outlined | Sombra ultra suave
 */
@Composable
private fun DoctorQuickActionsBar(
    onNavigateToPrescriptions: () -> Unit,
    onNavigateToCertificates: () -> Unit,
    onNavigateToMedicalOrders: () -> Unit,
    onNavigateToCreateAppointment: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        QuickActionItem(
            label = "Recetas",
            icon = Icons.Outlined.Description,
            onClick = onNavigateToPrescriptions,
            modifier = Modifier.weight(1f),
        )
        QuickActionItem(
            label = "Certificados",
            icon = Icons.Outlined.Verified,
            onClick = onNavigateToCertificates,
            modifier = Modifier.weight(1f),
        )
        QuickActionItem(
            label = "Órdenes",
            icon = Icons.AutoMirrored.Outlined.Assignment,
            onClick = onNavigateToMedicalOrders,
            modifier = Modifier.weight(1f),
        )
        QuickActionItem(
            label = "+ Turno",
            icon = Icons.Default.Add,
            onClick = onNavigateToCreateAppointment,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun QuickActionItem(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        onClick = onClick,
        modifier = modifier
            .auSoftShadow(CardRadius),
        shape = RoundedCornerShape(CardRadius),
        colors = CardDefaults.cardColors(containerColor = Color.White),
    ) {
        Column(
            modifier = Modifier.padding(vertical = 14.dp, horizontal = 2.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(SoftBlueBg),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = MedicalBlue,
                    modifier = Modifier.size(22.dp),
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.3).sp,
                ),
                color = AuTextPrimary,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Clip,
            )
        }
    }
}

/**
 * 4. SEGUIMIENTO COMO FUNCIÓN ESTRELLA (Continuidad Asistencial & Telemetría)
 * Card radius: 28dp | Iconos Outlined + Filled | Sombra suave
 */
@Composable
private fun FollowUpStarSection(
    patients: List<PatientSummary>,
    onViewAll: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.doctor_continuity_title),
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 1.sp,
                    ),
                    color = MedicalBlue,
                    maxLines = 1,
                )
                Text(
                    text = stringResource(R.string.doctor_continuity_subtitle),
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = stringResource(R.string.doctor_view_all),
                style = MaterialTheme.typography.labelMedium,
                color = MedicalBlue,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable(onClick = onViewAll)
                    .padding(vertical = 4.dp, horizontal = 6.dp),
            )
        }

        Spacer(modifier = Modifier.height(14.dp))

        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            items(patients, key = { it.id }) { patient ->
                FollowUpPatientCard(patient = patient)
            }
        }
    }
}

@Composable
private fun FollowUpPatientCard(
    patient: PatientSummary,
    modifier: Modifier = Modifier,
) {
    val patientName = "${patient.firstName} ${patient.lastName}".trim().ifBlank { stringResource(R.string.doctor_patient_fallback_name) }
    Card(
        modifier = modifier
            .width(230.dp)
            .auSoftShadow(CardRadius),
        shape = RoundedCornerShape(CardRadius),
        colors = CardDefaults.cardColors(containerColor = Color.White),
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Avatar con iniciales o AsyncImage
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(SoftBlueBg),
                    contentAlignment = Alignment.Center,
                ) {
                    if (!patient.avatarUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = patient.avatarUrl,
                            contentDescription = patientName,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(CircleShape),
                            contentScale = ContentScale.Crop,
                        )
                    } else {
                        Text(
                            text = initialsOf(patientName),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = MedicalBlue,
                        )
                    }
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = patientName,
                        style = MaterialTheme.typography.bodyMedium.copy(
                            fontWeight = FontWeight.Bold,
                        ),
                        color = AuTextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = if (patient.appointmentCount == 1) stringResource(R.string.doctor_prior_consultations_single, patient.appointmentCount) else stringResource(R.string.doctor_prior_consultations_plural, patient.appointmentCount),
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                        color = AuTextTertiary,
                    )
                }
            }

            Surface(
                shape = RoundedCornerShape(10.dp),
                color = SoftSkyBg,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.History,
                        contentDescription = null,
                        tint = MedicalSky,
                        modifier = Modifier.size(13.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.doctor_telemetry_adherence_ok),
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = MedicalSky,
                    )
                }
            }
        }
    }
}

/**
 * Today's actual scheduled appointments (without synthetic patients or click targets).
 * Progressive disclosure: tap any row to reveal full consultation details and one contextual action.
 */
@Composable
private fun UberEatsLiveAgendaSection(
    appointments: List<Appointment>,
    joinableAppointmentIds: Set<String>,
    patientsMap: Map<String, PatientSummary>,
    onJoinCall: (appointmentId: String) -> Unit,
    onViewAll: () -> Unit,
    onNavigateToCreateAppointment: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val todayScheduled = scheduledAppointmentsForLocalDay(
        appointments,
        LocalDate.now(),
        ZoneId.systemDefault(),
    )
    var expandedAppointmentId by remember(todayScheduled) { mutableStateOf<String?>(null) }
    val countText = if (todayScheduled.size == 1) {
        stringResource(R.string.doctor_schedule_count_single, todayScheduled.size)
    } else {
        stringResource(R.string.doctor_schedule_count_plural, todayScheduled.size)
    }

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.doctor_schedule_today_title),
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = (-0.4).sp,
                    ),
                    color = Slate900,
                    modifier = Modifier.semantics { heading() },
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = countText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = Slate500,
                )
            }
            TextButton(
                onClick = onViewAll,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_schedule_view_all),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = MedicalSky,
                )
                Spacer(modifier = Modifier.width(4.dp))
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                    contentDescription = null,
                    tint = MedicalSky,
                    modifier = Modifier.size(16.dp),
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
        if (todayScheduled.isEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(CardRadius),
                color = Color.White,
                border = BorderStroke(1.dp, Slate200),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_moment_empty_agenda),
                        style = MaterialTheme.typography.bodyMedium,
                        color = Slate700,
                    )
                    OutlinedButton(
                        onClick = onNavigateToCreateAppointment,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp),
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, AutaBlue.copy(alpha = 0.5f)),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Add,
                            contentDescription = null,
                            tint = MedicalSky,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.doctor_schedule_new),
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                            color = MedicalSky,
                        )
                    }
                }
            }
        } else {
            val fallbackPatientName = stringResource(R.string.doctor_patient_fallback_name)
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(CardRadius),
                color = Color.White,
                border = BorderStroke(1.dp, Slate200),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                ) {
                    todayScheduled.forEachIndexed { index, appointment ->
                        val patient = appointment.patientId?.let { patientsMap[it] }
                        val patientName = patient?.let {
                            "${it.firstName} ${it.lastName}".trim().ifBlank { fallbackPatientName }
                        } ?: fallbackPatientName
                        val isJoinable = appointment.id in joinableAppointmentIds
                        val isExpanded = expandedAppointmentId == appointment.id
                        UberEatsLiveRowItem(
                            appointment = appointment,
                            patientName = patientName,
                            reason = resolveConsultationReason(appointment.notes, appointment.type),
                            typeLabel = appointmentTypeLabel(appointment.type),
                            time = formatTime(appointment.startTime),
                            avatarUrl = patient?.avatarUrl,
                            isJoinable = isJoinable,
                            isExpanded = isExpanded,
                            onToggleExpand = {
                                expandedAppointmentId = if (isExpanded) null else appointment.id
                            },
                            onJoinCall = { if (isJoinable) onJoinCall(appointment.id) },
                            onOpenAgenda = onViewAll,
                        )
                        if (index < todayScheduled.lastIndex) {
                            HorizontalDivider(
                                modifier = Modifier.padding(start = 56.dp),
                                color = Slate200.copy(alpha = 0.7f),
                                thickness = 0.5.dp,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            TextButton(
                onClick = onNavigateToCreateAppointment,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = stringResource(R.string.doctor_schedule_create_appointment_cd),
                    tint = MedicalSky,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = stringResource(R.string.doctor_schedule_new),
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = MedicalSky,
                )
            }
        }
    }
}

@Composable
private fun UberEatsLiveRowItem(
    appointment: Appointment,
    patientName: String,
    reason: String,
    typeLabel: String,
    time: String,
    avatarUrl: String?,
    isJoinable: Boolean,
    isExpanded: Boolean,
    onToggleExpand: () -> Unit,
    onJoinCall: () -> Unit,
    onOpenAgenda: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val detailStateLabel = if (isExpanded) {
        stringResource(R.string.doctor_moment_detail_expanded)
    } else {
        stringResource(R.string.doctor_moment_detail_collapsed)
    }
    val statusText = if (isJoinable) {
        stringResource(R.string.doctor_moment_status_ready)
    } else {
        stringResource(R.string.doctor_moment_status_scheduled)
    }

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 56.dp)
                .clip(RoundedCornerShape(14.dp))
                .semantics {
                    selected = isExpanded
                    stateDescription = detailStateLabel
                }
                .clickable(onClick = onToggleExpand)
                .padding(vertical = 12.dp, horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(if (isJoinable) SoftSkyBg else Slate100),
                contentAlignment = Alignment.Center,
            ) {
                if (!avatarUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = avatarUrl,
                        contentDescription = patientName,
                        modifier = Modifier
                            .fillMaxSize()
                            .clip(CircleShape),
                        contentScale = ContentScale.Crop,
                    )
                } else {
                    Text(
                        text = initialsOf(patientName),
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                        color = if (isJoinable) MedicalSky else Slate800,
                    )
                }

                if (isJoinable) {
                    Box(
                        modifier = Modifier
                            .size(11.dp)
                            .align(Alignment.BottomEnd)
                            .clip(CircleShape)
                            .background(AutaBlue)
                            .border(1.5.dp, Color.White, CircleShape),
                    )
                }
            }

            Spacer(modifier = Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = patientName,
                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold),
                    color = Slate900,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = reason,
                    style = MaterialTheme.typography.bodySmall,
                    color = Slate500,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Spacer(modifier = Modifier.width(8.dp))

            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = time,
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    color = if (isJoinable) MedicalSky else Slate700,
                )
                Icon(
                    imageVector = if (isExpanded) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown,
                    contentDescription = null,
                    tint = Slate500,
                    modifier = Modifier.size(18.dp),
                )
            }
        }

        AnimatedVisibility(visible = isExpanded) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 54.dp, end = 4.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = if (isJoinable) SoftSkyBg else Slate100,
                    ) {
                        Text(
                            text = statusText,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                            color = if (isJoinable) MedicalSky else Slate700,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                    Text(
                        text = appointment.durationMinutes?.let { "$typeLabel · ${stringResource(R.string.doctor_moment_duration_minutes, it)}" } ?: typeLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = Slate500,
                    )
                }

                Text(
                    text = reason,
                    style = MaterialTheme.typography.bodyMedium,
                    color = Slate800,
                )

                if (isJoinable) {
                    Button(
                        onClick = onJoinCall,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutaBlue,
                            contentColor = Color.White,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Videocam,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = stringResource(R.string.doctor_consult_start_now),
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                        )
                    }
                } else {
                    OutlinedButton(
                        onClick = onOpenAgenda,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp),
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, AutaBlue.copy(alpha = 0.45f)),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_moment_open_agenda),
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                            color = MedicalSky,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Tarjeta Hero para el próximo paciente de la cola de trabajo.
 * Diseño limpio blanco + azul celeste (#0EA5E9), divulgación progresiva a un toque y una acción primaria.
 */
@Composable
private fun HeroNextInQueueCard(
    appointment: Appointment,
    patientName: String,
    avatarUrl: String?,
    reason: String,
    typeLabel: String,
    isJoinable: Boolean,
    onJoinCall: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var detailExpanded by remember(appointment.id) { mutableStateOf(false) }
    val detailStateLabel = if (detailExpanded) {
        stringResource(R.string.doctor_moment_detail_expanded)
    } else {
        stringResource(R.string.doctor_moment_detail_collapsed)
    }
    val statusText = if (isJoinable) {
        stringResource(R.string.doctor_moment_status_ready)
    } else {
        stringResource(R.string.doctor_moment_status_scheduled)
    }

    Card(
        modifier = modifier
            .fillMaxWidth()
            .auSoftShadow(CardRadius),
        shape = RoundedCornerShape(CardRadius),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(
            width = 1.dp,
            color = if (isJoinable) AutaBlue.copy(alpha = 0.45f) else Slate200,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Filled.MedicalServices,
                        contentDescription = null,
                        tint = MedicalSky,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = stringResource(R.string.doctor_next_waiting),
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.6.sp,
                        ),
                        color = MedicalSky,
                        modifier = Modifier.semantics { heading() },
                    )
                }

                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (isJoinable) SoftSkyBg else Slate100,
                ) {
                    Text(
                        text = stringResource(
                            R.string.doctor_appointment_time_label,
                            formatTime(appointment.startTime),
                        ),
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                        color = if (isJoinable) MedicalSky else Slate800,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 56.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .semantics {
                        selected = detailExpanded
                        stateDescription = detailStateLabel
                    }
                    .clickable { detailExpanded = !detailExpanded }
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(SoftSkyBg),
                    contentAlignment = Alignment.Center,
                ) {
                    if (!avatarUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = avatarUrl,
                            contentDescription = patientName,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(CircleShape),
                            contentScale = ContentScale.Crop,
                        )
                    } else {
                        Text(
                            text = initialsOf(patientName),
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = MedicalSky,
                        )
                    }
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = patientName,
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.ExtraBold),
                        color = Slate900,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = reason,
                        style = MaterialTheme.typography.bodyMedium,
                        color = Slate700,
                        maxLines = if (detailExpanded) Int.MAX_VALUE else 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Icon(
                    imageVector = if (detailExpanded) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown,
                    contentDescription = null,
                    tint = Slate500,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(visible = detailExpanded) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = if (isJoinable) SoftSkyBg else Slate100,
                    ) {
                        Text(
                            text = statusText,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                            color = if (isJoinable) MedicalSky else Slate700,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                    Text(
                        text = appointment.durationMinutes?.let { "$typeLabel · ${stringResource(R.string.doctor_moment_duration_minutes, it)}" } ?: typeLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = Slate500,
                    )
                }
            }

            val hapticFeedback = LocalHapticFeedback.current

            Button(
                onClick = {
                    hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                    onJoinCall()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 56.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutaBlue,
                    contentColor = Color.White,
                ),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Filled.Videocam,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(22.dp),
                    )
                    Text(
                        text = if (isJoinable) stringResource(R.string.doctor_consult_start_now) else stringResource(R.string.doctor_consult_open),
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                    )
                }
            }
        }
    }
}



/**
 * 6. RESUMEN SEMANAL ESTILO STRIPE (FinTech / Data Visualization)
 * Card radius: 28dp | Sombra suave azulada | Grid 2x2 espacioso
 * Métricas:
 * - Consultas: 22 (+12% vs sem ant.)
 * - Pacientes: 16 (4 nuevos)
 * - Satisfacción: 94% (2% pts)
 * - Tiempo medio: 18 min (2 min)
 */
@Composable
fun StripeWeeklySummaryCard(
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier
            .fillMaxWidth()
            .auSoftShadow(CardRadius),
        shape = RoundedCornerShape(CardRadius),
        colors = CardDefaults.cardColors(containerColor = Color.White),
    ) {
        Column(
            modifier = Modifier.padding(22.dp)
        ) {
            // Header estilo Stripe
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f, fill = false)) {
                    Text(
                        text = stringResource(R.string.doctor_weekly_summary_title),
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = Slate800,
                        letterSpacing = (-0.5).sp,
                        maxLines = 1,
                    )
                    Spacer(modifier = Modifier.height(3.dp))
                    Text(
                        text = stringResource(R.string.doctor_last_seven_days),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = Slate500,
                        maxLines = 1,
                    )
                }

                Spacer(modifier = Modifier.width(10.dp))

                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = SoftBlueBg,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.TrendingUp,
                            contentDescription = null,
                            tint = MedicalBlue,
                            modifier = Modifier.size(13.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.doctor_seven_days_badge),
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 0.5.sp,
                            ),
                            color = MedicalBlue,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Grid 2x2 - Fila 1: Consultas y Pacientes
            Row(modifier = Modifier.fillMaxWidth()) {
                StripeKpiItem(
                    modifier = Modifier.weight(1f),
                    title = "Consultas",
                    value = "22",
                    trend = "+12% sem.",
                    trendUp = true,
                    emphasize = false,
                )
                Spacer(modifier = Modifier.width(16.dp))
                StripeKpiItem(
                    modifier = Modifier.weight(1f),
                    title = stringResource(R.string.doctor_dashboard_patients_label),
                    value = "16",
                    trend = stringResource(R.string.doctor_dashboard_new_patients_trend, 4),
                    trendUp = true,
                    emphasize = false,
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Grid 2x2 - Fila 2: Satisfacción y Tiempo medio
            Row(modifier = Modifier.fillMaxWidth()) {
                StripeKpiItem(
                    modifier = Modifier.weight(1f),
                    title = stringResource(R.string.doctor_dashboard_satisfaction_label),
                    value = "94%",
                    trend = stringResource(R.string.doctor_dashboard_satisfaction_trend, 2),
                    trendUp = true,
                    emphasize = true,
                )
                Spacer(modifier = Modifier.width(16.dp))
                StripeKpiItem(
                    modifier = Modifier.weight(1f),
                    title = stringResource(R.string.doctor_dashboard_average_time_label),
                    value = "18 min",
                    trend = "-2 min",
                    trendUp = false, // Menor tiempo es mejor, flecha hacia abajo
                    emphasize = false,
                )
            }
        }
    }
}

@Composable
private fun StripeKpiItem(
    modifier: Modifier = Modifier,
    title: String,
    value: String,
    trend: String,
    trendUp: Boolean,
    emphasize: Boolean,
) {
    val trendColor = if (emphasize) MedicalSky else MedicalBlue
    val trendBgColor = if (emphasize) SoftSkyBg else SoftBlueBg
    val icon = if (trendUp) Icons.Filled.ArrowUpward else Icons.Filled.ArrowDownward

    Column(modifier = modifier) {
        Text(
            text = title,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = Slate500,
            letterSpacing = 0.2.sp,
            maxLines = 1,
        )
        Spacer(modifier = Modifier.height(4.dp))

        // Valor con números tabulares
        Text(
            text = value,
            fontSize = 32.sp,
            fontWeight = FontWeight.Bold,
            color = Slate800,
            letterSpacing = (-1).sp,
            style = TextStyle(
                fontFeatureSettings = "tnum",
            ),
        )
        Spacer(modifier = Modifier.height(8.dp))

        Surface(
            shape = RoundedCornerShape(8.dp),
            color = trendBgColor,
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = trendColor,
                    modifier = Modifier.size(11.dp),
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = trend,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = trendColor,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. COLA DE PACIENTES EN TIEMPO REAL (DESPACHO UBER DRIVER PARA TELEMEDICINA)
// Reservamos el rojo para las urgencias de triaje.
// ─────────────────────────────────────────────────────────────────────────────

val TriageLevel.label: String get() = when(this) {
    TriageLevel.URGENCY -> "URGENCIA"
    TriageLevel.PRIORITY -> "PRIORITARIO"
    TriageLevel.CONTROL -> "CONTROL"
    TriageLevel.STABLE -> "SEGUIMIENTO"
}

val TriageLevel.color: Color get() = when(this) {
    TriageLevel.URGENCY -> AutaRed
    TriageLevel.PRIORITY -> MedicalSky
    TriageLevel.CONTROL -> AutaBlue
    TriageLevel.STABLE -> AutaGreen
}

val TriageLevel.bgColor: Color get() = when(this) {
    TriageLevel.URGENCY -> SoftRedBg
    TriageLevel.PRIORITY -> SoftSkyBg
    TriageLevel.CONTROL -> SoftBlueBg
    TriageLevel.STABLE -> SoftGreenBg
}

val TriageLevel.borderColor: Color get() = when(this) {
    TriageLevel.URGENCY -> AutaRed
    TriageLevel.PRIORITY -> MedicalSky
    TriageLevel.CONTROL -> AutaBlue
    TriageLevel.STABLE -> AutaGreen
}

@Composable
private fun LivePatientQueueSection(
    isOnDuty: Boolean,
    liveWaitingQueue: List<QueuedPatient>,
    activelyDispatchedPatientId: String?,
    modifier: Modifier = Modifier,
) {
    var inspectingPatient by remember { mutableStateOf<QueuedPatient?>(null) }

    // Pulso suave de conectividad en vivo (1400ms)
    val livePulse = rememberInfiniteTransition(label = "queueLivePulse")
    val pulseAlpha by livePulse.animateFloat(
        initialValue = 0.40f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1400, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "queuePulseAlpha",
    )

    // Bottom Sheet de Pre-Consulta Clínica Rápida (Ficha en 20 segundos)
    inspectingPatient?.let { patient ->
        PreConsultationBottomSheet(
            patient = patient,
            onDismiss = { inspectingPatient = null },
        )
    }

    AnimatedVisibility(
        visible = isOnDuty,
        enter = fadeIn(animationSpec = tween(350)) + slideInVertically(animationSpec = tween(350)) { -it / 3 },
        exit = fadeOut(animationSpec = tween(250)) + slideOutVertically(animationSpec = tween(250)) { -it / 3 },
        modifier = modifier,
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            if (liveWaitingQueue.isEmpty()) {
                // Estado limpio para producción: guardia activa en espera de pacientes reales
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .auSoftShadow(CardRadius),
                    shape = RoundedCornerShape(CardRadius),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    border = BorderStroke(1.dp, GlassBorder),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 20.dp, vertical = 20.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(SoftGreenBg),
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(12.dp)
                                    .clip(CircleShape)
                                    .background(AutaGreen.copy(alpha = pulseAlpha))
                            )
                        }
                        Spacer(modifier = Modifier.width(16.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = stringResource(R.string.doctor_duty_active_no_waiting),
                                style = MaterialTheme.typography.titleSmall.copy(
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    letterSpacing = (-0.2).sp,
                                ),
                                color = Slate900,
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = stringResource(R.string.ui_doctor_duty_dispatch_notification_hint),
                                style = MaterialTheme.typography.bodySmall.copy(
                                    fontSize = 12.sp,
                                    lineHeight = 16.sp,
                                ),
                                color = Slate700,
                            )
                        }
                    }
                }
            } else {
                val pagerState = rememberPagerState(pageCount = { liveWaitingQueue.size })

                // Cabecera viva: Pacientes esperando + indicador de socket + contador y posición de carrusel
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_patients_waiting_now),
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontSize = 18.sp,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = (-0.3).sp,
                            ),
                            color = Slate900,
                        )
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(AutaGreen.copy(alpha = pulseAlpha))
                        )
                    }

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = SoftBlueBg,
                        border = BorderStroke(0.5.dp, AutaBlue.copy(alpha = 0.25f)),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${pagerState.currentPage + 1}/${liveWaitingQueue.size}",
                                color = AutaBlue,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))

                // CAROUSEL DINÁMICO DE PACIENTES
                HorizontalPager(
                    state = pagerState,
                    modifier = Modifier.fillMaxWidth(),
                    pageSpacing = 12.dp,
                    key = { index -> liveWaitingQueue.getOrNull(index)?.id ?: index },
                ) { pageIndex ->
                    val patient = liveWaitingQueue[pageIndex]
                    TriagePatientCard(
                        patient = patient,
                        isActivelyOffered = patient.id == activelyDispatchedPatientId,
                        onViewChart = { inspectingPatient = patient },
                    )
                }

                // Indicador visual de puntos animados del carrusel si hay múltiples pacientes
                if (liveWaitingQueue.size > 1) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 12.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        repeat(liveWaitingQueue.size) { index ->
                            val isSelected = pagerState.currentPage == index
                            val dotWidth by animateDpAsState(
                                targetValue = if (isSelected) 20.dp else 6.dp,
                                animationSpec = tween(300, easing = FastOutSlowInEasing),
                                label = "carouselDotWidth"
                            )
                            val dotColor by animateColorAsState(
                                targetValue = if (isSelected) AutaBlue else Color(0xFFCBD5E1),
                                animationSpec = tween(300, easing = FastOutSlowInEasing),
                                label = "carouselDotColor"
                            )
                            Box(
                                modifier = Modifier
                                    .padding(horizontal = 3.dp)
                                    .height(6.dp)
                                    .width(dotWidth)
                                    .clip(CircleShape)
                                    .background(dotColor)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TriagePatientCard(
    patient: QueuedPatient,
    isActivelyOffered: Boolean,
    onViewChart: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isUrgent = patient.triage == TriageLevel.URGENCY

    // Pulso fisiológico suave para casos urgentes (1200ms, sobrio y clínico)
    val urgentTransition = rememberInfiniteTransition(label = "urgentPulse")
    val urgentGlowAlpha by urgentTransition.animateFloat(
        initialValue = 0.45f,
        targetValue = 0.95f,
        animationSpec = infiniteRepeatable(
            animation = tween(1200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "urgentGlowAlpha",
    )

    val cardBorder = when {
        isActivelyOffered -> BorderStroke(1.5.dp, AutaBlue)
        isUrgent -> BorderStroke(1.dp, AutaRed.copy(alpha = 0.25f + (urgentGlowAlpha * 0.35f)))
        else -> BorderStroke(0.5.dp, GlassBorder)
    }

    val shadowModifier = if (isUrgent) {
        modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(24.dp),
                ambientColor = AutaRed.copy(alpha = 0.05f),
                spotColor = AutaRed.copy(alpha = 0.16f * urgentGlowAlpha),
            )
    } else {
        modifier
            .fillMaxWidth()
            .auSoftShadow(24.dp)
    }

    Card(
        modifier = shadowModifier,
        shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = cardBorder,
    ) {
        Row(modifier = Modifier.fillMaxWidth()) {
            // Borde lateral de triaje (5dp de ancho con color clínico, respiración viva si es urgente)
            Box(
                modifier = Modifier
                    .width(5.dp)
                    .height(170.dp)
                    .background(
                        if (isUrgent) AutaRed.copy(alpha = 0.75f + (urgentGlowAlpha * 0.25f))
                        else patient.triage.borderColor,
                        RoundedCornerShape(topStart = 24.dp, bottomStart = 24.dp),
                    )
            )

            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 16.dp, end = 18.dp, top = 16.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // 1. Paciente y edad
                val cleanName = cleanPatientName(patient.name)
                val patientDisplayName = if (patient.age > 0) stringResource(R.string.doctor_patient_name_with_age, cleanName, patient.age) else cleanName
                Text(
                    text = patientDisplayName,
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 17.sp,
                        letterSpacing = (-0.3).sp,
                    ),
                    color = Slate900,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                // 2. Nivel de urgencia
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = patient.triage.bgColor,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        ) {
                            if (isUrgent) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(AutaRed.copy(alpha = urgentGlowAlpha))
                                )
                                Spacer(modifier = Modifier.width(5.dp))
                            }
                            Text(
                                text = patient.triage.label,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = 0.5.sp,
                                color = patient.triage.color,
                                maxLines = 1,
                            )
                        }
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = patient.triageScale,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (isUrgent) AutaRed.copy(alpha = 0.85f) else Slate500,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }

                // 3. Motivo principal de consulta
                Text(
                    text = patient.reason,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp),
                    color = Slate700,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                // 4. Signos vitales relevantes
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (isUrgent) SoftRedBg.copy(alpha = 0.5f) else Slate100,
                ) {
                    Text(
                        text = patient.vitals,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = if (isUrgent) Color(0xFF991B1B) else Slate800,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        maxLines = 1,
                    )
                }

                // 5. Antecedentes
                Text(
                    text = "📋 ${patient.antecedents}",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Slate500,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                // Fila 6: Tiempo de espera + Estado de asignación + Botón VER FICHA (CERO BOTÓN ACEPTAR)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Outlined.Timer,
                            contentDescription = null,
                            tint = if (isUrgent) AutaRed else Slate500,
                            modifier = Modifier.size(13.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.doctor_wait_time_minutes, patient.waitMinutes),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (isUrgent) AutaRed else Slate500,
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        // Estado en tiempo real del motor de despacho
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = if (isActivelyOffered) SoftBlueBg else Slate100,
                        ) {
                            Text(
                                text = if (isActivelyOffered) stringResource(R.string.doctor_offer_countdown) else stringResource(R.string.doctor_waiting_status),
                                fontSize = 10.sp,
                                fontWeight = if (isActivelyOffered) FontWeight.Bold else FontWeight.Medium,
                                color = if (isActivelyOffered) AutaBlue else Slate500,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }

                    // ÚNICO BOTÓN: VER FICHA (Pre-consulta 20 segundos)
                    OutlinedButton(
                        onClick = onViewChart,
                        modifier = Modifier.height(34.dp),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, AutaBlue.copy(alpha = 0.45f)),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_view_patient_record),
                            fontWeight = FontWeight.Bold,
                            fontSize = 11.sp,
                            color = AutaBlue,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Bottom Sheet de Ficha Clínica Previa en 20 Segundos (Anti-Modal Web Compliant)
 * "Ningún piloto despega un avión preguntándole a los pasajeros si cargaron combustible"
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PreConsultationBottomSheet(
    patient: QueuedPatient,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        dragHandle = { BottomSheetDefaults.DragHandle(color = Slate200) },
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        containerColor = Color.White,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 22.dp, vertical = 6.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // Cabecera con badge de nivel
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = patient.triage.bgColor,
                ) {
                    Text(
                        text = "${patient.triage.label} • ${patient.triageScale}",
                        color = patient.triage.color,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    )
                }

                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = stringResource(R.string.doctor_moment_close),
                        tint = Slate500,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            // Identificación
            val cleanPreConsultName = cleanPatientName(patient.name)
            val preConsultDisplayName = if (patient.age > 0) stringResource(R.string.doctor_patient_name_with_age, cleanPreConsultName, patient.age) else cleanPreConsultName
            Column {
                Text(
                    text = preConsultDisplayName,
                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.ExtraBold),
                    color = Slate900,
                    modifier = Modifier.semantics { heading() },
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = stringResource(R.string.doctor_preconsultation_summary),
                    style = MaterialTheme.typography.bodySmall,
                    color = Slate500,
                )
            }

            // Signos Vitales
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = stringResource(R.string.doctor_vitals_recorded),
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = Slate500,
                )
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Slate100,
                ) {
                    Text(
                        text = patient.vitals,
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.ExtraBold),
                        color = Slate900,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            }

            // Anamnesis / Motivo
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = stringResource(R.string.doctor_intake_anamnesis),
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = Slate500,
                )
                Text(
                    text = patient.intakeSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    color = Slate800,
                )
            }

            // Antecedentes
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = stringResource(R.string.doctor_history_medication),
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = Slate500,
                )
                Text(
                    text = patient.antecedents,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = Slate800,
                )
            }

            Spacer(modifier = Modifier.height(6.dp))

            // Botón de cierre de ficha clínica
            Button(
                onClick = onDismiss,
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 48.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AutaBlue),
            ) {
                Text(
                    text = stringResource(R.string.doctor_close_record),
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                )
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS DE PRESENTACIÓN CLÍNICA SIN DATOS INVENTADOS
// ─────────────────────────────────────────────────────────────────────────────

@Composable
private fun resolveConsultationReason(notes: String?, type: AppointmentType): String {
    val recordedReason = notes.orEmpty().trim().removePrefix("Motivo:").trim()
    if (recordedReason.isNotBlank() &&
        !recordedReason.startsWith("http://", ignoreCase = true) &&
        !recordedReason.startsWith("https://", ignoreCase = true)
    ) {
        return recordedReason
    }
    return appointmentTypeLabel(type)
}

@Composable
private fun appointmentTypeLabel(type: AppointmentType): String = when (type) {
    AppointmentType.FOLLOW_UP -> stringResource(R.string.doctor_moment_type_follow_up)
    AppointmentType.EMERGENCY -> stringResource(R.string.doctor_moment_type_emergency)
    AppointmentType.LAB_TEST -> stringResource(R.string.doctor_moment_type_lab_test)
    AppointmentType.CHECKUP -> stringResource(R.string.doctor_moment_type_checkup)
    AppointmentType.TELEMEDICINE -> stringResource(R.string.doctor_moment_type_telemedicine)
    AppointmentType.CONSULTATION -> stringResource(R.string.doctor_moment_type_consultation)
}

private fun initialsOf(raw: String): String {
    val parts = raw.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    if (parts.isEmpty()) return "?"
    val first = parts.first().firstOrNull()?.uppercase() ?: ""
    val last = parts.getOrNull(1)?.firstOrNull()?.uppercase() ?: ""
    return (first + last).ifBlank { "?" }
}

private fun formatTime(isoString: String): String {
    return try {
        val dt = OffsetDateTime.parse(isoString).atZoneSameInstant(ZoneId.systemDefault())
        dt.format(DateTimeFormatter.ofPattern("HH:mm", Locale.getDefault()))
    } catch (_: Exception) {
        ""
    }
}
