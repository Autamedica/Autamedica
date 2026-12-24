package com.autamedica.android.presentation.doctors.consultations

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorConsultationReportScreen(
    appointmentId: String,
    onNavigateBack: () -> Unit,
    viewModel: DoctorConsultationReportViewModel = viewModel(),
) {
    val state by viewModel.state.collectAsState()
    var notes by remember { mutableStateOf("") }
    var diagnosis by remember { mutableStateOf("") }
    var plan by remember { mutableStateOf("") }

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

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.report_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onNavigateBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.clinical_ops_back),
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
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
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
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        Text(
                            text = stringResource(R.string.report_reason_evolution_label),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        OutlinedTextField(
                            value = notes,
                            onValueChange = { notes = it },
                            textStyle = AutamedicaTokens.Typography.Body,
                            shape = AutamedicaTokens.Shapes.Card,
                            colors = textFieldColors,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(120.dp),
                            placeholder = {
                                Text(
                                    text = stringResource(R.string.report_notes_placeholder),
                                    style = AutamedicaTokens.Typography.Body,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                            },
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        Text(
                            text = stringResource(R.string.report_diagnosis_label),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        OutlinedTextField(
                            value = diagnosis,
                            onValueChange = { diagnosis = it },
                            textStyle = AutamedicaTokens.Typography.Body,
                            shape = AutamedicaTokens.Shapes.Card,
                            colors = textFieldColors,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        Text(
                            text = stringResource(R.string.report_treatment_plan_label),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        OutlinedTextField(
                            value = plan,
                            onValueChange = { plan = it },
                            textStyle = AutamedicaTokens.Typography.Body,
                            shape = AutamedicaTokens.Shapes.Card,
                            colors = textFieldColors,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(120.dp),
                        )
                    }
                }
            }

            AuPrimaryAction(
                text = stringResource(R.string.report_close_record_button),
                onClick = { viewModel.saveReport(appointmentId, notes, diagnosis, plan) },
                enabled = !state.isLoading,
                isLoading = state.isLoading,
                modifier = Modifier.fillMaxWidth(),
            )

            val displayedError = state.errorRes?.let { stringResource(it) } ?: state.error
            if (displayedError != null) {
                AuErrorState(message = displayedError)
            }

            if (state.isSaved) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.SuccessSurface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.SuccessBorder,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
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
                            text = stringResource(R.string.report_saved_success),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.SuccessText,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
        }
    }
}
