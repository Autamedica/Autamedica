package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.presentation.doctors.certificates.DoctorCertificatesScreen
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.medicalorders.DoctorMedicalOrdersScreen
import com.autamedica.android.presentation.main.DoctorDocumentSegment
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

/**
 * Unified Doctor Documents hub inside the documents bottom tab.
 */
@Composable
fun DoctorDocumentsTabScreen(
    access: DoctorAccess,
    onRetry: () -> Unit,
    selectedSegment: DoctorDocumentSegment,
    onSelectSegment: (DoctorDocumentSegment) -> Unit,
    onNavigateToCreatePrescription: () -> Unit,
    onNavigateToCreateCertificate: () -> Unit,
    onNavigateToCreateOrder: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var previousSegmentOrdinal by remember { mutableIntStateOf(selectedSegment.ordinal) }
    val transitionDirection = selectedSegment.ordinal.compareTo(previousSegmentOrdinal)
    SideEffect {
        previousSegmentOrdinal = selectedSegment.ordinal
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AutamedicaTokens.Colors.Background,
        ) {
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = AutamedicaTokens.Colors.SurfaceMuted,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .selectableGroup()
                        .height(IntrinsicSize.Min)
                        .padding(AutamedicaTokens.Spacing.Xxs),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    DoctorDocumentSegmentButton(
                        icon = Icons.Outlined.Medication,
                        label = stringResource(R.string.docs_tab_prescriptions_short),
                        selected = selectedSegment == DoctorDocumentSegment.PRESCRIPTIONS,
                        activeIconColor = AutamedicaTokens.Colors.RxVivid,
                        activeSurfaceColor = AutamedicaTokens.Colors.RxSurface,
                        activeBorderColor = AutamedicaTokens.Colors.RxBorder,
                        activeTextColor = AutamedicaTokens.Colors.RxText,
                        onClick = { onSelectSegment(DoctorDocumentSegment.PRESCRIPTIONS) },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    )
                    DoctorDocumentSegmentButton(
                        icon = Icons.Outlined.Verified,
                        label = stringResource(R.string.docs_tab_certificates_short),
                        selected = selectedSegment == DoctorDocumentSegment.CERTIFICATES,
                        activeIconColor = AutamedicaTokens.Colors.CertificateVivid,
                        activeSurfaceColor = AutamedicaTokens.Colors.CertificateTint,
                        activeBorderColor = AutamedicaTokens.Colors.SuccessBorder,
                        activeTextColor = AutamedicaTokens.Colors.CertificateText,
                        onClick = { onSelectSegment(DoctorDocumentSegment.CERTIFICATES) },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    )
                    DoctorDocumentSegmentButton(
                        icon = Icons.AutoMirrored.Outlined.Assignment,
                        label = stringResource(R.string.docs_tab_orders_short),
                        selected = selectedSegment == DoctorDocumentSegment.ORDERS,
                        activeIconColor = AutamedicaTokens.Colors.OrdersVivid,
                        activeSurfaceColor = AutamedicaTokens.Colors.OrdersSurface,
                        activeBorderColor = AutamedicaTokens.Colors.OrdersBorder,
                        activeTextColor = AutamedicaTokens.Colors.OrdersText,
                        onClick = { onSelectSegment(DoctorDocumentSegment.ORDERS) },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    )
                }
            }
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .consumeWindowInsets(WindowInsets.statusBars),
        ) {
            val isPrescription = selectedSegment == DoctorDocumentSegment.PRESCRIPTIONS
            if (!access.canPractice) {
                DoctorAccessScreen(access, onRetry, forDocuments = true, forPrescription = isPrescription)
                return@Box
            }
            AuTabTransition(
                targetState = selectedSegment,
                direction = transitionDirection,
                label = "DoctorDocumentsSegmentTransition",
                modifier = Modifier.fillMaxSize(),
            ) { segment ->
                when (segment) {
                    DoctorDocumentSegment.PRESCRIPTIONS -> DoctorPrescriptionsScreen(
                        onBack = {},
                        onNavigateToCreatePrescription = onNavigateToCreatePrescription,
                        showBackButton = false,
                    )
                    DoctorDocumentSegment.CERTIFICATES -> DoctorCertificatesScreen(
                        onBack = {},
                        onNavigateToCreateCertificate = onNavigateToCreateCertificate,
                        showBackButton = false,
                    )
                    DoctorDocumentSegment.ORDERS -> DoctorMedicalOrdersScreen(
                        onBack = {},
                        onNavigateToCreateOrder = onNavigateToCreateOrder,
                        showBackButton = false,
                    )
                }
            }
        }
    }
}

@Composable
private fun DoctorDocumentSegmentButton(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    activeIconColor: Color,
    activeSurfaceColor: Color,
    activeBorderColor: Color,
    activeTextColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val surfaceColor by animateColorAsState(
        targetValue = if (selected) activeSurfaceColor else Color.Transparent,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "DocSegmentSurface",
    )
    val iconColor by animateColorAsState(
        targetValue = if (selected) activeIconColor else AutamedicaTokens.Colors.TextSecondary,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "DocSegmentIcon",
    )
    val textColor by animateColorAsState(
        targetValue = if (selected) activeTextColor else AutamedicaTokens.Colors.TextSecondary,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "DocSegmentText",
    )

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        color = surfaceColor,
        border = if (selected) BorderStroke(1.5.dp, activeBorderColor) else null,
        shadowElevation = if (selected) AutamedicaTokens.Elevation.Subtle else AutamedicaTokens.Elevation.None,
        modifier = modifier
            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
            .heightIn(min = 64.dp)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Xxs, vertical = AutamedicaTokens.Spacing.Xs),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = iconColor,
                modifier = Modifier.size(22.dp),
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = textColor,
                textAlign = TextAlign.Center,
            )
        }
    }
}
