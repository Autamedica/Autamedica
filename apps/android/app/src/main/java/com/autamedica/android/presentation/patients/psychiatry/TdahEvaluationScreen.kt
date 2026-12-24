package com.autamedica.android.presentation.patients.psychiatry

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TdahEvaluationScreen(
    onNavigateBack: () -> Unit,
    viewModel: TdahEvaluationViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val options = listOf(
        stringResource(R.string.tdah_option_never),
        stringResource(R.string.tdah_option_rarely),
        stringResource(R.string.tdah_option_sometimes),
        stringResource(R.string.tdah_option_often),
        stringResource(R.string.tdah_option_very_often),
    )
    val allAnswered = state.questions.all { it.score != null }

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.tdah_screen_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onNavigateBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.tdah_back_cd),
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
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.RxBorder,
                    ),
                ) {
                    Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                        Text(
                            text = stringResource(R.string.tdah_card_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.RxText,
                        )
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = stringResource(R.string.tdah_card_subtitle),
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            }

            items(state.questions) { question ->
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
                        val questionText = when (question.id) {
                            1 -> stringResource(R.string.tdah_question_1)
                            2 -> stringResource(R.string.tdah_question_2)
                            3 -> stringResource(R.string.tdah_question_3)
                            4 -> stringResource(R.string.tdah_question_4)
                            5 -> stringResource(R.string.tdah_question_5)
                            6 -> stringResource(R.string.tdah_question_6)
                            else -> question.text
                        }
                        Text(
                            text = "${question.id}. $questionText",
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                        options.forEachIndexed { index, label ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                                    .clickable { viewModel.updateScore(question.id, index) }
                                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                RadioButton(
                                    selected = question.score == index,
                                    onClick = { viewModel.updateScore(question.id, index) },
                                    colors = RadioButtonDefaults.colors(
                                        selectedColor = AutamedicaTokens.Colors.SkyAction,
                                        unselectedColor = AutamedicaTokens.Colors.BorderInteractive,
                                    ),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = label,
                                    style = AutamedicaTokens.Typography.Body,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }
                    }
                }
            }

            state.error?.let { message ->
                item {
                    AuErrorState(message = message)
                }
            }

            item {
                AuPrimaryAction(
                    text = stringResource(R.string.tdah_submit_button),
                    onClick = viewModel::submitEvaluation,
                    enabled = !state.isLoading && !state.isCompleted && allAnswered,
                    isLoading = state.isLoading,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            if (state.isCompleted && state.savedMessage != null) {
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.Colors.SuccessSurface,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.SuccessBorder,
                        ),
                    ) {
                        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.CheckCircle,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.SuccessText,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                                Text(
                                    text = stringResource(R.string.tdah_result_title),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.SuccessText,
                                )
                            }
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = state.savedMessage.orEmpty(),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    }
                }
            }
        }
    }
}
