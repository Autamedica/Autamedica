package com.autamedica.android.presentation.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.formatDoctorCredentialLabel
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Primary pill action button using brand sky celeste with WCAG AA dark ink.
 */
@Composable
fun AuPrimaryAction(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    isLoading: Boolean = false,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !isLoading,
        shape = AutamedicaTokens.Shapes.Pill,
        colors = ButtonDefaults.buttonColors(
            containerColor = AutamedicaTokens.Colors.BrandCeleste,
            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
            disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
            disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
        ),
        contentPadding = PaddingValues(
            horizontal = AutamedicaTokens.Spacing.Lg,
            vertical = AutamedicaTokens.Spacing.Sm,
        ),
        modifier = modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                color = AutamedicaTokens.Colors.OnBrandCeleste,
                strokeWidth = 2.dp,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
        } else {
            if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            }
            Text(
                text = text,
                style = AutamedicaTokens.Typography.BodyStrong,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * Semantic status pill pairing icon and text label (never color-only).
 */
@Composable
fun AuStatusPill(
    label: String,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    containerColor: Color = AutamedicaTokens.Colors.RxSurface,
    borderColor: Color = AutamedicaTokens.Colors.RxBorder,
    contentColor: Color = AutamedicaTokens.Colors.RxText,
) {
    Surface(
        modifier = modifier,
        shape = AutamedicaTokens.Shapes.Pill,
        color = containerColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Xxs,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = contentColor,
                    modifier = Modifier.size(14.dp),
                )
            }
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = contentColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Reusable centered loading state on pure white/subtle canvas.
 */
@Composable
fun AuLoadingState(
    message: String? = null,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .padding(AutamedicaTokens.Spacing.Lg)
            .semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        CircularProgressIndicator(
            color = AutamedicaTokens.Colors.RxVivid,
            strokeWidth = 2.5.dp,
            modifier = Modifier.size(32.dp),
        )
        if (!message.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            Text(
                text = message,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * Reusable WCAG AA error state with optional retry action.
 */
@Composable
fun AuErrorState(
    message: String,
    modifier: Modifier = Modifier,
    title: String? = null,
    retryLabel: String? = null,
    onRetry: (() -> Unit)? = null,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.DangerSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.DangerBorder,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Icon(
                    imageVector = Icons.Outlined.ErrorOutline,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.DangerText,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
                Column(modifier = Modifier.weight(1f)) {
                    if (!title.isNullOrBlank()) {
                        Text(
                            text = title,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.DangerText,
                        )
                    }
                    Text(
                        text = message,
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                }
            }
            if (!retryLabel.isNullOrBlank() && onRetry != null) {
                OutlinedButton(
                    onClick = onRetry,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderInteractive,
                        AutamedicaTokens.Colors.DangerText,
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = AutamedicaTokens.Colors.DangerText,
                    ),
                    modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Refresh,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = retryLabel,
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            }
        }
    }
}

/**
 * Reusable empty state card with sky-blue icon badge and optional action.
 */
@Composable
fun AuEmptyState(
    icon: ImageVector,
    title: String,
    description: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    accentContainer: Color = AutamedicaTokens.Colors.RxSurface,
    accentTint: Color = AutamedicaTokens.Colors.RxText,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(AutamedicaTokens.Sizing.ButtonHeight)
                    .clip(CircleShape)
                    .background(accentContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accentTint,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
            }
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                text = description,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )
            if (!actionLabel.isNullOrBlank() && onAction != null) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                AuPrimaryAction(
                    text = actionLabel,
                    onClick = onAction,
                )
            }
        }
    }
}

/**
 * Reusable live queue / waiting state card with sky-blue status indicator.
 */
@Composable
fun AuQueueState(
    title: String,
    subtitle: String,
    icon: ImageVector,
    modifier: Modifier = Modifier,
    badgeText: String? = null,
    isActive: Boolean = false,
) {
    val containerColor = if (isActive) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.RxSurface
    val borderColor = if (isActive) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.RxBorder
    val accentColor = if (isActive) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.RxText

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(containerColor),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                if (!badgeText.isNullOrBlank()) {
                    AuStatusPill(
                        label = badgeText,
                        containerColor = containerColor,
                        borderColor = borderColor,
                        contentColor = accentColor,
                    )
                }
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = subtitle,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        }
    }
}

/**
 * Jurisdiction-aware verified medical credential badge (`MN`/`MP` for AR, `CRM-UF` for BR).
 * Never infers the credential prefix from Android UI locale; renders nothing if unverified.
 */
@Composable
fun AuClinicalCredentialBadge(
    licenseNumber: String?,
    licenseType: String?,
    countryCode: String?,
    ufBrazil: String?,
    modifier: Modifier = Modifier,
) {
    val credentialLabel = formatDoctorCredentialLabel(
        licenseNumber = licenseNumber,
        licenseType = licenseType,
        countryCode = countryCode,
        ufBrazil = ufBrazil,
    ) ?: return

    AuStatusPill(
        label = credentialLabel,
        icon = Icons.Outlined.CheckCircle,
        containerColor = AutamedicaTokens.Colors.RxSurface,
        borderColor = AutamedicaTokens.Colors.RxBorder,
        contentColor = AutamedicaTokens.Colors.RxText,
        modifier = modifier,
    )
}
