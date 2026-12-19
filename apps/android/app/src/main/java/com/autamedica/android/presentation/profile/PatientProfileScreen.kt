package com.autamedica.android.presentation.profile

import com.autamedica.android.presentation.common.LocalCareMarket
import com.autamedica.android.presentation.common.PatientMarketSelector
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material.icons.outlined.Wc
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.RenaperLookupPolicy
import com.autamedica.android.domain.model.RenaperSexId
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.presentation.dashboard.components.WalletTopupDialog
import com.autamedica.android.presentation.dashboard.components.formatCents
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.PortalPatients

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientProfileScreen(
    onBack: () -> Unit,
    onLogout: () -> Unit,
    modifier: Modifier = Modifier,
    showBackButton: Boolean = true,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val market = LocalCareMarket.current
    val walletCurrency = uiState.walletCurrency?.takeIf { it == market?.currency }
    val uriHandler = LocalUriHandler.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var showLogoutDialog by remember { mutableStateOf(false) }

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
            TopAppBar(
                title = {
                    Text(
                        text = stringResource(R.string.patient_profile_title),
                        style = MaterialTheme.typography.titleLarge,
                        color = AuTextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                },
                navigationIcon = {
                    if (showBackButton) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp),
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = stringResource(R.string.common_back),
                                tint = AuTextPrimary,
                            )
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White),
            )
        },
        containerColor = Color(0xFFF8FAFC),
        modifier = modifier,
    ) { innerPadding ->
        when {
            uiState.isLoading -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = AuAccent, strokeWidth = 2.dp)
                }
            }

            else -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 20.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp),
                ) {
                    val launchAvatarPicker = rememberAvatarPickerLauncher(
                        onPicked = viewModel::uploadAvatar,
                        onError = viewModel::onAvatarError,
                    )

                    PatientMarketSelector()
                    // 1. Patient Info Card
                    PatientInfoCard(
                        user = uiState.user,
                        snapshot = uiState.patientSnapshot,
                        isUploadingAvatar = uiState.isUploadingAvatar,
                        avatarError = uiState.avatarError,
                        saveSuccess = uiState.saveSuccess,
                        onPickAvatar = launchAvatarPicker,
                        onEditProfile = viewModel::openPatientProfileEditor,
                    )

                    // 1b. Argentina-only RENAPER identity consultation (Kotlin-native)
                    uiState.patientSnapshot
                        ?.takeIf { it.careCountry == "AR" && it.cpf.isNullOrBlank() && uiState.user?.role == UserRole.PATIENT }
                        ?.let { patient ->
                            var expanded by remember(patient.dni) { mutableStateOf(patient.dni.isNullOrBlank()) }
                            if (!patient.dni.isNullOrBlank()) {
                                TextButton(onClick = { expanded = !expanded }) { Text(stringResource(R.string.renaper_title)) }
                            }
                            if (expanded) RenaperIdentityCard(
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

                    // 2. Wallet Balance Card
                    PatientWalletCard(
                        balanceCents = uiState.walletBalanceCents,
                        currency = walletCurrency,
                        isLoading = uiState.isTopupLoading,
                        onTopupClick = { viewModel.setTopupDialogVisible(true) },
                    )

                    // 3. Account Deletion Section (Mirroring eliminar-cuenta.astro)
                    val deletionMailto = stringResource(R.string.patient_deletion_mailto_url)
                    var showDeletion by remember { mutableStateOf(false) }
                    TextButton(onClick = { showDeletion = !showDeletion }) {
                        Text(stringResource(R.string.patient_deletion_title))
                    }
                    if (showDeletion) AccountDeletionSection(
                        onRequestDeletion = {
                            runCatching {
                                uriHandler.openUri(deletionMailto)
                            }
                        },
                    )

                    // 4. Logout
                    Button(
                        onClick = { showLogoutDialog = true },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF0284C7),
                            contentColor = Color.White,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = stringResource(R.string.patient_profile_logout_button),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    Spacer(modifier = Modifier.height(16.dp))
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

    // Diálogo de confirmación de cierre de sesión
    if (showLogoutDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutDialog = false },
            title = {
                Text(
                    text = stringResource(R.string.patient_logout_dialog_title),
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                )
            },
            text = {
                Text(
                    text = stringResource(R.string.patient_logout_dialog_message),
                    color = AuTextSecondary,
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showLogoutDialog = false
                        viewModel.logout { onLogout() }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0284C7)),
                ) {
                    Text(stringResource(R.string.patient_profile_logout_button), color = Color.White, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutDialog = false }) {
                    Text(stringResource(R.string.common_cancel), color = AuTextSecondary)
                }
            },
            shape = RoundedCornerShape(20.dp),
            containerColor = Color.White,
        )
    }
}

@Composable
private fun PatientInfoCard(
    user: User?,
    snapshot: PatientProfileSnapshot?,
    isUploadingAvatar: Boolean,
    avatarError: String?,
    saveSuccess: Boolean,
    onPickAvatar: () -> Unit,
    onEditProfile: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val defaultPatientName = stringResource(R.string.role_label_patient)
    val displayName = user?.displayName?.ifBlank { defaultPatientName } ?: defaultPatientName
    val initial = displayName.firstOrNull()?.uppercase() ?: "P"
    val notRegistered = stringResource(R.string.patient_profile_not_registered)
    val notRegisteredFem = stringResource(R.string.patient_profile_not_registered_fem)

    Surface(
        shape = RoundedCornerShape(24.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = 1.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // Avatar + Name Header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                ProfileAvatarBadge(
                    avatarUrl = user?.avatarUrl,
                    initials = initial,
                    accentColor = PortalPatients,
                    isUploading = isUploadingAvatar,
                    size = 58.dp,
                    contentDescription = stringResource(R.string.profile_change_avatar_cd),
                    onClick = onPickAvatar,
                )

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = displayName,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = AuTextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(R.string.patient_profile_role_tag),
                        style = MaterialTheme.typography.bodySmall,
                        color = PortalPatients,
                        fontWeight = FontWeight.SemiBold,
                    )
                }

                TextButton(onClick = onEditProfile) {
                    Icon(
                        imageVector = Icons.Outlined.Edit,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = stringResource(R.string.patient_profile_edit_button),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            if (saveSuccess) {
                Text(
                    text = stringResource(R.string.profile_save_success),
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF0284C7),
                    fontWeight = FontWeight.Medium,
                )
            }

            if (!avatarError.isNullOrBlank()) {
                Text(
                    text = avatarError,
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF0284C7),
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .background(Color(0xFFF1F5F9))
            )

            // Info items
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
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
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                }
            }
        }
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

    AlertDialog(
        onDismissRequest = { if (!isSaving) onDismiss() },
        title = {
            Text(
                text = stringResource(R.string.patient_profile_edit_title),
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
            )
        },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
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
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = AuTextPrimary,
                )
                if (isGenderLocked) {
                    Text(
                        text = stringResource(R.string.renaper_identity_locked_hint),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        genderOptions.forEach { (key, labelRes) ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = !isSaving) { onGenderChange(key) }
                                    .padding(vertical = 2.dp),
                            ) {
                                RadioButton(
                                    selected = selectedGender == key,
                                    onClick = { if (!isSaving) onGenderChange(key) },
                                    enabled = !isSaving,
                                )
                                Text(
                                    text = stringResource(labelRes),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = AuTextPrimary,
                                )
                            }
                        }
                    }
                }
                if (!errorMessage.isNullOrBlank()) {
                    Text(
                        text = errorMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFF0284C7),
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onSave,
                enabled = !isSaving,
                colors = ButtonDefaults.buttonColors(containerColor = PortalPatients),
            ) {
                if (isSaving) {
                    CircularProgressIndicator(
                        color = Color.White,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(16.dp),
                    )
                } else {
                    Text(
                        text = stringResource(R.string.profile_save_button),
                        color = Color.White,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !isSaving) {
                Text(stringResource(R.string.common_cancel), color = AuTextSecondary)
            }
        },
        shape = RoundedCornerShape(20.dp),
        containerColor = Color.White,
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
    AlertDialog(
        onDismissRequest = { if (!isSaving) onDismiss() },
        title = {
            Text(
                text = stringResource(R.string.renaper_dni_editor_title),
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = stringResource(R.string.renaper_dni_editor_subtitle),
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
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
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold,
                    color = AuTextPrimary,
                )
                listOf(
                    RenaperSexId.FEMALE to R.string.renaper_sex_female,
                    RenaperSexId.MALE to R.string.renaper_sex_male,
                    RenaperSexId.OTHER to R.string.renaper_sex_other,
                ).forEach { (value, labelRes) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !isSaving) { onSexChange(value) },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(
                            selected = selectedSex == value,
                            enabled = !isSaving,
                            onClick = { onSexChange(value) },
                        )
                        Text(
                            text = stringResource(labelRes),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
                if (errorRes != null) {
                    Text(
                        text = stringResource(errorRes),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onSave,
                enabled = !isSaving,
            ) {
                if (isSaving) {
                    CircularProgressIndicator(
                        color = Color.White,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(16.dp),
                    )
                } else {
                    Text(stringResource(R.string.renaper_dni_editor_save))
                }
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isSaving,
            ) {
                Text(stringResource(R.string.common_cancel), color = AuTextSecondary)
            }
        },
        shape = RoundedCornerShape(20.dp),
        containerColor = Color.White,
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
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(Color(0xFFF8FAFC)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = Color(0xFF64748B),
                modifier = Modifier.size(18.dp),
            )
        }

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = label,
                fontSize = 11.sp,
                color = AuTextTertiary,
            )
            Text(
                text = value,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium,
                color = AuTextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun PatientWalletCard(
    balanceCents: Long,
    currency: String? = null,
    isLoading: Boolean,
    onTopupClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(24.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = 1.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0xFFF1F5F9)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.AccountBalanceWallet,
                        contentDescription = null,
                        tint = Color(0xFF334155),
                        modifier = Modifier.size(20.dp),
                    )
                }

                Column {
                    Text(
                        text = stringResource(R.string.patient_wallet_title),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = AuTextTertiary,
                        letterSpacing = 0.8.sp,
                    )
                    Text(
                        text = stringResource(R.string.patient_wallet_available_balance),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AuTextPrimary,
                    )
                }
            }

            Surface(
                shape = RoundedCornerShape(16.dp),
                color = Color(0xFFF8FAFC),
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.patient_wallet_account_balance),
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = Color(0xFF475569),
                    )
                    Text(
                        text = formatCents(balanceCents, currency),
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF050505),
                    )
                }
            }

            Button(
                onClick = onTopupClick,
                enabled = !isLoading,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFF0284C7),
                    contentColor = Color.White,
                ),
            ) {
                if (isLoading) {
                    CircularProgressIndicator(
                        color = Color.White,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp),
                    )
                } else {
                    Icon(
                        imageVector = Icons.Outlined.Add,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.patient_wallet_topup_button),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun AccountDeletionSection(
    onRequestDeletion: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(24.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = 1.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Info,
                    contentDescription = null,
                    tint = Color(0xFF475569),
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = stringResource(R.string.patient_deletion_title),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                )
            }

            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color(0xFFF8FAFC),
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = stringResource(R.string.patient_deletion_law_argentina),
                        fontSize = 12.sp,
                        color = Color(0xFF334155),
                        lineHeight = 16.sp,
                    )
                    Text(
                        text = stringResource(R.string.patient_deletion_retention_warning),
                        fontSize = 12.sp,
                        color = Color(0xFF475569),
                        lineHeight = 16.sp,
                    )
                    Text(
                        text = stringResource(R.string.patient_deletion_processing_time),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFF050505),
                        lineHeight = 16.sp,
                    )
                }
            }

            OutlinedButton(
                onClick = onRequestDeletion,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = Color(0xFF334155),
                ),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Email,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = stringResource(R.string.patient_deletion_request_button),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}
