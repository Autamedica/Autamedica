package com.autamedica.android.presentation.doctors.prescriptions

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuFilterBar
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFloatingActionButton
import com.autamedica.android.presentation.common.AuListRow
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.common.AuSnackbarHost
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.common.DocumentListCard
import com.autamedica.android.presentation.common.DocumentListType
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.theme.AuFilterTransition
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

private enum class RxListDisplayState { LOADING, EMPTY, CONTENT }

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
    val reducedMotion = LocalReducedMotion.current

    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }
    var expandedPrescriptionId by remember { mutableStateOf<String?>(null) }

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
        snackbarHost = { AuSnackbarHost(snackbarHostState) },
        topBar = {
            if (showBackButton) {
                AuTopAppBar(
                    title = stringResource(R.string.doctor_rx_title),
                    onBack = onBack,
                    backContentDescription = stringResource(R.string.doctor_rx_action_back),
                    extraActions = {
                        IconButton(
                            onClick = {
                                viewModel.loadPrescriptions()
                                viewModel.loadEligibility()
                            },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = stringResource(R.string.doctor_rx_action_refresh),
                                tint = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    },
                )
            }
        },
        floatingActionButton = {
            AuFloatingActionButton(
                text = stringResource(R.string.doctor_rx_action_new),
                onClick = onNavigateToCreatePrescription,
                variant = AuButtonVariant.PRIMARY_RECEITA,
                icon = Icons.Rounded.Add,
            )
        },
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize(),
        ) {
            if (uiState.prescriptions.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Xs,
                        ),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AuSearchField(
                        query = uiState.searchQuery,
                        onQueryChange = viewModel::onSearchQueryChanged,
                        placeholder = stringResource(R.string.doctor_rx_search_placeholder),
                        searchContentDescription = stringResource(R.string.doctor_rx_search_desc),
                        clearContentDescription = stringResource(R.string.doctor_rx_clear_search_desc),
                        accentColor = AutamedicaTokens.Colors.RxVivid,
                    )

                    AuFilterBar {
                        AuFilterChip(
                            label = stringResource(R.string.doctor_rx_filter_all, uiState.totalCount),
                            selected = uiState.selectedStatusFilter == "todas",
                            onClick = { viewModel.onStatusFilterChanged("todas") },
                            selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                            selectedContentColor = AutamedicaTokens.Colors.RxText,
                            selectedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        )
                        AuFilterChip(
                            label = stringResource(R.string.doctor_rx_filter_active, uiState.activeCount),
                            selected = uiState.selectedStatusFilter == "activa",
                            onClick = { viewModel.onStatusFilterChanged("activa") },
                            selectedContainerColor = AutamedicaTokens.Colors.CertificateTint,
                            selectedContentColor = AutamedicaTokens.Colors.CertificateText,
                            selectedBorderColor = AutamedicaTokens.Colors.CertificateVivid,
                        )
                        AuFilterChip(
                            label = stringResource(R.string.doctor_rx_filter_dispensed, uiState.dispensedCount),
                            selected = uiState.selectedStatusFilter == "dispensada",
                            onClick = { viewModel.onStatusFilterChanged("dispensada") },
                            selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                            selectedContentColor = AutamedicaTokens.Colors.RxText,
                            selectedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        )
                        AuFilterChip(
                            label = stringResource(R.string.doctor_rx_filter_cancelled, uiState.cancelledCount),
                            selected = uiState.selectedStatusFilter == "cancelada",
                            onClick = { viewModel.onStatusFilterChanged("cancelada") },
                            selectedContainerColor = AutamedicaTokens.Colors.DangerTint,
                            selectedContentColor = AutamedicaTokens.Colors.DangerText,
                            selectedBorderColor = AutamedicaTokens.Colors.DangerVivid,
                        )
                    }
                }
            }

            val displayState = when {
                uiState.isLoading -> RxListDisplayState.LOADING
                uiState.filteredPrescriptions.isEmpty() -> RxListDisplayState.EMPTY
                else -> RxListDisplayState.CONTENT
            }

            AuStateTransition(
                targetState = displayState,
                label = "DoctorRxStateTransition",
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
            ) { state ->
                when (state) {
                    RxListDisplayState.LOADING -> {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            AuLoadingState()
                        }
                    }

                    RxListDisplayState.EMPTY -> {
                        EmptyPrescriptionsState(
                            hasFilter = uiState.searchQuery.isNotBlank() || uiState.selectedStatusFilter != "todas",
                            onClearFilters = {
                                viewModel.onSearchQueryChanged("")
                                viewModel.onStatusFilterChanged("todas")
                            },
                            modifier = Modifier.fillMaxSize(),
                        )
                    }

                    RxListDisplayState.CONTENT -> {
                        AuFilterTransition(
                            targetState = uiState.selectedStatusFilter to uiState.filteredPrescriptions,
                            contentKey = { it.first },
                            label = "DoctorRxFilterTransition",
                            modifier = Modifier.fillMaxSize(),
                        ) { (_, prescriptions) ->
                            LazyColumn(
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(
                                    start = AutamedicaTokens.Spacing.Md,
                                    end = AutamedicaTokens.Spacing.Md,
                                    top = AutamedicaTokens.Spacing.Xxs,
                                    bottom = 88.dp,
                                ),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                items(prescriptions, key = { it.id }) { rx ->
                                    val isExpanded = expandedPrescriptionId == rx.id
                                    DoctorPrescriptionCard(
                                        prescription = rx,
                                        expanded = isExpanded,
                                        onToggleExpand = {
                                            expandedPrescriptionId = if (isExpanded) null else rx.id
                                        },
                                        onOpenPdf = onOpenPdf,
                                        onCopyCuir = { cuir ->
                                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", cuir))
                                            Toast.makeText(
                                                context,
                                                context.getString(R.string.doctor_rx_card_cuir_copied_toast, cuir),
                                                Toast.LENGTH_SHORT,
                                            ).show()
                                        },
                                        onRequestCancel = { viewModel.onRequestCancelPrescription(rx) },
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

    // Cancellation Dialog
    uiState.prescriptionToCancel?.let { target ->
        AuDialog(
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
                            target.patientName ?: defaultPatient,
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
                                uiState.cancellationErrorResId != null -> stringResource(
                                    uiState.cancellationErrorResId!!,
                                    *uiState.cancellationErrorArgs.toTypedArray(),
                                )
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
                        AuSpinner(
                            size = 16.dp,
                            color = Color.White,
                            strokeWidth = 2.dp,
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
            },
        )
    }
}

@Composable
private fun DoctorPrescriptionCard(
    prescription: Prescription,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenPdf: (String) -> Unit,
    onCopyCuir: (String) -> Unit,
    onRequestCancel: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isDispensed = prescription.isDispensed || prescription.isCompleted
    val (statusLabel, statusLevel) = when {
        prescription.isCancelled -> stringResource(R.string.doctor_rx_badge_cancelled) to SeverityBadgeLevel.MAJOR
        prescription.isDispensed -> stringResource(R.string.doctor_rx_badge_dispensed) to SeverityBadgeLevel.INFO
        prescription.isActive -> stringResource(R.string.doctor_rx_badge_active) to SeverityBadgeLevel.SAFE
        prescription.isExpired -> stringResource(R.string.doctor_rx_badge_expired) to SeverityBadgeLevel.NEUTRAL
        prescription.status.equals("draft", ignoreCase = true) ->
        prescription.status.equals("draft", ignoreCase = true) ->
            stringResource(R.string.doctor_orders_badge_draft) to SeverityBadgeLevel.VIOLET
        else -> prescription.status.replaceFirstChar { it.uppercase() } to SeverityBadgeLevel.NEUTRAL
    }

    val primaryMed = prescription.displayItems.firstOrNull()?.medicationName?.takeIf { it.isNotBlank() }
    val compactSubtitle = listOfNotNull(
        primaryMed,
        prescription.createdAt.take(10).takeIf { it.isNotBlank() },
    ).joinToString(" · ")

    DocumentListCard(
        type = DocumentListType.RECEITA,
        title = prescription.patientName?.takeIf { it.isNotBlank() }
            ?: stringResource(R.string.doctor_rx_card_default_patient),
        subtitle = compactSubtitle,
        statusLabel = statusLabel,
        statusLevel = statusLevel,
        borderColor = when {
            prescription.isActive -> AutamedicaTokens.Colors.CertificateVivid.copy(alpha = 0.45f)
            isDispensed -> AutamedicaTokens.Colors.RxBorder
            else -> AutamedicaTokens.Colors.Border
        },
        expanded = expanded,
        expandStateDescription = stringResource(
            if (expanded) R.string.doctor_moment_detail_expanded else R.string.doctor_moment_detail_collapsed,
        ),
        onClick = onToggleExpand,
        modifier = modifier,
        topContent = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(
                    imageVector = Icons.Outlined.QrCode,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = AutamedicaTokens.Colors.RxVivid,
                )
                Text(
                    text = prescription.cuir ?: "ID: ${prescription.id.take(8)}",
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                prescription.cuir?.let { cuir ->
                    IconButton(
                        onClick = { onCopyCuir(cuir) },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.ContentCopy,
                            contentDescription = stringResource(R.string.doctor_rx_card_copy_cuir),
                            modifier = Modifier.size(16.dp),
                            tint = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            }
        },
        bodyContent = {
            // Honest repository / dispatch status for issued AR prescriptions
            val dispatchLabelRes = when {
                !prescription.cuir.isNullOrBlank() &&
                    prescription.vendorName.equals("farmalink", ignoreCase = true) ->
                    R.string.doctor_rx_dispatch_farmalink_confirmed
                !prescription.cuir.isNullOrBlank() &&
                    prescription.vendorName.equals("autamedica_renapdis", ignoreCase = true) ->
                    R.string.doctor_rx_dispatch_renapdis_pending_farmalink
                else -> null
            }
            if (dispatchLabelRes != null) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = stringResource(dispatchLabelRes),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }
            }

            prescription.diagnosis?.takeIf { it.isNotBlank() }?.let { diag ->
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_rx_card_diagnosis_label),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                        Text(
                            text = diag,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.doctor_rx_card_medications_title, prescription.displayItems.size),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )

                prescription.displayItems.forEachIndexed { idx, item ->
                    MedicationItemRow(item = item, index = idx + 1)
                }
            }

            prescription.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                Text(
                    text = stringResource(R.string.doctor_rx_card_notes_prefix, notes),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    val pdfUrl = prescription.signedPdfUrl?.takeIf { it.isNotBlank() }
                        ?: prescription.cuir?.takeIf { it.isNotBlank() }?.let { "https://autamedica.com/verify/$it" }

                    if (pdfUrl != null) {
                        AuButton(
                            text = stringResource(R.string.doctor_rx_card_download_pdf),
                            onClick = { onOpenPdf(pdfUrl) },
                            variant = AuButtonVariant.PRIMARY_RECEITA,
                            leadingIcon = Icons.Outlined.PictureAsPdf,
                            shape = AutamedicaTokens.Shapes.Pill,
                            contentPadding = PaddingValues(
                                horizontal = AutamedicaTokens.Spacing.Md,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                        )
                    }

                    if (prescription.isActive) {
                        TextButton(
                            onClick = onRequestCancel,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            colors = ButtonDefaults.textButtonColors(contentColor = AutamedicaTokens.Colors.DangerText),
                            contentPadding = PaddingValues(
                                horizontal = AutamedicaTokens.Spacing.Xs,
                                vertical = AutamedicaTokens.Spacing.Xxs,
                            ),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_rx_card_cancel_action),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        },
    )
}

@Composable
private fun MedicationItemRow(item: PrescriptionItem, index: Int) {
    val durationFormatted = item.duration.takeIf { it.isNotBlank() }?.let {
        stringResource(R.string.doctor_rx_card_duration_format, it)
    }
    val dosageLine = listOfNotNull(
        item.dosage.takeIf { it.isNotBlank() },
        item.frequency.takeIf { it.isNotBlank() },
        durationFormatted,
    ).joinToString(" · ")
    val instructionLine = item.instructions.takeIf { it.isNotBlank() }?.let {
        stringResource(R.string.doctor_rx_card_instruction_prefix, it)
    }
    val subtitle = listOfNotNull(
        dosageLine.takeIf { it.isNotBlank() },
        instructionLine,
    ).joinToString("\n")

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        modifier = Modifier.fillMaxWidth(),
    ) {
        AuListRow(
            title = "$index. ${item.medicationName}",
            subtitle = subtitle.takeIf { it.isNotBlank() },
            leadingContent = {
                Icon(
                    imageVector = Icons.Outlined.Medication,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxVivid,
                    modifier = Modifier.size(16.dp),
                )
            },
            contentPadding = PaddingValues(
                horizontal = AutamedicaTokens.Spacing.Xs,
                vertical = AutamedicaTokens.Spacing.Xxs,
            ),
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
