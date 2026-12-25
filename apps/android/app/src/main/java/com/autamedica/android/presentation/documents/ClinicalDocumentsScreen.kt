package com.autamedica.android.presentation.documents

import android.net.Uri
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalDocument
import com.autamedica.android.presentation.common.DocumentViewerSource
import com.autamedica.android.presentation.common.InAppDocumentViewerDialog
import com.autamedica.android.presentation.prescriptions.ClinicalDocumentMoment
import com.autamedica.android.presentation.prescriptions.PatientDocumentMomentPolicy
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private val DocsSkyPrimary: Color = AuAccent // #0EA5E9
private val DocsOnSkyPrimary: Color = AutamedicaTokens.Colors.TextPrimary

private data class SelectedFileInfo(
    val uri: Uri,
    val fileName: String,
    val mimeType: String,
    val fileSize: Long,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClinicalDocumentsScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: ClinicalDocumentsViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var selectedFileForUpload by remember { mutableStateOf<SelectedFileInfo?>(null) }
    var showUploadModal by remember { mutableStateOf(false) }
    var activeDocumentViewer by remember { mutableStateOf<DocumentViewerSource?>(null) }
    var expandedDocId by remember { mutableStateOf<String?>(null) }

    val sortedDocuments = remember(uiState.documents) {
        PatientDocumentMomentPolicy.sortDocuments(uiState.documents)
    }
    val (readyDocuments, processingDocuments) = remember(sortedDocuments) {
        sortedDocuments.partition { PatientDocumentMomentPolicy.resolveDocument(it).isUsable }
    }

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri: Uri? ->
        if (uri != null) {
            val contentResolver = context.contentResolver
            var name = "estudio_${System.currentTimeMillis()}"
            var size = 0L

            contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (cursor.moveToFirst()) {
                    if (nameIndex != -1) name = cursor.getString(nameIndex) ?: name
                    if (sizeIndex != -1) size = cursor.getLong(sizeIndex)
                }
            }

            val mime = contentResolver.getType(uri) ?: when {
                name.endsWith(".pdf", ignoreCase = true) -> "application/pdf"
                name.endsWith(".png", ignoreCase = true) -> "image/png"
                name.endsWith(".webp", ignoreCase = true) -> "image/webp"
                else -> "image/jpeg"
            }

            selectedFileForUpload = SelectedFileInfo(
                uri = uri,
                fileName = name,
                mimeType = mime,
                fileSize = size,
            )
            showUploadModal = true
        }
    }

    val uploadSuccessMsg = stringResource(R.string.clinical_docs_upload_success)
    LaunchedEffect(uiState.uploadSuccessMessage) {
        uiState.uploadSuccessMessage?.let {
            snackbarHostState.showSnackbar(uploadSuccessMsg)
            viewModel.dismissSuccessMessage()
            showUploadModal = false
            selectedFileForUpload = null
        }
    }

    Scaffold(
        topBar = {
            Column(modifier = Modifier.fillMaxWidth()) {
                TopAppBar(
                    title = {
                        Column {
                            Text(
                                text = stringResource(R.string.clinical_docs_title),
                                style = AutamedicaTokens.Typography.Title,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.semantics { heading() },
                            )
                            Text(
                                text = stringResource(R.string.clinical_docs_subtitle),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    },
                    navigationIcon = {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.clinical_docs_back),
                                tint = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    },
                    actions = {
                        IconButton(
                            onClick = viewModel::refresh,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Refresh,
                                contentDescription = stringResource(R.string.clinical_docs_refresh),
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
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { filePickerLauncher.launch("*/*") },
                containerColor = DocsSkyPrimary,
                contentColor = DocsOnSkyPrimary,
                shape = AutamedicaTokens.Shapes.Pill,
                icon = {
                    Icon(
                        imageVector = Icons.Outlined.CloudUpload,
                        contentDescription = null,
                    )
                },
                text = {
                    Text(
                        text = stringResource(R.string.clinical_docs_fab_upload),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) },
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
            when {
                uiState.isLoading && uiState.documents.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .semantics { liveRegion = LiveRegionMode.Polite },
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            CircularProgressIndicator(
                                color = DocsSkyPrimary,
                                strokeWidth = 3.dp,
                            )
                            Text(
                                text = stringResource(R.string.clinical_docs_loading),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }

                uiState.error != null && uiState.documents.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Lg)
                            .semantics { liveRegion = LiveRegionMode.Assertive },
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.Danger,
                                modifier = Modifier.size(54.dp),
                            )
                            Text(
                                text = stringResource(R.string.clinical_docs_error_loading),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            Text(
                                text = uiState.error ?: "",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                            Button(
                                onClick = viewModel::loadDocuments,
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = DocsSkyPrimary,
                                    contentColor = DocsOnSkyPrimary,
                                ),
                                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                            ) {
                                Text(
                                    text = stringResource(R.string.clinical_docs_retry),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }

                sortedDocuments.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Lg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = AutamedicaTokens.Colors.RxSurface,
                                modifier = Modifier.size(72.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Outlined.UploadFile,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.RxText,
                                        modifier = Modifier.size(36.dp),
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.clinical_docs_empty_title),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.semantics { heading() },
                            )
                            Text(
                                text = stringResource(R.string.clinical_docs_empty_desc),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                            Button(
                                onClick = { filePickerLauncher.launch("*/*") },
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = DocsSkyPrimary,
                                    contentColor = DocsOnSkyPrimary,
                                ),
                                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Add,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(R.string.clinical_docs_select_file),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }

                else -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(
                            start = AutamedicaTokens.Spacing.Md,
                            end = AutamedicaTokens.Spacing.Md,
                            top = AutamedicaTokens.Spacing.Md,
                            bottom = AutamedicaTokens.Spacing.Lg,
                        ),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        if (readyDocuments.isNotEmpty()) {
                            item(key = "docs_section_available") {
                                Text(
                                    text = stringResource(R.string.clinical_docs_section_available, readyDocuments.size),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.semantics { heading() },
                                )
                            }
                            items(
                                items = readyDocuments,
                                key = { it.id },
                            ) { doc ->
                                ClinicalDocumentCard(
                                    document = doc,
                                    expanded = expandedDocId == doc.id,
                                    onToggleExpand = {
                                        expandedDocId = PatientDocumentMomentPolicy.toggleExpandedId(
                                            expandedDocId,
                                            doc.id,
                                        )
                                    },
                                    onOpen = {
                                        val ext = if (doc.isImage) "jpg" else "pdf"
                                        activeDocumentViewer = DocumentViewerSource.RemoteDocumentUrl(
                                            url = doc.fileUrl,
                                            title = doc.title,
                                            fileName = "${doc.title.ifBlank { "Estudio" }}.$ext",
                                            isImageHint = doc.isImage,
                                        )
                                    },
                                )
                            }
                        }

                        if (processingDocuments.isNotEmpty()) {
                            item(key = "docs_section_processing") {
                                Text(
                                    text = stringResource(R.string.clinical_docs_section_processing, processingDocuments.size),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                    modifier = Modifier
                                        .padding(top = AutamedicaTokens.Spacing.Xs)
                                        .semantics { heading() },
                                )
                            }
                            items(
                                items = processingDocuments,
                                key = { it.id },
                            ) { doc ->
                                ClinicalDocumentCard(
                                    document = doc,
                                    expanded = expandedDocId == doc.id,
                                    onToggleExpand = {
                                        expandedDocId = PatientDocumentMomentPolicy.toggleExpandedId(
                                            expandedDocId,
                                            doc.id,
                                        )
                                    },
                                    onOpen = {},
                                )
                            }
                        }

                        item(key = "docs_fab_spacer") { Spacer(modifier = Modifier.height(72.dp)) }
                    }
                }
            }
        }
    }

    activeDocumentViewer?.let { docSource ->
        InAppDocumentViewerDialog(
            source = docSource,
            onDismiss = { activeDocumentViewer = null },
        )
    }

    if (showUploadModal && selectedFileForUpload != null) {
        val fileInfo = selectedFileForUpload!!
        UploadDocumentDialog(
            fileInfo = fileInfo,
            isUploading = uiState.isUploading,
            errorMessage = uiState.error,
            onDismiss = {
                if (!uiState.isUploading) {
                    showUploadModal = false
                    selectedFileForUpload = null
                    viewModel.clearError()
                }
            },
            onConfirm = { title, type ->
                val stream = context.contentResolver.openInputStream(fileInfo.uri)
                if (stream != null) {
                    viewModel.uploadDocument(
                        title = title,
                        type = type,
                        fileName = fileInfo.fileName,
                        mimeType = fileInfo.mimeType,
                        inputStream = stream,
                    )
                } else {
                    Toast.makeText(context, context.getString(R.string.clinical_docs_toast_read_error), Toast.LENGTH_SHORT).show()
                }
            },
        )
    }
}

@Composable
private fun ClinicalDocumentCard(
    document: ClinicalDocument,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val moment = remember(document) { PatientDocumentMomentPolicy.resolveDocument(document) }
    val formattedDate = formatDocumentDate(document.dateRecorded)
    val stateLabel = if (moment.isUsable) {
        stringResource(R.string.clinical_docs_state_ready)
    } else {
        stringResource(R.string.clinical_docs_state_processing)
    }
    val expandStateLabel = if (expanded) {
        stringResource(R.string.clinical_docs_state_expanded)
    } else {
        stringResource(R.string.clinical_docs_state_collapsed)
    }

    val (icon, iconColor, iconBg) = when {
        !moment.isUsable -> Triple(Icons.Outlined.Schedule, AutamedicaTokens.Colors.TextSecondary, AutamedicaTokens.Colors.SurfaceMuted)
        document.isPdf -> Triple(Icons.Outlined.PictureAsPdf, AutamedicaTokens.Colors.DangerText, AutamedicaTokens.Colors.DangerSurface)
        document.isImage -> Triple(Icons.Outlined.Image, AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface)
        document.type == "lab_result" -> Triple(Icons.Outlined.Biotech, AutamedicaTokens.Colors.SuccessText, AutamedicaTokens.Colors.SuccessSurface)
        else -> Triple(Icons.Outlined.Description, AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface)
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { stateDescription = stateLabel },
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
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = iconBg,
                    modifier = Modifier.size(44.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = icon,
                            contentDescription = null,
                            tint = iconColor,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = document.title,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = if (moment.isUsable) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = formatDocumentType(document.type),
                        style = AutamedicaTokens.Typography.Caption,
                        color = if (moment.isUsable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextMuted,
                        fontWeight = FontWeight.SemiBold,
                    )
                }

                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                ClinicalDocumentStatusBadge(moment = moment)
            }

            if (formattedDate.isNotBlank()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = if (moment.isUsable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = if (moment.isUsable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(15.dp),
                        )
                        Text(
                            text = stringResource(R.string.clinical_docs_date_recorded, formattedDate),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = if (moment.isUsable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .semantics { stateDescription = expandStateLabel }
                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (expanded) {
                        stringResource(R.string.clinical_docs_toggle_hide_detail)
                    } else {
                        stringResource(R.string.clinical_docs_toggle_show_detail)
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
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Xxs),
                ) {
                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                    if (document.fileName.isNotBlank()) {
                        Text(
                            text = stringResource(R.string.clinical_docs_file_label, document.fileName),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    if (document.formattedFileSize.isNotBlank()) {
                        Text(
                            text = "${formatDocumentType(document.type)} · ${document.formattedFileSize}",
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }
            }

            if (moment.canOpen) {
                Button(
                    onClick = onOpen,
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = DocsSkyPrimary,
                        contentColor = DocsOnSkyPrimary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.OpenInNew,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.clinical_docs_action_open),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            } else {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.WarningSurface,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.WarningBorder,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Schedule,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.WarningContent,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = stringResource(R.string.clinical_docs_processing_hint),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.WarningContent,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ClinicalDocumentStatusBadge(moment: ClinicalDocumentMoment) {
    val label = if (moment.isUsable) {
        stringResource(R.string.clinical_docs_status_ready)
    } else {
        stringResource(R.string.clinical_docs_status_processing)
    }
    val bg = if (moment.isUsable) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.WarningSurface
    val border = if (moment.isUsable) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.WarningBorder
    val fg = if (moment.isUsable) AutamedicaTokens.Colors.SuccessText else AutamedicaTokens.Colors.WarningContent
    val icon = if (moment.isUsable) Icons.Rounded.CheckCircle else Icons.Outlined.Schedule

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = bg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, border),
        modifier = Modifier.semantics { stateDescription = label },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = fg,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                color = fg,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun formatDocumentDate(dateStr: String?): String {
    val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    if (dateStr.isNullOrBlank()) return ""
    return runCatching {
        val localDate = try {
            OffsetDateTime.parse(dateStr).toLocalDate()
        } catch (_: Exception) {
            try {
                Instant.parse(dateStr).atZone(ZoneId.systemDefault()).toLocalDate()
            } catch (_: Exception) {
                LocalDate.parse(dateStr.take(10))
            }
        }
        localDate.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
    }.getOrDefault(dateStr.take(10))
}

@Composable
private fun formatDocumentType(type: String): String {
    return when (type.lowercase()) {
        "lab_result", "laboratorio" -> stringResource(R.string.clinical_docs_type_lab)
        "imaging", "imagen", "imagenologia" -> stringResource(R.string.clinical_docs_type_imaging)
        else -> stringResource(R.string.clinical_docs_type_other)
    }
}

@Composable
private fun UploadDocumentDialog(
    fileInfo: SelectedFileInfo,
    isUploading: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (title: String, type: String) -> Unit,
) {
    var title by remember { mutableStateOf(fileInfo.fileName.substringBeforeLast(".")) }
    var selectedType by remember { mutableStateOf("lab_result") }
    val selectedStateLabel = stringResource(R.string.clinical_docs_state_selected)
    val unselectedStateLabel = stringResource(R.string.clinical_docs_state_unselected)

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = stringResource(R.string.clinical_docs_dialog_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = if (fileInfo.mimeType.contains("pdf")) Icons.Outlined.PictureAsPdf else Icons.Outlined.Image,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.RxText,
                            modifier = Modifier.size(20.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Column {
                            Text(
                                text = fileInfo.fileName,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (fileInfo.fileSize > 0) {
                                val sizeText = if (fileInfo.fileSize < 1024 * 1024) {
                                    "${fileInfo.fileSize / 1024} KB"
                                } else {
                                    "${fileInfo.fileSize / (1024 * 1024)} MB"
                                }
                                Text(
                                    text = sizeText,
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text(stringResource(R.string.clinical_docs_input_title_label)) },
                    placeholder = { Text(stringResource(R.string.clinical_docs_input_title_placeholder)) },
                    singleLine = true,
                    enabled = !isUploading,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = DocsSkyPrimary,
                        focusedLabelColor = AutamedicaTokens.Colors.RxText,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
                    ),
                )

                Text(
                    text = stringResource(R.string.clinical_docs_type_selector_label),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )

                val types = listOf(
                    "lab_result" to stringResource(R.string.clinical_docs_chip_lab),
                    "imaging" to stringResource(R.string.clinical_docs_chip_imaging),
                    "document" to stringResource(R.string.clinical_docs_chip_document),
                )

                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    types.forEach { (key, label) ->
                        val isSelected = selectedType == key
                        FilterChip(
                            selected = isSelected,
                            onClick = { if (!isUploading) selectedType = key },
                            modifier = Modifier
                                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                                .semantics {
                                    selected = isSelected
                                    stateDescription = if (isSelected) selectedStateLabel else unselectedStateLabel
                                },
                            label = {
                                Text(
                                    text = label,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = AutamedicaTokens.Colors.RxSurface,
                                selectedLabelColor = AutamedicaTokens.Colors.RxText,
                            ),
                        )
                    }
                }

                if (isUploading) {
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .semantics { liveRegion = LiveRegionMode.Polite },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(24.dp),
                            color = DocsSkyPrimary,
                            strokeWidth = 2.5.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                        Text(
                            text = stringResource(R.string.clinical_docs_uploading),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }

                if (errorMessage != null && !isUploading) {
                    Text(
                        text = errorMessage,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(title.ifBlank { fileInfo.fileName }, selectedType) },
                enabled = !isUploading && title.isNotBlank(),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = DocsSkyPrimary,
                    contentColor = DocsOnSkyPrimary,
                ),
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                Text(
                    text = stringResource(R.string.clinical_docs_confirm_upload),
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        },
        dismissButton = {
            if (!isUploading) {
                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                ) {
                    Text(
                        text = stringResource(R.string.clinical_docs_cancel),
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }
        },
        containerColor = AutamedicaTokens.Colors.Surface,
    )
}
