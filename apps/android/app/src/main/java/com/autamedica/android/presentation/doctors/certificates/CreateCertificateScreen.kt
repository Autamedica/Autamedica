package com.autamedica.android.presentation.doctors.certificates

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.ClinicalJurisdictionResolution
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.resolveClinicalJurisdictionState
import com.autamedica.android.presentation.doctors.common.DoctorEmissionDomain
import com.autamedica.android.presentation.doctors.common.DoctorEmissionPrimaryButton
import com.autamedica.android.presentation.doctors.common.DoctorEmissionTopBar
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.doctors.components.EventualPatientDniSelectorCard
import com.autamedica.android.presentation.doctors.components.MemedPrescriberWebView
import com.autamedica.android.presentation.doctors.components.ShareDocumentToPatientButton
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.*
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private val COMMON_CERT_DIAGNOSES_RES = listOf(
    R.string.cert_diag_gastroenteritis,
    R.string.cert_diag_respiratory,
    R.string.cert_diag_lumbalgia,
    R.string.cert_diag_bronchitis,
    R.string.cert_diag_headache,
    R.string.cert_diag_physical_aptitude,
    R.string.cert_diag_trauma,
    R.string.cert_diag_pharyngitis,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateCertificateScreen(
    patientId: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: DoctorCertificatesViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val diagnosisFocusRequester = remember { FocusRequester() }
    var showRegulatoryInfoDialog by remember { mutableStateOf(false) }

    val jurisdictionState = resolveClinicalJurisdictionState(
        eligibility = uiState.doctorEligibility,
        isLoadingEligibility = uiState.isLoadingEligibility,
    )
    val isBrazil = jurisdictionState == ClinicalJurisdictionResolution.BR
    val isArgentina = jurisdictionState == ClinicalJurisdictionResolution.AR

    LaunchedEffect(patientId) {
        viewModel.initCreateCertificate(patientId)
    }

    LaunchedEffect(uiState.isDiagnosisValidationError) {
        if (uiState.isDiagnosisValidationError) {
            scrollState.animateScrollTo(scrollState.maxValue)
            runCatching { diagnosisFocusRequester.requestFocus() }
        }
    }

    Scaffold(
        modifier = modifier,
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            DoctorEmissionTopBar(
                title = stringResource(
                    if (isBrazil) R.string.cert_create_title_br else R.string.cert_create_title_ar
                ),
                backContentDescription = stringResource(R.string.clinical_ops_back),
                onBack = onBack,
                infoContentDescription = stringResource(R.string.clinical_info_action),
                onInfoClick = { showRegulatoryInfoDialog = true },
            )
        },
        bottomBar = {
            Surface(
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.Border,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    val errorMessage = uiState.createErrorRes?.let { resId ->
                        if (uiState.createErrorArg != null) stringResource(resId, uiState.createErrorArg!!)
                        else stringResource(resId)
                    } ?: uiState.createError

                    errorMessage?.let { err ->
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.DangerTint,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.DangerBorder,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .semantics { liveRegion = LiveRegionMode.Assertive }
                        ) {
                            Row(
                                modifier = Modifier.padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    Icons.Default.Warning,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.DangerVivid,
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    text = err,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AutamedicaTokens.Colors.DangerText,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }

                    val canIssue = com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
                        .canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)

                    when (jurisdictionState) {
                        ClinicalJurisdictionResolution.BR -> {
                            DoctorEmissionPrimaryButton(
                                text = stringResource(
                                    if (uiState.isOpeningMemed) {
                                        R.string.cert_create_memed_opening
                                    } else {
                                        R.string.cert_create_memed_icp_btn
                                    },
                                ),
                                domain = DoctorEmissionDomain.CERTIFICATE,
                                enabled = !uiState.isOpeningMemed && canIssue,
                                isLoading = uiState.isOpeningMemed,
                                leadingIcon = Icons.Outlined.HealthAndSafety,
                                onClick = { viewModel.openMemedForBrazilCertificate() },
                            )
                        }
                        ClinicalJurisdictionResolution.AR -> {
                            DoctorEmissionPrimaryButton(
                                text = stringResource(
                                    if (uiState.isSubmitting) {
                                        R.string.cert_create_submitting
                                    } else {
                                        R.string.cert_create_submit_ar
                                    },
                                ),
                                domain = DoctorEmissionDomain.CERTIFICATE,
                                enabled = !uiState.isSubmitting && canIssue,
                                isLoading = uiState.isSubmitting,
                                leadingIcon = Icons.Outlined.HealthAndSafety,
                                onClick = { viewModel.onSubmitCertificate() },
                            )
                        }
                        ClinicalJurisdictionResolution.LOADING -> {
                            DoctorEmissionPrimaryButton(
                                text = stringResource(R.string.doctor_eligibility_verifying_title),
                                domain = DoctorEmissionDomain.CERTIFICATE,
                                enabled = false,
                                isLoading = true,
                                onClick = {},
                            )
                        }
                        ClinicalJurisdictionResolution.UNRESOLVED -> {
                            DoctorEmissionPrimaryButton(
                                text = stringResource(R.string.doctor_eligibility_retry_action),
                                domain = DoctorEmissionDomain.CERTIFICATE,
                                enabled = true,
                                isLoading = false,
                                onClick = { viewModel.loadEligibility() },
                            )
                        }
                    }
                }
            }
        }
    ) { paddingValues ->
        val resolvedDniError = uiState.dniLookupErrorResId?.let { stringResource(it) } ?: uiState.dniLookupError
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize()
                .verticalScroll(scrollState)
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
        ) {
            // 1. Regulatory Verification Status Banner (fail-closed: only visible when loading or ineligible)
            if (uiState.isLoadingEligibility || uiState.doctorEligibility == null || uiState.doctorEligibility?.isEligible != true) {
                DoctorRegulatoryBanner(
                    eligibility = uiState.doctorEligibility,
                    isLoadingEligibility = uiState.isLoadingEligibility,
                    onRetryEligibility = { viewModel.loadEligibility() },
                )
            }

            // 2. Patient Selector Card (Remote cursor-paginated search + DNI/CPF eventual lookup)
            EventualPatientDniSelectorCard(
                selectedPatient = uiState.selectedPatient,
                selectorState = uiState.patientSelector,
                isLoadingPatients = uiState.isLoadingPatients,
                searchQuery = uiState.patientSelector.searchQuery,
                onSearchQueryChange = viewModel::onPatientSelectorQueryChange,
                expanded = uiState.patientSelector.isSheetOpen,
                onExpandedChange = viewModel::onPatientSelectorExpandedChange,
                onSelectPatient = viewModel::onSelectPatient,
                isRegisteringDni = uiState.isRegisteringDni,
                dniLookupError = resolvedDniError,
                needsManualName = uiState.needsManualName,
                onLookupByDni = { dni, gender, contact, manualName ->
                    viewModel.registerEventualPatientByDni(dni, gender, contact, manualName)
                },
                onLoadMore = viewModel::onLoadMoreEligiblePatients,
                onRetrySearch = viewModel::onRetryEligiblePatients,
                isBrazil = isBrazil,
            )

            if (isBrazil) {
                Card(
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.4f),
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            VividFunctionIconBadge(
                                icon = Icons.Outlined.HealthAndSafety,
                                containerColor = AutamedicaTokens.Colors.CertificateVivid,
                                size = 34.dp,
                                iconSize = 18.dp,
                                cornerRadius = AutamedicaTokens.Radius.Sm,
                            )
                            Text(
                                text = stringResource(R.string.cert_create_br_icp_card_title),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                        Text(
                            text = stringResource(R.string.cert_create_br_icp_card_body),
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            } else if (isArgentina) {
                // 3. Certificate Type Selector
                CertificateTypeSelectorSection(
                    selectedType = uiState.certificateType,
                    onSelectType = { viewModel.onSelectType(it) }
                )

                // 4. Days of Rest & Period (if applicable)
                DaysOfRestSection(
                    daysOfRest = uiState.daysOfRest,
                    restHours = uiState.restHours,
                    restPeriodUnit = uiState.restPeriodUnit,
                    startDate = uiState.startDate,
                    endDate = uiState.endDate,
                    onRestPeriodUnitChange = { viewModel.onRestPeriodUnitChange(it) },
                    onDaysChange = { viewModel.onDaysOfRestChange(it) },
                    onHoursChange = { viewModel.onRestHoursChange(it) },
                    onStartDateChange = { viewModel.onStartDateChange(it) }
                )

                // 5. Clinical Diagnosis & Secreto Médico Toggle
                DiagnosisAndPrivacySection(
                    diagnosis = uiState.diagnosis,
                    cid10Code = uiState.diagnosisCode.orEmpty(),
                    showCid10Field = false,
                    hideDiagnosis = uiState.hideDiagnosis,
                    isDiagnosisError = uiState.isDiagnosisValidationError,
                    diagnosisFocusRequester = diagnosisFocusRequester,
                    onDiagnosisChange = { viewModel.onDiagnosisChange(it) },
                    onCid10CodeChange = { viewModel.onDiagnosisCodeChange(it) },
                    onToggleHide = { viewModel.onToggleHideDiagnosis(it) }
                )

                // 6. Clinical Observations
                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
                    ) {
                        Text(
                            text = stringResource(R.string.cert_obs_section_title),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary
                        )
                        OutlinedTextField(
                            value = uiState.observations,
                            onValueChange = { viewModel.onObservationsChange(it) },
                            placeholder = { Text(stringResource(R.string.cert_obs_placeholder)) },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 2,
                            maxLines = 4,
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                                focusedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                                unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                                focusedLabelColor = AutamedicaTokens.Colors.CertificateText,
                                unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                                unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                            )
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    if (showRegulatoryInfoDialog) {
        val headerJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
            countryCode = uiState.doctorEligibility?.countryCode,
            doctorLicense = uiState.doctorEligibility?.doctorLicense,
        )
        AlertDialog(
            onDismissRequest = { showRegulatoryInfoDialog = false },
            title = {
                Text(
                    text = stringResource(
                        if (isBrazil) R.string.cert_create_title_br else R.string.cert_create_title_ar,
                    ),
                    fontWeight = FontWeight.Bold,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = stringResource(
                            if (isBrazil) R.string.cert_create_legal_br else R.string.cert_create_legal_ar,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    uiState.doctorEligibility?.doctorLicense?.let { license ->
                        Text(
                            text = stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .certificateLicenseActiveRes(headerJurisdiction),
                                license,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.CertificateText,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = { showRegulatoryInfoDialog = false },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.rx_regulatory_info_close),
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.CertificateText,
                    )
                }
            },
        )
    }

    // Success Dialog
    uiState.createdCertificate?.let { created ->
        AlertDialog(
            onDismissRequest = {
                viewModel.clearCreatedCertificate()
                onBack()
            },
            icon = {
                Icon(
                    imageVector = Icons.Outlined.CheckCircle,
                    contentDescription = null,
                    tint = AuSuccessText,
                    modifier = Modifier.size(48.dp)
                )
            },
            title = {
                Text(
                    text = stringResource(
                        if (created.isActive) R.string.cert_success_dialog_title_signed
                        else R.string.cert_success_dialog_title
                    ),
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                )
            },
            text = {
                Column(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = stringResource(
                            if (created.isActive) R.string.cert_success_dialog_body_signed
                            else R.string.cert_success_dialog_body
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary
                    )

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = AuSurfaceHover,
                        border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.3f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(
                                text = stringResource(
                                    if (created.isActive) R.string.cert_success_cuir_header_signed
                                    else R.string.cert_success_cuir_header
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = created.cuir,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = PrimaryDark
                            )
                            TextButton(
                                onClick = {
                                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", created.cuir))
                                    Toast.makeText(context, context.getString(R.string.cert_toast_cuir_copied), Toast.LENGTH_SHORT).show()
                                },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp), tint = PrimaryDark)
                                    Text(
                                        text = stringResource(R.string.clinical_ops_copy),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = PrimaryDark,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                    }

                    if (created.isActive) {
                        ShareDocumentToPatientButton(
                            patient = uiState.selectedPatient,
                            documentTitle = stringResource(R.string.cert_share_doc_title),
                            cuir = created.cuir,
                            context = context,
                        )
                    }

                    // QR Preview (only when non-empty verification content exists)
                    if (created.effectiveQrContent.isNotBlank()) {
                        QrCodeView(
                            content = created.effectiveQrContent,
                            modifier = Modifier.size(140.dp),
                            contentDescription = stringResource(R.string.cert_qr_validation_content_desc),
                        )
                    }

                    Text(
                        text = stringResource(
                            if (created.isActive) R.string.cert_success_dialog_footer_signed
                            else R.string.cert_success_dialog_footer
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.clearCreatedCertificate()
                        onBack()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = 48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = PrimaryDark, contentColor = Color.White)
                ) {
                    Text(
                        stringResource(
                            if (created.isActive) R.string.cert_success_back_signed
                            else R.string.cert_success_back_to_certificates
                        )
                    )
                }
            }
        )
    }

    uiState.memedSession?.let { memedSession ->
        MemedPrescriberWebView(
            exchangeUrl = memedSession.exchangeUrl,
            onRetryHandoff = viewModel::retryMemedHandoff,
            onClose = { viewModel.onMemedClosed() },
        )
    }
}

@Composable
private fun DoctorRegulatoryBanner(
    eligibility: DoctorEligibility?,
    isLoadingEligibility: Boolean = false,
    onRetryEligibility: (() -> Unit)? = null,
) {
    if (isLoadingEligibility) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = PrimaryContainer,
            border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.35f)),
            modifier = Modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Polite },
        ) {
            Row(
                modifier = Modifier.padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    color = PrimaryDark,
                    strokeWidth = 2.dp,
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_eligibility_verifying_title),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = PrimaryDark,
                    )
                    Text(
                        text = stringResource(R.string.doctor_eligibility_verifying_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                }
            }
        }
        return
    }

    if (eligibility == null) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = ErrorContainer,
            border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.35f)),
            modifier = Modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Assertive },
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Warning,
                        contentDescription = null,
                        tint = AuDangerText,
                        modifier = Modifier.size(20.dp),
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.doctor_eligibility_unresolved_title),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = AuDangerText,
                        )
                        Text(
                            text = stringResource(R.string.doctor_eligibility_unresolved_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                }
                if (onRetryEligibility != null) {
                    OutlinedButton(
                        onClick = onRetryEligibility,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 48.dp),
                        border = BorderStroke(1.dp, AuDangerText),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = AuDangerText),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_eligibility_retry_action),
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
        return
    }

    val isEligible = eligibility.isEligible
    val license = eligibility.doctorLicense ?: stringResource(R.string.cert_reg_registered)
    val jurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
        countryCode = eligibility.countryCode,
        doctorLicense = eligibility.doctorLicense,
    )

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (isEligible) SuccessContainer else ErrorContainer,
        border = BorderStroke(1.dp, if (isEligible) AuSuccessText.copy(alpha = 0.35f) else AuDangerText.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Icon(
                imageVector = if (isEligible) Icons.Outlined.HealthAndSafety else Icons.Default.Warning,
                contentDescription = null,
                tint = if (isEligible) AuSuccessText else AuDangerText,
                modifier = Modifier.size(20.dp)
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isEligible) {
                        stringResource(R.string.cert_reg_active_title)
                    } else {
                        stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .certificatePendingTitleRes(jurisdiction)
                        )
                    },
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = if (isEligible) AuSuccessText else AuDangerText,
                )
                Text(
                    text = if (isEligible) {
                        stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .certificateLicenseActiveRes(jurisdiction),
                            license,
                        )
                    } else {
                        eligibility.reasonResId?.let { stringResource(it) }
                            ?: eligibility.reason
                            ?: stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .certificateLicenseRequiredRes(jurisdiction)
                            )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CertificateTypeSelectorSection(
    selectedType: CertificateType,
    onSelectType: (CertificateType) -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
            ) {
                VividFunctionIconBadge(
                    icon = Icons.Outlined.Description,
                    containerColor = AutamedicaTokens.Colors.CertificateVivid,
                    size = 32.dp,
                    iconSize = 18.dp,
                    cornerRadius = AutamedicaTokens.Radius.Sm,
                )
                Text(
                    text = stringResource(R.string.cert_type_section_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary
                )
            }

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                CertificateType.entries.forEach { type ->
                    val isSelected = selectedType == type
                    FilterChip(
                        selected = isSelected,
                        onClick = { onSelectType(type) },
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 48.dp)
                            .semantics {
                                // Expose clear radio-button semantics without breaking Material3 FilterChip state
                            },
                        label = {
                            Text(
                                getCertificateTypeDisplayName(type),
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                            )
                        },
                        leadingIcon = if (isSelected) {
                            { Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp)) }
                        } else null,
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = AutamedicaTokens.Colors.Background,
                            labelColor = AutamedicaTokens.Colors.TextPrimary,
                            selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                            selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                            selectedLeadingIconColor = AutamedicaTokens.Colors.TextPrimary,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = isSelected,
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            borderWidth = AutamedicaTokens.Sizing.BorderHairline,
                            selectedBorderWidth = AutamedicaTokens.Sizing.BorderInteractive,
                        ),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DaysOfRestSection(
    daysOfRest: Int,
    restHours: Int,
    restPeriodUnit: String,
    startDate: String,
    endDate: String?,
    onRestPeriodUnitChange: (String) -> Unit,
    onDaysChange: (Int) -> Unit,
    onHoursChange: (Int) -> Unit,
    onStartDateChange: (String) -> Unit,
) {
    val presetDays = listOf(1, 2, 3, 5, 7, 14, 30)
    val presetHours = listOf(1, 2, 4, 6, 8, 12, 24)
    val todayDate = remember { LocalDate.now() }
    val yesterdayDate = remember(todayDate) { todayDate.minusDays(1) }
    val todayStr = remember(todayDate) { todayDate.format(DateTimeFormatter.ISO_LOCAL_DATE) }
    val yesterdayStr = remember(yesterdayDate) { yesterdayDate.format(DateTimeFormatter.ISO_LOCAL_DATE) }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = stringResource(R.string.cert_rest_section_title),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                if (restPeriodUnit == "days" && daysOfRest > 0 && endDate != null) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.Colors.CertificateTint,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.4f),
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.cert_return_badge, endDate),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.CertificateText,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Xs,
                                vertical = 4.dp,
                            ),
                        )
                    }
                }
            }

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                FilterChip(
                    selected = restPeriodUnit == "days",
                    onClick = { onRestPeriodUnitChange("days") },
                    modifier = Modifier.minimumInteractiveComponentSize().heightIn(min = 48.dp),
                    label = {
                        Text(
                            stringResource(R.string.cert_rest_unit_days),
                            fontWeight = if (restPeriodUnit == "days") FontWeight.Bold else FontWeight.Medium,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = AutamedicaTokens.Colors.Background,
                        labelColor = AutamedicaTokens.Colors.TextPrimary,
                        selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                        selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = restPeriodUnit == "days",
                        borderColor = AutamedicaTokens.Colors.Border,
                        selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                    ),
                )
                FilterChip(
                    selected = restPeriodUnit == "hours",
                    onClick = { onRestPeriodUnitChange("hours") },
                    modifier = Modifier.minimumInteractiveComponentSize().heightIn(min = 48.dp),
                    label = {
                        Text(
                            stringResource(R.string.cert_rest_unit_hours),
                            fontWeight = if (restPeriodUnit == "hours") FontWeight.Bold else FontWeight.Medium,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = AutamedicaTokens.Colors.Background,
                        labelColor = AutamedicaTokens.Colors.TextPrimary,
                        selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                        selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = restPeriodUnit == "hours",
                        borderColor = AutamedicaTokens.Colors.Border,
                        selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                    ),
                )
                FilterChip(
                    selected = restPeriodUnit == "none",
                    onClick = { onRestPeriodUnitChange("none") },
                    modifier = Modifier.minimumInteractiveComponentSize().heightIn(min = 48.dp),
                    label = {
                        Text(
                            stringResource(R.string.cert_rest_unit_none),
                            fontWeight = if (restPeriodUnit == "none") FontWeight.Bold else FontWeight.Medium,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = AutamedicaTokens.Colors.Background,
                        labelColor = AutamedicaTokens.Colors.TextPrimary,
                        selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                        selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = restPeriodUnit == "none",
                        borderColor = AutamedicaTokens.Colors.Border,
                        selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                    ),
                )
            }

            when (restPeriodUnit) {
                "days" -> FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    presetDays.forEach { days ->
                        val chipText = when (days) {
                            1 -> stringResource(R.string.cert_rest_24h)
                            2 -> stringResource(R.string.cert_rest_48h)
                            else -> stringResource(R.string.cert_rest_days_format, days)
                        }
                        val isDaySelected = daysOfRest == days
                        FilterChip(
                            selected = isDaySelected,
                            onClick = { onDaysChange(days) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            label = {
                                Text(
                                    chipText,
                                    fontWeight = if (isDaySelected) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                containerColor = AutamedicaTokens.Colors.Background,
                                labelColor = AutamedicaTokens.Colors.TextPrimary,
                                selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                                selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = isDaySelected,
                                borderColor = AutamedicaTokens.Colors.Border,
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                    }
                }
                "hours" -> FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    presetHours.forEach { hours ->
                        val isHourSelected = restHours == hours
                        FilterChip(
                            selected = isHourSelected,
                            onClick = { onHoursChange(hours) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            label = {
                                Text(
                                    stringResource(R.string.cert_rest_hours_format, hours),
                                    fontWeight = if (isHourSelected) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                containerColor = AutamedicaTokens.Colors.Background,
                                labelColor = AutamedicaTokens.Colors.TextPrimary,
                                selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                                selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = isHourSelected,
                                borderColor = AutamedicaTokens.Colors.Border,
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                    }
                }
            }

            if (restPeriodUnit == "days" || restPeriodUnit == "hours") {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Text(
                        text = stringResource(R.string.cert_start_section_title),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = startDate == todayStr,
                            onClick = { onStartDateChange(todayStr) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            label = {
                                Text(
                                    stringResource(R.string.cert_start_today),
                                    fontWeight = if (startDate == todayStr) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                containerColor = AutamedicaTokens.Colors.Background,
                                labelColor = AutamedicaTokens.Colors.TextPrimary,
                                selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                                selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = startDate == todayStr,
                                borderColor = AutamedicaTokens.Colors.Border,
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                        FilterChip(
                            selected = startDate == yesterdayStr,
                            onClick = { onStartDateChange(yesterdayStr) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            label = {
                                Text(
                                    stringResource(R.string.cert_start_yesterday),
                                    fontWeight = if (startDate == yesterdayStr) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                containerColor = AutamedicaTokens.Colors.Background,
                                labelColor = AutamedicaTokens.Colors.TextPrimary,
                                selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                                selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = startDate == yesterdayStr,
                                borderColor = AutamedicaTokens.Colors.Border,
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                    }
                }
            }

            Surface(
                shape = AutamedicaTokens.Shapes.Tag,
                color = AutamedicaTokens.Colors.SurfaceMuted,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    if (restPeriodUnit == "days" || restPeriodUnit == "hours") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                stringResource(R.string.cert_rest_start_date_label),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.TextSecondary
                            )
                            Text(
                                startDate,
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.TextPrimary
                            )
                        }
                    }
                    when (restPeriodUnit) {
                        "days" -> if (daysOfRest > 0 && endDate != null) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    stringResource(R.string.cert_rest_end_date_label),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AutamedicaTokens.Colors.TextSecondary
                                )
                                Text(
                                    endDate,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.CertificateText
                                )
                            }
                        }
                        "hours" -> Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                stringResource(R.string.cert_rest_unit_hours),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.TextSecondary
                            )
                            Text(
                                stringResource(R.string.cert_rest_hours_format, restHours),
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.CertificateText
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
private fun DiagnosisAndPrivacySection(
    diagnosis: String,
    cid10Code: String,
    showCid10Field: Boolean,
    hideDiagnosis: Boolean,
    isDiagnosisError: Boolean = false,
    diagnosisFocusRequester: FocusRequester = remember { FocusRequester() },
    onDiagnosisChange: (String) -> Unit,
    onCid10CodeChange: (String) -> Unit,
    onToggleHide: (Boolean) -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
        ) {
            Text(
                text = stringResource(R.string.cert_diag_section_title),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary
            )

            // Common diagnoses chips
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                COMMON_CERT_DIAGNOSES_RES.take(4).forEach { resId ->
                    val diagText = stringResource(resId)
                    val isSelected = diagnosis == diagText
                    FilterChip(
                        selected = isSelected,
                        onClick = { onDiagnosisChange(diagText) },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                        label = {
                            Text(
                                diagText,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = AutamedicaTokens.Colors.Background,
                            labelColor = AutamedicaTokens.Colors.TextPrimary,
                            selectedContainerColor = AutamedicaTokens.Colors.CertificateBright,
                            selectedLabelColor = AutamedicaTokens.Colors.TextPrimary,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = isSelected,
                            borderColor = AutamedicaTokens.Colors.Border,
                            selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                        ),
                    )
                }
            }

            OutlinedTextField(
                value = diagnosis,
                onValueChange = onDiagnosisChange,
                placeholder = { Text(stringResource(R.string.cert_diag_placeholder)) },
                isError = isDiagnosisError,
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(diagnosisFocusRequester),
                minLines = 2,
                maxLines = 4,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = AutamedicaTokens.Colors.Surface,
                    unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                    focusedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                    unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
                    unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                )
            )

            if (showCid10Field) {
                OutlinedTextField(
                    value = cid10Code,
                    onValueChange = onCid10CodeChange,
                    label = { Text(stringResource(R.string.cert_cid10_optional_label)) },
                    placeholder = { Text(stringResource(R.string.cert_cid10_optional_placeholder)) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    maxLines = 1,
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = AutamedicaTokens.Colors.Surface,
                        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                        focusedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                        focusedLabelColor = AutamedicaTokens.Colors.CertificateText,
                        unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                        unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                    )
                )
            }

            // Secreto Médico Switch Card (compact single-line toggle)
            Surface(
                shape = AutamedicaTokens.Shapes.Tag,
                color = if (hideDiagnosis) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.SurfaceMuted,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    if (hideDiagnosis) {
                        AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.45f)
                    } else {
                        AutamedicaTokens.Colors.Border
                    },
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .selectable(
                        selected = hideDiagnosis,
                        role = Role.Switch,
                        onClick = { onToggleHide(!hideDiagnosis) },
                    )
                    .minimumInteractiveComponentSize(),
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Lock,
                        contentDescription = null,
                        tint = if (hideDiagnosis) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = stringResource(R.string.cert_privacy_hide_diagnosis_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Switch(
                        checked = hideDiagnosis,
                        onCheckedChange = null,
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = Color.White,
                            checkedTrackColor = AutamedicaTokens.Colors.CertificateVivid,
                        )
                    )
                }
            }
        }
    }
}
