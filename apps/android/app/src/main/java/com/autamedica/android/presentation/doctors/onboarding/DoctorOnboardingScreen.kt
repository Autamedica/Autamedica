package com.autamedica.android.presentation.doctors.onboarding

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.data.repository.BRAZIL_UFS
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.common.DoctorLocale
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorOnboardingScreen(
    onBack: () -> Unit,
    onOnboardingSubmitted: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: DoctorOnboardingViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    DoctorLocale(uiState.careCountry) {
        val failure = uiState.loadError
        if (failure != null) {
            DoctorAccessScreen(DoctorAccess.error(failure), viewModel::loadInitialData, onBack)
        } else {
            DoctorOnboardingForm(uiState, viewModel, onBack, onOnboardingSubmitted, modifier)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DoctorOnboardingForm(
    uiState: DoctorOnboardingUiState,
    viewModel: DoctorOnboardingViewModel,
    onBack: () -> Unit,
    onOnboardingSubmitted: () -> Unit,
    modifier: Modifier,
) {
    var ufDropdownExpanded by remember { mutableStateOf(false) }

    val textFieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = AutamedicaTokens.Colors.TextPrimary,
        unfocusedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
        focusedLabelColor = AutamedicaTokens.Colors.TextPrimary,
        unfocusedLabelColor = AutamedicaTokens.Colors.TextMuted,
        focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        focusedContainerColor = AutamedicaTokens.Colors.Surface,
        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = stringResource(R.string.doctor_onboarding_title),
                            style = MaterialTheme.typography.titleLarge,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = stringResource(R.string.doctor_onboarding_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = stringResource(R.string.doctor_onboarding_back),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = AutamedicaTokens.Colors.Background),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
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
                    CircularProgressIndicator(color = AutamedicaTokens.Colors.BrandCyan)
                }
            }

            uiState.submittedSuccess -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                        .padding(AutamedicaTokens.Spacing.Lg),
                    contentAlignment = Alignment.Center,
                ) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                        ) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Dialog,
                                color = AutamedicaTokens.Colors.SuccessSurface,
                                modifier = Modifier.size(64.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.CheckCircle,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.Success,
                                        modifier = Modifier.size(36.dp),
                                    )
                                }
                            }
                            Text(
                                text = stringResource(R.string.doctor_onboarding_success_title),
                                style = MaterialTheme.typography.titleLarge,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.Bold,
                                textAlign = TextAlign.Center,
                            )
                            Text(
                                text = stringResource(R.string.doctor_onboarding_success_body),
                                style = MaterialTheme.typography.bodyMedium,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Button(
                                onClick = onOnboardingSubmitted,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.BrandCyan,
                                    contentColor = AutamedicaTokens.Colors.OnBrandCyan,
                                ),
                                shape = AutamedicaTokens.Shapes.Pill,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(50.dp),
                            ) {
                                Text(
                                    text = stringResource(R.string.doctor_onboarding_success_cta),
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }

            else -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                ) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.VerifiedUser,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.size(22.dp),
                            )
                            Text(
                                text = stringResource(R.string.doctor_onboarding_review_notice),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }

                    // Country selection
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_onboarding_country_label),
                                style = MaterialTheme.typography.titleSmall,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                                FilterChip(
                                    selected = uiState.careCountry == "AR",
                                    onClick = { viewModel.onCountryChange("AR") },
                                    label = { Text(stringResource(R.string.doctor_onboarding_country_ar)) },
                                    enabled = !uiState.isSubmitting,
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                                        selectedLabelColor = AutamedicaTokens.Colors.RxText,
                                    ),
                                )
                                FilterChip(
                                    selected = uiState.careCountry == "BR",
                                    onClick = { viewModel.onCountryChange("BR") },
                                    label = { Text(stringResource(R.string.doctor_onboarding_country_br)) },
                                    enabled = !uiState.isSubmitting,
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                                        selectedLabelColor = AutamedicaTokens.Colors.RxText,
                                    ),
                                )
                            }
                        }
                    }

                    // Personal data
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_onboarding_personal_section),
                                style = MaterialTheme.typography.titleSmall,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.SemiBold,
                            )
                            OutlinedTextField(
                                value = uiState.firstName,
                                onValueChange = viewModel::onFirstNameChange,
                                label = { Text(stringResource(R.string.doctor_onboarding_first_name)) },
                                singleLine = true,
                                enabled = !uiState.isSubmitting,
                                shape = AutamedicaTokens.Shapes.Card,
                                colors = textFieldColors,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = uiState.lastName,
                                onValueChange = viewModel::onLastNameChange,
                                label = { Text(stringResource(R.string.doctor_onboarding_last_name)) },
                                singleLine = true,
                                enabled = !uiState.isSubmitting,
                                shape = AutamedicaTokens.Shapes.Card,
                                colors = textFieldColors,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = uiState.phone,
                                onValueChange = viewModel::onPhoneChange,
                                label = { Text(stringResource(R.string.doctor_onboarding_phone)) },
                                singleLine = true,
                                enabled = !uiState.isSubmitting,
                                shape = AutamedicaTokens.Shapes.Card,
                                colors = textFieldColors,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    // Professional credentials
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_onboarding_credentials_section),
                                style = MaterialTheme.typography.titleSmall,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.SemiBold,
                            )

                            if (uiState.careCountry == "AR") {
                                Text(
                                    text = stringResource(R.string.doctor_onboarding_license_type_label),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                                    FilterChip(
                                        selected = uiState.licenseType == "MN",
                                        onClick = { viewModel.onLicenseTypeChange("MN") },
                                        label = { Text(stringResource(R.string.doctor_onboarding_license_mn)) },
                                        enabled = !uiState.isSubmitting,
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                                            selectedLabelColor = AutamedicaTokens.Colors.RxText,
                                        ),
                                    )
                                    FilterChip(
                                        selected = uiState.licenseType == "MP",
                                        onClick = { viewModel.onLicenseTypeChange("MP") },
                                        label = { Text(stringResource(R.string.doctor_onboarding_license_mp)) },
                                        enabled = !uiState.isSubmitting,
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                                            selectedLabelColor = AutamedicaTokens.Colors.RxText,
                                        ),
                                    )
                                }

                                OutlinedTextField(
                                    value = uiState.licenseNumber,
                                    onValueChange = viewModel::onLicenseNumberChange,
                                    label = { Text(stringResource(R.string.doctor_onboarding_license_number_ar)) },
                                    singleLine = true,
                                    enabled = !uiState.isSubmitting,
                                    shape = AutamedicaTokens.Shapes.Card,
                                    colors = textFieldColors,
                                    modifier = Modifier.fillMaxWidth(),
                                )

                                OutlinedTextField(
                                    value = uiState.enrollmentJurisdiction,
                                    onValueChange = viewModel::onJurisdictionChange,
                                    label = { Text(stringResource(R.string.doctor_onboarding_jurisdiction)) },
                                    singleLine = true,
                                    enabled = !uiState.isSubmitting,
                                    shape = AutamedicaTokens.Shapes.Card,
                                    colors = textFieldColors,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            } else {
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Tag,
                                    color = AutamedicaTokens.Colors.RxSurface,
                                ) {
                                    Text(
                                        text = stringResource(R.string.doctor_onboarding_license_crm_badge),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = AutamedicaTokens.Colors.RxText,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                                    )
                                }

                                OutlinedTextField(
                                    value = uiState.licenseNumber,
                                    onValueChange = viewModel::onLicenseNumberChange,
                                    label = { Text(stringResource(R.string.doctor_onboarding_license_number_br)) },
                                    singleLine = true,
                                    enabled = !uiState.isSubmitting,
                                    shape = AutamedicaTokens.Shapes.Card,
                                    colors = textFieldColors,
                                    modifier = Modifier.fillMaxWidth(),
                                )

                                Box(modifier = Modifier.fillMaxWidth()) {
                                    OutlinedTextField(
                                        value = uiState.ufBrazil,
                                        onValueChange = {},
                                        readOnly = true,
                                        label = { Text(stringResource(R.string.doctor_onboarding_uf_label)) },
                                        trailingIcon = {
                                            Icon(
                                                imageVector = Icons.Rounded.ArrowDropDown,
                                                contentDescription = null,
                                            )
                                        },
                                        singleLine = true,
                                        enabled = !uiState.isSubmitting,
                                        shape = AutamedicaTokens.Shapes.Card,
                                        colors = textFieldColors,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable(enabled = !uiState.isSubmitting) {
                                                ufDropdownExpanded = true
                                            },
                                    )
                                    Box(
                                        modifier = Modifier
                                            .matchParentSize()
                                            .clickable(enabled = !uiState.isSubmitting) {
                                                ufDropdownExpanded = true
                                            },
                                    )
                                    DropdownMenu(
                                        expanded = ufDropdownExpanded,
                                        onDismissRequest = { ufDropdownExpanded = false },
                                        modifier = Modifier.heightIn(max = 280.dp),
                                    ) {
                                        BRAZIL_UFS.forEach { uf ->
                                            DropdownMenuItem(
                                                text = { Text(uf) },
                                                onClick = {
                                                    viewModel.onUfBrazilChange(uf)
                                                    ufDropdownExpanded = false
                                                },
                                            )
                                        }
                                    }
                                }

                                OutlinedTextField(
                                    value = uiState.cpf,
                                    onValueChange = viewModel::onCpfChange,
                                    label = { Text(stringResource(R.string.doctor_onboarding_cpf_optional)) },
                                    singleLine = true,
                                    enabled = !uiState.isSubmitting,
                                    shape = AutamedicaTokens.Shapes.Card,
                                    colors = textFieldColors,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            OutlinedTextField(
                                value = uiState.specialty,
                                onValueChange = viewModel::onSpecialtyChange,
                                label = { Text(stringResource(R.string.doctor_onboarding_specialty)) },
                                singleLine = true,
                                enabled = !uiState.isSubmitting,
                                shape = AutamedicaTokens.Shapes.Card,
                                colors = textFieldColors,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    uiState.error?.let { err ->
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.DangerSurface,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = err,
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.DangerText,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            )
                        }
                    }

                    Button(
                        onClick = viewModel::submit,
                        enabled = !uiState.isSubmitting,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.BrandCyan,
                            contentColor = AutamedicaTokens.Colors.OnBrandCyan,
                        ),
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                    ) {
                        if (uiState.isSubmitting) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = AutamedicaTokens.Colors.OnBrandCyan,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                            Text(
                                text = stringResource(R.string.doctor_onboarding_submitting),
                                fontWeight = FontWeight.SemiBold,
                            )
                        } else {
                            Text(
                                text = stringResource(R.string.doctor_onboarding_submit),
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}
