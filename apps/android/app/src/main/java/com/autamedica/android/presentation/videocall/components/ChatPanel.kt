package com.autamedica.android.presentation.videocall.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ChatMessage
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun ChatPanel(
    messages: List<ChatMessage>,
    currentUserId: String,
    chatReady: Boolean,
    onSendMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
    onClose: (() -> Unit)? = null,
) {
    var inputText by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Sheet,
        color = AutamedicaTokens.VideoOverlay.GlassPanel,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
        modifier = modifier.floatingGlassShadow(
            shape = AutamedicaTokens.Shapes.Sheet,
            elevation = AutamedicaTokens.VideoOverlay.FloatingPanelShadowElevation,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Sm),
        ) {
            if (onClose != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = stringResource(R.string.call_chat),
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                        style = AutamedicaTokens.Typography.Section,
                        modifier = Modifier.padding(start = AutamedicaTokens.Spacing.Xs),
                    )
                    IconButton(
                        onClick = onClose,
                        modifier = Modifier
                            .size(AutamedicaTokens.Sizing.MinTouchTarget)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.VideoOverlay.GlassControl),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = stringResource(R.string.videocall_chat_close_cd),
                            tint = AutamedicaTokens.VideoOverlay.OnScrim,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                    }
                }
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            }

            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .semantics { liveRegion = LiveRegionMode.Polite },
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                items(messages, key = { it.id }) { message ->
                    ChatBubble(
                        message = message,
                        isOwn = message.senderId == currentUserId,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = inputText,
                    onValueChange = { inputText = it },
                    modifier = Modifier.weight(1f),
                    placeholder = {
                        Text(
                            text = if (chatReady) {
                                stringResource(R.string.videocall_chat_placeholder)
                            } else {
                                stringResource(R.string.videocall_chat_waiting_connection)
                            },
                            style = AutamedicaTokens.Typography.Caption,
                        )
                    },
                    enabled = chatReady,
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(
                        onSend = {
                            if (inputText.isNotBlank()) {
                                onSendMessage(inputText)
                                inputText = ""
                            }
                        },
                    ),
                    colors = frostedTextFieldColors(AutamedicaTokens.Colors.SkyAction),
                    shape = AutamedicaTokens.Shapes.Pill,
                )

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

                val canSend = chatReady && inputText.isNotBlank()
                IconButton(
                    onClick = {
                        if (inputText.isNotBlank()) {
                            onSendMessage(inputText)
                            inputText = ""
                        }
                    },
                    enabled = canSend,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .clip(CircleShape)
                        .background(
                            if (canSend) {
                                AutamedicaTokens.Colors.SkyAction
                            } else {
                                AutamedicaTokens.VideoOverlay.GlassControl
                            },
                        ),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.Send,
                        contentDescription = stringResource(R.string.videocall_chat_send),
                        tint = if (canSend) {
                            AutamedicaTokens.Colors.OnSkyAction
                        } else {
                            AutamedicaTokens.VideoOverlay.OnScrimSubtle
                        },
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatBubble(
    message: ChatMessage,
    isOwn: Boolean,
    modifier: Modifier = Modifier,
) {
    val alignment = if (isOwn) Alignment.End else Alignment.Start
    val bgColor = if (isOwn) {
        AutamedicaTokens.Colors.SkyAction
    } else {
        AutamedicaTokens.VideoOverlay.GlassCard
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = alignment,
    ) {
        if (!isOwn && message.senderName != null) {
            Text(
                text = message.senderName,
                color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                style = AutamedicaTokens.Typography.Badge,
                modifier = Modifier.padding(start = AutamedicaTokens.Spacing.Xs, bottom = 2.dp),
            )
        }

        Text(
            text = message.text,
            modifier = Modifier
                .widthIn(max = 260.dp)
                .background(bgColor, AutamedicaTokens.Shapes.Card)
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
            color = AutamedicaTokens.VideoOverlay.OnScrim,
            style = AutamedicaTokens.Typography.Body,
        )
    }
}
