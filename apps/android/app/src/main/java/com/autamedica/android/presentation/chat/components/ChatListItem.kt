package com.autamedica.android.presentation.chat.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ChatStatus
import com.autamedica.android.domain.model.MedicalChat
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuSurfaceHover
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun ChatListItem(
    chat: MedicalChat,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        color = AuSurface,
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        tonalElevation = 0.dp,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Avatar circle with initial
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(AuAccent.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = (chat.otherParticipantName?.firstOrNull() ?: 'D').uppercase(),
                    color = AuAccent,
                    fontWeight = FontWeight.Bold,
                    fontSize = AutamedicaTokens.Typography.Section.fontSize,
                )
            }

            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

            // Content
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = chat.otherParticipantName ?: chat.subject,
                        color = AuTextPrimary,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )

                    Text(
                        text = formatChatTimestamp(chat.lastMessageAt),
                        color = AuTextTertiary,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = chat.lastMessagePreview ?: chat.subject,
                        color = AuTextSecondary,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )

                    if (chat.unreadCount > 0) {
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        UnreadBadge(count = chat.unreadCount)
                    }
                }

                // Status chip for non-active chats
                if (chat.status != ChatStatus.ACTIVE) {
                    val label = when (chat.status) {
                        ChatStatus.WAITING_RESPONSE -> stringResource(R.string.chat_status_waiting_response)
                        ChatStatus.RESOLVED -> stringResource(R.string.chat_status_resolved)
                        ChatStatus.CLOSED -> stringResource(R.string.chat_status_closed)
                        else -> ""
                    }
                    if (label.isNotEmpty()) {
                        Text(
                            text = label,
                            color = AuTextTertiary,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            modifier = Modifier
                                .padding(top = 2.dp)
                                .background(AuSurfaceHover, RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                                .padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun UnreadBadge(count: Int, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .size(20.dp)
            .clip(CircleShape)
            .background(AuAccent),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = if (count > 9) "9+" else count.toString(),
            color = MaterialTheme.colorScheme.onPrimary,
            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
            fontWeight = FontWeight.Bold,
        )
    }
}

/** Formats an ISO timestamp to a short display string (e.g. "14:30" or "Ayer"). */
private fun formatChatTimestamp(isoTimestamp: String): String {
    return try {
        // Simple extraction of time from ISO string (e.g. "2026-03-05T14:30:00+00:00" → "14:30")
        val timePart = isoTimestamp.substringAfter("T").take(5)
        timePart
    } catch (_: Exception) {
        ""
    }
}
