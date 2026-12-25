package com.autamedica.android.presentation.videocall.components

import androidx.annotation.StringRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.rounded.Assignment
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.autamedica.android.presentation.videocall.ClinicalRailFunction

/**
 * Semantic styling metadata for each circular clinical rail action.
 * Selected state is matte, fully visible, with zero glow/halo and a distinct semantic color per function.
 */
internal data class ClinicalRailItemSpec(
    val function: ClinicalRailFunction,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val selectedContainerColor: Color,
    val selectedContentColor: Color,
    @StringRes val labelRes: Int,
)

internal val CLINICAL_RAIL_ITEMS: List<ClinicalRailItemSpec> = listOf(
    ClinicalRailItemSpec(
        function = ClinicalRailFunction.PRESCRIPTION,
        selectedIcon = Icons.Rounded.Medication,
        unselectedIcon = Icons.Outlined.Medication,
        selectedContainerColor = AutamedicaTokens.Colors.BrandCeleste,
        selectedContentColor = AutamedicaTokens.Colors.OnBrandCeleste,
        labelRes = R.string.videocall_rail_prescription_cd,
    ),
    ClinicalRailItemSpec(
        function = ClinicalRailFunction.CERTIFICATE,
        selectedIcon = Icons.Rounded.Description,
        unselectedIcon = Icons.Outlined.Description,
        selectedContainerColor = AutamedicaTokens.Colors.Success,
        selectedContentColor = AutamedicaTokens.Colors.OnSuccess,
        labelRes = R.string.videocall_rail_certificate_cd,
    ),
    ClinicalRailItemSpec(
        function = ClinicalRailFunction.ORDERS,
        selectedIcon = Icons.Rounded.Science,
        unselectedIcon = Icons.Outlined.Science,
        selectedContainerColor = AutamedicaTokens.Colors.OrdersVivid,
        selectedContentColor = AutamedicaTokens.Colors.OnSuccess,
        labelRes = R.string.videocall_rail_orders_cd,
    ),
    ClinicalRailItemSpec(
        function = ClinicalRailFunction.CHART_SOAP,
        selectedIcon = Icons.Rounded.Assignment,
        unselectedIcon = Icons.Outlined.Assignment,
        selectedContainerColor = AutamedicaTokens.Colors.OtherOrdersVivid,
        selectedContentColor = AutamedicaTokens.Colors.OnSuccess,
        labelRes = R.string.videocall_rail_chart_soap_cd,
    ),
    ClinicalRailItemSpec(
        function = ClinicalRailFunction.GUIDE,
        selectedIcon = Icons.Rounded.MedicalServices,
        unselectedIcon = Icons.Outlined.MedicalServices,
        selectedContainerColor = AutamedicaTokens.Colors.Surface,
        selectedContentColor = AutamedicaTokens.Colors.TextPrimary,
        labelRes = R.string.videocall_rail_guide_cd,
    ),
)

/**
 * Soft, neutral-black floating drop shadow (`2–4dp`, zero chromatic glow/halo) so translucent
 * glass controls and detached clinical surfaces read cleanly over any live patient video background.
 */
internal fun Modifier.floatingGlassShadow(
    shape: Shape,
    elevation: Dp = AutamedicaTokens.VideoOverlay.FloatingGlassShadowElevation,
): Modifier = shadow(
    elevation = elevation,
    shape = shape,
    clip = false,
    ambientColor = AutamedicaTokens.VideoOverlay.GlassShadowAmbient,
    spotColor = AutamedicaTokens.VideoOverlay.GlassShadowSpot,
)

/**
 * Vertical circular clinical selector floating on the right edge of the full-bleed patient video.
 *
 * - Five minimalist circular icons with zero text labels on the icons themselves.
 * - Selected button: matte, fully visible (alpha 1.0), distinct semantic color, zero colored glow/halo.
 * - Unselected buttons: emulated frosted translucent fill & icon attenuated to `RailUnselectedAlpha`
 *   while keeping the 1dp specular white glass rim crisp and lifted with a soft neutral shadow.
 * - Minimum 48dp interactive touch target and accessible content/state descriptions.
 */
@Composable
fun ClinicalVerticalRail(
    activeFunction: ClinicalRailFunction?,
    onSelectFunction: (ClinicalRailFunction) -> Unit,
    modifier: Modifier = Modifier,
    hasSafetyAlerts: Boolean = false,
    functionsWithDraft: Set<ClinicalRailFunction> = emptySet(),
) {
    val reducedMotion = LocalReducedMotion.current
    val haptic = LocalHapticFeedback.current
    val selectedStateLabel = stringResource(R.string.videocall_rail_state_selected)
    val unselectedStateLabel = stringResource(R.string.videocall_rail_state_unselected)

    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CLINICAL_RAIL_ITEMS.forEach { spec ->
            val isSelected = activeFunction == spec.function
            val label = stringResource(spec.labelRes)
            val containerColor by animateColorAsState(
                targetValue = if (isSelected) {
                    spec.selectedContainerColor
                } else {
                    AutamedicaTokens.VideoOverlay.GlassControlBase.copy(
                        alpha = AutamedicaTokens.VideoOverlay.RailUnselectedAlpha,
                    )
                },
                animationSpec = AutamedicaMotion.microTween(reducedMotion),
                label = "railContainer_${spec.function.name}",
            )
            val contentColor by animateColorAsState(
                targetValue = if (isSelected) {
                    spec.selectedContentColor
                } else {
                    AutamedicaTokens.VideoOverlay.OnScrim.copy(
                        alpha = AutamedicaTokens.VideoOverlay.RailUnselectedAlpha,
                    )
                },
                animationSpec = AutamedicaMotion.microTween(reducedMotion),
                label = "railContent_${spec.function.name}",
            )
            val borderColor by animateColorAsState(
                targetValue = if (isSelected) {
                    AutamedicaTokens.VideoOverlay.GlassBorderStrong
                } else {
                    AutamedicaTokens.VideoOverlay.GlassBorder
                },
                animationSpec = AutamedicaMotion.microTween(reducedMotion),
                label = "railBorder_${spec.function.name}",
            )
            val showSafetyDot = spec.function == ClinicalRailFunction.GUIDE && hasSafetyAlerts && !isSelected
            val showDraftDot = !isSelected && !showSafetyDot && spec.function in functionsWithDraft

            Box(
                modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                contentAlignment = Alignment.Center,
            ) {
                Surface(
                    shape = CircleShape,
                    color = containerColor,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
                    shadowElevation = AutamedicaTokens.Elevation.None,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .floatingGlassShadow(shape = CircleShape)
                        .clip(CircleShape)
                        .semantics {
                            contentDescription = label
                            role = Role.Tab
                            selected = isSelected
                            stateDescription = if (isSelected) selectedStateLabel else unselectedStateLabel
                        }
                        .clickable {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onSelectFunction(spec.function)
                        },
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (isSelected) spec.selectedIcon else spec.unselectedIcon,
                            contentDescription = null,
                            tint = contentColor,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                        )
                    }
                }

                if (showSafetyDot) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(AutamedicaTokens.Spacing.Xxs)
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.Danger),
                    )
                } else if (showDraftDot) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(AutamedicaTokens.Spacing.Xxs)
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(spec.selectedContainerColor),
                    )
                }
            }
        }
    }
}

/**
 * Compact frosted glass pill displaying chief complaint, primary clinical alert, and active call
 * duration whenever another clinical function is open, so the clinician never loses orientation
 * and can expand the guide with one tap without duplicating the top bar.
 */
@Composable
fun CollapsedClinicalGuidePill(
    motivo: String,
    safetyAlert: String?,
    onExpandGuide: () -> Unit,
    modifier: Modifier = Modifier,
    durationSeconds: Long = 0L,
) {
    val expandDescription = stringResource(R.string.videocall_guide_pill_open_cd)
    val hasAlert = !safetyAlert.isNullOrBlank()

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = AutamedicaTokens.VideoOverlay.GlassPanel,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (hasAlert) AutamedicaTokens.VideoOverlay.AlertBorder else AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
        modifier = modifier
            .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
            .floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill)
            .clip(AutamedicaTokens.Shapes.Pill)
            .semantics {
                contentDescription = "$expandDescription: $motivo"
                role = Role.Button
            }
            .clickable(onClick = onExpandGuide),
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
                imageVector = if (hasAlert) Icons.Rounded.Warning else Icons.Outlined.MedicalServices,
                contentDescription = null,
                tint = if (hasAlert) {
                    AutamedicaTokens.VideoOverlay.AlertText
                } else {
                    AutamedicaTokens.Colors.BrandCeleste
                },
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Text(
                text = motivo,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (hasAlert) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.VideoOverlay.AlertSurface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.VideoOverlay.AlertBorder,
                    ),
                ) {
                    Text(
                        text = safetyAlert.orEmpty(),
                        color = AutamedicaTokens.VideoOverlay.AlertText,
                        style = AutamedicaTokens.Typography.Badge,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .widthIn(max = 120.dp)
                            .padding(
                                horizontal = AutamedicaTokens.Spacing.Xs,
                                vertical = AutamedicaTokens.Spacing.Xxs,
                            ),
                    )
                }
            }
            if (durationSeconds > 0L) {
                val hours = durationSeconds / 3600
                val minutes = (durationSeconds % 3600) / 60
                val seconds = durationSeconds % 60
                val formattedDuration = if (hours > 0) {
                    String.format(java.util.Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
                } else {
                    String.format(java.util.Locale.US, "%02d:%02d", minutes, seconds)
                }
                Text(
                    text = formattedDuration,
                    color = if (durationSeconds >= 1800L) {
                        AutamedicaTokens.VideoOverlay.AlertText
                    } else {
                        AutamedicaTokens.VideoOverlay.OnScrimMuted
                    },
                    fontFamily = FontFamily.Monospace,
                    style = AutamedicaTokens.Typography.Badge,
                )
            }
            Icon(
                imageVector = Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
        }
    }
}
