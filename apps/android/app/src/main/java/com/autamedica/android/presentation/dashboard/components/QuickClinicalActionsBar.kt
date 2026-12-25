package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TextButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.LocalDoctorCredentialEditor
import com.autamedica.android.presentation.doctors.common.credentialLabel
import com.autamedica.android.presentation.theme.AutamedicaTokens

private val PrimaryRxIconTint = AutamedicaTokens.Colors.RxVivid
private val PrimaryRxIconContainer = AutamedicaTokens.Colors.RxSurface
private val PrimaryRxCardBorder = AutamedicaTokens.Colors.RxBorder

@Composable
fun QuickClinicalActionsBar(
    access: DoctorAccess,
    onNavigateToPrescriptions: () -> Unit,
    onNavigateToCertificates: () -> Unit,
    onNavigateToMedicalOrders: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val hapticFeedback = LocalHapticFeedback.current
    val enabled = ClinicalIssuanceAccessPolicy.canUseDashboardClinicalQuickActions(access.canPractice) &&
        access.canIssue
    val prescriptionEnabled = enabled && access.canIssuePrescription
    val openEditor = LocalDoctorCredentialEditor.current
    val rxLabel = stringResource(R.string.ui_clinical_prescription)
    val pendingLabel = stringResource(R.string.doctor_quick_action_pending_cta)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Text(
            text = stringResource(R.string.ui_clinical_tools),
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextSecondary,
        )

        if (access.canPractice && !prescriptionEnabled) {
            val missing = access.missingForIssuance(prescription = true)
            val labels = missing.map { credentialLabel(it, access.profile?.countryCode) }.joinToString(", ")
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.WarningSurface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.WarningBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Lock,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.WarningContent,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.ui_clinical_complete_to_issue, labels),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.WarningContent,
                        modifier = Modifier.weight(1f),
                    )
                    missing.firstOrNull()?.let { item ->
                        TextButton(
                            onClick = { openEditor(item) },
                            modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Text(
                                text = stringResource(R.string.ui_clinical_complete_action),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.RxText,
                            )
                        }
                    }
                }
            }
        }

        // Primary daily clinical action: Digital prescription
        Card(
            onClick = {
                hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onNavigateToPrescriptions()
            },
            enabled = prescriptionEnabled,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 72.dp),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
            colors = CardDefaults.cardColors(
                containerColor = AutamedicaTokens.Colors.Surface,
                disabledContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
            ),
            border = BorderStroke(
                1.dp,
                if (prescriptionEnabled) PrimaryRxCardBorder else AutamedicaTokens.Colors.Border,
            ),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Lg))
                        .background(
                            if (prescriptionEnabled) PrimaryRxIconContainer
                            else AutamedicaTokens.Colors.SurfaceMuted,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Medication,
                        contentDescription = null,
                        tint = if (prescriptionEnabled) PrimaryRxIconTint else AutamedicaTokens.Colors.DisabledContent,
                        modifier = Modifier.size(24.dp),
                    )
                }
                Text(
                    text = rxLabel,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = if (prescriptionEnabled) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (!prescriptionEnabled) {
                    PendingActionBadge(label = pendingLabel)
                } else {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                        contentDescription = rxLabel,
                        tint = PrimaryRxIconTint,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }

        // Secondary clinical actions: Certificates & Medical Orders
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            SecondaryClinicalActionCard(
                label = stringResource(R.string.ui_clinical_certificate),
                icon = Icons.Outlined.VerifiedUser,
                iconTint = AutamedicaTokens.Colors.CertificateVivid,
                iconContainer = AutamedicaTokens.Colors.CertificateTint,
                enabled = enabled,
                pendingLabel = pendingLabel,
                onClick = {
                    hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onNavigateToCertificates()
                },
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
            SecondaryClinicalActionCard(
                label = stringResource(R.string.ui_clinical_orders),
                icon = Icons.Outlined.Biotech,
                iconTint = AutamedicaTokens.Colors.OrdersVivid,
                iconContainer = AutamedicaTokens.Colors.OrdersSurface,
                enabled = enabled,
                pendingLabel = pendingLabel,
                onClick = {
                    hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onNavigateToMedicalOrders()
                },
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
        }
    }
}

@Composable
private fun SecondaryClinicalActionCard(
    label: String,
    icon: ImageVector,
    iconTint: Color,
    iconContainer: Color,
    enabled: Boolean,
    pendingLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 104.dp),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        colors = CardDefaults.cardColors(
            containerColor = AutamedicaTokens.Colors.Surface,
            disabledContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
        ),
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Md),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
                    .background(
                        if (enabled) iconContainer else AutamedicaTokens.Colors.SurfaceMuted,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = if (enabled) iconTint else AutamedicaTokens.Colors.DisabledContent,
                    modifier = Modifier.size(22.dp),
                )
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            Text(
                text = label,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = if (enabled) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
            if (!enabled) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                PendingActionBadge(label = pendingLabel)
            }
        }
    }
}

@Composable
private fun PendingActionBadge(label: String) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = AutamedicaTokens.Colors.SurfaceMuted,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Icon(
                imageVector = Icons.Outlined.Lock,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.TextMuted,
                modifier = Modifier.size(12.dp),
            )
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
    }
}
