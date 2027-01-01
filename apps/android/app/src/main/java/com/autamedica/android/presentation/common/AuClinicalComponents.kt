package com.autamedica.android.presentation.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.MonitorHeart
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Extracts up to 2 uppercase initials from a patient full name for [PatientStrip].
 */
fun patientInitials(fullName: String): String {
    val parts = fullName.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    return when {
        parts.isEmpty() -> "?"
        parts.size == 1 -> parts[0].take(2).uppercase()
        else -> "${parts.first().first()}${parts.last().first()}".uppercase()
    }
}

/**
 * Canonical lightweight patient context row (Figma 03B · PatientStrip, Compact & WithContext).
 * Pure white canvas with hairline bottom divider and zero heavy card clutter.
 */
@Composable
fun PatientStrip(
    name: String,
    modifier: Modifier = Modifier,
    metadata: String? = null,
    metadataColor: Color = AutamedicaTokens.Colors.TextMuted,
    contextLabel: String? = null,
    onClick: (() -> Unit)? = null,
    onContextClick: (() -> Unit)? = null,
    stateDescriptionText: String? = null,
    avatarContent: (@Composable () -> Unit)? = null,
    trailingContent: (@Composable () -> Unit)? = null,
    showDivider: Boolean = true,
    compact: Boolean = false,
) {
    val resolvedNameStyle = if (compact) {
        AutamedicaTokens.Typography.Caption.copy(
            fontSize = 13.sp,
            lineHeight = 18.sp,
            fontWeight = FontWeight.SemiBold,
        )
    } else {
        AutamedicaTokens.Typography.BodyStrong
    }
    val rowModifier = Modifier
        .fillMaxWidth()
        .then(
            if (onClick != null) {
                Modifier
                    .minimumInteractiveComponentSize()
                    .semantics {
                        role = Role.Button
                        if (!stateDescriptionText.isNullOrBlank()) {
                            stateDescription = stateDescriptionText
                        }
                    }
                    .clickable(onClick = onClick)
            } else {
                Modifier
            },
        )

    Column(modifier = modifier.fillMaxWidth()) {
        Surface(
            color = AutamedicaTokens.Colors.Background,
            modifier = rowModifier,
        ) {
            Row(
                modifier = Modifier.padding(
                    vertical = if (compact) AutamedicaTokens.Spacing.Xxs else AutamedicaTokens.Spacing.Xs,
                ),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(
                    if (compact) AutamedicaTokens.Spacing.Xs else AutamedicaTokens.Spacing.Sm,
                ),
            ) {
                if (avatarContent != null) {
                    avatarContent()
                } else {
                    Box(
                        modifier = Modifier
                            .size(if (compact) 24.dp else 28.dp)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.SurfaceMuted),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = patientInitials(name),
                            style = AutamedicaTokens.Typography.Badge,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }

                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Text(
                        text = name,
                        style = resolvedNameStyle,
                        color = if (compact) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    metadata?.takeIf { it.isNotBlank() }?.let { meta ->
                        Text(
                            text = "· $meta",
                            modifier = if (compact) Modifier.widthIn(max = 96.dp) else Modifier,
                            style = if (compact) AutamedicaTokens.Typography.Badge else AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = metadataColor,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                when {
                    trailingContent != null -> trailingContent()
                    !contextLabel.isNullOrBlank() -> {
                        val chipModifier = if (onContextClick != null) {
                            Modifier
                                .minimumInteractiveComponentSize()
                                .clickable(onClick = onContextClick)
                        } else {
                            Modifier
                        }
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.RxBorder,
                            ),
                            modifier = chipModifier,
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    start = 10.dp,
                                    end = AutamedicaTokens.Spacing.Xs,
                                    top = AutamedicaTokens.Spacing.Xxs,
                                    bottom = AutamedicaTokens.Spacing.Xxs,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Text(
                                    text = contextLabel,
                                    style = AutamedicaTokens.Typography.Badge,
                                    color = AutamedicaTokens.Colors.RxText,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Icon(
                                    imageVector = Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                        }
                    }
                }
            }
        }

        if (showDivider) {
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = if (compact) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
            )
        }
    }
}

/**
 * Canonical Figma vademecum card states (03B · VademecumCard): Safe, Blocking, and RamCollapsed.
 */
sealed interface VademecumCardState {
    /**
     * Safe card with optional drug title + posology header and 1-line green clear banner.
     * When [drugTitle] is null, renders the compact regimen-wide clear banner.
     */
    data class Safe(
        val safeLabel: String,
        val drugTitle: String? = null,
        val posologySubtitle: String? = null,
        val icon: ImageVector = Icons.Rounded.Medication,
    ) : VademecumCardState

    /**
     * Blocking / Major / Moderate clinical alert card showing severity pill, clinical risk,
     * boxed conduct instruction, and direct swap/justify buttons.
     */
    data class Blocking(
        val severity: SeverityBadgeLevel,
        val severityLabel: String,
        val pairTitle: String,
        val riskSummary: String,
        val conductText: String? = null,
        val primaryActionLabel: String? = null,
        val primaryActionContentDescription: String? = null,
        val primaryActionIcon: ImageVector? = Icons.Rounded.SwapHoriz,
        val primaryActionVariant: AuButtonVariant = AuButtonVariant.DANGER_SOLID,
        val onPrimaryAction: (() -> Unit)? = null,
        val secondaryActionLabel: String? = null,
        val onSecondaryAction: (() -> Unit)? = null,
        val maxSummaryLines: Int = 2,
        val maxConductLines: Int = 2,
    ) : VademecumCardState

    /**
     * Compact 1-line RAM / ADR bar that expands on tap.
     */
    data class RamCollapsed(
        val summaryText: String,
        val trailingLabel: String? = null,
        val expandContentDescription: String? = null,
        val expanded: Boolean = false,
        val leadingSeverity: SeverityBadgeLevel? = null,
        val leadingSeverityLabel: String? = null,
        val onToggleExpand: () -> Unit,
    ) : VademecumCardState
}

/**
 * Canonical integrated prescription vademecum card (Figma 03B · VademecumCard).
 */
@Composable
fun VademecumCard(
    state: VademecumCardState,
    modifier: Modifier = Modifier,
    headerExtraContent: (@Composable ColumnScope.() -> Unit)? = null,
    detailContent: (@Composable ColumnScope.() -> Unit)? = null,
    footerExtraContent: (@Composable RowScope.() -> Unit)? = null,
) {
    when (state) {
        is VademecumCardState.Safe -> {
            if (state.drugTitle.isNullOrBlank()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.CertificateTint,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.SuccessBorder,
                    ),
                    modifier = modifier.fillMaxWidth(),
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
                            imageVector = Icons.Rounded.Check,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.CertificateText,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = state.safeLabel,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.CertificateText,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            } else {
                AuCard(
                    modifier = modifier,
                    tone = AuCardTone.ELEVATED,
                    shape = AutamedicaTokens.Shapes.Dialog,
                    contentPadding = PaddingValues(
                        horizontal = 14.dp,
                        vertical = AutamedicaTokens.Spacing.Sm,
                    ),
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(AutamedicaTokens.Shapes.Card)
                                    .background(AutamedicaTokens.Colors.RxVivid),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = state.icon,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.OnDanger,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = state.drugTitle,
                                    style = AutamedicaTokens.Typography.Section,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                state.posologySubtitle?.takeIf { it.isNotBlank() }?.let { posology ->
                                    Text(
                                        text = posology,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.CertificateTint,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    horizontal = 10.dp,
                                    vertical = 6.dp,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.CertificateText,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = state.safeLabel,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.CertificateText,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }
            }
        }

        is VademecumCardState.Blocking -> {
            val isContraindicated = state.severity == SeverityBadgeLevel.CONTRAINDICATED
            val isDangerAlert = isContraindicated || state.severity == SeverityBadgeLevel.MAJOR
            val cardTone = if (isDangerAlert) AuCardTone.DANGER else AuCardTone.DEFAULT
            val borderColor = when (state.severity) {
                SeverityBadgeLevel.CONTRAINDICATED -> AutamedicaTokens.Colors.DangerVivid
                SeverityBadgeLevel.MAJOR -> AutamedicaTokens.Colors.DangerBorder
                else -> AutamedicaTokens.Colors.BorderStrong
            }
            val borderWidth = if (isContraindicated) {
                2.dp
            } else {
                AutamedicaTokens.Sizing.BorderHairline
            }
            val pairTitleColor = if (isDangerAlert) {
                AutamedicaTokens.Colors.DangerText
            } else {
                AutamedicaTokens.Colors.TextPrimary
            }

            AuCard(
                modifier = modifier,
                tone = cardTone,
                shape = AutamedicaTokens.Shapes.Dialog,
                borderColor = borderColor,
                borderWidth = borderWidth,
                shadowElevation = AutamedicaTokens.Elevation.None,
                contentPadding = PaddingValues(14.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        SeverityBadge(
                            label = state.severityLabel,
                            level = state.severity,
                        )
                        Text(
                            text = state.pairTitle,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = pairTitleColor,
                            modifier = Modifier.weight(1f),
                        )
                    }

                    headerExtraContent?.invoke(this)

                    if (state.riskSummary.isNotBlank()) {
                        Text(
                            text = state.riskSummary,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = state.maxSummaryLines,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    state.conductText?.takeIf { it.isNotBlank() }?.let { conduct ->
                        if (isDangerAlert) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Tag,
                                color = AutamedicaTokens.Colors.Surface,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.DangerBorder,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = conduct,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.DangerText,
                                    maxLines = state.maxConductLines,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.padding(
                                        horizontal = 10.dp,
                                        vertical = AutamedicaTokens.Spacing.Xs,
                                    ),
                                )
                            }
                        } else {
                            Text(
                                text = conduct,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                maxLines = state.maxConductLines,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    detailContent?.invoke(this)

                    val hasPrimary = !state.primaryActionLabel.isNullOrBlank() && state.onPrimaryAction != null
                    val hasSecondary = !state.secondaryActionLabel.isNullOrBlank() && state.onSecondaryAction != null
                    if (hasPrimary || hasSecondary || footerExtraContent != null) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            footerExtraContent?.invoke(this)
                            if (hasPrimary) {
                                AuButton(
                                    text = state.primaryActionLabel!!,
                                    onClick = state.onPrimaryAction!!,
                                    variant = state.primaryActionVariant,
                                    leadingIcon = state.primaryActionIcon,
                                    modifier = Modifier
                                        .then(if (hasSecondary) Modifier.weight(1f) else Modifier)
                                        .then(
                                            if (!state.primaryActionContentDescription.isNullOrBlank()) {
                                                Modifier.semantics {
                                                    contentDescription = state.primaryActionContentDescription
                                                }
                                            } else {
                                                Modifier
                                            },
                                        ),
                                )
                            }
                            if (hasSecondary) {
                                AuButton(
                                    text = state.secondaryActionLabel!!,
                                    onClick = state.onSecondaryAction!!,
                                    variant = AuButtonVariant.SECONDARY,
                                    modifier = if (hasPrimary) Modifier.weight(1f) else Modifier,
                                )
                            }
                        }
                    }
                }
            }
        }

        is VademecumCardState.RamCollapsed -> {
            AuCard(
                modifier = modifier,
                tone = AuCardTone.SUBTLE,
                shape = AutamedicaTokens.Shapes.Card,
                borderColor = AutamedicaTokens.Colors.WarningBorder,
                shadowElevation = AutamedicaTokens.Elevation.None,
                contentPadding = PaddingValues(
                    horizontal = 14.dp,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
                onClick = state.onToggleExpand,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    if (state.leadingSeverity != null && !state.leadingSeverityLabel.isNullOrBlank()) {
                        SeverityBadge(
                            label = state.leadingSeverityLabel,
                            level = state.leadingSeverity,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.Info,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.WarningContent,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                    Text(
                        text = state.summaryText,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    state.trailingLabel?.takeIf { it.isNotBlank() }?.let { trailing ->
                        Text(
                            text = trailing,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                    Icon(
                        imageVector = if (state.expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = state.expandContentDescription,
                        tint = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.size(16.dp),
                    )
                }
                if (detailContent != null) {
                    AuExpandableContent(
                        visible = state.expanded,
                        label = "VademecumRamExpand",
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            content = detailContent,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Document categories for [DocumentListCard] matching Figma 03B vivid function squircles.
 */
enum class DocumentListType {
    RECEITA,
    ATESTADO,
    LAB,
    IMAGING,
    CARDIO,
    OTHER,
    ;

    val containerColor: Color
        get() = when (this) {
            RECEITA -> AutamedicaTokens.Colors.RxVivid
            ATESTADO -> AutamedicaTokens.Colors.CertificateVivid
            LAB -> AutamedicaTokens.Colors.OrdersVivid
            IMAGING -> AutamedicaTokens.Colors.ImagingVivid
            CARDIO -> AutamedicaTokens.Colors.CardioVivid
            OTHER -> AutamedicaTokens.Colors.OtherOrdersVivid
        }

    val icon: ImageVector
        get() = when (this) {
            RECEITA -> Icons.Rounded.Medication
            ATESTADO -> Icons.Rounded.Verified
            LAB -> Icons.Rounded.Science
            IMAGING -> Icons.Rounded.CenterFocusStrong
            CARDIO -> Icons.Rounded.MonitorHeart
            OTHER -> Icons.Rounded.Layers
        }
}

/**
 * Canonical clinical document list card (Figma 03B · DocumentListCard):
 * 40 dp vivid function squircle, clean title/subtitle without resting CPF/DNI clutter,
 * trailing [SeverityBadge], and optional detail slots to preserve rich clinical actions.
 *
 * When [expanded] is provided, the card stays compact at rest (allowing >= 5 documents visible per
 * viewport without text overlap) and smoothly reveals [topContent]/[bodyContent] using
 * [AuExpandableContent] when tapped.
 */
@Composable
fun DocumentListCard(
    type: DocumentListType,
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    statusLabel: String? = null,
    statusLevel: SeverityBadgeLevel = SeverityBadgeLevel.INFO,
    borderColor: Color = AutamedicaTokens.Colors.Border,
    expanded: Boolean? = null,
    expandStateDescription: String? = null,
    onClick: (() -> Unit)? = null,
    topContent: (@Composable ColumnScope.() -> Unit)? = null,
    trailingBadge: (@Composable () -> Unit)? = null,
    bodyContent: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val isCollapsible = expanded != null
    val isExpanded = expanded == true
    val cardModifier = if (isCollapsible) {
        modifier.semantics {
            selected = isExpanded
            if (!expandStateDescription.isNullOrBlank()) {
                stateDescription = expandStateDescription
            }
        }
    } else {
        modifier
    }

    AuCard(
        modifier = cardModifier,
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        borderColor = borderColor,
        shadowElevation = AutamedicaTokens.Elevation.Card,
        contentPadding = PaddingValues(
            horizontal = 12.dp,
            vertical = if (isCollapsible) AutamedicaTokens.Spacing.Xs else AutamedicaTokens.Spacing.Sm,
        ),
        onClick = onClick,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(if (isCollapsible) AutamedicaTokens.Spacing.Xs else AutamedicaTokens.Spacing.Sm)) {
            if (!isCollapsible && topContent != null) {
                topContent()
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(if (isCollapsible) 36.dp else 40.dp)
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(type.containerColor),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = type.icon,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.OnDanger,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = title,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    subtitle?.takeIf { it.isNotBlank() }?.let { sub ->
                        Text(
                            text = sub,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    when {
                        trailingBadge != null -> trailingBadge()
                        !statusLabel.isNullOrBlank() -> SeverityBadge(
                            label = statusLabel,
                            level = statusLevel,
                        )
                    }
                    if (isCollapsible) {
                        Icon(
                            imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }

            if (isCollapsible) {
                AuExpandableContent(
                    visible = isExpanded,
                    label = "DocumentListCardDetail",
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        HorizontalDivider(
                            thickness = AutamedicaTokens.Sizing.BorderHairline,
                            color = AutamedicaTokens.Colors.Border,
                        )
                        topContent?.invoke(this)
                        bodyContent?.invoke(this)
                    }
                }
            } else {
                bodyContent?.invoke(this)
            }
        }
    }
}

/**
 * Domain CTA variants for [StickySubmitBar] matching Figma 03B · StickySubmitBar.
 */
enum class StickySubmitVariant {
    RECEITA,
    ATESTADO,
    PEDIDO,
    SKY_ACTION,
    ;

    val buttonVariant: AuButtonVariant
        get() = when (this) {
            RECEITA -> AuButtonVariant.PRIMARY_RECEITA
            ATESTADO -> AuButtonVariant.PRIMARY_ATESTADO
            PEDIDO -> AuButtonVariant.PRIMARY_PEDIDO
            SKY_ACTION -> AuButtonVariant.SKY_ACTION
        }
}

/**
 * Canonical bottom sticky submit bar (Figma 03B · StickySubmitBar): pure white surface,
 * top hairline divider, card elevation, optional blocking-reason line, and dominant 52 dp CTA.
 */
@Composable
fun StickySubmitBar(
    ctaText: String,
    onCtaClick: () -> Unit,
    modifier: Modifier = Modifier,
    contentModifier: Modifier = Modifier,
    variant: StickySubmitVariant = StickySubmitVariant.RECEITA,
    enabled: Boolean = true,
    isLoading: Boolean = false,
    isBlocked: Boolean = false,
    blockingReason: String? = null,
    onBlockingReasonClick: (() -> Unit)? = null,
    leadingIcon: ImageVector? = null,
    headerContent: (@Composable ColumnScope.() -> Unit)? = null,
) {
    Surface(
        color = AutamedicaTokens.Colors.Surface,
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = AutamedicaTokens.Colors.Border,
            )
            Column(
                modifier = contentModifier
                    .fillMaxWidth()
                    .padding(
                        horizontal = AutamedicaTokens.Spacing.Md,
                        vertical = AutamedicaTokens.Spacing.Sm,
                    ),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                headerContent?.invoke(this)

                if (!blockingReason.isNullOrBlank()) {
                    val reasonModifier = if (onBlockingReasonClick != null) {
                        Modifier
                            .fillMaxWidth()
                            .minimumInteractiveComponentSize()
                            .clickable(onClick = onBlockingReasonClick)
                    } else {
                        Modifier.fillMaxWidth()
                    }
                    Row(
                        modifier = reasonModifier,
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Warning,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.DangerVivid,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = blockingReason,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.DangerText,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                AuButton(
                    text = ctaText,
                    onClick = onCtaClick,
                    variant = variant.buttonVariant,
                    enabled = enabled,
                    isLoading = isLoading,
                    isBlocked = isBlocked,
                    leadingIcon = leadingIcon,
                    minHeight = 52.dp,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
