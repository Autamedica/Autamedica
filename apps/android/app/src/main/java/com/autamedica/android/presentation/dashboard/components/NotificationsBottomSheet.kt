package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.service.patientNotificationTitle
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import java.time.Duration
import java.time.Instant

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsBottomSheet(
    notifications: List<PortalNotification>,
    unreadCount: Int,
    onDismiss: () -> Unit,
    onNotificationClick: (PortalNotification) -> Unit,
    onMarkAllAsRead: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color.White,
        shape = RoundedCornerShape(topStart = AutamedicaTokens.Radius.Sheet, topEnd = AutamedicaTokens.Radius.Sheet),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg)
                .padding(bottom = AutamedicaTokens.Spacing.Xl),
        ) {
            // Header: Title + Unread badge + Mark all read button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(Color(0xFFF1F5F9)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Notifications,
                            contentDescription = null,
                            tint = Color(0xFF050505),
                            modifier = Modifier.size(20.dp),
                        )
                    }

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = stringResource(R.string.notifications_sheet_title),
                                fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                            if (unreadCount > 0) {
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Surface(
                                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                                    color = Color(0xFFEF4444).copy(alpha = 0.12f),
                                ) {
                                    Text(
                                        text = if (unreadCount == 1) {
                                            stringResource(R.string.notifications_sheet_unread_one, unreadCount)
                                        } else {
                                            stringResource(R.string.notifications_sheet_unread_many, unreadCount)
                                        },
                                        color = Color(0xFFDC2626),
                                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                                    )
                                }
                            }
                        }
                        Text(
                            text = stringResource(R.string.notifications_sheet_subtitle),
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            color = AuTextTertiary,
                        )
                    }
                }

                if (unreadCount > 0) {
                    TextButton(
                        onClick = onMarkAllAsRead,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Check,
                            contentDescription = null,
                            tint = Color(0xFF0284C7),
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = stringResource(R.string.notifications_sheet_mark_all_read),
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF0284C7),
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            // Notifications List
            if (notifications.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = AutamedicaTokens.Spacing.Xxl),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .clip(CircleShape)
                            .background(Color(0xFFF1F5F9)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            tint = Color(0xFF0284C7),
                            modifier = Modifier.size(32.dp),
                        )
                    }
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                    Text(
                        text = stringResource(R.string.notifications_sheet_empty_title),
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = AuTextPrimary,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = stringResource(R.string.notifications_sheet_empty_subtitle),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        color = AuTextSecondary,
                    )
                }
            } else {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    items(notifications, key = { it.id }) { item ->
                        NotificationCard(
                            notification = item,
                            onClick = { onNotificationClick(item) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NotificationCard(
    notification: PortalNotification,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isUnread = !notification.isRead
    val (icon, bgTint, iconTint) = resolveCategoryStyle(notification.category)

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = if (isUnread) Color(0xFFF8FAFC) else Color.White,
        border = BorderStroke(
            1.dp,
            if (isUnread) Color(0xFFBAE6FD) else Color(0xFFF1F5F9),
        ),
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Lg))
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalAlignment = Alignment.Top,
        ) {
            // Icon Pill
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
                    .background(bgTint),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(20.dp),
                )
            }

            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

            Column(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(patientNotificationTitle(NotificationType.fromString(notification.type))),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        fontWeight = if (isUnread) FontWeight.Bold else FontWeight.SemiBold,
                        color = AuTextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        val timeStr = formatRelativeTime(notification.createdAt)
                        if (timeStr.isNotBlank()) {
                            Text(
                                text = timeStr,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                color = AuTextTertiary,
                            )
                        }
                        if (isUnread) {
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(AuAccent),
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))

                Text(
                    text = stringResource(R.string.market_notification_open),
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    color = if (isUnread) Color(0xFF334155) else AuTextSecondary,
                    lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                )

                if (!notification.actionLabel.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                    Button(
                        onClick = onClick,
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF0284C7),
                            contentColor = Color.White,
                        ),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                        modifier = Modifier.height(34.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.market_notification_action),
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = null,
                            modifier = Modifier.size(13.dp),
                        )
                    }
                }
            }
        }
    }
}

private data class CategoryStyle(
    val icon: ImageVector,
    val bgTint: Color,
    val iconTint: Color,
)

private fun resolveCategoryStyle(category: String?): CategoryStyle {
    return when (category?.lowercase()) {
        "appointment" -> CategoryStyle(
            icon = Icons.Outlined.CalendarMonth,
            bgTint = Color(0xFFE0F2FE),
            iconTint = Color(0xFF0284C7),
        )
        "prescription" -> CategoryStyle(
            icon = Icons.Outlined.Description,
            bgTint = Color(0xFFEDE9FE),
            iconTint = Color(0xFF6366F1),
        )
        "message", "chat" -> CategoryStyle(
            icon = Icons.Outlined.Forum,
            bgTint = Color(0xFFE0F2FE),
            iconTint = Color(0xFF0284C7),
        )
        else -> CategoryStyle(
            icon = Icons.Outlined.Notifications,
            bgTint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.SurfaceMuted,
            iconTint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
        )
    }
}

@Composable
private fun formatRelativeTime(dateStr: String?): String {
    if (dateStr.isNullOrBlank()) return ""
    val duration = runCatching {
        val instant = Instant.parse(dateStr)
        Duration.between(instant, Instant.now())
    }.getOrNull() ?: return ""
    val mins = duration.toMinutes()
    return when {
        mins < 1 -> stringResource(R.string.notifications_time_now)
        mins < 60 -> stringResource(R.string.notifications_time_minutes_ago, mins)
        mins < 1440 -> stringResource(R.string.notifications_time_hours_ago, duration.toHours())
        else -> stringResource(R.string.notifications_time_days_ago, duration.toDays())
    }
}
