package com.autamedica.android.presentation.patients.community

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientCommunityScreen(
    onBack: () -> Unit,
    viewModel: PatientCommunityViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.community_screen_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.community_back_cd),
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
            }
        },
        floatingActionButton = {
            FloatingActionButton(
                onClick = { viewModel.setShowComposer(true) },
                containerColor = AutamedicaTokens.Colors.BrandCeleste,
                contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                shape = CircleShape,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = stringResource(R.string.community_new_post_cd),
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            state.error?.let { message ->
                AuErrorState(
                    message = message,
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Md,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                )
            }

            val chipColors = FilterChipDefaults.filterChipColors(
                containerColor = AutamedicaTokens.Colors.Surface,
                labelColor = AutamedicaTokens.Colors.TextSecondary,
                selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                selectedLabelColor = AutamedicaTokens.Colors.RxText,
            )

            LazyRow(
                contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                item {
                    FilterChip(
                        selected = state.selectedGroupId == null,
                        onClick = { viewModel.selectGroup(null) },
                        label = {
                            Text(
                                text = stringResource(R.string.community_chip_all),
                                style = AutamedicaTokens.Typography.Caption,
                            )
                        },
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = chipColors,
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = state.selectedGroupId == null,
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = AutamedicaTokens.Colors.RxBorder,
                        ),
                    )
                }
                items(state.groups) { group ->
                    val isSelected = state.selectedGroupId == group.id
                    FilterChip(
                        selected = isSelected,
                        onClick = { viewModel.selectGroup(group.id) },
                        label = {
                            Text(
                                text = group.name,
                                style = AutamedicaTokens.Typography.Caption,
                            )
                        },
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = chipColors,
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = isSelected,
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = AutamedicaTokens.Colors.RxBorder,
                        ),
                    )
                }
            }

            if (state.isLoading) {
                AuLoadingState(modifier = Modifier.align(Alignment.CenterHorizontally))
            }

            LazyColumn(
                contentPadding = PaddingValues(
                    horizontal = AutamedicaTokens.Spacing.Md,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                modifier = Modifier.fillMaxSize(),
            ) {
                items(state.posts) { post ->
                    PostCard(post = post)
                }
            }
        }
    }

    if (state.showComposer) {
        ComposerDialog(
            onDismiss = { viewModel.setShowComposer(false) },
            onSubmit = { title, content -> viewModel.addPost(title, content) },
        )
    }
}

@Composable
private fun PostCard(post: CommunityPost) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
        shadowElevation = AutamedicaTokens.Elevation.Card,
    ) {
        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
            Text(
                text = post.title,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = post.content,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = AutamedicaTokens.Colors.Border,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = stringResource(R.string.community_author_format, post.author),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.weight(1f),
                )
                Icon(
                    imageVector = Icons.Outlined.FavoriteBorder,
                    contentDescription = stringResource(R.string.community_like_cd),
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Text(
                    text = post.likeCount.toString(),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
        }
    }
}

@Composable
private fun ComposerDialog(
    onDismiss: () -> Unit,
    onSubmit: (String, String) -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var content by remember { mutableStateOf("") }

    val textFieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        focusedContainerColor = AutamedicaTokens.Colors.Background,
        unfocusedContainerColor = AutamedicaTokens.Colors.Background,
        focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
        unfocusedBorderColor = AutamedicaTokens.Colors.Border,
        focusedLabelColor = AutamedicaTokens.Colors.SkyAction,
        unfocusedLabelColor = AutamedicaTokens.Colors.TextMuted,
        cursorColor = AutamedicaTokens.Colors.SkyAction,
    )

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            shape = AutamedicaTokens.Shapes.Dialog,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(
                AutamedicaTokens.Sizing.BorderHairline,
                AutamedicaTokens.Colors.Border,
            ),
            shadowElevation = AutamedicaTokens.Elevation.Modal,
        ) {
            Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                Text(
                    text = stringResource(R.string.community_dialog_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = {
                        Text(
                            text = stringResource(R.string.community_dialog_title_label),
                            style = AutamedicaTokens.Typography.Caption,
                        )
                    },
                    textStyle = AutamedicaTokens.Typography.Body,
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = textFieldColors,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                OutlinedTextField(
                    value = content,
                    onValueChange = { content = it },
                    label = {
                        Text(
                            text = stringResource(R.string.community_dialog_content_label),
                            style = AutamedicaTokens.Typography.Caption,
                        )
                    },
                    textStyle = AutamedicaTokens.Typography.Body,
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = textFieldColors,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(120.dp),
                )

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    TextButton(
                        onClick = onDismiss,
                        colors = ButtonDefaults.textButtonColors(
                            contentColor = AutamedicaTokens.Colors.TextSecondary,
                        ),
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                    ) {
                        Text(
                            text = stringResource(R.string.community_dialog_cancel_btn),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    AuPrimaryAction(
                        text = stringResource(R.string.community_dialog_submit_btn),
                        onClick = { onSubmit(title, content) },
                        enabled = content.isNotBlank(),
                    )
                }
            }
        }
    }
}
