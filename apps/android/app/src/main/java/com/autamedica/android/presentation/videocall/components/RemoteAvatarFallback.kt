package com.autamedica.android.presentation.videocall.components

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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

/**
 * Sober, compact neutral fallback when remote patient/doctor video is unavailable,
 * connecting, reconnecting, or failed. Zero navy, zero decorative gradients, and zero
 * oversized doll avatar.
 */
@Composable
fun RemoteAvatarFallback(
    name: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    isCameraOff: Boolean = false,
    isReconnecting: Boolean = false,
    isConnecting: Boolean = false,
    isFailed: Boolean = false,
    onRetryConnection: (() -> Unit)? = null,
    onEndCall: (() -> Unit)? = null,
) {
    val reducedMotion = LocalReducedMotion.current
    val initials = rememberInitials(name)
    val pulseAlpha = if (reducedMotion) {
        1f
    } else {
        val infiniteTransition = rememberInfiniteTransition(label = "pulse_avatar")
        val animated by infiniteTransition.animateFloat(
            initialValue = 0.45f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(1400, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "avatarPulse",
        )
        animated
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.VideoOverlay.Backdrop),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xl),
        ) {
            // Compact neutral avatar circle (72dp, sober and clinical)
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.size(72.dp),
            ) {
                Surface(
                    shape = CircleShape,
                    color = AutamedicaTokens.VideoOverlay.GlassCard,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.VideoOverlay.GlassBorder,
                    ),
                    shadowElevation = AutamedicaTokens.Elevation.None,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        if (isReconnecting || isConnecting) {
                            AuSpinner(
                                size = 28.dp,
                                color = AutamedicaTokens.Colors.BrandCeleste,
                                strokeWidth = 2.5.dp,
                            )
                        } else if (initials.isNotBlank() && initials != "?") {
                            Text(
                                text = initials,
                                color = AutamedicaTokens.VideoOverlay.OnScrim,
                                style = AutamedicaTokens.Typography.Title,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Person,
                                contentDescription = null,
                                tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                modifier = Modifier.size(32.dp),
                            )
                        }
                    }
                }

                if (isCameraOff) {
                    Surface(
                        shape = CircleShape,
                        color = AutamedicaTokens.VideoOverlay.GlassPanel,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.VideoOverlay.GlassBorder,
                        ),
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .size(26.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.VideocamOff,
                                contentDescription = stringResource(R.string.videocall_camera_turned_off),
                                tint = AutamedicaTokens.VideoOverlay.AlertText,
                                modifier = Modifier.size(14.dp),
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Text(
                text = name.ifBlank { stringResource(R.string.videocall_doctor_fallback) },
                color = AutamedicaTokens.VideoOverlay.OnScrim,
                style = AutamedicaTokens.Typography.Section,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.VideoOverlay.GlassPanel,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    if (isFailed) AutamedicaTokens.VideoOverlay.AlertBorder else AutamedicaTokens.VideoOverlay.GlassBorder,
                ),
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    if (isReconnecting || isConnecting) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(
                                    AutamedicaTokens.Colors.BrandCeleste.copy(alpha = pulseAlpha),
                                ),
                        )
                    }
                    Text(
                        text = subtitle,
                        color = if (isFailed) {
                            AutamedicaTokens.VideoOverlay.AlertText
                        } else {
                            AutamedicaTokens.VideoOverlay.OnScrimMuted
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        textAlign = TextAlign.Center,
                    )
                }
            }

            if (isFailed && onRetryConnection != null) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                OutlinedButton(
                    onClick = onRetryConnection,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.BrandCeleste,
                    ),
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = null,
                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.videocall_retry_action),
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                }
            }

            if (onEndCall != null) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                Button(
                    onClick = onEndCall,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.Danger,
                        contentColor = AutamedicaTokens.Colors.OnDanger,
                    ),
                    shape = AutamedicaTokens.Shapes.Pill,
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CallEnd,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(
                            if (isFailed) R.string.videocall_finish_consultation else R.string.videocall_leave_call,
                        ),
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                }
            }
        }
    }
}

private fun rememberInitials(name: String?): String {
    if (name.isNullOrBlank()) return "?"
    val parts = name.trim().split("\\s+".toRegex()).filter { it.isNotBlank() }
    if (parts.isEmpty()) return "?"
    val cleanParts = if (parts.first().equals("Dr.", ignoreCase = true) || parts.first().equals("Dra.", ignoreCase = true)) {
        if (parts.size >= 2) parts.drop(1) else parts
    } else {
        parts
    }
    return if (cleanParts.size == 1) {
        cleanParts[0].take(2).uppercase()
    } else {
        "${cleanParts.first().first()}${cleanParts.last().first()}".uppercase()
    }
}
