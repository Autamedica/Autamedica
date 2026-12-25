package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.common.AuStatusPill
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun ReadinessMetricsSection(
    anamnesisProgress: Int,
    profileProgress: Int,
    isCompleted: Boolean,
    onPrimaryAction: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Lg),
    ) {
        // Status & Heading Card
        Surface(
            shape = AutamedicaTokens.Shapes.SheetTop,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            shadowElevation = AutamedicaTokens.Elevation.Subtle,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                AuStatusPill(
                    label = stringResource(
                        if (isCompleted) R.string.ui_readiness_status_ok_short
                        else R.string.ui_readiness_status_action
                    ),
                    icon = if (isCompleted) Icons.Outlined.CheckCircle else Icons.Outlined.Info,
                    containerColor = if (isCompleted) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.RxSurface,
                    borderColor = if (isCompleted) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.RxBorder,
                    contentColor = if (isCompleted) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.RxText,
                )

                // Title (responsive on 360dp screens)
                Text(
                    text = stringResource(
                        if (!isCompleted) R.string.ui_readiness_title_pending
                        else R.string.ui_readiness_title_ready
                    ),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )

                // Subtitle
                Text(
                    text = stringResource(
                        if (!isCompleted) R.string.ui_readiness_subtitle_pending
                        else R.string.ui_readiness_subtitle_ready
                    ),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )

                AuPrimaryAction(
                    text = stringResource(
                        if (!isCompleted) R.string.ui_readiness_cta_complete
                        else R.string.ui_readiness_cta_book
                    ),
                    onClick = onPrimaryAction,
                    icon = Icons.AutoMirrored.Rounded.ArrowForward,
                )
            }
        }

        // Metrics Bars Card
        Surface(
            shape = AutamedicaTokens.Shapes.SheetTop,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            shadowElevation = AutamedicaTokens.Elevation.Subtle,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                MetricProgressRow(
                    label = stringResource(R.string.ui_readiness_metric_record),
                    valueText = "$anamnesisProgress%",
                    progressFraction = (anamnesisProgress / 100f).coerceIn(0f, 1f),
                    color = AutamedicaTokens.Colors.BrandCeleste,
                )

                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(AutamedicaTokens.Colors.SurfaceMuted))

                MetricProgressRow(
                    label = stringResource(R.string.ui_readiness_metric_profile),
                    valueText = "$profileProgress%",
                    progressFraction = (profileProgress / 100f).coerceIn(0f, 1f),
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
        }
    }
}

@Composable
private fun MetricProgressRow(
    label: String,
    valueText: String,
    progressFraction: Float,
    color: Color,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom,
        ) {
            Text(
                text = label,
                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                fontWeight = FontWeight.Medium,
                color = AutamedicaTokens.Colors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            Text(
                text = valueText,
                fontSize = AutamedicaTokens.Typography.Title.fontSize,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(AutamedicaTokens.Shapes.Pill)
                .background(AutamedicaTokens.Colors.SurfaceMuted),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction = progressFraction.coerceAtLeast(0.02f))
                    .height(6.dp)
                    .clip(AutamedicaTokens.Shapes.Pill)
                    .background(color),
            )
        }
    }
}
