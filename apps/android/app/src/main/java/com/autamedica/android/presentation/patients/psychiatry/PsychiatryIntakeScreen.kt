package com.autamedica.android.presentation.patients.psychiatry

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PsychiatryIntakeScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: PsychiatryIntakeViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.psychiatry_intake_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.psychiatry_intake_back_cd),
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
        modifier = modifier,
    ) { innerPadding ->
        if (uiState.isLoading) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
                contentAlignment = Alignment.Center,
            ) {
                AuLoadingState()
            }
            return@Scaffold
        }

        if (uiState.isSubmitted) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(AutamedicaTokens.Spacing.Md),
                contentAlignment = Alignment.Center,
            ) {
                AuEmptyState(
                    icon = Icons.Outlined.CheckCircle,
                    title = stringResource(R.string.psychiatry_intake_submitted_title),
                    description = stringResource(R.string.psychiatry_intake_submitted_desc),
                    actionLabel = stringResource(R.string.psychiatry_intake_back_home_btn),
                    onAction = onBack,
                    accentContainer = AutamedicaTokens.Colors.SuccessSurface,
                    accentTint = AutamedicaTokens.Colors.SuccessText,
                )
            }
            return@Scaffold
        }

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

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Text(
                text = stringResource(R.string.psychiatry_intake_form_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
            )

            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = AutamedicaTokens.Shapes.Dialog,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.Border,
                ),
            ) {
                Column(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                ) {
                    OutlinedTextField(
                        value = uiState.reasonForVisit,
                        onValueChange = viewModel::onReasonForVisitChanged,
                        label = {
                            Text(
                                text = stringResource(R.string.psychiatry_intake_reason_label),
                                style = AutamedicaTokens.Typography.Caption,
                            )
                        },
                        textStyle = AutamedicaTokens.Typography.Body,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3,
                    )

                    OutlinedTextField(
                        value = uiState.previousHistory,
                        onValueChange = viewModel::onPreviousHistoryChanged,
                        label = {
                            Text(
                                text = stringResource(R.string.psychiatry_intake_history_label),
                                style = AutamedicaTokens.Typography.Caption,
                            )
                        },
                        textStyle = AutamedicaTokens.Typography.Body,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3,
                    )

                    OutlinedTextField(
                        value = uiState.currentMedication,
                        onValueChange = viewModel::onCurrentMedicationChanged,
                        label = {
                            Text(
                                text = stringResource(R.string.psychiatry_intake_medication_label),
                                style = AutamedicaTokens.Typography.Caption,
                            )
                        },
                        textStyle = AutamedicaTokens.Typography.Body,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3,
                    )
                }
            }

            AuPrimaryAction(
                text = stringResource(R.string.psychiatry_intake_submit_btn),
                onClick = viewModel::submitIntake,
                enabled = uiState.reasonForVisit.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
