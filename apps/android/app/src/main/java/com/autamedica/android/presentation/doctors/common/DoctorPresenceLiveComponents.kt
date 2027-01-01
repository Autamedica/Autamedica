package com.autamedica.android.presentation.doctors.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Sensors
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.isDoctorPresenceRecent
import com.autamedica.android.domain.model.parsePresenceInstantOrNull
import com.autamedica.android.navigation.NotificationRouteResolver
import com.autamedica.android.navigation.Route
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Initial data comes from the screen load. Only the visible screen polls #1430. */
@Composable
internal fun RefreshLiveAttendance(doctorId: String, refresh: suspend () -> Unit) {
    if (doctorId.isBlank()) return
    val owner = LocalLifecycleOwner.current
    val currentRefresh by rememberUpdatedState(refresh)
    LaunchedEffect(owner, doctorId) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (isActive) {
                delay(30_000L)
                currentRefresh()
            }
        }
    }
}

@Composable
fun DoctorPresenceReconfirmStrip(
    lastConfirmedAt: String?,
    isReconfirming: Boolean,
    errorMessage: String?,
    onReconfirm: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    val confirmedTimeLabel = formatPresenceTime(lastConfirmedAt)

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = 1.dp,
            color = if (confirmedTimeLabel != null) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = AutamedicaTokens.Colors.RxSurface,
                    modifier = Modifier.size(40.dp),
                ) {
                    Icon(
                        imageVector = if (confirmedTimeLabel != null) Icons.Rounded.CheckCircle else Icons.Rounded.Sensors,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_presence_card_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = if (confirmedTimeLabel != null) {
                            stringResource(R.string.doctor_presence_confirmed_at, confirmedTimeLabel)
                        } else {
                            stringResource(R.string.doctor_presence_prompt_hint)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        color = if (confirmedTimeLabel != null) {
                            AutamedicaTokens.Colors.RxText
                        } else {
                            AutamedicaTokens.Colors.TextSecondary
                        },
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Button(
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    onReconfirm()
                },
                enabled = !isReconfirming,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.SkyAction,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
                contentPadding = PaddingValues(
                    horizontal = AutamedicaTokens.Spacing.Md,
                    vertical = AutamedicaTokens.Spacing.Sm,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                if (isReconfirming) {
                    AuSpinner(
                        size = 18.dp,
                        strokeWidth = 2.dp,
                        color = AutamedicaTokens.Colors.OnSkyAction,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                } else {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                }
                Text(
                    text = if (isReconfirming) {
                        stringResource(R.string.doctor_presence_reconfirming)
                    } else {
                        stringResource(R.string.doctor_presence_reconfirm_cta)
                    },
                    style = AutamedicaTokens.Typography.LabelButton.copy(fontWeight = FontWeight.Bold),
                )
            }

            if (!errorMessage.isNullOrBlank()) {
                Text(
                    text = errorMessage,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.DangerText,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                )
            }
        }
    }
}

@Composable
fun DoctorPaidAppointmentNoticeBanner(
    notices: List<PortalNotification>,
    onOpenAgenda: (PortalNotification, String) -> Unit,
    onDismiss: (PortalNotification) -> Unit,
    modifier: Modifier = Modifier,
) {
    val latest = notices.firstOrNull() ?: return

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxBorder),
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Sm,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.NotificationsActive,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxText,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = stringResource(R.string.doctor_paid_notice_badge),
                            style = AutamedicaTokens.Typography.Badge.copy(fontWeight = FontWeight.Bold),
                            color = AutamedicaTokens.Colors.RxText,
                        )
                    }
                }

                if (notices.size > 1) {
                    Text(
                        text = stringResource(R.string.doctor_paid_notice_more_count, notices.size - 1),
                        style = AutamedicaTokens.Typography.Caption.copy(fontWeight = FontWeight.Bold),
                        color = AutamedicaTokens.Colors.RxText,
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = latest.title.ifBlank { stringResource(R.string.doctor_paid_notice_fallback_title) },
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (latest.body.isNotBlank()) {
                    Text(
                        text = latest.body,
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = {
                        val agenda = NotificationRouteResolver.parseDeepLink(latest.actionUrl) as? Route.DoctorAgenda
                        onOpenAgenda(latest, agenda?.appointmentId.orEmpty())
                    },
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.SkyAction,
                        contentColor = AutamedicaTokens.Colors.OnSkyAction,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_paid_notice_view_cta),
                        style = AutamedicaTokens.Typography.LabelButton.copy(fontWeight = FontWeight.Bold),
                    )
                }

                TextButton(
                    onClick = { onDismiss(latest) },
                    modifier = Modifier.defaultMinSize(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_paid_notice_dismiss_cta),
                        style = AutamedicaTokens.Typography.Caption.copy(fontWeight = FontWeight.Bold),
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }
        }
    }
}

@Composable
fun LiveAttendanceStatusChip(
    state: LiveAttendanceState,
    modifier: Modifier = Modifier,
) {
    if (state == LiveAttendanceState.NONE) return

    val (labelRes, icon, containerColor, borderColor, contentColor) = when (state) {
        LiveAttendanceState.WAITING_DOCTOR, LiveAttendanceState.WAITING_PATIENT -> LiveAttendanceStyle(
            labelRes = if (state == LiveAttendanceState.WAITING_PATIENT) {
                R.string.doctor_live_status_waiting_patient
            } else {
                R.string.doctor_live_status_waiting_doctor
            },
            icon = Icons.Rounded.Sensors,
            containerColor = AutamedicaTokens.Colors.RxSurface,
            borderColor = AutamedicaTokens.Colors.RxBorder,
            contentColor = AutamedicaTokens.Colors.RxText,
        )
        LiveAttendanceState.IN_ATTENDANCE -> LiveAttendanceStyle(
            labelRes = R.string.doctor_live_status_in_attendance,
            icon = Icons.Rounded.Videocam,
            containerColor = AutamedicaTokens.Colors.SkyAction,
            borderColor = AutamedicaTokens.Colors.BrandCelestePressed,
            contentColor = AutamedicaTokens.Colors.OnSkyAction,
        )
        LiveAttendanceState.READY_WAITING -> LiveAttendanceStyle(
            labelRes = R.string.doctor_live_status_ready_waiting,
            icon = Icons.Outlined.Schedule,
            containerColor = AutamedicaTokens.Colors.Surface,
            borderColor = AutamedicaTokens.Colors.RxBorder,
            contentColor = AutamedicaTokens.Colors.RxText,
        )
        LiveAttendanceState.NONE -> return
    }

    Surface(
        modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Pill,
        color = containerColor,
        border = BorderStroke(1.dp, borderColor),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Xs,
                vertical = AutamedicaTokens.Spacing.Xxs,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = contentColor,
                modifier = Modifier.size(13.dp),
            )
            Text(
                text = stringResource(labelRes),
                style = AutamedicaTokens.Typography.Badge.copy(fontWeight = FontWeight.Bold),
                color = contentColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

private data class LiveAttendanceStyle(
    val labelRes: Int,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val containerColor: androidx.compose.ui.graphics.Color,
    val borderColor: androidx.compose.ui.graphics.Color,
    val contentColor: androidx.compose.ui.graphics.Color,
)

internal fun formatPresenceTime(
    isoTimestamp: String?,
    zoneId: ZoneId = ZoneId.systemDefault(),
): String? {
    if (!isDoctorPresenceRecent(isoTimestamp)) return null
    val instant = parsePresenceInstantOrNull(isoTimestamp) ?: return null
    return instant.atZone(zoneId).format(DateTimeFormatter.ofPattern("dd/MM HH:mm", Locale.getDefault()))
}
