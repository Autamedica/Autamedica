package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.automirrored.rounded.Assignment
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.presentation.common.AuSegmentedBar
import com.autamedica.android.presentation.common.AuSegmentedTab
import com.autamedica.android.presentation.doctors.certificates.DoctorCertificatesScreen
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.medicalorders.DoctorMedicalOrdersScreen
import com.autamedica.android.presentation.main.DoctorDocumentSegment
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Unified Doctor Documents hub inside the documents bottom tab.
 * Preserves semantic document colors (blue Receitas, green Atestados, violet Exames) via canonical
 * [AuSegmentedBar] + [AuSegmentedTab] and directional [AuTabTransition] motion.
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
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AutamedicaTokens.Colors.Background,
        ) {
            AuSegmentedBar(
                modifier = Modifier
                    .statusBarsPadding()
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
            ) {
                AuSegmentedTab(
                    label = stringResource(R.string.docs_tab_prescriptions_short),
                    icon = Icons.Rounded.Medication,
                    unselectedIcon = Icons.Outlined.Medication,
                    selected = selectedSegment == DoctorDocumentSegment.PRESCRIPTIONS,
                    activeIconColor = AutamedicaTokens.Colors.RxVivid,
                    activeSurfaceColor = AutamedicaTokens.Colors.RxSurface,
                    activeBorderColor = AutamedicaTokens.Colors.RxBorder,
                    activeTextColor = AutamedicaTokens.Colors.RxText,
                    minHeight = 52.dp,
                    onClick = { onSelectSegment(DoctorDocumentSegment.PRESCRIPTIONS) },
                    modifier = Modifier.weight(1f),
                )
                AuSegmentedTab(
                    label = stringResource(R.string.docs_tab_certificates_short),
                    icon = Icons.Rounded.Verified,
                    unselectedIcon = Icons.Outlined.Verified,
                    selected = selectedSegment == DoctorDocumentSegment.CERTIFICATES,
                    activeIconColor = AutamedicaTokens.Colors.CertificateVivid,
                    activeSurfaceColor = AutamedicaTokens.Colors.CertificateTint,
                    activeBorderColor = AutamedicaTokens.Colors.SuccessBorder,
                    activeTextColor = AutamedicaTokens.Colors.CertificateText,
                    minHeight = 52.dp,
                    onClick = { onSelectSegment(DoctorDocumentSegment.CERTIFICATES) },
                    modifier = Modifier.weight(1f),
                )
                AuSegmentedTab(
                    label = stringResource(R.string.docs_tab_orders_short),
                    icon = Icons.AutoMirrored.Rounded.Assignment,
                    unselectedIcon = Icons.AutoMirrored.Outlined.Assignment,
                    selected = selectedSegment == DoctorDocumentSegment.ORDERS,
                    activeIconColor = AutamedicaTokens.Colors.OrdersVivid,
                    activeSurfaceColor = AutamedicaTokens.Colors.OrdersSurface,
                    activeBorderColor = AutamedicaTokens.Colors.OrdersBorder,
                    activeTextColor = AutamedicaTokens.Colors.OrdersText,
                    minHeight = 52.dp,
                    onClick = { onSelectSegment(DoctorDocumentSegment.ORDERS) },
                    modifier = Modifier.weight(1f),
                )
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
                orderOf = { it.ordinal },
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
