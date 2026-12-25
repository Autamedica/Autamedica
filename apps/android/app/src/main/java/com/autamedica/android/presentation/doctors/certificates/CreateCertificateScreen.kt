package com.autamedica.android.presentation.doctors.certificates

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.HealthAndSafety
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
import com.autamedica.android.domain.model.resolveClinicalJurisdictionState
import com.autamedica.android.presentation.common.StickySubmitBar
import com.autamedica.android.presentation.common.StickySubmitVariant
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.DoctorEmissionTopBar
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.doctors.components.EventualPatientDniSelectorCard
import com.autamedica.android.presentation.doctors.components.MemedPrescriberWebView
import com.autamedica.android.presentation.doctors.components.ShareDocumentToPatientButton
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.*
import com.autamedica.android.presentation.theme.AutamedicaTokens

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

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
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
    val restPeriodBringIntoViewRequester = remember { BringIntoViewRequester() }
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

    LaunchedEffect(uiState.isDurationValidationError, uiState.isStartDateValidationError, uiState.createErrorRes) {
        if ((uiState.isDurationValidationError || uiState.isStartDateValidationError) && uiState.createErrorRes != null) {
            runCatching { restPeriodBringIntoViewRequester.bringIntoView() }
        }
    }

    LaunchedEffect(uiState.isDiagnosisValidationError) {
        if (uiState.isDiagnosisValidationError) {
            scrollState.animateScrollTo(scrollState.maxValue)
            runCatching { diagnosisFocusRequester.requestFocus() }
        }
    }

    if (!ClinicalIssuanceAccessPolicy.canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)) {
        DoctorDocumentBlock(
            uiState.doctorEligibility, uiState.isLoadingEligibility, viewModel::loadEligibility, onBack,
        )
        return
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
            val errorMessage = uiState.createErrorRes?.let { resId ->
                if (uiState.createErrorArg != null) stringResource(resId, uiState.createErrorArg!!)
                else stringResource(resId)
            } ?: uiState.createError
            val canIssue = com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
                .canIssueDocuments(uiState.doctorEligibility, uiState.isLoadingEligibility)

            val ctaText: String
            val ctaEnabled: Boolean
            val ctaLoading: Boolean
            val ctaLeadingIcon = when (jurisdictionState) {
                ClinicalJurisdictionResolution.BR,
                ClinicalJurisdictionResolution.AR, -> Icons.Outlined.HealthAndSafety
                ClinicalJurisdictionResolution.LOADING,
                ClinicalJurisdictionResolution.UNRESOLVED, -> null
            }
            val onCtaClick: () -> Unit

            when (jurisdictionState) {
                ClinicalJurisdictionResolution.BR -> {
                    ctaText = stringResource(
                        if (uiState.isOpeningMemed) {
                            R.string.cert_create_memed_opening
                        } else {
                            R.string.cert_create_memed_icp_btn
                        },
                    )
                    ctaEnabled = !uiState.isOpeningMemed && canIssue
                    ctaLoading = uiState.isOpeningMemed
                    onCtaClick = { viewModel.openMemedForBrazilCertificate() }
                }
                ClinicalJurisdictionResolution.AR -> {
                    ctaText = stringResource(
                        if (uiState.isSubmitting) {
                            R.string.cert_create_submitting
                        } else {
                            R.string.cert_create_submit_ar
                        },
                    )
                    ctaEnabled = !uiState.isSubmitting && canIssue
                    ctaLoading = uiState.isSubmitting
                    onCtaClick = { viewModel.onSubmitCertificate() }
                }
                ClinicalJurisdictionResolution.LOADING -> {
                    ctaText = stringResource(R.string.doctor_eligibility_verifying_title)
                    ctaEnabled = false
                    ctaLoading = true
                    onCtaClick = {}
                }
                ClinicalJurisdictionResolution.UNRESOLVED -> {
                    ctaText = stringResource(R.string.doctor_eligibility_retry_action)
                    ctaEnabled = true
                    ctaLoading = false
                    onCtaClick = { viewModel.loadEligibility() }
                }
            }

            StickySubmitBar(
                ctaText = ctaText,
                onCtaClick = onCtaClick,
                variant = StickySubmitVariant.ATESTADO,
                enabled = ctaEnabled,
                isLoading = ctaLoading,
                leadingIcon = ctaLeadingIcon,
                contentModifier = Modifier
                    .navigationBarsPadding()
                    .imePadding(),
                headerContent = errorMessage?.let { err ->
                    {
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
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
                            ) {
                                Icon(
                                    Icons.Rounded.Warning,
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
                },
            )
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
                val durationErrorMessage = uiState.durationErrorRes?.let { stringResource(it) } ?: uiState.durationError
                val startDateErrorMessage = uiState.startDateErrorRes?.let { stringResource(it) } ?: uiState.startDateError
                DaysOfRestSection(
                    daysOfRest = uiState.daysOfRest,
                    restHours = uiState.restHours,
                    restPeriodUnit = uiState.restPeriodUnit,
                    startDate = uiState.startDate,
                    todayStr = uiState.todayDate,
                    yesterdayStr = uiState.yesterdayDate,
                    returnDate = uiState.returnDate,
                    isDurationError = uiState.isDurationValidationError,
                    durationErrorMessage = durationErrorMessage,
                    isStartDateError = uiState.isStartDateValidationError,
                    startDateErrorMessage = startDateErrorMessage,
                    onRestPeriodUnitChange = { viewModel.onRestPeriodUnitChange(it) },
                    onDaysChange = { viewModel.onDaysOfRestChange(it) },
                    onHoursChange = { viewModel.onRestHoursChange(it) },
                    onStartDateChange = { viewModel.onStartDateChange(it) },
                    modifier = Modifier.bringIntoViewRequester(restPeriodBringIntoViewRequester),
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

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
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
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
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
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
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
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = AuSurfaceHover,
                        border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.3f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)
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
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                                    Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp), tint = PrimaryDark)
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
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
                            { Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp)) }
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
    todayStr: String,
    yesterdayStr: String,
    returnDate: String?,
    isDurationError: Boolean,
    durationErrorMessage: String?,
    isStartDateError: Boolean,
    startDateErrorMessage: String?,
    onRestPeriodUnitChange: (String) -> Unit,
    onDaysChange: (Int) -> Unit,
    onHoursChange: (Int) -> Unit,
    onStartDateChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val presetDays = listOf(1, 2, 3, 5, 7, 14, 30)
    val presetHours = listOf(1, 2, 4, 6, 8, 12, 24)
    val hasSectionError = isDurationError || isStartDateError

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (hasSectionError) {
                AutamedicaTokens.Sizing.BorderInteractive
            } else {
                AutamedicaTokens.Sizing.BorderHairline
            },
            color = if (hasSectionError) {
                AutamedicaTokens.Colors.DangerVivid
            } else {
                AutamedicaTokens.Colors.Border
            },
        ),
        modifier = modifier.fillMaxWidth()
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
                if (restPeriodUnit == "days" && daysOfRest > 0 && returnDate != null) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.Colors.CertificateTint,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.4f),
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.cert_return_badge, returnDate),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.CertificateText,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Xs,
                                vertical = AutamedicaTokens.Spacing.Xxs,
                            ),
                        )
                    }
                }
            }

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
                                borderColor = if (isDurationError) {
                                    AutamedicaTokens.Colors.DangerBorder
                                } else {
                                    AutamedicaTokens.Colors.Border
                                },
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                    }
                }
                "hours" -> FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
                                borderColor = if (isDurationError) {
                                    AutamedicaTokens.Colors.DangerBorder
                                } else {
                                    AutamedicaTokens.Colors.Border
                                },
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                    }
                }
            }

            if (isDurationError && !durationErrorMessage.isNullOrBlank()) {
                InlineRestFieldError(message = durationErrorMessage)
            }

            if (restPeriodUnit == "days" || restPeriodUnit == "hours") {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Text(
                        text = stringResource(R.string.cert_start_section_title),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = if (isStartDateError) {
                            AutamedicaTokens.Colors.DangerText
                        } else {
                            AutamedicaTokens.Colors.TextSecondary
                        },
                    )
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
                                borderColor = if (isStartDateError) {
                                    AutamedicaTokens.Colors.DangerBorder
                                } else {
                                    AutamedicaTokens.Colors.Border
                                },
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
                                borderColor = if (isStartDateError) {
                                    AutamedicaTokens.Colors.DangerBorder
                                } else {
                                    AutamedicaTokens.Colors.Border
                                },
                                selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                            ),
                        )
                    }
                    if (isStartDateError && !startDateErrorMessage.isNullOrBlank()) {
                        InlineRestFieldError(message = startDateErrorMessage)
                    }
                }
            }

            if (restPeriodUnit == "days" || restPeriodUnit == "hours") {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = if (hasSectionError) {
                        AutamedicaTokens.Colors.DangerTint
                    } else {
                        AutamedicaTokens.Colors.SurfaceMuted
                    },
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        if (hasSectionError) {
                            AutamedicaTokens.Colors.DangerBorder
                        } else {
                            AutamedicaTokens.Colors.Border
                        },
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)
                    ) {
                        if (restPeriodUnit == "days" && daysOfRest > 0) {
                            val activeDurationText = when (daysOfRest) {
                                1 -> stringResource(R.string.cert_rest_24h)
                                2 -> stringResource(R.string.cert_rest_48h)
                                else -> stringResource(R.string.cert_rest_days_format, daysOfRest)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    stringResource(R.string.cert_rest_duration_label),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AutamedicaTokens.Colors.TextSecondary
                                )
                                Text(
                                    activeDurationText,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.TextPrimary
                                )
                            }
                        }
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
                                color = if (isStartDateError) {
                                    AutamedicaTokens.Colors.DangerText
                                } else {
                                    AutamedicaTokens.Colors.TextPrimary
                                }
                            )
                        }
                        when (restPeriodUnit) {
                            "days" -> Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    stringResource(R.string.cert_rest_end_date_label),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AutamedicaTokens.Colors.TextSecondary
                                )
                                Text(
                                    text = if (daysOfRest > 0 && returnDate != null) {
                                        returnDate
                                    } else {
                                        stringResource(R.string.cert_rest_select_duration_to_calculate)
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (daysOfRest > 0 && returnDate != null) {
                                        AutamedicaTokens.Colors.CertificateText
                                    } else if (isDurationError) {
                                        AutamedicaTokens.Colors.DangerText
                                    } else {
                                        AutamedicaTokens.Colors.TextSecondary
                                    }
                                )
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
                                    text = if (restHours > 0) {
                                        stringResource(R.string.cert_rest_hours_format, restHours)
                                    } else {
                                        stringResource(R.string.cert_rest_select_duration_to_calculate)
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (restHours > 0) {
                                        AutamedicaTokens.Colors.CertificateText
                                    } else if (isDurationError) {
                                        AutamedicaTokens.Colors.DangerText
                                    } else {
                                        AutamedicaTokens.Colors.TextSecondary
                                    }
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
private fun InlineRestFieldError(
    message: String,
) {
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
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Xs,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Rounded.Warning,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.DangerVivid,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.DangerText,
                fontWeight = FontWeight.Medium,
            )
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
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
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
