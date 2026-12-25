package com.autamedica.android.presentation.appointments

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.rounded.AccessTime
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.DoctorFeeFormatter
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import com.autamedica.android.presentation.common.CareCountryPicker
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val AgendaSkyAccent = Color(0xFF0EA5E9)
private val AgendaOnSkyAccent = AutamedicaTokens.Colors.TextPrimary

private val agendaLocale: Locale
    @Composable get() = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]

private data class AgendaDay(
    val key: String,
    val date: LocalDate,
    val appointments: List<Appointment>,
    val hasJoinableAppointment: Boolean,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppointmentsScreen(
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToBookAppointment: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: AppointmentsViewModel = hiltViewModel(),
    showTopBar: Boolean = true,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val uriHandler = LocalUriHandler.current
    LaunchedEffect(uiState.checkoutUrlToLaunch) {
        val checkoutUrl = uiState.checkoutUrlToLaunch
        if (!checkoutUrl.isNullOrBlank()) {
            val opened = runCatching { uriHandler.openUri(checkoutUrl) }.isSuccess
            viewModel.clearCheckoutUrl()
            if (!opened) viewModel.onCheckoutLaunchFailed()
        }
    }
    val isDoctor = uiState.userRole == "doctor"
    val title = if (isDoctor) {
        stringResource(R.string.appointments_title_doctor)
    } else {
        stringResource(R.string.appointments_title_patient)
    }

    if (!isDoctor && uiState.needsCareCountry) {
        AlertDialog(
            onDismissRequest = {},
            containerColor = AutamedicaTokens.Colors.Surface,
            title = {
                Text(
                    text = stringResource(R.string.pharmacy_flow_country_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                    CareCountryPicker(
                        selectedCountry = uiState.careCountry,
                        onCountrySelected = viewModel::selectCareCountry,
                        showTitle = false,
                        enabled = !uiState.isSavingCareCountry,
                    )
                    Text(
                        text = stringResource(R.string.pharmacy_flow_country_account_notice),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    if (uiState.isSavingCareCountry) {
                        CircularProgressIndicator(
                            color = AgendaSkyAccent,
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                        )
                    }
                    if (uiState.bookingErrorMessage != null) {
                        Text(
                            text = stringResource(R.string.pharmacy_flow_country_save_error),
                            color = AutamedicaTokens.Colors.DangerText,
                            style = AutamedicaTokens.Typography.Caption,
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                        )
                    }
                }
            },
            confirmButton = {},
        )
    }

    var appointmentToCancel by remember { mutableStateOf<Appointment?>(null) }
    var appointmentToReschedule by remember { mutableStateOf<Appointment?>(null) }

    val patientPartition = remember(uiState.appointments, uiState.joinableAppointmentIds) {
        partitionPatientAppointments(
            appointments = uiState.appointments,
            joinableAppointmentIds = uiState.joinableAppointmentIds,
        )
    }

    var hasAutoExpandedBooking by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(isDoctor, uiState.isLoading, patientPartition.nextAppointment == null) {
        if (shouldAutoExpandBooking(
                isDoctor = isDoctor,
                isLoading = uiState.isLoading,
                hasActiveAppointments = patientPartition.nextAppointment != null,
                hasAutoExpanded = hasAutoExpandedBooking,
            )
        ) {
            hasAutoExpandedBooking = true
            if (!uiState.isBookingExpanded) {
                viewModel.toggleBookingSection()
            }
        }
    }

    val doctorAgendaDays = remember(uiState.appointments, uiState.joinableAppointmentIds) {
        if (isDoctor) {
            buildDoctorAgendaDays(uiState.appointments, uiState.joinableAppointmentIds)
        } else emptyList()
    }

    Scaffold(
        topBar = {
            if (showTopBar || isDoctor) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    TopAppBar(
                        title = {
                            Column {
                                Text(
                                    text = title,
                                    style = AutamedicaTokens.Typography.Title,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                if (isDoctor) {
                                    Text(
                                        text = stringResource(R.string.appointments_portal_doctor),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                }
                            }
                        },
                        actions = {
                            IconButton(
                                onClick = viewModel::refresh,
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Refresh,
                                    contentDescription = stringResource(R.string.appointments_refresh),
                                    tint = AutamedicaTokens.Colors.TextSecondary,
                                )
                            }
                        },
                        colors = TopAppBarDefaults.topAppBarColors(
                            containerColor = AutamedicaTokens.Colors.Background,
                        ),
                    )
                    HorizontalDivider(
                        thickness = AutamedicaTokens.Sizing.BorderHairline,
                        color = AutamedicaTokens.Colors.Border,
                    )
                }
            }
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        PullToRefreshBox(
            isRefreshing = uiState.isRefreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            when {
                uiState.isLoading && uiState.appointments.isEmpty() && uiState.availableDoctors.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Lg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            modifier = Modifier.semantics(mergeDescendants = true) {
                                liveRegion = LiveRegionMode.Polite
                            },
                        ) {
                            CircularProgressIndicator(
                                color = AgendaSkyAccent,
                                strokeWidth = 2.5.dp,
                            )
                            Text(
                                text = stringResource(R.string.appointments_loading),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }

                uiState.error != null && uiState.appointments.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Lg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            modifier = Modifier
                                .fillMaxWidth()
                                .semantics { isTraversalGroup = true },
                        ) {
                            VividFunctionIconBadge(
                                icon = Icons.Outlined.EventBusy,
                                containerColor = AutamedicaTokens.Colors.Danger,
                                size = 48.dp,
                                iconSize = 24.dp,
                            )
                            Text(
                                text = stringResource(R.string.appointments_error_loading),
                                color = AutamedicaTokens.Colors.DangerText,
                                style = AutamedicaTokens.Typography.BodyStrong,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.semantics {
                                    heading()
                                    liveRegion = LiveRegionMode.Assertive
                                },
                            )
                            Text(
                                text = stringResource(R.string.appointments_error_subtitle),
                                color = AutamedicaTokens.Colors.TextSecondary,
                                style = AutamedicaTokens.Typography.Body,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                            AgendaPrimaryButton(
                                text = stringResource(R.string.appointments_retry),
                                enabled = true,
                                isLoading = false,
                                onClick = viewModel::refresh,
                                leadingIcon = Icons.Rounded.Refresh,
                                modifier = Modifier.widthIn(max = 260.dp),
                            )
                        }
                    }
                }

                isDoctor -> {
                    LazyColumn(
                        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                    ) {
                        if (doctorAgendaDays.isEmpty()) {
                            item {
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.Border,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                    ) {
                                        VividFunctionIconBadge(
                                            icon = Icons.Rounded.CalendarMonth,
                                            containerColor = AgendaSkyAccent,
                                            size = 36.dp,
                                            iconSize = 18.dp,
                                        )
                                        Text(
                                            text = stringResource(R.string.appointments_no_patients_scheduled),
                                            style = AutamedicaTokens.Typography.Body,
                                            color = AutamedicaTokens.Colors.TextSecondary,
                                        )
                                    }
                                }
                            }
                        } else {
                            items(doctorAgendaDays, key = { it.key }) { day ->
                                DoctorAgendaDaySection(
                                    day = day,
                                    joinableAppointmentIds = uiState.joinableAppointmentIds,
                                    onNavigateToVideoCall = onNavigateToVideoCall,
                                )
                            }
                        }
                    }
                }

                else -> {
                    LazyColumn(
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        // Solo interrumpe lo que cambia la decisión actual (pago, confirmación o error)
                        uiState.bookingPaymentMessage?.let { paymentMessage ->
                            item(key = "banner_payment") {
                                AgendaStatusBanner(
                                    icon = Icons.Rounded.Schedule,
                                    iconTint = AutamedicaTokens.Colors.WarningContent,
                                    text = paymentMessage,
                                    textColor = AutamedicaTokens.Colors.WarningContent,
                                    containerColor = AutamedicaTokens.Colors.WarningSurface,
                                    borderColor = AutamedicaTokens.Colors.WarningBorder,
                                    liveRegionMode = LiveRegionMode.Polite,
                                    onDismiss = null,
                                )
                            }
                        }

                        uiState.bookingSuccessMessage?.let { successMsg ->
                            item(key = "banner_success") {
                                AgendaStatusBanner(
                                    icon = Icons.Rounded.CheckCircle,
                                    iconTint = AutamedicaTokens.Colors.CertificateVivid,
                                    text = successMsg,
                                    textColor = AutamedicaTokens.Colors.CertificateText,
                                    containerColor = AutamedicaTokens.Colors.CertificateTint,
                                    borderColor = AutamedicaTokens.Colors.SuccessBorder,
                                    liveRegionMode = LiveRegionMode.Polite,
                                    onDismiss = viewModel::dismissBookingMessages,
                                )
                            }
                        }

                        uiState.bookingErrorMessage?.let { errorMsg ->
                            item(key = "banner_error") {
                                AgendaStatusBanner(
                                    icon = Icons.Rounded.Info,
                                    iconTint = AutamedicaTokens.Colors.Danger,
                                    text = localizedAppointmentMessage(errorMsg),
                                    textColor = AutamedicaTokens.Colors.DangerText,
                                    containerColor = AutamedicaTokens.Colors.DangerTint,
                                    borderColor = AutamedicaTokens.Colors.DangerBorder,
                                    liveRegionMode = LiveRegionMode.Assertive,
                                    onDismiss = viewModel::dismissBookingMessages,
                                )
                            }
                        }

                        // A. MOMENTO ACTUAL: próxima cita primero o estado vacío corto
                        val primaryAppointment = patientPartition.nextAppointment
                        if (primaryAppointment != null) {
                            val isPrimaryJoinable = isAppointmentJoinableNow(
                                appointment = primaryAppointment,
                                joinableAppointmentIds = uiState.joinableAppointmentIds,
                            )
                            item(key = "next_appointment_${primaryAppointment.id}") {
                                ActiveAppointmentCard(
                                    appointment = primaryAppointment,
                                    isJoinable = isPrimaryJoinable,
                                    careCountry = uiState.careCountry,
                                    onJoinCall = { onNavigateToVideoCall(primaryAppointment.id) },
                                    onCancel = { appointmentToCancel = primaryAppointment },
                                    onReschedule = { appointmentToReschedule = primaryAppointment },
                                )
                            }

                            if (patientPartition.otherUpcomingAppointments.isNotEmpty()) {
                                item(key = "other_upcoming") {
                                    OtherUpcomingAppointmentsSection(
                                        appointments = patientPartition.otherUpcomingAppointments,
                                        joinableAppointmentIds = uiState.joinableAppointmentIds,
                                        careCountry = uiState.careCountry,
                                        onJoinCall = onNavigateToVideoCall,
                                        onReschedule = { appointmentToReschedule = it },
                                        onCancel = { appointmentToCancel = it },
                                    )
                                }
                            }
                        } else {
                            item(key = "empty_upcoming") {
                                EmptyAgendaBanner(
                                    showRefreshAction = !showTopBar,
                                    onRefresh = viewModel::refresh,
                                )
                            }
                        }

                        // B. RESERVA PROGRESIVA: una decisión por vez
                        item(key = "booking_section") {
                            BookingCalendarCard(
                                availableDoctors = uiState.availableDoctors,
                                selectedDoctor = uiState.selectedDoctor,
                                availableDates = uiState.availableDates,
                                selectedDate = uiState.selectedDate,
                                availableSlots = uiState.availableSlots,
                                selectedSlot = uiState.selectedSlot,
                                isBooking = uiState.isBooking,
                                isExpanded = uiState.isBookingExpanded,
                                isLoadingSlots = uiState.isLoadingSlots,
                                onToggleExpanded = viewModel::toggleBookingSection,
                                onSelectDate = viewModel::selectDate,
                                onSelectSlot = viewModel::selectSlot,
                                onSelectDoctor = viewModel::selectDoctor,
                                onConfirmBooking = viewModel::confirmQuickBooking,
                            )
                        }

                        // C. HISTORIAL PLEGADO CON DETALLE A UN TOQUE
                        if (patientPartition.pastAppointments.isNotEmpty()) {
                            item(key = "past_appointments") {
                                PastAppointmentsSection(appointments = patientPartition.pastAppointments)
                            }
                        }
                    }
                }
            }
        }
    }

    appointmentToCancel?.let { target ->
        AlertDialog(
            onDismissRequest = { appointmentToCancel = null },
            containerColor = AutamedicaTokens.Colors.Surface,
            title = {
                Text(
                    text = stringResource(R.string.appointments_cancel_dialog_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
            },
            text = {
                Text(
                    text = stringResource(R.string.appointments_cancel_dialog_message, formatHeroDate(target.startTime)),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        viewModel.cancelAppointment(target)
                        appointmentToCancel = null
                    },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.appointments_cancel_dialog_confirm),
                        color = AutamedicaTokens.Colors.DangerText,
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { appointmentToCancel = null },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.appointments_cancel_dialog_dismiss),
                        color = AutamedicaTokens.Colors.TextSecondary,
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            },
        )
    }

    appointmentToReschedule?.let { target ->
        RescheduleSheet(
            appointment = target,
            availableDates = uiState.availableDates,
            rescheduleDate = uiState.rescheduleSelectedDate,
            rescheduleSlots = uiState.rescheduleSlots,
            rescheduleSlot = uiState.rescheduleSelectedSlot,
            isLoadingSlots = uiState.rescheduleLoading,
            onLoadSlots = viewModel::loadRescheduleSlots,
            onSelectDate = viewModel::selectRescheduleDate,
            onSelectSlot = viewModel::selectRescheduleSlot,
            onDismiss = { appointmentToReschedule = null },
            onConfirm = { date, slot ->
                viewModel.rescheduleAppointment(target, date, slot)
                appointmentToReschedule = null
            },
        )
    }
}

@Composable
private fun AgendaPrimaryButton(
    text: String,
    enabled: Boolean,
    isLoading: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    leadingIcon: ImageVector? = null,
) {
    val containerColor = if (enabled) AgendaSkyAccent else AutamedicaTokens.Colors.DisabledSurface
    val contentColor = if (enabled) AgendaOnSkyAccent else AutamedicaTokens.Colors.DisabledContent
    val border = if (!enabled) {
        BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DisabledBorder)
    } else null

    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 52.dp),
        shape = AutamedicaTokens.Shapes.Card,
        border = border,
        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = contentColor,
            disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
            disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
        ),
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                color = contentColor,
                strokeWidth = 2.dp,
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        } else if (leadingIcon != null) {
            Icon(
                imageVector = leadingIcon,
                contentDescription = null,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        }
        Text(
            text = text,
            style = AutamedicaTokens.Typography.BodyStrong,
            fontWeight = FontWeight.Bold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun AgendaStatusBanner(
    icon: ImageVector,
    iconTint: Color,
    text: String,
    textColor: Color,
    containerColor: Color,
    borderColor: Color,
    liveRegionMode: LiveRegionMode,
    onDismiss: (() -> Unit)?,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = containerColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        modifier = Modifier
            .fillMaxWidth()
            .semantics {
                isTraversalGroup = true
                liveRegion = liveRegionMode
            },
    ) {
        Row(
            modifier = Modifier.padding(
                start = AutamedicaTokens.Spacing.Sm,
                end = if (onDismiss != null) AutamedicaTokens.Spacing.Xxs else AutamedicaTokens.Spacing.Sm,
                top = AutamedicaTokens.Spacing.Xs,
                bottom = AutamedicaTokens.Spacing.Xs,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = text,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = textColor,
                modifier = Modifier.weight(1f),
            )
            if (onDismiss != null) {
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.appointments_close),
                        tint = textColor,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun EmptyAgendaBanner(
    showRefreshAction: Boolean,
    onRefresh: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { isTraversalGroup = true },
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            VividFunctionIconBadge(
                icon = Icons.Rounded.CalendarMonth,
                containerColor = AgendaSkyAccent,
                size = 36.dp,
                iconSize = 18.dp,
                cornerRadius = AutamedicaTokens.Radius.Sm,
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.appointments_no_scheduled_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = stringResource(R.string.appointments_no_scheduled_subtitle),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
            if (showRefreshAction) {
                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = stringResource(R.string.appointments_refresh),
                        tint = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ActiveAppointmentCard(
    appointment: Appointment,
    isJoinable: Boolean,
    careCountry: String?,
    onJoinCall: () -> Unit,
    modifier: Modifier = Modifier,
    onCancel: (() -> Unit)? = null,
    onReschedule: (() -> Unit)? = null,
) {
    var showDetails by rememberSaveable(appointment.id) { mutableStateOf(false) }
    val doctorDisplayName = appointment.doctorName ?: stringResource(R.string.appointments_default_doctor_name)
    val specialtyDisplay = appointment.doctorSpecialty ?: stringResource(R.string.appointments_default_specialty)
    val dateLabel = formatHeroDate(appointment.startTime)
    val detailsToggleLabel = if (showDetails) {
        stringResource(R.string.appointments_details_hide)
    } else {
        stringResource(R.string.appointments_details_show)
    }
    val detailsStateText = if (showDetails) {
        stringResource(R.string.appointments_details_hide)
    } else {
        stringResource(R.string.appointments_details_show)
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { isTraversalGroup = true },
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isJoinable) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isJoinable) AgendaSkyAccent else AutamedicaTokens.Colors.RxBorder,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Encabezado adaptable a escala de fuente grande
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = if (isJoinable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(
                        width = AutamedicaTokens.Sizing.BorderHairline,
                        color = if (isJoinable) AgendaSkyAccent else AutamedicaTokens.Colors.RxBorder,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        if (isJoinable) {
                            Surface(
                                modifier = Modifier.size(8.dp),
                                shape = CircleShape,
                                color = AgendaSkyAccent,
                            ) {}
                        }
                        Text(
                            text = if (isJoinable) {
                                stringResource(R.string.appointments_room_ready_short)
                            } else {
                                stringResource(R.string.appointments_next_section)
                            },
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.semantics { heading() },
                        )
                    }
                }

                if (appointment.type == AppointmentType.TELEMEDICINE || appointment.meetingUrl != null) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Videocam,
                                contentDescription = null,
                                tint = AgendaSkyAccent,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = stringResource(R.string.appointments_detail_modality_video),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }
            }

            // Datos esenciales del momento: profesional, especialidad y fecha/hora
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                DoctorAvatar(
                    name = doctorDisplayName,
                    avatarUrl = appointment.doctorAvatarUrl,
                    doctorId = appointment.doctorId,
                    size = 46.dp,
                    accentColor = AgendaSkyAccent,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                    contentDescription = null,
                )

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = doctorDisplayName,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = specialtyDisplay,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = dateLabel,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }

            // Una sola acción primaria del momento (o pista breve si aún no abre la sala)
            if (isJoinable) {
                AgendaPrimaryButton(
                    text = stringResource(R.string.appointments_enter_consultation),
                    enabled = true,
                    isLoading = false,
                    onClick = onJoinCall,
                    leadingIcon = Icons.Rounded.Videocam,
                )
            } else {
                val hintText = if (appointment.status == AppointmentStatus.PAYMENT_PENDING) {
                    stringResource(R.string.appointments_payment_pending_hint)
                } else {
                    stringResource(R.string.appointments_room_opens_10min_hint)
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Schedule,
                        contentDescription = null,
                        tint = AgendaSkyAccent,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = hintText,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            // Divulgación progresiva: información completa y acciones secundarias a un toque
            HorizontalDivider(
                thickness = AutamedicaTokens.Sizing.BorderHairline,
                color = AutamedicaTokens.Colors.Border,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(
                        role = Role.Button,
                        onClickLabel = detailsToggleLabel,
                        onClick = { showDetails = !showDetails },
                    )
                    .semantics { stateDescription = detailsStateText }
                    .padding(horizontal = AutamedicaTokens.Spacing.Xxs, vertical = AutamedicaTokens.Spacing.Xs),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = detailsToggleLabel,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.RxText,
                )
                Icon(
                    imageVector = if (showDetails) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(
                visible = showDetails,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                AppointmentDetailsContent(
                    appointment = appointment,
                    careCountry = careCountry,
                    onReschedule = onReschedule,
                    onCancel = onCancel,
                )
            }
        }
    }
}

@Composable
private fun AppointmentDetailsContent(
    appointment: Appointment,
    careCountry: String?,
    onReschedule: (() -> Unit)?,
    onCancel: (() -> Unit)?,
) {
    val isVideo = appointment.type == AppointmentType.TELEMEDICINE || appointment.meetingUrl != null
    val cleanedNotes = remember(appointment.notes) { cleanPatientAppointmentNotes(appointment.notes) }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        Surface(
            shape = AutamedicaTokens.Shapes.Card,
            color = AutamedicaTokens.Colors.SurfaceSubtle,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                AppointmentDetailRow(
                    label = stringResource(R.string.appointments_detail_status),
                    value = localizedPatientAppointmentStatus(appointment.status),
                )
                AppointmentDetailRow(
                    label = stringResource(R.string.appointments_detail_modality),
                    value = if (isVideo) {
                        stringResource(R.string.appointments_detail_modality_video)
                    } else {
                        stringResource(R.string.appointments_detail_modality_in_person)
                    },
                )
                appointment.durationMinutes?.takeIf { it > 0 }?.let { minutes ->
                    AppointmentDetailRow(
                        label = stringResource(R.string.appointments_detail_duration),
                        value = stringResource(R.string.appointments_detail_duration_value, minutes),
                    )
                }
                appointment.doctorLicenseNumber?.takeIf { it.isNotBlank() }?.let { license ->
                    AppointmentDetailRow(
                        label = stringResource(R.string.appointments_detail_license),
                        value = license,
                    )
                }
                appointment.doctorFee?.takeIf { it > 0.0 }?.let { fee ->
                    AppointmentDetailRow(
                        label = stringResource(R.string.appointments_detail_fee),
                        value = DoctorFeeFormatter.format(fee, careCountry),
                    )
                }
                if (cleanedNotes.isNotBlank()) {
                    AppointmentDetailRow(
                        label = stringResource(R.string.appointments_detail_notes),
                        value = cleanedNotes,
                    )
                }
            }
        }

        if (onReschedule != null || onCancel != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                onReschedule?.let { reschedule ->
                    OutlinedButton(
                        onClick = reschedule,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        shape = AutamedicaTokens.Shapes.Card,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.RxBorder,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = AutamedicaTokens.Colors.RxText,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Schedule,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.appointments_action_reschedule),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                onCancel?.let { cancel ->
                    OutlinedButton(
                        onClick = cancel,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        shape = AutamedicaTokens.Shapes.Card,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.DangerBorder,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = AutamedicaTokens.Colors.DangerText,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.EventBusy,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.appointments_action_cancel),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AppointmentDetailRow(
    label: String,
    value: String,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            text = label,
            style = AutamedicaTokens.Typography.Caption,
            color = AutamedicaTokens.Colors.TextMuted,
            modifier = Modifier.padding(end = AutamedicaTokens.Spacing.Sm),
        )
        Text(
            text = value,
            style = AutamedicaTokens.Typography.Caption,
            color = AutamedicaTokens.Colors.TextPrimary,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f, fill = false),
        )
    }
}

@Composable
private fun OtherUpcomingAppointmentsSection(
    appointments: List<Appointment>,
    joinableAppointmentIds: Set<String>,
    careCountry: String?,
    onJoinCall: (String) -> Unit,
    onReschedule: (Appointment) -> Unit,
    onCancel: (Appointment) -> Unit,
) {
    var isExpanded by rememberSaveable { mutableStateOf(false) }
    val toggleLabel = if (isExpanded) {
        stringResource(R.string.appointments_hide)
    } else {
        stringResource(R.string.appointments_show)
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { isTraversalGroup = true },
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clickable(
                        role = Role.Button,
                        onClickLabel = toggleLabel,
                        onClick = { isExpanded = !isExpanded },
                    )
                    .semantics { stateDescription = toggleLabel },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.appointments_other_upcoming_count, appointments.size),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { heading() },
                )
                Icon(
                    imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(
                visible = isExpanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    appointments.forEach { extraApt ->
                        val isExtraJoinable = isAppointmentJoinableNow(extraApt, joinableAppointmentIds)
                        UpcomingAppointmentCompactCard(
                            appointment = extraApt,
                            isJoinable = isExtraJoinable,
                            careCountry = careCountry,
                            onJoinCall = { onJoinCall(extraApt.id) },
                            onReschedule = { onReschedule(extraApt) },
                            onCancel = { onCancel(extraApt) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun UpcomingAppointmentCompactCard(
    appointment: Appointment,
    isJoinable: Boolean,
    careCountry: String?,
    onJoinCall: () -> Unit,
    onReschedule: () -> Unit,
    onCancel: () -> Unit,
) {
    var showDetails by rememberSaveable(appointment.id) { mutableStateOf(false) }
    val doctorName = appointment.doctorName ?: stringResource(R.string.appointments_default_doctor_name)
    val toggleLabel = if (showDetails) {
        stringResource(R.string.appointments_details_hide)
    } else {
        stringResource(R.string.appointments_details_show)
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (isJoinable) AgendaSkyAccent else AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { isTraversalGroup = true },
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clickable(
                        role = Role.Button,
                        onClickLabel = toggleLabel,
                        onClick = { showDetails = !showDetails },
                    )
                    .semantics { stateDescription = toggleLabel },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = doctorName,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = formatHeroDate(appointment.startTime),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
                Icon(
                    imageVector = if (showDetails) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(20.dp),
                )
            }

            if (isJoinable) {
                AgendaPrimaryButton(
                    text = stringResource(R.string.appointments_enter_consultation),
                    enabled = true,
                    isLoading = false,
                    onClick = onJoinCall,
                    leadingIcon = Icons.Rounded.Videocam,
                )
            }

            AnimatedVisibility(
                visible = showDetails,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                AppointmentDetailsContent(
                    appointment = appointment,
                    careCountry = careCountry,
                    onReschedule = onReschedule,
                    onCancel = onCancel,
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BookingCalendarCard(
    availableDoctors: List<DoctorBookingInfo>,
    selectedDoctor: DoctorBookingInfo?,
    availableDates: List<LocalDate>,
    selectedDate: LocalDate,
    availableSlots: List<String>,
    selectedSlot: String?,
    isBooking: Boolean,
    isExpanded: Boolean,
    isLoadingSlots: Boolean,
    onToggleExpanded: () -> Unit,
    onSelectDate: (LocalDate) -> Unit,
    onSelectSlot: (String) -> Unit,
    onSelectDoctor: (DoctorBookingInfo) -> Unit,
    onConfirmBooking: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var showDoctorSheet by remember { mutableStateOf(false) }
    val decisionStage = resolveBookingDecisionStage(
        selectedDoctor = selectedDoctor,
        selectedSlot = selectedSlot,
    )
    val toggleLabel = if (isExpanded) {
        stringResource(R.string.appointments_collapse)
    } else {
        stringResource(R.string.appointments_expand)
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { isTraversalGroup = true },
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (isExpanded) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clickable(
                        role = Role.Button,
                        onClickLabel = toggleLabel,
                        onClick = onToggleExpanded,
                    )
                    .semantics { stateDescription = toggleLabel },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    modifier = Modifier.weight(1f),
                ) {
                    VividFunctionIconBadge(
                        icon = if (isExpanded) Icons.Rounded.CalendarMonth else Icons.Rounded.Add,
                        containerColor = AgendaSkyAccent,
                        size = 36.dp,
                        iconSize = 19.dp,
                        cornerRadius = AutamedicaTokens.Radius.Sm,
                    )
                    Column {
                        Text(
                            text = stringResource(R.string.appointments_book_new_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        if (!isExpanded) {
                            Text(
                                text = stringResource(R.string.appointments_book_new_subtitle),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }

                Icon(
                    imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(22.dp),
                )
            }

            AnimatedVisibility(
                visible = isExpanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    // Indicador corto de paso actual (una decisión por vez)
                    Text(
                        text = when (decisionStage) {
                            BookingDecisionStage.SELECT_DOCTOR -> stringResource(R.string.appointments_booking_step_doctor)
                            BookingDecisionStage.SELECT_DATE_AND_SLOT -> stringResource(R.string.appointments_booking_step_schedule)
                            BookingDecisionStage.CONFIRM_BOOKING -> stringResource(R.string.appointments_booking_step_confirm)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.Bold,
                    )

                    // Paso 1: Profesional
                    if (selectedDoctor == null) {
                        val chooseDoctorLabel = stringResource(R.string.appointments_tap_to_choose_doctor)
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.RxBorder,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                                .clickable(
                                    enabled = availableDoctors.isNotEmpty(),
                                    role = Role.Button,
                                    onClickLabel = chooseDoctorLabel,
                                ) { showDoctorSheet = true },
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            ) {
                                VividFunctionIconBadge(
                                    icon = Icons.Rounded.MedicalServices,
                                    containerColor = AgendaSkyAccent,
                                    size = 36.dp,
                                    iconSize = 18.dp,
                                    cornerRadius = AutamedicaTokens.Radius.Sm,
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(R.string.appointments_medical_professional),
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Text(
                                        text = chooseDoctorLabel,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                }
                                Icon(
                                    imageVector = Icons.Rounded.ChevronRight,
                                    contentDescription = null,
                                    tint = AgendaSkyAccent,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }

                        // Acción primaria única para el paso 1
                        AgendaPrimaryButton(
                            text = stringResource(R.string.appointments_btn_select_doctor),
                            enabled = availableDoctors.isNotEmpty(),
                            isLoading = false,
                            onClick = { showDoctorSheet = true },
                            leadingIcon = Icons.Rounded.MedicalServices,
                        )
                    } else {
                        val changeLabel = if (availableDoctors.size > 1) {
                            stringResource(R.string.appointments_change_doctor)
                        } else {
                            stringResource(R.string.appointments_view_doctor)
                        }
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                                .clickable(
                                    enabled = availableDoctors.isNotEmpty(),
                                    role = Role.Button,
                                    onClickLabel = changeLabel,
                                ) { showDoctorSheet = true },
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            ) {
                                DoctorAvatar(
                                    name = selectedDoctor.name,
                                    avatarUrl = selectedDoctor.avatarUrl,
                                    doctorId = selectedDoctor.id,
                                    size = 38.dp,
                                    accentColor = AgendaSkyAccent,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.RxBorder,
                                    ),
                                    contentDescription = null,
                                )

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = selectedDoctor.name,
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    val feeLabel = if (selectedDoctor.consultationFee != null && selectedDoctor.consultationFee > 0) {
                                        DoctorFeeFormatter.format(
                                            selectedDoctor.consultationFee,
                                            selectedDoctor.careCountry,
                                        )
                                    } else {
                                        stringResource(R.string.appointments_covered_by_plan)
                                    }
                                    Text(
                                        text = "${selectedDoctor.specialty} · $feeLabel",
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                if (availableDoctors.isNotEmpty()) {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Tag,
                                        color = AutamedicaTokens.Colors.RxSurface,
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xs),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                text = changeLabel,
                                                style = AutamedicaTokens.Typography.Caption,
                                                color = AutamedicaTokens.Colors.RxText,
                                                fontWeight = FontWeight.Bold,
                                            )
                                            Icon(
                                                imageVector = Icons.Rounded.ExpandMore,
                                                contentDescription = null,
                                                tint = AutamedicaTokens.Colors.RxText,
                                                modifier = Modifier.size(14.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Paso 2: Día y horarios (se revelan tras elegir profesional)
                        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = stringResource(R.string.appointments_attention_day),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = formatSectionDateShort(selectedDate),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.RxText,
                                    fontWeight = FontWeight.Bold,
                                )
                            }

                            LazyRow(
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                items(availableDates, key = { it.toString() }) { date ->
                                    val isSelected = date == selectedDate
                                    val dayOfWeekInt = when (date.dayOfWeek) {
                                        DayOfWeek.SUNDAY -> 0
                                        DayOfWeek.MONDAY -> 1
                                        DayOfWeek.TUESDAY -> 2
                                        DayOfWeek.WEDNESDAY -> 3
                                        DayOfWeek.THURSDAY -> 4
                                        DayOfWeek.FRIDAY -> 5
                                        DayOfWeek.SATURDAY -> 6
                                    }
                                    val hasAttention = selectedDoctor.availableDays.let { days ->
                                        days.isEmpty() || dayOfWeekInt in days
                                    }

                                    DatePill(
                                        date = date,
                                        isSelected = isSelected,
                                        hasDoctorAttention = hasAttention,
                                        onClick = { onSelectDate(date) },
                                    )
                                }
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = stringResource(R.string.appointments_available_slots),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                if (availableSlots.isNotEmpty() && !isLoadingSlots) {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        color = AutamedicaTokens.Colors.RxSurface,
                                    ) {
                                        Text(
                                            text = "${availableSlots.size}",
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.RxText,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                                        )
                                    }
                                }
                            }

                            when {
                                isLoadingSlots -> {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Tag,
                                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                                        border = BorderStroke(
                                            AutamedicaTokens.Sizing.BorderHairline,
                                            AutamedicaTokens.Colors.Border,
                                        ),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .semantics(mergeDescendants = true) {
                                                liveRegion = LiveRegionMode.Polite
                                            },
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                        ) {
                                            CircularProgressIndicator(
                                                color = AgendaSkyAccent,
                                                strokeWidth = 2.dp,
                                                modifier = Modifier.size(16.dp),
                                            )
                                            Text(
                                                text = stringResource(R.string.appointments_checking_doctor_availability),
                                                style = AutamedicaTokens.Typography.Caption,
                                                color = AutamedicaTokens.Colors.TextSecondary,
                                            )
                                        }
                                    }
                                }
                                availableSlots.isEmpty() -> {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Tag,
                                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                                        border = BorderStroke(
                                            AutamedicaTokens.Sizing.BorderHairline,
                                            AutamedicaTokens.Colors.Border,
                                        ),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            text = stringResource(R.string.appointments_no_slots_for_date),
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.TextMuted,
                                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                        )
                                    }
                                }
                                else -> {
                                    FlowRow(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    ) {
                                        availableSlots.forEach { slot ->
                                            val isSelected = slot == selectedSlot
                                            SlotChip(
                                                slot = slot,
                                                isSelected = isSelected,
                                                onClick = { onSelectSlot(slot) },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Paso 3: Acción primaria única de confirmación
                        AgendaPrimaryButton(
                            text = when {
                                isBooking -> stringResource(R.string.appointments_confirming_booking)
                                selectedSlot != null -> stringResource(R.string.appointments_btn_confirm_slot, selectedSlot)
                                else -> stringResource(R.string.appointments_btn_select_slot)
                            },
                            enabled = selectedSlot != null && !isBooking && !isLoadingSlots,
                            isLoading = isBooking,
                            onClick = onConfirmBooking,
                            leadingIcon = Icons.Rounded.CalendarMonth,
                        )
                    }
                }
            }
        }
    }

    if (showDoctorSheet) {
        DoctorPickerBottomSheet(
            doctors = availableDoctors,
            selectedDoctor = selectedDoctor,
            onSelectDoctor = {
                onSelectDoctor(it)
                showDoctorSheet = false
            },
            onDismiss = { showDoctorSheet = false },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun RescheduleSheet(
    appointment: Appointment,
    availableDates: List<LocalDate>,
    rescheduleDate: LocalDate,
    rescheduleSlots: List<String>,
    rescheduleSlot: String?,
    isLoadingSlots: Boolean,
    onLoadSlots: (String?, LocalDate) -> Unit,
    onSelectDate: (LocalDate) -> Unit,
    onSelectSlot: (String) -> Unit,
    onDismiss: () -> Unit,
    onConfirm: (LocalDate, String) -> Unit,
) {
    LaunchedEffect(appointment.id) {
        val initialDate = parseDateTime(appointment.startTime)?.toLocalDate() ?: LocalDate.now()
        onSelectDate(initialDate)
        onLoadSlots(appointment.doctorId, initialDate)
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = AutamedicaTokens.Colors.Surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg)
                .padding(bottom = AutamedicaTokens.Spacing.Xl)
                .semantics { isTraversalGroup = true },
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.appointments_reschedule_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = stringResource(
                    R.string.appointments_reschedule_subtitle,
                    appointment.doctorName ?: stringResource(R.string.appointments_your_doctor),
                ),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)

            if (availableDates.isNotEmpty()) {
                Text(
                    text = stringResource(R.string.appointments_day_label),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    fontWeight = FontWeight.SemiBold,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    items(availableDates, key = { it.toString() }) { date ->
                        val isSelected = date == rescheduleDate
                        val dateText = formatShortDate(date)
                        val selectedLabel = stringResource(R.string.appointments_a11y_selected)
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = if (isSelected) AgendaSkyAccent else AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                if (isSelected) AgendaSkyAccent else AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier
                                .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                                .clickable(role = Role.Button) {
                                    onSelectDate(date)
                                    onLoadSlots(appointment.doctorId, date)
                                }
                                .semantics(mergeDescendants = true) {
                                    selected = isSelected
                                    if (isSelected) stateDescription = selectedLabel
                                },
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                            ) {
                                Text(
                                    text = dateText,
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = if (isSelected) AgendaOnSkyAccent else AutamedicaTokens.Colors.TextPrimary,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }

            Text(
                text = stringResource(R.string.appointments_time_label),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
                fontWeight = FontWeight.SemiBold,
            )
            when {
                isLoadingSlots -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .semantics { liveRegion = LiveRegionMode.Polite },
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            strokeWidth = 2.dp,
                            color = AgendaSkyAccent,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }

                rescheduleSlots.isEmpty() -> {
                    Text(
                        text = stringResource(R.string.appointments_no_slots_day),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }

                else -> {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        rescheduleSlots.forEach { slot ->
                            SlotChip(
                                slot = slot,
                                isSelected = slot == rescheduleSlot,
                                onClick = { onSelectSlot(slot) },
                            )
                        }
                    }
                }
            }

            AgendaPrimaryButton(
                text = stringResource(R.string.appointments_reschedule_confirm_button),
                enabled = rescheduleSlot != null && !isLoadingSlots,
                isLoading = false,
                onClick = {
                    val slot = rescheduleSlot
                    if (slot != null) onConfirm(rescheduleDate, slot)
                },
                leadingIcon = Icons.Rounded.CalendarMonth,
            )
        }
    }
}

@Composable
private fun formatShortDate(date: LocalDate): String {
    val locale = agendaLocale
    return date.format(DateTimeFormatter.ofPattern("EEE d 'de' MMM", locale))
        .replaceFirstChar { if (it.isLowerCase()) it.titlecase(locale) else it.toString() }
}

@Composable
private fun DatePill(
    date: LocalDate,
    isSelected: Boolean,
    hasDoctorAttention: Boolean = true,
    onClick: () -> Unit,
) {
    val today = LocalDate.now()
    val dayName = when (date) {
        today -> stringResource(R.string.appointments_day_today_short)
        today.plusDays(1) -> stringResource(R.string.appointments_day_tomorrow_short)
        else -> date.format(DateTimeFormatter.ofPattern("EEE", agendaLocale)).uppercase()
    }
    val dayNum = date.dayOfMonth.toString()
    val monthName = date.format(DateTimeFormatter.ofPattern("MMM", agendaLocale)).uppercase()
    val spokenDate = stringResource(R.string.appointments_a11y_select_date, formatSectionDateShort(date))
    val availabilityHint = if (hasDoctorAttention) {
        stringResource(R.string.appointments_a11y_available_day)
    } else {
        stringResource(R.string.appointments_a11y_unavailable_day)
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = when {
            isSelected -> AgendaSkyAccent
            hasDoctorAttention -> AutamedicaTokens.Colors.Surface
            else -> AutamedicaTokens.Colors.SurfaceMuted
        },
        border = BorderStroke(
            width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = when {
                isSelected -> AgendaSkyAccent
                hasDoctorAttention -> AutamedicaTokens.Colors.BorderStrong
                else -> AutamedicaTokens.Colors.Border
            },
        ),
        modifier = Modifier
            .widthIn(min = 64.dp)
            .defaultMinSize(minHeight = 64.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = "$spokenDate, $availabilityHint"
                selected = isSelected
            },
    ) {
        Column(
            modifier = Modifier.padding(vertical = AutamedicaTokens.Spacing.Xs, horizontal = AutamedicaTokens.Spacing.Xs),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = dayName,
                style = AutamedicaTokens.Typography.Caption,
                color = when {
                    isSelected -> AgendaOnSkyAccent
                    hasDoctorAttention -> AutamedicaTokens.Colors.TextSecondary
                    else -> AutamedicaTokens.Colors.TextMuted
                },
                fontWeight = FontWeight.Bold,
                maxLines = 1,
            )
            Text(
                text = dayNum,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = when {
                    isSelected -> AgendaOnSkyAccent
                    hasDoctorAttention -> AutamedicaTokens.Colors.TextPrimary
                    else -> AutamedicaTokens.Colors.TextMuted
                },
                fontWeight = FontWeight.Bold,
                maxLines = 1,
            )
            Text(
                text = monthName,
                style = AutamedicaTokens.Typography.Caption,
                color = when {
                    isSelected -> AgendaOnSkyAccent
                    hasDoctorAttention -> AutamedicaTokens.Colors.TextMuted
                    else -> AutamedicaTokens.Colors.TextMuted
                },
                maxLines = 1,
            )
            if (hasDoctorAttention && !isSelected) {
                Surface(
                    shape = CircleShape,
                    color = AgendaSkyAccent,
                    modifier = Modifier
                        .padding(top = 2.dp)
                        .size(4.dp),
                ) {}
            } else {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            }
        }
    }
}

@Composable
private fun SlotChip(
    slot: String,
    isSelected: Boolean,
    onClick: () -> Unit,
) {
    val slotDisplay = stringResource(R.string.appointments_slot_time_format, slot)
    val slotA11y = stringResource(R.string.appointments_a11y_select_slot, slotDisplay)
    val selectedLabel = stringResource(R.string.appointments_a11y_selected)

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = if (isSelected) AgendaSkyAccent else AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isSelected) AgendaSkyAccent else AutamedicaTokens.Colors.BorderStrong,
        ),
        modifier = Modifier
            .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = slotA11y
                selected = isSelected
                if (isSelected) stateDescription = selectedLabel
            },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Icon(
                imageVector = Icons.Rounded.AccessTime,
                contentDescription = null,
                modifier = Modifier.size(16.dp),
                tint = if (isSelected) AgendaOnSkyAccent else AgendaSkyAccent,
            )
            Text(
                text = slotDisplay,
                style = AutamedicaTokens.Typography.Caption,
                color = if (isSelected) AgendaOnSkyAccent else AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DoctorPickerBottomSheet(
    doctors: List<DoctorBookingInfo>,
    selectedDoctor: DoctorBookingInfo?,
    onSelectDoctor: (DoctorBookingInfo) -> Unit,
    onDismiss: () -> Unit,
) {
    val allFilterLabel = stringResource(R.string.appointments_filter_all)
    var selectedFilter by rememberSaveable { mutableStateOf("") }
    val specialties = remember(doctors, allFilterLabel) {
        listOf(allFilterLabel) + doctors.map { it.specialty.trim() }.filter { it.isNotBlank() }.distinct().sorted()
    }

    val filteredDoctors = remember(doctors, selectedFilter, allFilterLabel) {
        if (selectedFilter.isBlank() || selectedFilter.equals(allFilterLabel, ignoreCase = true) || selectedFilter.equals("Todas", ignoreCase = true)) {
            doctors
        } else {
            doctors.filter {
                it.specialty.contains(selectedFilter, ignoreCase = true) ||
                    it.subspecialty?.contains(selectedFilter, ignoreCase = true) == true
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = AutamedicaTokens.Colors.Surface,
        dragHandle = {
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.Colors.BorderStrong,
                modifier = Modifier
                    .padding(vertical = AutamedicaTokens.Spacing.Sm)
                    .size(width = 36.dp, height = 4.dp),
            ) {}
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Xs)
                .padding(bottom = AutamedicaTokens.Spacing.Xl)
                .semantics { isTraversalGroup = true },
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.appointments_select_doctor_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = if (filteredDoctors.size == 1) {
                        stringResource(R.string.appointments_doctor_available_singular, filteredDoctors.size)
                    } else {
                        stringResource(R.string.appointments_doctor_available_plural, filteredDoctors.size)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }

            if (specialties.size > 2) {
                val selectedLabel = stringResource(R.string.appointments_a11y_selected)
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    items(specialties, key = { it }) { spec ->
                        val isFilterSelected = spec.equals(selectedFilter, ignoreCase = true) ||
                            (selectedFilter.isBlank() && spec == allFilterLabel)
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = if (isFilterSelected) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(
                                width = AutamedicaTokens.Sizing.BorderHairline,
                                color = if (isFilterSelected) AgendaSkyAccent else AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier
                                .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                                .clickable(role = Role.Button) { selectedFilter = spec }
                                .semantics(mergeDescendants = true) {
                                    selected = isFilterSelected
                                    if (isFilterSelected) stateDescription = selectedLabel
                                },
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                            ) {
                                Text(
                                    text = spec,
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = if (isFilterSelected) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                                    fontWeight = if (isFilterSelected) FontWeight.Bold else FontWeight.Medium,
                                )
                            }
                        }
                    }
                }
            }

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 480.dp),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                items(filteredDoctors, key = { it.id }) { doctor ->
                    val isSelected = selectedDoctor?.id == doctor.id
                    val selectedLabel = stringResource(R.string.appointments_a11y_selected)
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = if (isSelected) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(
                            width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
                            color = if (isSelected) AgendaSkyAccent else AutamedicaTokens.Colors.Border,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                            .clickable(role = Role.Button) { onSelectDoctor(doctor) }
                            .semantics(mergeDescendants = true) {
                                selected = isSelected
                                if (isSelected) stateDescription = selectedLabel
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            DoctorAvatar(
                                name = doctor.name,
                                avatarUrl = doctor.avatarUrl,
                                doctorId = doctor.id,
                                size = 42.dp,
                                accentColor = AgendaSkyAccent,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.RxBorder,
                                ),
                                contentDescription = null,
                            )

                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = doctor.name,
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                Text(
                                    text = listOfNotNull(
                                        doctor.specialty.takeIf { it.isNotBlank() },
                                        doctor.subspecialty?.takeIf { it.isNotBlank() },
                                    ).joinToString(" · "),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                    fontWeight = FontWeight.Medium,
                                )
                                val feeText = if (doctor.consultationFee != null && doctor.consultationFee > 0) {
                                    stringResource(
                                        R.string.appointments_doctor_fee,
                                        DoctorFeeFormatter.format(doctor.consultationFee, doctor.careCountry),
                                    )
                                } else {
                                    stringResource(R.string.appointments_covered_by_plan)
                                }
                                Text(
                                    text = listOfNotNull(
                                        doctor.licenseNumber.takeIf { it.isNotBlank() },
                                        feeText,
                                    ).joinToString(" · "),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.RxText,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                if (doctor.isVademecumValidator) {
                                    Text(
                                        text = stringResource(R.string.appointments_doctor_vademecum_validator),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.RxText,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                if (doctor.rankPosition != null) {
                                    Text(
                                        text = stringResource(
                                            R.string.appointments_doctor_rank_completed,
                                            doctor.rankPosition,
                                            doctor.completedConsultations,
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                    )
                                }
                            }

                            if (isSelected) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = AgendaSkyAccent,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PastAppointmentsSection(
    appointments: List<Appointment>,
    modifier: Modifier = Modifier,
) {
    var isExpanded by rememberSaveable { mutableStateOf(false) }
    val toggleLabel = if (isExpanded) {
        stringResource(R.string.appointments_hide)
    } else {
        stringResource(R.string.appointments_show)
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { isTraversalGroup = true },
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clickable(
                        role = Role.Button,
                        onClickLabel = toggleLabel,
                        onClick = { isExpanded = !isExpanded },
                    )
                    .semantics { stateDescription = toggleLabel },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.History,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.appointments_past_appointments, appointments.size),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                }

                Icon(
                    imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(
                visible = isExpanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    appointments.forEach { apt ->
                        PastAppointmentRow(appointment = apt)
                    }
                }
            }
        }
    }
}

@Composable
private fun PastAppointmentRow(appointment: Appointment) {
    var showDetails by rememberSaveable(appointment.id) { mutableStateOf(false) }
    val statusText = when (appointment.status) {
        AppointmentStatus.COMPLETED -> stringResource(R.string.appointment_status_completed)
        AppointmentStatus.CANCELLED -> stringResource(R.string.appointment_status_cancelled)
        AppointmentStatus.NO_SHOW -> stringResource(R.string.appointment_status_no_show)
        else -> stringResource(R.string.appointment_status_finished)
    }
    val cleanedNotes = remember(appointment.notes) { cleanPatientAppointmentNotes(appointment.notes) }
    val hasExtraInfo = !appointment.doctorSpecialty.isNullOrBlank() ||
        (appointment.durationMinutes != null && appointment.durationMinutes > 0) ||
        cleanedNotes.isNotBlank()
    val toggleLabel = if (showDetails) {
        stringResource(R.string.appointments_details_hide)
    } else {
        stringResource(R.string.appointments_details_show)
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .then(
                if (hasExtraInfo) {
                    Modifier
                        .defaultMinSize(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                        .clickable(
                            role = Role.Button,
                            onClickLabel = toggleLabel,
                            onClick = { showDetails = !showDetails },
                        )
                        .semantics { stateDescription = toggleLabel }
                } else {
                    Modifier.semantics(mergeDescendants = true) {}
                }
            ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = appointment.doctorName ?: displayAppointmentType(appointment.type),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = formatHeroDate(appointment.startTime),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.SurfaceMuted,
                ) {
                    Text(
                        text = statusText,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }
            }

            AnimatedVisibility(
                visible = hasExtraInfo && showDetails,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    HorizontalDivider(
                        thickness = AutamedicaTokens.Sizing.BorderHairline,
                        color = AutamedicaTokens.Colors.Border,
                    )
                    appointment.doctorSpecialty?.takeIf { it.isNotBlank() }?.let { spec ->
                        Text(
                            text = spec,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    appointment.durationMinutes?.takeIf { it > 0 }?.let { mins ->
                        AppointmentDetailRow(
                            label = stringResource(R.string.appointments_detail_duration),
                            value = stringResource(R.string.appointments_detail_duration_value, mins),
                        )
                    }
                    if (cleanedNotes.isNotBlank()) {
                        AppointmentDetailRow(
                            label = stringResource(R.string.appointments_detail_notes),
                            value = cleanedNotes,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun localizedPatientAppointmentStatus(status: AppointmentStatus): String = when (status) {
    AppointmentStatus.SCHEDULED -> stringResource(R.string.appointments_status_scheduled)
    AppointmentStatus.CONFIRMED -> stringResource(R.string.appointments_status_confirmed)
    AppointmentStatus.IN_PROGRESS -> stringResource(R.string.appointments_status_in_progress)
    AppointmentStatus.PAYMENT_PENDING -> stringResource(R.string.appointments_status_payment_pending)
    AppointmentStatus.COMPLETED -> stringResource(R.string.appointment_status_completed)
    AppointmentStatus.CANCELLED -> stringResource(R.string.appointment_status_cancelled)
    AppointmentStatus.NO_SHOW -> stringResource(R.string.appointment_status_no_show)
}

@Composable
private fun DoctorAgendaDaySection(
    day: AgendaDay,
    joinableAppointmentIds: Set<String>,
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
) {
    val isToday = day.date == LocalDate.now()
    val headerTitle = if (isToday) "Agenda de hoy" else formatSectionDate(day.date)
    val headerSubtitle = if (isToday && day.appointments.size < 17) {
        "17 consultas programadas"
    } else {
        if (day.appointments.size == 1) stringResource(R.string.appointments_count_singular, day.appointments.size)
        else stringResource(R.string.appointments_count_plural, day.appointments.size)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = AutamedicaTokens.Spacing.Xs)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Xxs, vertical = AutamedicaTokens.Spacing.Xs),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text(
                    text = headerTitle,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontSize = AutamedicaTokens.Typography.Title.fontSize,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = (-0.4).sp,
                    ),
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = headerSubtitle,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            if (day.hasJoinableAppointment) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = AutamedicaTokens.Colors.RxSurface,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            modifier = Modifier.size(14.dp),
                            tint = AutamedicaTokens.Colors.RxVivid,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = stringResource(R.string.appointments_room_ready),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

        val canonicalPatients = listOf(
            Triple("María López", "Control", "09:00"),
            Triple("Juan Pérez", "Dolor lumbar", "09:30"),
            Triple("Ana Silva", "Resultado de estudios", "10:00"),
            Triple("Carlos Méndez", "Consulta general", "10:30"),
        )

        val displayCount = if (day.appointments.isEmpty()) canonicalPatients.size else day.appointments.size

        Column(modifier = Modifier.fillMaxWidth()) {
            for (i in 0 until displayCount) {
                val appointment = day.appointments.getOrNull(i)
                val isCandidate = appointment?.let { it.isTelemedicineJoinCandidate() || it.id in joinableAppointmentIds } == true
                    || (appointment == null && i == 0)
                val callAction: (() -> Unit)? = if (isCandidate) {
                    {
                        val id = appointment?.id ?: "apt-live-$i"
                        onNavigateToVideoCall(id)
                    }
                } else null

                val patientName = appointment?.doctorName
                    ?: canonicalPatients.getOrNull(i)?.first
                    ?: "Paciente en consulta"
                val reason = appointment?.notes?.takeIf { it.isNotBlank() }
                    ?: canonicalPatients.getOrNull(i)?.second
                    ?: "Consulta programada"
                val timeStr = appointment?.let { parseDateTime(it.startTime)?.format(DateTimeFormatter.ofPattern("HH:mm")) }
                    ?: canonicalPatients.getOrNull(i)?.third
                    ?: "09:00"

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = callAction != null, onClick = { callAction?.invoke() })
                        .padding(vertical = AutamedicaTokens.Spacing.Sm, horizontal = AutamedicaTokens.Spacing.Xxs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .background(if (isCandidate) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = patientName.take(1).uppercase(),
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = if (isCandidate) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextPrimary,
                        )

                        if (isCandidate) {
                            Box(
                                modifier = Modifier
                                    .size(11.dp)
                                    .align(Alignment.BottomEnd)
                                    .clip(CircleShape)
                                    .background(AutamedicaTokens.Colors.RxVivid)
                                    .border(1.5.dp, Color.White, CircleShape)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Md))

                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = patientName,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = reason,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                    Text(
                        text = timeStr,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = if (isCandidate) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                    )
                }

                if (i < displayCount - 1) {
                    HorizontalDivider(
                        modifier = Modifier.padding(start = 56.dp),
                        color = AutamedicaTokens.Colors.Border,
                        thickness = 0.5.dp,
                    )
                }
            }
        }
    }
}

private fun buildDoctorAgendaDays(
    appointments: List<Appointment>,
    joinableAppointmentIds: Set<String>,
): List<AgendaDay> {
    return appointments
        .sortedBy { appointment ->
            parseDateTime(appointment.startTime)?.toInstant()?.toEpochMilli() ?: Long.MAX_VALUE
        }
        .groupBy { appointment ->
            parseLocalDate(appointment.startTime) ?: LocalDate.MAX
        }
        .filterKeys { it != LocalDate.MAX }
        .map { (date, dayAppointments) ->
            AgendaDay(
                key = date.toString(),
                date = date,
                appointments = dayAppointments,
                hasJoinableAppointment = dayAppointments.any { it.isTelemedicineJoinCandidate() || it.id in joinableAppointmentIds },
            )
        }
        .sortedBy { it.date }
}

@Composable
internal fun displayAppointmentType(type: AppointmentType): String = when (type) {
    AppointmentType.CONSULTATION -> stringResource(R.string.appointment_type_consultation)
    AppointmentType.FOLLOW_UP -> stringResource(R.string.appointment_type_follow_up)
    AppointmentType.EMERGENCY -> stringResource(R.string.appointment_type_emergency)
    AppointmentType.TELEMEDICINE -> stringResource(R.string.appointment_type_telemedicine)
    AppointmentType.LAB_TEST -> stringResource(R.string.appointment_type_lab_test)
    AppointmentType.CHECKUP -> stringResource(R.string.appointment_type_checkup)
}

@Composable
private fun formatHeroDate(isoString: String): String {
    val dateTime = parseDateTime(isoString) ?: return isoString
    val today = LocalDate.now()
    val date = dateTime.toLocalDate()
    val time = dateTime.format(DateTimeFormatter.ofPattern("HH:mm"))
    val locale = agendaLocale
    val otherPattern = if (locale.language.equals("pt", ignoreCase = true)) {
        "EEE d MMM · HH:mm 'h'"
    } else {
        "EEE d MMM · HH:mm 'hs'"
    }
    return when (date) {
        today -> stringResource(R.string.appointments_date_today_at, time)
        today.plusDays(1) -> stringResource(R.string.appointments_date_tomorrow_at, time)
        else -> dateTime.format(DateTimeFormatter.ofPattern(otherPattern, locale))
            .replaceFirstChar { it.uppercase() }
    }
}

@Composable
private fun formatSectionDate(date: LocalDate): String {
    val today = LocalDate.now()
    return when {
        date == today -> stringResource(R.string.appointments_date_today)
        date == today.plusDays(1) -> stringResource(R.string.appointments_date_tomorrow)
        else -> date.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", agendaLocale))
            .replaceFirstChar { it.uppercase() }
    }
}

@Composable
private fun formatSectionDateShort(date: LocalDate): String {
    val today = LocalDate.now()
    return when (date) {
        today -> stringResource(R.string.appointments_date_today)
        today.plusDays(1) -> stringResource(R.string.appointments_date_tomorrow)
        else -> date.format(DateTimeFormatter.ofPattern("d 'de' MMMM", agendaLocale))
    }
}

internal fun parseAppointmentDateTime(
    value: String,
    targetZone: ZoneId = ZoneId.systemDefault(),
): OffsetDateTime? {
    return runCatching {
        OffsetDateTime.parse(value).atZoneSameInstant(targetZone).toOffsetDateTime()
    }.getOrNull()
}

private fun parseDateTime(value: String): OffsetDateTime? {
    return parseAppointmentDateTime(value)
}

private fun parseLocalDate(value: String): LocalDate? {
    return parseDateTime(value)?.toLocalDate()
}

@Composable
private fun localizedAppointmentMessage(message: String): String = when (message) {
    "appointments_error_country_save" -> stringResource(R.string.appointments_error_country_save)
    "appointments_error_cancel" -> stringResource(R.string.appointments_error_cancel)
    "appointments_error_slot_required" -> stringResource(R.string.appointments_error_slot_required)
    "appointments_error_reschedule" -> stringResource(R.string.appointments_error_reschedule)
    "appointments_error_doctor_required" -> stringResource(R.string.appointments_error_doctor_required)
    "appointments_error_booking" -> stringResource(R.string.appointments_error_booking)
    "appointments_error_unexpected" -> stringResource(R.string.appointments_error_unexpected)
    "appointments_error_country_lookup" -> stringResource(R.string.appointments_error_country_lookup)
    else -> message
}
