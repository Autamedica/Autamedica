package com.autamedica.android.presentation.videocall

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.data.repository.MemedMobileLaunchSession
import com.autamedica.android.domain.model.ConnectionState
import com.autamedica.android.navigation.VIDEO_PREVIEW_APPOINTMENT_ID
import com.autamedica.android.presentation.common.AuPermissionState
import com.autamedica.android.presentation.common.findHostActivity
import com.autamedica.android.presentation.doctors.components.MemedPrescriberWebView
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.autamedica.android.presentation.videocall.components.CallControlsBar
import com.autamedica.android.presentation.videocall.components.CallTopBar
import com.autamedica.android.presentation.videocall.components.ChatPanel
import com.autamedica.android.presentation.videocall.components.ClinicalChartSoapGlassPanel
import com.autamedica.android.presentation.videocall.components.ClinicalVerticalRail
import com.autamedica.android.presentation.videocall.components.CollapsedClinicalGuidePill
import com.autamedica.android.presentation.videocall.components.DoctorClinicalGuidePanel
import com.autamedica.android.presentation.videocall.components.DoctorMinimalCameraControls
import com.autamedica.android.presentation.videocall.components.InCallCertificateGlassPanel
import com.autamedica.android.presentation.videocall.components.InCallOrdersGlassPanel
import com.autamedica.android.presentation.videocall.components.InCallPrescriptionGlassPanel
import com.autamedica.android.presentation.videocall.components.ManagedVideoRenderer
import com.autamedica.android.presentation.videocall.components.PatientWaitingRoomOverlay
import com.autamedica.android.presentation.videocall.components.RemoteAvatarFallback
import com.autamedica.android.presentation.videocall.components.SoapEvolutionSheet
import com.autamedica.android.presentation.videocall.webrtc.LightingAlert

@Composable
fun VideoCallScreen(
    appointmentId: String,
    onCallEnd: () -> Unit,
    isInPipMode: Boolean = false,
    roomId: String = "",
    isIncomingCall: Boolean = false,
    onNavigateToCreatePrescription: ((patientId: String) -> Unit)? = null,
    onNavigateToCreateCertificate: ((patientId: String) -> Unit)? = null,
    modifier: Modifier = Modifier,
    viewModel: VideoCallViewModel = hiltViewModel(),
) {
    val isPreviewRoute = appointmentId == VIDEO_PREVIEW_APPOINTMENT_ID
    val context = LocalContext.current
    val activity = context.findHostActivity()
    val reducedMotion = LocalReducedMotion.current
    val currentView = androidx.compose.ui.platform.LocalView.current
    DisposableEffect(Unit) {
        currentView.keepScreenOn = true
        onDispose {
            currentView.keepScreenOn = false
        }
    }
    val onMinimizeCall: () -> Unit = {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O && activity != null) {
            val params = android.app.PictureInPictureParams.Builder()
                .setAspectRatio(android.util.Rational(9, 16))
                .build()
            runCatching { activity.enterPictureInPictureMode(params) }
        }
    }

    var hasMediaPermissions by remember { mutableStateOf(context.hasTelemedicineMediaPermissions()) }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        hasMediaPermissions = context.hasTelemedicineMediaPermissions()
    }

    LaunchedEffect(Unit) {
        if (!hasMediaPermissions) {
            permissionLauncher.launch(
                arrayOf(
                    Manifest.permission.CAMERA,
                    Manifest.permission.RECORD_AUDIO,
                ),
            )
        }
    }

    if (!hasMediaPermissions) {
        Box(
            modifier = modifier
                .fillMaxSize()
                .background(AutamedicaTokens.Colors.Background)
                .safeDrawingPadding()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg),
            contentAlignment = Alignment.Center,
        ) {
            AuPermissionState(
                icon = Icons.Rounded.Videocam,
                title = stringResource(R.string.permissions_grant),
                rationale = stringResource(R.string.ui_video_permissions_required),
                primaryActionLabel = stringResource(R.string.permissions_grant),
                onPrimaryAction = {
                    permissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.CAMERA,
                            Manifest.permission.RECORD_AUDIO,
                        ),
                    )
                },
                secondaryActionLabel = stringResource(R.string.common_back),
                onSecondaryAction = onCallEnd,
            )
        }
        return
    }

    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val localTrack by viewModel.localVideoTrack.collectAsStateWithLifecycle()
    val remoteTrack by viewModel.remoteVideoTrack.collectAsStateWithLifecycle()

    val inCallPrescriptionValidation = stringResource(R.string.in_call_prescription_validation)
    val inCallPrescriptionFallback = stringResource(R.string.in_call_prescription_error)
    val inCallPatientMissing = stringResource(R.string.in_call_patient_missing)
    val inCallPrescriptionIssuerUnavailable = stringResource(R.string.in_call_prescription_issuer_unavailable)
    val inCallDefaultDosage = stringResource(R.string.in_call_default_dosage)
    val inCallDefaultFrequency = stringResource(R.string.in_call_default_frequency)
    val inCallDefaultDuration = stringResource(R.string.in_call_default_duration)
    val inCallDefaultInstructions = stringResource(R.string.in_call_default_instructions)
    val inCallPrescriptionNotes = stringResource(R.string.in_call_default_prescription_notes)
    val inCallCertificateInvalidDays = stringResource(R.string.in_call_certificate_invalid_days)
    val inCallCertificateDiagnosisRequired = stringResource(R.string.in_call_certificate_diagnosis_required)
    val inCallCertificateDraftObservations = stringResource(R.string.in_call_certificate_draft_observations)
    val inCallCertificateFallback = stringResource(R.string.in_call_certificate_error)
    val inCallOrderValidation = stringResource(R.string.videocall_in_call_order_validation)
    val inCallOrderFallback = stringResource(R.string.videocall_in_call_order_error)

    // Keep the WebRTC call mounted while Memed runs in an in-call WebView overlay.
    // The server-side session handoff sets HttpOnly SSR cookies; no JWT or provider token enters the URL.
    val pendingMemedSession = uiState.memedSession
    var memedInCallSession by remember { mutableStateOf<MemedMobileLaunchSession?>(null) }
    LaunchedEffect(pendingMemedSession) {
        if (pendingMemedSession != null) {
            memedInCallSession = pendingMemedSession
            viewModel.consumeMemedLaunchSession()
        }
    }

    LaunchedEffect(Unit) {
        com.autamedica.android.telemetry.CallTelemetry.recordMilestone(null, "T2_COMPOSE_MOUNTED")
    }

    DisposableEffect(hasMediaPermissions) {
        viewModel.startCall(roomId = roomId, isIncomingCall = isIncomingCall)
        onDispose { viewModel.endCall() }
    }

    val isOnDemandRoom = roomId.startsWith("cf-room") || uiState.activeCallId?.startsWith("cf-room") == true
    val isCallActive = remoteTrack != null || uiState.connectionState == ConnectionState.CONNECTED
    val isWaitingRoomActive = !uiState.isDoctor && !isOnDemandRoom && (
        isPreviewRoute || (!isIncomingCall && uiState.isWaitingRoom && !isCallActive)
    )

    val isCallEndedOrFailed = !uiState.isAuthorizationBlocked && (
        uiState.connectionState == ConnectionState.DISCONNECTED ||
            uiState.connectionState == ConnectionState.FAILED
    )

    val hadActiveSession = uiState.callDurationSeconds > 0 ||
        uiState.activeCallId != null ||
        uiState.sessionStatusMessage?.contains("finaliz", ignoreCase = true) == true

    if (isCallEndedOrFailed && hadActiveSession) {
        if (uiState.isDoctor && !uiState.soapSaved && !isPreviewRoute) {
            LaunchedEffect(Unit) {
                viewModel.openSoapEvolution()
            }
        } else if (!uiState.showSoapEvolution) {
            LaunchedEffect(Unit) {
                onCallEnd()
            }
            return
        }
    }

    BackHandler(enabled = !isInPipMode) {
        when {
            uiState.isMediaMenuExpanded -> viewModel.closeMediaMenu()
            uiState.activeClinicalFunction != null -> viewModel.closeClinicalRailFunction()
            uiState.isChatOpen -> viewModel.toggleChat()
            else -> {
                val canEnterPip = !uiState.showSoapEvolution &&
                    !isWaitingRoomActive &&
                    remoteTrack != null &&
                    uiState.connectionState == ConnectionState.CONNECTED

                if (canEnterPip && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O && activity != null) {
                    val params = android.app.PictureInPictureParams.Builder()
                        .setAspectRatio(android.util.Rational(9, 16))
                        .build()
                    val entered = runCatching { activity.enterPictureInPictureMode(params) }.getOrDefault(false)
                    if (!entered) {
                        viewModel.handleCallEnd(onCallEnd)
                    }
                } else {
                    viewModel.handleCallEnd(onCallEnd)
                }
            }
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.VideoOverlay.Backdrop)
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
            ) {
                if (!isInPipMode && !isWaitingRoomActive) {
                    if (uiState.isMediaMenuExpanded) {
                        viewModel.closeMediaMenu()
                    } else if (uiState.activeClinicalFunction == null && !uiState.isChatOpen) {
                        viewModel.toggleControlsVisibility()
                    }
                }
            },
    ) {
        if (isWaitingRoomActive) {
            // ── PHASE 1: WAITING ROOM ──
            if (localTrack != null && uiState.isVideoEnabled) {
                ManagedVideoRenderer(
                    videoTrack = localTrack,
                    eglContext = viewModel.eglContext,
                    modifier = Modifier.fillMaxSize(),
                    mirror = uiState.isFrontCamera,
                    currentZoomRatio = uiState.cameraZoomRatio,
                    onTapToFocus = viewModel::focusCameraAt,
                    onZoomChange = viewModel::setCameraZoom,
                )
            } else {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(AutamedicaTokens.VideoOverlay.Backdrop),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = AutamedicaTokens.VideoOverlay.GlassCard,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.GlassBorder,
                            ),
                            modifier = Modifier.size(64.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.VideocamOff,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    modifier = Modifier.size(32.dp),
                                )
                            }
                        }
                        Text(
                            text = stringResource(R.string.ui_video_camera_off),
                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                            style = AutamedicaTokens.Typography.Caption,
                        )
                    }
                }
            }

            PatientWaitingRoomOverlay(
                isAudioEnabled = uiState.isAudioEnabled,
                isVideoEnabled = uiState.isVideoEnabled,
                statusMessage = uiState.sessionStatusMessage ?: stringResource(R.string.ui_video_waiting_doctor),
                isConnecting = uiState.connectionState == ConnectionState.CONNECTING,
                onToggleAudio = viewModel::toggleAudio,
                onToggleVideo = viewModel::toggleVideo,
                onSwitchCamera = viewModel::switchCamera,
                onJoinOrRetry = viewModel::joinConsultation,
                onCancelCall = viewModel::cancelCallRequest,
                onExit = {
                    viewModel.endCall()
                    onCallEnd()
                },
                doctorName = uiState.doctorName,
                doctorRole = uiState.doctorRole,
                doctorCrm = uiState.doctorCrm,
                clinicName = uiState.clinicName,
                preconsultationReason = uiState.preconsultationReason,
                preconsultationSymptoms = uiState.preconsultationSymptoms,
                preconsultationEvolution = uiState.preconsultationEvolution,
                isPreconsultationSaved = uiState.isPreconsultationSaved,
                onReasonSelected = viewModel::updatePreconsultationReason,
                onSymptomsChanged = viewModel::updatePreconsultationSymptoms,
                onEvolutionSelected = viewModel::updatePreconsultationEvolution,
                onSavePreconsultation = viewModel::savePreconsultation,
            )
        } else {
            // ── LAYER 0: FULL-BLEED PATIENT VIDEO (ALWAYS VISIBLE & RECOGNIZABLE) ──
            val isDoctorTestingCamera = uiState.isDoctor && (isPreviewRoute || remoteTrack == null) &&
                localTrack != null && uiState.isVideoEnabled
            if (remoteTrack != null) {
                ManagedVideoRenderer(
                    videoTrack = remoteTrack,
                    eglContext = viewModel.eglContext,
                    modifier = Modifier.fillMaxSize(),
                    mirror = false,
                    onFirstFrameRendered = {
                        com.autamedica.android.telemetry.CallTelemetry.recordMilestone(
                            null,
                            "T5_FIRST_FRAME_RENDERED",
                        )
                        com.autamedica.android.telemetry.CallTelemetry.finalizeTrace(null)
                    },
                )
            } else if (isDoctorTestingCamera && localTrack != null) {
                ManagedVideoRenderer(
                    videoTrack = localTrack,
                    eglContext = viewModel.eglContext,
                    modifier = Modifier.fillMaxSize(),
                    mirror = uiState.isFrontCamera,
                    currentZoomRatio = uiState.cameraZoomRatio,
                    onTapToFocus = viewModel::focusCameraAt,
                    onZoomChange = viewModel::setCameraZoom,
                )
            } else {
                val isPatientWaitingForDoctor = !uiState.isDoctor && isOnDemandRoom && (
                    uiState.doctorName.isBlank() ||
                        uiState.doctorName == stringResource(R.string.video_doctor_name_fallback) ||
                        uiState.doctorName == stringResource(R.string.video_professional_name_fallback)
                    )
                val remoteDisplayName = when {
                    uiState.isDoctor -> uiState.patientName.ifBlank { stringResource(R.string.ui_video_patient_fallback) }
                    isPatientWaitingForDoctor -> stringResource(R.string.video_guard_doctor_name)
                    else -> uiState.doctorName.ifBlank { stringResource(R.string.video_guard_doctor_name) }
                }
                val subtitleText = when {
                    uiState.isAuthorizationBlocked && !uiState.sessionStatusMessage.isNullOrBlank() ->
                        uiState.sessionStatusMessage.orEmpty()
                    uiState.connectionState == ConnectionState.FAILED -> stringResource(R.string.video_connection_failed)
                    uiState.connectionState == ConnectionState.RECONNECTING -> stringResource(R.string.video_reconnecting)
                    isPatientWaitingForDoctor -> stringResource(R.string.video_waiting_doctor)
                    uiState.connectionState == ConnectionState.CONNECTING -> if (uiState.isDoctor) {
                        stringResource(R.string.video_calling_patient)
                    } else {
                        stringResource(R.string.video_calling_doctor)
                    }
                    uiState.isDoctor -> stringResource(R.string.video_waiting_patient_camera)
                    else -> stringResource(R.string.video_waiting_professional_camera)
                }
                RemoteAvatarFallback(
                    name = remoteDisplayName,
                    subtitle = subtitleText,
                    isCameraOff = uiState.connectionState == ConnectionState.CONNECTED && !isPatientWaitingForDoctor,
                    isReconnecting = uiState.connectionState == ConnectionState.RECONNECTING,
                    isConnecting = isPatientWaitingForDoctor || uiState.connectionState == ConnectionState.CONNECTING,
                    isFailed = uiState.connectionState == ConnectionState.FAILED,
                    onRetryConnection = if (uiState.connectionState == ConnectionState.FAILED && !uiState.isAuthorizationBlocked) {
                        viewModel::retryConnection
                    } else null,
                    onEndCall = null,
                )
            }

            if (!isInPipMode) {
                val maxClinicalPanelHeight = (LocalConfiguration.current.screenHeightDp * 0.44f).dp.coerceAtLeast(240.dp)
                val participantLabel = when {
                    uiState.isDoctor -> uiState.patientName.ifBlank { stringResource(R.string.ui_video_patient_fallback) }
                    else -> uiState.doctorName.ifBlank { stringResource(R.string.video_professional_name_fallback) }
                }

                val showGuidePill = uiState.isDoctor && shouldShowCollapsedGuidePill(uiState.activeClinicalFunction)

                // ── LAYER 1: TOP CLINICAL STATUS PILL + COLLAPSED GUIDE PILL ──
                Column(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AnimatedVisibility(
                        visible = !showGuidePill && (uiState.showControls || uiState.activeClinicalFunction != null),
                        enter = if (reducedMotion) {
                            fadeIn(AutamedicaMotion.microTween(true))
                        } else {
                            fadeIn(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) +
                                slideInVertically(AutamedicaMotion.standardTween(false, AutamedicaMotion.Easing.Decelerate)) { -it }
                        },
                        exit = if (reducedMotion) {
                            fadeOut(AutamedicaMotion.microTween(true))
                        } else {
                            fadeOut(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Linear)) +
                                slideOutVertically(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Accelerate)) { -it }
                        },
                    ) {
                        CallTopBar(
                            connectionState = uiState.connectionState,
                            qualityLevel = uiState.qualitySummary.overallLevel,
                            durationSeconds = uiState.callDurationSeconds,
                            participantLabel = participantLabel,
                            isWaitingRoom = isWaitingRoomActive,
                            safetyAlert = if (uiState.isDoctor) uiState.safetyAlertLabel else null,
                            clinicalFirst = uiState.isDoctor,
                            onMinimize = if (uiState.isDoctor) null else onMinimizeCall,
                        )
                    }

                    // Collapsed Clinical Guide Pill (replaces TopBar while emitting so alert/timer never duplicate)
                    AnimatedVisibility(
                        visible = showGuidePill,
                        enter = if (reducedMotion) {
                            fadeIn(AutamedicaMotion.microTween(true))
                        } else {
                            fadeIn(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) +
                                slideInVertically(AutamedicaMotion.standardTween(false, AutamedicaMotion.Easing.Decelerate)) { -it }
                        },
                        exit = if (reducedMotion) {
                            fadeOut(AutamedicaMotion.microTween(true))
                        } else {
                            fadeOut(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Linear)) +
                                slideOutVertically(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Accelerate)) { -it }
                        },
                    ) {
                        val pillMotivo = uiState.clinicalGuidance.chiefComplaint?.takeIf { it.isNotBlank() }
                            ?: uiState.chiefComplaintPeek?.takeIf { it.isNotBlank() }
                            ?: stringResource(R.string.videocall_guide_default_complaint)
                        CollapsedClinicalGuidePill(
                            motivo = pillMotivo,
                            safetyAlert = uiState.safetyAlertLabel,
                            durationSeconds = uiState.callDurationSeconds,
                            onExpandGuide = { viewModel.openClinicalRailFunction(ClinicalRailFunction.GUIDE) },
                            modifier = Modifier
                                .statusBarsPadding()
                                .fillMaxWidth()
                                .padding(
                                    top = AutamedicaTokens.Spacing.Xs,
                                    start = AutamedicaTokens.Spacing.Sm,
                                    end = 72.dp,
                                ),
                        )
                    }

                    // Lighting alert pill (if active and no clinical panel open)
                    if (uiState.lightingAlert != LightingAlert.NONE && uiState.isVideoEnabled && uiState.activeClinicalFunction == null) {
                        val lightingText = when (uiState.lightingAlert) {
                            LightingAlert.LOW_LIGHT -> stringResource(R.string.ui_video_lighting_low)
                            LightingAlert.BACKLIGHT -> stringResource(R.string.ui_video_lighting_backlight)
                            LightingAlert.NONE -> ""
                        }
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = AutamedicaTokens.VideoOverlay.GlassPanel,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.GlassBorder,
                            ),
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md),
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                    vertical = AutamedicaTokens.Spacing.Xxs,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Text(
                                    text = lightingText,
                                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                                    style = AutamedicaTokens.Typography.Badge,
                                )
                                if (!uiState.isFrontCamera) {
                                    TextButton(
                                        onClick = viewModel::toggleTorch,
                                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs),
                                    ) {
                                        Text(
                                            text = stringResource(
                                                if (uiState.isTorchEnabled) R.string.ui_video_flash_off
                                                else R.string.ui_video_flash_on,
                                            ),
                                            color = AutamedicaTokens.Colors.BrandCeleste,
                                            style = AutamedicaTokens.Typography.Badge,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Audio-only auto-degrade banner
                    if (uiState.isAutoDegradedToAudio) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.VideoOverlay.GlassPanel,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.GlassBorder,
                            ),
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md),
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                    vertical = AutamedicaTokens.Spacing.Xxs,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Text(
                                    text = stringResource(R.string.ui_video_connection_weak),
                                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                                    style = AutamedicaTokens.Typography.Caption,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(
                                    onClick = viewModel::reactivateVideo,
                                    modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs),
                                ) {
                                    Text(
                                        text = stringResource(R.string.ui_video_reactivate),
                                        color = AutamedicaTokens.Colors.BrandCeleste,
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                    }
                }

                // ── LAYER 2: MICRO-PIP MÉDICO DISCRETO (SOLO PARA CONFIRMAR QUE LO VEN) vs PIP PACIENTE ──
                val showDoctorMicroPip = uiState.isDoctor &&
                    !isDoctorTestingCamera &&
                    uiState.activeClinicalFunction == null &&
                    !uiState.isChatOpen &&
                    localTrack != null &&
                    uiState.isVideoEnabled
                AnimatedVisibility(
                    visible = showDoctorMicroPip,
                    enter = fadeIn(AutamedicaMotion.quickTween(reducedMotion, AutamedicaMotion.Easing.Decelerate)),
                    exit = fadeOut(AutamedicaMotion.microTween(reducedMotion, AutamedicaMotion.Easing.Linear)),
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .statusBarsPadding()
                        .padding(
                            top = 64.dp,
                            start = AutamedicaTokens.Spacing.Sm,
                        ),
                ) {
                    Box(
                        modifier = Modifier
                            .size(
                                width = AutamedicaTokens.VideoOverlay.DoctorMicroPipWidth,
                                height = AutamedicaTokens.VideoOverlay.DoctorMicroPipHeight,
                            )
                            .clip(AutamedicaTokens.Shapes.Card)
                            .background(AutamedicaTokens.VideoOverlay.GlassCard),
                    ) {
                        ManagedVideoRenderer(
                            videoTrack = localTrack,
                            eglContext = viewModel.eglContext,
                            modifier = Modifier.fillMaxSize(),
                            mirror = uiState.isFrontCamera,
                            zOrderMediaOverlay = true,
                        )
                        // Subordinate self-check frame: crisp 1dp glass rim without floating glass shadow
                        // to avoid Compose shadow tinting over SurfaceViewRenderer zOrderMediaOverlay.
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = Color.Transparent,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.GlassBorder,
                            ),
                            shadowElevation = AutamedicaTokens.Elevation.None,
                            modifier = Modifier.fillMaxSize(),
                        ) {}
                    }
                }

                val showPatientPip = !uiState.isDoctor && !uiState.isChatOpen
                if (showPatientPip) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .statusBarsPadding()
                            .padding(
                                top = 72.dp,
                                end = AutamedicaTokens.Spacing.Sm,
                            )
                            .size(width = 72.dp, height = 98.dp)
                            .clip(AutamedicaTokens.Shapes.Dialog)
                            .background(AutamedicaTokens.VideoOverlay.GlassCard),
                    ) {
                        if (localTrack != null && uiState.isVideoEnabled) {
                            ManagedVideoRenderer(
                                videoTrack = localTrack,
                                eglContext = viewModel.eglContext,
                                modifier = Modifier.fillMaxSize(),
                                mirror = uiState.isFrontCamera,
                                zOrderMediaOverlay = true,
                                currentZoomRatio = uiState.cameraZoomRatio,
                                onTapToFocus = viewModel::focusCameraAt,
                                onZoomChange = viewModel::setCameraZoom,
                            )
                        } else {
                            Box(
                                modifier = Modifier.fillMaxSize(),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.VideocamOff,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    modifier = Modifier.size(28.dp),
                                )
                            }
                        }

                        Surface(
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = Color.Transparent,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.GlassBorder,
                            ),
                            modifier = Modifier.fillMaxSize(),
                        ) {}

                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.VideoOverlay.ScrimStrong,
                            modifier = Modifier
                                .align(Alignment.BottomStart)
                                .padding(AutamedicaTokens.Spacing.Xxs),
                        ) {
                            Text(
                                text = if (uiState.cameraZoomRatio > 1.05f) {
                                    "${stringResource(R.string.video_self_label)} ${String.format("%.1fx", uiState.cameraZoomRatio)}"
                                } else {
                                    stringResource(R.string.video_self_label)
                                },
                                color = AutamedicaTokens.VideoOverlay.OnScrim,
                                style = AutamedicaTokens.Typography.Badge,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xxs, vertical = 2.dp),
                            )
                        }
                    }
                }

                // ── LAYER 3: VERTICAL CLINICAL RAIL ON THE RIGHT (DOCTOR ONLY) ──
                if (uiState.isDoctor) {
                    val functionsWithDraft = remember(
                        uiState.prescriptionDraft,
                        uiState.certificateDraft,
                        uiState.orderDraft,
                        uiState.consultationNotes,
                        uiState.soapData,
                    ) {
                        buildSet {
                            if (uiState.prescriptionDraft.hasDraftContent && uiState.prescriptionDraft.lastIssuedCuir == null) {
                                add(ClinicalRailFunction.PRESCRIPTION)
                            }
                            if (uiState.certificateDraft.hasDraftContent && uiState.certificateDraft.lastIssuedCuir == null) {
                                add(ClinicalRailFunction.CERTIFICATE)
                            }
                            if (uiState.orderDraft.hasDraftContent && uiState.orderDraft.lastIssuedCuir == null) {
                                add(ClinicalRailFunction.ORDERS)
                            }
                            if (
                                (uiState.consultationNotes.isNotBlank() && !uiState.notesSaved) ||
                                (uiState.soapData.subjective.isNotBlank() && !uiState.soapSaved)
                            ) {
                                add(ClinicalRailFunction.CHART_SOAP)
                            }
                        }
                    }
                    ClinicalVerticalRail(
                        activeFunction = uiState.activeClinicalFunction,
                        onSelectFunction = viewModel::toggleClinicalRailFunction,
                        hasSafetyAlerts = uiState.safetyAlertCount > 0 || uiState.clinicalGuidance.redFlags.isNotEmpty(),
                        functionsWithDraft = functionsWithDraft,
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .padding(end = AutamedicaTokens.Spacing.Sm),
                    )
                }

                // ── LAYER 4: SINGLE ACTIVE FLOATING FROSTED GLASS CLINICAL PANEL (PATIENT STAYS VISIBLE ABOVE) ──
                var lastActiveFunction by remember { mutableStateOf<ClinicalRailFunction?>(null) }
                val currentActiveFunction = uiState.activeClinicalFunction
                if (currentActiveFunction != null && lastActiveFunction != currentActiveFunction) {
                    lastActiveFunction = currentActiveFunction
                }
                AnimatedVisibility(
                    visible = uiState.isDoctor && uiState.activeClinicalFunction != null,
                    enter = if (reducedMotion) {
                        fadeIn(AutamedicaMotion.microTween(true))
                    } else {
                        fadeIn(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) +
                            slideInVertically(AutamedicaMotion.standardTween(false, AutamedicaMotion.Easing.Decelerate)) { it / 4 }
                    },
                    exit = if (reducedMotion) {
                        fadeOut(AutamedicaMotion.microTween(true))
                    } else {
                        fadeOut(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Linear)) +
                            slideOutVertically(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Accelerate)) { it / 4 }
                    },
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(
                            start = AutamedicaTokens.Spacing.Sm,
                            end = 68.dp,
                            bottom = 84.dp,
                        )
                        .heightIn(max = maxClinicalPanelHeight),
                ) {
                    Box(contentAlignment = Alignment.BottomCenter) {
                        AuStateTransition(
                            targetState = lastActiveFunction,
                            label = "activeClinicalFunctionTransition",
                        ) { function ->
                            when (function) {
                                ClinicalRailFunction.GUIDE -> DoctorClinicalGuidePanel(
                                    guidance = uiState.clinicalGuidance,
                                    onOpenFicha = {
                                        viewModel.openClinicalRailFunction(
                                            ClinicalRailFunction.CHART_SOAP,
                                            ClinicalSheetPanel.RESUMEN,
                                        )
                                    },
                                    onClose = viewModel::closeClinicalRailFunction,
                                    patientName = uiState.patientName,
                                    patientDetail = uiState.consultationNotes.takeIf { it.isNotBlank() }
                                        ?: uiState.patientClinicalContext?.presentIllness.orEmpty(),
                                    patientQuickFacts = uiState.patientQuickFacts,
                                    countryCode = uiState.patientCareCountryCode ?: uiState.doctorCountryCode,
                                    onEmitPrescription = {
                                        viewModel.openClinicalRailFunction(ClinicalRailFunction.PRESCRIPTION)
                                    },
                                    onEmitCertificate = {
                                        viewModel.openClinicalRailFunction(ClinicalRailFunction.CERTIFICATE)
                                    },
                                    onEmitOrder = {
                                        viewModel.openClinicalRailFunction(ClinicalRailFunction.ORDERS)
                                    },
                                )

                                ClinicalRailFunction.PRESCRIPTION -> InCallPrescriptionGlassPanel(
                                    draft = uiState.prescriptionDraft,
                                    patientName = uiState.patientName,
                                    countryCode = uiState.doctorCountryCode,
                                    patientCareCountryCode = uiState.patientCareCountryCode,
                                    canIssueDocuments = uiState.canIssueDocuments,
                                    canIssuePrescription = uiState.canIssuePrescription,
                                    patientLinked = uiState.patientId.isNotBlank(),
                                    memedEncounterAvailable = viewModel.hasMemedEncounter,
                                    isSubmitting = uiState.isIssuingPrescription ||
                                        uiState.isOpeningMemed ||
                                        uiState.isVerifyingMemedPrescription,
                                    isVerifyingMemedPrescription = uiState.isVerifyingMemedPrescription,
                                    memedLaunchError = uiState.memedLaunchError,
                                    memedLaunchNotice = uiState.memedLaunchNotice,
                                    onOpenMemed = if (uiState.doctorCountryCode == "BR" && !isPreviewRoute) {
                                        viewModel::openMemedForBrazil
                                    } else null,
                                    onUpdateDraft = viewModel::updatePrescriptionDraft,
                                    onUpdateItem = viewModel::updatePrescriptionDraftItem,
                                    onAddItem = viewModel::addPrescriptionDraftItem,
                                    onRemoveItem = viewModel::removePrescriptionDraftItem,
                                    onResetDraft = viewModel::resetPrescriptionDraft,
                                    onSearchArPresentations = viewModel::searchInCallArPresentations,
                                    onSelectArPresentation = viewModel::selectInCallArPresentation,
                                    onSubmitPrescription = {
                                        viewModel.issueInCallPrescriptionItems(
                                            draftItems = uiState.prescriptionDraft.items,
                                            diagnosis = uiState.prescriptionDraft.diagnosis,
                                            notes = uiState.prescriptionDraft.notes,
                                            validationMessage = inCallPrescriptionValidation,
                                            fallbackErrorMessage = inCallPrescriptionFallback,
                                            patientMissingMessage = inCallPatientMissing,
                                            nativeIssuerUnavailableMessage = inCallPrescriptionIssuerUnavailable,
                                            defaultDosage = inCallDefaultDosage,
                                            defaultFrequency = inCallDefaultFrequency,
                                            defaultDuration = inCallDefaultDuration,
                                            defaultInstructions = inCallDefaultInstructions,
                                            prescriptionNotes = inCallPrescriptionNotes,
                                        )
                                    },
                                    onDismiss = viewModel::closeClinicalRailFunction,
                                    allergyAlerts = uiState.allergyAlerts,
                                )

                                ClinicalRailFunction.CERTIFICATE -> InCallCertificateGlassPanel(
                                    draft = uiState.certificateDraft,
                                    patientName = uiState.patientName,
                                    countryCode = uiState.doctorCountryCode,
                                    patientCareCountryCode = uiState.patientCareCountryCode,
                                    canIssueDocuments = uiState.canIssueDocuments,
                                    patientLinked = uiState.patientId.isNotBlank(),
                                    memedEncounterAvailable = viewModel.hasMemedEncounter,
                                    isSubmitting = uiState.isIssuingCertificate ||
                                        uiState.isOpeningMemed ||
                                        uiState.isVerifyingMemedPrescription,
                                    isVerifyingMemedPrescription = uiState.isVerifyingMemedPrescription,
                                    memedLaunchError = uiState.memedLaunchError,
                                    memedLaunchNotice = uiState.memedLaunchNotice,
                                    onOpenMemed = if (uiState.doctorCountryCode == "BR" && !isPreviewRoute) {
                                        viewModel::openMemedForBrazil
                                    } else null,
                                    onUpdateDraft = viewModel::updateCertificateDraft,
                                    onResetDraft = viewModel::resetCertificateDraft,
                                    onSubmitCertificate = {
                                        viewModel.issueInCallCertificate(
                                            type = uiState.certificateDraft.type,
                                            daysOfRest = uiState.certificateDraft.daysOfRest,
                                            diagnosis = uiState.certificateDraft.diagnosis,
                                            hideDiagnosis = uiState.certificateDraft.hideDiagnosis,
                                            invalidDaysMessage = inCallCertificateInvalidDays,
                                            diagnosisRequiredMessage = inCallCertificateDiagnosisRequired,
                                            draftObservations = inCallCertificateDraftObservations,
                                            fallbackErrorMessage = inCallCertificateFallback,
                                            patientMissingMessage = inCallPatientMissing,
                                        )
                                    },
                                    onDismiss = viewModel::closeClinicalRailFunction,
                                )

                                ClinicalRailFunction.ORDERS -> InCallOrdersGlassPanel(
                                    draft = uiState.orderDraft,
                                    patientName = uiState.patientName,
                                    countryCode = uiState.doctorCountryCode,
                                    patientCareCountryCode = uiState.patientCareCountryCode,
                                    canIssueDocuments = uiState.canIssueDocuments,
                                    patientLinked = uiState.patientId.isNotBlank(),
                                    isSubmitting = uiState.isIssuingOrder,
                                    onUpdateDraft = viewModel::updateOrderDraft,
                                    onUpdatePractice = viewModel::updateOrderDraftPractice,
                                    onAddPractice = viewModel::addOrderDraftPractice,
                                    onRemovePractice = viewModel::removeOrderDraftPractice,
                                    onResetDraft = viewModel::resetOrderDraft,
                                    onSubmitOrder = {
                                        viewModel.issueInCallMedicalOrder(
                                            studyType = uiState.orderDraft.studyType,
                                            practices = uiState.orderDraft.practices,
                                            diagnosis = uiState.orderDraft.diagnosis,
                                            notes = uiState.orderDraft.notes,
                                            validationMessage = inCallOrderValidation,
                                            fallbackErrorMessage = inCallOrderFallback,
                                            patientMissingMessage = inCallPatientMissing,
                                        )
                                    },
                                    onDismiss = viewModel::closeClinicalRailFunction,
                                    onToggleSuggestedPractice = viewModel::toggleOrderSuggestedPractice,
                                )

                                ClinicalRailFunction.CHART_SOAP -> ClinicalChartSoapGlassPanel(
                                    panel = uiState.clinicalSheetPanel,
                                    clinicalContext = uiState.patientClinicalContext,
                                    fallbackMotivo = uiState.chiefComplaintPeek,
                                    patientName = uiState.patientName,
                                    isLoading = uiState.isLoadingClinicalContext,
                                    consultationNotes = uiState.consultationNotes,
                                    initialNotes = uiState.appointmentNotes,
                                    isSavingNotes = uiState.isSavingNotes,
                                    notesSaved = uiState.notesSaved,
                                    soapData = uiState.soapData,
                                    isSavingSoap = uiState.isSavingSoap,
                                    soapSaved = uiState.soapSaved,
                                    soapError = uiState.soapError,
                                    onNotesChange = viewModel::updateConsultationNotes,
                                    onSaveNotes = viewModel::saveConsultationNotes,
                                    onSoapDataChange = viewModel::updateSoapData,
                                    onSaveSoapInCall = {
                                        viewModel.saveSoapEvolution(
                                            targetAppointmentId = appointmentId,
                                            finalizeConsultation = false,
                                        )
                                    },
                                    onSelectTab = viewModel::setClinicalSheetPanel,
                                    onClose = viewModel::closeClinicalRailFunction,
                                    countryCode = uiState.patientCareCountryCode ?: uiState.doctorCountryCode,
                                )

                                null -> Unit
                            }
                        }
                    }
                }

                // ── LAYER 4B: SUPPORT CHAT OVERLAY (FROSTED GLASS, BOUNDED <= 44%, NEVER BLOCKS CLINICAL TOOLS) ──
                AnimatedVisibility(
                    visible = uiState.isChatOpen && (!uiState.isDoctor || uiState.activeClinicalFunction == null),
                    enter = if (reducedMotion) {
                        fadeIn(AutamedicaMotion.microTween(true))
                    } else {
                        fadeIn(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) +
                            slideInVertically(AutamedicaMotion.standardTween(false, AutamedicaMotion.Easing.Decelerate)) { it / 2 }
                    },
                    exit = if (reducedMotion) {
                        fadeOut(AutamedicaMotion.microTween(true))
                    } else {
                        fadeOut(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Linear)) +
                            slideOutVertically(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Accelerate)) { it / 2 }
                    },
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(
                            start = AutamedicaTokens.Spacing.Sm,
                            end = if (uiState.isDoctor) 68.dp else AutamedicaTokens.Spacing.Sm,
                            bottom = 84.dp,
                        )
                        .heightIn(max = maxClinicalPanelHeight),
                ) {
                    ChatPanel(
                        messages = uiState.chatMessages,
                        currentUserId = viewModel.currentUserId,
                        chatReady = uiState.chatReady,
                        onSendMessage = viewModel::sendMessage,
                        onClose = viewModel::toggleChat,
                    )
                }

                // ── LAYER 5: FLOATING RED HANGUP + COLLAPSIBLE MEDIA MENU (ZERO DOCK) ──
                AnimatedVisibility(
                    visible = uiState.isDoctor || remoteTrack == null || uiState.showControls || uiState.isMediaMenuExpanded,
                    enter = if (reducedMotion) {
                        fadeIn(AutamedicaMotion.microTween(true))
                    } else {
                        fadeIn(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) +
                            slideInVertically(AutamedicaMotion.standardTween(false, AutamedicaMotion.Easing.Decelerate)) { it }
                    },
                    exit = if (reducedMotion) {
                        fadeOut(AutamedicaMotion.microTween(true))
                    } else {
                        fadeOut(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Linear)) +
                            slideOutVertically(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Accelerate)) { it }
                    },
                    modifier = Modifier.align(Alignment.BottomCenter),
                ) {
                    if (uiState.isDoctor) {
                        DoctorMinimalCameraControls(
                            isAudioEnabled = uiState.isAudioEnabled,
                            isVideoEnabled = uiState.isVideoEnabled,
                            isFrontCamera = uiState.isFrontCamera,
                            isTorchEnabled = uiState.isTorchEnabled,
                            isSpeakerOn = uiState.isSpeakerOn,
                            isChatOpen = uiState.isChatOpen,
                            unreadMessages = uiState.unreadChatMessages,
                            isMediaMenuExpanded = uiState.isMediaMenuExpanded,
                            onToggleMediaMenu = viewModel::toggleMediaMenu,
                            onToggleAudio = viewModel::toggleAudio,
                            onToggleVideo = viewModel::toggleVideo,
                            onSwitchCamera = viewModel::switchCamera,
                            onToggleTorch = viewModel::toggleTorch,
                            onToggleSpeaker = viewModel::toggleSpeaker,
                            onToggleChat = viewModel::toggleChat,
                            onEndCall = { viewModel.handleCallEnd(onCallEnd) },
                        )
                    } else {
                        CallControlsBar(
                            isAudioEnabled = uiState.isAudioEnabled,
                            isVideoEnabled = uiState.isVideoEnabled,
                            isFrontCamera = uiState.isFrontCamera,
                            isTorchEnabled = uiState.isTorchEnabled,
                            isSpeakerOn = uiState.isSpeakerOn,
                            isChatOpen = uiState.isChatOpen,
                            unreadMessages = uiState.unreadChatMessages,
                            isMediaMenuExpanded = uiState.isMediaMenuExpanded,
                            onToggleMediaMenu = viewModel::toggleMediaMenu,
                            onToggleAudio = viewModel::toggleAudio,
                            onToggleVideo = viewModel::toggleVideo,
                            onSwitchCamera = viewModel::switchCamera,
                            onToggleTorch = viewModel::toggleTorch,
                            onToggleSpeaker = viewModel::toggleSpeaker,
                            onToggleChat = viewModel::toggleChat,
                            onEndCall = { viewModel.handleCallEnd(onCallEnd) },
                        )
                    }
                }
            }
        }
    }

    // Post-call SOAP closure sheet (preserves existing end-of-call clinical completion flow)
    if (uiState.isDoctor && uiState.showSoapEvolution) {
        SoapEvolutionSheet(
            soapData = uiState.soapData,
            isSaving = uiState.isSavingSoap,
            isSaved = uiState.soapSaved,
            errorMessage = uiState.soapError,
            onSoapDataChange = viewModel::updateSoapData,
            onSaveAndFinish = {
                viewModel.saveSoapEvolution(appointmentId) {
                    onCallEnd()
                }
            },
            onDismiss = {
                viewModel.dismissSoapEvolution()
                onCallEnd()
            },
        )
    }

    memedInCallSession?.let { activeMemedSession ->
        MemedPrescriberWebView(
            exchangeUrl = activeMemedSession.exchangeUrl,
            onRetryHandoff = { forceRefreshSession ->
                viewModel.retryMemedHandoff(
                    canonicalLaunchUrl = activeMemedSession.canonicalLaunchUrl,
                    forceRefreshSession = forceRefreshSession,
                ).onSuccess { freshExchangeUrl ->
                    memedInCallSession = activeMemedSession.copy(exchangeUrl = freshExchangeUrl)
                }
            },
            closeLabelRes = R.string.video_memed_back_to_call,
            onClose = {
                memedInCallSession = null
                viewModel.verifyMemedDispatchPrescriptionOnReturn()
            },
        )
    }
}

private fun Context.hasTelemedicineMediaPermissions(): Boolean {
    val cameraGranted = ContextCompat.checkSelfPermission(
        this,
        Manifest.permission.CAMERA,
    ) == PackageManager.PERMISSION_GRANTED
    val audioGranted = ContextCompat.checkSelfPermission(
        this,
        Manifest.permission.RECORD_AUDIO,
    ) == PackageManager.PERMISSION_GRANTED

    return cameraGranted && audioGranted
}
