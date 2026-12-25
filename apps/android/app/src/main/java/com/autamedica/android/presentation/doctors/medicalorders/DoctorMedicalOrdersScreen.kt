package com.autamedica.android.presentation.doctors.medicalorders

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.doctors.common.vividIconAndColors
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.*
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun DoctorMedicalOrdersScreen(
    onBack: () -> Unit,
    onNavigateToCreateOrder: () -> Unit,
    modifier: Modifier = Modifier,
    showBackButton: Boolean = true,
    viewModel: DoctorMedicalOrdersViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var selectedOrderForQr by remember { mutableStateOf<MedicalOrder?>(null) }

    LaunchedEffect(uiState.userMessage, uiState.userMessageResId) {
        val msg = when {
            uiState.userMessageResId != null -> context.getString(uiState.userMessageResId!!, *uiState.userMessageArgs.toTypedArray())
            uiState.userMessage != null -> uiState.userMessage
            else -> null
        }
        msg?.let {
            snackbarHostState.showSnackbar(it)
            viewModel.clearMessages()
        }
    }

    LaunchedEffect(uiState.errorMessage, uiState.errorMessageResId) {
        val err = when {
            uiState.errorMessageResId != null -> context.getString(uiState.errorMessageResId!!, *uiState.errorMessageArgs.toTypedArray())
            uiState.errorMessage != null -> uiState.errorMessage
            else -> null
        }
        err?.let {
            snackbarHostState.showSnackbar(it)
            viewModel.clearMessages()
        }
    }

    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }

    val onOpenPdf: (String) -> Unit = { pdfUrl ->
        activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
            url = pdfUrl,
            title = context.getString(R.string.doctor_orders_title),
            fileName = "Orden_${System.currentTimeMillis()}.pdf",
        )
    }

    activeDocumentViewer?.let { docSource ->
        InAppDocumentViewerDialog(
            source = docSource,
            onDismiss = { activeDocumentViewer = null },
        )
    }

    val canIssueOrders = ClinicalIssuanceAccessPolicy.canIssueDocuments(
        eligibility = uiState.doctorEligibility,
        isLoadingEligibility = uiState.isLoadingEligibility,
    )
    LaunchedEffect(viewModel) {
        if (!uiState.isLoadingEligibility) viewModel.loadEligibility()
    }
    if (!canIssueOrders) {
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
                        text = stringResource(R.string.doctor_orders_title),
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
                            contentDescription = stringResource(R.string.doctor_orders_action_back),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                actions = {
                    IconButton(
                        onClick = {
                            viewModel.loadOrders()
                            viewModel.loadEligibility()
                        },
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.doctor_orders_action_refresh),
                            tint = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = AutamedicaTokens.Colors.Background),
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onNavigateToCreateOrder,
                containerColor = AutamedicaTokens.Colors.OrdersVivid,
                contentColor = Color.White,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.doctor_orders_action_new), fontWeight = FontWeight.Bold) },
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .padding(paddingValues)
                .fillMaxSize()
        ) {
            if (uiState.orders.isNotEmpty()) {
                // Search Input
                OutlinedTextField(
                    value = uiState.searchQuery,
                    onValueChange = { viewModel.onSearchQueryChange(it) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                    placeholder = { Text(stringResource(R.string.doctor_orders_search_placeholder)) },
                    leadingIcon = {
                        Icon(Icons.Default.Search, contentDescription = null, tint = AuTextSecondary)
                    },
                    trailingIcon = {
                        if (uiState.searchQuery.isNotEmpty()) {
                            IconButton(
                                onClick = { viewModel.onSearchQueryChange("") },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    Icons.Default.Clear,
                                    contentDescription = stringResource(R.string.doctor_orders_clear_search_desc),
                                    tint = AuTextSecondary
                                )
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = AutamedicaTokens.Colors.Surface,
                        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                        focusedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                        unfocusedPlaceholderColor = AutamedicaTokens.Colors.TextMuted,
                    )
                )

                // Filter Chips
                FlowRow(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xxs),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    OrderFilter.entries.forEach { filter ->
                        val isSelected = uiState.selectedFilter == filter
                        val count = when (filter) {
                            OrderFilter.ALL -> uiState.totalCount
                            OrderFilter.LABORATORY -> uiState.labCount
                            OrderFilter.IMAGING -> uiState.imagingCount
                            OrderFilter.CARDIOLOGY -> uiState.cardioCount
                            OrderFilter.OTHER -> uiState.otherCount
                        }
                        val filterLabel = when (filter) {
                            OrderFilter.ALL -> stringResource(R.string.doctor_orders_filter_all)
                            OrderFilter.LABORATORY -> stringResource(R.string.doctor_orders_filter_lab)
                            OrderFilter.IMAGING -> stringResource(R.string.doctor_orders_filter_imaging)
                            OrderFilter.CARDIOLOGY -> stringResource(R.string.doctor_orders_filter_cardiology)
                            OrderFilter.OTHER -> stringResource(R.string.doctor_orders_filter_other)
                        }

                        FilterChip(
                            selected = isSelected,
                            onClick = { viewModel.setFilter(filter) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            label = {
                                Text(
                                    text = "$filterLabel ($count)",
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = AutamedicaTokens.Colors.OrdersVivid,
                                selectedLabelColor = Color.White,
                                containerColor = AutamedicaTokens.Colors.Surface,
                                labelColor = AutamedicaTokens.Colors.TextSecondary,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = isSelected,
                                borderColor = if (isSelected) AutamedicaTokens.Colors.OrdersVivid else AutamedicaTokens.Colors.Border,
                            ),
                        )
                    }
                }

                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            }

            // Order List Content
            when {
                uiState.isLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Xl),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = AutamedicaTokens.Colors.OrdersVivid)
                    }
                }
                uiState.filteredOrders.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Xl),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                modifier = Modifier.size(56.dp),
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                            Text(
                                text = if (uiState.searchQuery.isNotEmpty()) {
                                    stringResource(R.string.doctor_orders_empty_filtered)
                                } else {
                                    stringResource(R.string.doctor_orders_empty_category)
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        items(uiState.filteredOrders, key = { it.id }) { order ->
                            MedicalOrderCard(
                                order = order,
                                onOpenPdf = onOpenPdf,
                                onShowQr = { selectedOrderForQr = order },
                            )
                        }
                        item {
                            Spacer(modifier = Modifier.height(72.dp))
                        }
                    }
                }
            }
        }
    }

    // QR & Verification Dialog
    selectedOrderForQr?.let { order ->
        AlertDialog(
            onDismissRequest = { selectedOrderForQr = null },
            confirmButton = {
                TextButton(
                    onClick = { selectedOrderForQr = null },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(stringResource(R.string.doctor_orders_qr_dialog_close), color = PrimaryDark)
                }
            },
            title = {
                Text(
                    text = stringResource(R.string.doctor_orders_qr_dialog_title),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)
                ) {
                    val qrContent = order.qrCodeContent ?: order.cuir?.let { "https://autamedica.com/verify/$it" } ?: ""
                    if (qrContent.isNotEmpty()) {
                        QrCodeView(
                            content = qrContent,
                            modifier = Modifier.size(180.dp),
                        )
                    }

                    order.cuir?.let { cuir ->
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = AuSurfaceHover,
                            border = BorderStroke(1.dp, AuBorder),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(R.string.doctor_orders_qr_dialog_cuir_label),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = AuTextTertiary,
                                    )
                                    Text(
                                        text = cuir,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = AuTextPrimary,
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                        clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", cuir))
                                        Toast.makeText(context, context.getString(R.string.doctor_orders_qr_dialog_copied_toast), Toast.LENGTH_SHORT).show()
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize(),
                                ) {
                                    Icon(
                                        Icons.Default.ContentCopy,
                                        contentDescription = stringResource(R.string.doctor_orders_qr_dialog_copy_desc),
                                        tint = PrimaryDark,
                                    )
                                }
                            }
                        }
                    }

                    Text(
                        text = stringResource(R.string.doctor_orders_qr_dialog_legal),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                }
            }
        )
    }
}

@Composable
fun MedicalOrderCard(
    order: MedicalOrder,
    onOpenPdf: (String) -> Unit,
    onShowQr: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current

    val (badgeBg, badgeColor, badgeText) = when (order.status.lowercase()) {
        "signed", "sent" -> Triple(AutamedicaTokens.Colors.CertificateTint, AutamedicaTokens.Colors.CertificateText, stringResource(R.string.doctor_orders_badge_signed))
        "draft" -> Triple(AutamedicaTokens.Colors.OrdersSurface, AutamedicaTokens.Colors.OrdersText, stringResource(R.string.doctor_orders_badge_draft))
        "cancelled" -> Triple(AutamedicaTokens.Colors.DangerTint, AutamedicaTokens.Colors.DangerText, stringResource(R.string.doctor_orders_badge_cancelled))
        else -> Triple(AutamedicaTokens.Colors.SurfaceMuted, AutamedicaTokens.Colors.TextSecondary, order.status.replaceFirstChar { it.uppercase() })
    }

    val (studyIcon, studyVivid, studySoft) = order.studyType.vividIconAndColors()
    val (studyLabel, studyLabelColor) = when (order.studyType) {
        StudyType.LABORATORY -> stringResource(R.string.doctor_orders_filter_lab) to AutamedicaTokens.Colors.OrdersText
        StudyType.IMAGING -> stringResource(R.string.doctor_orders_filter_imaging) to AutamedicaTokens.Colors.RxText
        StudyType.CARDIOLOGY -> stringResource(R.string.doctor_orders_filter_cardiology) to AutamedicaTokens.Colors.DangerText
        StudyType.OTHER -> stringResource(R.string.doctor_orders_filter_other) to AutamedicaTokens.Colors.OrdersText
    }

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Header Row: Study Type Chip and Status Badge
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = studySoft,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, studyVivid.copy(alpha = 0.35f)),
                ) {
                    Text(
                        text = studyLabel,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = studyLabelColor,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                    )
                }

                Surface(
                    shape = CircleShape,
                    color = badgeBg,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(badgeColor)
                        )
                        Text(
                            text = badgeText,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = badgeColor,
                        )
                    }
                }
            }

            // Patient & Specialty Vivid Icon Row (date-only subtitle, zero resting CPF/DNI clutter)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                VividFunctionIconBadge(
                    icon = studyIcon,
                    containerColor = studyVivid,
                    size = 40.dp,
                    iconSize = 20.dp,
                )

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = order.patientName ?: stringResource(R.string.doctor_orders_card_patient_default),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = order.createdAt.take(10),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            HorizontalDivider(color = AutamedicaTokens.Colors.Border)

            // Practices List
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = stringResource(R.string.doctor_orders_practices_header),
                    style = MaterialTheme.typography.labelSmall,
                    color = AuTextTertiary,
                    fontWeight = FontWeight.SemiBold,
                )
                order.practices.forEach { practice ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(5.dp)
                                .clip(CircleShape)
                                .background(studyVivid)
                        )
                        Text(
                            text = practice.name,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium,
                            color = AuTextPrimary,
                        )
                    }
                }
            }

            // Diagnosis
            if (!order.diagnosis.isNullOrBlank()) {
                Text(
                    text = stringResource(R.string.doctor_orders_dx_prefix, order.diagnosis),
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                    fontWeight = FontWeight.Medium,
                )
            }

            // Notes / Preparation Instructions
            if (!order.notes.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AuSurfaceHover,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_orders_notes_prefix, order.notes),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                    )
                }
            }

            // CUIR Banner and Actions
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!order.cuir.isNullOrBlank()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_orders_cuir_prefix, order.cuir),
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.OrdersText,
                        )
                        IconButton(
                            onClick = {
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", order.cuir))
                                Toast.makeText(context, context.getString(R.string.doctor_orders_cuir_copied_toast), Toast.LENGTH_SHORT).show()
                            },
                            modifier = Modifier.minimumInteractiveComponentSize()
                        ) {
                            Icon(
                                Icons.Default.ContentCopy,
                                contentDescription = stringResource(R.string.doctor_orders_copy_cuir_desc),
                                tint = AuTextSecondary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                } else {
                    Spacer(modifier = Modifier.width(1.dp))
                }

                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    // QR button
                    IconButton(
                        onClick = onShowQr,
                        modifier = Modifier.minimumInteractiveComponentSize()
                    ) {
                        Icon(
                            Icons.Outlined.QrCode,
                            contentDescription = stringResource(R.string.doctor_orders_view_qr_desc),
                            tint = AutamedicaTokens.Colors.OrdersVivid,
                            modifier = Modifier.size(20.dp),
                        )
                    }

                    // PDF button
                    if (!order.signedPdfUrl.isNullOrBlank()) {
                        IconButton(
                            onClick = { onOpenPdf(order.signedPdfUrl) },
                            modifier = Modifier.minimumInteractiveComponentSize()
                        ) {
                            Icon(
                                Icons.Outlined.PictureAsPdf,
                                contentDescription = stringResource(R.string.doctor_orders_view_pdf_desc),
                                tint = AuDangerText,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}
