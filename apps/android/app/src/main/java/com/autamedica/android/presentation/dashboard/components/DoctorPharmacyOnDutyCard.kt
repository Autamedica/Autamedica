package com.autamedica.android.presentation.dashboard.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Sensors
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorOnDutyPharmacyState
import com.autamedica.android.domain.model.PharmacyConsultationRequest
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Master On-Duty Control Card for Doctors (Uber Driver Cockpit).
 * Features:
 * - Cyan/Emerald live pulse micro-animation when online
 * - Immediate tactile haptic feedback on switch toggle
 * - Presence telemetry pill: "Conectado a guardia médica • Heartbeat activo cada 30s"
 * - High-contrast Obsidian Slate theme with Zero-Yellow Gate compliance
 */
@Composable
fun DoctorPharmacyOnDutyCard(
    state: DoctorOnDutyPharmacyState,
    onToggleDuty: (Boolean) -> Unit,
    onClaimRequest: (String) -> Unit,
    modifier: Modifier = Modifier,
    claimingRequestId: String? = null,
) {
    val hapticFeedback = LocalHapticFeedback.current

    // Micro-animación de pulso brillante (glow cyan) cuando la guardia está activa
    val infiniteTransition = rememberInfiniteTransition(label = "dutyHeroPulse")
    val pulseGlowAlpha by infiniteTransition.animateFloat(
        initialValue = 0.35f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1100, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "dutyGlowAlpha",
    )

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .shadow(
                elevation = if (state.isOnDuty) AutamedicaTokens.Elevation.Card else AutamedicaTokens.Elevation.Subtle,
                shape = AutamedicaTokens.Shapes.SheetTop,
                spotColor = if (state.isOnDuty) AutamedicaTokens.Colors.RxVivid.copy(alpha = 0.25f) else Color.Transparent,
            ),
        shape = AutamedicaTokens.Shapes.SheetTop,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (state.isOnDuty) 1.5.dp else 1.dp,
            color = if (state.isOnDuty) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Lg)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Surface(
                        modifier = Modifier.size(48.dp),
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(
                            width = 1.dp,
                            color = if (state.isOnDuty) AutamedicaTokens.Colors.RxVivid else AutamedicaTokens.Colors.Border
                        ),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Image(
                                painter = painterResource(id = R.drawable.logo_autamedica),
                                contentDescription = "AutaMedica",
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(AutamedicaTokens.Shapes.Tag),
                                contentScale = ContentScale.Fit
                            )
                        }
                    }

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = "AutaMedica",
                                style = AutamedicaTokens.Typography.Caption.copy(
                                    fontWeight = FontWeight.Black,
                                    color = AutamedicaTokens.Colors.RxText,
                                    letterSpacing = 0.6.sp
                                )
                            )
                            Text(
                                text = " • " + stringResource(R.string.pharmacy_on_demand_network_badge),
                                style = AutamedicaTokens.Typography.Caption.copy(
                                    color = AutamedicaTokens.Colors.TextMuted,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = stringResource(R.string.pharmacy_on_demand_title),
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                    letterSpacing = (-0.3).sp,
                                    color = AutamedicaTokens.Colors.TextPrimary
                                )
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Box(
                                modifier = Modifier
                                    .size(9.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (state.isOnDuty) AutamedicaTokens.Colors.Success.copy(alpha = pulseGlowAlpha)
                                        else AutamedicaTokens.Colors.BorderStrong
                                    )
                            )
                        }

                        Text(
                            text = if (state.isOnDuty) {
                                stringResource(R.string.pharmacy_on_demand_status_active)
                            } else {
                                stringResource(R.string.pharmacy_on_demand_status_inactive)
                            },
                            style = AutamedicaTokens.Typography.Caption.copy(
                                color = if (state.isOnDuty) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.TextSecondary,
                                fontWeight = FontWeight.SemiBold,
                            )
                        )
                    }
                }

                Switch(
                    checked = state.isOnDuty,
                    onCheckedChange = { isChecked ->
                        hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                        onToggleDuty(isChecked)
                    },
                    enabled = !state.isLoading,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = AutamedicaTokens.Colors.Success,
                        uncheckedThumbColor = Color.White,
                        uncheckedTrackColor = AutamedicaTokens.Colors.BorderStrong,
                        checkedBorderColor = Color.Transparent,
                        uncheckedBorderColor = Color.Transparent,
                    )
                )
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = if (state.isOnDuty) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(
                    1.dp,
                    if (state.isOnDuty) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Sensors,
                        contentDescription = null,
                        tint = if (state.isOnDuty) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = if (state.isOnDuty) {
                            stringResource(R.string.doctor_pharmacy_duty_connected)
                        } else {
                            stringResource(R.string.doctor_pharmacy_duty_paused)
                        },
                        style = AutamedicaTokens.Typography.Caption.copy(
                            fontWeight = if (state.isOnDuty) FontWeight.Bold else FontWeight.Medium,
                            color = if (state.isOnDuty) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            AnimatedVisibility(
                visible = state.isOnDuty,
                enter = fadeIn(),
                exit = fadeOut()
            ) {
                Column(modifier = Modifier.padding(top = AutamedicaTokens.Spacing.Md)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(AutamedicaTokens.Shapes.Card)
                            .background(
                                if (state.waitingQueueCount > 0) AutamedicaTokens.Colors.RxSurface
                                else AutamedicaTokens.Colors.SurfaceMuted
                            )
                            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Rounded.FlashOn,
                                contentDescription = null,
                                tint = if (state.waitingQueueCount > 0) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = if (state.waitingQueueCount > 0) {
                                    stringResource(R.string.pharmacy_on_demand_pending_badge, state.waitingQueueCount)
                                } else {
                                    stringResource(R.string.pharmacy_on_demand_no_pending)
                                },
                                style = MaterialTheme.typography.labelMedium.copy(
                                    fontWeight = if (state.waitingQueueCount > 0) FontWeight.ExtraBold else FontWeight.Normal,
                                    color = if (state.waitingQueueCount > 0) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary
                                )
                            )
                        }
                    }

                    if (state.pendingRequests.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                            state.pendingRequests.forEach { request ->
                                PharmacyRequestItem(
                                    request = request,
                                    isClaiming = claimingRequestId == request.id,
                                    onClaim = {
                                        hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                                        onClaimRequest(request.id)
                                    }
                                )
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .background(AutamedicaTokens.Colors.SurfaceSubtle)
                    .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center
            ) {
                Icon(
                    imageVector = Icons.Outlined.VerifiedUser,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(13.dp)
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.pharmacy_on_demand_compliance_footer),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
        }
    }
}

@Composable
private fun PharmacyRequestItem(
    request: PharmacyConsultationRequest,
    isClaiming: Boolean,
    onClaim: () -> Unit,
) {
    val hapticFeedback = LocalHapticFeedback.current

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border)
    ) {
        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = request.patientName,
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${stringResource(R.string.pharmacy_on_demand_dni_label)} ${request.patientDni} • ${request.pharmacyName}",
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }

                if (request.minutesWaiting > 0) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = if (request.minutesWaiting > 5) AutamedicaTokens.Colors.DangerSurface else AutamedicaTokens.Colors.SurfaceMuted,
                    ) {
                        Text(
                            text = "${request.minutesWaiting} min",
                            style = AutamedicaTokens.Typography.Caption.copy(
                                color = if (request.minutesWaiting > 5) AutamedicaTokens.Colors.DangerText else AutamedicaTokens.Colors.TextSecondary,
                                fontWeight = FontWeight.Bold
                            ),
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            Text(
                text = "${stringResource(R.string.pharmacy_on_demand_reason_label)} ${request.reason}",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            Button(
                onClick = {
                    hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                    onClaim()
                },
                enabled = !isClaiming,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(AutamedicaTokens.Sizing.ButtonHeight),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.Success,
                    contentColor = AutamedicaTokens.Colors.OnSuccess,
                )
            ) {
                if (isClaiming) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
                        strokeWidth = 2.dp,
                        color = Color.White
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.pharmacy_on_demand_claiming),
                        style = MaterialTheme.typography.labelMedium
                    )
                } else {
                    Icon(
                        imageVector = Icons.Rounded.Videocam,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.pharmacy_on_demand_claim_btn),
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.ExtraBold)
                    )
                }
            }
        }
    }
}
