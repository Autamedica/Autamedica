package com.autamedica.android.presentation.common

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.draw.clip
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

/**
 * Canonical Figma button variants (file 6DprZ1ick6ODeG9iwEVFxp, 03A · Button).
 * Every foreground/background pair satisfies WCAG 2.1 AA (>= 4.5:1) with zero navy or amber.
 */
enum class AuButtonVariant {
    /** Primary celeste CTA for Prescriptions & main app actions. */
    PRIMARY_RECEITA,

    /** Vivid green CTA for Medical Certificates. */
    PRIMARY_ATESTADO,

    /** Vivid violet CTA for Medical Orders / Laboratory requests. */
    PRIMARY_PEDIDO,

    /** High-contrast sky-action CTA for secondary retries & verification links. */
    SKY_ACTION,

    /** Neutral outlined button on pure white canvas. */
    SECONDARY,

    /** Solid vivid crimson CTA for destructive or critical clinical swap actions. */
    DANGER_SOLID,

    /** Borderless text action with >= 48 dp touch target. */
    TEXT,
    ;

    val containerColor: Color
        get() = when (this) {
            PRIMARY_RECEITA -> AutamedicaTokens.Colors.BrandCeleste
            PRIMARY_ATESTADO -> AutamedicaTokens.Colors.CertificateBright
            PRIMARY_PEDIDO -> AutamedicaTokens.Colors.OrdersVivid
            SKY_ACTION -> AutamedicaTokens.Colors.SkyAction
            SECONDARY -> AutamedicaTokens.Colors.Surface
            DANGER_SOLID -> AutamedicaTokens.Colors.DangerVivid
            TEXT -> Color.Transparent
        }

    val contentColor: Color
        get() = when (this) {
            PRIMARY_RECEITA -> AutamedicaTokens.Colors.OnBrandCeleste
            PRIMARY_ATESTADO -> AutamedicaTokens.Colors.TextPrimary
            PRIMARY_PEDIDO -> AutamedicaTokens.Colors.OnDanger
            SKY_ACTION -> AutamedicaTokens.Colors.OnSkyAction
            SECONDARY -> AutamedicaTokens.Colors.TextPrimary
            DANGER_SOLID -> AutamedicaTokens.Colors.OnDanger
            TEXT -> AutamedicaTokens.Colors.SkyAction
        }

    val borderColor: Color?
        get() = when (this) {
            SECONDARY -> AutamedicaTokens.Colors.BorderStrong
            else -> null
        }

    val borderWidth: Dp
        get() = when (this) {
            SECONDARY -> AutamedicaTokens.Sizing.BorderInteractive
            else -> 0.dp
        }
}

/**
 * Canonical AutaMedica button enforcing >= 48 dp touch target, Inter Label/Button typography,
 * WCAG AA contrast, loading indicator, and clickable blocked-gate presentation.
 */
@Composable
fun AuButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: AuButtonVariant = AuButtonVariant.PRIMARY_RECEITA,
    enabled: Boolean = true,
    isLoading: Boolean = false,
    isBlocked: Boolean = false,
    leadingIcon: ImageVector? = null,
    shape: Shape = AutamedicaTokens.Shapes.Card,
    minHeight: Dp = AutamedicaTokens.Sizing.ButtonHeight,
    borderColorOverride: Color? = null,
    contentColorOverride: Color? = null,
    contentPadding: PaddingValues = PaddingValues(
        horizontal = AutamedicaTokens.Spacing.Md,
        vertical = AutamedicaTokens.Spacing.Sm,
    ),
    maxLines: Int = 1,
    showTextWhileLoading: Boolean = true,
) {
    val effectiveEnabled = enabled && !isLoading
    val useDisabledLook = !enabled || isBlocked

    val resolvedContent: @Composable RowScope.(Color) -> Unit = { spinnerColor ->
        if (isLoading) {
            CircularProgressIndicator(
                color = spinnerColor,
                strokeWidth = 2.dp,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            if (showTextWhileLoading && text.isNotBlank()) {
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            }
        } else if (leadingIcon != null) {
            Icon(
                imageVector = leadingIcon,
                contentDescription = null,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        }
        if ((!isLoading || showTextWhileLoading) && text.isNotBlank()) {
            Text(
                text = text,
                style = AutamedicaTokens.Typography.LabelButton,
                maxLines = maxLines,
                softWrap = maxLines > 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
    }

    when (variant) {
        AuButtonVariant.TEXT -> {
            val ink = contentColorOverride ?: variant.contentColor
            TextButton(
                onClick = onClick,
                enabled = effectiveEnabled,
                shape = shape,
                colors = ButtonDefaults.textButtonColors(
                    contentColor = ink,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
                contentPadding = contentPadding,
                modifier = modifier
                    .minimumInteractiveComponentSize()
                    .heightIn(min = minHeight),
            ) {
                resolvedContent(if (effectiveEnabled) ink else AutamedicaTokens.Colors.DisabledContent)
            }
        }

        AuButtonVariant.SECONDARY -> {
            val ink = contentColorOverride ?: variant.contentColor
            val strokeColor = if (useDisabledLook) {
                AutamedicaTokens.Colors.DisabledBorder
            } else {
                borderColorOverride ?: variant.borderColor ?: AutamedicaTokens.Colors.BorderStrong
            }
            OutlinedButton(
                onClick = onClick,
                enabled = effectiveEnabled,
                shape = shape,
                border = BorderStroke(variant.borderWidth, strokeColor),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = if (useDisabledLook) {
                        AutamedicaTokens.Colors.DisabledSurface
                    } else {
                        variant.containerColor
                    },
                    contentColor = if (useDisabledLook) {
                        AutamedicaTokens.Colors.DisabledContent
                    } else {
                        ink
                    },
                    disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
                contentPadding = contentPadding,
                modifier = modifier
                    .minimumInteractiveComponentSize()
                    .heightIn(min = minHeight),
            ) {
                resolvedContent(if (useDisabledLook) AutamedicaTokens.Colors.DisabledContent else ink)
            }
        }

        AuButtonVariant.PRIMARY_RECEITA,
        AuButtonVariant.PRIMARY_ATESTADO,
        AuButtonVariant.PRIMARY_PEDIDO,
        AuButtonVariant.SKY_ACTION,
        AuButtonVariant.DANGER_SOLID, -> {
            val container = if (useDisabledLook) {
                AutamedicaTokens.Colors.DisabledSurface
            } else {
                variant.containerColor
            }
            val content = if (useDisabledLook) {
                AutamedicaTokens.Colors.DisabledContent
            } else {
                contentColorOverride ?: variant.contentColor
            }
            val border = if (useDisabledLook) {
                BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.DisabledBorder,
                )
            } else {
                null
            }
            Button(
                onClick = onClick,
                enabled = effectiveEnabled,
                shape = shape,
                border = border,
                colors = ButtonDefaults.buttonColors(
                    containerColor = container,
                    contentColor = content,
                    disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
                contentPadding = contentPadding,
                modifier = modifier
                    .minimumInteractiveComponentSize()
                    .heightIn(min = minHeight),
            ) {
                resolvedContent(if (effectiveEnabled) content else AutamedicaTokens.Colors.DisabledContent)
            }
        }
    }
}

/**
 * Canonical Figma text input (03A · TextField): external high-contrast label, 12 dp radius,
 * >= 48 dp height, crisp Default / Filled / Focused / Error / Disabled borders, and accessible error text.
 */
@Composable
fun AuTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    fieldModifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String? = null,
    helperText: String? = null,
    errorText: String? = null,
    isError: Boolean = !errorText.isNullOrBlank(),
    enabled: Boolean = true,
    readOnly: Boolean = false,
    singleLine: Boolean = true,
    minLines: Int = 1,
    maxLines: Int = if (singleLine) 1 else Int.MAX_VALUE,
    leadingIcon: (@Composable () -> Unit)? = null,
    trailingIcon: (@Composable () -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
    val restingBorder = if (value.isNotEmpty()) {
        AutamedicaTokens.Colors.BorderInteractive
    } else {
        AutamedicaTokens.Colors.BorderStrong
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
    ) {
        if (!label.isNullOrBlank()) {
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = if (isError) {
                    AutamedicaTokens.Colors.DangerText
                } else {
                    AutamedicaTokens.Colors.TextSecondary
                },
            )
        }

        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = fieldModifier
                .fillMaxWidth()
                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
            enabled = enabled,
            readOnly = readOnly,
            textStyle = AutamedicaTokens.Typography.Body,
            placeholder = placeholder?.let { hint ->
                {
                    Text(
                        text = hint,
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            },
            leadingIcon = leadingIcon,
            trailingIcon = trailingIcon,
            isError = isError,
            singleLine = singleLine,
            minLines = minLines,
            maxLines = maxLines,
            keyboardOptions = keyboardOptions,
            keyboardActions = keyboardActions,
            shape = AutamedicaTokens.Shapes.Card,
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                disabledTextColor = AutamedicaTokens.Colors.DisabledContent,
                errorTextColor = AutamedicaTokens.Colors.TextPrimary,
                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                errorContainerColor = AutamedicaTokens.Colors.Surface,
                focusedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
                unfocusedBorderColor = restingBorder,
                disabledBorderColor = AutamedicaTokens.Colors.DisabledBorder,
                errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
                cursorColor = AutamedicaTokens.Colors.SkyAction,
                errorCursorColor = AutamedicaTokens.Colors.DangerVivid,
            ),
        )

        if (isError && !errorText.isNullOrBlank()) {
            Text(
                text = errorText,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.DangerText,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        } else if (!helperText.isNullOrBlank()) {
            Text(
                text = helperText,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
        }
    }
}

/**
 * Semantic container tones for [AuCard].
 */
enum class AuCardTone {
    /** White surface with hairline neutral border and subtle card elevation. */
    DEFAULT,

    /** Soft neutral fill without elevation for grouped secondary content. */
    SUBTLE,

    /** White surface with strong border and card elevation (e.g. safe vademecum cards). */
    ELEVATED,

    /** Rose tint with 2 dp vivid crimson border for clinical blocking alerts. */
    DANGER,

    /** Soft mint surface with green border for verified safe banners. */
    SUCCESS,
    ;

    val containerColor: Color
        get() = when (this) {
            DEFAULT, ELEVATED -> AutamedicaTokens.Colors.Surface
            SUBTLE -> AutamedicaTokens.Colors.SurfaceSubtle
            DANGER -> AutamedicaTokens.Colors.DangerTint
            SUCCESS -> AutamedicaTokens.Colors.CertificateTint
        }

    val borderColor: Color
        get() = when (this) {
            DEFAULT, SUBTLE -> AutamedicaTokens.Colors.Border
            ELEVATED -> AutamedicaTokens.Colors.BorderStrong
            DANGER -> AutamedicaTokens.Colors.DangerVivid
            SUCCESS -> AutamedicaTokens.Colors.SuccessBorder
        }

    val borderWidth: Dp
        get() = when (this) {
            DANGER -> 2.dp
            else -> AutamedicaTokens.Sizing.BorderHairline
        }

    val defaultElevation: Dp
        get() = when (this) {
            DEFAULT, ELEVATED -> AutamedicaTokens.Elevation.Card
            SUBTLE, DANGER, SUCCESS -> AutamedicaTokens.Elevation.None
        }
}

/**
 * Canonical card container backed by [AutamedicaTokens] surfaces, borders, shapes, and elevation.
 */
@Composable
fun AuCard(
    modifier: Modifier = Modifier,
    tone: AuCardTone = AuCardTone.DEFAULT,
    shape: Shape = AutamedicaTokens.Shapes.Dialog,
    borderColor: Color? = null,
    borderWidth: Dp? = null,
    shadowElevation: Dp? = null,
    contentPadding: PaddingValues = PaddingValues(AutamedicaTokens.Spacing.Md),
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val stroke = BorderStroke(
        width = borderWidth ?: tone.borderWidth,
        color = borderColor ?: tone.borderColor,
    )
    val elevation = shadowElevation ?: tone.defaultElevation

    if (onClick != null) {
        Surface(
            onClick = onClick,
            modifier = modifier
                .fillMaxWidth()
                .minimumInteractiveComponentSize(),
            shape = shape,
            color = tone.containerColor,
            border = stroke,
            shadowElevation = elevation,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(contentPadding),
                content = content,
            )
        }
    } else {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            color = tone.containerColor,
            border = stroke,
            shadowElevation = elevation,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(contentPadding),
                content = content,
            )
        }
    }
}

/**
 * Trailing action variants for [AuTopAppBar] matching Figma 03A · TopAppBar (None / Info / Plus).
 */
sealed interface AuTopAppBarAction {
    data object None : AuTopAppBarAction

    data class Info(
        val contentDescription: String,
        val onClick: () -> Unit,
    ) : AuTopAppBarAction

    data class Plus(
        val label: String,
        val onClick: () -> Unit,
    ) : AuTopAppBarAction
}

/**
 * Canonical clean top app bar (03A · TopAppBar): pure white canvas, Inter Heading/Page 22/28 bold
 * title without bureaucratic subtitles, 40 dp circular subtle back button inside >= 48 dp touch
 * target, optional Info/Plus action, and hairline bottom divider.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuTopAppBar(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    backContentDescription: String? = null,
    action: AuTopAppBarAction = AuTopAppBarAction.None,
    extraActions: (@Composable RowScope.() -> Unit)? = null,
    showDivider: Boolean = true,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        TopAppBar(
            title = {
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            },
            navigationIcon = {
                if (onBack != null) {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            modifier = Modifier.size(40.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                    contentDescription = backContentDescription,
                                    tint = AutamedicaTokens.Colors.TextPrimary,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                            }
                        }
                    }
                }
            },
            actions = {
                when (action) {
                    AuTopAppBarAction.None -> Unit
                    is AuTopAppBarAction.Info -> {
                        IconButton(
                            onClick = action.onClick,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = AutamedicaTokens.Colors.SurfaceSubtle,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.Border,
                                ),
                                modifier = Modifier.size(40.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.Info,
                                        contentDescription = action.contentDescription,
                                        tint = AutamedicaTokens.Colors.TextSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                    }
                    is AuTopAppBarAction.Plus -> {
                        Surface(
                            onClick = action.onClick,
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                            modifier = Modifier
                                .padding(end = AutamedicaTokens.Spacing.Xs)
                                .minimumInteractiveComponentSize(),
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                    vertical = AutamedicaTokens.Spacing.Xs,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Add,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.OnBrandCeleste,
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    text = action.label,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.OnBrandCeleste,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }
                extraActions?.invoke(this)
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = AutamedicaTokens.Colors.Background,
            ),
        )
        if (showDivider) {
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = AutamedicaTokens.Colors.Border,
            )
        }
    }
}

/**
 * Canonical clinical severity & document status levels (03A · SeverityBadge).
 */
enum class SeverityBadgeLevel {
    /** Solid vivid crimson pill with white ink for contraindications & critical blocks. */
    CONTRAINDICATED,

    /** Rose pill with vivid crimson border and dark red ink for major alerts or cancelled docs. */
    MAJOR,

    /** Mint pill with green border and dark green ink for safe / clear / emitted status. */
    SAFE,

    /** Soft celeste pill with sky border and dark sky ink for active / vigente status. */
    INFO,

    /** Soft violet pill with violet border and dark violet ink for open orders / drafts. */
    VIOLET,

    /** Neutral muted pill with dark ink for moderate, duplication, ADR, or expired status. */
    NEUTRAL,
    ;

    val containerColor: Color
        get() = when (this) {
            CONTRAINDICATED -> AutamedicaTokens.Colors.DangerVivid
            MAJOR -> AutamedicaTokens.Colors.DangerTint
            SAFE -> AutamedicaTokens.Colors.CertificateTint
            INFO -> AutamedicaTokens.Colors.RxSurface
            VIOLET -> AutamedicaTokens.Colors.OrdersSurface
            NEUTRAL -> AutamedicaTokens.Colors.SurfaceMuted
        }

    val contentColor: Color
        get() = when (this) {
            CONTRAINDICATED -> AutamedicaTokens.Colors.OnDanger
            MAJOR -> AutamedicaTokens.Colors.DangerText
            SAFE -> AutamedicaTokens.Colors.CertificateText
            INFO -> AutamedicaTokens.Colors.RxText
            VIOLET -> AutamedicaTokens.Colors.OrdersText
            NEUTRAL -> AutamedicaTokens.Colors.TextPrimary
        }

    val borderColor: Color?
        get() = when (this) {
            CONTRAINDICATED -> null
            MAJOR -> AutamedicaTokens.Colors.DangerVivid
            SAFE -> AutamedicaTokens.Colors.SuccessBorder
            INFO -> AutamedicaTokens.Colors.RxBorder
            VIOLET -> AutamedicaTokens.Colors.OrdersBorder
            NEUTRAL -> AutamedicaTokens.Colors.BorderStrong
        }

    val borderWidth: Dp
        get() = when (this) {
            CONTRAINDICATED -> 0.dp
            NEUTRAL -> AutamedicaTokens.Sizing.BorderHairline
            MAJOR, SAFE, INFO, VIOLET -> AutamedicaTokens.Sizing.BorderInteractive
        }

    val defaultIcon: ImageVector
        get() = when (this) {
            CONTRAINDICATED -> Icons.Rounded.Warning
            MAJOR -> Icons.Rounded.Warning
            SAFE -> Icons.Rounded.Check
            INFO -> Icons.Rounded.Info
            VIOLET -> Icons.Rounded.Science
            NEUTRAL -> Icons.Outlined.Info
        }
}

/**
 * Canonical pill badge pairing icon + bold 11/14 label (never color-only, never wrapped/crushed).
 */
@Composable
fun SeverityBadge(
    label: String,
    level: SeverityBadgeLevel,
    modifier: Modifier = Modifier,
    icon: ImageVector? = level.defaultIcon,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = level.containerColor,
        border = level.borderColor?.let { BorderStroke(level.borderWidth, it) },
        modifier = modifier.wrapContentWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = AutamedicaTokens.Spacing.Xxs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = level.contentColor,
                    modifier = Modifier.size(14.dp),
                )
            }
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Badge,
                color = level.contentColor,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Canonical pill filter chip governed by [AutamedicaTokens] and [AutamedicaMotion].
 * Enforces >= 48 dp touch target, single-line pill geometry, WCAG AA contrast, and domain accenting
 * (sky for Receitas/default, green for Atestados, violet for Exames, red for cancelled).
 */
@Composable
fun AuFilterChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    selectedContainerColor: Color = AutamedicaTokens.Colors.RxSurface,
    selectedContentColor: Color = AutamedicaTokens.Colors.RxText,
    selectedBorderColor: Color = AutamedicaTokens.Colors.RxVivid,
    selectedStateDescription: String? = null,
    unselectedStateDescription: String? = null,
) {
    val reducedMotion = LocalReducedMotion.current
    val containerColor by animateColorAsState(
        targetValue = if (selected) selectedContainerColor else AutamedicaTokens.Colors.Surface,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "AuFilterChipContainer",
    )
    val contentColor by animateColorAsState(
        targetValue = if (selected) selectedContentColor else AutamedicaTokens.Colors.TextSecondary,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "AuFilterChipContent",
    )
    val borderColor by animateColorAsState(
        targetValue = if (selected) selectedBorderColor else AutamedicaTokens.Colors.Border,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "AuFilterChipBorder",
    )

    Surface(
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Pill,
        color = containerColor,
        border = BorderStroke(
            width = if (selected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = borderColor,
        ),
        modifier = modifier
            .minimumInteractiveComponentSize()
            .semantics {
                role = Role.Tab
                this.selected = selected
                val stateDesc = if (selected) selectedStateDescription else unselectedStateDescription
                if (!stateDesc.isNullOrBlank()) {
                    stateDescription = stateDesc
                }
            },
    ) {
        Text(
            text = label,
            style = AutamedicaTokens.Typography.Caption,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
            color = contentColor,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Md,
                vertical = AutamedicaTokens.Spacing.Xs,
            ),
        )
    }
}

/**
 * Canonical filter bar. Defaults to wrapping [FlowRow], and supports [singleRow] = true for
 * compact single-row horizontally scrollable filter strips (e.g. clinical document hubs where
 * 5+ compact rows must stay visible without multi-row chip stacking).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AuFilterBar(
    modifier: Modifier = Modifier,
    singleRow: Boolean = false,
    contentPadding: PaddingValues = PaddingValues(0.dp),
    content: @Composable () -> Unit,
) {
    if (singleRow) {
        Row(
            modifier = modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(contentPadding),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            content()
        }
    } else {
        FlowRow(
            modifier = modifier
                .fillMaxWidth()
                .padding(contentPadding),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            content()
        }
    }
}

/**
 * Canonical single-line search input with >= 48 dp touch target, domain focus border,
 * and motion-governed clear action.
 */
@Composable
fun AuSearchField(
    query: String,
    onQueryChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    searchContentDescription: String? = null,
    clearContentDescription: String? = null,
    accentColor: Color = AutamedicaTokens.Colors.SkyAction,
) {
    val reducedMotion = LocalReducedMotion.current
    OutlinedTextField(
        value = query,
        onValueChange = onQueryChange,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
        singleLine = true,
        textStyle = AutamedicaTokens.Typography.Body,
        placeholder = {
            Text(
                text = placeholder,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        },
        leadingIcon = {
            Icon(
                imageVector = Icons.Rounded.Search,
                contentDescription = searchContentDescription,
                tint = AutamedicaTokens.Colors.TextSecondary,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
        },
        trailingIcon = {
            AnimatedVisibility(
                visible = query.isNotEmpty(),
                enter = fadeIn(AutamedicaMotion.microTween(reducedMotion)),
                exit = fadeOut(AutamedicaMotion.microTween(reducedMotion)),
                label = "AuSearchClearVisibility",
            ) {
                IconButton(
                    onClick = { onQueryChange("") },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = clearContentDescription,
                        tint = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }
        },
        shape = AutamedicaTokens.Shapes.Card,
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
            unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
            focusedContainerColor = AutamedicaTokens.Colors.Surface,
            unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
            focusedBorderColor = accentColor,
            unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
            cursorColor = accentColor,
        ),
    )
}

/**
 * Canonical extended floating action button governed by [AuButtonVariant] (preserving domain colors
 * for Receitas, Atestados, Exames, and standard sky actions) with >= 48 dp touch target.
 */
@Composable
fun AuFloatingActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: AuButtonVariant = AuButtonVariant.PRIMARY_RECEITA,
    icon: ImageVector = Icons.Rounded.Add,
) {
    ExtendedFloatingActionButton(
        onClick = onClick,
        modifier = modifier
            .minimumInteractiveComponentSize()
            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
        shape = AutamedicaTokens.Shapes.Dialog,
        containerColor = variant.containerColor,
        contentColor = variant.contentColor,
        icon = {
            Icon(
                imageVector = icon,
                contentDescription = null,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
        },
        text = {
            Text(
                text = text,
                style = AutamedicaTokens.Typography.LabelButton,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        },
    )
}

/**
 * Canonical structured list row enforcing >= 48 dp touch target when clickable, compact airy
 * alignment when read-only, crisp typography hierarchy, zero text overlap via weighted truncation,
 * and optional hairline divider.
 */
@Composable
fun AuListRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    leadingContent: (@Composable () -> Unit)? = null,
    trailingContent: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    showDivider: Boolean = false,
    contentPadding: PaddingValues = PaddingValues(
        horizontal = AutamedicaTokens.Spacing.Sm,
        vertical = AutamedicaTokens.Spacing.Xs,
    ),
) {
    val minRowHeight = if (onClick != null) AutamedicaTokens.Sizing.MinTouchTarget else 36.dp
    val rowModifier = Modifier
        .fillMaxWidth()
        .heightIn(min = minRowHeight)
        .then(
            if (onClick != null) {
                Modifier.clickable(role = Role.Button, onClick = onClick)
            } else {
                Modifier
            },
        )

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = rowModifier.padding(contentPadding),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            leadingContent?.invoke()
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
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            trailingContent?.invoke()
        }
        if (showDivider) {
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = AutamedicaTokens.Colors.Border,
            )
        }
    }
}

/**
 * Canonical segmented tab bar container used across document and consultation hubs.
 * Keeps equal segment height and clean neutral housing so per-segment semantic colors stand out.
 */
@Composable
fun AuSegmentedBar(
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.SurfaceMuted,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .selectableGroup()
                .height(IntrinsicSize.Min)
                .padding(AutamedicaTokens.Spacing.Xxs),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            content = content,
        )
    }
}

/**
 * Canonical segmented tab item with semantic domain colors (sky for Receitas, green for Atestados,
 * violet for Exames, cobalt for Imaging/Consultations) and motion-governed selection transitions.
 */
@Composable
fun AuSegmentedTab(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    unselectedIcon: ImageVector = icon,
    activeSurfaceColor: Color = AutamedicaTokens.Colors.RxSurface,
    activeBorderColor: Color = AutamedicaTokens.Colors.RxBorder,
    activeIconColor: Color = AutamedicaTokens.Colors.RxVivid,
    activeTextColor: Color = AutamedicaTokens.Colors.RxText,
    horizontalLayout: Boolean = false,
    minHeight: Dp = 56.dp,
    selectedStateDescription: String? = null,
    unselectedStateDescription: String? = null,
) {
    val reducedMotion = LocalReducedMotion.current
    val surfaceColor by animateColorAsState(
        targetValue = if (selected) activeSurfaceColor else Color.Transparent,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "AuSegmentedTabSurface",
    )
    val iconColor by animateColorAsState(
        targetValue = if (selected) activeIconColor else AutamedicaTokens.Colors.TextSecondary,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "AuSegmentedTabIcon",
    )
    val textColor by animateColorAsState(
        targetValue = if (selected) activeTextColor else AutamedicaTokens.Colors.TextSecondary,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "AuSegmentedTabText",
    )

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        color = surfaceColor,
        border = if (selected) BorderStroke(AutamedicaTokens.Sizing.BorderInteractive, activeBorderColor) else null,
        shadowElevation = if (selected) AutamedicaTokens.Elevation.Subtle else AutamedicaTokens.Elevation.None,
        modifier = modifier
            .fillMaxHeight()
            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
            .heightIn(min = minHeight)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .semantics {
                val desc = if (selected) selectedStateDescription else unselectedStateDescription
                if (!desc.isNullOrBlank()) {
                    stateDescription = desc
                }
            },
    ) {
        if (horizontalLayout) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = if (selected) icon else unselectedIcon,
                    contentDescription = null,
                    tint = iconColor,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = label,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = textColor,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Xxs, vertical = AutamedicaTokens.Spacing.Xs),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Icon(
                    imageVector = if (selected) icon else unselectedIcon,
                    contentDescription = null,
                    tint = iconColor,
                    modifier = Modifier.size(20.dp),
                )
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = label,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                    color = textColor,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
