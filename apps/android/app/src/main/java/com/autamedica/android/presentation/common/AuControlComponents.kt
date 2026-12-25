package com.autamedica.android.presentation.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Canonical Figma toggle switch backed by [AutamedicaTokens] (sky-blue default track or semantic
 * domain override, pure white thumb, accessible unchecked outline, >= 48 dp touch target).
 */
@Composable
fun AuSwitch(
    checked: Boolean,
    onCheckedChange: ((Boolean) -> Unit)?,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    thumbContent: (@Composable () -> Unit)? = null,
    checkedTrackColor: Color = AutamedicaTokens.Colors.SkyAction,
    uncheckedTrackColor: Color = AutamedicaTokens.Colors.BorderStrong,
) {
    val interactiveModifier = if (onCheckedChange != null) {
        modifier.minimumInteractiveComponentSize()
    } else {
        modifier
    }

    Switch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        modifier = interactiveModifier,
        enabled = enabled,
        thumbContent = thumbContent,
        colors = SwitchDefaults.colors(
            checkedThumbColor = AutamedicaTokens.Colors.Surface,
            checkedTrackColor = checkedTrackColor,
            checkedBorderColor = Color.Transparent,
            uncheckedThumbColor = AutamedicaTokens.Colors.Surface,
            uncheckedTrackColor = uncheckedTrackColor,
            uncheckedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
            disabledCheckedThumbColor = AutamedicaTokens.Colors.Surface,
            disabledCheckedTrackColor = AutamedicaTokens.Colors.DisabledBorder,
            disabledUncheckedThumbColor = AutamedicaTokens.Colors.Surface,
            disabledUncheckedTrackColor = AutamedicaTokens.Colors.DisabledSurface,
            disabledUncheckedBorderColor = AutamedicaTokens.Colors.DisabledBorder,
        ),
    )
}

/**
 * Canonical Figma checkbox backed by [AutamedicaTokens] sky-blue active fill, accessible
 * unchecked outline (>= 3:1), and explicit disabled state tokens.
 */
@Composable
fun AuCheckbox(
    checked: Boolean,
    onCheckedChange: ((Boolean) -> Unit)?,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    checkedColor: Color = AutamedicaTokens.Colors.SkyAction,
    checkmarkColor: Color = AutamedicaTokens.Colors.OnSkyAction,
    uncheckedColor: Color = AutamedicaTokens.Colors.BorderInteractive,
) {
    val interactiveModifier = if (onCheckedChange != null) {
        modifier.minimumInteractiveComponentSize()
    } else {
        modifier
    }

    Checkbox(
        checked = checked,
        onCheckedChange = onCheckedChange,
        modifier = interactiveModifier,
        enabled = enabled,
        colors = CheckboxDefaults.colors(
            checkedColor = checkedColor,
            uncheckedColor = uncheckedColor,
            checkmarkColor = checkmarkColor,
            disabledCheckedColor = AutamedicaTokens.Colors.DisabledContent,
            disabledUncheckedColor = AutamedicaTokens.Colors.DisabledBorder,
            disabledIndeterminateColor = AutamedicaTokens.Colors.DisabledContent,
        ),
    )
}

/**
 * Canonical Figma radio button backed by [AutamedicaTokens] sky-blue active indicator and
 * accessible neutral outline.
 */
@Composable
fun AuRadioButton(
    selected: Boolean,
    onClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    selectedColor: Color = AutamedicaTokens.Colors.SkyAction,
) {
    val interactiveModifier = if (onClick != null) {
        modifier.minimumInteractiveComponentSize()
    } else {
        modifier
    }

    RadioButton(
        selected = selected,
        onClick = onClick,
        modifier = interactiveModifier,
        enabled = enabled,
        colors = RadioButtonDefaults.colors(
            selectedColor = selectedColor,
            unselectedColor = AutamedicaTokens.Colors.BorderInteractive,
            disabledSelectedColor = AutamedicaTokens.Colors.DisabledContent,
            disabledUnselectedColor = AutamedicaTokens.Colors.DisabledBorder,
        ),
    )
}

/**
 * Semantic accent palettes for [AuFilterChip] matching Figma 03A / 04 Piloto Emisión.
 * Every selected pair guarantees WCAG 2.1 AA contrast (>= 4.5:1) with zero navy or amber.
 */
enum class AuFilterChipAccent {
    /** Default clinical sky-blue filter chip (`RxSurface` + `RxText`). */
    SKY,

    /** Solid sky-action selected chip (`SkyAction` + `OnSkyAction`). */
    SKY_SOLID,

    /** Certificate bright green selection chip (`CertificateBright` + `TextPrimary`). */
    CERTIFICATE,

    /** Soft certificate mint filter chip (`CertificateTint` + `CertificateText`). */
    CERTIFICATE_SOFT,

    /** Medical orders soft violet filter chip (`OrdersSurface` + `OrdersText`). */
    ORDER_SOFT,

    /** Medical orders solid violet chip (`OrdersVivid` + `OnDanger` white ink). */
    ORDER_SOLID,

    /** Neutral muted selection chip (`SurfaceMuted` + `TextPrimary`). */
    NEUTRAL,

    /** Clinical danger filter chip (`DangerSurface` + `DangerText`). */
    DANGER,
    ;

    val selectedContainerColor: Color
        get() = when (this) {
            SKY -> AutamedicaTokens.Colors.RxSurface
            SKY_SOLID -> AutamedicaTokens.Colors.SkyAction
            CERTIFICATE -> AutamedicaTokens.Colors.CertificateBright
            CERTIFICATE_SOFT -> AutamedicaTokens.Colors.CertificateTint
            ORDER_SOFT -> AutamedicaTokens.Colors.OrdersSurface
            ORDER_SOLID -> AutamedicaTokens.Colors.OrdersVivid
            NEUTRAL -> AutamedicaTokens.Colors.SurfaceMuted
            DANGER -> AutamedicaTokens.Colors.DangerSurface
        }

    val selectedContentColor: Color
        get() = when (this) {
            SKY -> AutamedicaTokens.Colors.RxText
            SKY_SOLID -> AutamedicaTokens.Colors.OnSkyAction
            CERTIFICATE -> AutamedicaTokens.Colors.TextPrimary
            CERTIFICATE_SOFT -> AutamedicaTokens.Colors.CertificateText
            ORDER_SOFT -> AutamedicaTokens.Colors.OrdersText
            ORDER_SOLID -> AutamedicaTokens.Colors.OnDanger
            NEUTRAL -> AutamedicaTokens.Colors.TextPrimary
            DANGER -> AutamedicaTokens.Colors.DangerText
        }

    val selectedBorderColor: Color
        get() = when (this) {
            SKY -> AutamedicaTokens.Colors.RxBorder
            SKY_SOLID -> AutamedicaTokens.Colors.SkyAction
            CERTIFICATE -> AutamedicaTokens.Colors.CertificateVivid
            CERTIFICATE_SOFT -> AutamedicaTokens.Colors.CertificateVivid
            ORDER_SOFT -> AutamedicaTokens.Colors.OrdersVivid
            ORDER_SOLID -> AutamedicaTokens.Colors.OrdersVivid
            NEUTRAL -> AutamedicaTokens.Colors.BorderStrong
            DANGER -> AutamedicaTokens.Colors.DangerVivid
        }
}

/**
 * Canonical Figma filter chip enforcing >= 48 dp touch target, WCAG AA contrast,
 * crisp hairline/interactive borders, and domain semantic accents.
 */
@Composable
fun AuFilterChip(
    selected: Boolean,
    onClick: () -> Unit,
    label: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    accent: AuFilterChipAccent = AuFilterChipAccent.SKY,
    leadingIcon: (@Composable () -> Unit)? = null,
    trailingIcon: (@Composable () -> Unit)? = null,
    shape: Shape = AutamedicaTokens.Shapes.Pill,
    containerColor: Color = AutamedicaTokens.Colors.Surface,
    labelColor: Color = AutamedicaTokens.Colors.TextPrimary,
    iconColor: Color = AutamedicaTokens.Colors.TextSecondary,
    selectedContainerColor: Color = accent.selectedContainerColor,
    selectedLabelColor: Color = accent.selectedContentColor,
    selectedIconColor: Color = accent.selectedContentColor,
    borderColor: Color = AutamedicaTokens.Colors.Border,
    selectedBorderColor: Color = accent.selectedBorderColor,
    border: BorderStroke? = null,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = label,
        modifier = modifier
            .minimumInteractiveComponentSize()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
        enabled = enabled,
        leadingIcon = leadingIcon,
        trailingIcon = trailingIcon,
        shape = shape,
        colors = FilterChipDefaults.filterChipColors(
            containerColor = containerColor,
            labelColor = labelColor,
            iconColor = iconColor,
            disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
            disabledLabelColor = AutamedicaTokens.Colors.DisabledContent,
            disabledLeadingIconColor = AutamedicaTokens.Colors.DisabledContent,
            selectedContainerColor = selectedContainerColor,
            selectedLabelColor = selectedLabelColor,
            selectedLeadingIconColor = selectedIconColor,
            selectedTrailingIconColor = selectedIconColor,
        ),
        border = border ?: FilterChipDefaults.filterChipBorder(
            enabled = enabled,
            selected = selected,
            borderColor = borderColor,
            selectedBorderColor = selectedBorderColor,
            disabledBorderColor = AutamedicaTokens.Colors.DisabledBorder,
            disabledSelectedBorderColor = AutamedicaTokens.Colors.DisabledBorder,
            borderWidth = AutamedicaTokens.Sizing.BorderHairline,
            selectedBorderWidth = AutamedicaTokens.Sizing.BorderInteractive,
        ),
    )
}
