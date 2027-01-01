package com.autamedica.android.presentation.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ExitToApp
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material.icons.outlined.Wc
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.RenaperLookupPolicy
import com.autamedica.android.domain.model.RenaperSexId
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.presentation.common.AuDestructiveConfirmDialog
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuDisabledExplainedNotice
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuRadioButton
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.common.LocalCareMarket
import com.autamedica.android.presentation.common.PatientMarketSelector
import com.autamedica.android.presentation.dashboard.components.WalletLockedBalanceBanner
import com.autamedica.android.presentation.dashboard.components.WalletMovementReceiptDialog
import com.autamedica.android.presentation.dashboard.components.WalletMovementsSection
import com.autamedica.android.presentation.dashboard.components.WalletTopupDialog
import com.autamedica.android.presentation.dashboard.components.WalletTopupStatusBanner
import com.autamedica.android.presentation.dashboard.components.formatCents
import com.autamedica.android.presentation.payments.AutamedicaBricksPaymentSheet
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.vademecum.PublicVademecumEntry
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientProfileScreen(
    onBack: () -> Unit,
    onLogout: () -> Unit,
    onNavigateToPublicVademecum: () -> Unit,
    modifier: Modifier = Modifier,
    showBackButton: Boolean = true,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val market = LocalCareMarket.current
    val walletCurrency = uiState.walletCurrency?.takeIf { it == market?.currency }
    val uriHandler = LocalUriHandler.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val deletionMailto = stringResource(R.string.patient_deletion_mailto_url)

    var showLogoutDialog by remember { mutableStateOf(false) }
    var showDeletionConfirmDialog by remember { mutableStateOf(false) }

    val showRenaper = shouldShowRenaperSection(uiState.user, uiState.patientSnapshot)
    var expandedSection by remember(showRenaper, uiState.patientSnapshot?.dni.isNullOrBlank()) {
        mutableStateOf(
            initialPatientProfileSection(
                showRenaper = showRenaper,
                dni = uiState.patientSnapshot?.dni,
            )
        )
    }

    // Refrescar balance al volver del navegador (ej. tras pago en MercadoPago)
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.refreshWallet()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    // Abrir navegador si hay link de checkout de MercadoPago
    LaunchedEffect(uiState.checkoutUrlToLaunch) {
        val url = uiState.checkoutUrlToLaunch
        if (!url.isNullOrBlank()) {
            runCatching { uriHandler.openUri(url) }
            viewModel.clearCheckoutUrl()
        }
    }

    Scaffold(
        topBar = {
            AuTopAppBar(
                title = stringResource(R.string.patient_profile_title),
                onBack = if (showBackButton) onBack else null,
                backContentDescription = stringResource(R.string.common_back),
            )
        },
        containerColor = AutamedicaTokens.Colors.SurfaceSubtle,
        modifier = modifier,
    ) { innerPadding ->
        val screenState = resolvePatientProfileScreenState(
            isLoading = uiState.isLoading,
            hasUser = uiState.user != null,
            error = uiState.error,
        )
        when (screenState) {
            PatientProfileScreenState.LOADING -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                        .padding(AutamedicaTokens.Spacing.Lg),
                    contentAlignment = Alignment.Center,
                ) {
                    AuLoadingState(
                        message = stringResource(R.string.patient_ux_loading),
                    )
                }
            }

            PatientProfileScreenState.ERROR -> {
                PatientProfileStateCard(
                    title = stringResource(R.string.patient_ux_error_title),
                    subtitle = uiState.error ?: stringResource(R.string.patient_ux_error_fallback),
                    actionLabel = stringResource(R.string.common_retry),
                    onAction = viewModel::retryProfile,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                )
            }

            PatientProfileScreenState.EMPTY -> {
                PatientProfileStateCard(
                    title = stringResource(R.string.patient_ux_empty_title),
                    subtitle = stringResource(R.string.patient_ux_empty_subtitle),
                    actionLabel = stringResource(R.string.common_retry),
                    onAction = viewModel::retryProfile,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                )
            }

            PatientProfileScreenState.CONTENT -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Lg),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                ) {
                    val launchAvatarPicker = rememberAvatarPickerLauncher(
                        onPicked = viewModel::uploadAvatar,
                        onError = viewModel::onAvatarError,
                    )

                    // Compact identity header (always visible for orientation)
                    PatientIdentityHeaderCard(
                        user = uiState.user,
                        isUploadingAvatar = uiState.isUploadingAvatar,
                        avatarError = uiState.avatarError,
                        saveSuccess = uiState.saveSuccess,
                        onPickAvatar = launchAvatarPicker,
                    )

                    Text(
                        text = stringResource(R.string.patient_ux_modules_heading),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier
                            .padding(top = AutamedicaTokens.Spacing.Xxs, start = AutamedicaTokens.Spacing.Xxs)
                            .semantics { heading() },
                    )

                    PublicVademecumEntry(onClick = onNavigateToPublicVademecum)

                    // 1. Idioma y región (divulgación progresiva)
                    val localeSummary = formatPatientLocaleSummary(
                        languageTag = Locale.getDefault().toLanguageTag(),
                        careCountry = uiState.patientSnapshot?.careCountry,
                        marketCurrency = market?.currency,
                    )
                    PatientExpandableSectionCard(
                        icon = Icons.Outlined.Language,
                        title = stringResource(R.string.patient_ux_locale_title),
                        summary = localeSummary,
                        expanded = expandedSection == PatientProfileSection.LANGUAGE_REGION,
                        onToggle = {
                            expandedSection = togglePatientProfileSection(
                                current = expandedSection,
                                target = PatientProfileSection.LANGUAGE_REGION,
                            )
                        },
                    ) {
                        Text(
                            text = stringResource(R.string.patient_ux_locale_hint),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                        PatientMarketSelector()
                    }

                    // 2. Datos personales (detalle completo a un toque + acción primaria única)
                    val missingPersonalFields = countMissingPersonalFields(
                        phone = uiState.user?.phone,
                        birthDate = uiState.patientSnapshot?.birthDate,
                        gender = uiState.patientSnapshot?.gender,
                    )
                    val personalSummary = when (missingPersonalFields) {
                        0 -> stringResource(R.string.patient_ux_personal_complete)
                        1 -> stringResource(R.string.patient_ux_personal_pending_one)
                        else -> stringResource(R.string.patient_ux_personal_pending_many, missingPersonalFields)
                    }
                    PatientExpandableSectionCard(
                        icon = Icons.Outlined.Person,
                        title = stringResource(R.string.patient_ux_personal_title),
                        summary = personalSummary,
                        expanded = expandedSection == PatientProfileSection.PERSONAL_DATA,
                        onToggle = {
                            expandedSection = togglePatientProfileSection(
                                current = expandedSection,
                                target = PatientProfileSection.PERSONAL_DATA,
                            )
                        },
                    ) {
                        PatientPersonalDataContent(
                            user = uiState.user,
                            snapshot = uiState.patientSnapshot,
                            onEditProfile = viewModel::openPatientProfileEditor,
                        )
                    }

                    // 3. Identidad RENAPER (solo AR sin CPF; abre por defecto solo si falta DNI)
                    if (showRenaper) {
                        val patient = uiState.patientSnapshot
                        if (patient != null) {
                            val identitySummary = RenaperLookupPolicy.maskedDni(patient)
                                ?: stringResource(R.string.patient_ux_identity_pending)
                            PatientExpandableSectionCard(
                                icon = Icons.Outlined.VerifiedUser,
                                title = stringResource(R.string.renaper_title),
                                summary = identitySummary,
                                expanded = expandedSection == PatientProfileSection.IDENTITY,
                                onToggle = {
                                    expandedSection = togglePatientProfileSection(
                                        current = expandedSection,
                                        target = PatientProfileSection.IDENTITY,
                                    )
                                },
                            ) {
                                RenaperIdentityCard(
                                    patient = patient,
                                    loading = uiState.renaperLoading,
                                    identity = uiState.renaperResult,
                                    errorStatus = uiState.renaperErrorStatus,
                                    dniSavedNotice = uiState.dniSaveSuccess,
                                    onEditDni = viewModel::openDniEditor,
                                    onLookup = viewModel::lookupRenaper,
                                    onClear = viewModel::clearRenaperResponse,
                                )
                            }
                        }
                    }

                    // 4. Billetera (saldo visible en resumen + movimientos, recibos y recarga)
                    PatientExpandableSectionCard(
                        icon = Icons.Outlined.AccountBalanceWallet,
                        title = stringResource(R.string.patient_ux_wallet_section_title),
                        summary = formatCents(uiState.walletBalanceCents, walletCurrency),
                        expanded = expandedSection == PatientProfileSection.WALLET,
                        onToggle = {
                            val next = togglePatientProfileSection(
                                current = expandedSection,
                                target = PatientProfileSection.WALLET,
                            )
                            expandedSection = next
                            if (next == PatientProfileSection.WALLET) {
                                viewModel.refreshWallet()
                            }
                        },
                    ) {
                        PatientWalletContent(
                            balanceCents = uiState.walletBalanceCents,
                            lockedCreditCents = uiState.walletLockedCreditCents,
                            currency = walletCurrency,
                            movements = uiState.walletMovements,
                            isRefreshing = uiState.isWalletRefreshing,
                            topupStatus = uiState.walletTopupStatus,
                            isLoading = uiState.isTopupLoading,
                            onRefreshWallet = viewModel::refreshWallet,
                            onDismissTopupStatus = viewModel::dismissWalletTopupStatus,
                            onTopupClick = { viewModel.setTopupDialogVisible(true) },
                        )
                    }

                    // 5. Notificaciones (preferencias editables email y push)
                    PatientExpandableSectionCard(
                        icon = Icons.Outlined.Notifications,
                        title = stringResource(R.string.notification_prefs_title),
                        summary = notificationPreferencesSummary(uiState.notificationPreferences),
                        expanded = expandedSection == PatientProfileSection.NOTIFICATIONS,
                        onToggle = {
                            expandedSection = togglePatientProfileSection(
                                current = expandedSection,
                                target = PatientProfileSection.NOTIFICATIONS,
                            )
                        },
                    ) {
                        NotificationPreferencesContent(
                            preferences = uiState.notificationPreferences,
                            isDoctor = false,
                            isSaving = uiState.isSavingNotificationPreferences,
                            saved = uiState.notificationPreferencesSaved,
                            errorMessage = uiState.notificationPreferencesError,
                            hasActivePushToken = uiState.hasActivePushToken,
                            onToggleEmail = viewModel::updateEmailNotifications,
                            onTogglePush = viewModel::updatePushNotifications,
                        )
                    }

                    // 6. Privacidad y cuenta (acción primaria única con confirmación explícita)
                    PatientExpandableSectionCard(
                        icon = Icons.Outlined.Lock,
                        title = stringResource(R.string.patient_ux_privacy_title),
                        summary = stringResource(R.string.patient_ux_privacy_summary),
                        expanded = expandedSection == PatientProfileSection.PRIVACY,
                        onToggle = {
                            expandedSection = togglePatientProfileSection(
                                current = expandedSection,
                                target = PatientProfileSection.PRIVACY,
                            )
                        },
                    ) {
                        PatientPrivacyContent(
                            onRequestDeletion = {
                                if (requiresPrivacyConfirmation(PatientPrivacyAction.REQUEST_ACCOUNT_DELETION)) {
                                    showDeletionConfirmDialog = true
                                } else {
                                    runCatching { uriHandler.openUri(deletionMailto) }
                                }
                            },
                        )
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                    // 6. Cierre de sesión (acción secundaria separada, con confirmación explícita)
                    OutlinedButton(
                        onClick = {
                            if (requiresPrivacyConfirmation(PatientPrivacyAction.SIGN_OUT)) {
                                showLogoutDialog = true
                            } else {
                                viewModel.logout { onLogout() }
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp),
                        shape = AutamedicaTokens.Shapes.Card,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Surface,
                            contentColor = AutamedicaTokens.Colors.TextPrimary,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ExitToApp,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.patient_profile_logout_button),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                }
            }
        }
    }

    // No conservar datos de identidad obtenidos al abandonar la pantalla.
    DisposableEffect(Unit) {
        onDispose { viewModel.clearRenaperResponse() }
    }

    // Diálogo de registro/edición de DNI argentino y sexo registral
    if (uiState.isDniEditorOpen) {
        ArgentineIdentityEditorDialog(
            dniInput = uiState.dniInput,
            selectedSex = uiState.genderInput,
            isSaving = uiState.isSavingDni,
            errorRes = uiState.dniSaveErrorRes,
            onDniChange = viewModel::onDniInputChange,
            onSexChange = viewModel::onGenderInputChange,
            onDismiss = viewModel::dismissDniEditor,
            onSave = viewModel::saveArgentineDni,
        )
    }

    // Diálogo de edición de datos personales del paciente
    if (uiState.isPatientEditDialogOpen) {
        PatientProfileEditorDialog(
            firstName = uiState.firstName,
            lastName = uiState.lastName,
            phone = uiState.phone,
            birthDate = uiState.birthDateInput,
            selectedGender = uiState.patientGenderInput,
            isGenderLocked = RenaperLookupPolicy.isIdentityLocked(uiState.patientSnapshot),
            isSaving = uiState.isSaving,
            errorMessage = uiState.error,
            onFirstNameChange = viewModel::onFirstNameChange,
            onLastNameChange = viewModel::onLastNameChange,
            onPhoneChange = viewModel::onPhoneChange,
            onBirthDateChange = viewModel::onBirthDateChange,
            onGenderChange = viewModel::onPatientGenderChange,
            onDismiss = viewModel::dismissPatientProfileEditor,
            onSave = viewModel::savePatientProfile,
        )
    }

    // Diálogo de recarga de billetera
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

    // Confirmación explícita para acción sensible de privacidad (solicitud de baja)
    if (showDeletionConfirmDialog) {
        AuDestructiveConfirmDialog(
            title = stringResource(R.string.patient_ux_deletion_confirm_title),
            message = stringResource(R.string.patient_ux_deletion_confirm_message),
            confirmLabel = stringResource(R.string.patient_ux_deletion_confirm_action),
            dismissLabel = stringResource(R.string.common_cancel),
            onConfirm = {
                showDeletionConfirmDialog = false
                runCatching { uriHandler.openUri(deletionMailto) }
            },
            onDismiss = { showDeletionConfirmDialog = false },
        )
    }

    // Diálogo de confirmación de cierre de sesión
    if (showLogoutDialog) {
        AuDestructiveConfirmDialog(
            title = stringResource(R.string.patient_logout_dialog_title),
            message = stringResource(R.string.patient_logout_dialog_message),
            confirmLabel = stringResource(R.string.patient_profile_logout_button),
            dismissLabel = stringResource(R.string.common_cancel),
            onConfirm = {
                showLogoutDialog = false
                viewModel.logout { onLogout() }
            },
            onDismiss = { showLogoutDialog = false },
        )
    }
}

@Composable
private fun PatientProfileStateCard(
    title: String,
    subtitle: String,
    actionLabel: String,
    onAction: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier.padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = AutamedicaTokens.Shapes.Dialog,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
            modifier = Modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Polite },
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = subtitle,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                Button(
                    onClick = onAction,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.SkyAction,
                        contentColor = AutamedicaTokens.Colors.OnSkyAction,
                    ),
                ) {
                    Text(
                        text = actionLabel,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun PatientIdentityHeaderCard(
    user: User?,
    isUploadingAvatar: Boolean,
    avatarError: String?,
    saveSuccess: Boolean,
    onPickAvatar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val defaultPatientName = stringResource(R.string.role_label_patient)
    val displayName = user?.displayName?.ifBlank { defaultPatientName } ?: defaultPatientName
    val initial = displayName.firstOrNull()?.uppercase() ?: "P"

    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                ProfileAvatarBadge(
                    avatarUrl = user?.avatarUrl,
                    initials = initial,
                    accentColor = AutamedicaTokens.Colors.SkyAction,
                    isUploading = isUploadingAvatar,
                    size = 56.dp,
                    contentDescription = stringResource(R.string.profile_change_avatar_cd),
                    onClick = onPickAvatar,
                )

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = displayName,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        text = stringResource(R.string.patient_profile_role_tag),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.SkyAction,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            if (saveSuccess) {
                Text(
                    text = stringResource(R.string.profile_save_success),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.SkyAction,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }

            if (!avatarError.isNullOrBlank()) {
                Text(
                    text = avatarError,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.DangerText,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }
    }
}

@Composable
private fun PatientExpandableSectionCard(
    icon: ImageVector,
    title: String,
    summary: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val stateText = stringResource(
        if (expanded) R.string.patient_ux_section_expanded else R.string.patient_ux_section_collapsed
    )

    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = 1.dp,
            color = if (expanded) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
        shadowElevation = if (expanded) AutamedicaTokens.Elevation.Subtle else AutamedicaTokens.Elevation.None,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .background(if (expanded) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface)
                    .semantics(mergeDescendants = true) {
                        selected = expanded
                        stateDescription = stateText
                    }
                    .clickable(role = Role.Button, onClick = onToggle)
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(if (expanded) AutamedicaTokens.Colors.Surface else AutamedicaTokens.Colors.SurfaceSubtle),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = if (expanded) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(20.dp),
                    )
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = title,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = summary,
                        style = AutamedicaTokens.Typography.Caption,
                        color = if (expanded) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Icon(
                    imageVector = if (expanded) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                    contentDescription = null,
                    tint = if (expanded) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(22.dp),
                )
            }

            if (expanded) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(1.dp)
                        .background(AutamedicaTokens.Colors.RxBorder),
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                ) {
                    content()
                }
            }
        }
    }
}

@Composable
private fun PatientPersonalDataContent(
    user: User?,
    snapshot: PatientProfileSnapshot?,
    onEditProfile: () -> Unit,
) {
    val defaultPatientName = stringResource(R.string.role_label_patient)
    val displayName = user?.displayName?.ifBlank { defaultPatientName } ?: defaultPatientName
    val notRegistered = stringResource(R.string.patient_profile_not_registered)
    val notRegisteredFem = stringResource(R.string.patient_profile_not_registered_fem)

    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
        ProfileInfoRow(
            icon = Icons.Outlined.Person,
            label = stringResource(R.string.patient_profile_label_full_name),
            value = displayName,
        )
        ProfileInfoRow(
            icon = Icons.Outlined.Email,
            label = stringResource(R.string.patient_profile_label_email),
            value = user?.email?.ifBlank { notRegistered } ?: notRegistered,
        )
        ProfileInfoRow(
            icon = Icons.Outlined.Phone,
            label = stringResource(R.string.patient_profile_label_phone),
            value = user?.phone?.takeIf { it.isNotBlank() } ?: notRegistered,
        )
        ProfileInfoRow(
            icon = Icons.Outlined.Cake,
            label = stringResource(R.string.patient_profile_label_birth_date),
            value = snapshot?.birthDate?.takeIf { it.isNotBlank() } ?: notRegisteredFem,
        )
        ProfileInfoRow(
            icon = Icons.Outlined.Wc,
            label = stringResource(R.string.patient_profile_label_gender),
            value = profileGenderLabel(snapshot?.gender, notRegistered),
        )
        val cpf = snapshot?.cpf?.takeIf { it.isNotBlank() }
        val dni = snapshot?.dni?.takeIf { it.isNotBlank() }
        if (cpf != null || (dni != null && snapshot?.careCountry != "AR")) {
            ProfileInfoRow(
                icon = Icons.Outlined.VerifiedUser,
                label = if (cpf != null) "CPF" else "DNI",
                value = "••••" + (cpf ?: dni.orEmpty()).takeLast(3),
            )
        } else if (snapshot?.careCountry == "AR") {
            val maskedDni = RenaperLookupPolicy.maskedDni(snapshot)
            val isIdentityLocked = RenaperLookupPolicy.isIdentityLocked(snapshot)
            ProfileInfoRow(
                icon = if (isIdentityLocked) Icons.Outlined.Lock else Icons.Outlined.VerifiedUser,
                label = stringResource(R.string.patient_profile_label_dni),
                value = maskedDni ?: notRegistered,
            )
            if (isIdentityLocked) {
                Text(
                    text = stringResource(R.string.renaper_identity_locked_hint),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        }
    }

    Button(
        onClick = onEditProfile,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        shape = AutamedicaTokens.Shapes.Card,
        colors = ButtonDefaults.buttonColors(
            containerColor = AutamedicaTokens.Colors.SkyAction,
            contentColor = AutamedicaTokens.Colors.OnSkyAction,
        ),
    ) {
        Icon(
            imageVector = Icons.Outlined.Edit,
            contentDescription = null,
            modifier = Modifier.size(18.dp),
        )
        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        Text(
            text = stringResource(R.string.patient_profile_edit_button),
            style = AutamedicaTokens.Typography.BodyStrong,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun PatientProfileEditorDialog(
    firstName: String,
    lastName: String,
    phone: String,
    birthDate: String,
    selectedGender: String?,
    isGenderLocked: Boolean,
    isSaving: Boolean,
    errorMessage: String?,
    onFirstNameChange: (String) -> Unit,
    onLastNameChange: (String) -> Unit,
    onPhoneChange: (String) -> Unit,
    onBirthDateChange: (String) -> Unit,
    onGenderChange: (String?) -> Unit,
    onDismiss: () -> Unit,
    onSave: () -> Unit,
) {
    val genderOptions = listOf(
        "female" to R.string.patient_profile_gender_female,
        "male" to R.string.patient_profile_gender_male,
        "other" to R.string.patient_profile_gender_other,
        "prefer_not_to_say" to R.string.patient_profile_gender_prefer_not_to_say,
    )
    val selectedStateLabel = stringResource(R.string.patient_ux_option_selected)
    val notSelectedStateLabel = stringResource(R.string.patient_ux_option_not_selected)

    AuDialog(
        onDismissRequest = { if (!isSaving) onDismiss() },
        title = {
            Text(
                text = stringResource(R.string.patient_profile_edit_title),
                style = AutamedicaTokens.Typography.BodyStrong,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                OutlinedTextField(
                    value = firstName,
                    onValueChange = onFirstNameChange,
                    label = { Text(stringResource(R.string.patient_profile_label_first_name)) },
                    singleLine = true,
                    enabled = !isSaving,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = lastName,
                    onValueChange = onLastNameChange,
                    label = { Text(stringResource(R.string.patient_profile_label_last_name)) },
                    singleLine = true,
                    enabled = !isSaving,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = phone,
                    onValueChange = onPhoneChange,
                    label = { Text(stringResource(R.string.patient_profile_label_phone)) },
                    singleLine = true,
                    enabled = !isSaving,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = birthDate,
                    onValueChange = onBirthDateChange,
                    label = { Text(stringResource(R.string.patient_profile_label_birth_date)) },
                    placeholder = { Text(stringResource(R.string.patient_profile_birth_date_placeholder)) },
                    singleLine = true,
                    enabled = !isSaving,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    text = stringResource(R.string.patient_profile_label_gender),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                if (isGenderLocked) {
                    AuDisabledExplainedNotice(
                        reason = stringResource(R.string.renaper_identity_locked_hint),
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        genderOptions.forEach { (key, labelRes) ->
                            val isSelected = selectedGender == key
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp)
                                    .semantics(mergeDescendants = true) {
                                        selected = isSelected
                                        stateDescription = if (isSelected) selectedStateLabel else notSelectedStateLabel
                                    }
                                    .clickable(enabled = !isSaving, role = Role.RadioButton) { onGenderChange(key) }
                                    .padding(vertical = 2.dp),
                            ) {
                                AuRadioButton(
                                    selected = isSelected,
                                    onClick = null,
                                    enabled = !isSaving,
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(labelRes),
                                    style = AutamedicaTokens.Typography.Body,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }
                    }
                }
                if (!errorMessage.isNullOrBlank()) {
                    Text(
                        text = errorMessage,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onSave,
                enabled = !isSaving,
                modifier = Modifier.heightIn(min = 48.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.SkyAction,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
            ) {
                if (isSaving) {
                    AuSpinner(
                        color = AutamedicaTokens.Colors.OnSkyAction,
                        strokeWidth = 2.dp,
                        size = 16.dp,
                    )
                } else {
                    Text(
                        text = stringResource(R.string.profile_save_button),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isSaving,
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(stringResource(R.string.common_cancel), color = AutamedicaTokens.Colors.TextSecondary)
            }
        },
        shape = AutamedicaTokens.Shapes.Dialog,
        containerColor = AutamedicaTokens.Colors.Surface,
    )
}

@Composable
private fun ArgentineIdentityEditorDialog(
    dniInput: String,
    selectedSex: RenaperSexId?,
    isSaving: Boolean,
    errorRes: Int?,
    onDniChange: (String) -> Unit,
    onSexChange: (RenaperSexId) -> Unit,
    onDismiss: () -> Unit,
    onSave: () -> Unit,
) {
    val selectedStateLabel = stringResource(R.string.patient_ux_option_selected)
    val notSelectedStateLabel = stringResource(R.string.patient_ux_option_not_selected)

    AuDialog(
        onDismissRequest = { if (!isSaving) onDismiss() },
        title = {
            Text(
                text = stringResource(R.string.renaper_dni_editor_title),
                style = AutamedicaTokens.Typography.BodyStrong,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                Text(
                    text = stringResource(R.string.renaper_dni_editor_subtitle),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                OutlinedTextField(
                    value = dniInput,
                    onValueChange = onDniChange,
                    label = { Text(stringResource(R.string.renaper_dni_editor_field_label)) },
                    placeholder = { Text(stringResource(R.string.renaper_dni_editor_field_placeholder)) },
                    singleLine = true,
                    enabled = !isSaving,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    text = stringResource(R.string.renaper_sex_label),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                listOf(
                    RenaperSexId.FEMALE to R.string.renaper_sex_female,
                    RenaperSexId.MALE to R.string.renaper_sex_male,
                    RenaperSexId.OTHER to R.string.renaper_sex_other,
                ).forEach { (value, labelRes) ->
                    val isSelected = selectedSex == value
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .semantics(mergeDescendants = true) {
                                selected = isSelected
                                stateDescription = if (isSelected) selectedStateLabel else notSelectedStateLabel
                            }
                            .clickable(enabled = !isSaving, role = Role.RadioButton) { onSexChange(value) },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        AuRadioButton(
                            selected = isSelected,
                            enabled = !isSaving,
                            onClick = null,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(labelRes),
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
                if (errorRes != null) {
                    Text(
                        text = stringResource(errorRes),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onSave,
                enabled = !isSaving,
                modifier = Modifier.heightIn(min = 48.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.SkyAction,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
            ) {
                if (isSaving) {
                    AuSpinner(
                        color = AutamedicaTokens.Colors.OnSkyAction,
                        strokeWidth = 2.dp,
                        size = 16.dp,
                    )
                } else {
                    Text(
                        text = stringResource(R.string.renaper_dni_editor_save),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isSaving,
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(stringResource(R.string.common_cancel), color = AutamedicaTokens.Colors.TextSecondary)
            }
        },
        shape = AutamedicaTokens.Shapes.Dialog,
        containerColor = AutamedicaTokens.Colors.Surface,
    )
}

@Composable
private fun ProfileInfoRow(
    icon: ImageVector,
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(AutamedicaTokens.Shapes.Tag)
                .background(AutamedicaTokens.Colors.SurfaceSubtle),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.TextMuted,
                modifier = Modifier.size(18.dp),
            )
        }

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
            Text(
                text = value,
                style = AutamedicaTokens.Typography.Body,
                fontWeight = FontWeight.Medium,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun PatientWalletContent(
    balanceCents: Long,
    lockedCreditCents: Long = 0L,
    currency: String? = null,
    movements: List<WalletMovement> = emptyList(),
    isRefreshing: Boolean = false,
    topupStatus: WalletTopupStatus? = null,
    isLoading: Boolean,
    onRefreshWallet: () -> Unit = {},
    onDismissTopupStatus: () -> Unit = {},
    onTopupClick: () -> Unit,
) {
    var selectedMovementForReceipt by remember { mutableStateOf<WalletMovement?>(null) }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.patient_wallet_available_balance),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                Text(
                    text = formatCents(balanceCents, currency),
                    style = AutamedicaTokens.Typography.Title,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            }
        }
    }

    WalletLockedBalanceBanner(
        lockedCreditCents = lockedCreditCents,
        currency = currency,
    )

    topupStatus?.let { status ->
        WalletTopupStatusBanner(
            status = status,
            onRefresh = onRefreshWallet,
            onDismiss = onDismissTopupStatus,
        )
    }

    Button(
        onClick = onTopupClick,
        enabled = !isLoading,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        shape = AutamedicaTokens.Shapes.Card,
        colors = ButtonDefaults.buttonColors(
            containerColor = AutamedicaTokens.Colors.SkyAction,
            contentColor = AutamedicaTokens.Colors.OnSkyAction,
        ),
    ) {
        if (isLoading) {
            AuSpinner(
                color = AutamedicaTokens.Colors.OnSkyAction,
                strokeWidth = 2.dp,
                size = 18.dp,
            )
        } else {
            Icon(
                imageVector = Icons.Outlined.Add,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            Text(
                text = stringResource(R.string.patient_wallet_topup_button),
                style = AutamedicaTokens.Typography.BodyStrong,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }

    WalletMovementsSection(
        movements = movements,
        isRefreshing = isRefreshing,
        onRefresh = onRefreshWallet,
        onSelectMovement = { movement -> selectedMovementForReceipt = movement },
    )

    selectedMovementForReceipt?.let { movement ->
        WalletMovementReceiptDialog(
            movement = movement,
            onDismiss = { selectedMovementForReceipt = null },
        )
    }
}

@Composable
private fun PatientPrivacyContent(
    onRequestDeletion: () -> Unit,
) {
    Text(
        text = stringResource(R.string.patient_ux_privacy_body),
        style = AutamedicaTokens.Typography.Body,
        color = AutamedicaTokens.Colors.TextSecondary,
    )

    Button(
        onClick = onRequestDeletion,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        shape = AutamedicaTokens.Shapes.Card,
        colors = ButtonDefaults.buttonColors(
            containerColor = AutamedicaTokens.Colors.SkyAction,
            contentColor = AutamedicaTokens.Colors.OnSkyAction,
        ),
    ) {
        Icon(
            imageVector = Icons.Outlined.Email,
            contentDescription = null,
            modifier = Modifier.size(18.dp),
        )
        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        Text(
            text = stringResource(R.string.patient_deletion_request_button),
            style = AutamedicaTokens.Typography.BodyStrong,
            fontWeight = FontWeight.SemiBold,
        )
    }
}
