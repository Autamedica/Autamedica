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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ConnectionState
import com.autamedica.android.domain.model.StreamQualityLevel
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

@Composable
fun CallTopBar(
    connectionState: ConnectionState,
    qualityLevel: StreamQualityLevel,
    durationSeconds: Long,
    participantLabel: String,
    modifier: Modifier = Modifier,
    isWaitingRoom: Boolean = false,
    safetyAlert: String? = null,
    /** En call del médico: identidad + seguridad + cronómetro clínico; barras solo si señal baja. */
    clinicalFirst: Boolean = false,
    onMinimize: (() -> Unit)? = null,
) {
    val reducedMotion = LocalReducedMotion.current
    val isConnected = connectionState == ConnectionState.CONNECTED && durationSeconds > 0 && !isWaitingRoom
    val pulseAlpha = if (reducedMotion || isConnected) {
        1f
    } else {
        val infiniteTransition = rememberInfiniteTransition(label = "topbar_pulse")
        val animated by infiniteTransition.animateFloat(
            initialValue = 0.45f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(1000, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "dotPulse",
        )
        animated
    }

    val hasSafety = !safetyAlert.isNullOrBlank()
    val showMediaChrome = !clinicalFirst
    val showPoorQualityOnly = clinicalFirst && qualityLevel == StreamQualityLevel.POOR

    val dotColor = when {
        hasSafety -> AutamedicaTokens.Colors.Danger
        connectionState == ConnectionState.FAILED -> AutamedicaTokens.Colors.Danger
        isConnected -> AutamedicaTokens.VideoOverlay.QualityGood
        else -> AutamedicaTokens.Colors.BrandCeleste
    }

    val connectionAnnouncement = when (connectionState) {
        ConnectionState.CONNECTED -> stringResource(R.string.videocall_connection_connected)
        ConnectionState.RECONNECTING -> stringResource(R.string.videocall_connection_reconnecting)
        ConnectionState.FAILED,
        ConnectionState.DISCONNECTED,
        ConnectionState.CLOSED,
        -> stringResource(R.string.videocall_connection_offline)
        ConnectionState.CONNECTING -> stringResource(R.string.videocall_connecting_ellipsis)
    }

    val hours = durationSeconds / 3600
    val minutes = (durationSeconds % 3600) / 60
    val seconds = durationSeconds % 60
    val formattedDuration = if (hours > 0) {
        String.format("%d:%02d:%02d", hours, minutes, seconds)
    } else {
        String.format("%02d:%02d", minutes, seconds)
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = AutamedicaTokens.VideoOverlay.GlassPanel,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
        modifier = modifier
            .statusBarsPadding()
            .padding(
                top = AutamedicaTokens.Spacing.Xs,
                start = AutamedicaTokens.Spacing.Sm,
                end = AutamedicaTokens.Spacing.Sm,
            )
            .floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill),
    ) {
        Row(
            modifier = Modifier.padding(
                start = if (onMinimize != null) AutamedicaTokens.Spacing.Xxs else AutamedicaTokens.Spacing.Sm,
                end = AutamedicaTokens.Spacing.Sm,
                top = AutamedicaTokens.Spacing.Xxs,
                bottom = AutamedicaTokens.Spacing.Xxs,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            if (onMinimize != null) {
                IconButton(
                    onClick = onMinimize,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.KeyboardArrowDown,
                        contentDescription = stringResource(R.string.videocall_minimize_cd),
                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                modifier = Modifier
                    .weight(1f, fill = false)
                    .semantics {
                        liveRegion = LiveRegionMode.Polite
                        contentDescription = "$participantLabel, $connectionAnnouncement"
                    },
            ) {
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(if (isConnected) dotColor else dotColor.copy(alpha = pulseAlpha)),
                )
                Text(
                    text = participantLabel,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = if (clinicalFirst) 172.dp else 140.dp),
                )
            }

            if (hasSafety) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.VideoOverlay.AlertSurface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.VideoOverlay.AlertBorder,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Xs,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Warning,
                            contentDescription = stringResource(R.string.videocall_safety_alert_cd),
                            tint = AutamedicaTokens.VideoOverlay.AlertText,
                            modifier = Modifier.size(12.dp),
                        )
                        Text(
                            text = safetyAlert.orEmpty(),
                            color = AutamedicaTokens.VideoOverlay.AlertText,
                            style = AutamedicaTokens.Typography.Badge,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.widthIn(max = 112.dp),
                        )
                    }
                }
            }

            if (showMediaChrome || showPoorQualityOnly) {
                val barsCount = when (qualityLevel) {
                    StreamQualityLevel.EXCELLENT -> 4
                    StreamQualityLevel.GOOD -> 3
                    StreamQualityLevel.FAIR -> 2
                    StreamQualityLevel.POOR -> 1
                    StreamQualityLevel.UNKNOWN -> if (isConnected) 4 else 3
                }
                val barColor = when {
                    barsCount >= 3 -> AutamedicaTokens.VideoOverlay.QualityGood
                    barsCount == 2 -> AutamedicaTokens.VideoOverlay.QualityFair
                    else -> AutamedicaTokens.VideoOverlay.QualityPoor
                }
                val qualityCd = stringResource(
                    if (barsCount <= 2) R.string.videocall_quality_poor_cd else R.string.videocall_quality_good_cd,
                )
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    modifier = Modifier
                        .height(12.dp)
                        .semantics { contentDescription = qualityCd },
                ) {
                    for (i in 1..4) {
                        Box(
                            modifier = Modifier
                                .width(2.5.dp)
                                .height((4 + i * 2).dp)
                                .clip(AutamedicaTokens.Shapes.Tag)
                                .background(
                                    if (i <= barsCount) barColor else AutamedicaTokens.VideoOverlay.GlassBorder,
                                ),
                        )
                    }
                }
            }

            if (!isWaitingRoom && durationSeconds > 0) {
                // Zero amber: neutral high-contrast ink; switches to alert red past 30 min.
                val timerColor = if (durationSeconds >= 1800L) {
                    AutamedicaTokens.VideoOverlay.AlertText
                } else {
                    AutamedicaTokens.VideoOverlay.OnScrimMuted
                }
                Text(
                    text = formattedDuration,
                    color = timerColor,
                    fontFamily = FontFamily.Monospace,
                    style = AutamedicaTokens.Typography.Badge,
                )
            }
        }
    }
}
