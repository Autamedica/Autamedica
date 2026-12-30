package com.autamedica.android.presentation.pharmacy

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.ExplicitCurrency
import com.autamedica.android.domain.model.PatientDocumentKind
import com.autamedica.android.domain.model.PatientIdentityDocument
import com.autamedica.android.domain.model.PharmacyConsultationStatus
import com.autamedica.android.presentation.common.AuCheckbox
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuFilterChip
import com.autamedica.android.presentation.common.AuFilterChipAccent
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuQueueState
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.CareCountryPicker
import com.autamedica.android.presentation.common.LocalCareMarket
import com.autamedica.android.presentation.payments.AutamedicaBricksPaymentSheet
import com.autamedica.android.presentation.pharmacy.components.DispatchTelemetryTicker
import com.autamedica.android.presentation.pharmacy.components.LiveMedicalPresenceRadar
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.util.CareCountryLocale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PharmacyIntakeScreen(
    onBack: () -> Unit,
    onNavigateToCall: (roomId: String) -> Unit,
    modifier: Modifier = Modifier,
    viewModel: PharmacyIntakeViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    val market = LocalCareMarket.current
    if (market != null && market.name != uiState.careCountry) {
        Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            if (uiState.isLoadingProfile) {
                AuLoadingState()
            } else {
                Button(onClick = onBack) { Text(stringResource(R.string.common_back)) }
            }
        }
        return
    }
    CareCountryLocale.Provide(market?.name ?: uiState.careCountry) {
        PharmacyIntakeContent(onBack, onNavigateToCall, modifier, viewModel, uiState)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PharmacyIntakeContent(
    onBack: () -> Unit,
    onNavigateToCall: (String) -> Unit,
    modifier: Modifier,
    viewModel: PharmacyIntakeViewModel,
    uiState: PharmacyIntakeUiState,
) {
    val haptic = LocalHapticFeedback.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var showCancelConfirmation by remember { mutableStateOf(false) }

    DisposableEffect(lifecycleOwner, viewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) viewModel.refreshActiveRequest()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Leaving a waiting room must never cancel a clinical request silently.
    BackHandler(enabled = uiState.activeRequestId != null &&
        uiState.status in setOf(PharmacyConsultationStatus.PENDING, PharmacyConsultationStatus.EXPIRED) &&
        uiState.canCancelRequest) {
        showCancelConfirmation = true
    }

    if (showCancelConfirmation) {
        AuDialog(
            onDismissRequest = { showCancelConfirmation = false },
            title = { Text(stringResource(R.string.pharmacy_flow_dialog_title)) },
            text = { Text(stringResource(R.string.pharmacy_flow_dialog_body)) },
            confirmButton = {
                TextButton(onClick = { showCancelConfirmation = false }) {
                    Text(stringResource(R.string.pharmacy_flow_continue_waiting))
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        showCancelConfirmation = false
                        viewModel.cancelActiveRequest()
                    },
                ) {
                    Text(stringResource(R.string.pharmacy_flow_cancel_request))
                }
            },
        )
    }

    // Browser return is not payment evidence. The backend status API alone can
    // release the patient into the call after verifying Mercado Pago.
    LaunchedEffect(uiState.paymentCheckoutUrl) {
        val checkoutUrl = uiState.paymentCheckoutUrl ?: return@LaunchedEffect
        runCatching {
            val uri = android.net.Uri.parse(checkoutUrl)
            require(uri.scheme == "https") { "Secure checkout URL required" }
            val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, uri)
            context.startActivity(intent)
        }
        viewModel.clearCheckoutUrl()
    }

    uiState.activeBricksPayment?.let { bricksSession ->
        AutamedicaBricksPaymentSheet(
            session = bricksSession,
            onSubmitTokenizedPayment = viewModel::submitBricksPayment,
            onFallbackCheckoutPro = viewModel::fallbackToCheckoutProFromBricks,
            onDismiss = viewModel::dismissBricksPayment,
        )
    }

    // Automatic navigation when the doctor attends the call and the room is ready
    LaunchedEffect(uiState.readyToJoinCall, uiState.roomId) {
        val targetRoom = uiState.roomId
        if (uiState.readyToJoinCall && !targetRoom.isNullOrBlank()) {
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            viewModel.onCallNavigated()
            onNavigateToCall(targetRoom)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                            modifier = Modifier.size(36.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Image(
                                    painter = painterResource(id = R.drawable.logo_autamedica),
                                    contentDescription = "AutaMedica",
                                    modifier = Modifier.size(26.dp),
                                    contentScale = ContentScale.Fit,
                                )
                            }
                        }
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                        Column {
                            Text(
                                text = stringResource(R.string.pharmacy_flow_header_title),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            Text(
                                text = stringResource(R.string.pharmacy_flow_header_subtitle),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = {
                        if (uiState.activeRequestId != null && uiState.canCancelRequest &&
                            uiState.status in setOf(PharmacyConsultationStatus.PENDING, PharmacyConsultationStatus.EXPIRED)) {
                            showCancelConfirmation = true
                        } else {
                            // Assigned consultations stay in the server, even
                            // if the patient navigates away from the radar.
                            onBack()
                        }
                    }) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = stringResource(R.string.pharmacy_flow_back),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = AutamedicaTokens.Colors.Background,
                ),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier.imePadding(),
    ) { innerPadding ->
        if (uiState.activeRequestId != null) {
            // Live Interactive Waiting Room
            PharmacyWaitingRoomView(
                uiState = uiState,
                onCancelRequest = viewModel::cancelActiveRequest,
                onBeginPayment = viewModel::beginDispatchCheckout,
                onJoinCall = {
                    if (uiState.readyToJoinCall) uiState.roomId?.let(onNavigateToCall)
                },
                onStartNewConsultation = viewModel::startNewConsultation,
                onRetryDocuments = viewModel::retryEncounterDocuments,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            )
        } else {
            // Intake Form
            PharmacyIntakeFormView(
                uiState = uiState,
                reasonChips = listOf(
                    stringResource(R.string.pharmacy_flow_reason_rx), stringResource(R.string.pharmacy_flow_reason_bp), stringResource(R.string.pharmacy_flow_reason_flu),
                    stringResource(R.string.pharmacy_flow_reason_allergy), stringResource(R.string.pharmacy_flow_reason_pain),
                ),
                onReasonChipSelected = viewModel::onReasonChipSelected,
                onReasonTextChanged = viewModel::onReasonTextChanged,
                onPatientNameChanged = viewModel::onPatientNameChanged,
                onPatientDniChanged = viewModel::onPatientDniChanged,
                onPatientPhoneChanged = viewModel::onPatientPhoneChanged,
                onLgpdConsentChanged = viewModel::onLgpdConsentChanged,
                onCountrySelected = viewModel::onCountrySelected,
                onSubmit = viewModel::submitRequest,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            )
        }
    }
}

@Composable
private fun PharmacyIntakeFormView(
    uiState: PharmacyIntakeUiState,
    reasonChips: List<String>,
    onReasonChipSelected: (String) -> Unit,
    onReasonTextChanged: (String) -> Unit,
    onPatientNameChanged: (String) -> Unit,
    onPatientDniChanged: (String) -> Unit,
    onPatientPhoneChanged: (String) -> Unit,
    onLgpdConsentChanged: (Boolean) -> Unit,
    onCountrySelected: (String) -> Unit,
    onSubmit: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scrollState = rememberScrollState()
    val haptic = LocalHapticFeedback.current

    Column(
        modifier = modifier
            .verticalScroll(scrollState)
            .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Sm),
    ) {
        if (uiState.careCountry == null && !uiState.isLoadingProfile && !uiState.isRestoringRequest) {
            CareCountryPicker(
                selectedCountry = null,
                onCountrySelected = onCountrySelected,
                enabled = uiState.referralCode != "JORDAN",
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
        }

        // 1. Motivo de Consulta (Focus principal del usuario)
        Text(
            text = stringResource(R.string.pharmacy_flow_reason_title),
            style = AutamedicaTokens.Typography.BodyStrong,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextPrimary,
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

        // Quick Reason Chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            reasonChips.forEach { chip ->
                val isSelected = uiState.selectedReasonChip == chip
                AuFilterChip(
                    selected = isSelected,
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onReasonChipSelected(chip)
                    },
                    accent = AuFilterChipAccent.SKY_SOLID,
                    labelColor = AutamedicaTokens.Colors.TextSecondary,
                    shape = AutamedicaTokens.Shapes.Dialog,
                    label = {
                        Text(
                            text = chip,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                        )
                    },
                )
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

        // Free Text Reason
        OutlinedTextField(
            value = uiState.reasonText,
            onValueChange = onReasonTextChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_reason_label)) },
            placeholder = { Text(stringResource(R.string.pharmacy_flow_reason_hint)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 4,
            shape = AutamedicaTokens.Shapes.Card,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
            ),
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

        // 2. Datos del Paciente (Autocompletados y editables)
        Text(
            text = stringResource(R.string.pharmacy_flow_patient_title),
            style = AutamedicaTokens.Typography.BodyStrong,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextPrimary,
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

        // Nombre y Apellido
        OutlinedTextField(
            value = uiState.patientName,
            onValueChange = onPatientNameChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_patient_name)) },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Rounded.Person,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(20.dp),
                )
            },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = AutamedicaTokens.Shapes.Card,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
            ),
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

        // DNI / Documento
        OutlinedTextField(
            value = uiState.patientDni,
            onValueChange = onPatientDniChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_patient_document)) },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Outlined.Badge,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(20.dp),
                )
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = AutamedicaTokens.Shapes.Card,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
            ),
        )

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

        // Teléfono / WhatsApp
        OutlinedTextField(
            value = uiState.patientPhone,
            onValueChange = onPatientPhoneChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_patient_phone)) },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Rounded.Phone,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(20.dp),
                )
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = AutamedicaTokens.Shapes.Card,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
            ),
        )

        if (uiState.careCountry == "BR") {
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                AuCheckbox(checked = uiState.hasAcceptedLgpdConsent, onCheckedChange = onLgpdConsentChanged)
                Text(
                    text = stringResource(R.string.pharmacy_lgpd_consent),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        }

        // Ended/cancelled legacy requests are an informational state, not a red error.
        AuExpandableContent(
            visible = uiState.statusNotice != null,
            label = "PharmacyStatusNotice",
        ) {
            uiState.statusNotice?.let { notice ->
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = localizedPharmacyMessage(notice),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    )
                }
            }
        }

        // Error Banner (only validation, auth and real technical failures)
        AuExpandableContent(
            visible = uiState.error != null,
            label = "PharmacyErrorBanner",
        ) {
            uiState.error?.let { err ->
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.DangerSurface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.DangerBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = localizedPharmacyMessage(err),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.Danger,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

        // Submit Button
        Button(
            onClick = {
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                onSubmit()
            },
            enabled = uiState.canSubmitRequest,
            colors = ButtonDefaults.buttonColors(
                containerColor = AutamedicaTokens.Colors.SkyAction,
                disabledContainerColor = AutamedicaTokens.Colors.SkyAction.copy(alpha = 0.4f),
                contentColor = AutamedicaTokens.Colors.OnSkyAction,
            ),
            shape = AutamedicaTokens.Shapes.Card,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
        ) {
            if (uiState.isSubmitting || uiState.isPersistingCareCountry) {
                AuSpinner(
                    color = AutamedicaTokens.Colors.OnSkyAction,
                    strokeWidth = 2.dp,
                    size = 22.dp,
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                Text(
                    text = stringResource(
                        if (uiState.isPersistingCareCountry) R.string.pharmacy_flow_country_saving
                        else R.string.pharmacy_flow_submit_connecting
                    ),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.Bold,
                )
            } else {
                Icon(
                    imageVector = Icons.Rounded.Videocam,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(
                        if (uiState.isAuthenticated && !uiState.careCountryPersisted) {
                            R.string.pharmacy_flow_country_retry
                        } else {
                            R.string.pharmacy_flow_submit
                        }
                    ),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.Bold,
                )
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
    }
}

@Composable
private fun PharmacyWaitingRoomView(
    uiState: PharmacyIntakeUiState,
    onCancelRequest: () -> Unit = {},
    onBeginPayment: () -> Unit = {},
    onJoinCall: () -> Unit = {},
    onStartNewConsultation: () -> Unit = {},
    onRetryDocuments: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val callReady = uiState.readyToJoinCall
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val haptic = LocalHapticFeedback.current

    Column(
        modifier = modifier
            .verticalScroll(scrollState)
            .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Md)
            .fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (uiState.statusNotice != null) {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.RxSurface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = localizedPharmacyMessage(uiState.statusNotice),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                )
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
        }
        if (uiState.status == PharmacyConsultationStatus.COMPLETED) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Text(
                    text = if (uiState.careCountry == "BR") "Documentos da consulta" else "Documentos de la consulta",
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                uiState.documents.forEach { document ->
                    val clipboardManager = LocalClipboardManager.current
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(AutamedicaTokens.Spacing.Sm),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(document.title, style = AutamedicaTokens.Typography.Body, fontWeight = FontWeight.SemiBold)
                                    Text(document.provider, style = AutamedicaTokens.Typography.Caption, color = AutamedicaTokens.Colors.TextSecondary)
                                }
                                Button(onClick = {
                                    runCatching {
                                        context.startActivity(
                                            android.content.Intent(
                                                android.content.Intent.ACTION_VIEW,
                                                android.net.Uri.parse(document.downloadUrl),
                                            ),
                                        )
                                    }
                                }) {
                                    Text("Abrir PDF")
                                }
                            }
                            document.verificationCode?.takeIf { it.isNotBlank() }?.let { code ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = if (uiState.careCountry == "BR") "Código de verificação: $code" else "Código de verificación: $code",
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                        modifier = Modifier.weight(1f),
                                    )
                                    TextButton(onClick = { clipboardManager.setText(AnnotatedString(code)) }) {
                                        Text("Copiar")
                                    }
                                }
                            }
                            document.accessCode?.takeIf { it.isNotBlank() }?.let { code ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = if (uiState.careCountry == "BR") "Código de desbloqueio: $code" else "Código de desbloqueo: $code",
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.SemiBold,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        modifier = Modifier.weight(1f),
                                    )
                                    TextButton(onClick = { clipboardManager.setText(AnnotatedString(code)) }) {
                                        Text("Copiar")
                                    }
                                }
                            }
                        }
                    }
                }
                if (uiState.documents.isEmpty()) {
                    Text(
                        text = if (uiState.careCountry == "BR") {
                            "O médico ainda pode estar finalizando os documentos."
                        } else {
                            "El médico todavía puede estar finalizando los documentos."
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
                if (uiState.isLoadingDocuments) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        AuSpinner(size = 16.dp, strokeWidth = 2.dp)
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text("Buscando documentos...", style = AutamedicaTokens.Typography.Caption)
                    }
                } else {
                    Button(onClick = onRetryDocuments, modifier = Modifier.fillMaxWidth()) {
                        Text(if (uiState.careCountry == "BR") "Atualizar documentos" else "Actualizar documentos")
                    }
                }
                uiState.documentsError?.let {
                    Text(stringResource(R.string.market_documents_error), style = AutamedicaTokens.Typography.Caption, color = AutamedicaTokens.Colors.TextSecondary)
                }
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            Button(onClick = onStartNewConsultation, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.pharmacy_flow_new_consultation))
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
        }
        if (uiState.requiresDispatchPayment || uiState.fundedByCredit) {
            Surface(
                shape = AutamedicaTokens.Shapes.Dialog,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    val consultationPrice = formatDispatchPrice(uiState.priceMinor, uiState.currency)
                    Text(
                        text = if (uiState.fundedByCredit) {
                            if (uiState.careCountry == "BR") "Consulta acreditada" else "Consulta acreditada"
                        } else consultationPrice?.let { stringResource(R.string.pharmacy_consultation_title, it) } ?: stringResource(R.string.pharmacy_consultation_title_default),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                    val confirmed = uiState.paymentStatus == "approved"
                    val canStartCheckout = uiState.status == PharmacyConsultationStatus.PENDING ||
                        uiState.status == PharmacyConsultationStatus.ASSIGNED ||
                        uiState.status == PharmacyConsultationStatus.IN_CALL
                    Text(
                        text = when {
                            uiState.fundedByCredit -> if (uiState.careCountry == "BR") {
                                "Sua consulta já está acreditada. Você entra direto na fila sem pagar novamente."
                            } else {
                                "Tu consulta ya está acreditada. Entrás directo en la fila sin pagar de nuevo."
                            }
                            confirmed -> stringResource(R.string.pharmacy_payment_confirmed)
                            uiState.paymentStatus == "pending" -> stringResource(R.string.pharmacy_payment_pending)
                            canStartCheckout -> stringResource(R.string.jordan_payment_start_message)
                            uiState.isExpiredWithoutConfirmedPayment -> stringResource(R.string.pharmacy_flow_notice_expired)
                            else -> stringResource(R.string.pharmacy_payment_waiting_doctor)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    if (!uiState.fundedByCredit && !confirmed && canStartCheckout) {
                        Button(onClick = onBeginPayment, enabled = !uiState.isPaymentLoading,
                            modifier = Modifier.fillMaxWidth()) {
                            if (uiState.isPaymentLoading) {
                                AuSpinner(size = 18.dp, strokeWidth = 2.dp)
                            } else Text(consultationPrice?.let { stringResource(R.string.pharmacy_payment_button, it) } ?: stringResource(R.string.pharmacy_payment_button_default))
                        }
                    } else if (uiState.isExpiredWithoutConfirmedPayment) {
                        Button(
                            onClick = onStartNewConsultation,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(stringResource(R.string.pharmacy_flow_new_consultation))
                        }
                    }
                    if (uiState.paymentError != null) {
                        Text(uiState.paymentError.orEmpty(), style = AutamedicaTokens.Typography.Caption, color = AutamedicaTokens.Colors.Danger)
                    }
                }
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
        }
        if (callReady) {
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            // Tarjeta de Médico Encontrado de Clase Mundial (Estilo Uber/Nubank)
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxVivid),
                shadowElevation = 8.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    // Avatar con pulso vivo Esmeralda
                    Box(contentAlignment = Alignment.Center) {
                        Surface(
                            shape = CircleShape,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(2.dp, AutamedicaTokens.Colors.RxVivid),
                            modifier = Modifier.size(80.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.SkyAction,
                                    modifier = Modifier.size(44.dp),
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Badge de Estado Instantáneo
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(0.5.dp, AutamedicaTokens.Colors.RxBorder),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(AutamedicaTokens.Colors.SkyAction)
                            )
                            Text(
                                text = stringResource(R.string.pharmacy_flow_ready_badge),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.SkyAction,
                                letterSpacing = 0.5.sp,
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                    Text(
                        text = stringResource(R.string.pharmacy_flow_ready_title),
                        style = AutamedicaTokens.Typography.Title,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = uiState.assignedDoctorName ?: stringResource(R.string.pharmacy_flow_on_duty),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.SkyAction,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = uiState.assignedDoctorSpecialty?.let {
                            com.autamedica.android.domain.model.ClinicalWorkspaceLogic.localizeSpecialty(it, uiState.careCountry == "BR")
                        } ?: stringResource(R.string.pharmacy_flow_video_consultation),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                        textAlign = TextAlign.Center,
                    )

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Botón de Conexión Inmediata Ergonómico
                    Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            onJoinCall()
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.SkyAction,
                            contentColor = AutamedicaTokens.Colors.OnSkyAction,
                        ),
                        shape = AutamedicaTokens.Shapes.Dialog,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Videocam,
                            contentDescription = null,
                            modifier = Modifier.size(22.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                        Text(
                            text = stringResource(R.string.pharmacy_flow_enter_call),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            CaseDetailsCard(uiState = uiState)

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Once a physician accepted, this is not a queued request.
            // Do not offer a misleading "Cancel request" action that the
            // backend rightfully refuses after assignment.

        } else if (uiState.showsQueueRadar) {
            // ── RADAR DE MÉDICOS HABILITADOS PARA DESPACHO ──
            val availableDoctorCount = uiState.availableDoctorsInMarket
            // This aggregate counts eligible dispatch capacity, not all signed-in doctors.
            val hasDispatchCapacity = availableDoctorCount != null && availableDoctorCount > 0
            val doctorAssigned = uiState.status == PharmacyConsultationStatus.ASSIGNED

            val marketName = when (uiState.careCountry) {
                "AR" -> "Argentina"
                "BR" -> "Brasil"
                else -> stringResource(R.string.pharmacy_flow_country_fallback)
            }

            Text(
                text = if (doctorAssigned) stringResource(R.string.pharmacy_flow_assigned) else stringResource(R.string.pharmacy_flow_in_queue),
                style = AutamedicaTokens.Typography.Title,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = if (doctorAssigned)
                    stringResource(R.string.pharmacy_flow_assigned_hint)
                else
                    stringResource(R.string.pharmacy_flow_active_request, marketName),
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // 1. Live Medical Dispatch Radar (Radar de Guardia en Vivo con médicos reales)
            // Market aggregate is authoritative. Do not display doctor
            // avatars obtained for a different authenticated jurisdiction.
            LiveMedicalPresenceRadar(
                doctors = emptyList(),
                availableCount = uiState.availableDoctorsInMarket,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Estado explícito si no hay capacidad clínica habilitada para despacho (Cero Amarillo - Paleta Cyan / Slate)
            if (!hasDispatchCapacity && !doctorAssigned) {
                AuQueueState(
                    title = if (availableDoctorCount == null) {
                        stringResource(R.string.pharmacy_flow_checking_capacity, marketName)
                    } else {
                        stringResource(R.string.pharmacy_flow_waiting_capacity, marketName)
                    },
                    subtitle = stringResource(R.string.pharmacy_flow_request_registered),
                    icon = Icons.Outlined.Schedule,
                    isActive = false,
                    modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Sm),
                )
            }

            if (hasDispatchCapacity && !doctorAssigned) {
                Text(
                    text = stringResource(
                        R.string.pharmacy_flow_online_count,
                        availableDoctorCount ?: uiState.activeDoctors.count { it.isAvailable },
                        marketName,
                    ),
                    color = AutamedicaTokens.Colors.TextSecondary,
                    style = AutamedicaTokens.Typography.Caption,
                    textAlign = TextAlign.Center,
                )
            }

            // 2. Ticker de Telemetría Dinámica (Dispatch Status Ticker)
            DispatchTelemetryTicker(dispatchAvailableDoctorCount = availableDoctorCount)

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // 3. Queue stats row (server-backed position & transparent wait estimate)
            val positionMode = resolveQueueDisplayMode(
                confirmedValue = uiState.queuePosition,
                isUnavailable = uiState.isQueueStatusUnavailable,
            )
            val positionBasisText = when (positionMode) {
                QueuePositionDisplayMode.CONFIRMED -> when (uiState.queuePositionBasis) {
                    "pending_payment_projected" -> stringResource(
                        R.string.pharmacy_flow_queue_basis_after_payment,
                        marketName,
                    )
                    "matched_assigned" -> stringResource(R.string.pharmacy_flow_queue_basis_assigned)
                    else -> stringResource(
                        R.string.pharmacy_flow_queue_basis_fifo,
                        marketName,
                    )
                }
                QueuePositionDisplayMode.UNAVAILABLE -> stringResource(
                    R.string.pharmacy_flow_queue_basis_retrying,
                )
                QueuePositionDisplayMode.CALCULATING -> stringResource(
                    R.string.pharmacy_flow_queue_basis_loading,
                )
            }
            val estimateMode = resolveQueueDisplayMode(
                confirmedValue = uiState.estimatedMinutes,
                isUnavailable = uiState.isQueueStatusUnavailable,
            )
            val estimateBasisText = when (estimateMode) {
                QueuePositionDisplayMode.CONFIRMED -> when (uiState.queueEstimateBasis) {
                    "matched_connecting" -> stringResource(
                        R.string.pharmacy_flow_estimate_basis_matched,
                    )
                    "free_doctor_available" -> stringResource(
                        R.string.pharmacy_flow_estimate_basis_free,
                        uiState.queueFreeDoctorsCount ?: 0,
                        uiState.queueAssumedAvgMinutes,
                    )
                    "no_present_doctors_baseline" -> stringResource(
                        R.string.pharmacy_flow_estimate_basis_no_doctors,
                        uiState.queuePosition.coerceAtLeast(1),
                        uiState.queueAssumedAvgMinutes,
                    )
                    else -> stringResource(
                        R.string.pharmacy_flow_estimate_basis_present,
                        uiState.queuePosition.coerceAtLeast(1),
                        uiState.queuePresentDoctorsCount ?: 0,
                        uiState.queueAttendingDoctorsCount ?: 0,
                        uiState.queueAssumedAvgMinutes,
                    )
                }
                QueuePositionDisplayMode.UNAVAILABLE -> stringResource(
                    R.string.pharmacy_flow_queue_basis_retrying,
                )
                QueuePositionDisplayMode.CALCULATING -> stringResource(
                    R.string.pharmacy_flow_queue_basis_loading,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            text = stringResource(R.string.pharmacy_flow_queue_position),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                            text = when (positionMode) {
                                QueuePositionDisplayMode.CONFIRMED -> queuePositionLabel(uiState.queuePosition)
                                QueuePositionDisplayMode.UNAVAILABLE -> stringResource(R.string.pharmacy_flow_queue_unavailable)
                                QueuePositionDisplayMode.CALCULATING -> stringResource(R.string.pharmacy_flow_queue_calculating)
                            },
                            style = AutamedicaTokens.Typography.Title,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.SkyAction,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = positionBasisText,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Outlined.Schedule,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(13.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = stringResource(R.string.pharmacy_flow_estimated_time),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                            text = when (estimateMode) {
                                QueuePositionDisplayMode.CONFIRMED -> waitingTimeLabel(uiState.estimatedMinutes)
                                QueuePositionDisplayMode.UNAVAILABLE -> stringResource(R.string.pharmacy_flow_estimate_unavailable)
                                QueuePositionDisplayMode.CALCULATING -> stringResource(R.string.pharmacy_flow_estimate_calculating)
                            },
                            style = AutamedicaTokens.Typography.Title,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = estimateBasisText,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

            // Avoid showing a doctor roster that has not been verified for this country.
            // 5. Acción de Salir de la fila (Azul AutaMedica outline)
            if (!doctorAssigned && uiState.canCancelRequest) OutlinedButton(
                onClick = onCancelRequest,
                enabled = !uiState.isSubmitting,
                shape = AutamedicaTokens.Shapes.Card,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxVivid),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = AutamedicaTokens.Colors.SkyAction,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                Text(
                    text = if (uiState.isSubmitting) stringResource(R.string.pharmacy_flow_cancelling) else stringResource(R.string.pharmacy_flow_cancel_request),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.SemiBold,
                )
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))
        } else {
            // Terminal request (expired/completed/cancelled): notice,
            // documents and a new consultation only. Never the queue radar.
            if (uiState.status != PharmacyConsultationStatus.COMPLETED) {
                Text(
                    text = localizedPharmacyMessage(
                        if (uiState.status == PharmacyConsultationStatus.EXPIRED) {
                            "pharmacy_flow_notice_expired"
                        } else {
                            "pharmacy_flow_notice_cancelled"
                        },
                    ),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            }
            if (uiState.canStartNewConsultation &&
                uiState.status != PharmacyConsultationStatus.COMPLETED &&
                !uiState.isExpiredWithoutConfirmedPayment) {
                Button(onClick = onStartNewConsultation, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.pharmacy_flow_new_consultation))
                }
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            }
            if (uiState.canCancelRequest) {
                OutlinedButton(
                    onClick = onCancelRequest,
                    enabled = !uiState.isSubmitting,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.pharmacy_flow_cancel_request))
                }
            }
        }
    }
}

@Composable
private fun CaseDetailsCard(
    uiState: PharmacyIntakeUiState,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.Card,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Drag handle pill estilo Nubank
            Box(
                modifier = Modifier
                    .width(36.dp)
                    .height(4.dp)
                    .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                    .background(AutamedicaTokens.Colors.Border)
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = uiState.patientName.ifBlank { stringResource(R.string.pharmacy_flow_patient) },
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = stringResource(
                            R.string.pharmacy_flow_case_detail,
                            if (PatientIdentityDocument.classify(uiState.patientDni)?.kind == PatientDocumentKind.CPF) "CPF" else "DNI",
                            uiState.patientDni,
                            uiState.effectiveReason,
                        ),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(0.5.dp, AutamedicaTokens.Colors.RxBorder),
                ) {
                    Text(
                        text = stringResource(R.string.pharmacy_flow_immediate),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.SkyAction,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 3.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun localizedPharmacyMessage(message: String): String {
    val safeCode = Regex(""" \(Código: ([a-z0-9_]{2,80})\)$""")
        .find(message)?.groupValues?.getOrNull(1)
    val baseMessage = if (safeCode == null) message else message.removeSuffix(" (Código: $safeCode)")
    val localized = when (baseMessage) {
    "pharmacy_error_patient_name" -> stringResource(R.string.pharmacy_flow_error_name)
    "pharmacy_error_country" -> stringResource(R.string.pharmacy_flow_error_country)
    "pharmacy_error_cpf_checksum" -> stringResource(R.string.pharmacy_error_cpf_checksum)
    "pharmacy_error_lgpd_required" -> stringResource(R.string.pharmacy_error_lgpd_required)
    "pharmacy_error_dni" -> stringResource(R.string.pharmacy_flow_error_dni)
    "pharmacy_error_phone" -> stringResource(R.string.pharmacy_flow_error_phone)
    "pharmacy_error_reason" -> stringResource(R.string.pharmacy_flow_error_reason)
    "pharmacy_error_complete" -> stringResource(R.string.pharmacy_flow_error_complete)
    "pharmacy_error_lgpd_login" -> stringResource(R.string.pharmacy_error_lgpd_login)
    "pharmacy_error_lgpd_persist" -> stringResource(R.string.pharmacy_error_lgpd_persist)
    "pharmacy_flow_error_country_persist" -> stringResource(R.string.pharmacy_flow_error_country_persist)
    "pharmacy_flow_error_country_required" -> stringResource(R.string.pharmacy_flow_error_country_required)
    "pharmacy_flow_error_country_mismatch" -> stringResource(R.string.pharmacy_flow_error_country_mismatch)
    "pharmacy_flow_error_patient_profile" -> stringResource(R.string.pharmacy_flow_error_patient_profile)
    "pharmacy_flow_error_session" -> stringResource(R.string.pharmacy_flow_error_session)
    "pharmacy_flow_error_server_permission" -> stringResource(R.string.pharmacy_flow_error_server_permission)
    "pharmacy_flow_error_no_doctors" -> stringResource(R.string.pharmacy_flow_error_no_doctors)
    "pharmacy_flow_error_patient_role" -> stringResource(R.string.pharmacy_flow_error_patient_role)
    "pharmacy_flow_notice_completed" -> stringResource(R.string.pharmacy_flow_notice_completed)
    "pharmacy_flow_notice_expired" -> stringResource(R.string.pharmacy_flow_notice_expired)
    "pharmacy_flow_notice_cancelled" -> stringResource(R.string.pharmacy_flow_notice_cancelled)
    "Ingresá el nombre completo del paciente" -> stringResource(R.string.pharmacy_flow_error_name)
    "Seleccioná Argentina o Brasil" -> stringResource(R.string.pharmacy_flow_error_country)
    "Ingresá un CPF de 11 dígitos" -> stringResource(R.string.pharmacy_flow_error_cpf)
    "Ingresá un DNI válido" -> stringResource(R.string.pharmacy_flow_error_dni)
    "Ingresá un teléfono de contacto válido" -> stringResource(R.string.pharmacy_flow_error_phone)
    "Indicá el motivo de consulta o medicamento solicitado" -> stringResource(R.string.pharmacy_flow_error_reason)
    "Completá los datos obligatorios" -> stringResource(R.string.pharmacy_flow_error_complete)
    "Necesitás completar tu perfil de paciente para solicitar una consulta." -> stringResource(R.string.pharmacy_flow_error_patient_profile)
    "El país de la consulta no coincide con tu perfil de paciente." -> stringResource(R.string.pharmacy_flow_error_country_mismatch)
    "No pudimos validar tu sesión. Iniciá sesión nuevamente." -> stringResource(R.string.pharmacy_flow_error_session)
    "No se pudo autorizar la solicitud. Revisá tus datos de paciente." -> stringResource(R.string.pharmacy_flow_error_authorization)
    "El servicio de consultas no está disponible temporalmente. Intentá más tarde." -> stringResource(R.string.pharmacy_flow_error_unavailable)
    "No pudimos registrar tu consulta. Intentá nuevamente o contactá soporte." -> stringResource(R.string.pharmacy_flow_error_generic)
    "No pudimos crear la solicitud. Verificá tu conexión e intentá nuevamente." -> stringResource(R.string.pharmacy_flow_error_create)
    "No se confirmó la cancelación. Es posible que la solicitud ya haya sido asignada; verificá su estado." -> stringResource(R.string.pharmacy_flow_error_cancel_confirm)
    "No pudimos cancelar la solicitud. Verificá tu conexión e intentá nuevamente." -> stringResource(R.string.pharmacy_flow_error_cancel)
    "Esta solicitud anterior finalizó. Podés iniciar una nueva consulta." -> stringResource(R.string.pharmacy_flow_notice_expired)
    "La solicitud fue cancelada." -> stringResource(R.string.pharmacy_flow_notice_cancelled)
    else -> stringResource(R.string.pharmacy_flow_error_generic)
    }
    return if (safeCode == null) localized else "$localized (Código: $safeCode)"
}

private fun formatDispatchPrice(priceMinor: Int?, currencyCode: String?): String? {
    if (priceMinor == null || priceMinor <= 0 || currencyCode !in setOf("BRL", "ARS")) return null
    return ExplicitCurrency.formatMinor(priceMinor.toLong(), currencyCode)
}
