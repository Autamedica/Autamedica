package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.HealthAndSafety
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Compact 2x2 quick-access tiles for secondary clinical areas styled with Figma v3
 * vivid semantic badges on clean white surfaces.
 */
@Composable
fun CompactServicesSection(
    onHistoryClick: () -> Unit,
    onMentalHealthClick: () -> Unit,
    onPreventionClick: () -> Unit,
    onMoreServicesClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Text(
            text = stringResource(R.string.patient_home_other_services_heading),
            style = AutamedicaTokens.Typography.Title.copy(fontSize = AutamedicaTokens.Typography.Section.fontSize, lineHeight = AutamedicaTokens.Typography.Section.lineHeight),
            color = AutamedicaTokens.Colors.TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )

        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                CompactServiceTile(
                    icon = Icons.Rounded.FavoriteBorder,
                    badgeColor = AutamedicaTokens.Colors.CardioVivid,
                    title = stringResource(R.string.patient_home_tile_history),
                    onClick = onHistoryClick,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
                CompactServiceTile(
                    icon = Icons.Rounded.Psychology,
                    badgeColor = AutamedicaTokens.Colors.OrdersVivid,
                    title = stringResource(R.string.patient_home_tile_mental_health),
                    onClick = onMentalHealthClick,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                CompactServiceTile(
                    icon = Icons.Rounded.Shield,
                    badgeColor = AutamedicaTokens.Colors.CertificateVivid,
                    title = stringResource(R.string.patient_home_tile_prevention),
                    onClick = onPreventionClick,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
                CompactServiceTile(
                    icon = Icons.Rounded.GridView,
                    badgeColor = AutamedicaTokens.Colors.RxVivid,
                    title = stringResource(R.string.patient_home_tile_more),
                    onClick = onMoreServicesClick,
                    subtleSurface = true,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }
        }
    }
}

@Composable
private fun CompactServiceTile(
    icon: ImageVector,
    badgeColor: Color,
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    subtleSurface: Boolean = false,
) {
    Surface(
        modifier = modifier
            .heightIn(min = 60.dp)
            .clip(AutamedicaTokens.Shapes.Card)
            .clickable(onClick = onClick),
        shape = AutamedicaTokens.Shapes.Card,
        color = if (subtleSurface) AutamedicaTokens.Colors.SurfaceSubtle else AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Sm,
                ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(badgeColor),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.Surface,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong.copy(fontSize = AutamedicaTokens.Typography.Caption.fontSize, lineHeight = AutamedicaTokens.Typography.Caption.lineHeight),
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MoreServicesBottomSheet(
    onDismiss: () -> Unit,
    onClinicalDocumentsClick: () -> Unit,
    onReproductiveHealthClick: () -> Unit,
    onContinuityClick: () -> Unit,
    onCommunityClick: () -> Unit,
    onHealthReserveClick: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = AutamedicaTokens.Colors.Surface,
        shape = AutamedicaTokens.Shapes.SheetTop,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = AutamedicaTokens.Spacing.Md)
                .padding(bottom = AutamedicaTokens.Spacing.Lg),
        ) {
            Text(
                text = stringResource(R.string.patient_home_more_sheet_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = stringResource(R.string.patient_home_more_sheet_subtitle),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            MoreServiceRow(
                icon = Icons.Rounded.FolderOpen,
                badgeColor = AutamedicaTokens.Colors.OrdersVivid,
                title = stringResource(R.string.patient_home_more_documents_title),
                subtitle = stringResource(R.string.patient_home_more_documents_desc),
                onClick = {
                    onDismiss()
                    onClinicalDocumentsClick()
                },
            )
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)
            MoreServiceRow(
                icon = Icons.Rounded.HealthAndSafety,
                badgeColor = AutamedicaTokens.Colors.CardioVivid,
                title = stringResource(R.string.patient_home_more_reproductive_title),
                subtitle = stringResource(R.string.patient_home_more_reproductive_desc),
                onClick = {
                    onDismiss()
                    onReproductiveHealthClick()
                },
            )
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)
            MoreServiceRow(
                icon = Icons.Rounded.Shield,
                badgeColor = AutamedicaTokens.Colors.CertificateVivid,
                title = stringResource(R.string.patient_home_more_continuity_title),
                subtitle = stringResource(R.string.patient_home_more_continuity_desc),
                onClick = {
                    onDismiss()
                    onContinuityClick()
                },
            )
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)
            MoreServiceRow(
                icon = Icons.Rounded.Groups,
                badgeColor = AutamedicaTokens.Colors.ImagingVivid,
                title = stringResource(R.string.patient_home_more_community_title),
                subtitle = stringResource(R.string.patient_home_more_community_desc),
                onClick = {
                    onDismiss()
                    onCommunityClick()
                },
            )
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)
            MoreServiceRow(
                icon = Icons.Rounded.AutoAwesome,
                badgeColor = AutamedicaTokens.Colors.OtherOrdersVivid,
                title = stringResource(R.string.patient_home_more_reserve_title),
                subtitle = stringResource(R.string.patient_home_more_reserve_desc),
                onClick = {
                    onDismiss()
                    onHealthReserveClick()
                },
            )
        }
    }
}

@Composable
private fun MoreServiceRow(
    icon: ImageVector,
    badgeColor: Color,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
            .clickable(onClick = onClick)
            .padding(vertical = AutamedicaTokens.Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(badgeColor),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.Surface,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = subtitle,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Icon(
            imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
            contentDescription = null,
            tint = AutamedicaTokens.Colors.TextMuted,
            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
        )
    }
}
