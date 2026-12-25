package com.autamedica.android.presentation.consultation

import com.autamedica.android.presentation.common.PatientMarketSelector
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.appointments.AppointmentsScreen
import com.autamedica.android.presentation.main.PatientConsultSegment
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

/**
 * Unified Patient Consultation hub (Figma v3 segmented pattern).
 * Combines immediate care (ConsultationHubScreen) and scheduled appointments
 * (AppointmentsScreen) under a single unmistakable "Consultar" tab.
 */
@Composable
fun PatientConsultTabScreen(
    selectedSegment: PatientConsultSegment,
    onSelectSegment: (PatientConsultSegment) -> Unit,
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToPharmacyIntake: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var previousOrdinal by remember { mutableIntStateOf(selectedSegment.ordinal) }
    val segmentDirection = selectedSegment.ordinal.compareTo(previousOrdinal)
    SideEffect {
        previousOrdinal = selectedSegment.ordinal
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
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        color = AutamedicaTokens.Colors.SurfaceMuted,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.Border,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(AutamedicaTokens.Spacing.Xxs),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                        ) {
                            ConsultSegmentPill(
                                label = stringResource(R.string.patient_consult_segment_now),
                                activeIcon = Icons.Rounded.Videocam,
                                inactiveIcon = Icons.Outlined.Videocam,
                                selected = selectedSegment == PatientConsultSegment.IMMEDIATE,
                                onClick = { onSelectSegment(PatientConsultSegment.IMMEDIATE) },
                                modifier = Modifier.weight(1f),
                            )
                            ConsultSegmentPill(
                                label = stringResource(R.string.patient_consult_segment_scheduled),
                                activeIcon = Icons.Rounded.CalendarMonth,
                                inactiveIcon = Icons.Outlined.CalendarMonth,
                                selected = selectedSegment == PatientConsultSegment.SCHEDULED,
                                onClick = { onSelectSegment(PatientConsultSegment.SCHEDULED) },
                                modifier = Modifier.weight(1f),
                            )
                        }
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
                direction = segmentDirection,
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

@Composable
private fun ConsultSegmentPill(
    label: String,
    activeIcon: ImageVector,
    inactiveIcon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reducedMotion = LocalReducedMotion.current
    val containerColor by animateColorAsState(
        targetValue = if (selected) AutamedicaTokens.Colors.BrandCeleste else Color.Transparent,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "ConsultSegmentContainer",
    )
    val contentColor by animateColorAsState(
        targetValue = if (selected) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.TextSecondary,
        animationSpec = AutamedicaMotion.microTween(reducedMotion),
        label = "ConsultSegmentContent",
    )

    Surface(
        modifier = modifier
            .sizeIn(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
            .clip(AutamedicaTokens.Shapes.Card)
            .clickable(role = Role.Tab, onClick = onClick),
        shape = AutamedicaTokens.Shapes.Card,
        color = containerColor,
        shadowElevation = if (selected) AutamedicaTokens.Elevation.Subtle else AutamedicaTokens.Elevation.None,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = if (selected) activeIcon else inactiveIcon,
                contentDescription = null,
                tint = contentColor,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            Text(
                text = label,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = contentColor,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
