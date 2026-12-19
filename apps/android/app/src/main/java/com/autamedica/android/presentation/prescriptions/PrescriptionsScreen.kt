package com.autamedica.android.presentation.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.CertificateType
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.prescriptions.components.MedicalOrderDetailBottomSheet
import com.autamedica.android.presentation.prescriptions.components.MedicalOrdersContentView
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PrescriptionsScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    initialTab: DocumentTab = DocumentTab.RECETAS,
    showBackButton: Boolean = true,
    onRequestConsultation: () -> Unit = onBack,
    viewModel: PrescriptionsViewModel = hiltViewModel(),
) {
    LaunchedEffect(initialTab) {
        if (initialTab != DocumentTab.RECETAS) {
            viewModel.selectTab(initialTab)
        }
    }
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val rxFileLabel = stringResource(R.string.ui_clinical_prescription)
    val orderFileLabel = stringResource(R.string.doctor_create_order_title)
    val documentsError = uiState.error?.let { stringResource(R.string.market_documents_error) }
    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }
    var pendingPrescriptionMeta by remember { mutableStateOf<Pair<String, String>?>(null) }

    val openPrescriptionPdf: (Prescription, String) -> Unit = { prescription, fallbackUrl ->
        val rxTitle = prescription.medicationName.ifBlank { context.getString(R.string.prescriptions_title) }
        val rxFileName = "${rxFileLabel}_${prescription.cuir ?: prescription.id.take(8)}.pdf"
        if (!prescription.signedPdfUrl.isNullOrBlank()) {
            pendingPrescriptionMeta = rxTitle to rxFileName
            viewModel.downloadPrescriptionPdf(prescription)
        } else if (fallbackUrl.contains("/verify/")) {
            runCatching {
                CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(fallbackUrl))
            }.onFailure {
                Toast.makeText(context, context.getString(R.string.prescriptions_toast_pdf_error), Toast.LENGTH_SHORT).show()
            }
        } else {
            activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                url = fallbackUrl,
                title = rxTitle,
                fileName = rxFileName,
            )
        }
    }

    val onOpenCertificatePdf: (MedicalCertificate) -> Unit = { certificate ->
        val certTitle = context.getString(R.string.prescriptions_certificates_title)
        val certId = if (certificate.source == "memed_br") certificate.id.takeLast(8) else certificate.cuir.ifBlank { certificate.id.take(8) }
        val certFileName = "${context.getString(R.string.ui_clinical_certificate)}_$certId.pdf"
        viewModel.openCertificatePdf(
            certificate = certificate,
            onReady = { signedUrl ->
                if (certificate.source == "memed_br") {
                    activeDocumentViewer = DocumentViewerSource.LocalPdfFile(
                        filePath = signedUrl,
                        title = certTitle,
                        fileName = certFileName,
                    )
                } else {
                    val uri = Uri.parse(signedUrl)
                    if (uri.scheme.equals("https", ignoreCase = true)) {
                        activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                            url = signedUrl,
                            title = certTitle,
                            fileName = certFileName,
                        )
                    } else {
                        Toast.makeText(context, context.getString(R.string.prescriptions_toast_cert_pdf_error), Toast.LENGTH_SHORT).show()
                    }
                }
            },
            onFailure = {
                Toast.makeText(context, context.getString(R.string.prescriptions_toast_cert_pdf_error), Toast.LENGTH_LONG).show()
            },
        )
    }

    val onOpenOrderPdf: (MedicalOrder) -> Unit = { order ->
        val orderTitle = context.getString(R.string.docs_orders_screen_title)
        val orderFileName = "${orderFileLabel}_${order.cuir ?: order.id.take(8)}.pdf"
        viewModel.openMedicalOrderPdf(
            order = order,
            onReady = { signedUrl ->
                val uri = Uri.parse(signedUrl)
                if (uri.scheme.equals("https", ignoreCase = true)) {
                    activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                        url = signedUrl,
                        title = orderTitle,
                        fileName = orderFileName,
                    )
                } else {
                    Toast.makeText(context, context.getString(R.string.prescriptions_toast_pdf_error), Toast.LENGTH_SHORT).show()
                }
            },
            onFailure = {
                Toast.makeText(context, context.getString(R.string.prescriptions_toast_pdf_error), Toast.LENGTH_SHORT).show()
            },
        )
    }

    LaunchedEffect(uiState.downloadedPdf?.localPath) {
        val downloadedPdf = uiState.downloadedPdf ?: return@LaunchedEffect
        val (rxTitle, rxFileName) = pendingPrescriptionMeta
            ?: (context.getString(R.string.prescriptions_title) to "$rxFileLabel.pdf")
        activeDocumentViewer = DocumentViewerSource.LocalPdfFile(
            filePath = downloadedPdf.localPath,
            title = rxTitle,
            fileName = rxFileName,
        )
        viewModel.clearDownloadedPdf()
    }

    activeDocumentViewer?.let { docSource ->
        InAppDocumentViewerDialog(
            source = docSource,
            onDismiss = { activeDocumentViewer = null },
        )
    }

    LaunchedEffect(uiState.pdfDownloadFailed) {
        if (uiState.pdfDownloadFailed) {
            Toast.makeText(context, context.getString(R.string.prescriptions_toast_pdf_error), Toast.LENGTH_SHORT).show()
            viewModel.clearPdfDownloadFailure()
        }
    }

    val copyCode: (String) -> Unit = { code ->
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val label = context.getString(R.string.prescriptions_order_code_label)
        clipboard.setPrimaryClip(ClipData.newPlainText(label, code))
        Toast.makeText(context, context.getString(R.string.prescriptions_toast_cuir_copied), Toast.LENGTH_SHORT).show()
    }

    Scaffold(
        topBar = {
            Column(modifier = Modifier.fillMaxWidth()) {
                TopAppBar(
                    title = {
                        Column {
                            Text(
                                text = when (uiState.selectedTab) {
                                    DocumentTab.RECETAS -> stringResource(R.string.prescriptions_title)
                                    DocumentTab.ATESTADOS -> stringResource(R.string.prescriptions_certificates_title)
                                    DocumentTab.ORDENES -> stringResource(R.string.docs_orders_screen_title)
                                },
                                style = AutamedicaTokens.Typography.Title,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val (subtitle, hasConfirmedInTab) = when (uiState.selectedTab) {
                                DocumentTab.RECETAS -> {
                                    val active = uiState.activeCount
                                    val text = if (active > 0) {
                                        if (active == 1) stringResource(R.string.prescriptions_active_count_one, active)
                                        else stringResource(R.string.prescriptions_active_count_many, active)
                                    } else {
                                        stringResource(R.string.prescriptions_no_pending)
                                    }
                                    text to (active > 0)
                                }
                                DocumentTab.ATESTADOS -> {
                                    val active = uiState.activeCertificatesCount
                                    val text = if (active > 0) {
                                        if (active == 1) stringResource(R.string.prescriptions_cert_valid_count_one, active)
                                        else stringResource(R.string.prescriptions_cert_valid_count_many, active)
                                    } else {
                                        stringResource(R.string.prescriptions_cert_none_issued)
                                    }
                                    text to (active > 0)
                                }
                                DocumentTab.ORDENES -> {
                                    val active = uiState.activeOrdersCount
                                    val text = if (active > 0) {
                                        if (active == 1) stringResource(R.string.docs_orders_active_count_one, active)
                                        else stringResource(R.string.docs_orders_active_count_many, active)
                                    } else {
                                        stringResource(R.string.docs_orders_none_issued)
                                    }
                                    text to (active > 0)
                                }
                            }
                            Text(
                                text = subtitle,
                                style = AutamedicaTokens.Typography.Caption,
                                color = if (hasConfirmedInTab) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    },
                    navigationIcon = {
                        if (showBackButton) {
                            IconButton(
                                onClick = onBack,
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                    contentDescription = stringResource(R.string.prescriptions_back),
                                    tint = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }
                    },
                    actions = {
                        IconButton(
                            onClick = viewModel::refresh,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Refresh,
                                contentDescription = stringResource(R.string.prescriptions_refresh),
                                tint = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = AutamedicaTokens.Colors.Background,
                    ),
                )
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        PullToRefreshBox(
            isRefreshing = uiState.isRefreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Selector de 3 botones funcionales: Recetas · Certificados · Exámenes
                DocumentTabSelector(
                    selectedTab = uiState.selectedTab,
                    prescriptionsCount = uiState.prescriptions.size,
                    certificatesCount = uiState.certificates.size,
                    ordersCount = uiState.orders.size,
                    onSelectTab = viewModel::selectTab,
                )

                when (uiState.selectedTab) {
                    DocumentTab.RECETAS -> {
                    // Filtros rápidos: Todas, Activas, Dispensadas, Completadas
                    PrescriptionsFilterChips(
                        selectedFilter = uiState.selectedFilter,
                        onSelectFilter = viewModel::setFilter,
                    )

                    // Contenido de recetas
                    when {
                        uiState.isLoading && uiState.prescriptions.isEmpty() -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator(
                                    color = AutamedicaTokens.Colors.RxVivid,
                                    strokeWidth = 3.dp,
                                )
                            }
                        }

                        uiState.error != null && uiState.prescriptions.isEmpty() -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f)
                                    .padding(AutamedicaTokens.Spacing.Lg),
                                contentAlignment = Alignment.Center,
                            ) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                ) {
                                    VividFunctionIconBadge(
                                        icon = Icons.Outlined.Medication,
                                        containerColor = AutamedicaTokens.Colors.Danger,
                                        size = 56.dp,
                                        iconSize = 26.dp,
                                        cornerRadius = AutamedicaTokens.Radius.Lg,
                                    )
                                    Text(
                                        text = stringResource(R.string.prescriptions_error_loading),
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Text(
                                        text = documentsError.orEmpty(),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        textAlign = TextAlign.Center,
                                    )
                                    Button(
                                        onClick = viewModel::loadDocuments,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                        ),
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                                    ) {
                                        Text(
                                            text = stringResource(R.string.prescriptions_retry),
                                            style = AutamedicaTokens.Typography.BodyStrong,
                                        )
                                    }
                                }
                            }
                        }

                        uiState.filteredPrescriptions.isEmpty() -> {
                            EmptyPrescriptionsView(
                                filter = uiState.selectedFilter,
                                onRequestConsultation = onRequestConsultation,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f),
                            )
                        }

                        else -> {
                            LazyColumn(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f),
                                contentPadding = PaddingValues(
                                    start = AutamedicaTokens.Spacing.Md,
                                    end = AutamedicaTokens.Spacing.Md,
                                    top = AutamedicaTokens.Spacing.Xs,
                                    bottom = AutamedicaTokens.Spacing.Lg,
                                ),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                            ) {
                                items(
                                    items = uiState.filteredPrescriptions,
                                    key = { it.id },
                                ) { prescription ->
                                    PrescriptionCard(
                                        prescription = prescription,
                                        onClick = { viewModel.selectPrescription(prescription) },
                                        onOpenPdf = { pdfUrl -> openPrescriptionPdf(prescription, pdfUrl) },
                                    )
                                }
                            }
                        }
                    }
                    }
                    DocumentTab.ATESTADOS -> {
                        // Contenido de Certificados / Atestados
                        CertificatesContentView(
                            certificates = uiState.certificates,
                            isLoading = uiState.isLoading,
                            error = documentsError,
                            onSelectCertificate = viewModel::selectCertificate,
                            onOpenPdf = onOpenCertificatePdf,
                            onRequestConsultation = onRequestConsultation,
                            onRetry = viewModel::loadDocuments,
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                        )
                    }
                    DocumentTab.ORDENES -> {
                        // Contenido de Órdenes / Exámenes solicitados
                        MedicalOrdersContentView(
                            orders = uiState.orders,
                            isLoading = uiState.isLoading,
                            error = documentsError,
                            onSelectOrder = viewModel::selectOrder,
                            onOpenPdf = onOpenOrderPdf,
                            onRequestConsultation = onRequestConsultation,
                            onRetry = viewModel::loadDocuments,
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                        )
                    }
                }
            }
        }
    }

    // Detail BottomSheet de Recetas
    uiState.selectedPrescription?.let { selected ->
        PrescriptionDetailBottomSheet(
            prescription = selected,
            onDismiss = viewModel::clearSelectedPrescription,
            onOpenPdf = { pdfUrl -> openPrescriptionPdf(selected, pdfUrl) },
            onCopyCuir = copyCode,
        )
    }

    uiState.selectedCertificate?.let { selectedCert ->
        CertificateDetailBottomSheet(
            certificate = selectedCert,
            onDismiss = viewModel::clearSelectedCertificate,
            onOpenPdf = onOpenCertificatePdf,
            onCopyCuir = copyCode,
        )
    }

    uiState.selectedOrder?.let { selectedOrder ->
        MedicalOrderDetailBottomSheet(
            order = selectedOrder,
            onDismiss = viewModel::clearSelectedOrder,
            onOpenPdf = onOpenOrderPdf,
            onCopyCuir = copyCode,
        )
    }
}

@Composable
private fun PrescriptionFilter.localizedLabel(): String {
    return when (this) {
        PrescriptionFilter.TODAS -> stringResource(R.string.prescriptions_filter_all)
        PrescriptionFilter.ACTIVAS -> stringResource(R.string.prescriptions_filter_active)
        PrescriptionFilter.DISPENSADAS -> stringResource(R.string.prescriptions_filter_dispensed)
        PrescriptionFilter.COMPLETADAS -> stringResource(R.string.prescriptions_filter_completed)
    }
}

@Composable
private fun PrescriptionsFilterChips(
    selectedFilter: PrescriptionFilter,
    onSelectFilter: (PrescriptionFilter) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        PrescriptionFilter.entries.forEach { filter ->
            val isSelected = selectedFilter == filter
            Surface(
                onClick = { onSelectFilter(filter) },
                shape = AutamedicaTokens.Shapes.Pill,
                color = if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.Surface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.Border,
                ),
                modifier = Modifier.heightIn(min = 40.dp),
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                ) {
                    Text(
                        text = filter.localizedLabel(),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                        color = if (isSelected) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

@Composable
private fun PrescriptionCard(
    prescription: Prescription,
    onClick: () -> Unit,
    onOpenPdf: (url: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val doctorText = formatDoctorName(
        rawDoctor = prescription.doctorName,
        fallback = stringResource(R.string.rx_doctor_fallback),
    )
    val dateStr = prescriptionDates(prescription)
    val downloadablePdfUrl = getDownloadablePdfUrl(prescription.signedPdfUrl, prescription.cuir)
    val formattedMedication = formatMedicationName(
        raw = prescription.medicationName,
        fallback = stringResource(R.string.prescriptions_default_medication),
    )
    val formattedPosology = formatPosologySummary(
        dosage = prescription.dosage,
        frequency = prescription.frequency,
        duration = prescription.duration,
        everyHoursTemplate = stringResource(R.string.rx_posology_every_hours, "%s"),
        durationDaysTemplate = stringResource(R.string.rx_posology_duration_days, "%s"),
    )

    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = formattedMedication,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                PrescriptionStatusBadge(status = prescription.displayStatus)
            }

            if (formattedPosology.isNotBlank()) {
                Text(
                    text = formattedPosology,
                    style = AutamedicaTokens.Typography.Body,
                    fontWeight = FontWeight.Medium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Clip,
                )
            }

            Text(
                text = "$doctorText · $dateStr",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Clip,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))

            if (!prescription.isExpired && !prescription.isCompleted) Surface(
                shape = AutamedicaTokens.Shapes.Tag,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.QrCode,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxVivid,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = stringResource(R.string.prescriptions_qr_pharmacy),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        prescription.cuir?.takeIf { it.isNotBlank() }?.let { cuir ->
                            Text(
                                text = "· ${cuir.takeLast(8)}",
                                style = AutamedicaTokens.Typography.Caption,
                                fontFamily = FontFamily.Monospace,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }

                    if (downloadablePdfUrl != null) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                            modifier = Modifier
                                .clip(AutamedicaTokens.Shapes.Tag)
                                .clickable { onOpenPdf(downloadablePdfUrl) },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PictureAsPdf,
                                    contentDescription = stringResource(R.string.prescriptions_download_pdf_cd),
                                    tint = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = stringResource(R.string.prescriptions_pdf_badge),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.RxText,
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
private fun PrescriptionStatusBadge(
    status: String,
    modifier: Modifier = Modifier,
) {
    val style = getPrescriptionStatusStyle(status)

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = style.containerColor,
        border = style.borderColor?.let { BorderStroke(AutamedicaTokens.Sizing.BorderHairline, it) },
        modifier = modifier,
    ) {
        Text(
            text = style.label,
            color = style.contentColor,
            style = AutamedicaTokens.Typography.Caption,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
        )
    }
}

@Composable
private fun EmptyPrescriptionsView(
    filter: PrescriptionFilter,
    onRequestConsultation: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val (title, description) = when (filter) {
        PrescriptionFilter.TODAS, PrescriptionFilter.ACTIVAS -> Pair(
            stringResource(R.string.prescriptions_empty_active_title),
            stringResource(R.string.prescriptions_empty_active_desc),
        )
        PrescriptionFilter.DISPENSADAS -> Pair(
            stringResource(R.string.prescriptions_empty_dispensed_title),
            stringResource(R.string.prescriptions_empty_dispensed_desc),
        )
        PrescriptionFilter.COMPLETADAS -> Pair(
            stringResource(R.string.prescriptions_empty_completed_title),
            stringResource(R.string.prescriptions_empty_completed_desc),
        )
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            VividFunctionIconBadge(
                icon = Icons.Outlined.Medication,
                containerColor = AutamedicaTokens.Colors.RxVivid,
                size = 56.dp,
                iconSize = 26.dp,
                cornerRadius = AutamedicaTokens.Radius.Lg,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                text = description,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Button(
                onClick = onRequestConsultation,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                ),
                contentPadding = PaddingValues(horizontal = 24.dp, vertical = 12.dp),
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                Icon(
                    imageVector = Icons.Rounded.CalendarMonth,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.prescriptions_request_consultation),
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PrescriptionDetailBottomSheet(
    prescription: Prescription,
    onDismiss: () -> Unit,
    onOpenPdf: (url: String) -> Unit,
    onCopyCuir: (cuir: String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val doctorText = formatDoctorName(
        rawDoctor = prescription.doctorName,
        fallback = stringResource(R.string.rx_doctor_fallback),
    )
    val dateStr = prescriptionDates(prescription)
    val formattedMedication = formatMedicationName(
        raw = prescription.medicationName,
        fallback = stringResource(R.string.prescriptions_default_medication),
    )
    val downloadablePdfUrl = getDownloadablePdfUrl(prescription.signedPdfUrl, prescription.cuir)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = AutamedicaTokens.Colors.Surface,
        dragHandle = null,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                modifier = Modifier
                    .size(width = 36.dp, height = 4.dp)
                    .clip(AutamedicaTokens.Shapes.Pill)
                    .background(AutamedicaTokens.Colors.BorderStrong),
            )

            Spacer(modifier = Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = formattedMedication,
                        style = AutamedicaTokens.Typography.Title,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        PrescriptionStatusBadge(status = prescription.displayStatus)
                        Text(
                            text = "$doctorText · $dateStr",
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }

                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = stringResource(R.string.prescriptions_close),
                        tint = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            if (!prescription.isExpired && !prescription.isCompleted) Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                ) {
                    Text(
                        text = stringResource(R.string.prescriptions_present_code_pharmacy),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.RxText,
                        letterSpacing = 0.5.sp,
                    )

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                    Box(
                        modifier = Modifier
                            .size(210.dp)
                            .clip(AutamedicaTokens.Shapes.Card)
                            .background(Color.White),
                        contentAlignment = Alignment.Center,
                    ) {
                        QrCodeView(
                            content = prescription.effectiveQrContent,
                            size = 200.dp,
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.VerifiedUser,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxVivid,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        val rxJurisdiction = resolveRegulatoryJurisdiction(
                            countryCode = prescription.countryCode,
                            doctorLicense = prescription.doctorLicense,
                        )
                        Text(
                            text = stringResource(
                                RegulatoryJurisdictionCopy.prescriptionOfficialValidationRes(rxJurisdiction),
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }

                    prescription.cuir?.takeIf { it.isNotBlank() }?.let { cuir ->
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(R.string.prescriptions_cuir_code_label),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                    Text(
                                        text = cuir,
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        maxLines = 2,
                                        overflow = TextOverflow.Clip,
                                        fontFamily = FontFamily.Monospace,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                }
                                OutlinedButton(
                                    onClick = { onCopyCuir(cuir) },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                    shape = AutamedicaTokens.Shapes.Tag,
                                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                                    modifier = Modifier.minimumInteractiveComponentSize(),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.ContentCopy,
                                        contentDescription = stringResource(R.string.prescriptions_copy),
                                        tint = AutamedicaTokens.Colors.RxText,
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(
                                        text = stringResource(R.string.prescriptions_copy),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                }
                            }
                        }
                    }

                    if (downloadablePdfUrl != null) {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                        Button(
                            onClick = { onOpenPdf(downloadablePdfUrl) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp),
                            shape = AutamedicaTokens.Shapes.Card,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.prescriptions_download_recipe_pdf),
                                style = AutamedicaTokens.Typography.BodyStrong,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            HorizontalDivider(color = AutamedicaTokens.Colors.Border)
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = stringResource(R.string.prescriptions_how_to_take_title),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextMuted,
                    letterSpacing = 0.5.sp,
                )

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        if (prescription.dosage.isNotBlank() || prescription.frequency.isNotBlank() || prescription.duration.isNotBlank()) {
                            val posologyText = formatPosologySummary(
                                dosage = prescription.dosage,
                                frequency = prescription.frequency,
                                duration = prescription.duration,
                                everyHoursTemplate = stringResource(R.string.rx_posology_every_hours, "%s"),
                                durationDaysTemplate = stringResource(R.string.rx_posology_duration_days, "%s"),
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Schedule,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.RxVivid,
                                    modifier = Modifier.size(18.dp),
                                )
                                Text(
                                    text = posologyText.ifBlank { prescription.dosage },
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }

                        if (prescription.instructions.isNotBlank()) {
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Surface(
                                shape = AutamedicaTokens.Shapes.Tag,
                                color = AutamedicaTokens.Colors.RxSurface,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(
                                        text = stringResource(R.string.prescriptions_indication_label),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = prescription.instructions,
                                        style = AutamedicaTokens.Typography.Body,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                }
                            }
                        }

                        prescription.diagnosis?.takeIf { it.isNotBlank() }?.let { diag ->
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.prescriptions_diagnosis_format, diag),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }

                        prescription.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = stringResource(R.string.prescriptions_notes_format, notes),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxVivid,
                        modifier = Modifier.size(18.dp),
                    )
                    Column {
                        Text(
                            text = doctorText,
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        prescription.doctorLicense?.takeIf { it.isNotBlank() }?.let { license ->
                            Text(
                                text = stringResource(R.string.prescriptions_license_format, license),
                                style = AutamedicaTokens.Typography.Caption,
                                maxLines = 2,
                                overflow = TextOverflow.Clip,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
        }
    }
}

private data class StatusBadgeStyle(
    val label: String,
    val containerColor: Color,
    val contentColor: Color,
    val borderColor: Color? = null,
)

@Composable
private fun getPrescriptionStatusStyle(status: String): StatusBadgeStyle {
    return when (status.lowercase()) {
        "activa", "active", "sent", "signed", "firmada", "verified_at_provider" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_active),
            containerColor = AutamedicaTokens.Colors.RxSurface,
            contentColor = AutamedicaTokens.Colors.RxText,
        )
        "dispensed", "dispensada", "dispensed_total" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_dispensed),
            containerColor = AutamedicaTokens.Colors.RxSurface,
            contentColor = AutamedicaTokens.Colors.RxText,
        )
        "dispensed_partial" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_partial),
            containerColor = AutamedicaTokens.Colors.WarningSurface,
            contentColor = AutamedicaTokens.Colors.WarningContent,
            borderColor = AutamedicaTokens.Colors.WarningBorder,
        )
        "completed", "completada" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_completed),
            containerColor = AutamedicaTokens.Colors.SurfaceMuted,
            contentColor = AutamedicaTokens.Colors.TextSecondary,
        )
        "expired", "vencida" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_expired),
            containerColor = AutamedicaTokens.Colors.DangerTint,
            contentColor = AutamedicaTokens.Colors.DangerText,
        )
        "cancelled", "cancelada" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_cancelled),
            containerColor = AutamedicaTokens.Colors.DangerTint,
            contentColor = AutamedicaTokens.Colors.DangerText,
        )
        "draft" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_draft),
            containerColor = AutamedicaTokens.Colors.SurfaceMuted,
            contentColor = AutamedicaTokens.Colors.TextMuted,
        )
        "pausada" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_paused),
            containerColor = AutamedicaTokens.Colors.WarningSurface,
            contentColor = AutamedicaTokens.Colors.WarningContent,
            borderColor = AutamedicaTokens.Colors.WarningBorder,
        )
        else -> StatusBadgeStyle(
            label = stringResource(R.string.ui_clinical_prescription),
            containerColor = AutamedicaTokens.Colors.SurfaceMuted,
            contentColor = AutamedicaTokens.Colors.TextMuted,
        )
    }
}

private fun formatMedicationName(raw: String?, fallback: String): String {
    if (raw.isNullOrBlank()) return fallback
    val words = raw.trim().split(Regex("\\s+"))
    return words.joinToString(" ") { word ->
        val lower = word.lowercase()
        when {
            lower in listOf("mg", "ml", "g", "mcg", "ui", "comprimidos", "capsulas", "gotas") -> lower
            word.all { it.isDigit() } -> word
            else -> lower.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.getDefault()) else it.toString() }
        }
    }
}

private fun formatPosologySummary(
    dosage: String?,
    frequency: String?,
    duration: String?,
    everyHoursTemplate: String,
    durationDaysTemplate: String,
): String {
    val parts = mutableListOf<String>()
    val cleanDosage = dosage?.trim().orEmpty()
    if (cleanDosage.isNotBlank()) {
        val formattedDosage = if (cleanDosage.all { it.isDigit() }) "$cleanDosage mg" else cleanDosage
        parts.add(formattedDosage)
    }
    val cleanFreq = frequency?.trim().orEmpty()
    if (cleanFreq.isNotBlank()) {
        val formattedFreq = when {
            cleanFreq.all { it.isDigit() } -> everyHoursTemplate.replace("%s", cleanFreq)
            cleanFreq.startsWith("cada", ignoreCase = true) -> cleanFreq
            else -> cleanFreq
        }
        parts.add(formattedFreq)
    }
    val cleanDuration = duration?.trim().orEmpty()
    if (cleanDuration.isNotBlank()) {
        val formattedDur = if (cleanDuration.all { it.isDigit() }) durationDaysTemplate.replace("%s", cleanDuration) else cleanDuration
        parts.add(formattedDur)
    }
    return parts.joinToString(" · ")
}

private fun formatDoctorName(rawDoctor: String?, fallback: String): String {
    if (rawDoctor.isNullOrBlank()) return fallback
    val trimmed = rawDoctor.trim()
    return when {
        trimmed.startsWith("Dra.", ignoreCase = true) -> trimmed
        trimmed.startsWith("Dr.", ignoreCase = true) -> trimmed
        trimmed.startsWith("Doctora ", ignoreCase = true) -> "Dra. ${trimmed.substring(8).trim()}"
        trimmed.startsWith("Doctor ", ignoreCase = true) -> "Dr. ${trimmed.substring(7).trim()}"
        trimmed.startsWith("Dra ", ignoreCase = true) -> "Dra. ${trimmed.substring(4).trim()}"
        trimmed.startsWith("Dr ", ignoreCase = true) -> "Dr. ${trimmed.substring(3).trim()}"
        else -> trimmed
    }
}

@Composable
private fun prescriptionDates(rx: Prescription): String {
    val issued = formatPrescriptionDate(rx.prescribedDate ?: rx.createdAt)
    val date = rx.expiryDate ?: rx.treatmentEnd ?: return issued
    val label = if (rx.expiryDate != null) R.string.market_rx_expiry else R.string.market_rx_end
    return issued + "\n" + stringResource(label, formatPrescriptionDate(date.toString()))
}

@Composable
private fun formatPrescriptionDate(dateStr: String?): String {
    val currentLocale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    if (dateStr.isNullOrBlank()) return ""
    return runCatching {
        val parsedDate = try {
            OffsetDateTime.parse(dateStr).toLocalDate()
        } catch (_: Exception) {
            try {
                Instant.parse(dateStr).atZone(ZoneId.systemDefault()).toLocalDate()
            } catch (_: Exception) {
                LocalDate.parse(dateStr.take(10))
            }
        }
        parsedDate.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(currentLocale))
    }.getOrElse {
        dateStr
    }
}

private fun getDownloadablePdfUrl(signedPdfUrl: String?, cuir: String?): String? {
    if (!signedPdfUrl.isNullOrBlank()) {
        return signedPdfUrl
    }
    // Fallback: if CUIR exists, provide online verification and PDF portal
    if (!cuir.isNullOrBlank()) {
        return "https://autamedica.com/verify/$cuir"
    }
    return null
}

@Composable
private fun DocumentTabSelector(
    selectedTab: DocumentTab,
    prescriptionsCount: Int,
    certificatesCount: Int,
    ordersCount: Int,
    onSelectTab: (DocumentTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = AutamedicaTokens.Colors.SurfaceMuted,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
                .padding(AutamedicaTokens.Spacing.Xxs),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            DocumentSegmentButton(
                icon = Icons.Outlined.Medication,
                label = stringResource(R.string.docs_tab_prescriptions_short),
                count = prescriptionsCount,
                selected = selectedTab == DocumentTab.RECETAS,
                activeIconColor = AutamedicaTokens.Colors.RxVivid,
                activeSurfaceColor = AutamedicaTokens.Colors.RxSurface,
                activeBorderColor = AutamedicaTokens.Colors.RxBorder,
                activeTextColor = AutamedicaTokens.Colors.RxText,
                onClick = { onSelectTab(DocumentTab.RECETAS) },
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
            DocumentSegmentButton(
                icon = Icons.Outlined.Description,
                label = stringResource(R.string.docs_tab_certificates_short),
                count = certificatesCount,
                selected = selectedTab == DocumentTab.ATESTADOS,
                activeIconColor = AutamedicaTokens.Colors.CertificateVivid,
                activeSurfaceColor = AutamedicaTokens.Colors.CertificateTint,
                activeBorderColor = AutamedicaTokens.Colors.SuccessBorder,
                activeTextColor = AutamedicaTokens.Colors.CertificateText,
                onClick = { onSelectTab(DocumentTab.ATESTADOS) },
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
            DocumentSegmentButton(
                icon = Icons.Outlined.Biotech,
                label = stringResource(R.string.docs_tab_orders_short),
                count = ordersCount,
                selected = selectedTab == DocumentTab.ORDENES,
                activeIconColor = AutamedicaTokens.Colors.OrdersVivid,
                activeSurfaceColor = AutamedicaTokens.Colors.OrdersSurface,
                activeBorderColor = AutamedicaTokens.Colors.OrdersBorder,
                activeTextColor = AutamedicaTokens.Colors.OrdersText,
                onClick = { onSelectTab(DocumentTab.ORDENES) },
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            )
        }
    }
}

@Composable
private fun DocumentSegmentButton(
    icon: ImageVector,
    label: String,
    count: Int,
    selected: Boolean,
    activeIconColor: Color,
    activeSurfaceColor: Color,
    activeBorderColor: Color,
    activeTextColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (selected) activeSurfaceColor else Color.Transparent,
        border = if (selected) BorderStroke(AutamedicaTokens.Sizing.BorderInteractive, activeBorderColor) else null,
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .heightIn(min = 56.dp)
            .clickable(role = Role.Tab, onClick = onClick),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) activeIconColor else AutamedicaTokens.Colors.TextSecondary,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.height(3.dp))
            Text(
                text = if (count > 0) "$label ($count)" else label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (selected) activeTextColor else AutamedicaTokens.Colors.TextSecondary,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun CertificatesContentView(
    certificates: List<MedicalCertificate>,
    isLoading: Boolean,
    error: String?,
    onSelectCertificate: (MedicalCertificate) -> Unit,
    onOpenPdf: (MedicalCertificate) -> Unit,
    onRequestConsultation: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    when {
        isLoading && certificates.isEmpty() -> {
            Box(
                modifier = modifier,
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(
                    color = AutamedicaTokens.Colors.CertificateVivid,
                    strokeWidth = 3.dp,
                )
            }
        }

        error != null && certificates.isEmpty() -> {
            Box(
                modifier = modifier.padding(AutamedicaTokens.Spacing.Lg),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    VividFunctionIconBadge(
                        icon = Icons.Outlined.Description,
                        containerColor = AutamedicaTokens.Colors.Danger,
                        size = 56.dp,
                        iconSize = 26.dp,
                        cornerRadius = AutamedicaTokens.Radius.Lg,
                    )
                    Text(
                        text = stringResource(R.string.prescriptions_cert_error_loading),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = error,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                    Button(
                        onClick = onRetry,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                        ),
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Text(
                            text = stringResource(R.string.prescriptions_retry),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                }
            }
        }

        certificates.isEmpty() -> {
            Box(
                modifier = modifier.padding(AutamedicaTokens.Spacing.Lg),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    VividFunctionIconBadge(
                        icon = Icons.Outlined.Description,
                        containerColor = AutamedicaTokens.Colors.CertificateVivid,
                        size = 56.dp,
                        iconSize = 26.dp,
                        cornerRadius = AutamedicaTokens.Radius.Lg,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = stringResource(R.string.prescriptions_cert_empty_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = stringResource(R.string.prescriptions_cert_empty_desc),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                    Button(
                        onClick = onRequestConsultation,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                        ),
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Text(
                            text = stringResource(R.string.prescriptions_cert_consult_doctor),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                }
            }
        }

        else -> {
            LazyColumn(
                modifier = modifier,
                contentPadding = PaddingValues(
                    start = AutamedicaTokens.Spacing.Md,
                    end = AutamedicaTokens.Spacing.Md,
                    top = AutamedicaTokens.Spacing.Xs,
                    bottom = AutamedicaTokens.Spacing.Lg,
                ),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                items(
                    items = certificates,
                    key = { it.id },
                ) { certificate ->
                    CertificateCard(
                        certificate = certificate,
                        onClick = { onSelectCertificate(certificate) },
                        onOpenPdf = onOpenPdf,
                    )
                }
            }
        }
    }
}

@Composable
private fun CertificateType.localizedDisplayName(): String {
    return when (this) {
        CertificateType.REPOSO_LABORAL -> stringResource(R.string.prescriptions_cert_type_work_rest)
        CertificateType.REPOSO_ESCOLAR -> stringResource(R.string.prescriptions_cert_type_school_rest)
        CertificateType.APTITUD_FISICA -> stringResource(R.string.prescriptions_cert_type_physical_aptitude)
        CertificateType.CONSTANCIA_ATENCION -> stringResource(R.string.prescriptions_cert_type_attendance)
        CertificateType.TRATAMIENTO -> stringResource(R.string.prescriptions_cert_type_treatment)
        CertificateType.OTRO -> stringResource(R.string.prescriptions_cert_type_other)
    }
}

@Composable
private fun formatCertificatePeriod(certificate: MedicalCertificate): String {
    return if (certificate.daysOfRest > 0) {
        val restText = when {
            certificate.daysOfRest == 1 -> stringResource(R.string.prescriptions_cert_rest_1_day)
            certificate.daysOfRest == 2 -> stringResource(R.string.prescriptions_cert_rest_2_days)
            certificate.daysOfRest == 3 -> stringResource(R.string.prescriptions_cert_rest_3_days)
            else -> stringResource(R.string.prescriptions_cert_rest_n_days, certificate.daysOfRest)
        }
        stringResource(R.string.prescriptions_cert_period_from, restText, certificate.startDate)
    } else {
        stringResource(R.string.prescriptions_cert_issued_on, certificate.startDate)
    }
}

@Composable
private fun formatCertificateDaysOfRest(daysOfRest: Int): String {
    return when {
        daysOfRest <= 0 -> stringResource(R.string.prescriptions_cert_rest_none)
        daysOfRest == 1 -> stringResource(R.string.prescriptions_cert_rest_1_day)
        daysOfRest == 2 -> stringResource(R.string.prescriptions_cert_rest_2_days)
        daysOfRest == 3 -> stringResource(R.string.prescriptions_cert_rest_3_days)
        else -> stringResource(R.string.prescriptions_cert_rest_n_days, daysOfRest)
    }
}

@Composable
private fun CertificateCard(
    certificate: MedicalCertificate,
    onClick: () -> Unit,
    onOpenPdf: (MedicalCertificate) -> Unit,
    modifier: Modifier = Modifier,
) {
    val canDownloadPdf = certificate.canDownloadPdf

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.SuccessBorder),
        modifier = modifier
            .fillMaxWidth()
            .clickable { onClick() },
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (certificate.source == "memed_br") {
                        stringResource(R.string.prescriptions_cert_type_other)
                    } else {
                        certificate.certificateType.localizedDisplayName()
                    },
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = when {
                        certificate.providerSignatureReported -> AutamedicaTokens.Colors.RxSurface
                        certificate.isActive -> AutamedicaTokens.Colors.CertificateTint
                        else -> AutamedicaTokens.Colors.SurfaceMuted
                    },
                ) {
                    Text(
                        text = when {
                            certificate.providerSignatureReported -> stringResource(R.string.prescriptions_cert_provider_signature_badge)
                            certificate.isActive -> stringResource(R.string.prescriptions_cert_status_valid)
                            else -> stringResource(R.string.prescriptions_cert_status_expired)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = when {
                            certificate.providerSignatureReported -> AutamedicaTokens.Colors.RxText
                            certificate.isActive -> AutamedicaTokens.Colors.CertificateText
                            else -> AutamedicaTokens.Colors.TextMuted
                        },
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
                    )
                }
            }

            Text(
                text = formatCertificatePeriod(certificate),
                style = AutamedicaTokens.Typography.Body,
                fontWeight = FontWeight.Medium,
                color = AutamedicaTokens.Colors.TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Clip,
            )

            Text(
                text = "${certificate.doctorName ?: stringResource(R.string.prescriptions_default_doctor)}${certificate.doctorLicense?.let { " · $it" } ?: ""}",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Clip,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))

            Surface(
                shape = AutamedicaTokens.Shapes.Tag,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onClick() },
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (certificate.source != "memed_br") {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.QrCode,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.CertificateVivid,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                text = stringResource(R.string.prescriptions_cert_qr_card),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            Text(
                                text = "· ${certificate.cuir.takeLast(8)}",
                                style = AutamedicaTokens.Typography.Caption,
                                fontFamily = FontFamily.Monospace,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    } else {
                        Spacer(modifier = Modifier.width(1.dp))
                    }

                    if (canDownloadPdf) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.CertificateTint,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.SuccessBorder),
                            modifier = Modifier
                                .clip(AutamedicaTokens.Shapes.Tag)
                                .clickable { onOpenPdf(certificate) },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PictureAsPdf,
                                    contentDescription = stringResource(R.string.prescriptions_download_pdf_cd),
                                    tint = AutamedicaTokens.Colors.CertificateText,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = stringResource(R.string.prescriptions_pdf_badge),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.CertificateText,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CertificateDetailBottomSheet(
    certificate: MedicalCertificate,
    onDismiss: () -> Unit,
    onOpenPdf: (MedicalCertificate) -> Unit,
    onCopyCuir: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val canDownloadPdf = certificate.effectivePdfStoragePath != null

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = AutamedicaTokens.Colors.Surface,
        shape = RoundedCornerShape(
            topStart = AutamedicaTokens.Radius.Sheet,
            topEnd = AutamedicaTokens.Radius.Sheet,
        ),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 36.dp)
                .verticalScroll(rememberScrollState()),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = certificate.certificateType.localizedDisplayName(),
                        style = AutamedicaTokens.Typography.Title,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = if (certificate.isActive) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.SurfaceMuted,
                        ) {
                            Text(
                                text = if (certificate.isActive) stringResource(R.string.prescriptions_cert_status_valid) else stringResource(R.string.prescriptions_cert_status_expired),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                color = if (certificate.isActive) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
                            )
                        }
                        Text(
                            text = stringResource(R.string.prescriptions_cert_issued_format, certificate.startDate),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = stringResource(R.string.prescriptions_close),
                        tint = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            if (certificate.source != "memed_br") {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.SuccessBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            text = stringResource(R.string.prescriptions_cert_present_code_institution),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.CertificateText,
                            letterSpacing = 0.5.sp,
                        )
                        Spacer(modifier = Modifier.height(14.dp))

                        QrCodeView(
                            content = certificate.effectiveQrContent,
                            modifier = Modifier
                                .size(210.dp)
                                .background(Color.White, AutamedicaTokens.Shapes.Card),
                            contentDescription = stringResource(R.string.prescriptions_cert_qr_content_desc),
                        )

                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.VerifiedUser,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.CertificateVivid,
                                modifier = Modifier.size(16.dp),
                            )
                            val certJurisdiction = resolveRegulatoryJurisdiction(
                                countryCode = certificate.countryCode,
                                doctorLicense = certificate.doctorLicense,
                            )
                            Text(
                                text = stringResource(
                                    RegulatoryJurisdictionCopy.prescriptionOfficialValidationRes(certJurisdiction),
                                ),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }

                        Spacer(modifier = Modifier.height(14.dp))

                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(R.string.prescriptions_cuir_code_label),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                    Text(
                                        text = certificate.cuir,
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        fontFamily = FontFamily.Monospace,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                }
                                OutlinedButton(
                                    onClick = { onCopyCuir(certificate.cuir) },
                                    shape = AutamedicaTokens.Shapes.Tag,
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.SuccessBorder),
                                    modifier = Modifier.minimumInteractiveComponentSize(),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.ContentCopy,
                                        contentDescription = stringResource(R.string.prescriptions_copy),
                                        tint = AutamedicaTokens.Colors.CertificateText,
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(
                                        text = stringResource(R.string.prescriptions_copy),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.CertificateText,
                                    )
                                }
                            }
                        }

                        if (canDownloadPdf) {
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                            Button(
                                onClick = { onOpenPdf(certificate) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 50.dp),
                                shape = AutamedicaTokens.Shapes.Card,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.CertificateBright,
                                    contentColor = AutamedicaTokens.Colors.TextPrimary,
                                ),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PictureAsPdf,
                                    contentDescription = null,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(R.string.prescriptions_cert_download_pdf),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }
            }

            if (certificate.source == "memed_br" && canDownloadPdf) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                Button(
                    onClick = { onOpenPdf(certificate) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 50.dp),
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.CertificateBright,
                        contentColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.PictureAsPdf,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.prescriptions_cert_download_pdf),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            }

            if (certificate.providerSignatureReported) {
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.prescriptions_cert_provider_signature_note),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = stringResource(R.string.prescriptions_cert_detail_title),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextMuted,
                    letterSpacing = 0.5.sp,
                )

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        if (certificate.daysOfRest > 0) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Outlined.Schedule,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.CertificateVivid,
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = formatCertificateDaysOfRest(certificate.daysOfRest),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                        }

                        val certDiagJurisdiction = resolveRegulatoryJurisdiction(
                            countryCode = certificate.countryCode,
                            doctorLicense = certificate.doctorLicense,
                        )
                        val diagText = when {
                            certificate.hideDiagnosis -> stringResource(
                                RegulatoryJurisdictionCopy.certificateDiagnosisReservedRes(certDiagJurisdiction),
                            )
                            !certificate.diagnosis.isNullOrBlank() -> certificate.diagnosis
                            else -> stringResource(R.string.prescriptions_cert_default_condition)
                        }
                        Text(
                            text = diagText,
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )

                        certificate.observations?.takeIf { it.isNotBlank() }?.let { obs ->
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.prescriptions_cert_observations_format, obs),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .background(AutamedicaTokens.Colors.CertificateTint, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.CertificateVivid,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                    Column {
                        Text(
                            text = certificate.doctorName ?: stringResource(R.string.prescriptions_default_doctor),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        val certFooterJurisdiction = resolveRegulatoryJurisdiction(
                            countryCode = certificate.countryCode,
                            doctorLicense = certificate.doctorLicense,
                        )
                        val licenseText = certificate.doctorLicense?.takeIf { it.isNotBlank() } ?: stringResource(
                            RegulatoryJurisdictionCopy.certificateLicenseVerifiedRes(certFooterJurisdiction),
                        )
                        Text(
                            text = stringResource(R.string.prescriptions_license_format, licenseText),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            }
        }
    }
}
