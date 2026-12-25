package com.autamedica.android.presentation.ondemand

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import com.autamedica.android.R
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.dispatchTierLabel
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuStatusPill
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorOnDemandScreen(
    onBack: () -> Unit,
    onNavigateToCall: (roomId: String) -> Unit,
    modifier: Modifier = Modifier,
    viewModel: DoctorOnDemandViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val haptic = LocalHapticFeedback.current
    val reducedMotion = LocalReducedMotion.current

    // Feedback táctil instantáneo cuando entra una solicitud on-demand
    LaunchedEffect(uiState.searchingRequests.size) {
        if (uiState.searchingRequests.isNotEmpty()) {
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        }
    }

    LaunchedEffect(viewModel.navigateToCall) {
        viewModel.navigateToCall.collect { claim ->
            if (claim != null && !claim.cloudflareRoomId.isNullOrBlank()) {
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                onNavigateToCall(claim.cloudflareRoomId)
                viewModel.consumeNavigateToCall()
            }
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = stringResource(R.string.ui_ondemand_title),
                            style = MaterialTheme.typography.titleLarge,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.5).sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = stringResource(R.string.ui_ondemand_subtitle),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = stringResource(R.string.ui_ondemand_back),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = AutamedicaTokens.Colors.Background,
                ),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = AutamedicaTokens.Spacing.Md),
        ) {
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))

            AuStateTransition(
                targetState = uiState.isLoading,
                label = "DoctorOnDemandStateTransition",
                modifier = Modifier.fillMaxSize(),
            ) { isLoading ->
                if (isLoading) {
                    AuLoadingState(
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Column(modifier = Modifier.fillMaxSize()) {
                        DutyToggleCard(
                            isOnDuty = uiState.isOnDuty,
                            isLoading = uiState.isDutyLoading,
                            guardApproved = uiState.guardApproved,
                            onToggle = {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                viewModel.toggleDuty()
                            },
                        )

                        uiState.error?.let { error ->
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                            AuErrorState(message = error)
                        }

                        if (!uiState.activeRoomId.isNullOrBlank() && !uiState.activeRequestId.isNullOrBlank()) {
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                            Button(
                                onClick = viewModel::retryAcceptedCall,
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(AutamedicaTokens.Sizing.ButtonHeight),
                            ) {
                                Text(
                                    text = stringResource(R.string.ui_ondemand_retry_call),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = stringResource(R.string.ui_ondemand_offers),
                                style = MaterialTheme.typography.titleSmall,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                fontWeight = FontWeight.Bold,
                            )
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = if (uiState.searchingRequests.isNotEmpty()) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.SurfaceMuted,
                            ) {
                                Text(
                                    text = uiState.searchingRequests.size.toString(),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = if (uiState.searchingRequests.isNotEmpty()) AutamedicaTokens.Colors.OnSuccess else AutamedicaTokens.Colors.TextMuted,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 3.dp),
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                        if (uiState.searchingRequests.isEmpty() || !uiState.isOnDuty) {
                            if (uiState.isOnDuty) {
                                DoctorOnDutyRadar()
                            } else {
                                EmptyQueueCard(
                                    isOnDuty = false,
                                    onActivate = {
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        viewModel.toggleDuty()
                                    },
                                )
                            }
                        } else {
                            LazyColumn(
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                                contentPadding = PaddingValues(bottom = AutamedicaTokens.Spacing.Lg),
                            ) {
                                items(
                                    items = uiState.searchingRequests,
                                    key = { it.id },
                                ) { request ->
                                    Box(
                                        modifier = Modifier.animateItem(
                                            fadeInSpec = AutamedicaMotion.listFadeInSpec(reducedMotion),
                                            placementSpec = AutamedicaMotion.listPlacementSpec(reducedMotion),
                                            fadeOutSpec = AutamedicaMotion.listFadeOutSpec(reducedMotion),
                                        ),
                                    ) {
                                        IncomingDispatchOfferCard(
                                            request = request,
                                            isClaiming = uiState.claimingId == request.id,
                                            onAccept = {
                                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                viewModel.accept(request)
                                            },
                                            onDecline = {
                                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                viewModel.dismiss(request)
                                            },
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

@Composable
private fun DutyToggleCard(
    isOnDuty: Boolean,
    isLoading: Boolean,
    guardApproved: Boolean?,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = if (isOnDuty) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (isOnDuty) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Surface(
                modifier = Modifier.size(44.dp),
                shape = CircleShape,
                color = if (isOnDuty) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.SurfaceMuted,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    if (isOnDuty) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.Border,
                ),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    if (isLoading) {
                        CircularProgressIndicator(
                            color = if (isOnDuty) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.TextMuted,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(20.dp),
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .size(12.dp)
                                .clip(CircleShape)
                                .background(if (isOnDuty) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.BorderStrong),
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = when {
                        guardApproved != true -> stringResource(R.string.ui_ondemand_duty_pending_title)
                        isOnDuty -> stringResource(R.string.ui_ondemand_duty_active_title)
                        else -> stringResource(R.string.ui_ondemand_duty_paused_title)
                    },
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = when {
                        guardApproved != true -> stringResource(R.string.ui_ondemand_duty_pending_subtitle)
                        isOnDuty -> stringResource(R.string.ui_ondemand_duty_active_subtitle)
                        else -> stringResource(R.string.ui_ondemand_duty_paused_subtitle)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            Button(
                onClick = onToggle,
                enabled = !isLoading && (guardApproved == true || isOnDuty),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isOnDuty) AutamedicaTokens.Colors.Danger else AutamedicaTokens.Colors.SkyAction,
                    contentColor = Color.White,
                ),
                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            ) {
                Text(
                    text = when {
                        isOnDuty -> stringResource(R.string.ui_ondemand_action_pause)
                        guardApproved != true -> stringResource(R.string.ui_ondemand_action_pending)
                        else -> stringResource(R.string.ui_ondemand_action_activate)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun IncomingDispatchOfferCard(
    request: PharmacyDispatchRequest,
    isClaiming: Boolean,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // Countdown uses server-issued offer expiration rather than 30 fictional
    // seconds starting when Compose renders the card.
    val expiresAt = remember(request.offerId, request.offerExpiresAt) {
        runCatching {
            java.time.OffsetDateTime.parse(requireNotNull(request.offerExpiresAt)).toInstant()
        }.getOrNull()
    }
    var secondsLeft by remember(request.offerId, request.offerExpiresAt) { mutableIntStateOf(0) }

    LaunchedEffect(request.offerId, request.offerExpiresAt) {
        while (true) {
            secondsLeft = expiresAt?.let {
                java.time.Duration.between(java.time.Instant.now(), it).seconds
                    .coerceIn(0L, 30L).toInt()
            } ?: 0
            if (secondsLeft == 0) break
            delay(1000)
        }
    }
    val initialSeconds = 30

    val progress by animateFloatAsState(
        targetValue = secondsLeft.toFloat() / initialSeconds.toFloat(),
        animationSpec = tween(durationMillis = 1000, easing = LinearEasing),
        label = "dispatchCountdownProgress",
    )

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxBorder),
        shadowElevation = AutamedicaTokens.Elevation.Modal,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(AutamedicaTokens.Colors.Success)
                        )
                        Text(
                            text = dispatchTierLabel(request.tierRequested).uppercase(),
                            style = AutamedicaTokens.Typography.Caption.copy(
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 0.5.sp,
                            ),
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.size(36.dp),
                    ) {
                        CircularProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxSize(),
                            color = if (secondsLeft <= 5) AutamedicaTokens.Colors.Danger else AutamedicaTokens.Colors.RxVivid,
                            trackColor = AutamedicaTokens.Colors.Border,
                            strokeWidth = 3.dp,
                            strokeCap = StrokeCap.Round,
                        )
                        Text(
                            text = "${secondsLeft}s",
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = if (secondsLeft <= 5) AutamedicaTokens.Colors.DangerText else AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                    Text(
                        text = relativeTime(request.createdAt),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            // Datos del Paciente y Motivo de Consulta
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    modifier = Modifier.size(46.dp),
                    shape = CircleShape,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = (request.patientName ?: "P").take(1).uppercase(),
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = request.patientName?.takeIf { it.isNotBlank() } ?: stringResource(R.string.ui_ondemand_patient_fallback),
                        style = MaterialTheme.typography.titleMedium,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    request.symptomSummary?.takeIf { it.isNotBlank() }?.let { summary ->
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = summary,
                            style = MaterialTheme.typography.bodyMedium,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            // Country jurisdiction badge
            AuStatusPill(
                label = stringResource(
                    R.string.ui_ondemand_offer_assigned,
                    when (request.careCountry) {
                        "BR" -> stringResource(R.string.ui_country_br)
                        "AR" -> stringResource(R.string.ui_country_ar)
                        else -> stringResource(R.string.ui_country_unknown)
                    },
                ),
                icon = Icons.Rounded.Check,
                containerColor = AutamedicaTokens.Colors.SuccessSurface,
                borderColor = AutamedicaTokens.Colors.SuccessBorder,
                contentColor = AutamedicaTokens.Colors.SuccessText,
                modifier = Modifier.fillMaxWidth(),
            )

            // Botones Ergonómicos de Alto Contraste (Aceptar / Rechazar)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                OutlinedButton(
                    onClick = onDecline,
                    enabled = !isClaiming && secondsLeft > 0,
                    modifier = Modifier
                        .weight(0.38f)
                        .height(52.dp),
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.DangerBorder),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = AutamedicaTokens.Colors.DangerText,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = stringResource(R.string.ui_ondemand_decline),
                        fontWeight = FontWeight.Bold,
                        style = AutamedicaTokens.Typography.Caption,
                    )
                }

                // Aceptar Consulta (Affirmative green)
                Button(
                    onClick = onAccept,
                    enabled = !isClaiming && secondsLeft > 0,
                    modifier = Modifier
                        .weight(0.62f)
                        .height(52.dp),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.Success,
                        contentColor = AutamedicaTokens.Colors.OnSuccess,
                    ),
                ) {
                    if (isClaiming) {
                        CircularProgressIndicator(
                            color = Color.White,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(20.dp),
                        )
                    } else {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Videocam,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(20.dp),
                            )
                            Text(
                                text = stringResource(R.string.ui_ondemand_accept),
                                fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.titleSmall,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DoctorOnDutyRadar(
    modifier: Modifier = Modifier,
) {
    val infiniteTransition = rememberInfiniteTransition(label = "doctorOnDutyRadar")

    val wave1 by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(2800, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "dutyWave1",
    )

    val wave2 by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(2800, delayMillis = 1400, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "dutyWave2",
    )

    val sweepAngle by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(5000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "dutySweepAngle",
    )

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
        shadowElevation = AutamedicaTokens.Elevation.Card,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Radar animado concéntrico
            Box(
                modifier = Modifier.size(160.dp),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val maxRadius = size.minDimension / 2f
                    val innerRadius = 28.dp.toPx()

                    // Anillos concéntricos
                    listOf(innerRadius + 14.dp.toPx(), innerRadius + 32.dp.toPx(), maxRadius - 2.dp.toPx()).forEach { r ->
                        drawCircle(
                            color = AutamedicaTokens.Colors.Success.copy(alpha = 0.15f),
                            radius = r,
                            center = center,
                            style = Stroke(1.dp.toPx()),
                        )
                    }

                    // Ondas expansivas
                    listOf(wave1, wave2).forEach { w ->
                        val r = innerRadius + w * (maxRadius - innerRadius)
                        val a = (1f - w) * 0.35f
                        drawCircle(
                            color = AutamedicaTokens.Colors.Success.copy(alpha = a),
                            radius = r,
                            center = center,
                            style = Stroke(1.5.dp.toPx()),
                        )
                    }

                    // Barrido
                    rotate(degrees = sweepAngle, pivot = center) {
                        val sweep = Brush.sweepGradient(
                            0.0f to Color.Transparent,
                            0.75f to Color.Transparent,
                            1.0f to AutamedicaTokens.Colors.Success.copy(alpha = 0.25f),
                            center = center,
                        )
                        drawCircle(brush = sweep, radius = maxRadius - 2.dp.toPx(), center = center)
                    }
                }

                // Centro del radar
                Surface(
                    shape = CircleShape,
                    color = AutamedicaTokens.Colors.SuccessSurface,
                    border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.Success),
                    modifier = Modifier.size(48.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Outlined.MedicalServices,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.SuccessText,
                            modifier = Modifier.size(24.dp),
                        )
                    }
                }
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.Success)
                    )
                    Text(
                        text = stringResource(R.string.ui_ondemand_active_title),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.SuccessText,
                        letterSpacing = 0.8.sp,
                    )
                }
                Text(
                    text = stringResource(R.string.ui_ondemand_active_subtitle),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = stringResource(R.string.ui_ondemand_active_body),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun EmptyQueueCard(
    isOnDuty: Boolean,
    onActivate: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    AuEmptyState(
        icon = Icons.Outlined.MedicalServices,
        title = if (isOnDuty) stringResource(R.string.ui_ondemand_empty_active) else stringResource(R.string.ui_ondemand_empty_paused),
        description = if (isOnDuty) stringResource(R.string.ui_ondemand_empty_active_hint) else stringResource(R.string.ui_ondemand_empty_paused_hint),
        actionLabel = if (!isOnDuty && onActivate != null) stringResource(R.string.ui_ondemand_activate) else null,
        onAction = onActivate,
        accentContainer = if (isOnDuty) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.RxSurface,
        accentTint = if (isOnDuty) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.RxText,
        modifier = modifier.padding(top = AutamedicaTokens.Spacing.Xs),
    )
}

@Composable
private fun relativeTime(iso: String): String {
    val instant = runCatching { java.time.OffsetDateTime.parse(iso) }.getOrNull() ?: return ""
    val seconds = java.time.Duration.between(instant, java.time.OffsetDateTime.now()).seconds
    return when {
        seconds < 60 -> stringResource(R.string.ui_ondemand_time_just_now)
        seconds < 3600 -> stringResource(R.string.ui_ondemand_time_minutes_ago, (seconds / 60).toInt())
        else -> stringResource(R.string.ui_ondemand_time_hours_ago, (seconds / 3600).toInt())
    }
}