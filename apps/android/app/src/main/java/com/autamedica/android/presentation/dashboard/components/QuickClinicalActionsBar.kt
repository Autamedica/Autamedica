package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.rounded.Biotech
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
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
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.LocalDoctorCredentialEditor
import com.autamedica.android.presentation.doctors.common.credentialLabel
import com.autamedica.android.presentation.theme.AutamedicaTokens

private val WideActionsBreakpoint = 560.dp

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
    val certLabel = stringResource(R.string.ui_clinical_certificate)
    val ordersLabel = stringResource(R.string.ui_clinical_orders)
    val pendingLabel = stringResource(R.string.doctor_quick_action_pending_cta)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Text(
            text = stringResource(R.string.ui_clinical_tools),
            style = AutamedicaTokens.Typography.BodyStrong,
            color = AutamedicaTokens.Colors.TextSecondary,
        )

        if (access.canPractice && !prescriptionEnabled) {
            val missing = access.missingForIssuance(prescription = true)
            val labels = missing.map { credentialLabel(it, access.profile?.countryCode) }.joinToString(", ")
            AuCard(
                tone = AuCardTone.SUBTLE,
                shape = AutamedicaTokens.Shapes.Card,
                borderColor = AutamedicaTokens.Colors.WarningBorder,
                contentPadding = PaddingValues(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
            ) {
                Row(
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

        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val isWideLayout = maxWidth >= WideActionsBreakpoint
            if (isWideLayout) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    PrimaryPrescriptionActionCard(
                        label = rxLabel,
                        enabled = prescriptionEnabled,
                        pendingLabel = pendingLabel,
                        compactHorizontal = true,
                        onClick = {
                            hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onNavigateToPrescriptions()
                        },
                        modifier = Modifier
                            .weight(1.75f)
                            .fillMaxHeight(),
                    )
                    SecondaryClinicalActionCard(
                        label = certLabel,
                        icon = Icons.Rounded.VerifiedUser,
                        iconTint = Color.White,
                        iconContainer = AutamedicaTokens.Colors.CertificateVivid,
                        borderColor = AutamedicaTokens.Colors.SuccessBorder,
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
                        label = ordersLabel,
                        icon = Icons.Rounded.Biotech,
                        iconTint = Color.White,
                        iconContainer = AutamedicaTokens.Colors.OrdersVivid,
                        borderColor = AutamedicaTokens.Colors.OrdersBorder,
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
            } else {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    PrimaryPrescriptionActionCard(
                        label = rxLabel,
                        enabled = prescriptionEnabled,
                        pendingLabel = pendingLabel,
                        onClick = {
                            hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onNavigateToPrescriptions()
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        SecondaryClinicalActionCard(
                            label = certLabel,
                            icon = Icons.Rounded.VerifiedUser,
                            iconTint = Color.White,
                            iconContainer = AutamedicaTokens.Colors.CertificateVivid,
                            borderColor = AutamedicaTokens.Colors.SuccessBorder,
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
                            label = ordersLabel,
                            icon = Icons.Rounded.Biotech,
                            iconTint = Color.White,
                            iconContainer = AutamedicaTokens.Colors.OrdersVivid,
                            borderColor = AutamedicaTokens.Colors.OrdersBorder,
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
        }
    }
}

/**
 * Primary emission hero card for digital prescriptions: solid WCAG AA sky-blue container
 * ([AutamedicaTokens.Colors.SkyAction]), crisp white squircle badge with solid rounded
 * medication icon, and bold Title typography so it commands visual hierarchy in ER / guardia.
 */
@Composable
private fun PrimaryPrescriptionActionCard(
    label: String,
    enabled: Boolean,
    pendingLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    compactHorizontal: Boolean = false,
) {
    val containerColor = if (enabled) {
        AutamedicaTokens.Colors.SkyAction
    } else {
        AutamedicaTokens.Colors.DisabledSurface
    }
    val contentColor = if (enabled) {
        AutamedicaTokens.Colors.OnSkyAction
    } else {
        AutamedicaTokens.Colors.DisabledContent
    }
    val border = if (enabled) {
        BorderStroke(AutamedicaTokens.Sizing.BorderInteractive, AutamedicaTokens.Colors.SkyActionPressed)
    } else {
        BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DisabledBorder)
    }
    val innerHorizontalPadding = if (compactHorizontal) AutamedicaTokens.Spacing.Sm else AutamedicaTokens.Spacing.Md
    val innerGap = if (compactHorizontal) AutamedicaTokens.Spacing.Sm else AutamedicaTokens.Spacing.Md
    val badgeSize = if (compactHorizontal) 48.dp else 52.dp
    val iconSize = if (compactHorizontal) 26.dp else 28.dp

    Surface(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .minimumInteractiveComponentSize()
            .heightIn(min = 84.dp),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = containerColor,
        contentColor = contentColor,
        border = border,
        shadowElevation = if (enabled) AutamedicaTokens.Elevation.Card else AutamedicaTokens.Elevation.None,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = innerHorizontalPadding,
                    vertical = AutamedicaTokens.Spacing.Md,
                ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(innerGap),
        ) {
            Box(
                modifier = Modifier
                    .size(badgeSize)
                    .clip(AutamedicaTokens.Shapes.Card)
                    .background(
                        if (enabled) AutamedicaTokens.Colors.Surface
                        else AutamedicaTokens.Colors.SurfaceMuted,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Medication,
                    contentDescription = null,
                    tint = if (enabled) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.DisabledContent,
                    modifier = Modifier.size(iconSize),
                )
            }
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Title,
                color = contentColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (!enabled) {
                PendingActionBadge(label = pendingLabel)
            } else {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.Colors.OnSkyAction.copy(alpha = 0.2f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = label,
                        tint = AutamedicaTokens.Colors.OnSkyAction,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }
        }
    }
}

@Composable
private fun SecondaryClinicalActionCard(
    label: String,
    icon: ImageVector,
    iconTint: Color,
    iconContainer: Color,
    borderColor: Color,
    enabled: Boolean,
    pendingLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .minimumInteractiveComponentSize()
            .heightIn(min = 96.dp),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = if (enabled) AutamedicaTokens.Colors.Surface else AutamedicaTokens.Colors.DisabledSurface,
        border = BorderStroke(
            width = AutamedicaTokens.Sizing.BorderHairline,
            color = if (enabled) borderColor else AutamedicaTokens.Colors.DisabledBorder,
        ),
        shadowElevation = if (enabled) AutamedicaTokens.Elevation.Subtle else AutamedicaTokens.Elevation.None,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Md,
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(AutamedicaTokens.Shapes.Card)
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
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = label,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = if (enabled) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.DisabledContent,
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
