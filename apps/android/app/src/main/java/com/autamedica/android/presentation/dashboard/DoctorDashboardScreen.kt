package com.autamedica.android.presentation.dashboard

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.dashboard.components.DoctorCockpitHeader
import com.autamedica.android.presentation.dashboard.components.HeroNextInQueueCard
import com.autamedica.android.presentation.dashboard.components.LivePatientRadarDrawer
import com.autamedica.android.presentation.dashboard.components.PreConsultationBottomSheet
import com.autamedica.android.presentation.dashboard.components.QuickClinicalActionsBar
import com.autamedica.android.presentation.dashboard.components.UberEatsLiveAgendaSection
import com.autamedica.android.presentation.dashboard.components.UberIncomingDispatchAlert
import com.autamedica.android.presentation.dashboard.components.appointmentTypeLabel
import com.autamedica.android.presentation.dashboard.components.resolveConsultationReason
import com.autamedica.android.presentation.doctors.common.DOCTOR_SIGNATURE_SECTION_VISUAL_ASSETS
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.common.DoctorActivationChecklistCard
import com.autamedica.android.presentation.doctors.common.DoctorPaidAppointmentNoticeBanner
import com.autamedica.android.presentation.doctors.common.DoctorPresenceReconfirmStrip
import com.autamedica.android.presentation.doctors.common.RefreshLiveAttendance
import com.autamedica.android.presentation.doctors.common.DoctorWhatsAppPhoneDialog
import com.autamedica.android.presentation.doctors.common.LocalDoctorCredentialEditor
import com.autamedica.android.presentation.doctors.common.LocalDoctorSignatureSectionNavigator
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.service.DispatchAlertReadiness
import com.autamedica.android.service.DispatchAlertReadinessStatus

private const val DOCTOR_TAB_PROFILE = 3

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
    onNavigateToDoctorAgenda: (appointmentId: String) -> Unit = {},
    onNavigateToDoctorMessages: () -> Unit = {},
    onNavigateToVademecumValidator: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: DoctorDashboardViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    RefreshLiveAttendance(uiState.doctorId, viewModel::refreshLiveAttendance)
    val openCredentialEditor = LocalDoctorCredentialEditor.current
    val openSignatureSection = LocalDoctorSignatureSectionNavigator.current
    var showWhatsAppPhoneDialog by remember { mutableStateOf(false) }

    if (showWhatsAppPhoneDialog) {
        DoctorWhatsAppPhoneDialog(
            initialPhone = uiState.userPhone.orEmpty(),
            isSaving = uiState.isSavingWhatsAppPhone,
            errorMessage = uiState.whatsAppPhoneError,
            onDismiss = {
                viewModel.clearWhatsAppPhoneError()
                showWhatsAppPhoneDialog = false
            },
            onSave = { phone ->
                viewModel.saveWhatsAppPhone(phone) {
                    showWhatsAppPhoneDialog = false
                }
            },
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(AutamedicaTokens.Shapes.Card)
                                .background(AutamedicaTokens.Colors.SkyAction),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.MedicalServices,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Column {
                            Text(
                                text = "AutaMedica",
                                style = MaterialTheme.typography.titleLarge,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = (-0.6).sp,
                            )
                            Text(
                                text = stringResource(R.string.doctor_portal_title),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.RxText,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                },
                actions = {
                    IconButton(
                        onClick = { onNavigateToDoctorAgenda("") },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(AutamedicaTokens.Shapes.Tag)
                                .background(AutamedicaTokens.Colors.RxSurface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.CalendarMonth,
                                contentDescription = stringResource(R.string.doctor_header_agenda_cd),
                                tint = AutamedicaTokens.Colors.RxText,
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
                                .clip(AutamedicaTokens.Shapes.Tag)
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
                    containerColor = AutamedicaTokens.Colors.Background,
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
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        PullToRefreshBox(
            isRefreshing = uiState.isRefreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            AuStateTransition(
                targetState = uiState.access.canPractice,
                label = "DoctorDashboardAccessTransition",
                modifier = Modifier.fillMaxSize(),
            ) { canPractice ->
                if (!canPractice) {
                    DoctorAccessScreen(
                        access = uiState.access,
                        onRetry = viewModel::refresh,
                        phone = uiState.userPhone,
                        sssMatriculaNacional = uiState.sssMatriculaNacional,
                        onEditWhatsAppPhone = {
                            viewModel.clearWhatsAppPhoneError()
                            showWhatsAppPhoneDialog = true
                        },
                    )
                } else {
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
                        contentPadding = PaddingValues(start = AutamedicaTokens.Spacing.Md, end = AutamedicaTokens.Spacing.Md, top = AutamedicaTokens.Spacing.Md, bottom = 140.dp),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Lg),
                    ) {
                        if (!uiState.acceptedDispatchRoomId.isNullOrBlank()) {
                            item(key = "resume_accepted_call") {
                                DoctorMomentResumeCallCard(
                                    onRetryCall = { viewModel.retryAcceptedVideo(onNavigateToVideoCall) },
                                )
                            }
                        }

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

                        item(key = "presence_reconfirm_strip") {
                            DoctorPresenceReconfirmStrip(
                                lastConfirmedAt = uiState.presenceLastConfirmedAt,
                                isReconfirming = uiState.isReconfirmingPresence,
                                errorMessage = uiState.presenceError,
                                onReconfirm = viewModel::reconfirmPresence,
                            )
                        }

                        if (uiState.paidAppointmentNotices.isNotEmpty()) {
                            item(key = "paid_appointment_notice") {
                                DoctorPaidAppointmentNoticeBanner(
                                    notices = uiState.paidAppointmentNotices,
                                    onOpenAgenda = { notice, appointmentId ->
                                        viewModel.markPaidAppointmentNoticeRead(notice.id)
                                        onNavigateToDoctorAgenda(appointmentId)
                                    },
                                    onDismiss = { notice ->
                                        viewModel.markPaidAppointmentNoticeRead(notice.id)
                                    },
                                )
                            }
                        }

                        val activationChecklist = uiState.activationChecklist
                        if (!activationChecklist.isComplete || !activationChecklist.canPrescribe) {
                            item(key = "doctor_activation_checklist") {
                                DoctorActivationChecklistCard(
                                    checklist = activationChecklist,
                                    onEditWhatsAppPhone = {
                                        viewModel.clearWhatsAppPhoneError()
                                        showWhatsAppPhoneDialog = true
                                    },
                                    onOpenSignatureAndStamp = {
                                        openSignatureSection(DOCTOR_SIGNATURE_SECTION_VISUAL_ASSETS)
                                    },
                                    onOpenRefepsOrCredentials = {
                                        openCredentialEditor(
                                            if (activationChecklist.isBrazil) DoctorCredential.CPF
                                            else DoctorCredential.REFEPS,
                                        )
                                    },
                                )
                            }
                        }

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
                                AuErrorState(
                                    message = visibleError,
                                    retryLabel = stringResource(R.string.doctor_moment_retry),
                                    onRetry = viewModel::refresh,
                                )
                            }
                        }

                        if (showInitialLoading) {
                            item(key = "moment_loading") {
                                AuLoadingState(
                                    message = stringResource(R.string.doctor_moment_loading),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }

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
                                                liveAttendanceState = uiState.liveAttendanceStates[nextInQueue.id]
                                                    ?: LiveAttendanceState.NONE,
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
                                            liveAttendanceStates = uiState.liveAttendanceStates,
                                            onJoinCall = onNavigateToVideoCall,
                                            onViewAll = { onNavigateToDoctorAgenda("") },
                                            onNavigateToCreateAppointment = { onNavigateToDoctorAgenda("") },
                                        )
                                    }
                                }

                                DoctorDashboardSection.QUICK_ACTIONS -> {
                                    item(key = "quick_actions") {
                                        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                                            Text(
                                                text = stringResource(R.string.doctor_moment_actions_title),
                                                style = MaterialTheme.typography.titleMedium.copy(
                                                    fontWeight = FontWeight.Bold,
                                                ),
                                                color = AutamedicaTokens.Colors.TextPrimary,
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

                        item(key = "vademecum_validator_entry") {
                            com.autamedica.android.presentation.doctors.vademecum.VademecumValidatorEntryCard(
                                onClick = onNavigateToVademecumValidator,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DoctorMomentResumeCallCard(
    onRetryCall: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxVivid),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.doctor_moment_resume_call_title),
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
            AuPrimaryAction(
                text = stringResource(R.string.ui_doctor_retry_video),
                onClick = onRetryCall,
                icon = Icons.Rounded.Videocam,
                modifier = Modifier.fillMaxWidth(),
            )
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

    AuCard(
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        borderColor = AutamedicaTokens.Colors.WarningBorder,
        shadowElevation = AutamedicaTokens.Elevation.None,
        contentPadding = PaddingValues(
            horizontal = AutamedicaTokens.Spacing.Md,
            vertical = AutamedicaTokens.Spacing.Sm,
        ),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .background(AutamedicaTokens.Colors.WarningSurface),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.NotificationsActive,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.WarningContent,
                    modifier = Modifier.size(20.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_guard_alert_readiness_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.WarningContent,
                )
                Text(
                    text = bodyText,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.WarningSecondaryText,
                )
            }
            TextButton(
                onClick = onConfigure,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
            ) {
                Text(
                    text = stringResource(R.string.doctor_guard_alert_readiness_cta),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.SkyAction,
                )
            }
        }
    }
}
