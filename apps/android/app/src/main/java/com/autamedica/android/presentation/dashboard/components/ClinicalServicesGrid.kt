package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Psychology
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.theme.AutamedicaTokens

data class ServiceItem(
    val title: String,
    val description: String,
    val icon: ImageVector,
    val badgeColor: Color = AutamedicaTokens.Colors.RxVivid,
    val onClick: () -> Unit,
)

@Composable
fun ClinicalServicesGrid(
    onOnlineDoctorClick: () -> Unit,
    onSubscriptionClick: () -> Unit,
    onScheduleClick: () -> Unit,
    onPrescriptionsClick: () -> Unit,
    onHistoryClick: () -> Unit,
    onMentalHealthClick: () -> Unit,
    onPreventionClick: () -> Unit,
    onReproductiveHealthClick: () -> Unit,
    onCommunityClick: () -> Unit,
    onContinuityClick: () -> Unit = {},
    onPharmacyExpressClick: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val services = listOf(
        ServiceItem(
            title = stringResource(id = R.string.patient_pharmacy_express_button),
            description = stringResource(id = R.string.patient_pharmacy_express_desc),
            icon = Icons.Outlined.HealthAndSafety,
            badgeColor = AutamedicaTokens.Colors.CertificateVivid,
            onClick = onPharmacyExpressClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_online_title),
            description = stringResource(R.string.ui_service_online_desc),
            icon = Icons.Rounded.Videocam,
            badgeColor = AutamedicaTokens.Colors.RxVivid,
            onClick = onOnlineDoctorClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_reserve_title),
            description = stringResource(R.string.ui_service_reserve_desc),
            icon = Icons.Outlined.AutoAwesome,
            badgeColor = AutamedicaTokens.Colors.OtherOrdersVivid,
            onClick = onSubscriptionClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_agenda_title),
            description = stringResource(R.string.ui_service_agenda_desc),
            icon = Icons.Rounded.CalendarMonth,
            badgeColor = AutamedicaTokens.Colors.ImagingVivid,
            onClick = onScheduleClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_prescriptions_title),
            description = stringResource(R.string.ui_service_prescriptions_desc),
            icon = Icons.Outlined.Description,
            badgeColor = AutamedicaTokens.Colors.RxVivid,
            onClick = onPrescriptionsClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_history_title),
            description = stringResource(R.string.ui_service_history_desc),
            icon = Icons.Outlined.FavoriteBorder,
            badgeColor = AutamedicaTokens.Colors.CardioVivid,
            onClick = onHistoryClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_mental_title),
            description = stringResource(R.string.ui_service_mental_desc),
            icon = Icons.Outlined.Psychology,
            badgeColor = AutamedicaTokens.Colors.OrdersVivid,
            onClick = onMentalHealthClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_continuity_title),
            description = stringResource(R.string.ui_service_continuity_desc),
            icon = Icons.Outlined.Shield,
            badgeColor = AutamedicaTokens.Colors.CertificateVivid,
            onClick = onContinuityClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_prevention_title),
            description = stringResource(R.string.ui_service_prevention_desc),
            icon = Icons.Outlined.HealthAndSafety,
            badgeColor = AutamedicaTokens.Colors.CertificateVivid,
            onClick = onPreventionClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_reproductive_title),
            description = stringResource(R.string.ui_service_reproductive_desc),
            icon = Icons.Rounded.Favorite,
            badgeColor = AutamedicaTokens.Colors.CardioVivid,
            onClick = onReproductiveHealthClick,
        ),
        ServiceItem(
            title = stringResource(R.string.ui_service_community_title),
            description = stringResource(R.string.ui_service_community_desc),
            icon = Icons.Rounded.Groups,
            badgeColor = AutamedicaTokens.Colors.ImagingVivid,
            onClick = onCommunityClick,
        ),
    )

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
            Text(
                text = stringResource(R.string.ui_services_heading),
                style = MaterialTheme.typography.titleMedium,
                color = AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = stringResource(R.string.ui_services_subtitle),
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
        }

        // 2-Column Responsive Layout
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
            services.chunked(2).forEach { rowItems ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    rowItems.forEach { item ->
                        ServiceCard(
                            item = item,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    // Balance odd count if needed
                    if (rowItems.size == 1) {
                        Spacer(modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun ServiceCard(
    item: ServiceItem,
    modifier: Modifier = Modifier,
) {
    val openLabel = stringResource(R.string.ui_service_open_action, item.title)
    AuCard(
        modifier = modifier
            .sizeIn(minHeight = 136.dp)
            .semantics { onClick(label = openLabel, action = null) },
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
        onClick = item.onClick,
    ) {
        Column(verticalArrangement = Arrangement.SpaceBetween) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(item.badgeColor),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = item.icon,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(24.dp),
                    )
                }

                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.SurfaceSubtle),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(13.dp),
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = item.title,
                    fontSize = AutamedicaTokens.Typography.Body.fontSize,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    lineHeight = AutamedicaTokens.Typography.Body.lineHeight,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = item.description,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
