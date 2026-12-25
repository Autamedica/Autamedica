package com.autamedica.android.presentation.consultation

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
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import com.autamedica.android.presentation.appointments.AppointmentsScreen
import com.autamedica.android.presentation.common.AuSegmentedBar
import com.autamedica.android.presentation.common.AuSegmentedTab
import com.autamedica.android.presentation.common.PatientMarketSelector
import com.autamedica.android.presentation.main.PatientConsultSegment
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Unified Patient Consultation hub governed by canonical [AuSegmentedBar] + [AuSegmentedTab]
 * and directional [AuTabTransition] motion.
 * Combines immediate care ([ConsultationHubScreen]) and scheduled appointments
 * ([AppointmentsScreen]) with distinct semantic accents (sky immediate vs green scheduled).
 */
@Composable
fun PatientConsultTabScreen(
    selectedSegment: PatientConsultSegment,
    onSelectSegment: (PatientConsultSegment) -> Unit,
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToPharmacyIntake: () -> Unit,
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
            Column(modifier = Modifier.fillMaxWidth()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Xs,
                        ),
                ) {
                    AuSegmentedBar {
                        AuSegmentedTab(
                            label = stringResource(R.string.patient_consult_segment_now),
                            icon = Icons.Rounded.Videocam,
                            unselectedIcon = Icons.Outlined.Videocam,
                            selected = selectedSegment == PatientConsultSegment.IMMEDIATE,
                            activeSurfaceColor = AutamedicaTokens.Colors.RxSurface,
                            activeBorderColor = AutamedicaTokens.Colors.RxBorder,
                            activeIconColor = AutamedicaTokens.Colors.RxVivid,
                            activeTextColor = AutamedicaTokens.Colors.RxText,
                            horizontalLayout = true,
                            minHeight = AutamedicaTokens.Sizing.MinTouchTarget,
                            onClick = { onSelectSegment(PatientConsultSegment.IMMEDIATE) },
                            modifier = Modifier.weight(1f),
                        )
                        AuSegmentedTab(
                            label = stringResource(R.string.patient_consult_segment_scheduled),
                            icon = Icons.Rounded.CalendarMonth,
                            unselectedIcon = Icons.Outlined.CalendarMonth,
                            selected = selectedSegment == PatientConsultSegment.SCHEDULED,
                            activeSurfaceColor = AutamedicaTokens.Colors.CertificateTint,
                            activeBorderColor = AutamedicaTokens.Colors.SuccessBorder,
                            activeIconColor = AutamedicaTokens.Colors.CertificateVivid,
                            activeTextColor = AutamedicaTokens.Colors.CertificateText,
                            horizontalLayout = true,
                            minHeight = AutamedicaTokens.Sizing.MinTouchTarget,
                            onClick = { onSelectSegment(PatientConsultSegment.SCHEDULED) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                PatientMarketSelector()
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .consumeWindowInsets(WindowInsets.statusBars),
        ) {
            AuTabTransition(
                targetState = selectedSegment,
                orderOf = { it.ordinal },
                label = "PatientConsultSegmentTransition",
                modifier = Modifier.fillMaxSize(),
            ) { segment ->
                when (segment) {
                    PatientConsultSegment.IMMEDIATE -> ConsultationHubScreen(
                        onNavigateToVideoCall = onNavigateToVideoCall,
                        onNavigateToBookAppointment = { onSelectSegment(PatientConsultSegment.SCHEDULED) },
                        onNavigateToPharmacyIntake = onNavigateToPharmacyIntake,
                    )
                    PatientConsultSegment.SCHEDULED -> AppointmentsScreen(
                        onNavigateToVideoCall = onNavigateToVideoCall,
                        onNavigateToBookAppointment = { onSelectSegment(PatientConsultSegment.SCHEDULED) },
                        showTopBar = false,
                    )
                }
            }
        }
    }
}
