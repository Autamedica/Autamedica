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
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.ConnectionState
import com.autamedica.android.domain.model.StreamQualityLevel
import com.autamedica.android.presentation.theme.AutamedicaTokens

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
    val isConnected = connectionState == ConnectionState.CONNECTED && durationSeconds > 0 && !isWaitingRoom
    val infiniteTransition = rememberInfiniteTransition(label = "topbar_pulse")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.4f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1000, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "dotPulse",
    )

    val hasSafety = !safetyAlert.isNullOrBlank()
    val showMediaChrome = !clinicalFirst
    val showPoorQualityOnly = clinicalFirst && (
        qualityLevel == StreamQualityLevel.POOR || qualityLevel == StreamQualityLevel.FAIR
    )

    val dotColor = when {
        hasSafety -> com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.Danger
        isConnected -> Color(0xFF15803D)
        else -> com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.BrandCeleste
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
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
        color = AutamedicaTokens.VideoOverlay.ScrimStrong,
        border = BorderStroke(1.dp, AutamedicaTokens.VideoOverlay.GlassBorder),
        shadowElevation = 10.dp,
        modifier = modifier
            .statusBarsPadding()
            .padding(top = AutamedicaTokens.Spacing.Sm, start = AutamedicaTokens.Spacing.Sm, end = AutamedicaTokens.Spacing.Sm),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = if (onMinimize != null) AutamedicaTokens.Spacing.Xs else AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            if (onMinimize != null) {
                IconButton(
                    onClick = onMinimize,
                    modifier = Modifier.size(32.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.KeyboardArrowDown,
                        contentDescription = "Minimizar videollamada",
                        tint = Color.White,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                modifier = Modifier.weight(1f, fill = false),
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(if (isConnected) dotColor else dotColor.copy(alpha = pulseAlpha)),
                )
                Text(
                    text = participantLabel,
                    color = Color.White,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = if (clinicalFirst) 180.dp else 140.dp),
                )
            }

            if (hasSafety) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    color = Color(0x33EF4444),
                    border = BorderStroke(1.dp, Color(0x66EF4444)),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Warning,
                            contentDescription = "Alerta de seguridad",
                            tint = Color(0xFFFCA5A5),
                            modifier = Modifier.size(11.dp),
                        )
                        Text(
                            text = safetyAlert.orEmpty(),
                            color = Color(0xFFFECACA),
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.widthIn(max = 120.dp),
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
                    barsCount >= 3 -> Color(0xFF15803D)
                    barsCount == 2 -> com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.BrandCeleste
                    else -> Color(0xFFDC2626)
                }
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    modifier = Modifier.height(12.dp),
                ) {
                    for (i in 1..4) {
                        Box(
                            modifier = Modifier
                                .width(2.5.dp)
                                .height((4 + i * 2).dp)
                                .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                                .background(if (i <= barsCount) barColor else Color(0x33FFFFFF)),
                        )
                    }
                }
            }

            if (!isWaitingRoom && durationSeconds > 0) {
                val timerColor = when {
                    durationSeconds >= 1800L -> Color(0xFFF87171)
                    durationSeconds >= 1500L -> AutamedicaTokens.Colors.BrandCeleste
                    else -> Color(0xFFE2E8F0)
                }
                Text(
                    text = formattedDuration,
                    color = timerColor,
                    fontFamily = FontFamily.Monospace,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}
