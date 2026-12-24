package com.autamedica.android.presentation.patients.consent

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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

@Composable
fun ConsentScreen(
    onAccept: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: ConsentViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(uiState.isSuccess) {
        if (uiState.isSuccess) onAccept()
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .safeDrawingPadding()
            .padding(AutamedicaTokens.Spacing.Lg),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Text(
                text = stringResource(R.string.consent_title),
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
                Text(
                    text = stringResource(R.string.consent_description),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                )
            }

            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.Border,
                ),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                        .clickable(enabled = !uiState.isLoading) {
                            val next = !uiState.isAccepted
                            viewModel.onAcceptedChanged(next)
                            viewModel.onReadConsentChanged(next)
                        }
                        .padding(
                            horizontal = AutamedicaTokens.Spacing.Xs,
                            vertical = AutamedicaTokens.Spacing.Xs,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = uiState.isAccepted,
                        onCheckedChange = {
                            viewModel.onAcceptedChanged(it)
                            viewModel.onReadConsentChanged(it)
                        },
                        colors = CheckboxDefaults.colors(
                            checkedColor = AutamedicaTokens.Colors.SkyAction,
                            checkmarkColor = AutamedicaTokens.Colors.OnSkyAction,
                            uncheckedColor = AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        enabled = !uiState.isLoading,
                    )
                    Text(
                        text = stringResource(R.string.consent_checkbox_label),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.padding(end = AutamedicaTokens.Spacing.Xs),
                    )
                }
            }

            uiState.error?.let { errorMessage ->
                AuErrorState(message = errorMessage)
            }

            Spacer(modifier = Modifier.weight(1f))
        }

        AuPrimaryAction(
            text = stringResource(R.string.consent_submit_button),
            onClick = viewModel::submitConsent,
            enabled = uiState.isAccepted && uiState.hasReadConsent && !uiState.isLoading,
            isLoading = uiState.isLoading,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
