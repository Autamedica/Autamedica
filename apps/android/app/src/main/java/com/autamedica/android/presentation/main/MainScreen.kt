package com.autamedica.android.presentation.main

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.presentation.dashboard.DoctorDashboardViewModel
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.common.DoctorLocale
import com.autamedica.android.presentation.doctors.common.RefreshDoctorOnReturn
import com.autamedica.android.presentation.consultation.PatientConsultTabScreen
import com.autamedica.android.presentation.dashboard.DashboardScreen
import com.autamedica.android.presentation.dashboard.DoctorDashboardScreen
import com.autamedica.android.presentation.doctors.prescriptions.DoctorDocumentsTabScreen
import com.autamedica.android.presentation.patients.PatientsScreen
import com.autamedica.android.presentation.profile.PatientProfileScreen
import com.autamedica.android.presentation.profile.ProfileScreen
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuSurface
import timber.log.Timber

import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import com.autamedica.android.presentation.theme.AuBorder

import com.autamedica.android.presentation.prescriptions.PrescriptionsScreen
import com.autamedica.android.presentation.health.HealthReserveDetailScreen
import com.autamedica.android.presentation.health.buildHealthReserveWebUrl



private data class PatientTabItem(
    val labelRes: Int,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
)

// Clean 4-tab Patient Bottom Navigation (Inicio · Consultar · Recetas · Perfil)
private val patientTabs = listOf(
    PatientTabItem(R.string.nav_patient_home, Icons.Rounded.Home, Icons.Outlined.Home),
    PatientTabItem(R.string.nav_patient_consult, Icons.Rounded.Videocam, Icons.Outlined.Videocam),
    PatientTabItem(R.string.nav_patient_prescriptions, Icons.Rounded.Description, Icons.Outlined.Description),
    PatientTabItem(R.string.nav_patient_profile, Icons.Rounded.Person, Icons.Outlined.Person),
)

// Clean 4-tab Doctor Bottom Navigation (Inicio · Recetas · Pacientes · Perfil)
private val doctorTabs = listOf(
    PatientTabItem(R.string.doctor_tab_home, Icons.Rounded.Home, Icons.Outlined.Home),
    PatientTabItem(R.string.doctor_tab_prescriptions, Icons.Rounded.Description, Icons.Outlined.Description),
    PatientTabItem(R.string.doctor_tab_patients, Icons.Rounded.Groups, Icons.Outlined.Groups),
    PatientTabItem(R.string.doctor_tab_profile, Icons.Rounded.Person, Icons.Outlined.Person),
)

@Composable
fun MainScreen(
    onNavigateToVideoCall: (appointmentId: String) -> Unit,
    onNavigateToLogin: () -> Unit,
    onNavigateToPatientDetail: (patientId: String) -> Unit = {},
    onNavigateToChatConversation: (chatId: String) -> Unit = {},
    onNavigateToAnamnesisForm: () -> Unit = {},
    onNavigateToConsultationReports: () -> Unit = {},
    onNavigateToPreventiveHealth: () -> Unit = {},
    onNavigateToBookAppointment: () -> Unit = {},
    onNavigateToPrescriptions: () -> Unit = {},
    onNavigateToCertificates: () -> Unit = onNavigateToPrescriptions,
    onNavigateToMedicalOrders: () -> Unit = onNavigateToPrescriptions,
    onNavigateToChatList: () -> Unit = {},
    onNavigateToClinicalDocuments: () -> Unit = {},
    onNavigateToPsychiatry: () -> Unit = {},
    onNavigateToReproductiveHealth: () -> Unit = {},
    onNavigateToCommunity: () -> Unit = {},
    onNavigateToContinuityStatus: () -> Unit = {},
    onNavigateToDoctorPrescriptions: () -> Unit = {},
    onNavigateToDoctorCertificates: () -> Unit = {},
    onNavigateToDoctorMedicalOrders: () -> Unit = {},
    onNavigateToDoctorAgenda: () -> Unit = {},
    onNavigateToCreatePrescription: () -> Unit = onNavigateToDoctorPrescriptions,
    onNavigateToCreateCertificate: () -> Unit = onNavigateToDoctorCertificates,
    onNavigateToCreateMedicalOrder: () -> Unit = onNavigateToDoctorMedicalOrders,
    onNavigateToDoctorOnDemand: () -> Unit = {},
    onNavigateToPatientProfile: () -> Unit = {},
    onNavigateToPharmacyIntake: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: MainViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var selectedTab by rememberSaveable { mutableIntStateOf(PatientBottomNavPolicy.TAB_HOME) }
    var previousTab by remember { mutableIntStateOf(selectedTab) }
    val tabDirection = selectedTab.compareTo(previousTab)
    SideEffect {
        previousTab = selectedTab
    }
    var consultSegment by rememberSaveable { mutableStateOf(PatientConsultSegment.IMMEDIATE) }
    var doctorDocSegment by rememberSaveable { mutableStateOf(DoctorDocumentSegment.PRESCRIPTIONS) }
    var showDoctorMessages by rememberSaveable { mutableStateOf(false) }
    var showHealthReserveDetail by rememberSaveable { mutableStateOf(false) }
    var reserveSubscriptionTier by rememberSaveable { mutableStateOf("free") }
    var reserveBalanceCredits by rememberSaveable { mutableIntStateOf(0) }
    var reserveMaxCapCredits by rememberSaveable { mutableIntStateOf(0) }
    var reserveCareCountry by rememberSaveable { mutableStateOf<String?>(null) }
    var reserveWalletCurrency by rememberSaveable { mutableStateOf<String?>(null) }
    val uriHandler = LocalUriHandler.current

    val isDoctor = uiState.userRole == com.autamedica.android.domain.model.UserRole.DOCTOR
    val isWebPortal = uiState.userRole != com.autamedica.android.domain.model.UserRole.DOCTOR && uiState.userRole != com.autamedica.android.domain.model.UserRole.PATIENT
    val dashboard = if (isDoctor) hiltViewModel<DoctorDashboardViewModel>() else null
    val access = dashboard?.uiState?.collectAsStateWithLifecycle()?.value?.access ?: DoctorAccess.loading()
    if (dashboard != null) RefreshDoctorOnReturn(dashboard::refresh)

    if (isWebPortal) {
        WebPortalRedirectScreen(
            userRole = uiState.userRole,
            onLogout = viewModel::logout,
            modifier = modifier,
        )
        return
    }

    // ── Android 13+ notification permission ──
    val context = LocalContext.current
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        Timber.d("[Notifications] POST_NOTIFICATIONS permission granted=$granted")
    }

    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val hasPermission = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!hasPermission) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    LaunchedEffect(uiState.isLoggedOut) {
        if (uiState.isLoggedOut) {
            onNavigateToLogin()
        }
    }

    var lastBackPressTime by remember { mutableLongStateOf(0L) }

    // ── BackHandler: cierra HealthReserveDetail con prioridad máxima ──
    BackHandler(enabled = showHealthReserveDetail) {
        showHealthReserveDetail = false
    }

    // ── Phone Back Button Hierarchical Navigation ──
    // Standard Android/Apple/Nubank behavior: any secondary tab returns directly to Inicio (tab 0)
    if (!isDoctor) {
        BackHandler(enabled = selectedTab != PatientBottomNavPolicy.TAB_HOME) {
            val now = System.currentTimeMillis()
            if (now - lastBackPressTime < 350L) {
                Timber.d("[BackNav] Ignored duplicate back event (debounce)")
                return@BackHandler
            }
            lastBackPressTime = now
            PatientBottomNavPolicy.backTargetTab(selectedTab)?.let { target ->
                Timber.i("[BackNav] Returning to patient home tab=%d from tab=%d", target, selectedTab)
                selectedTab = target
            }
        }
    } else {
        BackHandler(enabled = showDoctorMessages || selectedTab != DoctorBottomNavPolicy.TAB_HOME) {
            if (showDoctorMessages) {
                showDoctorMessages = false
            } else {
                DoctorBottomNavPolicy.backTargetTab(selectedTab)?.let { target ->
                    selectedTab = target
                }
            }
        }
    }

    Scaffold(
        bottomBar = {
            val navItemColors = NavigationBarItemDefaults.colors(
                selectedIconColor = AutamedicaTokens.Colors.SkyAction,
                selectedTextColor = AutamedicaTokens.Colors.SkyAction,
                unselectedIconColor = AutamedicaTokens.Colors.TextMuted,
                unselectedTextColor = AutamedicaTokens.Colors.TextMuted,
                indicatorColor = AutamedicaTokens.Colors.RxSurface,
            )
            NavigationBar(
                    containerColor = AutamedicaTokens.Colors.Background,
                    modifier = Modifier.drawBehind {
                        drawLine(
                            color = AutamedicaTokens.Colors.Border,
                            start = androidx.compose.ui.geometry.Offset(0f, 0f),
                            end = androidx.compose.ui.geometry.Offset(size.width, 0f),
                            strokeWidth = 1.dp.toPx(),
                        )
                    },
                    tonalElevation = 0.dp,
                ) {
                    if (isDoctor) {
                        DoctorLocale(access.profile?.countryCode) {
                            doctorTabs.forEachIndexed { index, tab ->
                                val isSelected = !showDoctorMessages && selectedTab == index
                                NavigationBarItem(
                                    selected = isSelected,
                                    onClick = {
                                        showDoctorMessages = false
                                        selectedTab = index
                                    },
                                    icon = {
                                        Icon(
                                            imageVector = if (isSelected) tab.selectedIcon else tab.unselectedIcon,
                                            contentDescription = stringResource(tab.labelRes),
                                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                                        )
                                    },
                                    label = {
                                        Text(
                                            text = stringResource(tab.labelRes),
                                            style = MaterialTheme.typography.labelSmall.copy(lineHeight = AutamedicaTokens.Typography.Badge.lineHeight),
                                            maxLines = 2,
                                            softWrap = true,
                                            textAlign = TextAlign.Center,
                                            overflow = TextOverflow.Ellipsis,
                                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                        )
                                    },
                                    colors = navItemColors,
                                )
                            }
                        }
                    } else {
                        patientTabs.forEachIndexed { index, tab ->
                            val isSelected = selectedTab == index
                            NavigationBarItem(
                                selected = isSelected,
                                onClick = {
                                    if (index == PatientBottomNavPolicy.TAB_CONSULT && selectedTab != index) {
                                        consultSegment = PatientConsultSegment.IMMEDIATE
                                    }
                                    selectedTab = index
                                },
                                icon = {
                                    Icon(
                                        imageVector = if (isSelected) tab.selectedIcon else tab.unselectedIcon,
                                        contentDescription = stringResource(tab.labelRes),
                                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                                    )
                                },
                                label = {
                                    Text(
                                        text = stringResource(tab.labelRes),
                                        style = MaterialTheme.typography.labelSmall.copy(lineHeight = AutamedicaTokens.Typography.Badge.lineHeight),
                                        maxLines = 2,
                                        softWrap = true,
                                        textAlign = TextAlign.Center,
                                        overflow = TextOverflow.Ellipsis,
                                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                    )
                                },
                                colors = navItemColors,
                            )
                        }
                    }
                }
        },
        containerColor = AuBackground,
        modifier = modifier,
    ) { contentPadding ->
        Box(modifier = Modifier.padding(bottom = contentPadding.calculateBottomPadding())) {
            if (isDoctor) {
                DoctorLocale(access.profile?.countryCode) {
                    // Doctor experience (4 tabs: Inicio · Recetas · Pacientes · Perfil)
                    if (!access.canPractice && (showDoctorMessages || selectedTab == DoctorBottomNavPolicy.TAB_PATIENTS)) {
                        DoctorAccessScreen(access, onRetry = { dashboard?.refresh() })
                    } else if (showDoctorMessages) {
                        // Preserve doctor-role inbox contract (onNavigateToPatients = { selectedTab = 3 } -> TAB_PATIENTS)
                        com.autamedica.android.presentation.chat.ChatListScreen(
                            onNavigateToConversation = onNavigateToChatConversation,
                            isDoctor = true,
                            onNavigateToPatients = {
                                showDoctorMessages = false
                                selectedTab = DoctorBottomNavPolicy.TAB_PATIENTS
                            },
                        )
                    } else {
                        val activeDoctorTab = DoctorBottomNavPolicy.clampTab(selectedTab)
                        AuTabTransition(
                            targetState = activeDoctorTab,
                            direction = tabDirection,
                            label = "DoctorMainTabTransition",
                            modifier = Modifier.fillMaxSize(),
                        ) { tab ->
                            when (tab) {
                                DoctorBottomNavPolicy.TAB_HOME -> DoctorDashboardScreen(
                                    onNavigateToVideoCall = onNavigateToVideoCall,
                                    onNavigateToTab = { target ->
                                        selectedTab = DoctorBottomNavPolicy.clampTab(target)
                                    },
                                    onNavigateToDoctorPrescriptions = {
                                        doctorDocSegment = DoctorDocumentSegment.PRESCRIPTIONS
                                        selectedTab = DoctorBottomNavPolicy.TAB_PRESCRIPTIONS
                                    },
                                    onNavigateToDoctorCertificates = {
                                        doctorDocSegment = DoctorDocumentSegment.CERTIFICATES
                                        selectedTab = DoctorBottomNavPolicy.TAB_PRESCRIPTIONS
                                    },
                                    onNavigateToDoctorMedicalOrders = {
                                        doctorDocSegment = DoctorDocumentSegment.ORDERS
                                        selectedTab = DoctorBottomNavPolicy.TAB_PRESCRIPTIONS
                                    },
                                    onNavigateToCreatePrescription = onNavigateToCreatePrescription,
                                    onNavigateToCreateCertificate = onNavigateToCreateCertificate,
                                    onNavigateToCreateMedicalOrder = onNavigateToCreateMedicalOrder,
                                    onNavigateToDoctorOnDemand = onNavigateToDoctorOnDemand,
                                    onNavigateToDoctorAgenda = onNavigateToDoctorAgenda,
                                    onNavigateToDoctorMessages = { showDoctorMessages = true },
                                )
                                DoctorBottomNavPolicy.TAB_PRESCRIPTIONS -> DoctorDocumentsTabScreen(
                                    access = access,
                                    onRetry = { dashboard?.refresh() },
                                    selectedSegment = doctorDocSegment,
                                    onSelectSegment = { doctorDocSegment = it },
                                    onNavigateToCreatePrescription = onNavigateToCreatePrescription,
                                    onNavigateToCreateCertificate = onNavigateToCreateCertificate,
                                    onNavigateToCreateOrder = onNavigateToCreateMedicalOrder,
                                )
                                DoctorBottomNavPolicy.TAB_PATIENTS -> PatientsScreen(
                                    onNavigateToPatientDetail = onNavigateToPatientDetail,
                                )
                                DoctorBottomNavPolicy.TAB_PROFILE -> ProfileScreen(
                                    onLogout = viewModel::logout,
                                )
                            }
                        }
                    }
                }
            } else {
                // Patient experience matching Web/iOS bottom navigation
                if (showHealthReserveDetail) {
                    HealthReserveDetailScreen(
                        subscriptionTier = reserveSubscriptionTier,
                        benefitBalanceCredits = reserveBalanceCredits,
                        maxCapCredits = reserveMaxCapCredits,
                        careCountry = reserveCareCountry,
                        walletCurrency = reserveWalletCurrency,
                        onBack = { showHealthReserveDetail = false },
                        onActivatePlan = { tierKey ->
                            val url = buildHealthReserveWebUrl(BuildConfig.WEB_API_URL, tierKey)
                            runCatching { uriHandler.openUri(url) }
                                .onFailure { Timber.w(it, "[HealthReserve] Could not open plan activation URL") }
                        },
                    )
                } else {
                    val activePatientTab = PatientBottomNavPolicy.clampTab(selectedTab)
                    AuTabTransition(
                        targetState = activePatientTab,
                        direction = tabDirection,
                        label = "PatientMainTabTransition",
                        modifier = Modifier.fillMaxSize(),
                    ) { tab ->
                        when (tab) {
                            PatientBottomNavPolicy.TAB_HOME -> DashboardScreen(
                                onNavigateToVideoCall = onNavigateToVideoCall,
                                onNavigateToTab = { target ->
                                    if (target == PatientBottomNavPolicy.TAB_CONSULT) {
                                        consultSegment = PatientConsultSegment.IMMEDIATE
                                    }
                                    selectedTab = PatientBottomNavPolicy.clampTab(target)
                                },
                                onNavigateToPatientProfile = {
                                    selectedTab = PatientBottomNavPolicy.TAB_PROFILE
                                },
                                onNavigateToAnamnesisForm = onNavigateToAnamnesisForm,
                                onNavigateToConsultationReports = onNavigateToConsultationReports,
                                onNavigateToPreventiveHealth = onNavigateToPreventiveHealth,
                                onNavigateToBookAppointment = {
                                    consultSegment = PatientConsultSegment.SCHEDULED
                                    selectedTab = PatientBottomNavPolicy.TAB_CONSULT
                                },
                                onNavigateToPrescriptions = {
                                    selectedTab = PatientBottomNavPolicy.TAB_PRESCRIPTIONS
                                },
                                onNavigateToCertificates = onNavigateToCertificates,
                                onNavigateToMedicalOrders = onNavigateToMedicalOrders,
                                onNavigateToChatList = onNavigateToChatList,
                                onNavigateToClinicalDocuments = onNavigateToClinicalDocuments,
                                onNavigateToChatConversation = onNavigateToChatConversation,
                                onNavigateToPsychiatry = onNavigateToPsychiatry,
                                onNavigateToReproductiveHealth = onNavigateToReproductiveHealth,
                                onNavigateToCommunity = onNavigateToCommunity,
                                onNavigateToContinuityStatus = onNavigateToContinuityStatus,
                                onNavigateToHealthReserve = { showHealthReserveDetail = true },
                                onOpenHealthReserveDetail = { tier, credits, maxCap, careCountry, walletCurrency ->
                                    reserveSubscriptionTier = tier
                                    reserveBalanceCredits = credits
                                    reserveMaxCapCredits = maxCap
                                    reserveCareCountry = careCountry
                                    reserveWalletCurrency = walletCurrency
                                    showHealthReserveDetail = true
                                },
                                onNavigateToPharmacyIntake = onNavigateToPharmacyIntake,
                            )
                            PatientBottomNavPolicy.TAB_CONSULT -> PatientConsultTabScreen(
                                selectedSegment = consultSegment,
                                onSelectSegment = { consultSegment = it },
                                onNavigateToVideoCall = onNavigateToVideoCall,
                                onNavigateToPharmacyIntake = onNavigateToPharmacyIntake,
                            )
                            PatientBottomNavPolicy.TAB_PRESCRIPTIONS -> PrescriptionsScreen(
                                onBack = { selectedTab = PatientBottomNavPolicy.TAB_HOME },
                                showBackButton = false,
                                onRequestConsultation = {
                                    consultSegment = PatientConsultSegment.IMMEDIATE
                                    selectedTab = PatientBottomNavPolicy.TAB_CONSULT
                                },
                            )
                            PatientBottomNavPolicy.TAB_PROFILE -> PatientProfileScreen(
                                onBack = { selectedTab = PatientBottomNavPolicy.TAB_HOME },
                                onLogout = viewModel::logout,
                                showBackButton = false,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WebPortalRedirectScreen(
    userRole: com.autamedica.android.domain.model.UserRole,
    onLogout: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val uriHandler = LocalUriHandler.current
    val portalUrl = when (userRole) {
        com.autamedica.android.domain.model.UserRole.COMPANY,
        com.autamedica.android.domain.model.UserRole.COMPANY_ADMIN -> "https://empresa.autamedica.com"
        com.autamedica.android.domain.model.UserRole.PHARMACIST -> "https://farmacia.autamedica.com"
        else -> "https://admin.autamedica.com"
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AuBackground)
            .padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
            color = AuSurface,
            border = BorderStroke(1.dp, AuBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Surface(
                    modifier = Modifier.size(80.dp),
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                    shadowElevation = AutamedicaTokens.Elevation.Card,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Image(
                            painter = painterResource(id = R.drawable.logo_autamedica),
                            contentDescription = "AutaMedica",
                            modifier = Modifier
                                .size(54.dp)
                                .clip(AutamedicaTokens.Shapes.Card),
                        )
                    }
                }

                Text(
                    text = stringResource(R.string.portal_redirect_title, userRole.displayName),
                    style = MaterialTheme.typography.titleLarge,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.Bold,
                )

                Text(
                    text = stringResource(R.string.portal_redirect_desc),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    textAlign = TextAlign.Center,
                )

                Button(
                    onClick = { uriHandler.openUri(portalUrl) },
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.BrandCeleste,
                        contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Text(stringResource(R.string.portal_redirect_open_browser), fontWeight = FontWeight.SemiBold)
                }

                OutlinedButton(
                    onClick = onLogout,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderInteractive, AutamedicaTokens.Colors.BorderInteractive),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Text(stringResource(R.string.portal_redirect_logout), color = AutamedicaTokens.Colors.TextSecondary)
                }
            }
        }
    }
}

