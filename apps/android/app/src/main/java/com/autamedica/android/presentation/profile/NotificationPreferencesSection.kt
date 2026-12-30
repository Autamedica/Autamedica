package com.autamedica.android.presentation.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.NotificationPreferences
import com.autamedica.android.presentation.common.AuSwitch
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
internal fun notificationPreferencesSummary(
    preferences: NotificationPreferences,
): String = when {
    preferences.emailEnabled && preferences.pushEnabled ->
        stringResource(R.string.notification_prefs_summary_both)
    preferences.emailEnabled ->
        stringResource(R.string.notification_prefs_summary_email_only)
    preferences.pushEnabled ->
        stringResource(R.string.notification_prefs_summary_push_only)
    else ->
        stringResource(R.string.notification_prefs_summary_none)
}

@Composable
internal fun NotificationPreferencesContent(
    preferences: NotificationPreferences,
    isDoctor: Boolean,
    isSaving: Boolean,
    saved: Boolean,
    errorMessage: String?,
    hasActivePushToken: Boolean,
    onToggleEmail: (Boolean) -> Unit,
    onTogglePush: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        NotificationPreferenceToggleRow(
            title = stringResource(R.string.notification_prefs_email_label),
            description = stringResource(
                if (isDoctor) R.string.notification_prefs_email_desc_doctor
                else R.string.notification_prefs_email_desc_patient,
            ),
            checked = preferences.emailEnabled,
            enabled = !isSaving,
            onCheckedChange = onToggleEmail,
        )

        HorizontalDivider(
            thickness = AutamedicaTokens.Sizing.BorderHairline,
            color = AutamedicaTokens.Colors.Border,
        )

        NotificationPreferenceToggleRow(
            title = stringResource(R.string.notification_prefs_push_label),
            description = stringResource(
                if (isDoctor) R.string.notification_prefs_push_desc_doctor
                else R.string.notification_prefs_push_desc_patient,
            ),
            checked = preferences.pushEnabled,
            enabled = !isSaving,
            onCheckedChange = onTogglePush,
        )

        Surface(
            shape = AutamedicaTokens.Shapes.Card,
            color = if (hasActivePushToken) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
            border = BorderStroke(
                width = AutamedicaTokens.Sizing.BorderHairline,
                color = if (hasActivePushToken) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
            ),
            modifier = Modifier.fillMaxWidth(),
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
                    imageVector = if (hasActivePushToken) Icons.Outlined.NotificationsActive else Icons.Outlined.Sync,
                    contentDescription = null,
                    tint = if (hasActivePushToken) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = stringResource(
                        if (hasActivePushToken) R.string.notification_prefs_device_active
                        else R.string.notification_prefs_device_pending,
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    color = if (hasActivePushToken) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                    fontWeight = FontWeight.Medium,
                )
            }
        }

        if (saved) {
            Text(
                text = stringResource(R.string.notification_prefs_saved),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.SkyAction,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }

        if (errorMessage != null) {
            Text(
                text = errorMessage.ifBlank { stringResource(R.string.notification_prefs_save_error) },
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.DangerText,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
            )
        }
    }
}

@Composable
private fun NotificationPreferenceToggleRow(
    title: String,
    description: String,
    checked: Boolean,
    enabled: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = description,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
        }

        AuSwitch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            enabled = enabled,
            checkedTrackColor = AutamedicaTokens.Colors.SkyAction,
        )
    }
}
