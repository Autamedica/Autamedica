package com.autamedica.android.presentation.videocall.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.VideocamOff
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

/**
 * Minimalist camera-style floating call controls over live full-bleed video.
 *
 * - Zero bottom dock bar and zero solid white/gray bottom strip.
 * - Single prominent floating red circular Hangup button (64dp) as the sole foreground media control.
 * - Microphone, camera switch, rear torch, camera toggle, speaker, and support chat live inside
 *   a single collapsible frosted secondary button (48dp touch targets throughout).
 */
@Composable
fun CallControlsBar(
    isAudioEnabled: Boolean,
    isVideoEnabled: Boolean,
    isFrontCamera: Boolean,
    isTorchEnabled: Boolean,
    isSpeakerOn: Boolean,
    isChatOpen: Boolean,
    unreadMessages: Int,
    isMediaMenuExpanded: Boolean,
    onToggleMediaMenu: () -> Unit,
    onToggleAudio: () -> Unit,
    onToggleVideo: () -> Unit,
    onSwitchCamera: () -> Unit,
    onToggleTorch: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onToggleChat: () -> Unit,
    onEndCall: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val haptic = LocalHapticFeedback.current
    val selectedStateLabel = stringResource(R.string.videocall_rail_state_selected)
    val unselectedStateLabel = stringResource(R.string.videocall_rail_state_unselected)
    val hasMediaWarning = !isAudioEnabled || !isVideoEnabled

    Column(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(
                start = AutamedicaTokens.Spacing.Md,
                end = AutamedicaTokens.Spacing.Md,
                bottom = AutamedicaTokens.Spacing.Md,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        // Collapsible secondary media tray (mic + switch camera + torch + video + speaker + chat)
        AnimatedVisibility(
            visible = isMediaMenuExpanded,
            enter = if (reducedMotion) {
                fadeIn(AutamedicaMotion.microTween(true))
            } else {
                fadeIn(AutamedicaMotion.quickTween(false)) + expandHorizontally(
                    animationSpec = AutamedicaMotion.quickTween(false),
                    expandFrom = Alignment.Start,
                )
            },
            exit = if (reducedMotion) {
                fadeOut(AutamedicaMotion.microTween(true))
            } else {
                fadeOut(AutamedicaMotion.microTween(false)) + shrinkHorizontally(
                    animationSpec = AutamedicaMotion.microTween(false),
                    shrinkTowards = Alignment.Start,
                )
            },
        ) {
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.VideoOverlay.GlassPanel,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.VideoOverlay.GlassBorder,
                ),
                shadowElevation = AutamedicaTokens.Elevation.None,
                modifier = Modifier.floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill),
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Xs,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    FrostedMediaCircleButton(
                        icon = if (isAudioEnabled) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                        contentDescription = stringResource(
                            if (isAudioEnabled) R.string.call_mute else R.string.call_activate_microphone,
                        ),
                        isSelected = !isAudioEnabled,
                        selectedColor = AutamedicaTokens.Colors.Danger,
                        selectedLabel = selectedStateLabel,
                        unselectedLabel = unselectedStateLabel,
                        onClick = onToggleAudio,
                    )

                    if (isVideoEnabled) {
                        FrostedMediaCircleButton(
                            icon = Icons.Rounded.Refresh,
                            contentDescription = stringResource(R.string.videocall_switch_camera),
                            isSelected = !isFrontCamera,
                            selectedColor = AutamedicaTokens.Colors.SkyAction,
                            selectedLabel = selectedStateLabel,
                            unselectedLabel = unselectedStateLabel,
                            onClick = onSwitchCamera,
                        )

                        if (!isFrontCamera) {
                            FrostedMediaCircleButton(
                                icon = if (isTorchEnabled) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff,
                                contentDescription = stringResource(R.string.ui_video_torch_cd),
                                isSelected = isTorchEnabled,
                                selectedColor = AutamedicaTokens.Colors.SkyAction,
                                selectedLabel = selectedStateLabel,
                                unselectedLabel = unselectedStateLabel,
                                onClick = onToggleTorch,
                            )
                        }
                    }

                    FrostedMediaCircleButton(
                        icon = if (isVideoEnabled) Icons.Rounded.Videocam else Icons.Rounded.VideocamOff,
                        contentDescription = stringResource(
                            if (isVideoEnabled) R.string.call_disable_camera else R.string.call_enable_camera,
                        ),
                        isSelected = !isVideoEnabled,
                        selectedColor = AutamedicaTokens.Colors.Danger,
                        selectedLabel = selectedStateLabel,
                        unselectedLabel = unselectedStateLabel,
                        onClick = onToggleVideo,
                    )

                    FrostedMediaCircleButton(
                        icon = if (isSpeakerOn) Icons.AutoMirrored.Rounded.VolumeUp else Icons.AutoMirrored.Rounded.VolumeOff,
                        contentDescription = stringResource(
                            if (isSpeakerOn) R.string.call_speaker_active else R.string.call_earpiece,
                        ),
                        isSelected = !isSpeakerOn,
                        selectedColor = AutamedicaTokens.Colors.SkyAction,
                        selectedLabel = selectedStateLabel,
                        unselectedLabel = unselectedStateLabel,
                        onClick = onToggleSpeaker,
                    )

                    Box {
                        FrostedMediaCircleButton(
                            icon = Icons.AutoMirrored.Rounded.Chat,
                            contentDescription = stringResource(R.string.call_chat),
                            isSelected = isChatOpen,
                            selectedColor = AutamedicaTokens.Colors.SkyAction,
                            selectedLabel = selectedStateLabel,
                            unselectedLabel = unselectedStateLabel,
                            onClick = onToggleChat,
                        )
                        if (unreadMessages > 0) {
                            UnreadBadge(
                                count = unreadMessages,
                                modifier = Modifier.align(Alignment.TopEnd),
                            )
                        }
                    }
                }
            }
        }

        // Foreground row: collapsible secondary media button (left) + prominent floating red hangup (center)
        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            Box(modifier = Modifier.align(Alignment.CenterStart)) {
                val toggleCd = stringResource(
                    if (isMediaMenuExpanded) R.string.videocall_media_menu_close_cd else R.string.videocall_media_menu_cd,
                )
                val isProminent = isMediaMenuExpanded || hasMediaWarning || unreadMessages > 0
                val toggleContainerColor by animateColorAsState(
                    targetValue = when {
                        isMediaMenuExpanded -> AutamedicaTokens.Colors.Surface
                        isProminent -> AutamedicaTokens.VideoOverlay.GlassControl
                        else -> AutamedicaTokens.VideoOverlay.GlassControlBase.copy(
                            alpha = AutamedicaTokens.VideoOverlay.PatientMediaCollapsedAlpha,
                        )
                    },
                    animationSpec = AutamedicaMotion.microTween(reducedMotion),
                    label = "patientMediaContainer",
                )
                val toggleIconColor by animateColorAsState(
                    targetValue = when {
                        isMediaMenuExpanded -> AutamedicaTokens.Colors.TextPrimary
                        !isAudioEnabled -> AutamedicaTokens.VideoOverlay.AlertText
                        isProminent -> AutamedicaTokens.VideoOverlay.OnScrim
                        else -> AutamedicaTokens.VideoOverlay.OnScrim.copy(
                            alpha = AutamedicaTokens.VideoOverlay.PatientMediaCollapsedAlpha,
                        )
                    },
                    animationSpec = AutamedicaMotion.microTween(reducedMotion),
                    label = "patientMediaIcon",
                )
                val toggleBorderColor by animateColorAsState(
                    targetValue = if (isMediaMenuExpanded) {
                        AutamedicaTokens.VideoOverlay.GlassBorderStrong
                    } else {
                        AutamedicaTokens.VideoOverlay.GlassBorder
                    },
                    animationSpec = AutamedicaMotion.microTween(reducedMotion),
                    label = "patientMediaBorder",
                )
                Surface(
                    shape = CircleShape,
                    color = toggleContainerColor,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        toggleBorderColor,
                    ),
                    shadowElevation = AutamedicaTokens.Elevation.None,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .floatingGlassShadow(shape = CircleShape),
                ) {
                    IconButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onToggleMediaMenu()
                        },
                        modifier = Modifier
                            .size(AutamedicaTokens.Sizing.MinTouchTarget)
                            .semantics {
                                contentDescription = toggleCd
                                role = Role.Button
                                selected = isMediaMenuExpanded
                                stateDescription = if (isMediaMenuExpanded) selectedStateLabel else unselectedStateLabel
                            },
                    ) {
                        Icon(
                            imageVector = when {
                                isMediaMenuExpanded -> Icons.Rounded.Close
                                !isAudioEnabled -> Icons.Rounded.MicOff
                                else -> Icons.Rounded.Tune
                            },
                            contentDescription = null,
                            tint = toggleIconColor,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                        )
                    }
                }

                if (!isMediaMenuExpanded && (unreadMessages > 0 || hasMediaWarning)) {
                    UnreadBadge(
                        count = unreadMessages,
                        showDotOnly = unreadMessages == 0,
                        modifier = Modifier.align(Alignment.TopEnd),
                    )
                }
            }

            // Sole prominent foreground media control: floating matte red circular Hangup (64dp)
            Surface(
                shape = CircleShape,
                color = AutamedicaTokens.Colors.Danger,
                shadowElevation = AutamedicaTokens.Elevation.None,
                modifier = Modifier
                    .size(AutamedicaTokens.Sizing.HangupButtonSize)
                    .floatingGlassShadow(shape = CircleShape),
            ) {
                IconButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onEndCall()
                    },
                    modifier = Modifier.size(AutamedicaTokens.Sizing.HangupButtonSize),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CallEnd,
                        contentDescription = stringResource(R.string.call_end),
                        tint = AutamedicaTokens.Colors.OnDanger,
                        modifier = Modifier.size(28.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun UnreadBadge(
    count: Int,
    modifier: Modifier = Modifier,
    showDotOnly: Boolean = false,
) {
    if (showDotOnly) {
        Box(
            modifier = modifier
                .size(10.dp)
                .clip(CircleShape)
                .background(AutamedicaTokens.Colors.Danger),
        )
        return
    }
    Box(
        modifier = modifier
            .size(18.dp)
            .clip(CircleShape)
            .background(AutamedicaTokens.Colors.Danger),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = if (count > 9) "9+" else count.toString(),
            color = AutamedicaTokens.Colors.OnDanger,
            style = AutamedicaTokens.Typography.Badge,
        )
    }
}

@Composable
private fun FrostedMediaCircleButton(
    icon: ImageVector,
    contentDescription: String,
    isSelected: Boolean,
    selectedColor: Color,
    selectedLabel: String,
    unselectedLabel: String,
    onClick: () -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    val background = if (isSelected) selectedColor else AutamedicaTokens.VideoOverlay.GlassControl

    IconButton(
        onClick = {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onClick()
        },
        modifier = Modifier
            .size(AutamedicaTokens.Sizing.MinTouchTarget)
            .clip(CircleShape)
            .background(background)
            .semantics {
                this.contentDescription = contentDescription
                role = Role.Button
                selected = isSelected
                stateDescription = if (isSelected) selectedLabel else unselectedLabel
            },
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = AutamedicaTokens.VideoOverlay.OnScrim,
            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
        )
    }
}

/**
 * Strictly clinical-first media controls for physicians:
 * - Foreground action: ONLY the floating matte red circular Hangup (64dp) to close consultation.
 * - Secondary nearly-invisible frosted micro-control (48dp) revealing ALL auxiliary media actions
 *   (mic, camera switch, rear torch, camera on/off, speaker, support chat) exclusively inside the
 *   collapsible frosted tray. Zero media badges or status icons remain visible when collapsed.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DoctorMinimalCameraControls(
    isAudioEnabled: Boolean,
    isVideoEnabled: Boolean,
    isFrontCamera: Boolean,
    isTorchEnabled: Boolean,
    isSpeakerOn: Boolean,
    isChatOpen: Boolean,
    unreadMessages: Int,
    isMediaMenuExpanded: Boolean,
    onToggleMediaMenu: () -> Unit,
    onToggleAudio: () -> Unit,
    onToggleVideo: () -> Unit,
    onSwitchCamera: () -> Unit,
    onToggleTorch: () -> Unit,
    onToggleSpeaker: () -> Unit,
    onToggleChat: () -> Unit,
    onEndCall: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val haptic = LocalHapticFeedback.current
    val selectedStateLabel = stringResource(R.string.videocall_rail_state_selected)
    val unselectedStateLabel = stringResource(R.string.videocall_rail_state_unselected)
    val secondaryContainerColor by animateColorAsState(
        targetValue = if (isMediaMenuExpanded) {
            AutamedicaTokens.VideoOverlay.GlassPanel
        } else {
            AutamedicaTokens.VideoOverlay.GlassControlBase.copy(
                alpha = AutamedicaTokens.VideoOverlay.SecondaryMediaCollapsedAlpha,
            )
        },
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "secondaryMediaContainer",
    )
    val secondaryIconColor by animateColorAsState(
        targetValue = if (isMediaMenuExpanded) {
            AutamedicaTokens.VideoOverlay.OnScrim
        } else {
            AutamedicaTokens.VideoOverlay.OnScrim.copy(
                alpha = AutamedicaTokens.VideoOverlay.SecondaryMediaCollapsedAlpha,
            )
        },
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "secondaryMediaIcon",
    )
    val secondaryBorderColor by animateColorAsState(
        targetValue = if (isMediaMenuExpanded) {
            AutamedicaTokens.VideoOverlay.GlassBorderStrong
        } else {
            AutamedicaTokens.VideoOverlay.GlassBorderSubtle
        },
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "secondaryMediaBorder",
    )

    Column(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(
                start = AutamedicaTokens.Spacing.Md,
                end = AutamedicaTokens.Spacing.Md,
                bottom = AutamedicaTokens.Spacing.Md,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        AnimatedVisibility(
            visible = isMediaMenuExpanded,
            enter = if (reducedMotion) {
                fadeIn(AutamedicaMotion.microTween(true))
            } else {
                fadeIn(AutamedicaMotion.quickTween(false)) + expandHorizontally(
                    animationSpec = AutamedicaMotion.quickTween(false),
                    expandFrom = Alignment.Start,
                )
            },
            exit = if (reducedMotion) {
                fadeOut(AutamedicaMotion.microTween(true))
            } else {
                fadeOut(AutamedicaMotion.microTween(false)) + shrinkHorizontally(
                    animationSpec = AutamedicaMotion.microTween(false),
                    shrinkTowards = Alignment.Start,
                )
            },
        ) {
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.VideoOverlay.GlassPanel,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.VideoOverlay.GlassBorder,
                ),
                shadowElevation = AutamedicaTokens.Elevation.None,
                modifier = Modifier.floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill),
            ) {
                FlowRow(
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Xs,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    FrostedMediaCircleButton(
                        icon = if (isAudioEnabled) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                        contentDescription = stringResource(
                            if (isAudioEnabled) R.string.call_mute else R.string.call_activate_microphone,
                        ),
                        isSelected = !isAudioEnabled,
                        selectedColor = AutamedicaTokens.Colors.Danger,
                        selectedLabel = selectedStateLabel,
                        unselectedLabel = unselectedStateLabel,
                        onClick = onToggleAudio,
                    )

                    if (isVideoEnabled) {
                        FrostedMediaCircleButton(
                            icon = Icons.Rounded.Refresh,
                            contentDescription = stringResource(R.string.videocall_switch_camera),
                            isSelected = !isFrontCamera,
                            selectedColor = AutamedicaTokens.Colors.SkyAction,
                            selectedLabel = selectedStateLabel,
                            unselectedLabel = unselectedStateLabel,
                            onClick = onSwitchCamera,
                        )

                        if (!isFrontCamera) {
                            FrostedMediaCircleButton(
                                icon = if (isTorchEnabled) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff,
                                contentDescription = stringResource(R.string.ui_video_torch_cd),
                                isSelected = isTorchEnabled,
                                selectedColor = AutamedicaTokens.Colors.SkyAction,
                                selectedLabel = selectedStateLabel,
                                unselectedLabel = unselectedStateLabel,
                                onClick = onToggleTorch,
                            )
                        }
                    }

                    FrostedMediaCircleButton(
                        icon = if (isVideoEnabled) Icons.Rounded.Videocam else Icons.Rounded.VideocamOff,
                        contentDescription = stringResource(
                            if (isVideoEnabled) R.string.call_disable_camera else R.string.call_enable_camera,
                        ),
                        isSelected = !isVideoEnabled,
                        selectedColor = AutamedicaTokens.Colors.Danger,
                        selectedLabel = selectedStateLabel,
                        unselectedLabel = unselectedStateLabel,
                        onClick = onToggleVideo,
                    )

                    FrostedMediaCircleButton(
                        icon = if (isSpeakerOn) Icons.AutoMirrored.Rounded.VolumeUp else Icons.AutoMirrored.Rounded.VolumeOff,
                        contentDescription = stringResource(
                            if (isSpeakerOn) R.string.call_speaker_active else R.string.call_earpiece,
                        ),
                        isSelected = !isSpeakerOn,
                        selectedColor = AutamedicaTokens.Colors.SkyAction,
                        selectedLabel = selectedStateLabel,
                        unselectedLabel = unselectedStateLabel,
                        onClick = onToggleSpeaker,
                    )

                    Box {
                        FrostedMediaCircleButton(
                            icon = Icons.AutoMirrored.Rounded.Chat,
                            contentDescription = stringResource(R.string.call_chat),
                            isSelected = isChatOpen,
                            selectedColor = AutamedicaTokens.Colors.SkyAction,
                            selectedLabel = selectedStateLabel,
                            unselectedLabel = unselectedStateLabel,
                            onClick = onToggleChat,
                        )
                        if (unreadMessages > 0) {
                            UnreadBadge(
                                count = unreadMessages,
                                modifier = Modifier.align(Alignment.TopEnd),
                            )
                        }
                    }
                }
            }
        }

        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            Box(modifier = Modifier.align(Alignment.CenterStart)) {
                val toggleCd = stringResource(
                    if (isMediaMenuExpanded) R.string.videocall_media_menu_close_cd else R.string.videocall_media_menu_cd,
                )
                Surface(
                    shape = CircleShape,
                    color = secondaryContainerColor,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        secondaryBorderColor,
                    ),
                    shadowElevation = AutamedicaTokens.Elevation.None,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .floatingGlassShadow(shape = CircleShape),
                ) {
                    IconButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onToggleMediaMenu()
                        },
                        modifier = Modifier
                            .size(AutamedicaTokens.Sizing.MinTouchTarget)
                            .semantics {
                                contentDescription = toggleCd
                                role = Role.Button
                                selected = isMediaMenuExpanded
                                stateDescription = if (isMediaMenuExpanded) selectedStateLabel else unselectedStateLabel
                            },
                    ) {
                        Icon(
                            imageVector = if (isMediaMenuExpanded) Icons.Rounded.Close else Icons.Rounded.Tune,
                            contentDescription = null,
                            tint = secondaryIconColor,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                        )
                    }
                }
            }

            Surface(
                shape = CircleShape,
                color = AutamedicaTokens.Colors.Danger,
                shadowElevation = AutamedicaTokens.Elevation.None,
                modifier = Modifier
                    .size(AutamedicaTokens.Sizing.HangupButtonSize)
                    .floatingGlassShadow(shape = CircleShape),
            ) {
                IconButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onEndCall()
                    },
                    modifier = Modifier.size(AutamedicaTokens.Sizing.HangupButtonSize),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CallEnd,
                        contentDescription = stringResource(R.string.call_end),
                        tint = AutamedicaTokens.Colors.OnDanger,
                        modifier = Modifier.size(28.dp),
                    )
                }
            }
        }
    }
}
