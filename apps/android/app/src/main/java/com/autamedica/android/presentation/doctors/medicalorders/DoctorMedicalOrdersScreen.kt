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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuEmptyState
import com.autamedica.android.presentation.common.AuFilterBar
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFilterChipAccent
import com.autamedica.android.presentation.common.AuFloatingActionButton
import com.autamedica.android.presentation.common.AuListRow
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.common.AuSnackbarHost
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.common.DocumentListCard
import com.autamedica.android.presentation.common.DocumentListType
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.autamedica.android.presentation.doctors.common.ClinicalIssuanceAccessPolicy
import com.autamedica.android.presentation.doctors.common.DoctorDocumentBlock
import com.autamedica.android.presentation.doctors.common.formatDocumentShortDate
import com.autamedica.android.presentation.doctors.common.formatPrimaryOrderPracticeSummary
import com.autamedica.android.presentation.doctors.common.resolveVisiblePatientTitle
import com.autamedica.android.presentation.doctors.common.vividIconAndColors
import com.autamedica.android.presentation.prescriptions.components.QrCodeView
import com.autamedica.android.presentation.theme.*

private enum class OrderListDisplayState { LOADING, EMPTY, CONTENT }

@OptIn(ExperimentalMaterial3Api::class)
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
    val reducedMotion = LocalReducedMotion.current

    var selectedOrderForQr by remember { mutableStateOf<MedicalOrder?>(null) }
    var expandedOrderId by remember { mutableStateOf<String?>(null) }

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
    RefreshTwoFactorOnReturn(viewModel::loadTwoFactorStatus)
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
        contentWindowInsets = if (showBackButton) ScaffoldDefaults.contentWindowInsets else WindowInsets(0, 0, 0, 0),
        snackbarHost = { AuSnackbarHost(snackbarHostState) },
        topBar = {
            if (showBackButton) {
                AuTopAppBar(
                    title = stringResource(R.string.doctor_orders_title),
                    onBack = onBack,
                    backContentDescription = stringResource(R.string.doctor_orders_action_back),
                    extraActions = {
                        IconButton(
                            onClick = {
                                viewModel.loadOrders()
                                viewModel.loadEligibility()
                                viewModel.loadTwoFactorStatus()
                            },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = stringResource(R.string.doctor_orders_action_refresh),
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
                            text = stringResource(R.string.doctor_orders_action_new),
                            onClick = onNavigateToCreateOrder,
                            variant = AuButtonVariant.PRIMARY_PEDIDO,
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
            if (uiState.requiresTwoFactorSetup) {
                OrderTwoFactorSetupCard(
                    status = uiState.twoFactorStatus,
                    isChecking = uiState.isCheckingTwoFactor,
                    draftProtectedNote = false,
                    onActivateClick = { openTwoFactorSetup(context) },
                    onVerifyClick = viewModel::loadTwoFactorStatus,
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Md,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                )
            }

            if (uiState.orders.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AuSearchField(
                        query = uiState.searchQuery,
                        onQueryChange = { viewModel.onSearchQueryChange(it) },
                        placeholder = stringResource(R.string.doctor_orders_search_placeholder),
                        clearContentDescription = stringResource(R.string.doctor_orders_clear_search_desc),
                        accentColor = AutamedicaTokens.Colors.OrdersVivid,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md),
                    )

                    AuFilterBar(
                        singleRow = true,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md),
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

                            AuFilterChip(
                                label = "$filterLabel ($count)",
                                selected = isSelected,
                                onClick = { viewModel.setFilter(filter) },
                                selectedContainerColor = AutamedicaTokens.Colors.OrdersSurface,
                                selectedContentColor = AutamedicaTokens.Colors.OrdersText,
                                selectedBorderColor = AutamedicaTokens.Colors.OrdersVivid,
                            )
                        }
                    }
                }
            }

            val displayState = when {
                uiState.isLoading -> OrderListDisplayState.LOADING
                uiState.filteredOrders.isEmpty() -> OrderListDisplayState.EMPTY
                else -> OrderListDisplayState.CONTENT
            }

            AuStateTransition(
                targetState = displayState,
                label = "DoctorOrdersStateTransition",
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
            ) { state ->
                when (state) {
                    OrderListDisplayState.LOADING -> {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            AuLoadingState()
                        }
                    }

                    OrderListDisplayState.EMPTY -> {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(AutamedicaTokens.Spacing.Lg),
                            contentAlignment = Alignment.Center,
                        ) {
                            AuEmptyState(
                                icon = Icons.Outlined.Description,
                                title = stringResource(R.string.doctor_orders_title),
                                description = if (uiState.searchQuery.isNotEmpty()) {
                                    stringResource(R.string.doctor_orders_empty_filtered)
                                } else {
                                    stringResource(R.string.doctor_orders_empty_category)
                                },
                                accentContainer = AutamedicaTokens.Colors.OrdersSurface,
                                accentTint = AutamedicaTokens.Colors.OrdersText,
                            )
                        }
                    }

                    OrderListDisplayState.CONTENT -> {
                        AuFilterTransition(
                            targetState = uiState.selectedFilter to uiState.filteredOrders,
                            contentKey = { it.first },
                            label = "DoctorOrdersFilterTransition",
                            modifier = Modifier.fillMaxSize(),
                        ) { (_, orders) ->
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
                                items(orders, key = { it.id }) { order ->
                                    val isExpanded = expandedOrderId == order.id
                                    MedicalOrderCard(
                                        order = order,
                                        expanded = isExpanded,
                                        onToggleExpand = {
                                            expandedOrderId = if (isExpanded) null else order.id
                                        },
                                        onOpenPdf = onOpenPdf,
                                        onShowQr = { selectedOrderForQr = order },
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

    // QR & Verification Dialog
    selectedOrderForQr?.let { order ->
        AuDialog(
            onDismissRequest = { selectedOrderForQr = null },
            containerColor = AutamedicaTokens.Colors.Surface,
            confirmButton = {
                TextButton(
                    onClick = { selectedOrderForQr = null },
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Text(
                        stringResource(R.string.doctor_orders_qr_dialog_close),
                        color = AutamedicaTokens.Colors.OrdersText,
                        fontWeight = FontWeight.Bold,
                    )
                }
            },
            title = {
                Text(
                    text = stringResource(R.string.doctor_orders_qr_dialog_title),
                    style = AutamedicaTokens.Typography.Section,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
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
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.OrdersSurface,
                            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.OrdersBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(R.string.doctor_orders_qr_dialog_cuir_label),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                    Text(
                                        text = cuir,
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                        clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", cuir))
                                        Toast.makeText(
                                            context,
                                            context.getString(R.string.doctor_orders_qr_dialog_copied_toast),
                                            Toast.LENGTH_SHORT,
                                        ).show()
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize(),
                                ) {
                                    Icon(
                                        Icons.Rounded.ContentCopy,
                                        contentDescription = stringResource(R.string.doctor_orders_qr_dialog_copy_desc),
                                        tint = AutamedicaTokens.Colors.OrdersText,
                                    )
                                }
                            }
                        }
                    }

                    Text(
                        text = stringResource(R.string.doctor_orders_qr_dialog_legal),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            },
        )
    }
}

@Composable
fun MedicalOrderCard(
    order: MedicalOrder,
    onOpenPdf: (String) -> Unit,
    onShowQr: () -> Unit,
    modifier: Modifier = Modifier,
    expanded: Boolean? = null,
    onToggleExpand: (() -> Unit)? = null,
) {
    val context = LocalContext.current

    val (badgeLevel, badgeText) = when (order.status.lowercase()) {
        "signed", "sent" -> SeverityBadgeLevel.SAFE to stringResource(R.string.doctor_orders_badge_signed)
        "draft" -> SeverityBadgeLevel.VIOLET to stringResource(R.string.doctor_orders_badge_draft)
        "cancelled" -> SeverityBadgeLevel.MAJOR to stringResource(R.string.doctor_orders_badge_cancelled)
        else -> SeverityBadgeLevel.NEUTRAL to stringResource(R.string.doctor_rx_badge_pending)
    }

    val (_, studyVivid, studySoft) = order.studyType.vividIconAndColors()
    val (studyLabel, studyLabelColor) = when (order.studyType) {
        StudyType.LABORATORY -> stringResource(R.string.doctor_orders_filter_lab) to AutamedicaTokens.Colors.OrdersText
        StudyType.IMAGING -> stringResource(R.string.doctor_orders_filter_imaging) to AutamedicaTokens.Colors.RxText
        StudyType.CARDIOLOGY -> stringResource(R.string.doctor_orders_filter_cardiology) to AutamedicaTokens.Colors.DangerText
        StudyType.OTHER -> stringResource(R.string.doctor_orders_filter_other) to AutamedicaTokens.Colors.OrdersText
    }
    val documentType = when (order.studyType) {
        StudyType.LABORATORY -> DocumentListType.LAB
        StudyType.IMAGING -> DocumentListType.IMAGING
        StudyType.CARDIOLOGY -> DocumentListType.CARDIO
        StudyType.OTHER -> DocumentListType.OTHER
    }

    val primaryPracticeSummary = formatPrimaryOrderPracticeSummary(
        practices = order.practices,
        fallbackStudyLabel = studyLabel,
        extraOneLabel = stringResource(R.string.doctor_orders_card_more_practices_one),
        extraManyLabel = { count -> context.getString(R.string.doctor_orders_card_more_practices_many, count) },
    )
    val compactSubtitle = listOfNotNull(
        primaryPracticeSummary.takeIf { it.isNotBlank() },
        formatDocumentShortDate(order.createdAt),
    ).joinToString(" · ")

    DocumentListCard(
        type = documentType,
        title = resolveVisiblePatientTitle(
            patientName = order.patientName,
            patientDni = order.patientDni,
            fallbackLabel = stringResource(R.string.doctor_orders_card_patient_default),
        ),
        subtitle = compactSubtitle,
        statusLabel = badgeText,
        statusLevel = badgeLevel,
        expanded = expanded,
        expandStateDescription = if (expanded != null) {
            stringResource(
                if (expanded) R.string.doctor_moment_detail_expanded else R.string.doctor_moment_detail_collapsed,
            )
        } else {
            null
        },
        onClick = onToggleExpand,
        modifier = modifier,
        topContent = {
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                color = studySoft,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, studyVivid.copy(alpha = 0.35f)),
            ) {
                Text(
                    text = studyLabel,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = studyLabelColor,
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Xs,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                )
            }
        },
        bodyContent = {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                Text(
                    text = stringResource(R.string.doctor_orders_practices_header),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    fontWeight = FontWeight.SemiBold,
                )
                order.practices.forEachIndexed { index, practice ->
                    AuListRow(
                        title = practice.name,
                        leadingContent = {
                            Box(
                                modifier = Modifier
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(studyVivid),
                            )
                        },
                        showDivider = index < order.practices.lastIndex,
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Xxs,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                    )
                }
            }

            if (!order.diagnosis.isNullOrBlank()) {
                Text(
                    text = stringResource(R.string.doctor_orders_dx_prefix, order.diagnosis),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    fontWeight = FontWeight.Medium,
                )
            }

            if (!order.notes.isNullOrBlank()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_orders_notes_prefix, order.notes),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!order.cuir.isNullOrBlank()) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_orders_cuir_prefix, order.cuir),
                            style = AutamedicaTokens.Typography.Caption,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.OrdersText,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        IconButton(
                            onClick = {
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                clipboard.setPrimaryClip(ClipData.newPlainText("CUIR", order.cuir))
                                Toast.makeText(
                                    context,
                                    context.getString(R.string.doctor_orders_cuir_copied_toast),
                                    Toast.LENGTH_SHORT,
                                ).show()
                            },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                Icons.Rounded.ContentCopy,
                                contentDescription = stringResource(R.string.doctor_orders_copy_cuir_desc),
                                tint = AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                } else {
                    Spacer(modifier = Modifier.width(1.dp))
                }

                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    IconButton(
                        onClick = onShowQr,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            Icons.Outlined.QrCode,
                            contentDescription = stringResource(R.string.doctor_orders_view_qr_desc),
                            tint = AutamedicaTokens.Colors.OrdersVivid,
                            modifier = Modifier.size(20.dp),
                        )
                    }

                    if (!order.signedPdfUrl.isNullOrBlank()) {
                        IconButton(
                            onClick = { onOpenPdf(order.signedPdfUrl) },
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                Icons.Outlined.PictureAsPdf,
                                contentDescription = stringResource(R.string.doctor_orders_view_pdf_desc),
                                tint = AutamedicaTokens.Colors.DangerText,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                }
            }
        },
    )
}
