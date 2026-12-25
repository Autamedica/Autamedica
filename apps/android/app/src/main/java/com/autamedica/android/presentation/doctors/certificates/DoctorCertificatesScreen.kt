package com.autamedica.android.presentation.doctors.certificates

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.RegulatoryJurisdiction
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.common.maskPatientDocument
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.*
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun getCertificateTypeDisplayName(
    type: CertificateType,
    jurisdiction: RegulatoryJurisdiction = RegulatoryJurisdiction.GENERIC,
): String {
    return when (type) {
        CertificateType.REPOSO_LABORAL -> stringResource(
            RegulatoryJurisdictionCopy.certificateWorkLeaveLabelRes(jurisdiction)
        )
        CertificateType.REPOSO_ESCOLAR -> stringResource(R.string.cert_type_reposo_escolar)
        CertificateType.APTITUD_FISICA -> stringResource(R.string.cert_type_aptitud_fisica)
        CertificateType.CONSTANCIA_ATENCION -> stringResource(R.string.cert_type_constancia_atencion)
        CertificateType.TRATAMIENTO -> stringResource(R.string.cert_type_tratamiento)
        CertificateType.OTRO -> stringResource(R.string.cert_type_otro)
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun DoctorCertificatesScreen(
    onBack: () -> Unit,
    onNavigateToCreateCertificate: () -> Unit,
    modifier: Modifier = Modifier,
    showBackButton: Boolean = true,
    viewModel: DoctorCertificatesViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }

    val onOpenPdf: (MedicalCertificate) -> Unit = { certificate ->
        val certTitle = context.getString(R.string.cert_screen_title)
        val certFileName = "Certificado_${certificate.cuir ?: certificate.id.take(8)}.pdf"
        viewModel.openCertificatePdf(
            certificate = certificate,
            onReady = { signedUrl ->
                val uri = Uri.parse(signedUrl)
                if (uri.scheme.equals("https", ignoreCase = true)) {
                    activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                        url = signedUrl,
                        title = certTitle,
                        fileName = certFileName,
                    )
                } else {
                    Toast.makeText(context, context.getString(R.string.cert_toast_open_pdf_error), Toast.LENGTH_SHORT).show()
                }
            },
            onFailure = {
                Toast.makeText(context, context.getString(R.string.cert_toast_open_pdf_error), Toast.LENGTH_SHORT).show()
            },
        )
    }

    activeDocumentViewer?.let { docSource ->
        InAppDocumentViewerDialog(
            source = docSource,
            onDismiss = { activeDocumentViewer = null },
        )
    }

    var selectedCertForDetail by remember { mutableStateOf<MedicalCertificate?>(null) }

    LaunchedEffect(uiState.userMessage, uiState.userMessageRes) {
        val msg = uiState.userMessageRes?.let { resId ->
            if (uiState.userMessageArg != null) context.getString(resId, uiState.userMessageArg)
            else context.getString(resId)
        } ?: uiState.userMessage

        if (msg != null) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearUserMessage()
        }
    }

    val canIssueCertificates = ClinicalIssuanceAccessPolicy.canIssueDocuments(
        eligibility = uiState.doctorEligibility,
        isLoadingEligibility = uiState.isLoadingEligibility,
    )
    LaunchedEffect(viewModel) {
        if (!uiState.isLoadingEligibility) viewModel.loadEligibility()
    }
    if (!canIssueCertificates) {
        DoctorDocumentBlock(
            uiState.doctorEligibility, uiState.isLoadingEligibility, viewModel::loadEligibility,
            onBack = if (showBackButton) onBack else null,
        )
        return
    }

    Scaffold(
        modifier = modifier,
        containerColor = AutamedicaTokens.Colors.Background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            if (showBackButton) TopAppBar(
                title = {
                    Text(
                        text = stringResource(R.string.cert_screen_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                },
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.clinical_ops_back),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                actions = {
                    IconButton(
                        onClick = {
                            viewModel.loadCertificates()
                            viewModel.loadEligibility()
                        },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.clinical_ops_refresh),
                            tint = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = AutamedicaTokens.Colors.Background),
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onNavigateToCreateCertificate,
                icon = { Icon(Icons.Default.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.cert_action_new_certificate), fontWeight = FontWeight.Bold) },
                containerColor = AutamedicaTokens.Colors.CertificateBright,
                contentColor = AutamedicaTokens.Colors.TextPrimary,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize()
        ) {
            if (uiState.certificates.isNotEmpty()) {
                // Search Bar
                Surface(
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
                    ) {
                        OutlinedTextField(
                            value = uiState.searchQuery,
                            onValueChange = { viewModel.onSearchQueryChange(it) },
                            placeholder = { Text(stringResource(R.string.cert_search_placeholder)) },
                            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = AutamedicaTokens.Colors.TextSecondary) },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                                unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                                unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                            )
                        )

                        // Status Filter Chips
                        FlowRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            FilterChip(
                                selected = uiState.selectedStatusFilter == "todos",
                                onClick = { viewModel.onSelectStatusFilter("todos") },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                                label = {
                                    Text(
                                        stringResource(R.string.cert_filter_all, uiState.totalCount),
                                        fontWeight = if (uiState.selectedStatusFilter == "todos") FontWeight.Bold else FontWeight.Medium,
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
                                    selected = uiState.selectedStatusFilter == "todos",
                                    borderColor = AutamedicaTokens.Colors.Border,
                                    selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                                ),
                            )
                            FilterChip(
                                selected = uiState.selectedStatusFilter == "validos",
                                onClick = { viewModel.onSelectStatusFilter("validos") },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                                label = {
                                    Text(
                                        stringResource(R.string.cert_filter_valid, uiState.validCount),
                                        fontWeight = if (uiState.selectedStatusFilter == "validos") FontWeight.Bold else FontWeight.Medium,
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
                                    selected = uiState.selectedStatusFilter == "validos",
                                    borderColor = AutamedicaTokens.Colors.Border,
                                    selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                                ),
                            )
                            FilterChip(
                                selected = uiState.selectedStatusFilter == "cancelados",
                                onClick = { viewModel.onSelectStatusFilter("cancelados") },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                                label = {
                                    Text(
                                        stringResource(R.string.cert_filter_cancelled, uiState.cancelledCount),
                                        fontWeight = if (uiState.selectedStatusFilter == "cancelados") FontWeight.Bold else FontWeight.Medium,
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
                                    selected = uiState.selectedStatusFilter == "cancelados",
                                    borderColor = AutamedicaTokens.Colors.Border,
                                    selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                                ),
                            )
                        }
                    }
                }
            }

            // List of Certificates
            if (uiState.isLoading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(color = AutamedicaTokens.Colors.CertificateVivid, strokeWidth = 2.dp)
                }
            } else if (uiState.filteredCertificates.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(AutamedicaTokens.Spacing.Xl),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Description,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(56.dp)
                        )
                        Text(
                            text = if (uiState.searchQuery.isNotBlank()) stringResource(R.string.cert_empty_search_title) else stringResource(R.string.cert_empty_list_title),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextSecondary
                        )
                        Text(
                            text = stringResource(R.string.cert_empty_list_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextMuted
                        )
                    }
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
                ) {
                    items(
                        items = uiState.filteredCertificates,
                        key = { it.id }
                    ) { cert ->
                        DoctorCertificateCard(
                            certificate = cert,
                            onOpenPdf = onOpenPdf,
                            onCopyCuir = {
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                val label = if (cert.source == "memed_br") context.getString(R.string.cert_memed_id_label) else "CUIR"
                                clipboard.setPrimaryClip(ClipData.newPlainText(label, cert.cuir))
                                val message = if (cert.source == "memed_br") context.getString(R.string.cert_memed_id_copied)
                                    else context.getString(R.string.cert_toast_cuir_copied)
                                Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                            },
                            onOpenDetail = { selectedCertForDetail = cert }
                        )
                    }
                }
            }
        }
    }

    // Detail Modal / Sheet
    selectedCertForDetail?.let { cert ->
        AlertDialog(
            onDismissRequest = { selectedCertForDetail = null },
            title = {
                Text(
                    text = getCertificateTypeDisplayName(cert.certificateType),
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary
                )
            },
            text = {
                Column(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    if (cert.isActive && cert.effectiveQrContent.isNotBlank()) {
                        QrCodeView(
                            content = cert.effectiveQrContent,
                            modifier = Modifier.size(160.dp),
                            contentDescription = stringResource(R.string.cert_qr_validation_content_desc),
                        )
                    }
                    Text(
                        text = if (cert.source == "memed_br") "${stringResource(R.string.cert_memed_id_label)}: ${cert.cuir}"
                            else stringResource(R.string.cert_detail_cuir_label, cert.cuir),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = PrimaryDark
                    )
                    if (cert.source == "memed_br") {
                        Text(
                            text = if (cert.providerSignatureReported) stringResource(R.string.cert_memed_signature_reported)
                                else stringResource(R.string.cert_memed_signature_pending),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary,
                        )
                    }
                    cert.patientName?.let { name ->
                        val patientText = cert.patientDni?.takeIf { it.isNotBlank() }?.let { dni ->
                            stringResource(R.string.cert_detail_patient_with_dni, name, maskPatientDocument(dni))
                        } ?: stringResource(R.string.cert_detail_patient, name)
                        Text(
                            text = patientText,
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextSecondary
                        )
                    }
                    when {
                        cert.restHours > 0 -> Text(
                            text = stringResource(R.string.cert_rest_hours_detail, cert.restHours, cert.startDate),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Bold,
                            color = AuSuccessText
                        )
                        cert.daysOfRest > 0 -> Text(
                            text = stringResource(R.string.cert_days_of_rest_detail, cert.daysOfRest, cert.endDate ?: cert.startDate),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Bold,
                            color = AuSuccessText
                        )
                    }
                    if (cert.diagnosis != null) {
                        Text(
                            text = stringResource(R.string.cert_detail_diagnosis, cert.diagnosis),
                            style = MaterialTheme.typography.bodySmall,
                            color = AuTextPrimary
                        )
                    }
                    cert.observations?.let {
                        Text(
                            text = stringResource(R.string.cert_detail_observations, it),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextSecondary
                        )
                    }
                }
            },
            confirmButton = {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (cert.source != "memed_br") {
                        Button(
                            onClick = {
                                selectedCertForDetail = null
                                onOpenPdf(cert)
                            },
                            enabled = cert.isActive,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AutamedicaTokens.Colors.CertificateBright,
                                contentColor = AutamedicaTokens.Colors.TextPrimary
                            ),
                            modifier = Modifier
                                .minimumInteractiveComponentSize()
                                .heightIn(min = 48.dp),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm)
                        ) {
                            Icon(Icons.Outlined.PictureAsPdf, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(stringResource(R.string.cert_detail_download_pdf), fontWeight = FontWeight.Bold)
                        }
                    }
                    TextButton(
                        onClick = { selectedCertForDetail = null },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Text(stringResource(R.string.clinical_ops_close), color = PrimaryDark, fontWeight = FontWeight.Bold)
                    }
                }
            }
        )
    }
}

@Composable
private fun DoctorCertificateCard(
    certificate: MedicalCertificate,
    onOpenPdf: (MedicalCertificate) -> Unit,
    onCopyCuir: () -> Unit,
    onOpenDetail: () -> Unit,
) {
    val isMemed = certificate.source == "memed_br"
    val isValid = certificate.isActive
    val isPendingVerification = certificate.status.equals("signed", ignoreCase = true) && !isValid
    val isPending = certificate.status == "draft" || isPendingVerification || isMemed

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
            // Header Row: Vivid Icon + Patient Name + Status Badge (no resting DNI/CPF clutter)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    modifier = Modifier.weight(1f)
                ) {
                    VividFunctionIconBadge(
                        icon = Icons.Outlined.Verified,
                        containerColor = AutamedicaTokens.Colors.CertificateVivid,
                        size = 40.dp,
                        iconSize = 20.dp,
                    )
                    Text(
                        text = certificate.patientName ?: stringResource(R.string.cert_card_default_patient_name),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = when {
                        isValid -> AutamedicaTokens.Colors.CertificateTint
                        isPending -> AutamedicaTokens.Colors.RxSurface
                        else -> AutamedicaTokens.Colors.DangerTint
                    },
                ) {
                    Text(
                        text = when {
                            isValid -> stringResource(R.string.cert_status_valid)
                            isMemed && certificate.providerSignatureReported -> stringResource(R.string.cert_memed_status_reported)
                            isMemed -> stringResource(R.string.cert_memed_status_document)
                            isPendingVerification -> stringResource(R.string.cert_status_pending_verification)
                            certificate.status == "draft" -> stringResource(R.string.cert_status_draft)
                            else -> stringResource(R.string.cert_status_cancelled)
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = when {
                            isValid -> AutamedicaTokens.Colors.CertificateText
                            isPending -> AutamedicaTokens.Colors.RxText
                            else -> AutamedicaTokens.Colors.DangerText
                        },
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp)
                    )
                }
            }

            // Type and Duration
            Surface(
                shape = AutamedicaTokens.Shapes.Tag,
                color = AutamedicaTokens.Colors.SurfaceMuted,
                modifier = Modifier.fillMaxWidth()
            ) {
                val certJurisdiction = resolveRegulatoryJurisdiction(
                    countryCode = certificate.countryCode,
                    doctorLicense = certificate.doctorLicense,
                )
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = getCertificateTypeDisplayName(certificate.certificateType, certJurisdiction),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.CertificateText
                    )
                    val restText = when {
                        certificate.restHours > 0 -> stringResource(R.string.cert_rest_hours_format, certificate.restHours)
                        certificate.daysOfRest <= 0 -> stringResource(R.string.cert_no_rest)
                        certificate.daysOfRest == 1 -> stringResource(R.string.cert_days_of_rest_one)
                        else -> stringResource(R.string.cert_days_of_rest_count, certificate.daysOfRest)
                    }
                    Text(
                        text = restText,
                        style = MaterialTheme.typography.labelSmall,
                        color = AuTextSecondary
                    )
                }
            }

            // Diagnosis if available
            if (certificate.diagnosis != null) {
                Text(
                    text = certificate.diagnosis,
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            } else if (certificate.hideDiagnosis) {
                val certJurisdiction = resolveRegulatoryJurisdiction(
                    countryCode = certificate.countryCode,
                    doctorLicense = certificate.doctorLicense,
                )
                Text(
                    text = stringResource(RegulatoryJurisdictionCopy.certificateDiagnosisReservedRes(certJurisdiction)),
                    style = MaterialTheme.typography.labelSmall,
                    color = AuTextSecondary
                )
            }

            // Action Band: CUIR + QR + PDF
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                TextButton(
                    onClick = onCopyCuir,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                    contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)
                    ) {
                        Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp), tint = AuTextSecondary)
                        Text(
                            text = certificate.cuir,
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                            color = AuTextSecondary
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
                ) {
                    if (!isMemed) {
                        Button(
                            onClick = { onOpenPdf(certificate) },
                            enabled = isValid && certificate.signedPdfUrl?.isNotBlank() == true,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AutamedicaTokens.Colors.CertificateBright,
                                contentColor = AutamedicaTokens.Colors.TextPrimary
                            ),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                            modifier = Modifier
                                .minimumInteractiveComponentSize()
                                .heightIn(min = 48.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = stringResource(R.string.clinical_ops_pdf),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }

                    FilledTonalButton(
                        onClick = onOpenDetail,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 48.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)
                        ) {
                            Icon(
                                if (isMemed) Icons.Outlined.Description else Icons.Outlined.QrCode,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                if (isMemed) stringResource(R.string.cert_memed_details)
                                    else stringResource(R.string.clinical_ops_qr),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }
    }
}
