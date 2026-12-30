package com.autamedica.android.presentation.dashboard

import com.autamedica.android.presentation.common.LocalCareMarket
import com.autamedica.android.presentation.common.PatientMarketSelector
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Scaffold
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.domain.model.isTelemedicineJoinCandidate
import com.autamedica.android.navigation.VIDEO_PREVIEW_APPOINTMENT_ID
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.dashboard.components.AvailableDoctorsCarousel
import com.autamedica.android.presentation.dashboard.components.CompactServicesSection
import com.autamedica.android.presentation.dashboard.components.CoreCarePillarsRow
import com.autamedica.android.presentation.dashboard.components.MoreServicesBottomSheet
import com.autamedica.android.presentation.dashboard.components.NotificationsBottomSheet
import com.autamedica.android.presentation.dashboard.components.PatientDashboardHeader
import com.autamedica.android.presentation.dashboard.components.PatientHeroSection
import com.autamedica.android.presentation.dashboard.components.PatientWalletBottomSheet
import com.autamedica.android.presentation.dashboard.components.ProfileReadinessCompactBanner
import com.autamedica.android.presentation.dashboard.components.UpcomingAppointmentHeroCard
import com.autamedica.android.presentation.dashboard.components.WalletTopupDialog
import com.autamedica.android.presentation.payments.AutamedicaBricksPaymentSheet
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens

private const val PATIENT_TAB_CONSULT = 1

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToTab: (Int) -> Unit = {},
    onNavigateToPatientProfile: () -> Unit = {},
    onNavigateToAnamnesisForm: () -> Unit = {},
    onNavigateToConsultationReports: () -> Unit = {},
    onNavigateToPreventiveHealth: () -> Unit = {},
    onNavigateToBookAppointment: () -> Unit = {},
    onNavigateToPrescriptions: () -> Unit = {},
    onNavigateToCertificates: () -> Unit = onNavigateToPrescriptions,
    onNavigateToMedicalOrders: () -> Unit = onNavigateToPrescriptions,
    onNavigateToChatList: () -> Unit = {},
    onNavigateToClinicalDocuments: () -> Unit = {},
    onNavigateToChatConversation: (chatId: String) -> Unit = {},
    onNavigateToPsychiatry: () -> Unit = {},
    onNavigateToReproductiveHealth: () -> Unit = {},
    onNavigateToCommunity: () -> Unit = {},
    onNavigateToHealthReserve: () -> Unit = {},
    onOpenHealthReserveDetail: (
        tier: String,
        credits: Int,
        maxCap: Int,
        careCountry: String?,
        walletCurrency: String?,
    ) -> Unit = { _, _, _, _, _ -> },
    onNavigateToContinuityStatus: () -> Unit = {},
    onNavigateToPharmacyIntake: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: DashboardViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val market = LocalCareMarket.current
    val walletCurrency = uiState.walletCurrency?.takeIf { it == market?.currency }
    val uriHandler = LocalUriHandler.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var showMoreServicesSheet by remember { mutableStateOf(false) }

    DisposableEffect(lifecycleOwner, uiState.walletTopupStatus, uiState.isWalletSheetOpen) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME &&
                (uiState.walletTopupStatus == WalletTopupStatus.PENDING_WEBHOOK || uiState.isWalletSheetOpen)
            ) {
                viewModel.refreshWallet()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    LaunchedEffect(uiState.checkoutUrlToLaunch) {
        val url = uiState.checkoutUrlToLaunch
        if (!url.isNullOrBlank()) {
            runCatching { uriHandler.openUri(url) }
            viewModel.clearCheckoutUrl()
        }
    }

    val terminalStatuses = setOf(
        AppointmentStatus.COMPLETED,
        AppointmentStatus.CANCELLED,
        AppointmentStatus.NO_SHOW,
    )
    val nextAppointment = uiState.appointments.firstOrNull { it.status !in terminalStatuses }
    val telemedicineCandidate = uiState.appointments.firstOrNull { it.isTelemedicineJoinCandidate() }
    val telemedicineAppointment = uiState.appointments.firstOrNull { it.id in uiState.joinableAppointmentIds }
    val isJoinableNow = nextAppointment?.id?.let { it in uiState.joinableAppointmentIds } == true

    val anamnesisProgress = uiState.anamnesisSummary?.completionPercentage ?: 0
    val profileProgress = remember(uiState.userName, uiState.userEmail, uiState.userPhone, uiState.patientSnapshot) {
        PatientHomeReadiness.calculateProfileProgress(
            userName = uiState.userName,
            userEmail = uiState.userEmail,
            userPhone = uiState.userPhone,
            patientSnapshot = uiState.patientSnapshot,
        )
    }
    val readinessNextStep = PatientHomeReadiness.nextStep(anamnesisProgress, profileProgress)
    val readinessPercentage = PatientHomeReadiness.combinedPercentage(anamnesisProgress, profileProgress)

    val openHealthReserve: () -> Unit = {
        onOpenHealthReserveDetail(
            uiState.subscriptionTier,
            uiState.benefitBalanceCredits,
            uiState.maxCapCredits,
            market?.name,
            walletCurrency,
        )
        onNavigateToHealthReserve()
    }

    Scaffold(
        topBar = {
            androidx.compose.foundation.layout.Column {
                PatientDashboardHeader(
                    userName = uiState.userName,
                    subscriptionTier = uiState.subscriptionTier,
                    subscriptionStatus = uiState.subscriptionStatus,
                    walletBalanceCents = uiState.walletBalanceCents,
                    walletCurrency = walletCurrency,
                    hasUpcomingAppointment = nextAppointment != null,
                    unreadNotificationsCount = uiState.unreadNotificationsCount,
                    onWalletClick = { viewModel.setWalletSheetVisible(true) },
                    onNotificationsClick = { viewModel.setNotificationsSheetVisible(true) },
                    onProfileClick = onNavigateToPatientProfile,
                )
                PatientMarketSelector()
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
            AuStateTransition(
                targetState = uiState.isLoading,
                label = "PatientDashboardStateTransition",
                modifier = Modifier.fillMaxSize(),
            ) { loading ->
                if (loading) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        AuLoadingState()
                    }
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Md,
                        ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Lg),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        // 0. Priority #1 (Conditional): Upcoming or live appointment right on top
                        if (nextAppointment != null) {
                            item {
                                UpcomingAppointmentHeroCard(
                                    appointment = nextAppointment,
                                    isJoinableNow = isJoinableNow,
                                    onJoinCall = {
                                        when {
                                            telemedicineAppointment != null -> onNavigateToVideoCall(telemedicineAppointment.id)
                                            telemedicineCandidate != null -> onNavigateToVideoCall(telemedicineCandidate.id)
                                            else -> onNavigateToVideoCall(VIDEO_PREVIEW_APPOINTMENT_ID)
                                        }
                                    },
                                    onViewDetails = {
                                        onNavigateToBookAppointment()
                                    },
                                    joinError = uiState.telemedicineError,
                                )
                            }
                        }

                        // 1. Calm Hero Visual Anchor (keeps hero_patient_bg + clear 3-pillar promise)
                        item {
                            PatientHeroSection(
                                userName = uiState.userName,
                                subscriptionTier = uiState.subscriptionTier,
                                benefitBalanceCredits = uiState.benefitBalanceCredits,
                                onBookConsultation = {
                                    onNavigateToBookAppointment()
                                },
                                onOpenReserveDetails = openHealthReserve,
                                onPharmacyExpressClick = onNavigateToPharmacyIntake,
                            )
                        }

                        // 2. Core Care Pillars (Consultas · Recetas · Certificados — 1-second clarity)
                        item {
                            CoreCarePillarsRow(
                                onConsultationsClick = {
                                    if (telemedicineAppointment != null) {
                                        onNavigateToVideoCall(telemedicineAppointment.id)
                                    } else {
                                        onNavigateToTab(PATIENT_TAB_CONSULT)
                                    }
                                },
                                onPrescriptionsClick = onNavigateToPrescriptions,
                                onCertificatesClick = onNavigateToCertificates,
                            )
                        }

                        // 3. Available Doctors Carousel (visual trust anchor)
                        item {
                            AvailableDoctorsCarousel(
                                doctors = uiState.availableDoctors,
                                isLoading = uiState.doctorsLoading,
                                onDoctorClick = { _ ->
                                    onNavigateToBookAppointment()
                                },
                                onViewAllClick = {
                                    onNavigateToBookAppointment()
                                },
                            )
                        }

                        // 4. Single Contextual Readiness Bar (only if profile/anamnesis incomplete)
                        if (readinessNextStep != ReadinessNextStep.NONE) {
                            item {
                                ProfileReadinessCompactBanner(
                                    combinedPercentage = readinessPercentage,
                                    onClick = {
                                        when (readinessNextStep) {
                                            ReadinessNextStep.ANAMNESIS -> onNavigateToAnamnesisForm()
                                            ReadinessNextStep.PROFILE -> onNavigateToPatientProfile()
                                            ReadinessNextStep.NONE -> Unit
                                        }
                                    },
                                )
                            }
                        }

                        // 5. Compact Secondary Services (2x2 + BottomSheet for full catalog)
                        item {
                            CompactServicesSection(
                                onHistoryClick = onNavigateToConsultationReports,
                                onMentalHealthClick = onNavigateToPsychiatry,
                                onPreventionClick = onNavigateToPreventiveHealth,
                                onMoreServicesClick = { showMoreServicesSheet = true },
                            )
                        }

                        item {
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                        }
                    }
                }
            }
        }
    }

    if (showMoreServicesSheet) {
        MoreServicesBottomSheet(
            onDismiss = { showMoreServicesSheet = false },
            onClinicalDocumentsClick = onNavigateToClinicalDocuments,
            onReproductiveHealthClick = onNavigateToReproductiveHealth,
            onContinuityClick = onNavigateToContinuityStatus,
            onCommunityClick = onNavigateToCommunity,
            onHealthReserveClick = openHealthReserve,
        )
    }

    // Wallet Bottom Sheet
    if (uiState.isWalletSheetOpen) {
        PatientWalletBottomSheet(
            walletBalanceCents = uiState.walletBalanceCents,
            walletCurrency = walletCurrency,
            freeConsultationsCount = uiState.freeConsultationsCount,
            lockedCreditCents = uiState.walletLockedCreditCents,
            movements = uiState.walletMovements,
            isRefreshingWallet = uiState.isWalletRefreshing,
            topupStatus = uiState.walletTopupStatus,
            onRefreshWallet = viewModel::refreshWallet,
            onDismissTopupStatus = viewModel::dismissWalletTopupStatus,
            onDismiss = { viewModel.setWalletSheetVisible(false) },
            onTopupClick = {
                viewModel.setWalletSheetVisible(false)
                viewModel.setTopupDialogVisible(true)
            },
            onReserveClick = {
                viewModel.setWalletSheetVisible(false)
                openHealthReserve()
            },
        )
    }

    // Top-up Dialog
    if (uiState.isTopupDialogOpen) {
        WalletTopupDialog(
            currency = walletCurrency,
            isLoading = uiState.isTopupLoading,
            errorMessage = uiState.topupError,
            onDismiss = { viewModel.setTopupDialogVisible(false) },
            onConfirmTopup = { amount ->
                viewModel.topupWallet(amount)
            },
        )
    }

    uiState.activeBricksPayment?.let { bricksSession ->
        AutamedicaBricksPaymentSheet(
            session = bricksSession,
            onSubmitTokenizedPayment = viewModel::submitTopupBricksPayment,
            onFallbackCheckoutPro = viewModel::fallbackToCheckoutProTopup,
            onDismiss = viewModel::dismissTopupBricksPayment,
        )
    }

    // Notifications Bottom Sheet
    if (uiState.isNotificationsSheetOpen) {
        NotificationsBottomSheet(
            notifications = uiState.notifications,
            unreadCount = uiState.unreadNotificationsCount,
            onDismiss = { viewModel.setNotificationsSheetVisible(false) },
            onNotificationClick = { notification ->
                viewModel.markNotificationAsRead(notification.id)
                viewModel.setNotificationsSheetVisible(false)
                when (val dest = PatientNotificationActionResolver.resolve(notification)) {
                    is PatientNotificationDestination.VideoCall -> onNavigateToVideoCall(dest.appointmentId)
                    is PatientNotificationDestination.ChatConversation -> onNavigateToChatConversation(dest.chatId)
                    PatientNotificationDestination.ChatList -> onNavigateToChatList()
                    PatientNotificationDestination.Prescriptions -> onNavigateToPrescriptions()
                    PatientNotificationDestination.Certificates -> onNavigateToCertificates()
                    PatientNotificationDestination.MedicalOrders -> onNavigateToMedicalOrders()
                    PatientNotificationDestination.ClinicalDocuments -> onNavigateToClinicalDocuments()
                    PatientNotificationDestination.ContinuityStatus -> onNavigateToContinuityStatus()
                    PatientNotificationDestination.Community -> onNavigateToCommunity()
                    PatientNotificationDestination.Profile -> onNavigateToPatientProfile()
                    PatientNotificationDestination.Appointments -> onNavigateToBookAppointment()
                }
            },
            onMarkAllAsRead = viewModel::markAllNotificationsAsRead,
        )
    }
}
