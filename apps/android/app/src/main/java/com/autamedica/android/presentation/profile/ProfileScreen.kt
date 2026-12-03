package com.autamedica.android.presentation.profile

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Cake
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalWorkspaceLogic
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.presentation.dashboard.DoctorDashboardViewModel
import com.autamedica.android.presentation.health.isPortugueseUi
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuSuccess
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuSurfaceHover
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.ErrorContainer
import com.autamedica.android.presentation.theme.PortalDoctors
import com.autamedica.android.presentation.theme.PortalPatients
import com.autamedica.android.presentation.theme.PrimaryLight
import com.autamedica.android.presentation.theme.SuccessContainer
import java.time.LocalDate
import java.time.Period
import java.time.format.DateTimeFormatter
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    onLogout: () -> Unit,
    onNavigateToDoctorSignature: () -> Unit = {},
    modifier: Modifier = Modifier,
    viewModel: ProfileViewModel = hiltViewModel(),
    doctorDashboardViewModel: DoctorDashboardViewModel = hiltViewModel(),
) {
    var showDeleteDialog by remember { mutableStateOf(false) }
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val doctorDashboardState by doctorDashboardViewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current
    val user = uiState.user

    DisposableEffect(lifecycleOwner, user?.role) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && user?.role == UserRole.DOCTOR) {
                doctorDashboardViewModel.refresh()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val doctorProfile = doctorDashboardState.doctorProfile.takeIf { user?.role == UserRole.DOCTOR }
    val profileDisplayName = if (user?.role == UserRole.DOCTOR) {
        doctorDashboardState.userName.ifBlank {
            user?.let { displayName(it, uiState.firstName, uiState.lastName) }.orEmpty()
        }
    } else {
        user?.let { displayName(it, uiState.firstName, uiState.lastName) }.orEmpty()
    }
    val accentColor = remember(user?.role) { roleAccent(user?.role) }
    val completion = remember(
        uiState.firstName,
        uiState.lastName,
        uiState.phone,
        user?.email,
        uiState.patientSnapshot,
        user?.role,
        doctorProfile,
    ) {
        calculateProfileCompletion(
            user = user,
            firstName = uiState.firstName,
            lastName = uiState.lastName,
            phone = uiState.phone,
            patientSnapshot = uiState.patientSnapshot,
            doctorProfile = doctorProfile,
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        stringResource(R.string.profile_title),
                        color = AuTextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                },
                actions = {
                    IconButton(onClick = onLogout) {
                        Icon(
                            Icons.AutoMirrored.Filled.ExitToApp,
                            contentDescription = stringResource(R.string.profile_logout_action),
                            tint = AuDanger,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = AuBackground,
                ),
            )
        },
        containerColor = AuBackground,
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
                        .padding(horizontal = 16.dp, vertical = 18.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    val launchAvatarPicker = rememberAvatarPickerLauncher(
                        onPicked = viewModel::uploadAvatar,
                        onError = viewModel::onAvatarError,
                    )

                    user?.let {
                        ProfileHeroCard(
                            user = it,
                            uiState = uiState,
                            accentColor = accentColor,
                            completion = completion,
                            profileDisplayName = profileDisplayName,
                            doctorProfile = doctorProfile,
                            onNavigateToDoctorSignature = onNavigateToDoctorSignature,
                            onPickAvatar = launchAvatarPicker,
                        )
                    }

                    ProfileEditCard(
                        uiState = uiState,
                        onFirstNameChange = viewModel::onFirstNameChange,
                        onLastNameChange = viewModel::onLastNameChange,
                        onPhoneChange = viewModel::onPhoneChange,
                        onSave = viewModel::saveProfile,
                    )

                    user?.let {
                        ContactSection(
                            email = it.email,
                            phone = uiState.phone,
                        )
                    }

                    uiState.patientSnapshot?.let { snapshot ->
                        PersonalSummarySection(snapshot = snapshot)
                        MedicalSummarySection(snapshot = snapshot)
                        EmergencyContactSection(snapshot = snapshot)
                    }

                    SessionSection(onLogout = onLogout)
                    
                    SecurityZoneSection(onDeleteRequest = { showDeleteDialog = true })
                }
            }
        }
        
        if (showDeleteDialog) {
            AlertDialog(
                onDismissRequest = { showDeleteDialog = false },
                title = { Text(stringResource(R.string.profile_delete_dialog_title)) },
                text = { Text(stringResource(R.string.profile_delete_dialog_message)) },
                confirmButton = {
                    TextButton(onClick = {
                        showDeleteDialog = false
                        onLogout()
                    }) {
                        Text(stringResource(R.string.profile_delete_dialog_confirm), color = AuDanger)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { showDeleteDialog = false }) {
                        Text(stringResource(R.string.common_cancel))
                    }
                }
            )
        }
    }
}

@Composable
private fun ProfileHeroCard(
    user: User,
    uiState: ProfileUiState,
    accentColor: Color,
    completion: Int,
    profileDisplayName: String,
    doctorProfile: DoctorProfile?,
    onNavigateToDoctorSignature: () -> Unit,
    onPickAvatar: () -> Unit,
) {
    val initials = profileDisplayName.trim().firstOrNull()?.uppercase() ?: "A"
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = AuSurface,
        border = BorderStroke(1.dp, AuBorder),
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ProfileAvatarBadge(
                        avatarUrl = user.avatarUrl,
                        initials = initials,
                        accentColor = accentColor,
                        isUploading = uiState.isUploadingAvatar,
                        size = 74.dp,
                        contentDescription = stringResource(R.string.profile_change_avatar_cd),
                        onClick = onPickAvatar,
                    )

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = profileDisplayName,
                            style = MaterialTheme.typography.titleLarge,
                            color = AuTextPrimary,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = accentColor.copy(alpha = 0.14f),
                        ) {
                            Text(
                                text = roleLabel(user.role),
                                style = MaterialTheme.typography.labelSmall,
                                color = accentColor,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            )
                        }
                        Text(
                            text = user.email,
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextTertiary,
                        )
                    }
                }
            }

            uiState.avatarError?.let { errorMsg ->
                Text(
                    text = errorMsg,
                    style = MaterialTheme.typography.bodySmall,
                    color = AuDanger,
                )
            }

            doctorProfile?.let { doctor ->
                HorizontalDivider(color = AuBorder)
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    val licenseValue = listOfNotNull(
                        doctor.licenseType?.takeIf(String::isNotBlank),
                        doctor.ufBrazil?.takeIf(String::isNotBlank),
                        doctor.licenseNumber.takeIf(String::isNotBlank),
                    ).joinToString(" ").ifBlank { stringResource(R.string.profile_doctor_license_pending) }

                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = stringResource(R.string.profile_doctor_license_label),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                        )
                        Text(licenseValue, style = MaterialTheme.typography.bodyMedium, color = AuTextPrimary, fontWeight = FontWeight.SemiBold)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = stringResource(R.string.profile_doctor_specialty_label),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                        )
                        Text(
                            ClinicalWorkspaceLogic.localizeSpecialty(doctor.specialty, isPortugueseUi())
                                .ifBlank { stringResource(R.string.profile_doctor_specialty_pending) },
                            style = MaterialTheme.typography.bodyMedium,
                            color = AuTextPrimary,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    if (doctor.countryCode == "BR" && !doctor.rqeNumber.isNullOrBlank()) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = stringResource(R.string.profile_doctor_rqe_label),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextTertiary,
                            )
                            Text(doctor.rqeNumber, style = MaterialTheme.typography.bodyMedium, color = AuTextPrimary, fontWeight = FontWeight.SemiBold)
                        }
                    } else if (doctor.countryCode == "AR" && !doctor.refepsId.isNullOrBlank()) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = stringResource(R.string.profile_doctor_refeps_label),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextTertiary,
                            )
                            Text(doctor.refepsId, style = MaterialTheme.typography.bodyMedium, color = AuTextPrimary, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = stringResource(R.string.profile_doctor_signature_label),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextTertiary,
                            )
                            Text(
                                text = stringResource(
                                    if (doctor.hasSignature) R.string.profile_doctor_signature_present
                                    else R.string.profile_doctor_signature_pending,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = if (doctor.hasSignature) AuTextPrimary else AuTextSecondary,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = stringResource(R.string.profile_doctor_stamp_label),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextTertiary,
                            )
                            Text(
                                text = stringResource(
                                    if (doctor.hasStamp) R.string.profile_doctor_stamp_present
                                    else R.string.profile_doctor_stamp_pending,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = if (doctor.hasStamp) AuTextPrimary else AuTextSecondary,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        OutlinedButton(
                            onClick = onNavigateToDoctorSignature,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_identity_profile_cta),
                                color = PortalDoctors,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.profile_completion_title),
                        style = MaterialTheme.typography.titleSmall,
                        color = AuTextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = "$completion%",
                        style = MaterialTheme.typography.titleSmall,
                        color = accentColor,
                        fontWeight = FontWeight.Bold,
                    )
                }
                LinearProgressIndicator(
                    progress = { completion / 100f },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp),
                    color = accentColor,
                    trackColor = AuSurfaceHover,
                )
                Text(
                    text = if (completion < 100) {
                        stringResource(R.string.profile_completion_hint_incomplete)
                    } else {
                        stringResource(R.string.profile_completion_hint_complete)
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                )
            }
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
        focusedBorderColor = PrimaryLight,
        unfocusedBorderColor = AuBorder,
        focusedLabelColor = PrimaryLight,
        unfocusedLabelColor = AuTextTertiary,
        cursorColor = AuAccent,
    )

    SectionCard(
        title = stringResource(R.string.profile_personal_info_title),
        subtitle = stringResource(R.string.profile_personal_info_subtitle),
        icon = Icons.Default.Person,
    ) {
        OutlinedTextField(
            value = uiState.firstName,
            onValueChange = onFirstNameChange,
            label = { Text(stringResource(R.string.profile_name_label)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            colors = textFieldColors,
        )

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedTextField(
            value = uiState.lastName,
            onValueChange = onLastNameChange,
            label = { Text(stringResource(R.string.profile_last_name_label)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            colors = textFieldColors,
        )

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedTextField(
            value = uiState.phone,
            onValueChange = onPhoneChange,
            label = { Text(stringResource(R.string.profile_phone_label)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            colors = textFieldColors,
        )

        AnimatedVisibility(visible = uiState.error != null) {
            Text(
                text = uiState.error ?: "",
                color = AuDanger,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.padding(top = 12.dp),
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
                    .padding(top = 12.dp),
                shape = RoundedCornerShape(12.dp),
                color = SuccessContainer,
            ) {
                Text(
                    text = stringResource(R.string.profile_save_success),
                    color = AuSuccess,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(12.dp),
                    textAlign = TextAlign.Center,
                )
            }
        }

        Spacer(modifier = Modifier.height(18.dp))

        Button(
            onClick = onSave,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            enabled = !uiState.isSaving && uiState.firstName.isNotBlank(),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = AuAccent,
                contentColor = AuBackground,
                disabledContainerColor = AuBorder,
                disabledContentColor = AuTextTertiary,
            ),
        ) {
            if (uiState.isSaving) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    strokeWidth = 2.dp,
                    color = AuBackground,
                )
            } else {
                Icon(
                    Icons.Default.Check,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    stringResource(R.string.profile_save_button),
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun ContactSection(
    email: String,
    phone: String,
) {
    SectionCard(
        title = stringResource(R.string.profile_contact_title),
        subtitle = stringResource(R.string.profile_contact_subtitle),
        icon = Icons.Outlined.Email,
    ) {
        InfoRow(
            icon = Icons.Outlined.Email,
            label = stringResource(R.string.profile_label_email),
            value = email,
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.Phone,
            label = stringResource(R.string.profile_label_phone),
            value = phone.ifBlank { "—" },
        )
    }
}

@Composable
private fun PersonalSummarySection(
    snapshot: PatientProfileSnapshot,
) {
    val age = remember(snapshot.birthDate) { computeAge(snapshot.birthDate) }

    SectionCard(
        title = stringResource(R.string.profile_summary_personal_title),
        subtitle = stringResource(R.string.profile_summary_personal_subtitle),
        icon = Icons.Outlined.Cake,
    ) {
        InfoRow(
            icon = Icons.Outlined.CalendarMonth,
            label = stringResource(R.string.profile_label_birth_date),
            value = formatDate(snapshot.birthDate),
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.Cake,
            label = stringResource(R.string.profile_label_age),
            value = age?.let { stringResource(R.string.profile_age_years, it) } ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.Info,
            label = stringResource(R.string.profile_label_gender),
            value = genderLabel(snapshot.gender),
        )
    }
}

@Composable
private fun MedicalSummarySection(
    snapshot: PatientProfileSnapshot,
) {
    val bmi = remember(snapshot.heightCm, snapshot.weightKg) {
        computeBmi(snapshot.heightCm, snapshot.weightKg)
    }

    SectionCard(
        title = stringResource(R.string.profile_medical_data_title),
        subtitle = stringResource(R.string.profile_medical_data_subtitle),
        icon = Icons.Outlined.MedicalServices,
    ) {
        InfoRow(
            icon = Icons.Outlined.HealthAndSafety,
            label = stringResource(R.string.profile_label_blood_type),
            value = snapshot.bloodType ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.MedicalServices,
            label = stringResource(R.string.profile_label_height),
            value = snapshot.heightCm?.let { formatMetric(it, "cm") } ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.MedicalServices,
            label = stringResource(R.string.profile_label_weight),
            value = snapshot.weightKg?.let { formatMetric(it, "kg") } ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.CheckCircle,
            label = stringResource(R.string.profile_label_bmi),
            value = bmi?.toString() ?: "—",
        )
    }
}

@Composable
private fun EmergencyContactSection(
    snapshot: PatientProfileSnapshot,
) {
    SectionCard(
        title = stringResource(R.string.profile_emergency_contact_title),
        subtitle = stringResource(R.string.profile_emergency_contact_subtitle),
        icon = Icons.Outlined.Phone,
    ) {
        InfoRow(
            icon = Icons.Default.Person,
            label = stringResource(R.string.profile_label_name),
            value = snapshot.emergencyContactName ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.Info,
            label = stringResource(R.string.profile_label_relationship),
            value = snapshot.emergencyContactRelationship ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.Phone,
            label = stringResource(R.string.profile_label_phone),
            value = snapshot.emergencyContactPhone ?: "—",
        )
        Spacer(modifier = Modifier.height(14.dp))
        InfoRow(
            icon = Icons.Outlined.Email,
            label = stringResource(R.string.profile_label_email),
            value = snapshot.emergencyContactEmail ?: "—",
        )
    }
}

@Composable
private fun SessionSection(
    onLogout: () -> Unit,
) {
    SectionCard(
        title = stringResource(R.string.profile_session_title),
        subtitle = stringResource(R.string.profile_session_subtitle),
        icon = Icons.AutoMirrored.Filled.ExitToApp,
    ) {
        OutlinedButton(
            onClick = onLogout,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, AuDanger.copy(alpha = 0.5f)),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = AuDanger,
            ),
        ) {
            Icon(
                Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                stringResource(R.string.profile_logout_action),
                fontWeight = FontWeight.SemiBold,
            )
        }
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
        shape = RoundedCornerShape(18.dp),
        color = AuSurface,
        border = BorderStroke(1.dp, AuBorder),
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    modifier = Modifier.size(40.dp),
                    shape = RoundedCornerShape(12.dp),
                    color = AuSurfaceHover,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        modifier = Modifier.padding(9.dp),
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

            Spacer(modifier = Modifier.height(18.dp))
            content()
        }
    }
}

@Composable
private fun InfoRow(
    icon: ImageVector,
    label: String,
    value: String,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Surface(
            modifier = Modifier.size(34.dp),
            shape = CircleShape,
            color = AuBackground,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                modifier = Modifier.padding(8.dp),
                tint = AuTextSecondary,
            )
        }
        Column {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = AuTextTertiary,
            )
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium,
                color = AuTextPrimary,
                fontWeight = FontWeight.Medium,
            )
        }
    }
}

private fun displayName(user: User, firstName: String, lastName: String): String {
    return listOf(firstName, lastName)
        .filter { it.isNotBlank() }
        .joinToString(" ")
        .ifBlank { user.displayName }
}

@Composable
private fun roleLabel(role: UserRole): String = when (role) {
    UserRole.PATIENT -> stringResource(R.string.role_label_patient)
    UserRole.DOCTOR -> stringResource(R.string.role_label_doctor)
    UserRole.COMPANY -> stringResource(R.string.role_label_company)
    UserRole.PHARMACIST -> stringResource(R.string.role_label_pharmacist)
    UserRole.COMPANY_ADMIN -> stringResource(R.string.role_label_company_admin)
    UserRole.ORGANIZATION_ADMIN -> stringResource(R.string.role_label_organization_admin)
    UserRole.ADMIN -> stringResource(R.string.role_label_admin)
    UserRole.PLATFORM_ADMIN -> stringResource(R.string.role_label_platform_admin)
}

private fun roleAccent(role: UserRole?): Color = when (role) {
    UserRole.DOCTOR -> PortalDoctors
    UserRole.PATIENT -> PortalPatients
    else -> AuAccent
}

private fun computeAge(birthDate: String?): Int? {
    if (birthDate.isNullOrBlank()) return null
    return runCatching {
        val parsed = LocalDate.parse(birthDate)
        Period.between(parsed, LocalDate.now()).years
    }.getOrNull()
}

private fun computeBmi(heightCm: Double?, weightKg: Double?): Double? {
    if (heightCm == null || weightKg == null || heightCm <= 0.0) return null
    val heightMeters = heightCm / 100.0
    val bmi = weightKg / (heightMeters * heightMeters)
    return if (bmi.isFinite()) {
        String.format(Locale.US, "%.1f", bmi).toDouble()
    } else {
        null
    }
}

private fun formatMetric(value: Double, suffix: String): String {
    val display = if (value % 1.0 == 0.0) {
        value.toInt().toString()
    } else {
        String.format(Locale.US, "%.1f", value)
    }
    return "$display $suffix"
}

private fun formatDate(value: String?): String {
    if (value.isNullOrBlank()) return "—"
    return runCatching {
        LocalDate.parse(value).format(DateTimeFormatter.ofPattern("d 'de' MMMM, yyyy", Locale.getDefault()))
    }.getOrElse { value }
}

@Composable
private fun genderLabel(value: String?): String {
    return when (value?.lowercase()) {
        "male" -> stringResource(R.string.gender_male)
        "female" -> stringResource(R.string.gender_female)
        "other" -> stringResource(R.string.gender_other)
        "prefer_not_to_say" -> stringResource(R.string.gender_prefer_not_to_say)
        null, "" -> "—"
        else -> value.replaceFirstChar { it.uppercase() }
    }
}

@Composable
private fun SecurityZoneSection(
    onDeleteRequest: () -> Unit,
) {
    SectionCard(
        title = stringResource(R.string.profile_security_zone_title),
        subtitle = stringResource(R.string.profile_security_zone_subtitle),
        icon = Icons.Default.Person,
    ) {
        OutlinedButton(
            onClick = onDeleteRequest,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(14.dp),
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
