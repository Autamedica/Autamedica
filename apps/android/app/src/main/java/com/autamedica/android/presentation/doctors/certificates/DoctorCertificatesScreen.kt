package com.autamedica.android.presentation.doctors.certificates

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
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
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuFilterBar
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFilterChipAccent
import com.autamedica.android.presentation.common.AuFloatingActionButton
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.common.AuSnackbarHost
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.common.DocumentListCard
import com.autamedica.android.presentation.common.DocumentListType
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.autamedica.android.presentation.common.maskPatientDocument
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.formatDocumentShortDate
import com.autamedica.android.presentation.doctors.common.resolveVisiblePatientTitle
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.*

private enum class CertListDisplayState { LOADING, EMPTY, CONTENT }

@Composable
fun getCertificateTypeDisplayName(
    type: CertificateType,
    jurisdiction: RegulatoryJurisdiction = RegulatoryJurisdiction.GENERIC,
): String {
    return when (type) {
        CertificateType.REPOSO_LABORAL -> stringResource(
            RegulatoryJurisdictionCopy.certificateWorkLeaveLabelRes(jurisdiction),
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
    val reducedMotion = LocalReducedMotion.current

    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }
    var expandedCertificateId by remember { mutableStateOf<String?>(null) }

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
        contentWindowInsets = if (showBackButton) ScaffoldDefaults.contentWindowInsets else WindowInsets(0, 0, 0, 0),
        snackbarHost = { AuSnackbarHost(snackbarHostState) },
        topBar = {
            if (showBackButton) {
                AuTopAppBar(
                    title = stringResource(R.string.cert_screen_title),
                    onBack = onBack,
                    backContentDescription = stringResource(R.string.clinical_ops_back),
                    extraActions = {
                        IconButton(
                            onClick = {
                                viewModel.loadCertificates()
                                viewModel.loadEligibility()
                            },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = stringResource(R.string.clinical_ops_refresh),
                                tint = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    },
                )
            }
        },
        bottomBar = {
            Surface(
                color = AutamedicaTokens.Colors.Background,
                modifier = Modifier
                    .fillMaxWidth()
                    .then(if (showBackButton) Modifier.navigationBarsPadding() else Modifier),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    HorizontalDivider(
                        thickness = AutamedicaTokens.Sizing.BorderHairline,
                        color = AutamedicaTokens.Colors.Border,
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                horizontal = AutamedicaTokens.Spacing.Md,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                        contentAlignment = Alignment.CenterEnd,
                    ) {
                        AuFloatingActionButton(
                            text = stringResource(R.string.cert_action_new_certificate),
                            onClick = onNavigateToCreateCertificate,
                            variant = AuButtonVariant.PRIMARY_ATESTADO,
                            icon = Icons.Rounded.Add,
                        )
                    }
                }
            }
        },
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize(),
        ) {
            if (uiState.certificates.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AuSearchField(
                        query = uiState.searchQuery,
                        onQueryChange = { viewModel.onSearchQueryChange(it) },
                        placeholder = stringResource(R.string.cert_search_placeholder),
                        accentColor = AutamedicaTokens.Colors.CertificateVivid,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md),
                    )

                    AuFilterBar(
                        singleRow = true,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md),
                    ) {
                        AuFilterChip(
                            label = stringResource(R.string.cert_filter_all, uiState.totalCount),
                            selected = uiState.selectedStatusFilter == "todos",
                            onClick = { viewModel.onSelectStatusFilter("todos") },
                            selectedContainerColor = AutamedicaTokens.Colors.CertificateTint,
                            selectedContentColor = AutamedicaTokens.Colors.CertificateText,
                            selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                        )
                        AuFilterChip(
                            label = stringResource(R.string.cert_filter_valid, uiState.validCount),
                            selected = uiState.selectedStatusFilter == "validos",
                            onClick = { viewModel.onSelectStatusFilter("validos") },
                            selectedContainerColor = AutamedicaTokens.Colors.CertificateTint,
                            selectedContentColor = AutamedicaTokens.Colors.CertificateText,
                            selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                        )
                        if (uiState.draftCount > 0 || uiState.selectedStatusFilter == "borradores") {
                            AuFilterChip(
                                label = stringResource(R.string.cert_filter_draft, uiState.draftCount),
                                selected = uiState.selectedStatusFilter == "borradores",
                                onClick = { viewModel.onSelectStatusFilter("borradores") },
                                selectedContainerColor = AutamedicaTokens.Colors.OrdersSurface,
                                selectedContentColor = AutamedicaTokens.Colors.OrdersText,
                                selectedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                            )
                        }
                        if (uiState.pendingCount > 0 || uiState.selectedStatusFilter == "pendientes") {
                            AuFilterChip(
                                label = stringResource(R.string.cert_filter_pending, uiState.pendingCount),
                                selected = uiState.selectedStatusFilter == "pendientes",
                                onClick = { viewModel.onSelectStatusFilter("pendientes") },
                                selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                                selectedContentColor = AutamedicaTokens.Colors.RxText,
                                selectedBorderColor = AutamedicaTokens.Colors.RxVivid,
                            )
                        }
                        AuFilterChip(
                            label = stringResource(R.string.cert_filter_cancelled, uiState.cancelledCount),
                            selected = uiState.selectedStatusFilter == "cancelados",
                            onClick = { viewModel.onSelectStatusFilter("cancelados") },
                            selectedContainerColor = AutamedicaTokens.Colors.DangerTint,
                            selectedContentColor = AutamedicaTokens.Colors.DangerText,
                            selectedBorderColor = AutamedicaTokens.Colors.DangerVivid,
                        )
                    }
                }
            }

            val displayState = when {
                uiState.isLoading -> CertListDisplayState.LOADING
                uiState.filteredCertificates.isEmpty() -> CertListDisplayState.EMPTY
                else -> CertListDisplayState.CONTENT
            }

            AuStateTransition(
                targetState = displayState,
                label = "DoctorCertStateTransition",
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
            ) { state ->
                when (state) {
                    CertListDisplayState.LOADING -> {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            AuLoadingState()
                        }
                    }

                    CertListDisplayState.EMPTY -> {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(AutamedicaTokens.Spacing.Lg),
                            contentAlignment = Alignment.Center,
                        ) {
                            AuEmptyState(
                                icon = Icons.Outlined.Description,
                                title = if (uiState.searchQuery.isNotBlank()) {
                                    stringResource(R.string.cert_empty_search_title)
                                } else {
                                    stringResource(R.string.cert_empty_list_title)
                                },
                                description = stringResource(R.string.cert_empty_list_subtitle),
                                accentContainer = AutamedicaTokens.Colors.CertificateTint,
                                accentTint = AutamedicaTokens.Colors.CertificateText,
                            )
                        }
                    }

                    CertListDisplayState.CONTENT -> {
                        AuFilterTransition(
                            targetState = uiState.selectedStatusFilter to uiState.filteredCertificates,
                            contentKey = { it.first },
                            label = "DoctorCertFilterTransition",
                            modifier = Modifier.fillMaxSize(),
                        ) { (_, certificates) ->
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(
                                    start = AutamedicaTokens.Spacing.Md,
                                    end = AutamedicaTokens.Spacing.Md,
                                    top = AutamedicaTokens.Spacing.Xxs,
                                    bottom = AutamedicaTokens.Spacing.Sm,
                                ),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                items(
                                    items = certificates,
                                    key = { it.id },
                                ) { cert ->
                                    val isExpanded = expandedCertificateId == cert.id
                                    DoctorCertificateCard(
                                        certificate = cert,
                                        expanded = isExpanded,
                                        onToggleExpand = {
                                            expandedCertificateId = if (isExpanded) null else cert.id
                                        },
                                        onOpenPdf = onOpenPdf,
                                        onCopyCuir = {
                                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            val label = if (cert.source == "memed_br") context.getString(R.string.cert_memed_id_label) else "CUIR"
                                            clipboard.setPrimaryClip(ClipData.newPlainText(label, cert.cuir))
                                            val message = if (cert.source == "memed_br") {
                                                context.getString(R.string.cert_memed_id_copied)
                                            } else {
                                                context.getString(R.string.cert_toast_cuir_copied)
                                            }
                                            Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                                        },
                                        onOpenDetail = { selectedCertForDetail = cert },
                                        modifier = Modifier.animateItem(
                                            fadeInSpec = AutamedicaMotion.listFadeInSpec(reducedMotion),
                                            placementSpec = AutamedicaMotion.listPlacementSpec(reducedMotion),
                                            fadeOutSpec = AutamedicaMotion.listFadeOutSpec(reducedMotion),
                                        ),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Detail Modal / Sheet
    selectedCertForDetail?.let { cert ->
        AuDialog(
            onDismissRequest = { selectedCertForDetail = null },
            containerColor = AutamedicaTokens.Colors.Surface,
            title = {
                Text(
                    text = getCertificateTypeDisplayName(cert.certificateType),
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            },
            text = {
                Column(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    if (cert.isActive && cert.effectiveQrContent.isNotBlank()) {
                        QrCodeView(
                            content = cert.effectiveQrContent,
                            modifier = Modifier.size(160.dp),
                            contentDescription = stringResource(R.string.cert_qr_validation_content_desc),
                        )
                    }
                    Text(
                        text = if (cert.source == "memed_br") {
                            "${stringResource(R.string.cert_memed_id_label)}: ${cert.cuir}"
                        } else {
                            stringResource(R.string.cert_detail_cuir_label, cert.cuir)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.CertificateText,
                    )
                    if (cert.source == "memed_br") {
                        Text(
                            text = if (cert.providerSignatureReported) {
                                stringResource(R.string.cert_memed_signature_reported)
                            } else {
                                stringResource(R.string.cert_memed_signature_pending)
                            },
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    cert.patientName?.let { name ->
                        val patientText = cert.patientDni?.takeIf { it.isNotBlank() }?.let { dni ->
                            stringResource(R.string.cert_detail_patient_with_dni, name, maskPatientDocument(dni))
                        } ?: stringResource(R.string.cert_detail_patient, name)
                        Text(
                            text = patientText,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    when {
                        cert.restHours > 0 -> Text(
                            text = stringResource(R.string.cert_rest_hours_detail, cert.restHours, cert.startDate),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.CertificateText,
                        )
                        cert.daysOfRest > 0 -> Text(
                            text = stringResource(R.string.cert_days_of_rest_detail, cert.daysOfRest, cert.endDate ?: cert.startDate),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.CertificateText,
                        )
                    }
                    if (cert.diagnosis != null) {
                        Text(
                            text = stringResource(R.string.cert_detail_diagnosis, cert.diagnosis),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                    cert.observations?.let {
                        Text(
                            text = stringResource(R.string.cert_detail_observations, it),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            },
            confirmButton = {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (cert.source != "memed_br") {
                        AuButton(
                            text = stringResource(R.string.cert_detail_download_pdf),
                            onClick = {
                                selectedCertForDetail = null
                                onOpenPdf(cert)
                            },
                            variant = AuButtonVariant.PRIMARY_ATESTADO,
                            enabled = cert.isActive,
                            leadingIcon = Icons.Outlined.PictureAsPdf,
                            shape = AutamedicaTokens.Shapes.Tag,
                        )
                    }
                    AuButton(
                        text = stringResource(R.string.clinical_ops_close),
                        onClick = { selectedCertForDetail = null },
                        variant = AuButtonVariant.TEXT,
                    )
                }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DoctorCertificateCard(
    certificate: MedicalCertificate,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenPdf: (MedicalCertificate) -> Unit,
    onCopyCuir: () -> Unit,
    onOpenDetail: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isMemed = certificate.source == "memed_br"
    val isValid = certificate.isActive
    val isDraft = certificate.status.equals("draft", ignoreCase = true)
    val isPendingVerification = certificate.status.equals("signed", ignoreCase = true) && !isValid

    val compactStatusLabel = when {
        isValid -> stringResource(R.string.cert_status_valid)
        isMemed && certificate.providerSignatureReported -> stringResource(R.string.cert_badge_memed_reported)
        isMemed || isPendingVerification -> stringResource(R.string.cert_badge_pending)
        isDraft -> stringResource(R.string.doctor_orders_badge_draft)
        else -> stringResource(R.string.cert_status_cancelled)
    }
    val detailedStatusNote = when {
        isDraft -> stringResource(R.string.cert_status_draft)
        isMemed && certificate.providerSignatureReported -> stringResource(R.string.cert_memed_status_reported)
        isMemed -> stringResource(R.string.cert_memed_status_document)
        isPendingVerification -> stringResource(R.string.cert_status_pending_verification)
        else -> null
    }
    val statusLevel = when {
        isValid -> SeverityBadgeLevel.SAFE
        isDraft -> SeverityBadgeLevel.VIOLET
        isMemed || isPendingVerification -> SeverityBadgeLevel.INFO
        else -> SeverityBadgeLevel.MAJOR
    }

    val certJurisdiction = resolveRegulatoryJurisdiction(
        countryCode = certificate.countryCode,
        doctorLicense = certificate.doctorLicense,
    )
    val certTypeLabel = getCertificateTypeDisplayName(certificate.certificateType, certJurisdiction)
    val compactSubtitle = listOfNotNull(
        certTypeLabel.takeIf { it.isNotBlank() },
        formatDocumentShortDate(certificate.startDate.ifBlank { certificate.createdAt }),
    ).joinToString(" · ")

    DocumentListCard(
        type = DocumentListType.ATESTADO,
        title = resolveVisiblePatientTitle(
            patientName = certificate.patientName,
            patientDni = certificate.patientDni,
            fallbackLabel = stringResource(R.string.cert_card_default_patient_name),
        ),
        subtitle = compactSubtitle,
        statusLabel = compactStatusLabel,
        statusLevel = statusLevel,
        expanded = expanded,
        expandStateDescription = stringResource(
            if (expanded) R.string.doctor_moment_detail_expanded else R.string.doctor_moment_detail_collapsed,
        ),
        onClick = onToggleExpand,
        modifier = modifier,
        bodyContent = {
            Surface(
                shape = AutamedicaTokens.Shapes.Tag,
                color = AutamedicaTokens.Colors.SurfaceMuted,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    Text(
                        text = certTypeLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.CertificateText,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val restText = when {
                        certificate.restHours > 0 -> stringResource(R.string.cert_rest_hours_format, certificate.restHours)
                        certificate.daysOfRest <= 0 -> stringResource(R.string.cert_no_rest)
                        certificate.daysOfRest == 1 -> stringResource(R.string.cert_days_of_rest_one)
                        else -> stringResource(R.string.cert_days_of_rest_count, certificate.daysOfRest)
                    }
                    Text(
                        text = restText,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!detailedStatusNote.isNullOrBlank()) {
                        Text(
                            text = detailedStatusNote,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            if (certificate.diagnosis != null) {
                Text(
                    text = certificate.diagnosis,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            } else if (certificate.hideDiagnosis) {
                Text(
                    text = stringResource(RegulatoryJurisdictionCopy.certificateDiagnosisReservedRes(certJurisdiction)),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                TextButton(
                    onClick = onCopyCuir,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                    contentPadding = PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Xs,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            Icons.Rounded.ContentCopy,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = AutamedicaTokens.Colors.TextSecondary,
                        )
                        Text(
                            text = certificate.cuir,
                            style = AutamedicaTokens.Typography.Caption,
                            fontFamily = FontFamily.Monospace,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                if (!isMemed) {
                    AuButton(
                        text = stringResource(R.string.clinical_ops_pdf),
                        onClick = { onOpenPdf(certificate) },
                        variant = AuButtonVariant.PRIMARY_ATESTADO,
                        enabled = isValid && certificate.signedPdfUrl?.isNotBlank() == true,
                        leadingIcon = Icons.Outlined.PictureAsPdf,
                        shape = AutamedicaTokens.Shapes.Tag,
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Sm,
                            vertical = AutamedicaTokens.Spacing.Xs,
                        ),
                    )
                }

                AuButton(
                    text = if (isMemed) {
                        stringResource(R.string.cert_memed_details)
                    } else {
                        stringResource(R.string.clinical_ops_qr)
                    },
                    onClick = onOpenDetail,
                    variant = AuButtonVariant.SECONDARY,
                    leadingIcon = if (isMemed) Icons.Outlined.Description else Icons.Outlined.QrCode,
                    shape = AutamedicaTokens.Shapes.Tag,
                    borderColorOverride = AutamedicaTokens.Colors.SuccessBorder,
                    contentColorOverride = AutamedicaTokens.Colors.CertificateText,
                    contentPadding = PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                )
            }
        },
    )
}
