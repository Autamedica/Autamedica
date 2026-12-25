package com.autamedica.android.presentation.doctors.medicalorders

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.domain.model.IssuanceTwoFactorStatus
import com.autamedica.android.presentation.theme.AutamedicaTokens

private val OrderTwoFactorSkyIcon = Color(0xFF0284C7)

internal fun buildTwoFactorSetupUrl(webApiUrl: String = BuildConfig.WEB_API_URL): String =
    "${webApiUrl.trimEnd('/')}/auth/2fa"

internal fun openTwoFactorSetup(context: Context, webApiUrl: String = BuildConfig.WEB_API_URL) {
    val uri = Uri.parse(buildTwoFactorSetupUrl(webApiUrl))
    val launchedCustomTab = runCatching {
        val colorScheme = CustomTabColorSchemeParams.Builder()
            .setToolbarColor(0xFF0284C7.toInt())
            .build()
        CustomTabsIntent.Builder()
            .setDefaultColorSchemeParams(colorScheme)
            .setShowTitle(true)
            .build()
            .launchUrl(context, uri)
    }.isSuccess
    if (!launchedCustomTab) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
        }
    }
}

@Composable
internal fun RefreshTwoFactorOnReturn(onResumeReturn: () -> Unit) {
    val owner = LocalLifecycleOwner.current
    val currentCallback = rememberUpdatedState(onResumeReturn)
    val hasResumed = rememberSaveable { mutableStateOf(false) }
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (hasResumed.value) currentCallback.value()
                hasResumed.value = true
            }
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
}

@Composable
internal fun OrderTwoFactorSetupCard(
    status: IssuanceTwoFactorStatus,
    isChecking: Boolean,
    draftProtectedNote: Boolean,
    onActivateClick: () -> Unit,
    onVerifyClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isRevoked = status == IssuanceTwoFactorStatus.REVOKED
    val titleRes = if (isRevoked) {
        R.string.doctor_orders_2fa_title_revoked
    } else {
        R.string.doctor_orders_2fa_title_not_enrolled
    }
    val bodyRes = when {
        isRevoked && draftProtectedNote -> R.string.doctor_orders_2fa_body_revoked_draft
        isRevoked -> R.string.doctor_orders_2fa_body_revoked
        draftProtectedNote -> R.string.doctor_orders_2fa_body_not_enrolled_draft
        else -> R.string.doctor_orders_2fa_body_not_enrolled
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                    modifier = Modifier.size(40.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.VerifiedUser,
                            contentDescription = null,
                            tint = OrderTwoFactorSkyIcon,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.Colors.RxSurface,
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_orders_2fa_badge),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.SkyAction,
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Xs,
                                vertical = 2.dp,
                            ),
                        )
                    }
                    Text(
                        text = stringResource(titleRes),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                }
            }

            Text(
                text = stringResource(bodyRes),
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextSecondary,
            )

            Button(
                onClick = onActivateClick,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.SkyAction,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
            ) {
                Icon(
                    imageVector = Icons.Outlined.OpenInNew,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.doctor_orders_2fa_action_activate),
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            OutlinedButton(
                onClick = onVerifyClick,
                enabled = !isChecking,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                shape = AutamedicaTokens.Shapes.Pill,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.RxBorder,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = AutamedicaTokens.Colors.Surface,
                    contentColor = AutamedicaTokens.Colors.SkyAction,
                ),
            ) {
                if (isChecking) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp,
                        color = AutamedicaTokens.Colors.SkyAction,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.doctor_orders_2fa_checking),
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.doctor_orders_2fa_action_verify),
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
