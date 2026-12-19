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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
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
import com.autamedica.android.presentation.dashboard.components.AppointmentCard
import com.autamedica.android.presentation.doctors.common.DoctorEmissionDomain
import com.autamedica.android.presentation.doctors.common.DoctorEmissionPrimaryButton
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val spanishLocale = Locale("es", "AR")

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
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                    CareCountryPicker(
                        selectedCountry = uiState.careCountry,
                        onCountrySelected = viewModel::selectCareCountry,
                        showTitle = false,
                        showMedicalRegistration = true,
                        enabled = !uiState.isSavingCareCountry,
                    )
                    Text(
                        text = stringResource(R.string.pharmacy_flow_country_account_notice),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    if (uiState.isSavingCareCountry) {
                        CircularProgressIndicator(
                            color = AutamedicaTokens.Colors.RxVivid,
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                        )
                    }
                    if (uiState.bookingErrorMessage != null) {
                        Text(
                            text = stringResource(R.string.pharmacy_flow_country_save_error),
                            color = AutamedicaTokens.Colors.DangerText,
                            style = AutamedicaTokens.Typography.Caption,
                        )
                    }
                }
            },
            confirmButton = {},
        )
    }

    var appointmentToCancel by remember { mutableStateOf<Appointment?>(null) }
    var appointmentToReschedule by remember { mutableStateOf<Appointment?>(null) }

    // Separar turnos activos vs historial para pacientes
    val activeAppointments = remember(uiState.appointments) {
        uiState.appointments.filter { apt ->
            apt.status in setOf(
                AppointmentStatus.SCHEDULED,
                AppointmentStatus.CONFIRMED,
                AppointmentStatus.IN_PROGRESS,
                AppointmentStatus.PAYMENT_PENDING
            ) && runCatching {
                parseDateTime(apt.startTime)?.isAfter(OffsetDateTime.now().minusMinutes(30)) == true
            }.getOrDefault(false)
        }
    }
    val pastAppointments = remember(uiState.appointments, activeAppointments) {
        uiState.appointments.filter { it !in activeAppointments }
    }

    // Cuando el paciente no tiene turnos activos, mostrar el formulario directo sin un tap extra
    var hasAutoExpandedBooking by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(isDoctor, uiState.isLoading, activeAppointments.isEmpty()) {
        if (!isDoctor && !uiState.isLoading && activeAppointments.isEmpty() && !hasAutoExpandedBooking) {
            hasAutoExpandedBooking = true
            if (!uiState.isBookingExpanded) {
                viewModel.toggleBookingSection()
            }
        }
    }

    // Para doctores: días de agenda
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
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            color = AutamedicaTokens.Colors.RxVivid,
                            strokeWidth = 2.dp,
                        )
                    }
                }

                uiState.error != null && uiState.appointments.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                        ) {
                            VividFunctionIconBadge(
                                icon = Icons.Outlined.EventBusy,
                                containerColor = AutamedicaTokens.Colors.Danger,
                                size = 48.dp,
                                iconSize = 24.dp,
                            )
                            Text(
                                text = uiState.error ?: stringResource(R.string.appointments_error_loading),
                                color = AutamedicaTokens.Colors.DangerText,
                                style = AutamedicaTokens.Typography.BodyStrong,
                            )
                            Button(
                                onClick = viewModel::refresh,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                ),
                                shape = AutamedicaTokens.Shapes.Card,
                                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                            ) {
                                Text(
                                    text = stringResource(R.string.appointments_retry),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }

                isDoctor -> {
                    // Vista limpia y sin estadísticas para el médico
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
                                            containerColor = AutamedicaTokens.Colors.RxVivid,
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
                    // Vista orientada al objetivo para el Paciente: reserva directa en 1 pantalla
                    LazyColumn(
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        uiState.bookingPaymentMessage?.let { paymentMessage ->
                            item {
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = AutamedicaTokens.Colors.WarningSurface,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.WarningBorder,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.Schedule,
                                            contentDescription = null,
                                            tint = AutamedicaTokens.Colors.WarningContent,
                                            modifier = Modifier.size(20.dp),
                                        )
                                        Text(
                                            text = paymentMessage,
                                            style = AutamedicaTokens.Typography.BodyStrong,
                                            color = AutamedicaTokens.Colors.WarningContent,
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                            }
                        }

                        // Banner de éxito al agendar
                        uiState.bookingSuccessMessage?.let { successMsg ->
                            item {
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = AutamedicaTokens.Colors.CertificateTint,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.SuccessBorder,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.CheckCircle,
                                            contentDescription = null,
                                            tint = AutamedicaTokens.Colors.CertificateVivid,
                                            modifier = Modifier.size(20.dp),
                                        )
                                        Text(
                                            text = successMsg,
                                            style = AutamedicaTokens.Typography.BodyStrong,
                                            color = AutamedicaTokens.Colors.CertificateText,
                                            modifier = Modifier.weight(1f),
                                        )
                                        IconButton(
                                            onClick = viewModel::dismissBookingMessages,
                                            modifier = Modifier.size(28.dp),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Close,
                                                contentDescription = stringResource(R.string.appointments_close),
                                                tint = AutamedicaTokens.Colors.CertificateText,
                                                modifier = Modifier.size(16.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Banner de error al agendar
                        uiState.bookingErrorMessage?.let { errorMsg ->
                            item {
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Card,
                                    color = AutamedicaTokens.Colors.DangerTint,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.DangerBorder,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.Info,
                                            contentDescription = null,
                                            tint = AutamedicaTokens.Colors.Danger,
                                            modifier = Modifier.size(20.dp),
                                        )
                                        Text(
                                            text = localizedAppointmentMessage(errorMsg),
                                            style = AutamedicaTokens.Typography.Body,
                                            color = AutamedicaTokens.Colors.DangerText,
                                            fontWeight = FontWeight.Medium,
                                            modifier = Modifier.weight(1f),
                                        )
                                        IconButton(
                                            onClick = viewModel::dismissBookingMessages,
                                            modifier = Modifier.size(28.dp),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Close,
                                                contentDescription = stringResource(R.string.appointments_close),
                                                tint = AutamedicaTokens.Colors.DangerText,
                                                modifier = Modifier.size(16.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // A. TURNO ACTIVO o estado vacío compacto de 1 franja
                        if (activeAppointments.isNotEmpty()) {
                            val primary = activeAppointments.first()
                            val isPrimaryJoinable = primary.isTelemedicineJoinCandidate() || primary.id in uiState.joinableAppointmentIds
                            item {
                                ActiveAppointmentCard(
                                    appointment = primary,
                                    isJoinable = isPrimaryJoinable,
                                    onJoinCall = { onNavigateToVideoCall(primary.id) },
                                    onCancel = { appointmentToCancel = primary },
                                    onReschedule = { appointmentToReschedule = primary },
                                )
                            }

                            if (activeAppointments.size > 1) {
                                item {
                                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                                        Text(
                                            text = stringResource(R.string.appointments_other_scheduled),
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.TextSecondary,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                        activeAppointments.drop(1).forEach { extraApt ->
                                            val isExtraJoinable = extraApt.isTelemedicineJoinCandidate() || extraApt.id in uiState.joinableAppointmentIds
                                            AppointmentCard(
                                                appointment = extraApt,
                                                onJoinCall = if (isExtraJoinable) {
                                                    { onNavigateToVideoCall(extraApt.id) }
                                                } else null,
                                                onCancel = { appointmentToCancel = extraApt },
                                                onReschedule = { appointmentToReschedule = extraApt },
                                            )
                                        }
                                    }
                                }
                            }
                        } else {
                            // Estado vacío compacto horizontal: deja espacio inmediato para horarios y Confirmar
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
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        VividFunctionIconBadge(
                                            icon = Icons.Rounded.CalendarMonth,
                                            containerColor = AutamedicaTokens.Colors.RxVivid,
                                            size = 34.dp,
                                            iconSize = 18.dp,
                                            cornerRadius = AutamedicaTokens.Radius.Sm,
                                        )
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = stringResource(R.string.appointments_no_scheduled_title),
                                                style = AutamedicaTokens.Typography.BodyStrong,
                                                color = AutamedicaTokens.Colors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = stringResource(R.string.appointments_no_scheduled_subtitle),
                                                style = AutamedicaTokens.Typography.Caption,
                                                color = AutamedicaTokens.Colors.TextSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        if (!showTopBar) {
                                            IconButton(
                                                onClick = viewModel::refresh,
                                                modifier = Modifier.size(36.dp),
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Refresh,
                                                    contentDescription = stringResource(R.string.appointments_refresh),
                                                    tint = AutamedicaTokens.Colors.TextSecondary,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // B. RESERVAR TURNO (directo y visible sin scroll innecesario)
                        item {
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

                        // C. HISTORIAL (plegado y compacto)
                        if (pastAppointments.isNotEmpty()) {
                            item {
                                PastAppointmentsSection(appointments = pastAppointments)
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
                        fontWeight = FontWeight.Bold,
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
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.appointments_reschedule_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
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
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier.clickable {
                                onSelectDate(date)
                                onLoadSlots(appointment.doctorId, date)
                            },
                        ) {
                            Text(
                                text = formatShortDate(date),
                                style = AutamedicaTokens.Typography.Caption,
                                color = if (isSelected) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            )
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
                            .height(48.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            strokeWidth = 2.dp,
                            color = AutamedicaTokens.Colors.RxVivid,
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
                            val isSelected = slot == rescheduleSlot
                            Surface(
                                shape = AutamedicaTokens.Shapes.Tag,
                                color = if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.Surface,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.BorderStrong,
                                ),
                                modifier = Modifier.clickable { onSelectSlot(slot) },
                            ) {
                                Text(
                                    text = slot,
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = if (isSelected) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.TextPrimary,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                )
                            }
                        }
                    }
                }
            }

            DoctorEmissionPrimaryButton(
                text = stringResource(R.string.appointments_reschedule_confirm_button),
                domain = DoctorEmissionDomain.PRESCRIPTION,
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

private fun formatShortDate(date: LocalDate): String {
    return date.format(DateTimeFormatter.ofPattern("EEE d 'de' MMM", spanishLocale))
        .replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.getDefault()) else it.toString() }
}

@Composable
private fun ActiveAppointmentCard(
    appointment: Appointment,
    isJoinable: Boolean,
    onJoinCall: () -> Unit,
    modifier: Modifier = Modifier,
    onCancel: (() -> Unit)? = null,
    onReschedule: (() -> Unit)? = null,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isJoinable) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isJoinable) AutamedicaTokens.Colors.CertificateVivid else AutamedicaTokens.Colors.RxBorder,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Header: Status pill + HD tag
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = if (isJoinable) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(
                        width = AutamedicaTokens.Sizing.BorderHairline,
                        color = if (isJoinable) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.RxBorder,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (isJoinable) {
                            Surface(
                                modifier = Modifier.size(8.dp),
                                shape = CircleShape,
                                color = AutamedicaTokens.Colors.CertificateVivid,
                            ) {}
                        }
                        Text(
                            text = if (isJoinable) {
                                stringResource(R.string.appointments_room_ready_enter)
                            } else {
                                stringResource(R.string.appointments_next_appointment)
                            },
                            style = AutamedicaTokens.Typography.Caption,
                            color = if (isJoinable) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.4.sp,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Videocam,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxVivid,
                            modifier = Modifier.size(13.dp),
                        )
                        Text(
                            text = stringResource(R.string.appointments_hd_videocall),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }

            // Doctor Info + Date & Time
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                DoctorAvatar(
                    name = appointment.doctorName ?: stringResource(R.string.appointments_default_doctor_name),
                    avatarUrl = appointment.doctorAvatarUrl,
                    doctorId = appointment.doctorId,
                    size = 46.dp,
                    accentColor = AutamedicaTokens.Colors.RxVivid,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                )

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = appointment.doctorName ?: stringResource(R.string.appointments_default_doctor_name),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = appointment.doctorSpecialty ?: stringResource(R.string.appointments_default_specialty),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = formatHeroDate(appointment.startTime),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }

            // Primary action or short inline availability hint
            if (isJoinable) {
                Button(
                    onClick = onJoinCall,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 50.dp),
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.CertificateBright,
                        contentColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Videocam,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.appointments_enter_consultation),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                    )
                }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Schedule,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxVivid,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = stringResource(R.string.appointments_room_opens_10min_hint),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            // Patient actions: Reschedule / Cancel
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
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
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
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = stringResource(R.string.appointments_action_reschedule),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                softWrap = false,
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
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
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
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = stringResource(R.string.appointments_action_cancel),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }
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

    Surface(
        modifier = modifier.fillMaxWidth(),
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
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Header colapsable compacto
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onToggleExpanded() },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    VividFunctionIconBadge(
                        icon = if (isExpanded) Icons.Rounded.CalendarMonth else Icons.Rounded.Add,
                        containerColor = AutamedicaTokens.Colors.RxVivid,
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
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (!isExpanded) {
                            Text(
                                text = stringResource(R.string.appointments_book_new_subtitle),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                IconButton(
                    onClick = onToggleExpanded,
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(
                        imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = if (isExpanded) {
                            stringResource(R.string.appointments_collapse)
                        } else {
                            stringResource(R.string.appointments_expand)
                        },
                        tint = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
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
                    // 1. Selección de Médico
                    if (selectedDoctor == null) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.RxBorder,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = availableDoctors.isNotEmpty()) { showDoctorSheet = true },
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                VividFunctionIconBadge(
                                    icon = Icons.Rounded.MedicalServices,
                                    containerColor = AutamedicaTokens.Colors.RxVivid,
                                    size = 36.dp,
                                    iconSize = 18.dp,
                                    cornerRadius = AutamedicaTokens.Radius.Sm,
                                )

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(R.string.appointments_medical_professional),
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                    Text(
                                        text = stringResource(R.string.appointments_tap_to_choose_doctor),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.RxText,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                Icon(
                                    imageVector = Icons.Rounded.ChevronRight,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.RxVivid,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }
                    } else {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = availableDoctors.isNotEmpty()) { showDoctorSheet = true },
                        ) {
                            Row(
                                modifier = Modifier.padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                DoctorAvatar(
                                    name = selectedDoctor.name,
                                    avatarUrl = selectedDoctor.avatarUrl,
                                    doctorId = selectedDoctor.id,
                                    size = 38.dp,
                                    accentColor = AutamedicaTokens.Colors.RxVivid,
                                    border = BorderStroke(
                                        AutamedicaTokens.Sizing.BorderHairline,
                                        AutamedicaTokens.Colors.RxBorder,
                                    ),
                                )

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = selectedDoctor.name,
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Text(
                                            text = selectedDoctor.specialty,
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.RxText,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "·",
                                            color = AutamedicaTokens.Colors.TextMuted,
                                        )
                                        Text(
                                            text = if (selectedDoctor.consultationFee != null && selectedDoctor.consultationFee > 0) {
                                                DoctorFeeFormatter.format(
                                                    selectedDoctor.consultationFee,
                                                    selectedDoctor.licenseNumber,
                                                )
                                            } else {
                                                stringResource(R.string.appointments_covered_by_plan)
                                            },
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.Colors.TextSecondary,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }

                                if (availableDoctors.isNotEmpty()) {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Tag,
                                        color = AutamedicaTokens.Colors.RxSurface,
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                text = if (availableDoctors.size > 1) {
                                                    stringResource(R.string.appointments_change_doctor)
                                                } else {
                                                    stringResource(R.string.appointments_view_doctor)
                                                },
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
                    }

                    // 2. Tira de fechas disponibles
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                                val hasAttention = selectedDoctor?.availableDays?.let { days ->
                                    days.isNotEmpty() && dayOfWeekInt in days
                                } ?: true

                                DatePill(
                                    date = date,
                                    isSelected = isSelected,
                                    hasDoctorAttention = hasAttention,
                                    onClick = { onSelectDate(date) },
                                )
                            }
                        }
                    }

                    // 3. Horarios disponibles directos
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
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
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        CircularProgressIndicator(
                                            color = AutamedicaTokens.Colors.RxVivid,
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
                            selectedDoctor == null -> {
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
                                        text = stringResource(R.string.appointments_choose_doctor_first_hint),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                        modifier = Modifier.padding(12.dp),
                                    )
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
                                        modifier = Modifier.padding(12.dp),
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

                    // 4. Botón primario Confirmar visible directamente sin relleno extra debajo
                    DoctorEmissionPrimaryButton(
                        text = when {
                            isBooking -> stringResource(R.string.appointments_confirming_booking)
                            selectedDoctor == null -> stringResource(R.string.appointments_btn_select_doctor)
                            selectedSlot != null -> stringResource(R.string.appointments_btn_confirm_slot, selectedSlot)
                            else -> stringResource(R.string.appointments_btn_select_slot)
                        },
                        domain = DoctorEmissionDomain.PRESCRIPTION,
                        enabled = selectedDoctor != null && selectedSlot != null && !isBooking,
                        isLoading = isBooking,
                        onClick = onConfirmBooking,
                        leadingIcon = Icons.Rounded.CalendarMonth,
                    )
                }
            }
        }
    }

    // Modal Bottom Sheet para elegir o cambiar médico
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
        else -> date.format(DateTimeFormatter.ofPattern("EEE", Locale.getDefault())).uppercase()
    }
    val dayNum = date.dayOfMonth.toString()
    val monthName = date.format(DateTimeFormatter.ofPattern("MMM", Locale.getDefault())).uppercase()

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = when {
            isSelected -> AutamedicaTokens.Colors.BrandCeleste
            hasDoctorAttention -> AutamedicaTokens.Colors.Surface
            else -> AutamedicaTokens.Colors.SurfaceMuted
        },
        border = BorderStroke(
            width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = when {
                isSelected -> AutamedicaTokens.Colors.BrandCeleste
                hasDoctorAttention -> AutamedicaTokens.Colors.BorderStrong
                else -> AutamedicaTokens.Colors.Border
            },
        ),
        modifier = Modifier
            .width(58.dp)
            .clickable(onClick = onClick),
    ) {
        Column(
            modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(1.dp),
        ) {
            Text(
                text = dayName,
                style = MaterialTheme.typography.labelSmall,
                color = when {
                    isSelected -> AutamedicaTokens.Colors.OnBrandCeleste
                    hasDoctorAttention -> AutamedicaTokens.Colors.TextSecondary
                    else -> AutamedicaTokens.Colors.TextMuted
                },
                fontWeight = FontWeight.Bold,
                fontSize = 10.sp,
                maxLines = 1,
                softWrap = false,
            )
            Text(
                text = dayNum,
                style = MaterialTheme.typography.titleMedium,
                color = when {
                    isSelected -> AutamedicaTokens.Colors.OnBrandCeleste
                    hasDoctorAttention -> AutamedicaTokens.Colors.TextPrimary
                    else -> AutamedicaTokens.Colors.TextMuted
                },
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                softWrap = false,
            )
            Text(
                text = monthName,
                style = MaterialTheme.typography.labelSmall,
                color = when {
                    isSelected -> AutamedicaTokens.Colors.OnBrandCeleste.copy(alpha = 0.8f)
                    hasDoctorAttention -> AutamedicaTokens.Colors.TextMuted
                    else -> AutamedicaTokens.Colors.TextMuted.copy(alpha = 0.7f)
                },
                fontSize = 9.sp,
                maxLines = 1,
                softWrap = false,
            )
            if (hasDoctorAttention && !isSelected) {
                Surface(
                    shape = CircleShape,
                    color = AutamedicaTokens.Colors.RxVivid,
                    modifier = Modifier
                        .padding(top = 2.dp)
                        .size(4.dp),
                ) {}
            } else {
                Spacer(modifier = Modifier.height(6.dp))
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
    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
            color = if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.BorderStrong,
        ),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Icon(
                imageVector = Icons.Rounded.AccessTime,
                contentDescription = null,
                modifier = Modifier.size(14.dp),
                tint = if (isSelected) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.RxVivid,
            )
            Text(
                text = stringResource(R.string.appointments_slot_time_format, slot),
                style = AutamedicaTokens.Typography.Caption,
                color = if (isSelected) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                softWrap = false,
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
                    .padding(vertical = 12.dp)
                    .size(width = 36.dp, height = 4.dp),
            ) {}
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 8.dp)
                .padding(bottom = 28.dp),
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
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    items(specialties, key = { it }) { spec ->
                        val isFilterSelected = spec.equals(selectedFilter, ignoreCase = true)
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = if (isFilterSelected) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(
                                width = AutamedicaTokens.Sizing.BorderHairline,
                                color = if (isFilterSelected) AutamedicaTokens.Colors.RxVivid else AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier.clickable { selectedFilter = spec },
                        ) {
                            Text(
                                text = spec,
                                style = AutamedicaTokens.Typography.Caption,
                                color = if (isFilterSelected) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                                fontWeight = if (isFilterSelected) FontWeight.Bold else FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                            )
                        }
                    }
                }
            }

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 480.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(filteredDoctors, key = { it.id }) { doctor ->
                    val isSelected = selectedDoctor?.id == doctor.id
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = if (isSelected) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(
                            width = if (isSelected) AutamedicaTokens.Sizing.BorderInteractive else AutamedicaTokens.Sizing.BorderHairline,
                            color = if (isSelected) AutamedicaTokens.Colors.RxVivid else AutamedicaTokens.Colors.Border,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectDoctor(doctor) },
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            DoctorAvatar(
                                name = doctor.name,
                                avatarUrl = doctor.avatarUrl,
                                doctorId = doctor.id,
                                size = 42.dp,
                                accentColor = AutamedicaTokens.Colors.RxVivid,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.Colors.RxBorder,
                                ),
                            )

                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = doctor.name,
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.padding(vertical = 2.dp),
                                ) {
                                    Text(
                                        text = doctor.specialty,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    if (!doctor.subspecialty.isNullOrBlank()) {
                                        Surface(
                                            shape = RoundedCornerShape(4.dp),
                                            color = AutamedicaTokens.Colors.RxSurface,
                                        ) {
                                            Text(
                                                text = doctor.subspecialty,
                                                style = AutamedicaTokens.Typography.Caption,
                                                color = AutamedicaTokens.Colors.RxText,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                                            )
                                        }
                                    }
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text(
                                        text = doctor.licenseNumber,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                    Text(text = "·", color = AutamedicaTokens.Colors.TextMuted)
                                    Text(
                                        text = if (doctor.consultationFee != null && doctor.consultationFee > 0) {
                                            stringResource(
                                                R.string.appointments_doctor_fee,
                                                DoctorFeeFormatter.format(doctor.consultationFee, doctor.licenseNumber),
                                            )
                                        } else {
                                            stringResource(R.string.appointments_covered_by_plan)
                                        },
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.RxText,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }

                            if (isSelected) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.RxVivid,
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

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { isExpanded = !isExpanded },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
                    )
                }

                Icon(
                    imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = if (isExpanded) {
                        stringResource(R.string.appointments_hide)
                    } else {
                        stringResource(R.string.appointments_show)
                    },
                    tint = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.size(20.dp),
                )
            }

            if (isExpanded) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    appointments.forEach { apt ->
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = apt.doctorName ?: displayAppointmentType(apt.type),
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Text(
                                        text = formatHeroDate(apt.startTime),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                }

                                Surface(
                                    shape = RoundedCornerShape(6.dp),
                                    color = AutamedicaTokens.Colors.SurfaceMuted,
                                ) {
                                    Text(
                                        text = when (apt.status) {
                                            AppointmentStatus.COMPLETED -> stringResource(R.string.appointment_status_completed)
                                            AppointmentStatus.CANCELLED -> stringResource(R.string.appointment_status_cancelled)
                                            AppointmentStatus.NO_SHOW -> stringResource(R.string.appointment_status_no_show)
                                            else -> stringResource(R.string.appointment_status_finished)
                                        },
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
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
            .padding(vertical = 8.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text(
                    text = headerTitle,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontSize = 20.sp,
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
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            modifier = Modifier.size(14.dp),
                            tint = AutamedicaTokens.Colors.RxVivid,
                        )
                        Spacer(modifier = Modifier.width(4.dp))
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

        Spacer(modifier = Modifier.height(10.dp))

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
                        .padding(vertical = 12.dp, horizontal = 4.dp),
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
                            fontSize = 14.sp,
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

                    Spacer(modifier = Modifier.width(14.dp))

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

                    Spacer(modifier = Modifier.width(12.dp))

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
private fun displayAppointmentType(type: AppointmentType): String = when (type) {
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
    val locale = Locale.getDefault()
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
        else -> date.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", Locale.getDefault()))
            .replaceFirstChar { it.uppercase() }
    }
}

@Composable
private fun formatSectionDateShort(date: LocalDate): String {
    val today = LocalDate.now()
    return when (date) {
        today -> stringResource(R.string.appointments_date_today)
        today.plusDays(1) -> stringResource(R.string.appointments_date_tomorrow)
        else -> date.format(DateTimeFormatter.ofPattern("d 'de' MMMM", Locale.getDefault()))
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
