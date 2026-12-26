package com.autamedica.android.presentation.consultation

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.payments.AutamedicaBricksPaymentSheet
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConsultationHubScreen(
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToBookAppointment: () -> Unit = {},
    onNavigateToPharmacyIntake: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: ConsultationHubViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current

    LaunchedEffect(uiState.checkoutUrlToLaunch) {
        val url = uiState.checkoutUrlToLaunch ?: return@LaunchedEffect
        runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
        viewModel.clearCheckoutUrl()
    }

    uiState.activeBricksPayment?.let { bricksSession ->
        AutamedicaBricksPaymentSheet(
            session = bricksSession,
            onSubmitTokenizedPayment = viewModel::submitBricksPayment,
            onFallbackCheckoutPro = viewModel::fallbackToCheckoutProFromBricks,
            onDismiss = viewModel::dismissBricksPayment,
        )
    }

    PullToRefreshBox(
        isRefreshing = uiState.isRefreshing,
        onRefresh = viewModel::refresh,
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background),
    ) {
        AuStateTransition(
            targetState = uiState.isLoading,
            label = "ConsultationHubStateTransition",
            modifier = Modifier.fillMaxSize(),
        ) { isLoading ->
            if (isLoading) {
                AuLoadingState(modifier = Modifier.fillMaxSize())
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                ) {
                    // 1. Payment confirmation banner
                    uiState.paymentMessage?.let { msg ->
                        item {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Dialog,
                                color = AutamedicaTokens.Colors.RxSurface,
                                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.CheckCircle,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.RxText,
                                        modifier = Modifier.size(20.dp),
                                    )
                                    Text(
                                        text = when {
                                            msg.startsWith("Pago confirmado") -> stringResource(R.string.market_payment_confirmed)
                                            msg.startsWith("Completá") -> stringResource(R.string.consult_pending_payment_subtitle)
                                            else -> stringResource(R.string.market_payment_error)
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        modifier = Modifier.weight(1f),
                                    )
                                    TextButton(onClick = viewModel::clearPaymentMessage) {
                                        Text(
                                            text = stringResource(R.string.consultation_ok),
                                            color = AutamedicaTokens.Colors.RxText,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // 2. Active telemedicine room (top priority when confirmed & ready)
                    uiState.activeTelemedicineAppointment?.let { activeApt ->
                        item {
                            ActiveTelemedicineCard(
                                appointment = activeApt,
                                onEnterVideoCall = { onNavigateToVideoCall(activeApt.id) },
                            )
                        }
                    }

                    // 3. Pending payment banner (fail-closed payment gate)
                    uiState.pendingPaymentAppointment?.let { pendingApt ->
                        item {
                            PendingPaymentBanner(
                                appointment = pendingApt,
                                isPaying = uiState.payingAppointmentId == pendingApt.id,
                                onPayNow = { viewModel.payAppointment(pendingApt) },
                            )
                        }
                    }

                    // 4. Primary Hero: Live Doctor Availability Radar + Immediate Care CTA (AutaMedica Blue)
                    item {
                        DoctorRadarActionCard(
                            availableDoctorsCount = uiState.availableDoctors.size,
                            isLoading = uiState.isEmergencyQueueLoading,
                            onStartConsultation = onNavigateToPharmacyIntake,
                        )
                    }

                    // 5. Balanced Secondary Card: Schedule Consultation (switches to Mis turnos)
                    item {
                        ScheduleConsultationCard(
                            onScheduleClick = onNavigateToBookAppointment,
                        )
                    }

                    item {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                    }
                }
            }
        }
    }
}

@Composable
private fun DoctorRadarActionCard(
    availableDoctorsCount: Int,
    isLoading: Boolean,
    onStartConsultation: () -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    val outerScale: Float
    val outerAlpha: Float
    val innerScale: Float
    if (reducedMotion) {
        outerScale = 1f
        outerAlpha = 0.16f
        innerScale = 1f
    } else {
        val infiniteTransition = rememberInfiniteTransition(label = "doctor_radar")
        outerScale = infiniteTransition.animateFloat(
            initialValue = 0.86f,
            targetValue = 1.24f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1900, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "outer_scale",
        ).value
        outerAlpha = infiniteTransition.animateFloat(
            initialValue = 0.34f,
            targetValue = 0.0f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1900, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "outer_alpha",
        ).value
        innerScale = infiniteTransition.animateFloat(
            initialValue = 0.92f,
            targetValue = 1.12f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1900, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "inner_scale",
        ).value
    }

    val hasDoctorsOnline = availableDoctorsCount > 0

    Surface(
        shape = AutamedicaTokens.Shapes.SheetTop,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Lg),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Animated AutaMedica Sky Radar Emblem
            Box(
                modifier = Modifier.size(124.dp),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(116.dp)
                        .scale(outerScale)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.RxVivid.copy(alpha = outerAlpha)),
                )
                Box(
                    modifier = Modifier
                        .size(88.dp)
                        .scale(innerScale)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.RxSurface),
                )
                Box(
                    modifier = Modifier
                        .size(62.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.SkyAction),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Videocam,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(28.dp),
                    )
                }
            }

            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.Colors.RxSurface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(if (hasDoctorsOnline) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.RxVivid),
                    )
                    Text(
                        text = when {
                            availableDoctorsCount == 1 -> stringResource(R.string.consult_radar_doctors_one)
                            availableDoctorsCount > 1 -> stringResource(R.string.consult_radar_doctors_many, availableDoctorsCount)
                            else -> stringResource(R.string.consult_radar_checking)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.RxText,
                        maxLines = 2,
                    )
                }
            }

            // Clear street-readable copy
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Text(
                    text = stringResource(R.string.consult_radar_title),
                    style = MaterialTheme.typography.headlineSmall,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = stringResource(R.string.consult_radar_subtitle),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    textAlign = TextAlign.Center,
                    lineHeight = MaterialTheme.typography.bodyMedium.lineHeight,
                )
            }

            // Primary AutaMedica Sky CTA (56dp thumb target)
            Button(
                onClick = onStartConsultation,
                enabled = !isLoading,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp),
                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Md),
            ) {
                if (isLoading) {
                    AuSpinner(
                        color = AutamedicaTokens.Colors.OnBrandCeleste,
                        strokeWidth = 2.dp,
                        size = 18.dp,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.consultation_emergency_connecting),
                        fontWeight = FontWeight.Bold,
                    )
                } else {
                    Text(
                        text = stringResource(R.string.consult_radar_cta),
                        style = MaterialTheme.typography.labelLarge,
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun ScheduleConsultationCard(
    onScheduleClick: () -> Unit,
) {
    AuCard(
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        borderColor = AutamedicaTokens.Colors.SuccessBorder,
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.CertificateVivid),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CalendarMonth,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.consult_schedule_card_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(R.string.consult_schedule_card_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            AuButton(
                text = stringResource(R.string.consult_schedule_card_cta),
                onClick = onScheduleClick,
                variant = AuButtonVariant.SECONDARY,
                leadingIcon = Icons.Outlined.CalendarMonth,
                shape = AutamedicaTokens.Shapes.Pill,
                borderColorOverride = AutamedicaTokens.Colors.SuccessBorder,
                contentColorOverride = AutamedicaTokens.Colors.CertificateText,
                maxLines = 2,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun ActiveTelemedicineCard(
    appointment: Appointment,
    onEnterVideoCall: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.RxSurface,
        border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxVivid),
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.RxVivid),
                    )
                    Text(
                        text = stringResource(R.string.consult_active_room_badge),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.RxText,
                    )
                }
            }

            Text(
                text = appointment.doctorName?.takeIf { it.isNotBlank() }
                    ?: stringResource(R.string.consult_active_room_default_doctor),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )

            Button(
                onClick = onEnterVideoCall,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 50.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Videocam,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.consult_active_room_cta),
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun PendingPaymentBanner(
    appointment: Appointment,
    isPaying: Boolean,
    onPayNow: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxVivid),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.RxSurface),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CreditCard,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.consult_pending_payment_title),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = appointment.doctorName?.takeIf { it.isNotBlank() }
                            ?: stringResource(R.string.consult_pending_payment_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            Button(
                onClick = onPayNow,
                enabled = !isPaying,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                if (isPaying) {
                    AuSpinner(
                        color = Color.White,
                        strokeWidth = 2.dp,
                        size = 18.dp,
                    )
                } else {
                    Text(
                        text = stringResource(R.string.consult_pending_payment_cta),
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}
