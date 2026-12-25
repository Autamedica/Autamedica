package com.autamedica.android.presentation.health

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun AdverseEventsScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: AdverseEventsViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    val textFieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        focusedContainerColor = AutamedicaTokens.Colors.Background,
        unfocusedContainerColor = AutamedicaTokens.Colors.Background,
        focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
        unfocusedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
    )

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .padding(AutamedicaTokens.Spacing.Lg),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md)
    ) {
        Text(
            text = stringResource(R.string.ui_adverse_title),
            style = MaterialTheme.typography.headlineSmall,
            color = AutamedicaTokens.Colors.TextPrimary,
        )

        if (uiState.isSubmitted) {
            Text(
                uiState.successMessage.orEmpty(),
                color = AutamedicaTokens.Colors.TextPrimary,
                style = MaterialTheme.typography.bodyLarge,
            )
            AuPrimaryAction(
                text = stringResource(R.string.ui_adverse_back),
                onClick = onBack,
                modifier = Modifier.fillMaxWidth(),
            )
        } else {
            OutlinedTextField(
                value = uiState.medication,
                onValueChange = viewModel::onMedicationChange,
                label = { Text(stringResource(R.string.ui_adverse_medication_label)) },
                modifier = Modifier.fillMaxWidth(),
                colors = textFieldColors,
                shape = AutamedicaTokens.Shapes.Card,
            )

            OutlinedTextField(
                value = uiState.onsetDate,
                onValueChange = viewModel::onOnsetDateChange,
                label = { Text(stringResource(R.string.ui_adverse_onset_label)) },
                modifier = Modifier.fillMaxWidth(),
                colors = textFieldColors,
                shape = AutamedicaTokens.Shapes.Card,
            )

            Text(stringResource(R.string.ui_adverse_severity_label), color = AutamedicaTokens.Colors.TextPrimary)
            val severities = listOf(
                "Leve" to R.string.ui_adverse_severity_mild,
                "Moderada" to R.string.ui_adverse_severity_moderate,
                "Grave" to R.string.ui_adverse_severity_severe,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                severities.forEach { (value, labelRes) ->
                    Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                        RadioButton(
                            selected = uiState.severity == value,
                            onClick = { viewModel.onSeverityChange(value) },
                            colors = RadioButtonDefaults.colors(selectedColor = AutamedicaTokens.Colors.SkyAction)
                        )
                        Text(stringResource(labelRes), color = AutamedicaTokens.Colors.TextPrimary)
                    }
                }
            }

            OutlinedTextField(
                value = uiState.description,
                onValueChange = viewModel::onDescriptionChange,
                label = { Text(stringResource(R.string.ui_adverse_description_label)) },
                modifier = Modifier.fillMaxWidth(),
                minLines = 3,
                colors = textFieldColors,
                shape = AutamedicaTokens.Shapes.Card,
            )

            uiState.error?.let { message ->
                Text(message, color = AutamedicaTokens.Colors.DangerText)
            }

            Spacer(modifier = Modifier.weight(1f))

            AuPrimaryAction(
                text = stringResource(R.string.ui_adverse_submit),
                onClick = viewModel::submitReport,
                enabled = !uiState.isSubmitting,
                isLoading = uiState.isSubmitting,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
