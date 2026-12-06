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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuSurfaceHover
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.PortalPatientsAction
import com.autamedica.android.presentation.theme.PrimaryContainer

/**
 * Prominent 3-pillar clinical issuance bar for Doctors (Receta · Certificado · Órdenes).
 * High-contrast AutaMedica Blue (#0369A1, 5.93:1) — each button opens its creation form directly.
 */
@Composable
fun QuickClinicalActionsBar(
    onNavigateToPrescriptions: () -> Unit,
    onNavigateToCertificates: () -> Unit,
    onNavigateToMedicalOrders: () -> Unit,
    onNavigateToDoctorOnDemand: () -> Unit = {},
    onNavigateToCreateAppointment: () -> Unit = {},
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = stringResource(R.string.ui_clinical_tools),
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 11.5.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 1.sp,
            ),
            color = PortalPatientsAction,
        )

        val actions = listOf(
            ClinicalActionItem(
                label = stringResource(R.string.ui_clinical_prescription),
                icon = Icons.Outlined.Medication,
                onClick = onNavigateToPrescriptions,
            ),
            ClinicalActionItem(
                label = stringResource(R.string.ui_clinical_certificate),
                icon = Icons.Outlined.Verified,
                onClick = onNavigateToCertificates,
            ),
            ClinicalActionItem(
                label = stringResource(R.string.ui_clinical_orders),
                icon = Icons.AutoMirrored.Outlined.Assignment,
                onClick = onNavigateToMedicalOrders,
            ),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            actions.forEach { action ->
                ClinicalActionButton(
                    label = action.label,
                    icon = action.icon,
                    actionCta = if (enabled) {
                        stringResource(R.string.doctor_quick_action_issue_cta)
                    } else {
                        stringResource(R.string.doctor_quick_action_pending_cta)
                    },
                    enabled = enabled,
                    onClick = action.onClick,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }
        }
    }
}

private data class ClinicalActionItem(
    val label: String,
    val icon: ImageVector,
    val onClick: () -> Unit,
)

@Composable
private fun ClinicalActionButton(
    label: String,
    icon: ImageVector,
    actionCta: String,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val hapticFeedback = LocalHapticFeedback.current
    val circleColor = if (enabled) PortalPatientsAction else AuBorder
    val badgeBg = if (enabled) PrimaryContainer else AuSurfaceHover
    val badgeFg = if (enabled) PortalPatientsAction else AuTextSecondary
    val titleColor = if (enabled) AuTextPrimary else AuTextSecondary

    Card(
        onClick = {
            hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onClick()
        },
        enabled = enabled,
        modifier = modifier
            .heightIn(min = 122.dp)
            .shadow(
                elevation = if (enabled) 3.dp else 0.dp,
                shape = RoundedCornerShape(22.dp),
                ambientColor = Color(0x0A000000),
                spotColor = PortalPatientsAction.copy(alpha = 0.14f),
            ),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(
            containerColor = Color.White,
            disabledContainerColor = AuSurfaceHover.copy(alpha = 0.6f),
        ),
        border = BorderStroke(
            1.5.dp,
            if (enabled) PortalPatientsAction.copy(alpha = 0.25f) else AuBorder,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 14.dp, horizontal = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(circleColor),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = if (enabled) Color.White else AuTextSecondary,
                    modifier = Modifier.size(26.dp),
                )
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.titleSmall.copy(
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    lineHeight = 15.sp,
                ),
                color = titleColor,
                maxLines = 2,
                softWrap = true,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = badgeBg,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = if (enabled) Icons.Default.Add else Icons.Outlined.Lock,
                        contentDescription = null,
                        tint = badgeFg,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        text = actionCta,
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.ExtraBold,
                        ),
                        color = badgeFg,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}
