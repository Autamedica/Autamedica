package com.autamedica.android.presentation.patients.reports

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuStatusPill
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConsultationReportsScreen(
    onBack: () -> Unit,
    viewModel: ConsultationReportsViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.reports_screen_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.reports_back_cd),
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
    ) { paddingValues ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues),
        ) {
            when {
                uiState.isLoading -> {
                    AuLoadingState(modifier = Modifier.align(Alignment.Center))
                }

                uiState.error != null -> {
                    AuErrorState(
                        message = uiState.error.orEmpty(),
                        modifier = Modifier
                            .align(Alignment.Center)
                            .padding(AutamedicaTokens.Spacing.Lg),
                    )
                }

                uiState.reports.isEmpty() -> {
                    Surface(
                        modifier = Modifier
                            .align(Alignment.Center)
                            .fillMaxWidth()
                            .padding(AutamedicaTokens.Spacing.Md),
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.Border,
                        ),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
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
                                    imageVector = Icons.Outlined.Description,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                                )
                            }
                            Text(
                                text = stringResource(R.string.reports_empty_desc),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }

                else -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        items(uiState.reports) { report ->
                            ReportCard(report = report)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ReportCard(report: ConsultationReport) {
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
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
        ) {
            AuStatusPill(
                label = report.date,
                containerColor = AutamedicaTokens.Colors.RxSurface,
                borderColor = AutamedicaTokens.Colors.RxBorder,
                contentColor = AutamedicaTokens.Colors.RxText,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = report.diagnosis,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = stringResource(R.string.reports_instructions_label),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.TextMuted,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = report.instructions,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = AutamedicaTokens.Colors.Border,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = stringResource(R.string.reports_doctor_name_format, report.doctorName),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
        }
    }
}
