package com.autamedica.android.presentation.videocall

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.IconButton
import com.autamedica.android.presentation.videocall.webrtc.LightingAlert
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuPermissionState
import com.autamedica.android.data.repository.MemedMobileLaunchSession
import com.autamedica.android.presentation.common.findHostActivity
import com.autamedica.android.presentation.doctors.components.MemedPrescriberWebView
import com.autamedica.android.domain.model.ConnectionState
import com.autamedica.android.navigation.VIDEO_PREVIEW_APPOINTMENT_ID
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.videocall.components.CallControlsBar
import com.autamedica.android.presentation.videocall.components.CallTopBar
import com.autamedica.android.presentation.videocall.components.ChatPanel
import com.autamedica.android.presentation.videocall.components.DoctorCameraMediaBar
import com.autamedica.android.presentation.videocall.components.DoctorClinicalGlassPanelHost
import com.autamedica.android.presentation.videocall.components.DoctorClinicalVerticalRail
import com.autamedica.android.presentation.videocall.components.DoctorGuideCollapsedPill
import com.autamedica.android.presentation.videocall.components.ManagedVideoRenderer
import com.autamedica.android.presentation.videocall.components.PatientWaitingRoomOverlay
import com.autamedica.android.presentation.videocall.components.RemoteAvatarFallback
import com.autamedica.android.presentation.videocall.components.SoapEvolutionSheet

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
                title = stringResource(com.autamedica.android.R.string.permissions_grant),
                rationale = stringResource(R.string.ui_video_permissions_required),
                primaryActionLabel = stringResource(com.autamedica.android.R.string.permissions_grant),
                onPrimaryAction = {
                    permissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.CAMERA,
                            Manifest.permission.RECORD_AUDIO,
                        ),
                    )
                },
                secondaryActionLabel = stringResource(com.autamedica.android.R.string.common_back),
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
    val inCallCertificatePatientMissing = inCallPatientMissing
    val inCallOrderValidation = stringResource(R.string.videocall_order_validation_required)
    val inCallOrderFallback = stringResource(R.string.videocall_order_error_fallback)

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

    androidx.compose.runtime.LaunchedEffect(Unit) {
        com.autamedica.android.telemetry.CallTelemetry.recordMilestone(null, "T2_COMPOSE_MOUNTED")
    }

    DisposableEffect(hasMediaPermissions) {
        viewModel.startCall(roomId = roomId, isIncomingCall = isIncomingCall)
        onDispose { viewModel.endCall() }
    }

    // Determine waiting room vs active call:
    val isOnDemandRoom = roomId.startsWith("cf-room") || uiState.activeCallId?.startsWith("cf-room") == true
    val isCallActive = remoteTrack != null || uiState.connectionState == ConnectionState.CONNECTED
    val isWaitingRoomActive = !uiState.isDoctor && !isOnDemandRoom && (
        isPreviewRoute || (!isIncomingCall && uiState.isWaitingRoom && !isCallActive)
    )

    // Handle call end or abrupt failure after call was active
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

    androidx.activity.compose.BackHandler(enabled = !isInPipMode) {
        if (uiState.isDoctor && uiState.clinicalCameraState.activeTool != null) {
            // Close active floating clinical glass panel first without losing draft
            viewModel.closeClinicalRailTool()
            return@BackHandler
        }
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

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.VideoOverlay.Backdrop)
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
            ) {
                if (!isInPipMode && !isWaitingRoomActive) {
                    if (uiState.isDoctor) {
                        if (uiState.clinicalCameraState.isMediaTrayExpanded) {
                            viewModel.collapseClinicalMediaTray()
                        } else {
                            viewModel.toggleControlsVisibility()
                        }
                    } else {
                        viewModel.toggleControlsVisibility()
                    }
                }
            },
    ) {
        if (isWaitingRoomActive) {
            // ── PHASE 1: GREEN ROOM / WAITING ROOM (Identical to Web PatientWaitingRoom) ──
            // Local Camera Preview in Background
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
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                            color = AutamedicaTokens.VideoOverlay.GlassBorder,
                            border = BorderStroke(1.dp, AutamedicaTokens.VideoOverlay.GlassBorder),
                            modifier = Modifier.size(64.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    modifier = Modifier.size(32.dp),
                                )
                            }
                        }
                        Text(
                            text = stringResource(R.string.ui_video_camera_off),
                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }

            // Waiting Room Overlay (HUD, Reticle, Horizon, Lighting check, Tuner, CTA)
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
            // Main Viewport: Remote Video OR Doctor Local Preview OR RemoteAvatarFallback
            val isDoctorTestingCamera = uiState.isDoctor && (isPreviewRoute || remoteTrack == null) && localTrack != null && uiState.isVideoEnabled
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
                val isOnDemandRoom = roomId.startsWith("cf-room") || uiState.activeCallId?.startsWith("cf-room") == true
                val isPatientWaitingForDoctor = !uiState.isDoctor && isOnDemandRoom && (uiState.doctorName.isBlank() || uiState.doctorName == stringResource(R.string.video_doctor_name_fallback) || uiState.doctorName == stringResource(R.string.video_professional_name_fallback))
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
                    uiState.connectionState == ConnectionState.CONNECTING -> if (uiState.isDoctor) stringResource(R.string.video_calling_patient) else stringResource(R.string.video_calling_doctor)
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
                    onEndCall = { viewModel.handleCallEnd(onCallEnd) },
                )
            }

            // In PiP mode, hide controls & PiP container
            if (!isInPipMode) {
                val participantLabel = when {
                    uiState.isDoctor -> uiState.patientName.ifBlank { stringResource(R.string.ui_video_patient_fallback) }
                    else -> uiState.doctorName.ifBlank { stringResource(R.string.video_professional_name_fallback) }
                }
                AnimatedVisibility(
                    visible = uiState.showControls,
                    enter = fadeIn() + slideInVertically(),
                    exit = fadeOut() + slideOutVertically(),
                    modifier = Modifier.align(Alignment.TopCenter),
                ) {
                    CallTopBar(
                        connectionState = uiState.connectionState,
                        qualityLevel = uiState.qualitySummary.overallLevel,
                        durationSeconds = uiState.callDurationSeconds,
                        participantLabel = participantLabel,
                        isWaitingRoom = isWaitingRoomActive,
                        safetyAlert = if (uiState.isDoctor) uiState.safetyAlertLabel else null,
                        clinicalFirst = uiState.isDoctor,
                        onMinimize = onMinimizeCall,
                    )
                }

                if (uiState.lightingAlert != LightingAlert.NONE && uiState.isVideoEnabled) {
                    val lightingText = when (uiState.lightingAlert) {
                        LightingAlert.LOW_LIGHT -> stringResource(R.string.ui_video_lighting_low)
                        LightingAlert.BACKLIGHT -> stringResource(R.string.ui_video_lighting_backlight)
                        LightingAlert.NONE -> ""
                    }
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.VideoOverlay.ScrimStrong,
                        border = BorderStroke(1.dp, AutamedicaTokens.VideoOverlay.GlassBorder),
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .statusBarsPadding()
                            .padding(top = 60.dp, start = AutamedicaTokens.Spacing.Md, end = AutamedicaTokens.Spacing.Md),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Text(
                                text = lightingText,
                                color = AutamedicaTokens.VideoOverlay.OnScrim,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Medium,
                            )
                            if (!uiState.isFrontCamera) {
                                TextButton(
                                    onClick = viewModel::toggleTorch,
                                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                                ) {
                                    Text(
                                        text = stringResource(
                                            if (uiState.isTorchEnabled) R.string.ui_video_flash_off
                                            else R.string.ui_video_flash_on
                                        ),
                                        color = AutamedicaTokens.Colors.BrandCeleste,
                                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                    }
                }

                if (uiState.isAutoDegradedToAudio) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.VideoOverlay.ScrimStrong,
                        border = BorderStroke(1.dp, AutamedicaTokens.VideoOverlay.GlassBorder),
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .statusBarsPadding()
                            .padding(top = 100.dp, start = AutamedicaTokens.Spacing.Md, end = AutamedicaTokens.Spacing.Md),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Text(
                                text = stringResource(R.string.ui_video_connection_weak),
                                color = AutamedicaTokens.VideoOverlay.OnScrim,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(
                                onClick = { viewModel.reactivateVideo() },
                                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Text(stringResource(R.string.ui_video_reactivate), color = AutamedicaTokens.VideoOverlay.OnScrim, fontWeight = FontWeight.Bold, fontSize = AutamedicaTokens.Typography.Caption.fontSize)
                            }
                        }
                    }
                }

                // Local self-preview:
                // - Doctor (#1258): compact non-dominant corner preview ONLY when no clinical panel
                //   is open; hides immediately when emitting or reading so patient stays unobstructed.
                // - Patient: standard floating PiP with quick rotate/torch.
                if (!isDoctorTestingCamera && uiState.isDoctor && uiState.clinicalCameraState.shouldShowLocalSelfPreview) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .navigationBarsPadding()
                            .padding(bottom = 92.dp, start = AutamedicaTokens.Spacing.Sm)
                            .size(width = 72.dp, height = 96.dp)
                            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Lg))
                            .background(AutamedicaTokens.VideoOverlay.Scrim),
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
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    modifier = Modifier.size(24.dp),
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                            color = Color.Transparent,
                            border = BorderStroke(1.dp, AutamedicaTokens.VideoOverlay.GlassBorder),
                            modifier = Modifier.fillMaxSize(),
                        ) {}
                    }
                } else if (!isDoctorTestingCamera && !uiState.isDoctor) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .navigationBarsPadding()
                            .padding(bottom = 96.dp, end = AutamedicaTokens.Spacing.Md)
                            .size(width = 110.dp, height = 154.dp)
                            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sheet))
                            .background(AutamedicaTokens.VideoOverlay.GlassBorder),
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
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    modifier = Modifier.size(36.dp),
                                )
                            }
                        }

                        // Border overlay
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
                            color = Color.Transparent,
                            border = BorderStroke(1.5.dp, AutamedicaTokens.VideoOverlay.GlassBorder),
                            modifier = Modifier.fillMaxSize(),
                        ) {}

                        // Top-right Quick Camera Rotate & Rear Torch buttons on patient PiP
                        if (uiState.isVideoEnabled) {
                            Row(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(AutamedicaTokens.Spacing.Xxs),
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                if (!uiState.isFrontCamera) {
                                    IconButton(
                                        onClick = viewModel::toggleTorch,
                                        modifier = Modifier
                                            .size(26.dp)
                                            .clip(CircleShape)
                                            .background(if (uiState.isTorchEnabled) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.VideoOverlay.ScrimStrong),
                                    ) {
                                        Icon(
                                            imageVector = if (uiState.isTorchEnabled) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff,
                                            contentDescription = stringResource(R.string.ui_video_torch_cd),
                                            tint = AutamedicaTokens.VideoOverlay.OnScrim,
                                            modifier = Modifier.size(14.dp),
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = viewModel::switchCamera,
                                    modifier = Modifier
                                        .size(26.dp)
                                        .clip(CircleShape)
                                        .background(AutamedicaTokens.VideoOverlay.ScrimStrong),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Refresh,
                                        contentDescription = stringResource(R.string.videocall_switch_camera),
                                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                                        modifier = Modifier.size(14.dp),
                                    )
                                }
                            }
                        }

                        // Bottom-left "TÚ" Pill
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = AutamedicaTokens.VideoOverlay.ScrimStrong,
                            modifier = Modifier
                                .align(Alignment.BottomStart)
                                .padding(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Text(
                                text = if (uiState.cameraZoomRatio > 1.05f) {
                                    "${stringResource(R.string.video_self_label)} ${String.format("%.1fx", uiState.cameraZoomRatio)}"
                                } else {
                                    stringResource(R.string.video_self_label)
                                },
                                color = AutamedicaTokens.VideoOverlay.OnScrim,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                            )
                        }
                    }
                }

                // Chat panel (patient view)
                AnimatedVisibility(
                    visible = !uiState.isDoctor && uiState.isChatOpen,
                    enter = fadeIn() + slideInVertically { it },
                    exit = fadeOut() + slideOutVertically { it },
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .fillMaxWidth()
                        .fillMaxHeight(0.45f)
                        .navigationBarsPadding()
                        .padding(bottom = 80.dp),
                ) {
                    ChatPanel(
                        messages = uiState.chatMessages,
                        currentUserId = viewModel.currentUserId,
                        chatReady = uiState.chatReady,
                        onSendMessage = viewModel::sendMessage,
                    )
                }

                if (uiState.isDoctor) {
                    // 1. Collapsed clinical guide pill when emitting/documenting (#1258)
                    val guideComplaint = uiState.clinicalGuidance.chiefComplaint?.takeIf { it.isNotBlank() }
                        ?: uiState.chiefComplaintPeek?.takeIf { it.isNotBlank() }
                        ?: stringResource(R.string.videocall_guide_default_complaint)
                    DoctorGuideCollapsedPill(
                        visible = uiState.clinicalCameraState.isGuideCollapsedToPill,
                        chiefComplaint = guideComplaint,
                        primaryAlert = uiState.safetyAlertLabel,
                        onExpandGuide = { viewModel.openClinicalRailTool(DoctorClinicalRailTool.GUIDE) },
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .statusBarsPadding()
                            .padding(top = 56.dp, start = AutamedicaTokens.Spacing.Md, end = 76.dp),
                    )

                    // 2. Right-side vertical clinical camera rail (5 minimalist circular icons, zero text)
                    DoctorClinicalVerticalRail(
                        cameraState = uiState.clinicalCameraState,
                        hasSafetyAlerts = uiState.safetyAlertCount > 0 || uiState.clinicalGuidance.redFlags.isNotEmpty(),
                        onSelectTool = viewModel::selectClinicalRailTool,
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .padding(end = AutamedicaTokens.Spacing.Sm),
                    )

                    // 3. Floating frosted-glass panel (strictly 1 clinical function at a time, <= 46% height)
                    DoctorClinicalGlassPanelHost(
                        cameraState = uiState.clinicalCameraState,
                        guidance = uiState.clinicalGuidance,
                        clinicalContext = uiState.patientClinicalContext,
                        patientName = uiState.patientName,
                        chiefComplaint = uiState.chiefComplaintPeek,
                        patientQuickFacts = uiState.patientQuickFacts,
                        countryCode = uiState.doctorCountryCode,
                        patientCareCountryCode = uiState.patientCareCountryCode,
                        patientLinked = uiState.patientId.isNotBlank(),
                        canIssueDocuments = uiState.canIssueDocuments,
                        canIssuePrescription = uiState.canIssuePrescription,
                        memedEncounterAvailable = viewModel.hasMemedEncounter,
                        isSubmittingPrescription = uiState.isIssuingPrescription,
                        isSubmittingCertificate = uiState.isIssuingCertificate,
                        isSubmittingOrder = uiState.isIssuingMedicalOrder,
                        isOpeningMemed = uiState.isOpeningMemed,
                        isVerifyingMemedPrescription = uiState.isVerifyingMemedPrescription,
                        memedLaunchError = uiState.memedLaunchError,
                        memedLaunchNotice = uiState.memedLaunchNotice,
                        consultationNotes = uiState.consultationNotes,
                        isSavingNotes = uiState.isSavingNotes,
                        notesSaved = uiState.notesSaved,
                        onNotesChange = viewModel::updateConsultationNotes,
                        onSaveNotes = viewModel::saveConsultationNotes,
                        onOpenFullSoap = if (!isPreviewRoute) {
                            {
                                viewModel.closeClinicalRailTool()
                                viewModel.openSoapEvolution()
                            }
                        } else null,
                        onClosePanel = viewModel::closeClinicalRailTool,
                        onSwitchTool = viewModel::openClinicalRailTool,
                        onSelectFichaSubTab = viewModel::selectFichaSoapSubTab,
                        onUpdatePrescriptionDraft = viewModel::updatePrescriptionDraft,
                        onAddPrescriptionDraftItem = viewModel::addPrescriptionDraftItem,
                        onRemovePrescriptionDraftItem = viewModel::removePrescriptionDraftItem,
                        onIssuePrescription = { items, diagnosis, onResult ->
                            viewModel.issueInCallPrescriptionItems(
                                draftItems = items,
                                diagnosis = diagnosis,
                                validationMessage = inCallPrescriptionValidation,
                                fallbackErrorMessage = inCallPrescriptionFallback,
                                patientMissingMessage = inCallPatientMissing,
                                nativeIssuerUnavailableMessage = inCallPrescriptionIssuerUnavailable,
                                defaultDosage = inCallDefaultDosage,
                                defaultFrequency = inCallDefaultFrequency,
                                defaultDuration = inCallDefaultDuration,
                                defaultInstructions = inCallDefaultInstructions,
                                prescriptionNotes = inCallPrescriptionNotes,
                                onResult = onResult,
                            )
                        },
                        onOpenMemed = if (uiState.doctorCountryCode == "BR" && !isPreviewRoute) {
                            viewModel::openMemedForBrazil
                        } else null,
                        onUpdateCertificateDraft = viewModel::updateCertificateDraft,
                        onIssueCertificate = { type, days, diag, hideDiagnosis, onResult ->
                            viewModel.issueInCallCertificate(
                                type = type,
                                daysOfRest = days,
                                diagnosis = diag,
                                hideDiagnosis = hideDiagnosis,
                                invalidDaysMessage = inCallCertificateInvalidDays,
                                diagnosisRequiredMessage = inCallCertificateDiagnosisRequired,
                                draftObservations = inCallCertificateDraftObservations,
                                fallbackErrorMessage = inCallCertificateFallback,
                                patientMissingMessage = inCallCertificatePatientMissing,
                                onResult = onResult,
                            )
                        },
                        onUpdateOrderDraft = viewModel::updateOrderDraft,
                        onAddOrderPractice = viewModel::addOrderPractice,
                        onRemoveOrderPractice = viewModel::removeOrderPractice,
                        onIssueOrder = { studyType, practices, diagnosis, notes, onResult ->
                            viewModel.issueInCallMedicalOrder(
                                studyType = studyType,
                                practices = practices,
                                diagnosis = diagnosis,
                                notes = notes,
                                validationMessage = inCallOrderValidation,
                                fallbackErrorMessage = inCallOrderFallback,
                                patientMissingMessage = inCallPatientMissing,
                                onResult = onResult,
                            )
                        },
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .navigationBarsPadding()
                            .padding(start = AutamedicaTokens.Spacing.Sm, end = 74.dp, bottom = 92.dp),
                    )

                    // 4. Minimal media overlay: sole foreground red hangup + single collapsible secondary media pill
                    DoctorCameraMediaBar(
                        isAudioEnabled = uiState.isAudioEnabled,
                        isFrontCamera = uiState.isFrontCamera,
                        isTorchEnabled = uiState.isTorchEnabled,
                        isMediaTrayExpanded = uiState.clinicalCameraState.isMediaTrayExpanded,
                        onToggleMediaTray = viewModel::toggleClinicalMediaTray,
                        onToggleAudio = viewModel::toggleAudio,
                        onSwitchCamera = viewModel::switchCamera,
                        onToggleTorch = viewModel::toggleTorch,
                        onEndCall = { viewModel.handleCallEnd(onCallEnd) },
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding(),
                    )
                } else {
                    // Patient dock: media + chat
                    AnimatedVisibility(
                        visible = uiState.showControls,
                        enter = fadeIn() + slideInVertically { it },
                        exit = fadeOut() + slideOutVertically { it },
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding(),
                    ) {
                        CallControlsBar(
                            isAudioEnabled = uiState.isAudioEnabled,
                            isVideoEnabled = uiState.isVideoEnabled,
                            onToggleAudio = viewModel::toggleAudio,
                            onToggleVideo = viewModel::toggleVideo,
                            onEndCall = { viewModel.handleCallEnd(onCallEnd) },
                            isDoctor = false,
                            isFichaOpen = false,
                            hasSafetyAlerts = false,
                            onOpenFicha = null,
                            isOverflowOpen = false,
                            overflowBadgeCount = 0,
                            onOpenOverflow = null,
                            isSpeakerOn = uiState.isSpeakerOn,
                            isChatOpen = uiState.isChatOpen,
                            unreadMessages = uiState.unreadChatMessages,
                            onToggleSpeaker = viewModel::toggleSpeaker,
                            onToggleChat = viewModel::toggleChat,
                        )
                    }
                }
            }
        }
    }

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
