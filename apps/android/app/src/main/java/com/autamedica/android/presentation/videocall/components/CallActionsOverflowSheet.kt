package com.autamedica.android.presentation.videocall.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuModalBottomSheet
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CallActionsOverflowSheet(
    isAudioEnabled: Boolean,
    isVideoEnabled: Boolean,
    isSpeakerOn: Boolean,
    unreadMessages: Int,
    onToggleAudio: () -> Unit,
    onToggleVideo: () -> Unit,
    onToggleChat: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onSwitchCamera: () -> Unit,
    onDismiss: () -> Unit,
    isFrontCamera: Boolean = true,
    isTorchEnabled: Boolean = false,
    onToggleTorch: (() -> Unit)? = null,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    AuModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg)
                .padding(bottom = AutamedicaTokens.Spacing.Xl),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.videocall_quality_indicator, "HD"),
                color = AutamedicaTokens.Colors.TextPrimary,
                style = AutamedicaTokens.Typography.Section,
                modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Xxs),
            )

            if (isVideoEnabled) {
                OverflowActionRow(
                    icon = Icons.Rounded.Refresh,
                    title = stringResource(R.string.videocall_switch_camera),
                    subtitle = stringResource(
                        if (isFrontCamera) {
                            R.string.videocall_camera_front_active_hint
                        } else {
                            R.string.videocall_camera_back_active_hint
                        },
                    ),
                    accent = AutamedicaTokens.Colors.SkyAction,
                    accentSurface = AutamedicaTokens.Colors.RxSurface,
                    onClick = onSwitchCamera,
                )

                if (!isFrontCamera && onToggleTorch != null) {
                    OverflowActionRow(
                        icon = if (isTorchEnabled) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff,
                        title = stringResource(
                            if (isTorchEnabled) R.string.videocall_torch_on else R.string.videocall_torch_off,
                        ),
                        subtitle = stringResource(R.string.videocall_torch_hint),
                        accent = if (isTorchEnabled) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextSecondary,
                        accentSurface = if (isTorchEnabled) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted,
                        onClick = onToggleTorch,
                    )
                }
            }

            OverflowActionRow(
                icon = if (isAudioEnabled) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                title = if (isAudioEnabled) stringResource(R.string.videocall_mute) else stringResource(R.string.videocall_unmute_mic),
                subtitle = stringResource(R.string.videocall_mic_dsp_active),
                accent = if (isAudioEnabled) AutamedicaTokens.Colors.TextSecondary else AutamedicaTokens.Colors.DangerText,
                accentSurface = if (isAudioEnabled) AutamedicaTokens.Colors.SurfaceMuted else AutamedicaTokens.Colors.DangerSurface,
                onClick = onToggleAudio,
            )

            OverflowActionRow(
                icon = if (isVideoEnabled) Icons.Rounded.Videocam else Icons.Rounded.VideocamOff,
                title = if (isVideoEnabled) stringResource(R.string.videocall_camera_off) else stringResource(R.string.videocall_camera_on),
                subtitle = stringResource(R.string.videocall_end),
                accent = if (isVideoEnabled) AutamedicaTokens.Colors.TextSecondary else AutamedicaTokens.Colors.DangerText,
                accentSurface = if (isVideoEnabled) AutamedicaTokens.Colors.SurfaceMuted else AutamedicaTokens.Colors.DangerSurface,
                onClick = onToggleVideo,
            )

            OverflowActionRow(
                icon = if (isSpeakerOn) Icons.AutoMirrored.Rounded.VolumeUp else Icons.AutoMirrored.Rounded.VolumeOff,
                title = stringResource(
                    if (isSpeakerOn) R.string.videocall_speaker_active else R.string.videocall_earpiece_active,
                ),
                subtitle = stringResource(R.string.videocall_audio_routing_hint),
                accent = AutamedicaTokens.Colors.TextSecondary,
                accentSurface = AutamedicaTokens.Colors.SurfaceMuted,
                onClick = onToggleSpeaker,
            )

            OverflowActionRow(
                icon = Icons.AutoMirrored.Rounded.Chat,
                title = stringResource(R.string.videocall_chat),
                subtitle = if (unreadMessages > 0) {
                    stringResource(R.string.videocall_unread_messages_count, unreadMessages)
                } else {
                    stringResource(R.string.videocall_clinical_notes)
                },
                accent = if (unreadMessages > 0) AutamedicaTokens.Colors.DangerText else AutamedicaTokens.Colors.SkyAction,
                accentSurface = if (unreadMessages > 0) AutamedicaTokens.Colors.DangerSurface else AutamedicaTokens.Colors.RxSurface,
                onClick = {
                    onDismiss()
                    onToggleChat()
                },
            )
        }
    }
}

@Composable
private fun OverflowActionRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    accent: Color,
    accentSurface: Color,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = accentSurface,
                modifier = Modifier.size(40.dp),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier
                        .padding(AutamedicaTokens.Spacing.Sm)
                        .size(20.dp),
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
                Text(
                    text = subtitle,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    style = AutamedicaTokens.Typography.Caption,
                )
            }
        }
    }
}
