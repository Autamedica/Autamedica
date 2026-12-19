package com.autamedica.android.presentation.prescriptions

import com.autamedica.android.presentation.theme.AuAccent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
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
import com.autamedica.android.presentation.prescriptions.components.MedicalOrderDetailBottomSheet
import com.autamedica.android.presentation.prescriptions.components.MedicalOrdersContentView
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.PortalPatients
import com.autamedica.android.presentation.theme.PortalPatientsAction
import com.autamedica.android.presentation.theme.PrimaryContainer
import java.io.File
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
    val pt = com.autamedica.android.presentation.health.isPortugueseUi()
    val rxFileLabel = if (pt) "Receita" else "Receta"
    val orderFileLabel = if (pt) "Pedido" else "Orden"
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
        val certFileName = if (certificate.source == "memed_br") "Atestado_${certificate.id.takeLast(8)}.pdf" else "Certificado_${certificate.cuir.ifBlank { certificate.id.take(8) }}.pdf"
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = when (uiState.selectedTab) {
                                DocumentTab.RECETAS -> stringResource(R.string.prescriptions_title)
                                DocumentTab.ATESTADOS -> stringResource(R.string.prescriptions_certificates_title)
                                DocumentTab.ORDENES -> stringResource(R.string.docs_orders_screen_title)
                            },
                            style = MaterialTheme.typography.titleLarge,
                            color = AuTextPrimary,
                            fontWeight = FontWeight.Bold,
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
                            style = MaterialTheme.typography.bodySmall,
                            color = if (hasConfirmedInTab) Color(0xFF0284C7) else AuTextSecondary,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                },
                navigationIcon = {
                    if (showBackButton) {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = stringResource(R.string.prescriptions_back),
                                tint = AuTextPrimary,
                            )
                        }
                    }
                },
                actions = {
                    IconButton(onClick = viewModel::refresh) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = stringResource(R.string.prescriptions_refresh),
                            tint = AuTextSecondary,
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
                                    color = PortalPatientsAction,
                                    strokeWidth = 3.dp,
                                )
                            }
                        }

                        uiState.error != null && uiState.prescriptions.isEmpty() -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f)
                                    .padding(24.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center,
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Medication,
                                        contentDescription = null,
                                        tint = AuDanger,
                                        modifier = Modifier.size(54.dp),
                                    )
                                    Spacer(modifier = Modifier.height(12.dp))
                                    Text(
                                        text = stringResource(R.string.prescriptions_error_loading),
                                        style = MaterialTheme.typography.titleMedium,
                                        color = AuTextPrimary,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(
                                        text = documentsError.orEmpty(),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = AuTextSecondary,
                                        textAlign = TextAlign.Center,
                                    )
                                    Spacer(modifier = Modifier.height(16.dp))
                                    Button(
                                        onClick = viewModel::loadDocuments,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = PortalPatientsAction,
                                            contentColor = Color.White,
                                        ),
                                        shape = CircleShape,
                                    ) {
                                        Text(stringResource(R.string.prescriptions_retry))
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
                                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                items(
                                    items = uiState.filteredPrescriptions,
                                    key = { it.id },
                                ) { prescription ->
                                    PrescriptionCard(
                                        prescription = prescription,
                                        onClick = { viewModel.selectPrescription(prescription) },
                                        onOpenPdf = { pdfUrl -> openPrescriptionPdf(prescription, pdfUrl) },
                                        onCopyCuir = { cuir ->
                                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            val clip = ClipData.newPlainText("CUIR", cuir)
                                            clipboard.setPrimaryClip(clip)
                                            Toast.makeText(context, context.getString(R.string.prescriptions_toast_cuir_copied), Toast.LENGTH_SHORT).show()
                                        },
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
            onCopyCuir = { cuir ->
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                val clip = ClipData.newPlainText("CUIR", cuir)
                clipboard.setPrimaryClip(clip)
                Toast.makeText(context, context.getString(R.string.prescriptions_toast_cuir_copied), Toast.LENGTH_SHORT).show()
            },
        )
    }

    // Detail BottomSheet de Atestados
    uiState.selectedCertificate?.let { selectedCert ->
        CertificateDetailBottomSheet(
            certificate = selectedCert,
            onDismiss = viewModel::clearSelectedCertificate,
            onOpenPdf = onOpenCertificatePdf,
            onCopyCuir = { cuir ->
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                val clip = ClipData.newPlainText("CUIR", cuir)
                clipboard.setPrimaryClip(clip)
                Toast.makeText(context, context.getString(R.string.prescriptions_toast_cuir_copied), Toast.LENGTH_SHORT).show()
            },
        )
    }

    // Detail BottomSheet de Órdenes / Exámenes
    uiState.selectedOrder?.let { selectedOrder ->
        MedicalOrderDetailBottomSheet(
            order = selectedOrder,
            onDismiss = viewModel::clearSelectedOrder,
            onOpenPdf = onOpenOrderPdf,
            onCopyCuir = { cuir ->
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                val clip = ClipData.newPlainText("CUIR", cuir)
                clipboard.setPrimaryClip(clip)
                Toast.makeText(context, context.getString(R.string.prescriptions_toast_cuir_copied), Toast.LENGTH_SHORT).show()
            },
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
            .padding(horizontal = 16.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PrescriptionFilter.entries.forEach { filter ->
            val isSelected = selectedFilter == filter
            Surface(
                onClick = { onSelectFilter(filter) },
                shape = CircleShape,
                color = if (isSelected) PortalPatientsAction else Color.White,
                border = BorderStroke(1.dp, if (isSelected) PortalPatientsAction else AuBorder),
            ) {
                Text(
                    text = filter.localizedLabel(),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                    color = if (isSelected) Color.White else Color(0xFF334155),
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun PrescriptionCard(
    prescription: Prescription,
    onClick: () -> Unit,
    onOpenPdf: (url: String) -> Unit,
    onCopyCuir: (cuir: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val doctorText = formatDoctorName(
        rawDoctor = prescription.doctorName,
        fallback = stringResource(R.string.rx_doctor_fallback),
    )
    val dateStr = prescriptionDates(prescription)
    val downloadablePdfUrl = getDownloadablePdfUrl(prescription.signedPdfUrl, prescription.cuir)
    val formattedMedication = formatMedicationName(prescription.medicationName)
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
        shape = RoundedCornerShape(14.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)), // slate-200
        shadowElevation = 0.5.dp,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
        ) {
            // Fila 1: Nombre del medicamento y Badge de estado
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = formattedMedication,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                    color = Color(0xFF050505),
                    maxLines = 2,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(8.dp))
                PrescriptionStatusBadge(status = prescription.displayStatus)
            }

            // Fila 2: Posología legible (ej. "600 mg · Cada 8 hs · 7 días")
            if (formattedPosology.isNotBlank()) {
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = formattedPosology,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF334155), // slate-700
                    maxLines = 2,
                    overflow = TextOverflow.Clip,
                )
            }

            // Fila 3: Médico y fecha
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = "$doctorText · $dateStr",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF64748B), // slate-500
                maxLines = 2,
                overflow = TextOverflow.Clip,
            )

            Spacer(modifier = Modifier.height(10.dp))

            if (!prescription.isExpired && !prescription.isCompleted) Surface(
                shape = RoundedCornerShape(8.dp),
                color = Color(0xFFF1F5F9), // slate-100
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 7.dp),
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
                            tint = Color(0xFF050505),
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = stringResource(R.string.prescriptions_qr_pharmacy),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFF050505),
                        )
                        prescription.cuir?.takeIf { it.isNotBlank() }?.let { cuir ->
                            Text(
                                text = "· ${cuir.takeLast(8)}",
                                style = MaterialTheme.typography.labelSmall,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Medium,
                                color = Color(0xFF475569),
                            )
                        }
                    }

                    if (downloadablePdfUrl != null) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = PrimaryContainer,
                            modifier = Modifier.clickable { onOpenPdf(downloadablePdfUrl) },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PictureAsPdf,
                                    contentDescription = stringResource(R.string.prescriptions_download_pdf_cd),
                                    tint = PortalPatientsAction,
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = stringResource(R.string.prescriptions_pdf_badge),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = PortalPatientsAction,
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
        shape = CircleShape,
        color = style.containerColor,
        modifier = modifier,
    ) {
        Text(
            text = style.label,
            color = style.contentColor,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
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
            .padding(horizontal = 24.dp, vertical = 48.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Surface(
                shape = CircleShape,
                color = Color(0xFFF5F5F5), // neutral-100
                modifier = Modifier.size(80.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Outlined.Medication,
                        contentDescription = null,
                        tint = Color(0xFFA3A3A3), // neutral-400
                        modifier = Modifier.size(40.dp),
                    )
                }
            }

            Spacer(modifier = Modifier.height(20.dp))

            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = PortalPatientsAction,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = description,
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFF737373), // neutral-500
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 16.dp),
            )

            Spacer(modifier = Modifier.height(24.dp))

            Button(
                onClick = onRequestConsultation,
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = PortalPatientsAction, // neutral-900
                    contentColor = Color.White,
                ),
                contentPadding = PaddingValues(horizontal = 24.dp, vertical = 14.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.CalendarMonth,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = stringResource(R.string.prescriptions_request_consultation),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Medium,
                    color = Color.White,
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
    val formattedMedication = formatMedicationName(prescription.medicationName)
    val downloadablePdfUrl = getDownloadablePdfUrl(prescription.signedPdfUrl, prescription.cuir)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = AuSurface,
        dragHandle = null,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Indicador de arrastre superior
            Box(
                modifier = Modifier
                    .size(width = 36.dp, height = 4.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(AuTextTertiary.copy(alpha = 0.4f)),
            )

            Spacer(modifier = Modifier.height(14.dp))

            // Encabezado: Nombre del medicamento en grande + Estado + Cerrar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = formattedMedication,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        fontSize = 20.sp,
                        color = Color(0xFF050505),
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PrescriptionStatusBadge(status = prescription.displayStatus)
                        Text(
                            text = "$doctorText · $dateStr",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF64748B),
                        )
                    }
                }

                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = stringResource(R.string.prescriptions_close),
                        tint = AuTextSecondary,
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ─────────────────────────────────────────────────────────────
            if (!prescription.isExpired && !prescription.isCompleted) Surface(
                shape = RoundedCornerShape(16.dp),
                color = Color.White,
                border = BorderStroke(1.5.dp, Color(0xFFE2E8F0)), // slate-200
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(16.dp),
                ) {
                    Text(
                        text = stringResource(R.string.prescriptions_present_code_pharmacy),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF0284C7), // sky-600
                        letterSpacing = 0.5.sp,
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    // QR Code centrado y de alto contraste
                    Box(
                        modifier = Modifier
                            .size(210.dp)
                            .clip(RoundedCornerShape(12.dp))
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
                            tint = AuAccent,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        val rxJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
                            countryCode = prescription.countryCode,
                            doctorLicense = prescription.doctorLicense,
                        )
                        Text(
                            text = stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .prescriptionOfficialValidationRes(rxJurisdiction)
                            ),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF050505),
                        )
                    }

                    // Caja de CUIR grande y legible con botón copiar
                    prescription.cuir?.takeIf { it.isNotBlank() }?.let { cuir ->
                        Spacer(modifier = Modifier.height(12.dp))
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Color(0xFFF8FAFC), // slate-50
                            border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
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
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = Color(0xFF64748B),
                                        fontSize = 10.sp,
                                    )
                                    Text(
                                        text = cuir,
                                        style = MaterialTheme.typography.titleMedium,
                                        maxLines = 2,
                                        overflow = TextOverflow.Clip,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.Bold,
                                        color = Color(0xFF050505),
                                    )
                                }
                                OutlinedButton(
                                    onClick = { onCopyCuir(cuir) },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                    shape = RoundedCornerShape(8.dp),
                                    border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.ContentCopy,
                                        contentDescription = stringResource(R.string.prescriptions_copy),
                                        tint = Color(0xFF334155),
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(
                                        text = stringResource(R.string.prescriptions_copy),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFF334155),
                                    )
                                }
                            }
                        }
                    }

                    // Botón de PDF oficial si está disponible
                    if (downloadablePdfUrl != null) {
                        Spacer(modifier = Modifier.height(16.dp))
                        Button(
                            onClick = { onOpenPdf(downloadablePdfUrl) },
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFFDC2626),
                                contentColor = Color.White,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = stringResource(R.string.prescriptions_download_recipe_pdf),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(20.dp))
            HorizontalDivider(color = AuBorder, thickness = 0.5.dp)
            Spacer(modifier = Modifier.height(16.dp))

            // ─────────────────────────────────────────────────────────────
            // SECCIÓN SECUNDARIA: INDICACIONES MÉDICAS (CÓMO TOMARLO)
            // ─────────────────────────────────────────────────────────────
            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = stringResource(R.string.prescriptions_how_to_take_title),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF64748B),
                    letterSpacing = 0.5.sp,
                )

                Spacer(modifier = Modifier.height(8.dp))

                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        // Dosis y posología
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
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Schedule,
                                    contentDescription = null,
                                    tint = Color(0xFF0284C7),
                                    modifier = Modifier.size(18.dp),
                                )
                                Text(
                                    text = posologyText.ifBlank { prescription.dosage },
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color(0xFF050505),
                                )
                            }
                        }

                        // Indicaciones de administración
                        if (prescription.instructions.isNotBlank()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = Color(0xFFF0F9FF),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(
                                        text = stringResource(R.string.prescriptions_indication_label),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = Color(0xFF0369A1),
                                        fontSize = 10.sp,
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = prescription.instructions,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = Color(0xFF0C4A6E),
                                    )
                                }
                            }
                        }

                        // Diagnóstico si existe
                        prescription.diagnosis?.takeIf { it.isNotBlank() }?.let { diag ->
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = stringResource(R.string.prescriptions_diagnosis_format, diag),
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFF64748B),
                            )
                        }

                        // Notas si existen
                        prescription.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = stringResource(R.string.prescriptions_notes_format, notes),
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFF64748B),
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            // Tarjeta del médico tratante
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = Color.White,
                border = BorderStroke(0.5.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CheckCircle,
                        contentDescription = null,
                        tint = AuAccent,
                        modifier = Modifier.size(18.dp),
                    )
                    Column {
                        Text(
                            text = doctorText,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = AuTextPrimary,
                        )
                        prescription.doctorLicense?.takeIf { it.isNotBlank() }?.let { license ->
                            Text(
                                text = stringResource(R.string.prescriptions_license_format, license),
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 2,
                                overflow = TextOverflow.Clip,
                                color = AuTextSecondary,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers de Formato y Estilo Visual
// ─────────────────────────────────────────────────────────────────────────────

private data class StatusBadgeStyle(
    val label: String,
    val containerColor: Color,
    val contentColor: Color,
)

@Composable
private fun getPrescriptionStatusStyle(status: String): StatusBadgeStyle {
    return when (status.lowercase()) {
        "activa", "active", "sent", "signed", "firmada", "verified_at_provider" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_active),
            containerColor = Color(0xFFE0F2FE),
            contentColor = Color(0xFF0284C7),
        )
        "dispensed", "dispensada", "dispensed_total" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_dispensed),
            containerColor = Color(0xFFE0F2FE), // sky-100
            contentColor = Color(0xFF0369A1), // sky-700
        )
        "dispensed_partial" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_partial),
            containerColor = Color(0xFFFEF3C7), // amber-100
            contentColor = Color(0xFFB45309), // amber-700
        )
        "completed", "completada" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_completed),
            containerColor = Color(0xFFF1F5F9), // slate-100
            contentColor = Color(0xFF475569), // slate-600
        )
        "expired", "vencida" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_expired),
            containerColor = Color(0xFFFEE2E2), // red-100
            contentColor = Color(0xFFB91C1C), // red-700
        )
        "cancelled", "cancelada" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_cancelled),
            containerColor = Color(0xFFFEE2E2),
            contentColor = Color(0xFFB91C1C),
        )
        "draft" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_draft),
            containerColor = Color(0xFFF1F5F9),
            contentColor = Color(0xFF64748B),
        )
        "pausada" -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_paused),
            containerColor = Color(0xFFFEF3C7),
            contentColor = Color(0xFFB45309),
        )
        else -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_title),
            containerColor = Color(0xFFF1F5F9),
            contentColor = Color(0xFF64748B),
        )
    }
}

private fun formatMedicationName(raw: String?): String {
    if (raw.isNullOrBlank()) return "Prescripción médica"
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
    everyHoursTemplate: String = "Cada %s hs",
    durationDaysTemplate: String = "%s días",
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

private fun formatDoctorName(rawDoctor: String?, fallback: String = "Dr. Médico Tratante"): String {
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
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Min)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        DocumentSegmentButton(
            icon = Icons.Outlined.Medication,
            label = stringResource(R.string.docs_tab_prescriptions_short),
            count = prescriptionsCount,
            selected = selectedTab == DocumentTab.RECETAS,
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
            onClick = { onSelectTab(DocumentTab.ORDENES) },
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
        )
    }
}

@Composable
private fun DocumentSegmentButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    count: Int,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (selected) PortalPatientsAction else Color.White,
        border = BorderStroke(1.dp, if (selected) PortalPatientsAction else AuBorder),
        shadowElevation = if (selected) 1.dp else 0.dp,
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 6.dp, vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) Color.White else PortalPatientsAction,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = if (count > 0) "$label ($count)" else label,
                style = MaterialTheme.typography.labelMedium,
                fontSize = 11.5.sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (selected) Color.White else AuTextPrimary,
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
                    color = PortalPatientsAction,
                    strokeWidth = 3.dp,
                )
            }
        }

        error != null && certificates.isEmpty() -> {
            Box(
                modifier = modifier.padding(24.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Description,
                        contentDescription = null,
                        tint = AuDanger,
                        modifier = Modifier.size(54.dp),
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = stringResource(R.string.prescriptions_cert_error_loading),
                        style = MaterialTheme.typography.titleMedium,
                        color = AuTextPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = error,
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(
                        onClick = onRetry,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = PortalPatientsAction,
                            contentColor = Color.White,
                        ),
                        shape = CircleShape,
                    ) {
                        Text(stringResource(R.string.prescriptions_retry))
                    }
                }
            }
        }

        certificates.isEmpty() -> {
            Box(
                modifier = modifier.padding(24.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Description,
                        contentDescription = null,
                        tint = Color(0xFF94A3B8),
                        modifier = Modifier.size(52.dp),
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = stringResource(R.string.prescriptions_cert_empty_title),
                        style = MaterialTheme.typography.titleMedium,
                        color = Color(0xFF050505),
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = stringResource(R.string.prescriptions_cert_empty_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFF64748B),
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(
                        onClick = onRequestConsultation,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF0284C7),
                            contentColor = Color.White,
                        ),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Text(stringResource(R.string.prescriptions_cert_consult_doctor))
                    }
                }
            }
        }

        else -> {
            LazyColumn(
                modifier = modifier,
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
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
        shape = RoundedCornerShape(16.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        shadowElevation = 1.dp,
        modifier = modifier
            .fillMaxWidth()
            .clickable { onClick() },
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
        ) {
            // Fila 1: Tipo de certificado y Badge de estado
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (certificate.source == "memed_br") "Atestado médico" else certificate.certificateType.localizedDisplayName(),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                    color = Color(0xFF050505),
                    maxLines = 2,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = when { certificate.providerSignatureReported -> Color(0xFFE0F2FE); certificate.isActive -> Color(0xFFE0F2FE); else -> Color(0xFFF1F5F9) },
                ) {
                    Text(
                        text = when { certificate.providerSignatureReported -> stringResource(R.string.market_rx_signed); certificate.isActive -> stringResource(R.string.prescriptions_cert_status_valid); else -> stringResource(R.string.prescriptions_cert_status_expired) },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = when { certificate.providerSignatureReported -> Color(0xFF0369A1); certificate.isActive -> Color(0xFF0284C7); else -> Color(0xFF64748B) },
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }

            // Fila 2: Período o Días de reposo
            Spacer(modifier = Modifier.height(3.dp))
            Text(
                text = formatCertificatePeriod(certificate),
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = Color(0xFF334155),
                maxLines = 2,
                overflow = TextOverflow.Clip,
            )

            // Fila 3: Médico
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = "${certificate.doctorName ?: stringResource(R.string.prescriptions_default_doctor)}${certificate.doctorLicense?.let { " · $it" } ?: ""}",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF64748B),
                maxLines = 2,
                overflow = TextOverflow.Clip,
            )

            Spacer(modifier = Modifier.height(8.dp))

            // Fila 4: Banda de acción
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = Color(0xFFF1F5F9),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onClick() },
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 7.dp),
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
                            tint = Color(0xFF050505),
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = stringResource(R.string.prescriptions_cert_qr_card),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFF050505),
                        )
                        Text(
                            text = "· ${certificate.cuir.takeLast(8)}",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Medium,
                            color = Color(0xFF475569),
                        )
                    }
                    }

                    if (canDownloadPdf) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = PrimaryContainer,
                            modifier = Modifier.clickable { onOpenPdf(certificate) },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PictureAsPdf,
                                    contentDescription = stringResource(R.string.prescriptions_download_pdf_cd),
                                    tint = PortalPatientsAction,
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = stringResource(R.string.prescriptions_pdf_badge),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = PortalPatientsAction,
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
        containerColor = Color(0xFFF8FAFC),
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 36.dp)
                .verticalScroll(rememberScrollState()),
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = certificate.certificateType.localizedDisplayName(),
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF050505),
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = if (certificate.isActive) Color(0xFFE0F2FE) else Color(0xFFF1F5F9),
                        ) {
                            Text(
                                text = if (certificate.isActive) stringResource(R.string.prescriptions_cert_status_valid) else stringResource(R.string.prescriptions_cert_status_expired),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (certificate.isActive) Color(0xFF0284C7) else Color(0xFF64748B),
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            )
                        }
                        Text(
                            text = stringResource(R.string.prescriptions_cert_issued_format, certificate.startDate),
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF64748B),
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = stringResource(R.string.prescriptions_close),
                        tint = Color(0xFF64748B),
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Memed atestados use the provider PDF, not an AutaMedica QR/signature.
            if (certificate.source != "memed_br") {
                Surface(
                shape = RoundedCornerShape(20.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                shadowElevation = 2.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = stringResource(R.string.prescriptions_cert_present_code_institution),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF0284C7),
                        letterSpacing = 0.5.sp,
                    )
                    Spacer(modifier = Modifier.height(14.dp))

                    QrCodeView(
                        content = certificate.effectiveQrContent,
                        modifier = Modifier
                            .size(210.dp)
                            .background(Color.White, RoundedCornerShape(12.dp)),
                        contentDescription = stringResource(R.string.prescriptions_cert_qr_content_desc),
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.VerifiedUser,
                            contentDescription = null,
                            tint = Color(0xFF0284C7),
                            modifier = Modifier.size(16.dp),
                        )
                        val certJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
                            countryCode = certificate.countryCode,
                            doctorLicense = certificate.doctorLicense,
                        )
                        Text(
                            text = stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .prescriptionOfficialValidationRes(certJurisdiction)
                            ),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF050505),
                        )
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    // CUIR
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Color(0xFFF8FAFC),
                        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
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
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF64748B),
                                )
                                Text(
                                    text = certificate.cuir,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF050505),
                                )
                            }
                            OutlinedButton(
                                onClick = { onCopyCuir(certificate.cuir) },
                                shape = RoundedCornerShape(8.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.ContentCopy,
                                    contentDescription = stringResource(R.string.prescriptions_copy),
                                    modifier = Modifier.size(14.dp),
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = stringResource(R.string.prescriptions_copy),
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                        }
                    }

                    // Botón Descargar PDF
                    if (canDownloadPdf) {
                        Spacer(modifier = Modifier.height(16.dp))
                        Button(
                            onClick = { onOpenPdf(certificate) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFFDC2626),
                                contentColor = Color.White,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = stringResource(R.string.prescriptions_cert_download_pdf),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }

            }

            if (certificate.source == "memed_br" && canDownloadPdf) {
                Spacer(modifier = Modifier.height(16.dp))
                Button(
                    onClick = { onOpenPdf(certificate) },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFDC2626),
                        contentColor = Color.White,
                    ),
                ) {
                    Icon(imageVector = Icons.Outlined.PictureAsPdf, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(text = stringResource(R.string.prescriptions_cert_download_pdf), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                }
            }

            if (certificate.providerSignatureReported) {
                Text(
                    text = stringResource(R.string.market_rx_provider_note),
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF475569),
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }

            Spacer(modifier = Modifier.height(20.dp))

            // Detalle Médico
            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = stringResource(R.string.prescriptions_cert_detail_title),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF64748B),
                    letterSpacing = 0.5.sp,
                )

                Spacer(modifier = Modifier.height(8.dp))

                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        if (certificate.daysOfRest > 0) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Outlined.Schedule,
                                    contentDescription = null,
                                    tint = Color(0xFF0284C7),
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = formatCertificateDaysOfRest(certificate.daysOfRest),
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF050505),
                                )
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                        }

                        val certDiagJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
                            countryCode = certificate.countryCode,
                            doctorLicense = certificate.doctorLicense,
                        )
                        val diagText = when {
                            certificate.hideDiagnosis -> stringResource(
                                com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                    .certificateDiagnosisReservedRes(certDiagJurisdiction)
                            )
                            !certificate.diagnosis.isNullOrBlank() -> certificate.diagnosis
                            else -> stringResource(R.string.prescriptions_cert_default_condition)
                        }
                        Text(
                            text = diagText,
                            style = MaterialTheme.typography.bodyMedium,
                            color = Color(0xFF334155),
                        )

                        certificate.observations?.takeIf { it.isNotBlank() }?.let { obs ->
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = stringResource(R.string.prescriptions_cert_observations_format, obs),
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFF64748B),
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Profesional firmante
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .background(Color(0xFFEFF6FF), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            tint = Color(0xFF0284C7),
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Column {
                        Text(
                            text = certificate.doctorName ?: stringResource(R.string.prescriptions_default_doctor),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFF050505),
                        )
                        val certFooterJurisdiction = com.autamedica.android.domain.model.resolveRegulatoryJurisdiction(
                            countryCode = certificate.countryCode,
                            doctorLicense = certificate.doctorLicense,
                        )
                        val licenseText = certificate.doctorLicense?.takeIf { it.isNotBlank() } ?: stringResource(
                            com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
                                .certificateLicenseVerifiedRes(certFooterJurisdiction)
                        )
                        Text(
                            text = stringResource(R.string.prescriptions_license_format, licenseText),
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF64748B),
                        )
                    }
                }
            }
        }
    }
}
