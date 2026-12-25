package com.autamedica.android.presentation.common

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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Canonical compact/inline progress spinner wrapping Material3 [CircularProgressIndicator].
 * All screens and feature components MUST use [AuSpinner] or [AuLoadingState] instead of calling
 * [CircularProgressIndicator] directly.
 */
@Composable
fun AuSpinner(
    modifier: Modifier = Modifier,
    size: Dp = AutamedicaTokens.Sizing.IconInline,
    color: Color = AutamedicaTokens.Colors.RxVivid,
    strokeWidth: Dp = 2.dp,
    trackColor: Color = Color.Transparent,
) {
    CircularProgressIndicator(
        modifier = modifier.size(size),
        color = color,
        strokeWidth = strokeWidth,
        trackColor = trackColor,
    )
}

/**
 * Canonical determinate circular progress ring (e.g., live dispatch countdown).
 */
@Composable
fun AuProgressRing(
    progress: () -> Float,
    modifier: Modifier = Modifier,
    color: Color = AutamedicaTokens.Colors.RxVivid,
    trackColor: Color = AutamedicaTokens.Colors.Border,
    strokeWidth: Dp = 3.dp,
    strokeCap: StrokeCap = StrokeCap.Round,
) {
    CircularProgressIndicator(
        progress = progress,
        modifier = modifier,
        color = color,
        trackColor = trackColor,
        strokeWidth = strokeWidth,
        strokeCap = strokeCap,
    )
}

/**
 * Canonical neutral skeleton block with subtle clinical pulse (zero cyan/navy/amber).
 */
@Composable
fun AuSkeletonBox(
    modifier: Modifier = Modifier,
    shape: Shape = AutamedicaTokens.Shapes.Tag,
) {
    val transition = rememberInfiniteTransition(label = "au_skeleton_pulse")
    val alpha by transition.animateFloat(
        initialValue = 0.55f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "au_skeleton_alpha",
    )
    Box(
        modifier = modifier
            .clip(shape)
            .background(AutamedicaTokens.Colors.SurfaceMuted.copy(alpha = alpha)),
    )
}

/**
 * Canonical text-line skeleton placeholder matching the 4 dp Figma grid.
 */
@Composable
fun AuSkeletonLine(
    modifier: Modifier = Modifier,
    height: Dp = 14.dp,
) {
    AuSkeletonBox(
        modifier = modifier
            .fillMaxWidth()
            .height(height),
        shape = AutamedicaTokens.Shapes.Pill,
    )
}

/**
 * Canonical clinical card skeleton placeholder for list and detail loading states.
 */
@Composable
fun AuSkeletonCard(
    modifier: Modifier = Modifier,
    lines: Int = 2,
) {
    AuCard(
        modifier = modifier,
        tone = AuCardTone.DEFAULT,
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            AuSkeletonLine(
                modifier = Modifier.fillMaxWidth(0.55f),
                height = 16.dp,
            )
            repeat(lines.coerceAtLeast(1)) { index ->
                val widthFraction = if (index == lines - 1) 0.72f else 1f
                AuSkeletonLine(
                    modifier = Modifier.fillMaxWidth(widthFraction),
                    height = 12.dp,
                )
            }
        }
    }
}

/**
 * Canonical offline connectivity state (neutral clinical surface + [Icons.Outlined.CloudOff] +
 * high-contrast ink + optional retry action; zero amber/navy).
 */
@Composable
fun AuOfflineState(
    title: String,
    description: String,
    modifier: Modifier = Modifier,
    retryLabel: String? = null,
    onRetry: (() -> Unit)? = null,
    compact: Boolean = false,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.WarningSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.WarningBorder,
        ),
    ) {
        if (compact) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Icon(
                    imageVector = Icons.Outlined.CloudOff,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.WarningContent,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = title,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.WarningContent,
                    )
                    if (description.isNotBlank()) {
                        Text(
                            text = description,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.WarningSecondaryText,
                        )
                    }
                }
                if (!retryLabel.isNullOrBlank() && onRetry != null) {
                    AuButton(
                        text = retryLabel,
                        onClick = onRetry,
                        variant = AuButtonVariant.TEXT,
                        leadingIcon = Icons.Outlined.Refresh,
                    )
                }
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(AutamedicaTokens.Spacing.Lg),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.ButtonHeight)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.SurfaceMuted),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CloudOff,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.WarningContent,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                    )
                }
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.WarningContent,
                    textAlign = TextAlign.Center,
                )
                if (description.isNotBlank()) {
                    Text(
                        text = description,
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.WarningSecondaryText,
                        textAlign = TextAlign.Center,
                    )
                }
                if (!retryLabel.isNullOrBlank() && onRetry != null) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    AuButton(
                        text = retryLabel,
                        onClick = onRetry,
                        variant = AuButtonVariant.SKY_ACTION,
                        leadingIcon = Icons.Outlined.Refresh,
                        shape = AutamedicaTokens.Shapes.Pill,
                    )
                }
            }
        }
    }
}

/**
 * Canonical explained-disabled notice: whenever a clinical or commercial control is disabled,
 * communicates the exact reason with accessible neutral contrast and an optional resolution CTA.
 */
@Composable
fun AuDisabledExplainedNotice(
    reason: String,
    modifier: Modifier = Modifier,
    title: String? = null,
    icon: ImageVector = Icons.Outlined.Info,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.DisabledSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.DisabledBorder,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.DisabledContent,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    if (!title.isNullOrBlank()) {
                        Text(
                            text = title,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                    Text(
                        text = reason,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.DisabledContent,
                    )
                }
            }
            if (!actionLabel.isNullOrBlank() && onAction != null) {
                AuButton(
                    text = actionLabel,
                    onClick = onAction,
                    variant = AuButtonVariant.TEXT,
                )
            }
        }
    }
}

/**
 * Canonical affirmative / success state card backed by semantic green tokens (WCAG AA).
 */
@Composable
fun AuSuccessState(
    title: String,
    modifier: Modifier = Modifier,
    description: String? = null,
    icon: ImageVector = Icons.Rounded.CheckCircle,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.SuccessSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.SuccessBorder,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SuccessText,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    Text(
                        text = title,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.SuccessText,
                    )
                    if (!description.isNullOrBlank()) {
                        Text(
                            text = description,
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }
            if (!actionLabel.isNullOrBlank() && onAction != null) {
                AuButton(
                    text = actionLabel,
                    onClick = onAction,
                    variant = AuButtonVariant.SKY_ACTION,
                    shape = AutamedicaTokens.Shapes.Pill,
                )
            }
        }
    }
}

/**
 * Canonical permission rationale / blocked-permission state card with sky-blue icon badge
 * and explicit user actions.
 */
@Composable
fun AuPermissionState(
    title: String,
    rationale: String,
    primaryActionLabel: String,
    onPrimaryAction: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector = Icons.Outlined.Lock,
    secondaryActionLabel: String? = null,
    onSecondaryAction: (() -> Unit)? = null,
    isPermanentlyDenied: Boolean = false,
) {
    val badgeContainer = if (isPermanentlyDenied) {
        AutamedicaTokens.Colors.SurfaceMuted
    } else {
        AutamedicaTokens.Colors.RxSurface
    }
    val badgeTint = if (isPermanentlyDenied) {
        AutamedicaTokens.Colors.TextPrimary
    } else {
        AutamedicaTokens.Colors.RxText
    }
    val borderColor = if (isPermanentlyDenied) {
        AutamedicaTokens.Colors.BorderStrong
    } else {
        AutamedicaTokens.Colors.RxBorder
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        shadowElevation = AutamedicaTokens.Elevation.Card,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Lg),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(AutamedicaTokens.Sizing.ButtonHeight)
                    .clip(CircleShape)
                    .background(badgeContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = badgeTint,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
            }
            Text(
                text = title,
                style = AutamedicaTokens.Typography.Section,
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                text = rationale,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            AuButton(
                text = primaryActionLabel,
                onClick = onPrimaryAction,
                variant = AuButtonVariant.PRIMARY_RECEITA,
                shape = AutamedicaTokens.Shapes.Pill,
                modifier = Modifier.fillMaxWidth(),
            )
            if (!secondaryActionLabel.isNullOrBlank() && onSecondaryAction != null) {
                AuButton(
                    text = secondaryActionLabel,
                    onClick = onSecondaryAction,
                    variant = AuButtonVariant.TEXT,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
