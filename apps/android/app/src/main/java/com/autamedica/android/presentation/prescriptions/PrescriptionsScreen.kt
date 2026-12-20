package com.autamedica.android.presentation.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Info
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.prescriptions.components.MedicalOrderDetailBottomSheet
import com.autamedica.android.presentation.prescriptions.components.MedicalOrdersContentView
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

private val SkyPrimary: Color = AuAccent // #0EA5E9
private val OnSkyPrimary: Color = AutamedicaTokens.Colors.TextPrimary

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
    var expandedPrescriptionId by remember { mutableStateOf<String?>(null) }

    val sortedFilteredPrescriptions = remember(uiState.filteredPrescriptions) {
        PatientDocumentMomentPolicy.sortPrescriptions(uiState.filteredPrescriptions)
    }
    val (usablePrescriptions, historyPrescriptions) = remember(sortedFilteredPrescriptions) {
        sortedFilteredPrescriptions.partition { PatientDocumentMomentPolicy.resolvePrescription(it).isUsable }
    }
    val usableRxCount = remember(uiState.prescriptions) {
        PatientDocumentMomentPolicy.countUsablePrescriptions(uiState.prescriptions)
    }
    val usableCertCount = remember(uiState.certificates) {
        PatientDocumentMomentPolicy.countUsableCertificates(uiState.certificates)
    }
    val usableOrderCount = remember(uiState.orders) {
        PatientDocumentMomentPolicy.countUsableOrders(uiState.orders)
    }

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
                                modifier = Modifier.semantics { heading() },
                            )
                            val (subtitle, hasUsableInTab) = when (uiState.selectedTab) {
                                DocumentTab.RECETAS -> {
                                    val text = if (usableRxCount > 0) {
                                        if (usableRxCount == 1) stringResource(R.string.prescriptions_active_count_one, usableRxCount)
                                        else stringResource(R.string.prescriptions_active_count_many, usableRxCount)
                                    } else {
                                        stringResource(R.string.prescriptions_no_pending)
                                    }
                                    text to (usableRxCount > 0)
                                }
                                DocumentTab.ATESTADOS -> {
                                    val text = if (usableCertCount > 0) {
                                        if (usableCertCount == 1) stringResource(R.string.prescriptions_cert_valid_count_one, usableCertCount)
                                        else stringResource(R.string.prescriptions_cert_valid_count_many, usableCertCount)
                                    } else {
                                        stringResource(R.string.prescriptions_cert_none_issued)
                                    }
                                    text to (usableCertCount > 0)
                                }
                                DocumentTab.ORDENES -> {
                                    val text = if (usableOrderCount > 0) {
                                        if (usableOrderCount == 1) stringResource(R.string.docs_orders_active_count_one, usableOrderCount)
                                        else stringResource(R.string.docs_orders_active_count_many, usableOrderCount)
                                    } else {
                                        stringResource(R.string.docs_orders_none_issued)
                                    }
                                    text to (usableOrderCount > 0)
                                }
                            }
                            Text(
                                text = subtitle,
                                style = AutamedicaTokens.Typography.Caption,
                                color = if (hasUsableInTab) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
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
                DocumentTabSelector(
                    selectedTab = uiState.selectedTab,
                    prescriptionsCount = uiState.prescriptions.size,
                    certificatesCount = uiState.certificates.size,
                    ordersCount = uiState.orders.size,
                    onSelectTab = viewModel::selectTab,
                )

                when (uiState.selectedTab) {
                    DocumentTab.RECETAS -> {
                        PrescriptionsFilterChips(
                            selectedFilter = uiState.selectedFilter,
                            onSelectFilter = viewModel::setFilter,
                        )

                        when {
                            uiState.isLoading && uiState.prescriptions.isEmpty() -> {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .weight(1f)
                                        .semantics { liveRegion = LiveRegionMode.Polite },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                    ) {
                                        CircularProgressIndicator(
                                            color = SkyPrimary,
                                            strokeWidth = 3.dp,
                                        )
                                        Text(
                                            text = stringResource(R.string.prescriptions_loading),
                                            style = AutamedicaTokens.Typography.Body,
                                            color = AutamedicaTokens.Colors.TextSecondary,
                                        )
                                    }
                                }
                            }

                            uiState.error != null && uiState.prescriptions.isEmpty() -> {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .weight(1f)
                                        .padding(AutamedicaTokens.Spacing.Lg)
                                        .semantics { liveRegion = LiveRegionMode.Assertive },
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
                                            modifier = Modifier.semantics { heading() },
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
                                                containerColor = SkyPrimary,
                                                contentColor = OnSkyPrimary,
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

                            sortedFilteredPrescriptions.isEmpty() -> {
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
                                    if (usablePrescriptions.isNotEmpty()) {
                                        item(key = "rx_section_active") {
                                            Text(
                                                text = stringResource(R.string.prescriptions_section_active, usablePrescriptions.size),
                                                style = AutamedicaTokens.Typography.Caption,
                                                fontWeight = FontWeight.Bold,
                                                color = AutamedicaTokens.Colors.RxText,
                                                modifier = Modifier
                                                    .padding(top = AutamedicaTokens.Spacing.Xxs)
                                                    .semantics { heading() },
                                            )
                                        }
                                        items(
                                            items = usablePrescriptions,
                                            key = { it.id },
                                        ) { prescription ->
                                            PrescriptionCard(
                                                prescription = prescription,
                                                expanded = expandedPrescriptionId == prescription.id,
                                                onToggleExpand = {
                                                    expandedPrescriptionId = PatientDocumentMomentPolicy.toggleExpandedId(
                                                        expandedPrescriptionId,
                                                        prescription.id,
                                                    )
                                                },
                                                onOpenDetailSheet = { viewModel.selectPrescription(prescription) },
                                                onOpenPdf = { pdfUrl -> openPrescriptionPdf(prescription, pdfUrl) },
                                                onRequestConsultation = onRequestConsultation,
                                            )
                                        }
                                    }

                                    if (historyPrescriptions.isNotEmpty()) {
                                        item(key = "rx_section_history") {
                                            Text(
                                                text = stringResource(R.string.prescriptions_section_history, historyPrescriptions.size),
                                                style = AutamedicaTokens.Typography.Caption,
                                                fontWeight = FontWeight.Bold,
                                                color = AutamedicaTokens.Colors.TextMuted,
                                                modifier = Modifier
                                                    .padding(top = AutamedicaTokens.Spacing.Xs)
                                                    .semantics { heading() },
                                            )
                                        }
                                        items(
                                            items = historyPrescriptions,
                                            key = { it.id },
                                        ) { prescription ->
                                            PrescriptionCard(
                                                prescription = prescription,
                                                expanded = expandedPrescriptionId == prescription.id,
                                                onToggleExpand = {
                                                    expandedPrescriptionId = PatientDocumentMomentPolicy.toggleExpandedId(
                                                        expandedPrescriptionId,
                                                        prescription.id,
                                                    )
                                                },
                                                onOpenDetailSheet = { viewModel.selectPrescription(prescription) },
                                                onOpenPdf = { pdfUrl -> openPrescriptionPdf(prescription, pdfUrl) },
                                                onRequestConsultation = onRequestConsultation,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    DocumentTab.ATESTADOS -> {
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

    uiState.selectedPrescription?.let { selected ->
        PrescriptionDetailBottomSheet(
            prescription = selected,
            onDismiss = viewModel::clearSelectedPrescription,
            onOpenPdf = { pdfUrl -> openPrescriptionPdf(selected, pdfUrl) },
            onCopyCuir = copyCode,
            onRequestConsultation = onRequestConsultation,
        )
    }

    uiState.selectedCertificate?.let { selectedCert ->
        CertificateDetailBottomSheet(
            certificate = selectedCert,
            onDismiss = viewModel::clearSelectedCertificate,
            onOpenPdf = onOpenCertificatePdf,
            onCopyCuir = copyCode,
            onRequestConsultation = onRequestConsultation,
        )
    }

    uiState.selectedOrder?.let { selectedOrder ->
        MedicalOrderDetailBottomSheet(
            order = selectedOrder,
            onDismiss = viewModel::clearSelectedOrder,
            onOpenPdf = onOpenOrderPdf,
            onCopyCuir = copyCode,
            onRequestConsultation = onRequestConsultation,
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
    val selectedStateLabel = stringResource(R.string.prescriptions_state_selected)
    val unselectedStateLabel = stringResource(R.string.prescriptions_state_unselected)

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
                color = if (isSelected) SkyPrimary else AutamedicaTokens.Colors.Surface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    if (isSelected) SkyPrimary else AutamedicaTokens.Colors.BorderInteractive,
                ),
                modifier = Modifier
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .semantics {
                        selected = isSelected
                        stateDescription = if (isSelected) selectedStateLabel else unselectedStateLabel
                    },
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = filter.localizedLabel(),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                        color = if (isSelected) OnSkyPrimary else AutamedicaTokens.Colors.TextSecondary,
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
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenDetailSheet: () -> Unit,
    onOpenPdf: (url: String) -> Unit,
    onRequestConsultation: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val moment = remember(prescription) { PatientDocumentMomentPolicy.resolvePrescription(prescription) }
    val doctorText = formatDoctorName(
        rawDoctor = prescription.doctorName,
        fallback = stringResource(R.string.rx_doctor_fallback),
    )
    val issuedFormatted = formatPrescriptionDate(moment.issuedDateIso)
    val validityFormatted = moment.validityDate?.let { formatPrescriptionDate(it.toString()) }.orEmpty()
    val downloadablePdfUrl = if (moment.canDownloadPdf) {
        getDownloadablePdfUrl(prescription.signedPdfUrl, prescription.cuir)
    } else {
        null
    }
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
    val cardStateLabel = if (moment.isUsable) {
        stringResource(R.string.prescriptions_state_usable)
    } else {
        stringResource(R.string.prescriptions_state_not_usable)
    }
    val expandStateLabel = if (expanded) {
        stringResource(R.string.prescriptions_state_expanded)
    } else {
        stringResource(R.string.prescriptions_state_collapsed)
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { stateDescription = cardStateLabel },
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = if (moment.isUsable) AutamedicaTokens.Colors.Surface else AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (moment.isUsable) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .padding(vertical = 2.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = formattedMedication,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = if (moment.isUsable) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                PrescriptionStatusBadge(moment = moment)
            }

            if (issuedFormatted.isNotBlank() || validityFormatted.isNotBlank()) {
                DocumentDatesStrip(
                    issuedLabel = issuedFormatted.takeIf { it.isNotBlank() }?.let {
                        stringResource(R.string.prescriptions_date_issued, it)
                    },
                    validityLabel = validityFormatted.takeIf { it.isNotBlank() }?.let {
                        when {
                            moment.validityIsExpiry && moment.kind == PrescriptionMomentKind.EXPIRED ->
                                stringResource(R.string.prescriptions_date_expired_on, it)
                            moment.validityIsExpiry ->
                                stringResource(R.string.prescriptions_date_valid_until, it)
                            else ->
                                stringResource(R.string.prescriptions_date_treatment_end, it)
                        }
                    },
                    isUsable = moment.isUsable,
                    isDangerDate = moment.kind == PrescriptionMomentKind.EXPIRED,
                )
            }

            if (formattedPosology.isNotBlank()) {
                Text(
                    text = formattedPosology,
                    style = AutamedicaTokens.Typography.Body,
                    fontWeight = FontWeight.Medium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = if (expanded) Int.MAX_VALUE else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Text(
                text = doctorText,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .semantics { stateDescription = expandStateLabel }
                    .padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (expanded) {
                        stringResource(R.string.prescriptions_toggle_hide_detail)
                    } else {
                        stringResource(R.string.prescriptions_toggle_show_detail)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.RxText,
                )
                Icon(
                    imageVector = if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(visible = expanded) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Xxs),
                ) {
                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                    if (prescription.instructions.isNotBlank()) {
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
                        Text(
                            text = stringResource(R.string.prescriptions_diagnosis_format, diag),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    prescription.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                        Text(
                            text = stringResource(R.string.prescriptions_notes_format, notes),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    prescription.doctorLicense?.takeIf { it.isNotBlank() }?.let { license ->
                        Text(
                            text = stringResource(R.string.prescriptions_license_format, license),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                    if (moment.canDownloadPdf && downloadablePdfUrl != null) {
                        OutlinedButton(
                            onClick = { onOpenPdf(downloadablePdfUrl) },
                            shape = AutamedicaTokens.Shapes.Pill,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.BorderInteractive,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.prescriptions_action_open_pdf),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    }
                }
            }

            if (moment.isUsable) {
                Button(
                    onClick = onOpenDetailSheet,
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = SkyPrimary,
                        contentColor = OnSkyPrimary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.QrCode,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.prescriptions_action_use_pharmacy),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            } else {
                PrescriptionNotUsableBanner(moment = moment)
                if (moment.canRequestNewConsultation) {
                    OutlinedButton(
                        onClick = onRequestConsultation,
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.prescriptions_action_request_new),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DocumentDatesStrip(
    issuedLabel: String?,
    validityLabel: String?,
    isUsable: Boolean,
    isDangerDate: Boolean = false,
) {
    val bgColor = when {
        isDangerDate -> AutamedicaTokens.Colors.DangerSurface
        isUsable -> AutamedicaTokens.Colors.RxSurface
        else -> AutamedicaTokens.Colors.SurfaceMuted
    }
    val contentColor = when {
        isDangerDate -> AutamedicaTokens.Colors.DangerText
        isUsable -> AutamedicaTokens.Colors.RxText
        else -> AutamedicaTokens.Colors.TextSecondary
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = bgColor,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            if (!issuedLabel.isNullOrBlank()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CalendarMonth,
                        contentDescription = null,
                        tint = contentColor,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = issuedLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = contentColor,
                    )
                }
            }
            if (!validityLabel.isNullOrBlank()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Schedule,
                        contentDescription = null,
                        tint = contentColor,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = validityLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = contentColor,
                    )
                }
            }
        }
    }
}

private data class StatusBadgeStyle(
    val label: String,
    val containerColor: Color,
    val contentColor: Color,
    val icon: ImageVector,
    val borderColor: Color? = null,
)

@Composable
private fun PrescriptionStatusBadge(
    moment: PrescriptionMoment,
    modifier: Modifier = Modifier,
) {
    val style = when (moment.kind) {
        PrescriptionMomentKind.ACTIVE -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_active),
            containerColor = AutamedicaTokens.Colors.SuccessSurface,
            contentColor = AutamedicaTokens.Colors.SuccessText,
            icon = Icons.Rounded.CheckCircle,
            borderColor = AutamedicaTokens.Colors.SuccessBorder,
        )
        PrescriptionMomentKind.PARTIAL_DISPENSED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_partial),
            containerColor = AutamedicaTokens.Colors.RxSurface,
            contentColor = AutamedicaTokens.Colors.RxText,
            icon = Icons.Outlined.Info,
            borderColor = AutamedicaTokens.Colors.RxBorder,
        )
        PrescriptionMomentKind.DISPENSED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_dispensed),
            containerColor = AutamedicaTokens.Colors.SurfaceMuted,
            contentColor = AutamedicaTokens.Colors.TextSecondary,
            icon = Icons.Rounded.CheckCircle,
            borderColor = AutamedicaTokens.Colors.Border,
        )
        PrescriptionMomentKind.COMPLETED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_completed),
            containerColor = AutamedicaTokens.Colors.SurfaceMuted,
            contentColor = AutamedicaTokens.Colors.TextSecondary,
            icon = Icons.Rounded.CheckCircle,
            borderColor = AutamedicaTokens.Colors.Border,
        )
        PrescriptionMomentKind.EXPIRED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_expired),
            containerColor = AutamedicaTokens.Colors.DangerSurface,
            contentColor = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            borderColor = AutamedicaTokens.Colors.DangerBorder,
        )
        PrescriptionMomentKind.CANCELLED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_cancelled),
            containerColor = AutamedicaTokens.Colors.DangerSurface,
            contentColor = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            borderColor = AutamedicaTokens.Colors.DangerBorder,
        )
        PrescriptionMomentKind.PAUSED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_paused),
            containerColor = AutamedicaTokens.Colors.WarningSurface,
            contentColor = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Schedule,
            borderColor = AutamedicaTokens.Colors.WarningBorder,
        )
        PrescriptionMomentKind.PENDING -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_status_draft),
            containerColor = AutamedicaTokens.Colors.WarningSurface,
            contentColor = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Schedule,
            borderColor = AutamedicaTokens.Colors.WarningBorder,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = style.containerColor,
        border = style.borderColor?.let { BorderStroke(AutamedicaTokens.Sizing.BorderHairline, it) },
        modifier = modifier.semantics { stateDescription = style.label },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = style.icon,
                contentDescription = null,
                tint = style.contentColor,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = style.label,
                color = style.contentColor,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun PrescriptionNotUsableBanner(moment: PrescriptionMoment) {
    val (bg, border, content, icon, messageRes) = when (moment.kind) {
        PrescriptionMomentKind.EXPIRED -> BannerVisual(
            bg = AutamedicaTokens.Colors.DangerSurface,
            border = AutamedicaTokens.Colors.DangerBorder,
            content = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            messageRes = R.string.prescriptions_moment_not_usable_expired,
        )
        PrescriptionMomentKind.CANCELLED -> BannerVisual(
            bg = AutamedicaTokens.Colors.DangerSurface,
            border = AutamedicaTokens.Colors.DangerBorder,
            content = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            messageRes = R.string.prescriptions_moment_not_usable_cancelled,
        )
        PrescriptionMomentKind.DISPENSED -> BannerVisual(
            bg = AutamedicaTokens.Colors.SurfaceMuted,
            border = AutamedicaTokens.Colors.Border,
            content = AutamedicaTokens.Colors.TextSecondary,
            icon = Icons.Rounded.CheckCircle,
            messageRes = R.string.prescriptions_moment_not_usable_dispensed,
        )
        PrescriptionMomentKind.COMPLETED -> BannerVisual(
            bg = AutamedicaTokens.Colors.SurfaceMuted,
            border = AutamedicaTokens.Colors.Border,
            content = AutamedicaTokens.Colors.TextSecondary,
            icon = Icons.Rounded.CheckCircle,
            messageRes = R.string.prescriptions_moment_not_usable_completed,
        )
        PrescriptionMomentKind.PAUSED -> BannerVisual(
            bg = AutamedicaTokens.Colors.WarningSurface,
            border = AutamedicaTokens.Colors.WarningBorder,
            content = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Schedule,
            messageRes = R.string.prescriptions_moment_not_usable_paused,
        )
        else -> BannerVisual(
            bg = AutamedicaTokens.Colors.WarningSurface,
            border = AutamedicaTokens.Colors.WarningBorder,
            content = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Schedule,
            messageRes = R.string.prescriptions_moment_not_usable_pending,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = bg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = content,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = stringResource(messageRes),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = content,
            )
        }
    }
}

private data class BannerVisual(
    val bg: Color,
    val border: Color,
    val content: Color,
    val icon: ImageVector,
    val messageRes: Int,
)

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
                containerColor = SkyPrimary,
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
                modifier = Modifier.semantics { heading() },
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
                    containerColor = SkyPrimary,
                    contentColor = OnSkyPrimary,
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
    onRequestConsultation: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val moment = remember(prescription) { PatientDocumentMomentPolicy.resolvePrescription(prescription) }
    val doctorText = formatDoctorName(
        rawDoctor = prescription.doctorName,
        fallback = stringResource(R.string.rx_doctor_fallback),
    )
    val issuedFormatted = formatPrescriptionDate(moment.issuedDateIso)
    val validityFormatted = moment.validityDate?.let { formatPrescriptionDate(it.toString()) }.orEmpty()
    val formattedMedication = formatMedicationName(
        raw = prescription.medicationName,
        fallback = stringResource(R.string.prescriptions_default_medication),
    )
    val downloadablePdfUrl = if (moment.canDownloadPdf) {
        getDownloadablePdfUrl(prescription.signedPdfUrl, prescription.cuir)
    } else {
        null
    }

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
                        modifier = Modifier.semantics { heading() },
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    PrescriptionStatusBadge(moment = moment)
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

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            if (issuedFormatted.isNotBlank() || validityFormatted.isNotBlank()) {
                DocumentDatesStrip(
                    issuedLabel = issuedFormatted.takeIf { it.isNotBlank() }?.let {
                        stringResource(R.string.prescriptions_date_issued, it)
                    },
                    validityLabel = validityFormatted.takeIf { it.isNotBlank() }?.let {
                        when {
                            moment.validityIsExpiry && moment.kind == PrescriptionMomentKind.EXPIRED ->
                                stringResource(R.string.prescriptions_date_expired_on, it)
                            moment.validityIsExpiry ->
                                stringResource(R.string.prescriptions_date_valid_until, it)
                            else ->
                                stringResource(R.string.prescriptions_date_treatment_end, it)
                        }
                    },
                    isUsable = moment.isUsable,
                    isDangerDate = moment.kind == PrescriptionMomentKind.EXPIRED,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            }

            if (moment.isUsable) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    ) {
                        if (moment.canPresentQr && prescription.effectiveQrContent.isNotBlank()) {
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
                                    tint = SkyPrimary,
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
                        }

                        if (moment.canCopyCode) {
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
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                            shape = AutamedicaTokens.Shapes.Pill,
                                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                                            modifier = Modifier.minimumInteractiveComponentSize(),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.ContentCopy,
                                                contentDescription = stringResource(R.string.prescriptions_copy),
                                                tint = AutamedicaTokens.Colors.RxText,
                                                modifier = Modifier.size(16.dp),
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
                        }

                        if (downloadablePdfUrl != null) {
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                            Button(
                                onClick = { onOpenPdf(downloadablePdfUrl) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = SkyPrimary,
                                    contentColor = OnSkyPrimary,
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
            } else {
                PrescriptionNotUsableBanner(moment = moment)
                if (moment.canRequestNewConsultation) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                    OutlinedButton(
                        onClick = {
                            onDismiss()
                            onRequestConsultation()
                        },
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.prescriptions_action_request_new),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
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
                    modifier = Modifier.semantics { heading() },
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
                                    tint = SkyPrimary,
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
                        tint = SkyPrimary,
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
}

@Composable
private fun DocumentSegmentButton(
    icon: ImageVector,
    label: String,
    count: Int,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val selectedStateLabel = stringResource(R.string.prescriptions_state_selected)
    val unselectedStateLabel = stringResource(R.string.prescriptions_state_unselected)

    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (selected) AutamedicaTokens.Colors.RxSurface else Color.Transparent,
        border = if (selected) BorderStroke(AutamedicaTokens.Sizing.BorderInteractive, SkyPrimary) else null,
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .heightIn(min = 56.dp)
            .clickable(role = Role.Tab, onClick = onClick)
            .semantics {
                this.selected = selected
                stateDescription = if (selected) selectedStateLabel else unselectedStateLabel
            },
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
                tint = if (selected) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.height(3.dp))
            Text(
                text = if (count > 0) "$label ($count)" else label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (selected) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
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
    val sortedCertificates = remember(certificates) {
        PatientDocumentMomentPolicy.sortCertificates(certificates)
    }
    val (usableCertificates, historyCertificates) = remember(sortedCertificates) {
        sortedCertificates.partition { PatientDocumentMomentPolicy.resolveCertificate(it).isUsable }
    }
    var expandedCertId by remember { mutableStateOf<String?>(null) }

    when {
        isLoading && certificates.isEmpty() -> {
            Box(
                modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    CircularProgressIndicator(
                        color = SkyPrimary,
                        strokeWidth = 3.dp,
                    )
                    Text(
                        text = stringResource(R.string.prescriptions_loading),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }
        }

        error != null && certificates.isEmpty() -> {
            Box(
                modifier = modifier
                    .padding(AutamedicaTokens.Spacing.Lg)
                    .semantics { liveRegion = LiveRegionMode.Assertive },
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
                        modifier = Modifier.semantics { heading() },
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
                            containerColor = SkyPrimary,
                            contentColor = OnSkyPrimary,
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

        sortedCertificates.isEmpty() -> {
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
                        containerColor = SkyPrimary,
                        size = 56.dp,
                        iconSize = 26.dp,
                        cornerRadius = AutamedicaTokens.Radius.Lg,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = stringResource(R.string.prescriptions_cert_empty_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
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
                            containerColor = SkyPrimary,
                            contentColor = OnSkyPrimary,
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
                if (usableCertificates.isNotEmpty()) {
                    item(key = "cert_section_active") {
                        Text(
                            text = stringResource(R.string.prescriptions_section_active, usableCertificates.size),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.RxText,
                            modifier = Modifier
                                .padding(top = AutamedicaTokens.Spacing.Xxs)
                                .semantics { heading() },
                        )
                    }
                    items(
                        items = usableCertificates,
                        key = { it.id },
                    ) { certificate ->
                        CertificateCard(
                            certificate = certificate,
                            expanded = expandedCertId == certificate.id,
                            onToggleExpand = {
                                expandedCertId = PatientDocumentMomentPolicy.toggleExpandedId(
                                    expandedCertId,
                                    certificate.id,
                                )
                            },
                            onOpenDetailSheet = { onSelectCertificate(certificate) },
                            onOpenPdf = onOpenPdf,
                            onRequestConsultation = onRequestConsultation,
                        )
                    }
                }

                if (historyCertificates.isNotEmpty()) {
                    item(key = "cert_section_history") {
                        Text(
                            text = stringResource(R.string.prescriptions_section_history, historyCertificates.size),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier
                                .padding(top = AutamedicaTokens.Spacing.Xs)
                                .semantics { heading() },
                        )
                    }
                    items(
                        items = historyCertificates,
                        key = { it.id },
                    ) { certificate ->
                        CertificateCard(
                            certificate = certificate,
                            expanded = expandedCertId == certificate.id,
                            onToggleExpand = {
                                expandedCertId = PatientDocumentMomentPolicy.toggleExpandedId(
                                    expandedCertId,
                                    certificate.id,
                                )
                            },
                            onOpenDetailSheet = { onSelectCertificate(certificate) },
                            onOpenPdf = onOpenPdf,
                            onRequestConsultation = onRequestConsultation,
                        )
                    }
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
private fun CertificateStatusBadge(
    moment: CertificateMoment,
    modifier: Modifier = Modifier,
) {
    val style = when (moment.kind) {
        CertificateMomentKind.VALID_ACTIVE -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_cert_status_valid),
            containerColor = AutamedicaTokens.Colors.SuccessSurface,
            contentColor = AutamedicaTokens.Colors.SuccessText,
            icon = Icons.Rounded.CheckCircle,
            borderColor = AutamedicaTokens.Colors.SuccessBorder,
        )
        CertificateMomentKind.PROVIDER_REPORTED_ACTIVE -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_cert_provider_signature_badge),
            containerColor = AutamedicaTokens.Colors.RxSurface,
            contentColor = AutamedicaTokens.Colors.RxText,
            icon = Icons.Outlined.VerifiedUser,
            borderColor = AutamedicaTokens.Colors.RxBorder,
        )
        CertificateMomentKind.PERIOD_ENDED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_cert_status_ended),
            containerColor = AutamedicaTokens.Colors.SurfaceMuted,
            contentColor = AutamedicaTokens.Colors.TextSecondary,
            icon = Icons.Outlined.Schedule,
            borderColor = AutamedicaTokens.Colors.Border,
        )
        CertificateMomentKind.UNVERIFIED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_cert_status_pending),
            containerColor = AutamedicaTokens.Colors.WarningSurface,
            contentColor = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Info,
            borderColor = AutamedicaTokens.Colors.WarningBorder,
        )
        CertificateMomentKind.EXPIRED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_cert_status_expired),
            containerColor = AutamedicaTokens.Colors.DangerSurface,
            contentColor = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            borderColor = AutamedicaTokens.Colors.DangerBorder,
        )
        CertificateMomentKind.CANCELLED -> StatusBadgeStyle(
            label = stringResource(R.string.prescriptions_cert_status_cancelled),
            containerColor = AutamedicaTokens.Colors.DangerSurface,
            contentColor = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            borderColor = AutamedicaTokens.Colors.DangerBorder,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = style.containerColor,
        border = style.borderColor?.let { BorderStroke(AutamedicaTokens.Sizing.BorderHairline, it) },
        modifier = modifier.semantics { stateDescription = style.label },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = style.icon,
                contentDescription = null,
                tint = style.contentColor,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = style.label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                color = style.contentColor,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun CertificateNotUsableBanner(moment: CertificateMoment) {
    val (bg, border, content, icon, messageRes) = when (moment.kind) {
        CertificateMomentKind.CANCELLED, CertificateMomentKind.EXPIRED -> BannerVisual(
            bg = AutamedicaTokens.Colors.DangerSurface,
            border = AutamedicaTokens.Colors.DangerBorder,
            content = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            messageRes = R.string.prescriptions_cert_not_usable_cancelled,
        )
        CertificateMomentKind.PERIOD_ENDED -> BannerVisual(
            bg = AutamedicaTokens.Colors.SurfaceMuted,
            border = AutamedicaTokens.Colors.Border,
            content = AutamedicaTokens.Colors.TextSecondary,
            icon = Icons.Outlined.Schedule,
            messageRes = R.string.prescriptions_cert_not_usable_ended,
        )
        else -> BannerVisual(
            bg = AutamedicaTokens.Colors.WarningSurface,
            border = AutamedicaTokens.Colors.WarningBorder,
            content = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Info,
            messageRes = R.string.prescriptions_cert_not_usable_unverified,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = bg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = content,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = stringResource(messageRes),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = content,
            )
        }
    }
}

@Composable
private fun CertificateCard(
    certificate: MedicalCertificate,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenDetailSheet: () -> Unit,
    onOpenPdf: (MedicalCertificate) -> Unit,
    onRequestConsultation: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val moment = remember(certificate) { PatientDocumentMomentPolicy.resolveCertificate(certificate) }
    val issuedFormatted = formatPrescriptionDate(certificate.startDate.ifBlank { certificate.createdAt })
    val endFormatted = certificate.endDate?.takeIf { it.isNotBlank() }?.let { formatPrescriptionDate(it) }.orEmpty()
    val stateLabel = if (moment.isUsable) {
        stringResource(R.string.prescriptions_state_usable)
    } else {
        stringResource(R.string.prescriptions_state_not_usable)
    }
    val expandStateLabel = if (expanded) {
        stringResource(R.string.prescriptions_state_expanded)
    } else {
        stringResource(R.string.prescriptions_state_collapsed)
    }

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = if (moment.isUsable) AutamedicaTokens.Colors.Surface else AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (moment.isUsable) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
        modifier = modifier
            .fillMaxWidth()
            .semantics { stateDescription = stateLabel },
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .padding(vertical = 2.dp),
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
                    color = if (moment.isUsable) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                CertificateStatusBadge(moment = moment)
            }

            if (issuedFormatted.isNotBlank() || endFormatted.isNotBlank()) {
                DocumentDatesStrip(
                    issuedLabel = issuedFormatted.takeIf { it.isNotBlank() }?.let {
                        stringResource(R.string.prescriptions_cert_issued_format, it)
                    },
                    validityLabel = endFormatted.takeIf { it.isNotBlank() }?.let {
                        if (moment.kind == CertificateMomentKind.PERIOD_ENDED || moment.kind == CertificateMomentKind.EXPIRED) {
                            stringResource(R.string.prescriptions_cert_date_ended_on, it)
                        } else {
                            stringResource(R.string.prescriptions_cert_date_end, it)
                        }
                    },
                    isUsable = moment.isUsable,
                    isDangerDate = moment.kind == CertificateMomentKind.EXPIRED || moment.kind == CertificateMomentKind.CANCELLED,
                )
            }

            if (certificate.daysOfRest > 0 || certificate.restHours > 0) {
                Text(
                    text = if (certificate.restHours > 0) {
                        certificate.displayDaysOfRest
                    } else {
                        formatCertificateDaysOfRest(certificate.daysOfRest)
                    },
                    style = AutamedicaTokens.Typography.Body,
                    fontWeight = FontWeight.Medium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Text(
                text = "${certificate.doctorName ?: stringResource(R.string.prescriptions_default_doctor)}${certificate.doctorLicense?.let { " · $it" } ?: ""}",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .semantics { stateDescription = expandStateLabel }
                    .padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (expanded) {
                        stringResource(R.string.prescriptions_toggle_hide_detail)
                    } else {
                        stringResource(R.string.prescriptions_toggle_show_detail)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.RxText,
                )
                Icon(
                    imageVector = if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(visible = expanded) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Xxs),
                ) {
                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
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
                        Text(
                            text = stringResource(R.string.prescriptions_cert_observations_format, obs),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                    if (moment.canDownloadPdf && moment.canPresentQr) {
                        OutlinedButton(
                            onClick = { onOpenPdf(certificate) },
                            shape = AutamedicaTokens.Shapes.Pill,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.BorderInteractive,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.prescriptions_action_open_pdf),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    }
                }
            }

            if (moment.isUsable) {
                Button(
                    onClick = {
                        if (moment.canPresentQr) onOpenDetailSheet() else onOpenPdf(certificate)
                    },
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = SkyPrimary,
                        contentColor = OnSkyPrimary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = if (moment.canPresentQr) Icons.Outlined.QrCode else Icons.Outlined.PictureAsPdf,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = if (moment.canPresentQr) {
                            stringResource(R.string.prescriptions_cert_action_use)
                        } else {
                            stringResource(R.string.prescriptions_action_open_pdf)
                        },
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            } else {
                CertificateNotUsableBanner(moment = moment)
                if (moment.canRequestNewConsultation) {
                    OutlinedButton(
                        onClick = onRequestConsultation,
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.prescriptions_action_request_new),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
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
    onRequestConsultation: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val moment = remember(certificate) { PatientDocumentMomentPolicy.resolveCertificate(certificate) }
    val issuedFormatted = formatPrescriptionDate(certificate.startDate.ifBlank { certificate.createdAt })
    val endFormatted = certificate.endDate?.takeIf { it.isNotBlank() }?.let { formatPrescriptionDate(it) }.orEmpty()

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
                        text = if (certificate.source == "memed_br") {
                            stringResource(R.string.prescriptions_cert_type_other)
                        } else {
                            certificate.certificateType.localizedDisplayName()
                        },
                        style = AutamedicaTokens.Typography.Title,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    CertificateStatusBadge(moment = moment)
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

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            if (issuedFormatted.isNotBlank() || endFormatted.isNotBlank()) {
                DocumentDatesStrip(
                    issuedLabel = issuedFormatted.takeIf { it.isNotBlank() }?.let {
                        stringResource(R.string.prescriptions_cert_issued_format, it)
                    },
                    validityLabel = endFormatted.takeIf { it.isNotBlank() }?.let {
                        if (moment.kind == CertificateMomentKind.PERIOD_ENDED || moment.kind == CertificateMomentKind.EXPIRED) {
                            stringResource(R.string.prescriptions_cert_date_ended_on, it)
                        } else {
                            stringResource(R.string.prescriptions_cert_date_end, it)
                        }
                    },
                    isUsable = moment.isUsable,
                    isDangerDate = moment.kind == CertificateMomentKind.EXPIRED || moment.kind == CertificateMomentKind.CANCELLED,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            }

            if (moment.isUsable) {
                if (moment.canPresentQr) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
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
                                color = AutamedicaTokens.Colors.RxText,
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
                                    tint = SkyPrimary,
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

                            if (moment.canCopyCode) {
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
                                            shape = AutamedicaTokens.Shapes.Pill,
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                                            modifier = Modifier.minimumInteractiveComponentSize(),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.ContentCopy,
                                                contentDescription = stringResource(R.string.prescriptions_copy),
                                                tint = AutamedicaTokens.Colors.RxText,
                                                modifier = Modifier.size(16.dp),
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

                            if (moment.canDownloadPdf) {
                                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
                                Button(
                                    onClick = { onOpenPdf(certificate) },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                                    shape = AutamedicaTokens.Shapes.Pill,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = SkyPrimary,
                                        contentColor = OnSkyPrimary,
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
                } else if (moment.canDownloadPdf) {
                    Button(
                        onClick = { onOpenPdf(certificate) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = SkyPrimary,
                            contentColor = OnSkyPrimary,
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
            } else {
                CertificateNotUsableBanner(moment = moment)
                if (moment.canRequestNewConsultation) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                    OutlinedButton(
                        onClick = {
                            onDismiss()
                            onRequestConsultation()
                        },
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.prescriptions_action_request_new),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = stringResource(R.string.prescriptions_cert_detail_title),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextMuted,
                    letterSpacing = 0.5.sp,
                    modifier = Modifier.semantics { heading() },
                )

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        if (certificate.daysOfRest > 0 || certificate.restHours > 0) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Outlined.Schedule,
                                    contentDescription = null,
                                    tint = SkyPrimary,
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = if (certificate.restHours > 0) {
                                        certificate.displayDaysOfRest
                                    } else {
                                        formatCertificateDaysOfRest(certificate.daysOfRest)
                                    },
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
                            .background(AutamedicaTokens.Colors.RxSurface, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = SkyPrimary,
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
