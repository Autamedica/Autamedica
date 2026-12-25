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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * 3-pillar value strip (Consultas · Recetas · Certificados) styled with Figma v3
 * vivid semantic badges on crisp white cards so the Hero CTA owns the primary hierarchy.
 */
@Composable
fun CoreCarePillarsRow(
    onConsultationsClick: () -> Unit,
    onPrescriptionsClick: () -> Unit,
    onCertificatesClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Min),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        CorePillarCard(
            icon = Icons.Rounded.Videocam,
            badgeColor = AutamedicaTokens.Colors.ImagingVivid,
            title = stringResource(R.string.patient_home_pillar_consultations),
            subtitle = stringResource(R.string.patient_home_pillar_consultations_sub),
            onClick = onConsultationsClick,
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
        )
        CorePillarCard(
            icon = Icons.Rounded.Medication,
            badgeColor = AutamedicaTokens.Colors.RxVivid,
            title = stringResource(R.string.patient_home_pillar_prescriptions),
            subtitle = stringResource(R.string.patient_home_pillar_prescriptions_sub),
            onClick = onPrescriptionsClick,
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
        )
        CorePillarCard(
            icon = Icons.Rounded.Description,
            badgeColor = AutamedicaTokens.Colors.CertificateVivid,
            title = stringResource(R.string.patient_home_pillar_certificates),
            subtitle = stringResource(R.string.patient_home_pillar_certificates_sub),
            onClick = onCertificatesClick,
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
        )
    }
}

@Composable
private fun CorePillarCard(
    icon: ImageVector,
    badgeColor: Color,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier
            .clip(AutamedicaTokens.Shapes.Card)
            .clickable(onClick = onClick),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.None,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Xs,
                    vertical = AutamedicaTokens.Spacing.Md,
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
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
                    contentDescription = title,
                    tint = AutamedicaTokens.Colors.Surface,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong.copy(fontSize = AutamedicaTokens.Typography.Caption.fontSize, lineHeight = AutamedicaTokens.Typography.Caption.lineHeight),
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = subtitle,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                textAlign = TextAlign.Center,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
