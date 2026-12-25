package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorStats
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Compact 3-number daily summary (Turnos hoy · En espera · Atendidos) with distinct semantic
 * accents (sky for today's schedule, violet for active queue, green for completed).
 * Automatically hidden when all three counters are 0 to eliminate visual noise.
 */
@Composable
fun NubankClinicalMetricsSection(
    stats: DoctorStats,
    statsAvailable: Boolean,
    modifier: Modifier = Modifier,
) {
    if (!statsAvailable) return
    val allZero = stats.todayAppointments == 0 &&
        stats.pendingAppointments == 0 &&
        stats.completedToday == 0
    if (allZero) return

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Text(
            text = stringResource(R.string.ui_clinical_metrics_title),
            style = AutamedicaTokens.Typography.Badge.copy(
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 1.sp,
            ),
            color = AutamedicaTokens.Colors.TextSecondary,
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            CompactClinicalMetricPill(
                label = stringResource(R.string.doctor_cockpit_metric_today),
                value = stats.todayAppointments.toString(),
                valueColor = AutamedicaTokens.Colors.SkyAction,
                borderColor = AutamedicaTokens.Colors.RxBorder,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
            CompactClinicalMetricPill(
                label = stringResource(R.string.doctor_cockpit_metric_pending),
                value = stats.pendingAppointments.toString(),
                valueColor = AutamedicaTokens.Colors.OrdersText,
                borderColor = AutamedicaTokens.Colors.OrdersBorder,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
            CompactClinicalMetricPill(
                label = stringResource(R.string.doctor_cockpit_metric_completed),
                value = stats.completedToday.toString(),
                valueColor = AutamedicaTokens.Colors.CertificateText,
                borderColor = AutamedicaTokens.Colors.SuccessBorder,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
        }
    }
}

@Composable
private fun CompactClinicalMetricPill(
    label: String,
    value: String,
    valueColor: Color,
    borderColor: Color,
    modifier: Modifier = Modifier,
) {
    AuCard(
        modifier = modifier,
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        borderColor = borderColor,
        shadowElevation = AutamedicaTokens.Elevation.None,
        contentPadding = PaddingValues(
            horizontal = AutamedicaTokens.Spacing.Sm,
            vertical = AutamedicaTokens.Spacing.Sm,
        ),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Text(
                text = value,
                style = AutamedicaTokens.Typography.Title.copy(fontWeight = FontWeight.ExtraBold),
                color = valueColor,
                maxLines = 1,
                softWrap = false,
            )
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Badge.copy(fontWeight = FontWeight.SemiBold),
                color = AutamedicaTokens.Colors.TextSecondary,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
    }
}
