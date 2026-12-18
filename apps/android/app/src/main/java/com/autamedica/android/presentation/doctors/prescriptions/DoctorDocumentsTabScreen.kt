package com.autamedica.android.presentation.doctors.prescriptions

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
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.presentation.doctors.certificates.DoctorCertificatesScreen
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.medicalorders.DoctorMedicalOrdersScreen
import com.autamedica.android.presentation.main.DoctorDocumentSegment
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.PortalDoctorsAction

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
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(Color.White),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = AutamedicaTokens.Colors.Background,
        ) {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = AutamedicaTokens.Colors.SurfaceMuted,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .selectableGroup()
                        .height(IntrinsicSize.Min)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    DoctorDocumentSegmentButton(
                        icon = Icons.Outlined.Medication,
                        label = stringResource(R.string.docs_tab_prescriptions_short),
                        selected = selectedSegment == DoctorDocumentSegment.PRESCRIPTIONS,
                        onClick = { onSelectSegment(DoctorDocumentSegment.PRESCRIPTIONS) },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    )
                    DoctorDocumentSegmentButton(
                        icon = Icons.Outlined.Verified,
                        label = stringResource(R.string.docs_tab_certificates_short),
                        selected = selectedSegment == DoctorDocumentSegment.CERTIFICATES,
                        onClick = { onSelectSegment(DoctorDocumentSegment.CERTIFICATES) },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                    )
                    DoctorDocumentSegmentButton(
                        icon = Icons.AutoMirrored.Outlined.Assignment,
                        label = stringResource(R.string.docs_tab_orders_short),
                        selected = selectedSegment == DoctorDocumentSegment.ORDERS,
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
            when (selectedSegment) {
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

@Composable
private fun DoctorDocumentSegmentButton(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (selected) PortalDoctorsAction else Color.White,
        border = if (selected) BorderStroke(1.dp, AutamedicaTokens.Colors.Border) else null,
        shadowElevation = if (selected) 1.dp else 0.dp,
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .heightIn(min = 76.dp)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 2.dp, vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) Color.White else PortalDoctorsAction,
                modifier = Modifier.size(26.dp),
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.titleSmall,
                fontSize = 15.sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (selected) Color.White else AutamedicaTokens.Colors.RxText,
                textAlign = TextAlign.Center,
            )
        }
    }
}
