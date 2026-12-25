package com.autamedica.android.presentation.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.chat.components.ChatListItem
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

@Composable
fun ChatListScreen(
    onNavigateToConversation: (chatId: String) -> Unit,
    isDoctor: Boolean = false,
    onNavigateToPatients: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: ChatListViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val reducedMotion = LocalReducedMotion.current

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .statusBarsPadding(),
    ) {
        Text(
            text = stringResource(R.string.chat_list_title),
            style = AutamedicaTokens.Typography.Title,
            color = AutamedicaTokens.Colors.TextPrimary,
            modifier = Modifier.padding(
                start = AutamedicaTokens.Spacing.Md,
                end = AutamedicaTokens.Spacing.Md,
                top = AutamedicaTokens.Spacing.Md,
                bottom = AutamedicaTokens.Spacing.Sm,
            ),
        )

        val chatStateKey = when {
            uiState.isLoading -> 0
            uiState.chats.isEmpty() -> 1
            else -> 2
        }
        AuStateTransition(
            targetState = chatStateKey,
            label = "ChatListStateTransition",
            modifier = Modifier.fillMaxSize(),
        ) { stateKey ->
            when (stateKey) {
                0 -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        AuLoadingState()
                    }
                }

                1 -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = AutamedicaTokens.Spacing.Md),
                        contentAlignment = Alignment.Center,
                    ) {
                        AuEmptyState(
                            icon = Icons.Outlined.ChatBubbleOutline,
                            title = stringResource(
                                if (isDoctor) R.string.doctor_chat_list_empty_title
                                else R.string.chat_list_empty_title,
                            ),
                            description = stringResource(
                                if (isDoctor) R.string.doctor_chat_list_empty_subtitle
                                else R.string.chat_list_empty_subtitle,
                            ),
                            actionLabel = if (isDoctor) {
                                stringResource(R.string.doctor_chat_empty_choose_patient)
                            } else {
                                null
                            },
                            onAction = if (isDoctor) onNavigateToPatients else null,
                            accentContainer = AutamedicaTokens.Colors.OrdersSurface,
                            accentTint = AutamedicaTokens.Colors.OrdersText,
                        )
                    }
                }

                else -> {
                    LazyColumn(
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Sm,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        items(uiState.chats, key = { it.id }) { chat ->
                            ChatListItem(
                                chat = chat,
                                onClick = { onNavigateToConversation(chat.id) },
                                modifier = Modifier.animateItem(
                                    fadeInSpec = AutamedicaMotion.listFadeInSpec(reducedMotion),
                                    placementSpec = AutamedicaMotion.listPlacementSpec(reducedMotion),
                                    fadeOutSpec = AutamedicaMotion.listFadeOutSpec(reducedMotion),
                                ),
                            )
                        }
                    }
                }
            }
        }
    }
}
