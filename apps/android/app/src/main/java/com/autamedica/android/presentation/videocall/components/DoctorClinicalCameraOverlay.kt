package com.autamedica.android.presentation.videocall.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Assignment
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.FlipCameraAndroid
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.autamedica.android.presentation.videocall.DoctorClinicalCameraState
import com.autamedica.android.presentation.videocall.DoctorClinicalRailTool

// Neutral frosted glass over full-bleed camera video (zero navy, zero cyan, zero amber)
internal val ClinicalGlassSurface = Color(0xCC0A0A0A)
internal val ClinicalGlassSurfaceLight = Color(0x990A0A0A)
internal val ClinicalGlassPillSurface = Color(0xB30A0A0A)
internal val ClinicalGlassUnselectedButton = Color(0x66000000)
internal val ClinicalGlassBorder = AutamedicaTokens.VideoOverlay.GlassBorder
internal val ClinicalGlassTextPrimary = Color(0xFFFFFFFF)
internal val ClinicalGlassTextSecondary = Color(0xFFE2E8F0)
internal val ClinicalGlassTextMuted = Color(0xFFB8C4D4)

/**
 * Right-side vertical clinical camera rail (#1258, Figma boards 05A–05F).
 *
 * Design contract:
 * - Floating vertical column on the right inside screen bounds over full-bleed patient video.
 * - Five minimalist circular icons with ZERO text inside icons and full accessibility [contentDescription].
 * - Selected icon is matte, fully opaque semantic color with ZERO glow/halo/shine.
 * - Unselected icons stay dim translucent dark glass until tapped.
 */
@Composable
fun DoctorClinicalVerticalRail(
    cameraState: DoctorClinicalCameraState,
    hasSafetyAlerts: Boolean,
    onSelectTool: (DoctorClinicalRailTool) -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val haptic = LocalHapticFeedback.current

    Column(
        modifier = modifier.selectableGroup(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        DoctorClinicalRailTool.entries.forEach { tool ->
            val selected = cameraState.activeTool == tool
            val hasDraft = cameraState.hasUnsavedDraft(tool)
            val showAlertDot = !selected && hasSafetyAlerts &&
                (tool == DoctorClinicalRailTool.GUIDE || tool == DoctorClinicalRailTool.FICHA_SOAP)

            RailCircularToolButton(
                icon = toolIcon(tool),
                contentDescription = toolContentDescription(tool),
                selectedColor = toolSemanticColor(tool),
                selected = selected,
                hasDraftDot = hasDraft && !selected,
                hasAlertDot = showAlertDot,
                reducedMotion = reducedMotion,
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onSelectTool(tool)
                },
            )
        }
    }
}

@Composable
private fun RailCircularToolButton(
    icon: ImageVector,
    contentDescription: String,
    selectedColor: Color,
    selected: Boolean,
    hasDraftDot: Boolean,
    hasAlertDot: Boolean,
    reducedMotion: Boolean,
    onClick: () -> Unit,
) {
    // Matte opaque semantic fill when selected (ZERO glow/halo); dim dark glass when unselected.
    val containerColor by animateColorAsState(
        targetValue = if (selected) selectedColor else ClinicalGlassUnselectedButton,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "RailContainerColor",
    )
    val contentAlpha by animateFloatAsState(
        targetValue = if (selected) 1f else 0.56f,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "RailContentAlpha",
    )
    val borderColor by animateColorAsState(
        targetValue = if (selected) Color(0xCCFFFFFF) else Color(0x33FFFFFF),
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "RailBorderColor",
    )

    Box(contentAlignment = Alignment.Center) {
        Surface(
            shape = CircleShape,
            color = containerColor,
            border = BorderStroke(
                width = if (selected) 1.5.dp else 1.dp,
                color = borderColor,
            ),
            shadowElevation = 0.dp,
            modifier = Modifier
                .size(50.dp)
                .clip(CircleShape)
                .selectable(
                    selected = selected,
                    role = Role.Tab,
                    onClick = onClick,
                )
                .semantics {
                    this.contentDescription = contentDescription
                },
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = ClinicalGlassTextPrimary,
                    modifier = Modifier
                        .size(22.dp)
                        .graphicsLayer { alpha = contentAlpha },
                )
            }
        }

        if (hasAlertDot) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(2.dp)
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(AutamedicaTokens.Colors.DangerVivid),
            )
        } else if (hasDraftDot) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(2.dp)
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(AutamedicaTokens.Colors.BrandCeleste),
            )
        }
    }
}

/**
 * Compact frosted-glass pill keeping clinical guide chief complaint & primary alert visible
 * while emitting prescription, certificate, order, or editing SOAP. Tapping expands the guide
 * without losing any active document draft.
 */
@Composable
fun DoctorGuideCollapsedPill(
    visible: Boolean,
    chiefComplaint: String,
    primaryAlert: String?,
    onExpandGuide: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val expandCd = stringResource(R.string.videocall_guide_pill_expand_cd)

    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(AutamedicaMotion.quickTween(reducedMotion)) +
            slideInVertically(AutamedicaMotion.quickTween(reducedMotion)) { -it / 3 },
        exit = fadeOut(AutamedicaMotion.microTween(reducedMotion)) +
            slideOutVertically(AutamedicaMotion.microTween(reducedMotion)) { -it / 3 },
        modifier = modifier,
    ) {
        Surface(
            onClick = onExpandGuide,
            shape = AutamedicaTokens.Shapes.Pill,
            color = ClinicalGlassPillSurface,
            border = BorderStroke(
                width = 1.dp,
                color = if (!primaryAlert.isNullOrBlank()) {
                    AutamedicaTokens.Colors.DangerVivid.copy(alpha = 0.7f)
                } else {
                    ClinicalGlassBorder
                },
            ),
            shadowElevation = 6.dp,
            modifier = Modifier
                .heightIn(min = 48.dp)
                .semantics { contentDescription = expandCd },
        ) {
            Row(
                modifier = Modifier.padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = if (!primaryAlert.isNullOrBlank()) {
                        Icons.Rounded.Warning
                    } else {
                        Icons.Rounded.MedicalServices
                    },
                    contentDescription = null,
                    tint = if (!primaryAlert.isNullOrBlank()) {
                        Color(0xFFFCA5A5)
                    } else {
                        AutamedicaTokens.Colors.BrandCeleste
                    },
                    modifier = Modifier.size(16.dp),
                )
                Column(modifier = Modifier.weight(1f, fill = false)) {
                    Text(
                        text = chiefComplaint,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = ClinicalGlassTextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!primaryAlert.isNullOrBlank()) {
                        Text(
                            text = stringResource(R.string.videocall_guide_pill_alert_prefix, primaryAlert),
                            style = AutamedicaTokens.Typography.Badge,
                            color = Color(0xFFFECACA),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Icon(
                    imageVector = Icons.Rounded.KeyboardArrowDown,
                    contentDescription = null,
                    tint = ClinicalGlassTextSecondary,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

/**
 * Minimalist bottom media overlay for the clinical camera (#1258):
 * - Foreground media control: ONLY the floating red hangup button (bottom-end).
 * - Secondary media controls: single collapsible button (bottom-start) expanding into
 *   microphone, camera switch, and rear flashlight/torch.
 * - Zero Zoom-style bottom dock.
 */
@Composable
fun DoctorCameraMediaBar(
    isAudioEnabled: Boolean,
    isFrontCamera: Boolean,
    isTorchEnabled: Boolean,
    isMediaTrayExpanded: Boolean,
    onToggleMediaTray: () -> Unit,
    onToggleAudio: () -> Unit,
    onSwitchCamera: () -> Unit,
    onToggleTorch: () -> Unit,
    onEndCall: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val haptic = LocalHapticFeedback.current

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(
                horizontal = AutamedicaTokens.Spacing.Md,
                vertical = AutamedicaTokens.Spacing.Sm,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        // Single collapsible secondary media control (mic + switch camera + torch)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Box {
                Surface(
                    shape = CircleShape,
                    color = if (isMediaTrayExpanded) ClinicalGlassSurface else ClinicalGlassUnselectedButton,
                    border = BorderStroke(1.dp, ClinicalGlassBorder),
                    shadowElevation = 0.dp,
                    modifier = Modifier.size(48.dp),
                ) {
                    IconButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onToggleMediaTray()
                        },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = if (isMediaTrayExpanded) Icons.Rounded.Close else Icons.Rounded.Tune,
                            contentDescription = stringResource(
                                if (isMediaTrayExpanded) {
                                    R.string.videocall_media_tray_close_cd
                                } else {
                                    R.string.videocall_media_tray_toggle_cd
                                },
                            ),
                            tint = ClinicalGlassTextPrimary.copy(alpha = if (isMediaTrayExpanded) 1f else 0.72f),
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
                if (!isMediaTrayExpanded && (!isAudioEnabled || isTorchEnabled)) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(2.dp)
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(
                                if (!isAudioEnabled) AutamedicaTokens.Colors.DangerVivid
                                else AutamedicaTokens.Colors.BrandCeleste,
                            ),
                    )
                }
            }

            AnimatedVisibility(
                visible = isMediaTrayExpanded,
                enter = fadeIn(AutamedicaMotion.quickTween(reducedMotion)) +
                    expandHorizontally(AutamedicaMotion.quickTween(reducedMotion)),
                exit = fadeOut(AutamedicaMotion.microTween(reducedMotion)) +
                    shrinkHorizontally(AutamedicaMotion.microTween(reducedMotion)),
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = ClinicalGlassSurface,
                    border = BorderStroke(1.dp, ClinicalGlassBorder),
                    shadowElevation = 8.dp,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        // 1. Microphone
                        SecondaryMediaCircleButton(
                            icon = if (isAudioEnabled) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                            contentDescription = stringResource(
                                if (isAudioEnabled) R.string.call_mute else R.string.call_activate_microphone,
                            ),
                            containerColor = if (!isAudioEnabled) AutamedicaTokens.Colors.Danger else Color.Transparent,
                            iconTint = ClinicalGlassTextPrimary,
                            onClick = onToggleAudio,
                        )
                        // 2. Switch camera
                        SecondaryMediaCircleButton(
                            icon = Icons.Rounded.FlipCameraAndroid,
                            contentDescription = stringResource(R.string.videocall_switch_camera),
                            containerColor = Color.Transparent,
                            iconTint = ClinicalGlassTextPrimary,
                            onClick = onSwitchCamera,
                        )
                        // 3. Flashlight / rear torch (available on rear camera)
                        SecondaryMediaCircleButton(
                            icon = if (isTorchEnabled) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff,
                            contentDescription = stringResource(
                                if (isFrontCamera) {
                                    R.string.videocall_media_torch_rear_only_cd
                                } else {
                                    R.string.ui_video_torch_cd
                                },
                            ),
                            containerColor = if (isTorchEnabled && !isFrontCamera) {
                                AutamedicaTokens.Colors.SkyAction
                            } else {
                                Color.Transparent
                            },
                            iconTint = if (isFrontCamera) {
                                ClinicalGlassTextPrimary.copy(alpha = 0.35f)
                            } else {
                                ClinicalGlassTextPrimary
                            },
                            enabled = !isFrontCamera,
                            onClick = onToggleTorch,
                        )
                    }
                }
            }
        }

        // Sole foreground media control: floating matte red circular hangup button
        Surface(
            shape = CircleShape,
            color = AutamedicaTokens.Colors.Danger,
            shadowElevation = 8.dp,
            modifier = Modifier.size(AutamedicaTokens.Sizing.HangupButtonSize),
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
                    tint = Color.White,
                    modifier = Modifier.size(26.dp),
                )
            }
        }
    }
}

@Composable
private fun SecondaryMediaCircleButton(
    icon: ImageVector,
    contentDescription: String,
    containerColor: Color,
    iconTint: Color,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Surface(
        shape = CircleShape,
        color = containerColor,
        modifier = Modifier.size(48.dp),
    ) {
        IconButton(
            onClick = onClick,
            enabled = enabled,
            modifier = Modifier.minimumInteractiveComponentSize(),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = iconTint,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

private fun toolIcon(tool: DoctorClinicalRailTool): ImageVector = when (tool) {
    DoctorClinicalRailTool.GUIDE -> Icons.Rounded.MedicalServices
    DoctorClinicalRailTool.PRESCRIPTION -> Icons.Rounded.Medication
    DoctorClinicalRailTool.CERTIFICATE -> Icons.Rounded.Description
    DoctorClinicalRailTool.ORDER -> Icons.Rounded.Science
    DoctorClinicalRailTool.FICHA_SOAP -> Icons.Rounded.Assignment
}

private fun toolSemanticColor(tool: DoctorClinicalRailTool): Color = when (tool) {
    DoctorClinicalRailTool.GUIDE -> AutamedicaTokens.Colors.SkyAction
    DoctorClinicalRailTool.PRESCRIPTION -> AutamedicaTokens.Colors.RxVivid
    DoctorClinicalRailTool.CERTIFICATE -> AutamedicaTokens.Colors.CertificateVivid
    DoctorClinicalRailTool.ORDER -> AutamedicaTokens.Colors.OrdersVivid
    DoctorClinicalRailTool.FICHA_SOAP -> AutamedicaTokens.Colors.ImagingVivid
}

@Composable
private fun toolContentDescription(tool: DoctorClinicalRailTool): String = when (tool) {
    DoctorClinicalRailTool.GUIDE -> stringResource(R.string.videocall_rail_guide_cd)
    DoctorClinicalRailTool.PRESCRIPTION -> stringResource(R.string.videocall_rail_prescription_cd)
    DoctorClinicalRailTool.CERTIFICATE -> stringResource(R.string.videocall_rail_certificate_cd)
    DoctorClinicalRailTool.ORDER -> stringResource(R.string.videocall_rail_order_cd)
    DoctorClinicalRailTool.FICHA_SOAP -> stringResource(R.string.videocall_rail_ficha_soap_cd)
}
