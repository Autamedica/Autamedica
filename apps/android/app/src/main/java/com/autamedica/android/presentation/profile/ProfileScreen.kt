package com.autamedica.android.presentation.profile

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ExitToApp
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuDestructiveConfirmDialog
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.dashboard.DoctorDashboardViewModel
import com.autamedica.android.presentation.doctors.common.DoctorAccessPanel
import com.autamedica.android.presentation.doctors.common.DoctorWhatsAppPhoneDialog
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuSurfaceHover
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.vademecum.PublicVademecumEntry

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    onLogout: () -> Unit,
    onNavigateToPublicVademecum: () -> Unit,
    modifier: Modifier = Modifier,
    onNavigateToVademecumValidator: (() -> Unit)? = null,
    viewModel: ProfileViewModel = hiltViewModel(),
    doctorDashboardViewModel: DoctorDashboardViewModel = hiltViewModel(),
    publicProfileViewModel: DoctorPublicProfileViewModel = hiltViewModel(),
) {
    var showDeleteDialog by remember { mutableStateOf(false) }
    val uriHandler = LocalUriHandler.current
    val deletionMailto = stringResource(R.string.patient_deletion_mailto_url)
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val doctorDashboardState by doctorDashboardViewModel.uiState.collectAsStateWithLifecycle()
    val publicProfileState by publicProfileViewModel.uiState.collectAsStateWithLifecycle()
    val user = uiState.user
    var showPrivacy by remember { mutableStateOf(false) }
    var showWhatsAppPhoneDialog by remember { mutableStateOf(false) }

    if (showWhatsAppPhoneDialog) {
        DoctorWhatsAppPhoneDialog(
            initialPhone = uiState.user?.phone?.takeIf { it.isNotBlank() }
                ?: doctorDashboardState.userPhone.orEmpty(),
            isSaving = doctorDashboardState.isSavingWhatsAppPhone,
            errorMessage = doctorDashboardState.whatsAppPhoneError,
            onDismiss = {
                doctorDashboardViewModel.clearWhatsAppPhoneError()
                showWhatsAppPhoneDialog = false
            },
            onSave = { phone ->
                doctorDashboardViewModel.saveWhatsAppPhone(phone) {
                    viewModel.onPhoneChange(phone)
                    showWhatsAppPhoneDialog = false
                }
            },
        )
    }

    Scaffold(
        topBar = {
            AuTopAppBar(
                title = stringResource(R.string.profile_title),
            )
        },
        containerColor = AuBackground,
        modifier = modifier,
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            DoctorAccessPanel(
                access = doctorDashboardState.access,
                onRetry = doctorDashboardViewModel::refresh,
                profileMode = true,
                phone = uiState.user?.phone?.takeIf { it.isNotBlank() } ?: doctorDashboardState.userPhone,
                sssMatriculaNacional = uiState.user?.sssMatriculaNacional ?: doctorDashboardState.sssMatriculaNacional,
                onEditWhatsAppPhone = {
                    doctorDashboardViewModel.clearWhatsAppPhoneError()
                    showWhatsAppPhoneDialog = true
                },
            )

            PublicVademecumEntry(onClick = onNavigateToPublicVademecum)

            if (onNavigateToVademecumValidator != null) {
                com.autamedica.android.presentation.doctors.vademecum.VademecumValidatorEntryCard(
                    onClick = onNavigateToVademecumValidator,
                )
            }

            when {
                uiState.isLoading -> AuLoadingState(modifier = Modifier.fillMaxWidth())
                user != null -> {
                    val launchAvatarPicker = rememberAvatarPickerLauncher(
                        onPicked = viewModel::uploadAvatar,
                        onError = viewModel::onAvatarError,
                    )
                    val fullName = listOf(uiState.firstName, uiState.lastName)
                        .map(String::trim)
                        .filter(String::isNotBlank)
                        .joinToString(" ")
                        .ifBlank { user.displayName }
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                            ) {
                                ProfileAvatarBadge(
                                    avatarUrl = user.avatarUrl,
                                    initials = fullName.trim().firstOrNull()?.uppercase() ?: "A",
                                    accentColor = AutamedicaTokens.Colors.RxVivid,
                                    isUploading = uiState.isUploadingAvatar,
                                    size = 68.dp,
                                    contentDescription = stringResource(R.string.profile_change_avatar_cd),
                                    onClick = launchAvatarPicker,
                                )
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                                    Text(
                                        text = fullName.ifBlank { user.email },
                                        style = AutamedicaTokens.Typography.Title,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        color = AutamedicaTokens.Colors.RxSurface,
                                    ) {
                                        Text(
                                            text = stringResource(R.string.role_label_doctor),
                                            style = AutamedicaTokens.Typography.Caption,
                                            fontWeight = FontWeight.SemiBold,
                                            color = AutamedicaTokens.Colors.RxText,
                                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 3.dp),
                                        )
                                    }
                                    Text(
                                        text = user.email,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                }
                            }
                            uiState.avatarError?.let {
                                Text(it, style = AutamedicaTokens.Typography.Caption, color = AutamedicaTokens.Colors.DangerText)
                            }
                        }
                    }
                    ProfileEditCard(
                        uiState = uiState,
                        onFirstNameChange = viewModel::onFirstNameChange,
                        onLastNameChange = viewModel::onLastNameChange,
                        onPhoneChange = viewModel::onPhoneChange,
                        onSave = viewModel::saveProfile,
                    )
                    DoctorPublicProfileCard(
                        uiState = publicProfileState,
                        onRetry = publicProfileViewModel::retry,
                        onNavigateToVademecumValidator = onNavigateToVademecumValidator,
                        onPublicProfileEnabledChanged = publicProfileViewModel::onPublicProfileEnabledChanged,
                        onAcceptsConsultationsChanged = publicProfileViewModel::onAcceptsConsultationsChanged,
                        onSocialInputChanged = publicProfileViewModel::onSocialInputChanged,
                        onSocialInputNormalize = publicProfileViewModel::onSocialInputNormalize,
                        onClearSocialInput = publicProfileViewModel::onClearSocialInput,
                        onSocialConsentChanged = publicProfileViewModel::onSocialConsentChanged,
                        onSave = publicProfileViewModel::saveChanges,
                    )
                    SectionCard(
                        title = stringResource(R.string.notification_prefs_title),
                        subtitle = stringResource(R.string.notification_prefs_doctor_subtitle),
                        icon = Icons.Outlined.Notifications,
                    ) {
                        NotificationPreferencesContent(
                            preferences = uiState.notificationPreferences,
                            isDoctor = true,
                            isSaving = uiState.isSavingNotificationPreferences,
                            saved = uiState.notificationPreferencesSaved,
                            errorMessage = uiState.notificationPreferencesError,
                            hasActivePushToken = uiState.hasActivePushToken,
                            onToggleEmail = viewModel::updateEmailNotifications,
                            onTogglePush = viewModel::updatePushNotifications,
                        )
                    }
                }
                else -> {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.DangerTint,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Text(
                                healthText("No pudimos cargar tus datos.", "Não foi possível carregar seus dados."),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.DangerText,
                            )
                            OutlinedButton(
                                onClick = viewModel::retryProfile,
                                shape = AutamedicaTokens.Shapes.Pill,
                            ) {
                                Text(healthText("Reintentar", "Tentar novamente"))
                            }
                        }
                    }
                }
            }

            SessionSection(onLogout = onLogout)
            TextButton(onClick = { showPrivacy = !showPrivacy }, modifier = Modifier.fillMaxWidth()) {
                Text(
                    healthText("Cuenta y privacidad", "Conta e privacidade"),
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
            if (showPrivacy) SecurityZoneSection(onDeleteRequest = { showDeleteDialog = true })
        }

        if (showDeleteDialog) {
            AuDestructiveConfirmDialog(
                title = stringResource(R.string.profile_delete_dialog_title),
                message = stringResource(R.string.profile_delete_dialog_message),
                confirmLabel = stringResource(R.string.profile_delete_dialog_confirm),
                dismissLabel = stringResource(R.string.common_cancel),
                onConfirm = {
                    showDeleteDialog = false
                    runCatching {
                        uriHandler.openUri(deletionMailto)
                    }
                },
                onDismiss = { showDeleteDialog = false },
            )
        }
    }
}

@Composable
private fun ProfileEditCard(
    uiState: ProfileUiState,
    onFirstNameChange: (String) -> Unit,
    onLastNameChange: (String) -> Unit,
    onPhoneChange: (String) -> Unit,
    onSave: () -> Unit,
) {
    val textFieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = AuTextPrimary,
        unfocusedTextColor = AuTextPrimary,
        focusedContainerColor = AuSurface,
        unfocusedContainerColor = AuSurface,
        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
        unfocusedBorderColor = AuBorder,
        focusedLabelColor = AutamedicaTokens.Colors.RxText,
        unfocusedLabelColor = AuTextTertiary,
        cursorColor = AutamedicaTokens.Colors.RxVivid,
    )

    SectionCard(
        title = stringResource(R.string.profile_personal_info_title),
        subtitle = stringResource(R.string.profile_personal_info_subtitle),
        icon = Icons.Rounded.Person,
    ) {
        OutlinedTextField(
            value = uiState.firstName,
            onValueChange = onFirstNameChange,
            label = { Text(stringResource(R.string.profile_name_label)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
            colors = textFieldColors,
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

        OutlinedTextField(
            value = uiState.lastName,
            onValueChange = onLastNameChange,
            label = { Text(stringResource(R.string.profile_last_name_label)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
            colors = textFieldColors,
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

        OutlinedTextField(
            value = uiState.phone,
            onValueChange = onPhoneChange,
            label = { Text(stringResource(R.string.profile_phone_label)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
            colors = textFieldColors,
        )

        AnimatedVisibility(visible = uiState.error != null) {
            Text(
                text = uiState.error ?: "",
                color = AuDanger,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.padding(top = AutamedicaTokens.Spacing.Sm),
            )
        }

        AnimatedVisibility(
            visible = uiState.saveSuccess,
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = AutamedicaTokens.Spacing.Sm),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                color = AutamedicaTokens.Colors.SuccessSurface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.SuccessBorder),
            ) {
                Text(
                    text = stringResource(R.string.profile_save_success),
                    color = AutamedicaTokens.Colors.SuccessText,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    textAlign = TextAlign.Center,
                )
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

        Button(
            onClick = onSave,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            enabled = uiState.canSaveContact,
            shape = AutamedicaTokens.Shapes.Pill,
            colors = ButtonDefaults.buttonColors(
                containerColor = AutamedicaTokens.Colors.BrandCeleste,
                contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
            ),
        ) {
            if (uiState.isSaving) {
                AuSpinner(
                    size = 20.dp,
                    strokeWidth = 2.dp,
                    color = AutamedicaTokens.Colors.OnBrandCeleste,
                )
            } else {
                Icon(
                    Icons.Rounded.Check,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    stringResource(R.string.profile_save_button),
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun SessionSection(onLogout: () -> Unit) {
    OutlinedButton(
        onClick = onLogout,
        modifier = Modifier.fillMaxWidth().height(48.dp),
        shape = AutamedicaTokens.Shapes.Pill,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = AutamedicaTokens.Colors.DangerText),
    ) {
        Icon(Icons.AutoMirrored.Rounded.ExitToApp, contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
        Text(stringResource(R.string.profile_logout_action), fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun SectionCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    content: @Composable () -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AuSurface,
        border = BorderStroke(1.dp, AuBorder),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    modifier = Modifier.size(40.dp),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = AuSurfaceHover,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                        tint = AuTextSecondary,
                    )
                }
                Column {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        color = AuTextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextTertiary,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            content()
        }
    }
}

@Composable
private fun SecurityZoneSection(
    onDeleteRequest: () -> Unit,
) {
    SectionCard(
        title = stringResource(R.string.profile_security_zone_title),
        subtitle = stringResource(R.string.profile_security_zone_subtitle),
        icon = Icons.Rounded.Person,
    ) {
        OutlinedButton(
            onClick = onDeleteRequest,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
            border = BorderStroke(1.dp, AuDanger.copy(alpha = 0.5f)),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = AuDanger,
            ),
        ) {
            Text(
                stringResource(R.string.profile_delete_account_button),
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}
