package com.autamedica.android.presentation.doctors.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorPrescriptionsScreen(
    onBack: () -> Unit,
    onNavigateToCreatePrescription: () -> Unit,
    modifier: Modifier = Modifier,
    showBackButton: Boolean = true,
    viewModel: DoctorPrescriptionsViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }

    val onOpenPdf: (String) -> Unit = { pdfUrl ->
        if (pdfUrl.contains("/verify/")) {
            runCatching {
                CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(pdfUrl))
            }.onFailure {
                Toast.makeText(context, context.getString(R.string.doctor_rx_pdf_error_toast), Toast.LENGTH_SHORT).show()
            }
        } else {
            activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                url = pdfUrl,
                title = context.getString(R.string.doctor_rx_title),
                fileName = "Receta_${System.currentTimeMillis()}.pdf",
            )
        }
    }

    activeDocumentViewer?.let { docSource ->
        InAppDocumentViewerDialog(
            source = docSource,
            onDismiss = { activeDocumentViewer = null },
        )
    }

    var cancellationReasonText by remember { mutableStateOf("") }

    val resolvedUserMessage = when {
        uiState.userMessageResId != null -> stringResource(uiState.userMessageResId!!, *uiState.userMessageArgs.toTypedArray())
        uiState.userMessage != null -> uiState.userMessage
        else -> null
    }

    LaunchedEffect(resolvedUserMessage) {
        resolvedUserMessage?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            viewModel.clearUserMessage()
        }
    }

    val canIssuePrescriptions = ClinicalIssuanceAccessPolicy.canIssueDocuments(
        eligibility = uiState.doctorEligibility,
        isLoadingEligibility = uiState.isLoadingEligibility,
    )
    LaunchedEffect(viewModel) {
        if (!uiState.isLoadingEligibility) viewModel.loadEligibility()
    }
    if (!canIssuePrescriptions) {
        DoctorDocumentBlock(
            uiState.doctorEligibility, uiState.isLoadingEligibility, viewModel::loadEligibility,
            onBack = if (showBackButton) onBack else null,
            prescription = true,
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
                        text = stringResource(R.string.doctor_rx_title),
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
                            contentDescription = stringResource(R.string.doctor_rx_action_back),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                actions = {
                    IconButton(
                        onClick = {
                            viewModel.loadPrescriptions()
                            viewModel.loadEligibility()
                        },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.doctor_rx_action_refresh),
                            tint = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = AutamedicaTokens.Colors.Background),
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onNavigateToCreatePrescription,
                containerColor = AutamedicaTokens.Colors.BrandCeleste,
                contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                icon = { Icon(Icons.Default.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.doctor_rx_action_new), fontWeight = FontWeight.Bold) },
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize()
        ) {
            if (uiState.prescriptions.isNotEmpty()) {
                // 1. Stats Counter Header
                MetricsHeader(
                    total = uiState.totalCount,
                    active = uiState.activeCount,
                    dispensed = uiState.dispensedCount,
                    cancelled = uiState.cancelledCount,
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm)
                )

                // 2. Search Box
                OutlinedTextField(
                    value = uiState.searchQuery,
                    onValueChange = viewModel::onSearchQueryChanged,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md),
                    placeholder = { Text(stringResource(R.string.doctor_rx_search_placeholder), color = AutamedicaTokens.Colors.TextSecondary) },
                    leadingIcon = {
                        Icon(Icons.Default.Search, contentDescription = stringResource(R.string.doctor_rx_search_desc), tint = AutamedicaTokens.Colors.TextSecondary)
                    },
                    trailingIcon = {
                        if (uiState.searchQuery.isNotBlank()) {
                            IconButton(
                                onClick = { viewModel.onSearchQueryChanged("") },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(Icons.Default.Close, contentDescription = stringResource(R.string.doctor_rx_clear_search_desc), tint = AutamedicaTokens.Colors.TextSecondary)
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = AutamedicaTokens.Colors.Surface,
                        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                    ),
                )

                // 3. Status Filter Chips
                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    FilterChipItem(
                        label = stringResource(R.string.doctor_rx_filter_all, uiState.totalCount),
                        selected = uiState.selectedStatusFilter == "todas",
                        onClick = { viewModel.onStatusFilterChanged("todas") },
                    )
                    FilterChipItem(
                        label = stringResource(R.string.doctor_rx_filter_active, uiState.activeCount),
                        selected = uiState.selectedStatusFilter == "activa",
                        onClick = { viewModel.onStatusFilterChanged("activa") },
                        accentColor = AutamedicaTokens.Colors.CertificateText,
                        accentContainer = AutamedicaTokens.Colors.CertificateTint,
                    )
                    FilterChipItem(
                        label = stringResource(R.string.doctor_rx_filter_dispensed, uiState.dispensedCount),
                        selected = uiState.selectedStatusFilter == "dispensada",
                        onClick = { viewModel.onStatusFilterChanged("dispensada") },
                        accentColor = AutamedicaTokens.Colors.RxText,
                        accentContainer = AutamedicaTokens.Colors.RxSurface,
                    )
                    FilterChipItem(
                        label = stringResource(R.string.doctor_rx_filter_cancelled, uiState.cancelledCount),
                        selected = uiState.selectedStatusFilter == "cancelada",
                        onClick = { viewModel.onStatusFilterChanged("cancelada") },
                        accentColor = AutamedicaTokens.Colors.DangerText,
                        accentContainer = AutamedicaTokens.Colors.DangerTint,
                    )
                }
            }

            // 4. Prescriptions List / Loading / Empty State
            if (uiState.isLoading) {
                AuLoadingState(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                )
            } else if (uiState.filteredPrescriptions.isEmpty()) {
                EmptyPrescriptionsState(
                    hasFilter = uiState.searchQuery.isNotBlank() || uiState.selectedStatusFilter != "todas",
                    onClearFilters = {
                        viewModel.onSearchQueryChanged("")
                        viewModel.onStatusFilterChanged("todas")
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    contentPadding = PaddingValues(start = AutamedicaTokens.Spacing.Md, end = AutamedicaTokens.Spacing.Md, bottom = 88.dp, top = AutamedicaTokens.Spacing.Xxs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
                ) {
                    items(uiState.filteredPrescriptions, key = { it.id }) { rx ->
                        DoctorPrescriptionCard(
                            prescription = rx,
                            onOpenPdf = onOpenPdf,
                            onCopyCuir = { cuir ->
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", cuir))
                                Toast.makeText(context, context.getString(R.string.doctor_rx_card_cuir_copied_toast, cuir), Toast.LENGTH_SHORT).show()
                            },
                            onRequestCancel = { viewModel.onRequestCancelPrescription(rx) },
                        )
                    }
                }
            }
        }
    }

    // Cancellation Dialog
    uiState.prescriptionToCancel?.let { target ->
        AlertDialog(
            onDismissRequest = {
                if (!uiState.isCancelling) viewModel.onDismissCancelDialog()
            },
            title = {
                Text(
                    text = stringResource(R.string.doctor_rx_cancel_dialog_title),
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.DangerText,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    val defaultPatient = stringResource(R.string.doctor_rx_card_default_patient)
                    Text(
                        text = stringResource(
                            R.string.doctor_rx_cancel_dialog_body,
                            target.cuir ?: target.id.take(8),
                            target.patientName ?: defaultPatient
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    Text(
                        text = stringResource(R.string.doctor_rx_cancel_dialog_legal),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    OutlinedTextField(
                        value = cancellationReasonText,
                        onValueChange = { cancellationReasonText = it },
                        label = { Text(stringResource(R.string.doctor_rx_cancel_dialog_reason_label)) },
                        placeholder = { Text(stringResource(R.string.doctor_rx_cancel_dialog_reason_placeholder)) },
                        modifier = Modifier.fillMaxWidth(),
                        isError = uiState.cancellationError != null || uiState.cancellationErrorResId != null,
                        supportingText = {
                            val errText = when {
                                uiState.cancellationErrorResId != null -> stringResource(uiState.cancellationErrorResId!!, *uiState.cancellationErrorArgs.toTypedArray())
                                uiState.cancellationError != null -> uiState.cancellationError
                                else -> null
                            }
                            if (errText != null) {
                                Text(errText, color = AutamedicaTokens.Colors.DangerText)
                            }
                        },
                        enabled = !uiState.isCancelling,
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.onConfirmCancelPrescription(cancellationReasonText)
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.Danger,
                        contentColor = AutamedicaTokens.Colors.OnDanger,
                    ),
                    enabled = !uiState.isCancelling && cancellationReasonText.isNotBlank(),
                ) {
                    if (uiState.isCancelling) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            color = Color.White,
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    }
                    Text(stringResource(R.string.doctor_rx_cancel_dialog_confirm))
                }
            },
            dismissButton = {
                OutlinedButton(
                    onClick = { viewModel.onDismissCancelDialog() },
                    enabled = !uiState.isCancelling,
                ) {
                    Text(stringResource(R.string.doctor_rx_cancel_dialog_dismiss))
                }
            }
        )
    }
}

@Composable
private fun MetricsHeader(
    total: Int,
    active: Int,
    dispensed: Int,
    cancelled: Int,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = AutamedicaTokens.Spacing.Sm, horizontal = AutamedicaTokens.Spacing.Xs),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MetricPill(count = total, label = stringResource(R.string.doctor_rx_metric_total), color = AutamedicaTokens.Colors.TextPrimary)
            Box(modifier = Modifier.width(1.dp).height(28.dp).background(AutamedicaTokens.Colors.Border))
            MetricPill(count = active, label = stringResource(R.string.doctor_rx_metric_active), color = AutamedicaTokens.Colors.CertificateText)
            Box(modifier = Modifier.width(1.dp).height(28.dp).background(AutamedicaTokens.Colors.Border))
            MetricPill(count = dispensed, label = stringResource(R.string.doctor_rx_metric_dispensed), color = AutamedicaTokens.Colors.RxText)
            Box(modifier = Modifier.width(1.dp).height(28.dp).background(AutamedicaTokens.Colors.Border))
            MetricPill(count = cancelled, label = stringResource(R.string.doctor_rx_metric_cancelled), color = AutamedicaTokens.Colors.DangerText)
        }
    }
}

@Composable
private fun MetricPill(count: Int, label: String, color: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = "$count",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = color,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = AutamedicaTokens.Colors.TextSecondary,
        )
    }
}

@Composable
private fun FilterChipItem(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    accentColor: Color = AutamedicaTokens.Colors.RxText,
    accentContainer: Color = AutamedicaTokens.Colors.RxSurface,
) {
    Surface(
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Pill,
        color = if (selected) accentContainer else AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (selected) accentColor else AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier
            .minimumInteractiveComponentSize()
            .semantics { role = Role.Tab },
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
            color = if (selected) accentColor else AutamedicaTokens.Colors.TextSecondary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun DoctorPrescriptionCard(
    prescription: Prescription,
    onOpenPdf: (String) -> Unit,
    onCopyCuir: (String) -> Unit,
    onRequestCancel: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isCancelled = prescription.isCancelled
    val isDispensed = prescription.isDispensed || prescription.isCompleted

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            when {
                prescription.isActive -> AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.45f)
                isDispensed -> AutamedicaTokens.Colors.RxBorder
                else -> AutamedicaTokens.Colors.Border
            }
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
        ) {
            // Card Header: CUIR + Status Pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.QrCode,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                        tint = AutamedicaTokens.Colors.RxVivid
                    )
                    Text(
                        text = prescription.cuir ?: "ID: ${prescription.id.take(8)}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    prescription.cuir?.let { cuir ->
                        IconButton(
                            onClick = { onCopyCuir(cuir) },
                            modifier = Modifier.minimumInteractiveComponentSize()
                        ) {
                            Icon(
                                imageVector = Icons.Default.ContentCopy,
                                contentDescription = stringResource(R.string.doctor_rx_card_copy_cuir),
                                modifier = Modifier.size(16.dp),
                                tint = AutamedicaTokens.Colors.TextSecondary
                            )
                        }
                    }
                }

                StatusBadge(prescription)
            }

            HorizontalDivider(color = AutamedicaTokens.Colors.Border)

            // Patient & Domain Icon Row (no resting CPF/DNI clutter)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
            ) {
                VividFunctionIconBadge(
                    icon = Icons.Outlined.Medication,
                    containerColor = AutamedicaTokens.Colors.RxVivid,
                    size = 40.dp,
                    iconSize = 20.dp,
                )
                Text(
                    text = prescription.patientName ?: stringResource(R.string.doctor_rx_card_default_patient),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }

            // Diagnosis
            prescription.diagnosis?.takeIf { it.isNotBlank() }?.let { diag ->
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_rx_card_diagnosis_label),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextSecondary
                        )
                        Text(
                            text = diag,
                            style = MaterialTheme.typography.labelSmall,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            // Medications Multi-Item List
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.doctor_rx_card_medications_title, prescription.displayItems.size),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextSecondary
                )

                prescription.displayItems.forEachIndexed { idx, item ->
                    MedicationItemRow(item = item, index = idx + 1)
                }
            }

            // Notes if any
            prescription.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                Text(
                    text = stringResource(R.string.doctor_rx_card_notes_prefix, notes),
                    style = MaterialTheme.typography.labelSmall,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            // Footer: Date + Action Buttons
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = prescription.createdAt.take(10),
                    style = MaterialTheme.typography.labelSmall,
                    color = AutamedicaTokens.Colors.TextMuted
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
                ) {
                    val pdfUrl = prescription.signedPdfUrl?.takeIf { it.isNotBlank() }
                        ?: prescription.cuir?.takeIf { it.isNotBlank() }?.let { "https://autamedica.com/verify/$it" }

                    if (pdfUrl != null) {
                        Button(
                            onClick = { onOpenPdf(pdfUrl) },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                contentColor = AutamedicaTokens.Colors.OnBrandCeleste
                            ),
                            shape = AutamedicaTokens.Shapes.Pill,
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                            modifier = Modifier
                                .minimumInteractiveComponentSize()
                                .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = stringResource(R.string.doctor_rx_card_download_pdf),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }

                    if (prescription.isActive) {
                        TextButton(
                            onClick = onRequestCancel,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            colors = ButtonDefaults.textButtonColors(contentColor = AutamedicaTokens.Colors.DangerText),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs)
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_rx_card_cancel_action),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MedicationItemRow(item: PrescriptionItem, index: Int) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)
            ) {
                Icon(
                    imageVector = Icons.Outlined.Medication,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxVivid,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = "$index. ${item.medicationName}",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            val durationFormatted = item.duration.takeIf { it.isNotBlank() }?.let {
                stringResource(R.string.doctor_rx_card_duration_format, it)
            }
            Text(
                text = listOfNotNull(
                    item.dosage.takeIf { it.isNotBlank() },
                    item.frequency.takeIf { it.isNotBlank() },
                    durationFormatted
                ).joinToString(" · "),
                style = MaterialTheme.typography.labelSmall,
                color = AutamedicaTokens.Colors.TextSecondary
            )
            if (item.instructions.isNotBlank()) {
                Text(
                    text = stringResource(R.string.doctor_rx_card_instruction_prefix, item.instructions),
                    style = MaterialTheme.typography.labelSmall,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}

@Composable
private fun StatusBadge(prescription: Prescription) {
    val (label, bg, fg) = when {
        prescription.isCancelled -> Triple(stringResource(R.string.doctor_rx_badge_cancelled), AutamedicaTokens.Colors.DangerTint, AutamedicaTokens.Colors.DangerText)
        prescription.isDispensed -> Triple(stringResource(R.string.doctor_rx_badge_dispensed), AutamedicaTokens.Colors.RxSurface, AutamedicaTokens.Colors.RxText)
        prescription.isActive -> Triple(stringResource(R.string.doctor_rx_badge_active), AutamedicaTokens.Colors.CertificateTint, AutamedicaTokens.Colors.CertificateText)
        prescription.isExpired -> Triple(stringResource(R.string.doctor_rx_badge_expired), AutamedicaTokens.Colors.SurfaceMuted, AutamedicaTokens.Colors.TextSecondary)
        else -> Triple(prescription.status.uppercase(), AutamedicaTokens.Colors.SurfaceMuted, AutamedicaTokens.Colors.TextSecondary)
    }

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
        color = bg,
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            color = fg,
            letterSpacing = 0.5.sp
        )
    }
}

@Composable
private fun EmptyPrescriptionsState(
    hasFilter: Boolean,
    onClearFilters: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier.padding(AutamedicaTokens.Spacing.Lg),
        contentAlignment = Alignment.Center,
    ) {
        AuEmptyState(
            icon = Icons.Outlined.Medication,
            title = if (hasFilter) stringResource(R.string.doctor_rx_empty_filtered_title) else stringResource(R.string.doctor_rx_empty_title),
            description = if (hasFilter) stringResource(R.string.doctor_rx_empty_filtered_desc) else stringResource(R.string.doctor_rx_empty_desc),
            actionLabel = if (hasFilter) stringResource(R.string.doctor_rx_empty_clear_filters) else null,
            onAction = if (hasFilter) onClearFilters else null,
        )
    }
}
