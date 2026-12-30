package com.autamedica.android.presentation.doctors.signature

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.autamedica.android.R
import com.autamedica.android.domain.model.DOCTOR_ARGENTINE_PROVINCES
import com.autamedica.android.domain.model.DOCTOR_BRAZIL_UFS
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.autamedica.android.domain.model.RegulatoryJurisdiction
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.doctors.common.DoctorAccessScreen
import com.autamedica.android.presentation.doctors.common.DoctorLocale
import com.autamedica.android.presentation.doctors.common.DoctorSupport
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.doctors.common.credentialLabel

private enum class SignatureInputMode { DRAW, UPLOAD }

/**
 * Full doctor professional identity screen:
 * 1. Visual signature (draw on Canvas or upload PNG/WebP/JPEG via POST /api/doctors/signature)
 * 2. Visual stamp (upload image + preview via POST /api/doctors/signature)
 * 3. Country-specific professional credentials editor (POST /api/profiles/doctors)
 * 4. Official SISA/REFEPS (AR) or CFM (BR) license validation
 *
 * Explicitly distinguishes visual signature/stamp assets from cryptographic PAdES signing.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorSignatureScreen(
    onNavigateBack: () -> Unit,
    selectedCredential: DoctorCredential? = null,
    showVisualAssetsOnly: Boolean = false,
    viewModel: DoctorSignatureViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(viewModel) {
        if (state.doctorUserId == null && state.blockedAccess == null) viewModel.loadDoctorJurisdiction()
    }
    DoctorLocale(state.careCountry) {
        val blocked = state.blockedAccess
        if (blocked != null) {
            DoctorAccessScreen(blocked, viewModel::loadDoctorJurisdiction, onNavigateBack)
        } else {
            DoctorCredentialEditor(state, viewModel, selectedCredential, showVisualAssetsOnly, onNavigateBack)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DoctorCredentialEditor(
    state: DoctorSignatureState,
    viewModel: DoctorSignatureViewModel,
    selectedCredential: DoctorCredential?,
    showVisualAssetsOnly: Boolean,
    onNavigateBack: () -> Unit,
) {
    val showAll = selectedCredential == null && !showVisualAssetsOnly
    val showVisual = showAll || showVisualAssetsOnly || selectedCredential == DoctorCredential.SIGNATURE || selectedCredential == DoctorCredential.STAMP
    val showProfessional = (!showVisual && selectedCredential?.fileKind == null) || showAll
    var verifyDocument by remember { mutableStateOf("") }
    val verifyLicense = if (state.careCountry == "BR") {
        "CRM-${state.ufBrazil.orEmpty()} ${state.licenseNumber.filter(Char::isDigit)}"
    } else state.licenseNumber.trim()
    var signatureMode by remember { mutableStateOf(SignatureInputMode.DRAW) }
    var drawingCanvasSize by remember { mutableStateOf(IntSize.Zero) }
    val strokes = remember { mutableStateListOf<List<Offset>>() }
    var currentStroke by remember { mutableStateOf<List<Offset>>(emptyList()) }

    LaunchedEffect(state.savedProfessional) {
        if (state.careCountry == "BR") verifyDocument = state.cpf.filter(Char::isDigit).take(11)
    }

    val jurisdiction = resolveRegulatoryJurisdiction(
        countryCode = state.careCountry,
        licenseType = state.licenseType,
        ufBrazil = state.ufBrazil,
        doctorLicense = state.licenseNumber,
    )
    val isBrazil = jurisdiction == RegulatoryJurisdiction.BR

    val launchSignaturePicker = rememberDoctorVisualAssetPickerLauncher(
        onPicked = { bytes, mime ->
            viewModel.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, bytes, mime)
        },
        onError = { errorRes ->
            viewModel.onAssetPickerError(DoctorVisualAssetType.SIGNATURE, errorRes)
        },
    )

    val launchSignatureCamera = rememberDoctorCameraPhotoLauncher(
        onCaptured = { bytes, mime ->
            viewModel.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, bytes, mime)
        },
        onError = { errorRes ->
            viewModel.onAssetPickerError(DoctorVisualAssetType.SIGNATURE, errorRes)
        },
    )

    val launchStampPicker = rememberDoctorVisualAssetPickerLauncher(
        onPicked = { bytes, mime ->
            viewModel.uploadVisualAsset(DoctorVisualAssetType.STAMP, bytes, mime)
        },
        onError = { errorRes ->
            viewModel.onAssetPickerError(DoctorVisualAssetType.STAMP, errorRes)
        },
    )

    val launchStampCamera = rememberDoctorCameraPhotoLauncher(
        onCaptured = { bytes, mime ->
            viewModel.uploadVisualAsset(DoctorVisualAssetType.STAMP, bytes, mime)
        },
        onError = { errorRes ->
            viewModel.onAssetPickerError(DoctorVisualAssetType.STAMP, errorRes)
        },
    )

    Scaffold(
        topBar = {
            AuTopAppBar(
                title = when {
                    showVisualAssetsOnly -> stringResource(R.string.doctor_activation_step_signature_stamp_title)
                    selectedCredential != null -> credentialLabel(selectedCredential, state.careCountry)
                    else -> stringResource(R.string.doctor_identity_screen_title)
                },
                onBack = onNavigateBack,
                backContentDescription = stringResource(R.string.clinical_ops_back),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .verticalScroll(rememberScrollState())
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            if (state.isLoadingProfile) {
                AuLoadingState(
                    modifier = Modifier.fillMaxWidth(),
                )
                return@Column
            }

            for (item in listOf(DoctorCredential.IDENTITY, DoctorCredential.DEGREE)) {
                if (showAll || selectedCredential == item) DoctorCredentialFileCard(item, state, viewModel)
            }

            // Explicit disclaimer: visual signature/stamp assets are NOT cryptographic PAdES.
            if (showVisual) Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = AutamedicaTokens.Colors.RxSurface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    verticalAlignment = Alignment.Top,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Info,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.SkyAction,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.doctor_identity_visual_disclaimer),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.SkyAction,
                    )
                }
            }

            // 1. Visual Signature Section (Draw, Camera Photo, or Gallery Upload)
            if (showAll || showVisualAssetsOnly || selectedCredential == DoctorCredential.SIGNATURE) VisualSignatureCard(
                signatureImageUrl = state.signatureImageUrl,
                mode = signatureMode,
                isUploading = state.isUploadingSignature,
                successRes = state.signatureSuccessRes,
                errorRes = state.signatureErrorRes,
                strokes = strokes,
                currentStroke = currentStroke,
                onModeChange = { signatureMode = it },
                onCanvasSizeChange = { drawingCanvasSize = it },
                onStartStroke = { offset -> currentStroke = listOf(offset) },
                onMoveStroke = { offset -> currentStroke = currentStroke + offset },
                onEndStroke = {
                    if (currentStroke.isNotEmpty()) {
                        strokes.add(currentStroke)
                        currentStroke = emptyList()
                    }
                },
                onClearStrokes = {
                    strokes.clear()
                    currentStroke = emptyList()
                },
                onSaveDrawn = {
                    val allStrokes = buildList {
                        addAll(strokes)
                        if (currentStroke.isNotEmpty()) add(currentStroke)
                    }
                    val pngBytes = renderSignatureStrokesToPng(
                        strokes = allStrokes,
                        canvasWidth = drawingCanvasSize.width,
                        canvasHeight = drawingCanvasSize.height,
                    )
                    if (pngBytes == null) {
                        viewModel.onAssetPickerError(
                            DoctorVisualAssetType.SIGNATURE,
                            R.string.doctor_visual_signature_empty_error,
                        )
                    } else {
                        viewModel.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, pngBytes, "image/png")
                    }
                },
                onTakePhoto = launchSignatureCamera,
                onPickImage = launchSignaturePicker,
            )

            // 2. Visual Stamp Section (Camera Photo, Gallery Upload + Preview)
            if (showAll || showVisualAssetsOnly || selectedCredential == DoctorCredential.STAMP) VisualStampCard(
                stampImageUrl = state.stampImageUrl,
                isUploading = state.isUploadingStamp,
                successRes = state.stampSuccessRes,
                errorRes = state.stampErrorRes,
                onTakePhoto = launchStampCamera,
                onPickImage = launchStampPicker,
            )

            // 3. Professional Credentials Editor (AR vs BR)
            if (showProfessional) DoctorCredentialsEditorCard(
                state = state,
                isBrazil = isBrazil,
                onLicenseTypeChange = viewModel::onLicenseTypeChange,
                onLicenseNumberChange = viewModel::onLicenseNumberChange,
                onUfBrazilChange = viewModel::onUfBrazilChange,
                onRqeNumberChange = viewModel::onRqeNumberChange,
                onCpfChange = viewModel::onCpfChange,
                onSpecialtyChange = viewModel::onSpecialtyChange,
                onSubspecialtyChange = viewModel::onSubspecialtyChange,
                onRefepsIdChange = viewModel::onRefepsIdChange,
                onAutocompleteRefepsFromSss = { viewModel.autocompleteRefepsFromSss(verifyDocument) },
                onEnrollmentEntityChange = viewModel::onEnrollmentEntityChange,
                onEnrollmentJurisdictionChange = viewModel::onEnrollmentJurisdictionChange,
                onProfessionalAddressChange = viewModel::onProfessionalAddressChange,
                onSave = viewModel::saveProfessionalProfile,
            )

            // 4. Official License Verification (SISA/REFEPS or CFM)
            if (showAll || selectedCredential == DoctorCredential.LICENSE || selectedCredential == DoctorCredential.REFEPS) OfficialLicenseVerificationCard(
                state = state,
                jurisdiction = jurisdiction,
                dni = verifyDocument,
                onDniChange = { verifyDocument = it.filter(Char::isDigit).take(11) },
                onVerify = { viewModel.validateDoctorLicense(verifyDocument, verifyLicense) },
            )

            // 5. Remote / Cryptographic Signing Notice
            if (showVisual) Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Info,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.signature_remote_pending_notice),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            DoctorSupport()
        }
    }
}

@Composable
private fun StatusPillBadge(
    configured: Boolean,
    masculine: Boolean = false,
) {
    val bgColor = if (configured) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.WarningSurface
    val fgColor = if (configured) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.WarningContent
    val labelRes = when {
        configured && masculine -> R.string.doctor_identity_status_configured_masc
        configured -> R.string.doctor_identity_status_configured
        else -> R.string.doctor_identity_status_pending
    }
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
        color = bgColor,
        modifier = Modifier.wrapContentWidth(unbounded = false),
    ) {
        Text(
            text = stringResource(labelRes),
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            color = fgColor,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
        )
    }
}

@Composable
private fun VisualSignatureCard(
    signatureImageUrl: String?,
    mode: SignatureInputMode,
    isUploading: Boolean,
    successRes: Int?,
    errorRes: Int?,
    strokes: List<List<Offset>>,
    currentStroke: List<Offset>,
    onModeChange: (SignatureInputMode) -> Unit,
    onCanvasSizeChange: (IntSize) -> Unit,
    onStartStroke: (Offset) -> Unit,
    onMoveStroke: (Offset) -> Unit,
    onEndStroke: () -> Unit,
    onClearStrokes: () -> Unit,
    onSaveDrawn: () -> Unit,
    onTakePhoto: () -> Unit,
    onPickImage: () -> Unit,
) {
    val latestStartStroke by rememberUpdatedState(onStartStroke)
    val latestMoveStroke by rememberUpdatedState(onMoveStroke)
    val latestEndStroke by rememberUpdatedState(onEndStroke)

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_visual_signature_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = stringResource(R.string.doctor_visual_signature_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
                StatusPillBadge(configured = !signatureImageUrl.isNullOrBlank())
            }

            if (!signatureImageUrl.isNullOrBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(112.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
                        .background(AutamedicaTokens.Colors.SurfaceSubtle)
                        .border(1.dp, AutamedicaTokens.Colors.BorderStrong, RoundedCornerShape(AutamedicaTokens.Radius.Md))
                        .padding(AutamedicaTokens.Spacing.Xs),
                    contentAlignment = Alignment.Center,
                ) {
                    AsyncImage(
                        model = signatureImageUrl,
                        contentDescription = stringResource(R.string.doctor_visual_signature_preview_cd),
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                AuFilterChip(
                    selected = mode == SignatureInputMode.DRAW,
                    onClick = { onModeChange(SignatureInputMode.DRAW) },
                    enabled = !isUploading,
                    label = { Text(stringResource(R.string.doctor_visual_signature_tab_draw)) },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Outlined.Edit,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                    },
                )
                AuFilterChip(
                    selected = mode == SignatureInputMode.UPLOAD,
                    onClick = { onModeChange(SignatureInputMode.UPLOAD) },
                    enabled = !isUploading,
                    label = { Text(stringResource(R.string.doctor_visual_signature_tab_upload)) },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Rounded.CloudUpload,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                    },
                )
            }

            if (mode == SignatureInputMode.DRAW) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(170.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Lg))
                        .background(AutamedicaTokens.Colors.Surface)
                        .border(1.5.dp, AutamedicaTokens.Colors.BorderInteractive, RoundedCornerShape(AutamedicaTokens.Radius.Lg))
                        .onSizeChanged(onCanvasSizeChange)
                        .pointerInput(isUploading) {
                            if (isUploading) return@pointerInput
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                down.consume()
                                latestStartStroke(down.position)
                                do {
                                    val event = awaitPointerEvent()
                                    val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                    if (change.pressed) {
                                        change.consume()
                                        latestMoveStroke(change.position)
                                    } else {
                                        change.consume()
                                        break
                                    }
                                } while (true)
                                latestEndStroke()
                            }
                        },
                ) {
                    if (strokes.isEmpty() && currentStroke.isEmpty()) {
                        Text(
                            text = stringResource(R.string.doctor_visual_signature_canvas_hint),
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val drawStroke: (List<Offset>) -> Unit = { points ->
                            if (points.size == 1) {
                                drawCircle(
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    radius = 3.dp.toPx(),
                                    center = points.first(),
                                )
                            } else if (points.size > 1) {
                                val path = Path().apply {
                                    moveTo(points.first().x, points.first().y)
                                    for (i in 1 until points.size) {
                                        lineTo(points[i].x, points[i].y)
                                    }
                                }
                                drawPath(
                                    path = path,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                    style = Stroke(
                                        width = 3.dp.toPx(),
                                        cap = StrokeCap.Round,
                                        join = StrokeJoin.Round,
                                    ),
                                )
                            }
                        }
                        strokes.forEach(drawStroke)
                        if (currentStroke.isNotEmpty()) drawStroke(currentStroke)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    OutlinedButton(
                        onClick = onClearStrokes,
                        enabled = !isUploading && (strokes.isNotEmpty() || currentStroke.isNotEmpty()),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Delete,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.doctor_visual_signature_clear),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Button(
                        onClick = onSaveDrawn,
                        enabled = !isUploading && (strokes.isNotEmpty() || currentStroke.isNotEmpty()),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                        modifier = Modifier.weight(1f),
                    ) {
                        if (isUploading) {
                            AuSpinner(
                                strokeWidth = 2.dp,
                                color = AutamedicaTokens.Colors.OnSkyAction,
                                size = 16.dp,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Check,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.doctor_visual_signature_save_drawn),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Button(
                        onClick = onTakePhoto,
                        enabled = !isUploading,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.SkyAction,
                            contentColor = AutamedicaTokens.Colors.OnSkyAction,
                        ),
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        if (isUploading) {
                            AuSpinner(
                                strokeWidth = 2.dp,
                                color = AutamedicaTokens.Colors.OnSkyAction,
                                size = 16.dp,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(stringResource(R.string.doctor_visual_asset_uploading))
                        } else {
                            Icon(
                                imageVector = Icons.Outlined.CameraAlt,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(stringResource(R.string.doctor_visual_signature_take_photo))
                        }
                    }
                    OutlinedButton(
                        onClick = onPickImage,
                        enabled = !isUploading,
                        shape = AutamedicaTokens.Shapes.Pill,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CloudUpload,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(stringResource(R.string.doctor_visual_signature_pick_image))
                    }
                }
            }

            if (successRes != null) {
                Text(
                    text = stringResource(successRes),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.CertificateText,
                    fontWeight = FontWeight.Medium,
                )
            }
            if (errorRes != null) {
                Text(
                    text = stringResource(errorRes),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
    }
}

@Composable
private fun VisualStampCard(
    stampImageUrl: String?,
    isUploading: Boolean,
    successRes: Int?,
    errorRes: Int?,
    onTakePhoto: () -> Unit,
    onPickImage: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_visual_stamp_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = stringResource(R.string.doctor_visual_stamp_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
                StatusPillBadge(configured = !stampImageUrl.isNullOrBlank(), masculine = true)
            }

            if (!stampImageUrl.isNullOrBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(120.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
                        .background(AutamedicaTokens.Colors.SurfaceSubtle)
                        .border(1.dp, AutamedicaTokens.Colors.BorderStrong, RoundedCornerShape(AutamedicaTokens.Radius.Md))
                        .padding(AutamedicaTokens.Spacing.Xs),
                    contentAlignment = Alignment.Center,
                ) {
                    AsyncImage(
                        model = stampImageUrl,
                        contentDescription = stringResource(R.string.doctor_visual_stamp_preview_cd),
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Button(
                    onClick = onTakePhoto,
                    enabled = !isUploading,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.SkyAction,
                        contentColor = AutamedicaTokens.Colors.OnSkyAction,
                    ),
                    shape = AutamedicaTokens.Shapes.Pill,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    if (isUploading) {
                        AuSpinner(
                            strokeWidth = 2.dp,
                            color = AutamedicaTokens.Colors.OnSkyAction,
                            size = 16.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(stringResource(R.string.doctor_visual_asset_uploading))
                    } else {
                        Icon(
                            imageVector = Icons.Outlined.CameraAlt,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(stringResource(R.string.doctor_visual_stamp_take_photo))
                    }
                }

                OutlinedButton(
                    onClick = onPickImage,
                    enabled = !isUploading,
                    shape = AutamedicaTokens.Shapes.Pill,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CloudUpload,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(
                            if (stampImageUrl.isNullOrBlank()) R.string.doctor_visual_stamp_pick_image
                            else R.string.doctor_visual_stamp_replace_image,
                        ),
                    )
                }
            }

            if (successRes != null) {
                Text(
                    text = stringResource(successRes),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.CertificateText,
                    fontWeight = FontWeight.Medium,
                )
            }
            if (errorRes != null) {
                Text(
                    text = stringResource(errorRes),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
    }
}

@Composable
private fun DoctorCredentialsEditorCard(
    state: DoctorSignatureState,
    isBrazil: Boolean,
    onLicenseTypeChange: (String) -> Unit,
    onLicenseNumberChange: (String) -> Unit,
    onUfBrazilChange: (String) -> Unit,
    onRqeNumberChange: (String) -> Unit,
    onCpfChange: (String) -> Unit,
    onSpecialtyChange: (String) -> Unit,
    onSubspecialtyChange: (String) -> Unit,
    onRefepsIdChange: (String) -> Unit,
    onAutocompleteRefepsFromSss: () -> Unit,
    onEnrollmentEntityChange: (String) -> Unit,
    onEnrollmentJurisdictionChange: (String) -> Unit,
    onProfessionalAddressChange: (String) -> Unit,
    onSave: () -> Unit,
) {
    var ufDropdownOpen by remember { mutableStateOf(false) }
    var provinceDropdownOpen by remember { mutableStateOf(false) }

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.doctor_credentials_section_title),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = stringResource(R.string.doctor_credentials_section_subtitle),
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextMuted,
            )

            if (!isBrazil) {
                Text(
                    text = stringResource(R.string.doctor_credentials_license_type_label),
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    AuFilterChip(
                        selected = state.licenseType.equals("MN", ignoreCase = true) || state.licenseType.isNullOrBlank(),
                        onClick = { onLicenseTypeChange("MN") },
                        enabled = !state.isSavingProfile,
                        label = { Text("MN") },
                    )
                    AuFilterChip(
                        selected = state.licenseType.equals("MP", ignoreCase = true),
                        onClick = { onLicenseTypeChange("MP") },
                        enabled = !state.isSavingProfile,
                        label = { Text("MP") },
                    )
                }
            }

            OutlinedTextField(
                value = state.licenseNumber,
                onValueChange = onLicenseNumberChange,
                label = {
                    Text(
                        stringResource(
                            if (isBrazil) R.string.doctor_credentials_license_number_br
                            else R.string.doctor_credentials_license_number_ar,
                        ),
                    )
                },
                singleLine = true,
                enabled = !state.isSavingProfile,
                modifier = Modifier.fillMaxWidth(),
            )

            if (isBrazil) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = state.ufBrazil.orEmpty(),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(stringResource(R.string.doctor_credentials_uf_label)) },
                        placeholder = { Text(stringResource(R.string.doctor_credentials_uf_placeholder)) },
                        trailingIcon = {
                            Icon(imageVector = Icons.Rounded.ArrowDropDown, contentDescription = null)
                        },
                        enabled = !state.isSavingProfile,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !state.isSavingProfile) { ufDropdownOpen = true },
                    )
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .clickable(enabled = !state.isSavingProfile) { ufDropdownOpen = true },
                    )
                    DropdownMenu(
                        expanded = ufDropdownOpen,
                        onDismissRequest = { ufDropdownOpen = false },
                        modifier = Modifier.heightIn(max = 280.dp),
                    ) {
                        DOCTOR_BRAZIL_UFS.forEach { uf ->
                            DropdownMenuItem(
                                text = { Text(uf) },
                                onClick = {
                                    onUfBrazilChange(uf)
                                    ufDropdownOpen = false
                                },
                            )
                        }
                    }
                }

                OutlinedTextField(
                    value = state.rqeNumber,
                    onValueChange = onRqeNumberChange,
                    label = { Text(stringResource(R.string.doctor_credentials_rqe_label)) },
                    singleLine = true,
                    enabled = !state.isSavingProfile,
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = state.cpf,
                    onValueChange = onCpfChange,
                    label = { Text(stringResource(R.string.doctor_credentials_cpf_label)) },
                    singleLine = true,
                    enabled = !state.isSavingProfile,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                Box(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = state.enrollmentJurisdiction,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(stringResource(R.string.doctor_credentials_jurisdiction_label)) },
                        placeholder = { Text(stringResource(R.string.doctor_credentials_jurisdiction_placeholder)) },
                        trailingIcon = {
                            Icon(imageVector = Icons.Rounded.ArrowDropDown, contentDescription = null)
                        },
                        enabled = !state.isSavingProfile,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .clickable(enabled = !state.isSavingProfile) { provinceDropdownOpen = true },
                    )
                    DropdownMenu(
                        expanded = provinceDropdownOpen,
                        onDismissRequest = { provinceDropdownOpen = false },
                        modifier = Modifier.heightIn(max = 280.dp),
                    ) {
                        DOCTOR_ARGENTINE_PROVINCES.forEach { province ->
                            DropdownMenuItem(
                                text = { Text(province) },
                                onClick = {
                                    onEnrollmentJurisdictionChange(province)
                                    provinceDropdownOpen = false
                                },
                            )
                        }
                    }
                }

                OutlinedTextField(
                    value = state.refepsId,
                    onValueChange = onRefepsIdChange,
                    label = { Text(stringResource(R.string.doctor_credentials_refeps_label)) },
                    singleLine = true,
                    enabled = !state.isSavingProfile,
                    modifier = Modifier.fillMaxWidth(),
                )

                if (state.refepsAutocompletedFromSss) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.AutoAwesome,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.SkyAction,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                text = stringResource(R.string.doctor_refeps_sss_autocompleted_hint),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.RxText,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }

                OutlinedButton(
                    onClick = onAutocompleteRefepsFromSss,
                    enabled = !state.isSavingProfile && !state.isLookingUpSssRefeps,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = AutamedicaTokens.Colors.SkyAction,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    if (state.isLookingUpSssRefeps) {
                        AuSpinner(
                            strokeWidth = 2.dp,
                            color = AutamedicaTokens.Colors.SkyAction,
                            size = 16.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(stringResource(R.string.doctor_refeps_sss_searching))
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.doctor_refeps_sss_autocomplete_cta),
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                state.sssLookupStatusRes?.let { statusRes ->
                    Text(
                        text = stringResource(statusRes),
                        style = MaterialTheme.typography.bodySmall,
                        color = if (state.refepsAutocompletedFromSss) {
                            AutamedicaTokens.Colors.RxText
                        } else {
                            AutamedicaTokens.Colors.TextSecondary
                        },
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }

                OutlinedTextField(
                    value = state.enrollmentEntity,
                    onValueChange = onEnrollmentEntityChange,
                    label = { Text(stringResource(R.string.doctor_credentials_entity_label)) },
                    singleLine = true,
                    enabled = !state.isSavingProfile,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            OutlinedTextField(
                value = state.specialty,
                onValueChange = onSpecialtyChange,
                label = { Text(stringResource(R.string.doctor_credentials_specialty_label)) },
                singleLine = true,
                enabled = !state.isSavingProfile,
                modifier = Modifier.fillMaxWidth(),
            )

            OutlinedTextField(
                value = state.subspecialty,
                onValueChange = onSubspecialtyChange,
                label = { Text(stringResource(R.string.doctor_credentials_subspecialty_label)) },
                singleLine = true,
                enabled = !state.isSavingProfile,
                modifier = Modifier.fillMaxWidth(),
            )

            OutlinedTextField(
                value = state.professionalAddress,
                onValueChange = onProfessionalAddressChange,
                label = { Text(stringResource(R.string.doctor_credentials_address_label)) },
                singleLine = true,
                enabled = !state.isSavingProfile,
                modifier = Modifier.fillMaxWidth(),
            )

            if (state.profileSaveSuccessRes != null) {
                Text(
                    text = stringResource(state.profileSaveSuccessRes),
                    style = MaterialTheme.typography.bodySmall,
                    color = AutamedicaTokens.Colors.CertificateText,
                    fontWeight = FontWeight.Medium,
                )
            }
            if (state.profileSaveErrorRes != null) {
                Text(
                    text = stringResource(state.profileSaveErrorRes),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }

            Button(
                onClick = onSave,
                enabled = state.hasChanges && !state.isSavingProfile,
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (state.isSavingProfile) {
                    AuSpinner(
                        strokeWidth = 2.dp,
                        color = AutamedicaTokens.Colors.OnSkyAction,
                        size = 16.dp,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(stringResource(R.string.doctor_credentials_saving))
                } else {
                    Text(stringResource(R.string.doctor_credentials_save_button))
                }
            }
        }
    }
}

@Composable
private fun OfficialLicenseVerificationCard(
    state: DoctorSignatureState,
    jurisdiction: RegulatoryJurisdiction,
    dni: String,
    onDniChange: (String) -> Unit,
    onVerify: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = Icons.Outlined.VerifiedUser,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.CertificateVivid,
                    modifier = Modifier.size(20.dp),
                )
                Column {
                    Text(
                        text = stringResource(R.string.doctor_license_verification_section_title),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = stringResource(
                            if (jurisdiction == RegulatoryJurisdiction.BR) {
                                R.string.doctor_license_verification_section_subtitle_br
                            } else {
                                R.string.doctor_license_verification_section_subtitle_ar
                            },
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            OutlinedTextField(
                value = dni,
                onValueChange = onDniChange,
                label = { Text(stringResource(RegulatoryJurisdictionCopy.signatureDocumentLabelRes(jurisdiction))) },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = onVerify,
                enabled = !state.isLoading && !state.isSavingProfile && !state.hasChanges,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    when {
                        state.isLoading -> stringResource(R.string.signature_verifying)
                        state.sisaValidated && !state.hasChanges -> stringResource(R.string.signature_status_verified_button)
                        else -> stringResource(RegulatoryJurisdictionCopy.signatureVerifyButtonRes(jurisdiction))
                    },
                )
            }
            when {
                state.isLoading || state.hasChanges -> Unit
                state.sisaValidated -> Text(
                    state.validationMessageRes?.let { stringResource(it) }
                        ?: state.validationMessage
                        ?: stringResource(RegulatoryJurisdictionCopy.signatureVerifiedStatusRes(jurisdiction)),
                    color = AutamedicaTokens.Colors.CertificateText,
                    style = MaterialTheme.typography.bodySmall,
                )
                state.errorMessageRes != null -> Text(
                    stringResource(state.errorMessageRes!!),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
                state.errorMessage != null -> Text(
                    state.errorMessage!!,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}
