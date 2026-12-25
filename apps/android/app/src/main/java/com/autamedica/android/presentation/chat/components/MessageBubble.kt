package com.autamedica.android.presentation.chat.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.AuthorType
import com.autamedica.android.domain.model.MedicalMessage
import com.autamedica.android.domain.model.MessageContentType
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuSurfaceHover
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun MessageBubble(
    message: MedicalMessage,
    isOwn: Boolean,
    modifier: Modifier = Modifier,
) {
    val alignment = if (isOwn) Alignment.End else Alignment.Start
    val bgColor = when {
        message.authorType == AuthorType.SYSTEM -> AuSurfaceHover
        isOwn -> AuAccent.copy(alpha = 0.18f)
        else -> AuSurfaceHover
    }
    val textColor = when {
        message.authorType == AuthorType.SYSTEM -> AuTextTertiary
        else -> AuTextPrimary
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = alignment,
    ) {
        // Sender name for other participant
        if (!isOwn && message.senderName != null && message.authorType != AuthorType.SYSTEM) {
            Text(
                text = message.senderName,
                color = AuTextTertiary,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                modifier = Modifier.padding(start = AutamedicaTokens.Spacing.Sm, bottom = 2.dp),
            )
        }

        // System messages render centered with different styling
        if (message.authorType == AuthorType.SYSTEM) {
            Text(
                text = message.content,
                modifier = Modifier
                    .padding(vertical = AutamedicaTokens.Spacing.Xxs)
                    .background(bgColor, RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                color = textColor,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
            )
        } else {
            Column(
                modifier = Modifier
                    .widthIn(max = 280.dp)
                    .background(bgColor, RoundedCornerShape(AutamedicaTokens.Radius.Lg))
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            ) {
                // Content type indicator for non-text
                if (message.contentType != MessageContentType.TEXT) {
                    val typeLabel = when (message.contentType) {
                        MessageContentType.IMAGE -> stringResource(R.string.chat_message_type_image)
                        MessageContentType.DOCUMENT -> stringResource(R.string.chat_message_type_document)
                        MessageContentType.AUDIO -> stringResource(R.string.chat_message_type_audio)
                        else -> ""
                    }
                    if (typeLabel.isNotEmpty()) {
                        Text(
                            text = typeLabel,
                            color = AuAccent,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Xxs),
                        )
                    }
                }

                Text(
                    text = message.content,
                    color = textColor,
                    fontSize = AutamedicaTokens.Typography.Body.fontSize,
                    lineHeight = AutamedicaTokens.Typography.Body.lineHeight,
                )

                // Timestamp
                Text(
                    text = formatMessageTime(message.createdAt),
                    color = AuTextTertiary,
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    modifier = Modifier
                        .align(Alignment.End)
                        .padding(top = AutamedicaTokens.Spacing.Xxs),
                )
            }
        }
    }
}

private fun formatMessageTime(isoTimestamp: String): String {
    return try {
        isoTimestamp.substringAfter("T").take(5)
    } catch (_: Exception) {
        ""
    }
}
