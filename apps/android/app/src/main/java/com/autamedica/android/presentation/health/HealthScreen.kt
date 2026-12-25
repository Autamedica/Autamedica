package com.autamedica.android.presentation.health

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Vaccines
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.AnamnesisSummary
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.theme.AutamedicaTokens

private data class HealthFeature(
    val id: String,
    val titleRes: Int,
    val descriptionRes: Int,
    val icon: ImageVector,
    val iconColor: Color,
    val iconBgColor: Color,
    val badgeBgColor: Color,
    val badgeTextColor: Color,
    val statusLabelRes: Int = R.string.ui_health_feature_soon_badge,
    val isEnabled: Boolean = false,
)

private val otherHealthFeatures = listOf(
    HealthFeature(
        id = "prescriptions",
        titleRes = R.string.ui_health_feature_rx_title,
        descriptionRes = R.string.ui_health_feature_rx_desc,
        icon = Icons.Outlined.Medication,
        iconColor = Color.White,
        iconBgColor = AutamedicaTokens.Colors.RxVivid,
        badgeBgColor = AutamedicaTokens.Colors.RxSurface,
        badgeTextColor = AutamedicaTokens.Colors.RxText,
        statusLabelRes = R.string.ui_health_feature_rx_badge,
        isEnabled = true,
    ),
    HealthFeature(
        id = "documents",
        titleRes = R.string.ui_health_feature_docs_title,
        descriptionRes = R.string.ui_health_feature_docs_desc,
        icon = Icons.Outlined.Description,
        iconColor = Color.White,
        iconBgColor = AutamedicaTokens.Colors.OrdersVivid,
        badgeBgColor = AutamedicaTokens.Colors.OrdersSurface,
        badgeTextColor = AutamedicaTokens.Colors.OrdersText,
        statusLabelRes = R.string.ui_health_feature_docs_badge,
        isEnabled = true,
    ),
    HealthFeature(
        id = "preventive",
        titleRes = R.string.ui_health_feature_prev_title,
        descriptionRes = R.string.ui_health_feature_prev_desc,
        icon = Icons.Outlined.HealthAndSafety,
        iconColor = Color.White,
        iconBgColor = AutamedicaTokens.Colors.CertificateVivid,
        badgeBgColor = AutamedicaTokens.Colors.CertificateTint,
        badgeTextColor = AutamedicaTokens.Colors.CertificateText,
        statusLabelRes = R.string.ui_health_feature_prev_badge,
        isEnabled = true,
    ),
    HealthFeature(
        id = "vaccines",
        titleRes = R.string.ui_health_feature_vaccines_title,
        descriptionRes = R.string.ui_health_feature_vaccines_desc,
        icon = Icons.Outlined.Vaccines,
        iconColor = AutamedicaTokens.Colors.TextMuted,
        iconBgColor = AutamedicaTokens.Colors.SurfaceMuted,
        badgeBgColor = AutamedicaTokens.Colors.SurfaceMuted,
        badgeTextColor = AutamedicaTokens.Colors.TextMuted,
    ),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HealthScreen(
    onNavigateToAnamnesisForm: () -> Unit = {},
    onNavigateToPreventiveHealth: () -> Unit = {},
    onNavigateToPrescriptions: () -> Unit = {},
    onNavigateToClinicalDocuments: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: HealthViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    Scaffold(
        topBar = {
            AuTopAppBar(
                title = stringResource(R.string.ui_health_title),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            item {
                AnamnesisFeatureCard(
                    summary = uiState.anamnesisSummary,
                    isLoading = uiState.isLoading,
                    error = uiState.error,
                    onRetry = viewModel::refresh,
                    onClick = onNavigateToAnamnesisForm,
                )
            }

            items(otherHealthFeatures) { feature ->
                val onClickAction: (() -> Unit)? = if (feature.isEnabled) {
                    when (feature.id) {
                        "prescriptions" -> onNavigateToPrescriptions
                        "documents" -> onNavigateToClinicalDocuments
                        "preventive" -> onNavigateToPreventiveHealth
                        else -> null
                    }
                } else null

                HealthFeatureCard(
                    feature = feature,
                    onClick = onClickAction,
                )
            }
        }
    }
}

@Composable
private fun HealthFeatureCard(
    feature: HealthFeature,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    AuCard(
        modifier = modifier,
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Card,
        shadowElevation = AutamedicaTokens.Elevation.None,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
        onClick = onClick,
    ) {
        HealthFeatureCardContent(feature = feature)
    }
}

@Composable
private fun HealthFeatureCardContent(feature: HealthFeature) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Surface(
            modifier = Modifier.size(48.dp),
            shape = CircleShape,
            color = feature.iconBgColor,
        ) {
            Icon(
                imageVector = feature.icon,
                contentDescription = null,
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                tint = feature.iconColor,
            )
        }

        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = stringResource(feature.titleRes),
                style = MaterialTheme.typography.titleSmall,
                color = AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = stringResource(feature.descriptionRes),
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextMuted,
            )
        }

        Surface(
            shape = AutamedicaTokens.Shapes.Tag,
            color = feature.badgeBgColor,
        ) {
            Text(
                text = stringResource(feature.statusLabelRes),
                style = AutamedicaTokens.Typography.Caption,
                color = feature.badgeTextColor,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
            )
        }
    }
}

@Composable
private fun AnamnesisFeatureCard(
    summary: AnamnesisSummary?,
    isLoading: Boolean,
    error: String?,
    onRetry: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val statusText = if (isLoading) {
        stringResource(R.string.ui_health_loading)
    } else {
        anamnesisStatusLabel(summary, isPortugueseUi())
    }

    val (statusContainerColor, statusContentColor) = when {
        summary?.status.equals("approved", ignoreCase = true) ||
            summary?.status.equals("completed", ignoreCase = true) ->
            AutamedicaTokens.Colors.SuccessSurface to AutamedicaTokens.Colors.SuccessText
        summary?.status.equals("under_review", ignoreCase = true) ->
            AutamedicaTokens.Colors.RxSurface to AutamedicaTokens.Colors.RxText
        summary?.locked == true ->
            AutamedicaTokens.Colors.DangerSurface to AutamedicaTokens.Colors.DangerText
        else ->
            AutamedicaTokens.Colors.SurfaceMuted to AutamedicaTokens.Colors.TextSecondary
    }

    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    modifier = Modifier.size(48.dp),
                    shape = CircleShape,
                    color = AutamedicaTokens.Colors.CardioVivid,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Description,
                        contentDescription = null,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        tint = Color.White,
                    )
                }

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.ui_health_anamnesis_title),
                        style = MaterialTheme.typography.titleSmall,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = stringResource(R.string.ui_health_anamnesis_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = statusContainerColor,
                ) {
                    Text(
                        text = statusText,
                        style = AutamedicaTokens.Typography.Caption,
                        color = statusContentColor,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }
            }

            if (summary != null) {
                val progress = summary.completionPercentage / 100f
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp),
                    color = AutamedicaTokens.Colors.BrandCeleste,
                    trackColor = AutamedicaTokens.Colors.SurfaceMuted,
                )
                Text(
                    text = stringResource(
                        R.string.ui_health_progress_summary,
                        summary.completionPercentage,
                        summary.completedSections,
                        summary.totalSections,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            } else if (!isLoading) {
                Text(
                    text = stringResource(R.string.ui_health_anamnesis_empty),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            if (error != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = error,
                        color = AutamedicaTokens.Colors.DangerText,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier
                            .weight(1f)
                            .widthIn(max = 220.dp),
                    )
                    TextButton(onClick = onRetry) {
                        Text(stringResource(R.string.ui_health_retry))
                    }
                }
            }
        }
    }
}
