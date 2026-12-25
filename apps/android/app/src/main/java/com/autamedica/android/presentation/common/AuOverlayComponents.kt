package com.autamedica.android.presentation.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetState
import androidx.compose.material3.SnackbarData
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Canonical Figma dialog contract wrapping Material3 [AlertDialog] on pure white surface,
 * 16 dp corner radius, Inter typography tokens, and zero Material tonal tint wash.
 */
@Composable
fun AuDialog(
    onDismissRequest: () -> Unit,
    confirmButton: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    dismissButton: (@Composable () -> Unit)? = null,
    icon: (@Composable () -> Unit)? = null,
    title: (@Composable () -> Unit)? = null,
    text: (@Composable () -> Unit)? = null,
    shape: Shape = AutamedicaTokens.Shapes.Dialog,
    containerColor: Color = AutamedicaTokens.Colors.Surface,
    iconContentColor: Color = AutamedicaTokens.Colors.SkyAction,
    titleContentColor: Color = AutamedicaTokens.Colors.TextPrimary,
    textContentColor: Color = AutamedicaTokens.Colors.TextSecondary,
    tonalElevation: Dp = AutamedicaTokens.Elevation.None,
    properties: DialogProperties = DialogProperties(),
) {
    AlertDialog(
        onDismissRequest = onDismissRequest,
        confirmButton = confirmButton,
        modifier = modifier,
        dismissButton = dismissButton,
        icon = icon,
        title = title,
        text = text,
        shape = shape,
        containerColor = containerColor,
        iconContentColor = iconContentColor,
        titleContentColor = titleContentColor,
        textContentColor = textContentColor,
        tonalElevation = tonalElevation,
        properties = properties,
    )
}

/**
 * Canonical destructive confirmation dialog: pure white 16 dp dialog with rose danger icon badge,
 * solid crimson confirmation button ([AuButtonVariant.DANGER_SOLID]), and neutral dismiss action.
 */
@Composable
fun AuDestructiveConfirmDialog(
    title: String,
    message: String,
    confirmLabel: String,
    dismissLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector = Icons.Rounded.Warning,
    isLoading: Boolean = false,
    confirmEnabled: Boolean = true,
    extraContent: (@Composable ColumnScope.() -> Unit)? = null,
) {
    AuDialog(
        onDismissRequest = { if (!isLoading) onDismiss() },
        modifier = modifier,
        icon = {
            Box(
                modifier = Modifier
                    .size(AutamedicaTokens.Sizing.ButtonHeight)
                    .clip(CircleShape)
                    .background(AutamedicaTokens.Colors.DangerSurface),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.DangerVivid,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
            }
        },
        title = {
            Text(
                text = title,
                style = AutamedicaTokens.Typography.Section,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                if (message.isNotBlank()) {
                    Text(
                        text = message,
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
                extraContent?.invoke(this)
            }
        },
        confirmButton = {
            AuButton(
                text = confirmLabel,
                onClick = onConfirm,
                variant = AuButtonVariant.DANGER_SOLID,
                enabled = confirmEnabled,
                isLoading = isLoading,
                shape = AutamedicaTokens.Shapes.Pill,
            )
        },
        dismissButton = {
            AuButton(
                text = dismissLabel,
                onClick = onDismiss,
                variant = AuButtonVariant.TEXT,
                enabled = !isLoading,
                contentColorOverride = AutamedicaTokens.Colors.TextSecondary,
            )
        },
    )
}

/**
 * Canonical pill drag handle for [AuModalBottomSheet].
 */
@Composable
fun AuSheetDragHandle(
    modifier: Modifier = Modifier,
    color: Color = AutamedicaTokens.Colors.BorderStrong,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = color,
        modifier = modifier
            .padding(vertical = AutamedicaTokens.Spacing.Sm)
            .size(width = 36.dp, height = 4.dp),
    ) {}
}

/**
 * Canonical Figma modal bottom sheet wrapping Material3 [ModalBottomSheet] on pure white surface,
 * 24 dp top-rounded corners ([AutamedicaTokens.Shapes.SheetTop]), and crisp neutral drag handle.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuModalBottomSheet(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    sheetState: SheetState = rememberModalBottomSheetState(),
    shape: Shape = AutamedicaTokens.Shapes.SheetTop,
    containerColor: Color = AutamedicaTokens.Colors.Surface,
    contentColor: Color = AutamedicaTokens.Colors.TextPrimary,
    scrimColor: Color = BottomSheetDefaults.ScrimColor,
    dragHandle: (@Composable () -> Unit)? = { AuSheetDragHandle() },
    content: @Composable ColumnScope.() -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        modifier = modifier,
        sheetState = sheetState,
        shape = shape,
        containerColor = containerColor,
        contentColor = contentColor,
        scrimColor = scrimColor,
        dragHandle = dragHandle,
        content = content,
    )
}

/**
 * Semantic clinical tones for [AuSnackbar] and [AuSnackbarHost] — all WCAG 2.1 AA compliant
 * on pure light surfaces with zero navy or amber.
 */
enum class AuSnackbarTone {
    DEFAULT,
    SUCCESS,
    ERROR,
    OFFLINE,
    ;

    val containerColor: Color
        get() = when (this) {
            DEFAULT -> AutamedicaTokens.Colors.Surface
            SUCCESS -> AutamedicaTokens.Colors.SuccessSurface
            ERROR -> AutamedicaTokens.Colors.DangerSurface
            OFFLINE -> AutamedicaTokens.Colors.WarningSurface
        }

    val borderColor: Color
        get() = when (this) {
            DEFAULT -> AutamedicaTokens.Colors.BorderStrong
            SUCCESS -> AutamedicaTokens.Colors.SuccessBorder
            ERROR -> AutamedicaTokens.Colors.DangerBorder
            OFFLINE -> AutamedicaTokens.Colors.WarningBorder
        }

    val iconTint: Color
        get() = when (this) {
            DEFAULT -> AutamedicaTokens.Colors.SkyAction
            SUCCESS -> AutamedicaTokens.Colors.SuccessText
            ERROR -> AutamedicaTokens.Colors.DangerText
            OFFLINE -> AutamedicaTokens.Colors.WarningContent
        }

    val contentColor: Color
        get() = AutamedicaTokens.Colors.TextPrimary

    val actionColor: Color
        get() = when (this) {
            DEFAULT, OFFLINE -> AutamedicaTokens.Colors.SkyAction
            SUCCESS -> AutamedicaTokens.Colors.SuccessText
            ERROR -> AutamedicaTokens.Colors.DangerText
        }

    val icon: ImageVector
        get() = when (this) {
            DEFAULT -> Icons.Outlined.Info
            SUCCESS -> Icons.Rounded.CheckCircle
            ERROR -> Icons.Outlined.ErrorOutline
            OFFLINE -> Icons.Outlined.CloudOff
        }
}

/**
 * Canonical Figma snackbar pairing semantic icon + readable body copy + optional action button.
 */
@Composable
fun AuSnackbar(
    snackbarData: SnackbarData,
    modifier: Modifier = Modifier,
    tone: AuSnackbarTone = AuSnackbarTone.DEFAULT,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs)
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Card,
        color = tone.containerColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, tone.borderColor),
        shadowElevation = AutamedicaTokens.Elevation.Modal,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Md,
                    vertical = AutamedicaTokens.Spacing.Sm,
                ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Icon(
                imageVector = tone.icon,
                contentDescription = null,
                tint = tone.iconTint,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Text(
                text = snackbarData.visuals.message,
                style = AutamedicaTokens.Typography.Body,
                color = tone.contentColor,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            val actionLabel = snackbarData.visuals.actionLabel
            if (!actionLabel.isNullOrBlank()) {
                AuButton(
                    text = actionLabel,
                    onClick = { snackbarData.performAction() },
                    variant = AuButtonVariant.TEXT,
                    contentColorOverride = tone.actionColor,
                )
            }
        }
    }
}

/**
 * Canonical Figma [SnackbarHost] rendering every queued snackbar through [AuSnackbar].
 */
@Composable
fun AuSnackbarHost(
    hostState: SnackbarHostState,
    modifier: Modifier = Modifier,
    tone: AuSnackbarTone = AuSnackbarTone.DEFAULT,
) {
    SnackbarHost(
        hostState = hostState,
        modifier = modifier,
    ) { data ->
        AuSnackbar(
            snackbarData = data,
            tone = tone,
        )
    }
}
