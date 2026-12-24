package com.autamedica.android.presentation.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.chat.components.MessageBubble
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatConversationScreen(
    chatId: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: ChatConversationViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()
    var inputText by remember { mutableStateOf("") }

    // Auto-scroll to bottom on new messages
    LaunchedEffect(uiState.messages.size) {
        if (uiState.messages.isNotEmpty()) {
            listState.animateScrollToItem(uiState.messages.lastIndex)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .safeDrawingPadding()
            .imePadding(),
    ) {
        TopAppBar(
            title = {
                Text(
                    text = stringResource(R.string.chat_conversation_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = stringResource(R.string.chat_back),
                        tint = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                    )
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = AutamedicaTokens.Colors.Surface,
            ),
        )
        HorizontalDivider(
            thickness = AutamedicaTokens.Sizing.BorderHairline,
            color = AutamedicaTokens.Colors.Border,
        )

        when {
            uiState.isLoading -> {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    AuLoadingState()
                }
            }

            uiState.messages.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(AutamedicaTokens.Spacing.Lg),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(AutamedicaTokens.Sizing.ButtonHeight)
                                .clip(CircleShape)
                                .background(AutamedicaTokens.Colors.RxSurface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.ChatBubbleOutline,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.RxText,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                            )
                        }
                        Text(
                            text = stringResource(R.string.chat_empty_messages),
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextMuted,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }

            else -> {
                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Sm),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    contentPadding = PaddingValues(vertical = AutamedicaTokens.Spacing.Xs),
                ) {
                    items(uiState.messages, key = { it.id }) { message ->
                        MessageBubble(
                            message = message,
                            isOwn = message.authorId == uiState.currentUserId,
                        )
                    }
                }
            }
        }

        HorizontalDivider(
            thickness = AutamedicaTokens.Sizing.BorderHairline,
            color = AutamedicaTokens.Colors.Border,
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(AutamedicaTokens.Colors.Surface)
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = inputText,
                onValueChange = { inputText = it },
                modifier = Modifier.weight(1f),
                textStyle = AutamedicaTokens.Typography.Body,
                placeholder = {
                    Text(
                        text = stringResource(R.string.chat_input_placeholder),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                },
                singleLine = false,
                maxLines = 4,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(
                    onSend = {
                        if (inputText.isNotBlank()) {
                            viewModel.sendMessage(inputText)
                            inputText = ""
                        }
                    },
                ),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                    unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                    focusedContainerColor = AutamedicaTokens.Colors.Background,
                    unfocusedContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                    focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                    unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                    cursorColor = AutamedicaTokens.Colors.SkyAction,
                ),
                shape = AutamedicaTokens.Shapes.Pill,
            )

            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

            IconButton(
                onClick = {
                    if (inputText.isNotBlank()) {
                        viewModel.sendMessage(inputText)
                        inputText = ""
                    }
                },
                enabled = inputText.isNotBlank() && !uiState.isSending,
                modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
            ) {
                if (uiState.isSending) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        color = AutamedicaTokens.Colors.SkyAction,
                        strokeWidth = 2.dp,
                    )
                } else {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.Send,
                        contentDescription = stringResource(R.string.chat_send),
                        tint = if (inputText.isNotBlank()) {
                            AutamedicaTokens.Colors.SkyAction
                        } else {
                            AutamedicaTokens.Colors.TextMuted
                        },
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                    )
                }
            }
        }
    }
}
