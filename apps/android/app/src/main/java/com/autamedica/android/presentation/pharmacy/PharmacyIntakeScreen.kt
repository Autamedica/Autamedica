package com.autamedica.android.presentation.pharmacy

import com.autamedica.android.presentation.theme.PortalPatientsAction
import com.autamedica.android.presentation.theme.PrimaryContainer
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.LocalPharmacy
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.foundation.Image
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalContext
import com.autamedica.android.R
import com.autamedica.android.domain.model.ExplicitCurrency
import com.autamedica.android.presentation.common.CareCountryPicker
import com.autamedica.android.presentation.common.LocalCareMarket
import com.autamedica.android.domain.model.PatientDocumentKind
import com.autamedica.android.domain.model.PatientIdentityDocument
import com.autamedica.android.domain.model.PharmacyConsultationStatus
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import com.autamedica.android.presentation.theme.Primary
import com.autamedica.android.presentation.theme.PrimaryDark
import com.autamedica.android.presentation.theme.PrimaryLight
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuDanger
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.PortalPharmacists
import com.autamedica.android.presentation.theme.PortalPharmacistsSoft
import com.autamedica.android.presentation.pharmacy.components.DispatchTelemetryTicker
import com.autamedica.android.presentation.pharmacy.components.LiveMedicalPresenceRadar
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
                CircularProgressIndicator()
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
        AlertDialog(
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
                            shape = RoundedCornerShape(8.dp),
                            color = Primary.copy(alpha = 0.08f),
                            border = BorderStroke(1.dp, Primary.copy(alpha = 0.2f)),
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
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = stringResource(R.string.pharmacy_flow_header_title),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                            Text(
                                text = stringResource(R.string.pharmacy_flow_header_subtitle),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextTertiary,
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
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.pharmacy_flow_back),
                            tint = AuTextPrimary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = AuBackground,
                ),
            )
        },
        containerColor = AuBackground,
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
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        if (uiState.careCountry == null && !uiState.isLoadingProfile && !uiState.isRestoringRequest) {
            CareCountryPicker(
                selectedCountry = null,
                onCountrySelected = onCountrySelected,
                enabled = uiState.referralCode != "JORDAN",
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(modifier = Modifier.height(22.dp))
        }

        // 1. Motivo de Consulta (Focus principal del usuario)
        Text(
            text = stringResource(R.string.pharmacy_flow_reason_title),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = AuTextPrimary,
        )

        Spacer(modifier = Modifier.height(8.dp))

        // Quick Reason Chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            reasonChips.forEach { chip ->
                val isSelected = uiState.selectedReasonChip == chip
                FilterChip(
                    selected = isSelected,
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onReasonChipSelected(chip)
                    },
                    label = {
                        Text(
                            text = chip,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = Primary,
                        selectedLabelColor = Color.White,
                        containerColor = AuSurface,
                        labelColor = AuTextSecondary,
                    ),
                    border = BorderStroke(
                        width = 1.dp,
                        color = if (isSelected) Primary else AuBorder,
                    ),
                    shape = RoundedCornerShape(20.dp),
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        // Free Text Reason
        OutlinedTextField(
            value = uiState.reasonText,
            onValueChange = onReasonTextChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_reason_label)) },
            placeholder = { Text(stringResource(R.string.pharmacy_flow_reason_hint)) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 4,
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Primary,
                unfocusedBorderColor = AuBorder,
                focusedContainerColor = AuSurface,
                unfocusedContainerColor = AuSurface,
            ),
        )

        Spacer(modifier = Modifier.height(20.dp))

        // 2. Datos del Paciente (Autocompletados y editables)
        Text(
            text = stringResource(R.string.pharmacy_flow_patient_title),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = AuTextPrimary,
        )

        Spacer(modifier = Modifier.height(8.dp))

        // Nombre y Apellido
        OutlinedTextField(
            value = uiState.patientName,
            onValueChange = onPatientNameChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_patient_name)) },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Default.Person,
                    contentDescription = null,
                    tint = AuTextTertiary,
                    modifier = Modifier.size(20.dp),
                )
            },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Primary,
                unfocusedBorderColor = AuBorder,
                focusedContainerColor = AuSurface,
                unfocusedContainerColor = AuSurface,
            ),
        )

        Spacer(modifier = Modifier.height(10.dp))

        // DNI / Documento
        OutlinedTextField(
            value = uiState.patientDni,
            onValueChange = onPatientDniChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_patient_document)) },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Outlined.Badge,
                    contentDescription = null,
                    tint = AuTextTertiary,
                    modifier = Modifier.size(20.dp),
                )
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Primary,
                unfocusedBorderColor = AuBorder,
                focusedContainerColor = AuSurface,
                unfocusedContainerColor = AuSurface,
            ),
        )

        Spacer(modifier = Modifier.height(10.dp))

        // Teléfono / WhatsApp
        OutlinedTextField(
            value = uiState.patientPhone,
            onValueChange = onPatientPhoneChanged,
            label = { Text(stringResource(R.string.pharmacy_flow_patient_phone)) },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Default.Phone,
                    contentDescription = null,
                    tint = AuTextTertiary,
                    modifier = Modifier.size(20.dp),
                )
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Primary,
                unfocusedBorderColor = AuBorder,
                focusedContainerColor = AuSurface,
                unfocusedContainerColor = AuSurface,
            ),
        )

        if (uiState.careCountry == "BR") {
            Spacer(modifier = Modifier.height(12.dp))
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = uiState.hasAcceptedLgpdConsent, onCheckedChange = onLgpdConsentChanged)
                Text(
                    text = stringResource(R.string.pharmacy_lgpd_consent),
                    style = MaterialTheme.typography.bodySmall,
                    color = AuTextSecondary,
                )
            }
        }

        // Ended/cancelled legacy requests are an informational state, not a red error.
        AnimatedVisibility(
            visible = uiState.statusNotice != null,
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            uiState.statusNotice?.let { notice ->
                Spacer(modifier = Modifier.height(12.dp))
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = PrimaryContainer,
                    border = BorderStroke(1.dp, AuAccent.copy(alpha = 0.25f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = localizedPharmacyMessage(notice),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextPrimary,
                        modifier = Modifier.padding(12.dp),
                    )
                }
            }
        }

        // Error Banner (only validation, auth and real technical failures)
        AnimatedVisibility(
            visible = uiState.error != null,
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            uiState.error?.let { err ->
                Spacer(modifier = Modifier.height(12.dp))
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Color(0xFFFEF2F2),
                    border = BorderStroke(1.dp, AuDanger.copy(alpha = 0.3f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = localizedPharmacyMessage(err),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuDanger,
                        modifier = Modifier.padding(12.dp),
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        // Submit Button
        Button(
            onClick = {
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                onSubmit()
            },
            enabled = uiState.canSubmitRequest,
            colors = ButtonDefaults.buttonColors(
                containerColor = Primary,
                disabledContainerColor = Primary.copy(alpha = 0.4f),
                contentColor = Color.White,
            ),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
        ) {
            if (uiState.isSubmitting || uiState.isPersistingCareCountry) {
                CircularProgressIndicator(
                    color = Color.White,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(22.dp),
                )
                Spacer(modifier = Modifier.width(10.dp))
                Text(
                    text = stringResource(
                        if (uiState.isPersistingCareCountry) R.string.pharmacy_flow_country_saving
                        else R.string.pharmacy_flow_submit_connecting
                    ),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
            } else {
                Icon(
                    imageVector = Icons.Default.Videocam,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = stringResource(
                        if (uiState.isAuthenticated && !uiState.careCountryPersisted) {
                            R.string.pharmacy_flow_country_retry
                        } else {
                            R.string.pharmacy_flow_submit
                        }
                    ),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
            }
        }

        Spacer(modifier = Modifier.height(20.dp))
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
            .padding(horizontal = 20.dp, vertical = 16.dp)
            .fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (uiState.statusNotice != null) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = PrimaryContainer,
                border = BorderStroke(1.dp, AuAccent.copy(alpha = 0.25f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = localizedPharmacyMessage(uiState.statusNotice),
                    style = MaterialTheme.typography.bodyMedium,
                    color = AuTextPrimary,
                    modifier = Modifier.padding(14.dp),
                )
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
        if (uiState.status == PharmacyConsultationStatus.COMPLETED) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = if (uiState.careCountry == "BR") "Documentos da consulta" else "Documentos de la consulta",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = AuTextPrimary,
                )
                uiState.documents.forEach { document ->
                    val clipboardManager = LocalClipboardManager.current
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = AuSurface,
                        border = BorderStroke(1.dp, AuBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(document.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                    Text(document.provider, style = MaterialTheme.typography.bodySmall, color = AuTextSecondary)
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
                                        style = MaterialTheme.typography.bodySmall,
                                        color = AuTextSecondary,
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
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = AuTextPrimary,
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
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                }
                if (uiState.isLoadingDocuments) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Buscando documentos...", style = MaterialTheme.typography.bodySmall)
                    }
                } else {
                    Button(onClick = onRetryDocuments, modifier = Modifier.fillMaxWidth()) {
                        Text(if (uiState.careCountry == "BR") "Atualizar documentos" else "Actualizar documentos")
                    }
                }
                uiState.documentsError?.let {
                    Text(stringResource(R.string.market_documents_error), style = MaterialTheme.typography.bodySmall, color = AuTextSecondary)
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
            Button(onClick = onStartNewConsultation, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.pharmacy_flow_new_consultation))
            }
            Spacer(modifier = Modifier.height(18.dp))
        }
        if (uiState.requiresDispatchPayment || uiState.fundedByCredit) {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = AuSurface,
                border = BorderStroke(1.dp, AuBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val consultationPrice = formatDispatchPrice(uiState.priceMinor, uiState.currency)
                    Text(
                        text = if (uiState.fundedByCredit) {
                            if (uiState.careCountry == "BR") "Consulta acreditada" else "Consulta acreditada"
                        } else consultationPrice?.let { stringResource(R.string.pharmacy_consultation_title, it) } ?: stringResource(R.string.pharmacy_consultation_title_default),
                        style = MaterialTheme.typography.titleMedium,
                        color = AuTextPrimary,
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
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                    )
                    if (!uiState.fundedByCredit && !confirmed && canStartCheckout) {
                        Button(onClick = onBeginPayment, enabled = !uiState.isPaymentLoading,
                            modifier = Modifier.fillMaxWidth()) {
                            if (uiState.isPaymentLoading) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp)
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
                        Text(uiState.paymentError.orEmpty(), style = MaterialTheme.typography.bodySmall, color = AuDanger)
                    }
                }
            }
            Spacer(modifier = Modifier.height(18.dp))
        }
        if (callReady) {
            Spacer(modifier = Modifier.height(8.dp))

            // Tarjeta de Médico Encontrado de Clase Mundial (Estilo Uber/Nubank)
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = AuSurface,
                border = BorderStroke(1.5.dp, AuAccent.copy(alpha = 0.4f)),
                shadowElevation = 8.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    // Avatar con pulso vivo Esmeralda
                    Box(contentAlignment = Alignment.Center) {
                        Surface(
                            shape = CircleShape,
                            color = AuAccent.copy(alpha = 0.12f),
                            border = BorderStroke(2.dp, AuAccent.copy(alpha = 0.5f)),
                            modifier = Modifier.size(80.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.CheckCircle,
                                    contentDescription = null,
                                    tint = AuAccent,
                                    modifier = Modifier.size(44.dp),
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    // Badge de Estado Instantáneo
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = AuAccent.copy(alpha = 0.12f),
                        border = BorderStroke(0.5.dp, AuAccent.copy(alpha = 0.3f)),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(AuAccent)
                            )
                            Text(
                                text = stringResource(R.string.pharmacy_flow_ready_badge),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = AuAccent,
                                letterSpacing = 0.5.sp,
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    Text(
                        text = stringResource(R.string.pharmacy_flow_ready_title),
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        color = AuTextPrimary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = uiState.assignedDoctorName ?: stringResource(R.string.pharmacy_flow_on_duty),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = Primary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = uiState.assignedDoctorSpecialty?.let {
                            com.autamedica.android.domain.model.ClinicalWorkspaceLogic.localizeSpecialty(it, uiState.careCountry == "BR")
                        } ?: stringResource(R.string.pharmacy_flow_video_consultation),
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextTertiary,
                        textAlign = TextAlign.Center,
                    )

                    Spacer(modifier = Modifier.height(18.dp))

                    // Botón de Conexión Inmediata Ergonómico
                    Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            onJoinCall()
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AuAccent,
                            contentColor = Color.White,
                        ),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Videocam,
                            contentDescription = null,
                            modifier = Modifier.size(22.dp),
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = stringResource(R.string.pharmacy_flow_enter_call),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            CaseDetailsCard(uiState = uiState)

            Spacer(modifier = Modifier.height(16.dp))

            // Once a physician accepted, this is not a queued request.
            // Do not offer a misleading "Cancel request" action that the
            // backend rightfully refuses after assignment.

        } else {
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
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = if (doctorAssigned)
                    stringResource(R.string.pharmacy_flow_assigned_hint)
                else
                    stringResource(R.string.pharmacy_flow_active_request, marketName),
                style = MaterialTheme.typography.bodyMedium,
                color = AuTextSecondary,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(14.dp))

            // 1. Live Medical Dispatch Radar (Radar de Guardia en Vivo con médicos reales)
            // Market aggregate is authoritative. Do not display doctor
            // avatars obtained for a different authenticated jurisdiction.
            LiveMedicalPresenceRadar(
                doctors = emptyList(),
                availableCount = uiState.availableDoctorsInMarket,
            )

            Spacer(modifier = Modifier.height(14.dp))

            // Estado explícito si no hay capacidad clínica habilitada para despacho (Cero Amarillo - Paleta Cyan / Slate)
            if (!hasDispatchCapacity && !doctorAssigned) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = PrimaryContainer,
                    border = BorderStroke(1.dp, AuAccent.copy(alpha = 0.25f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            color = PortalPatientsAction,
                            strokeWidth = 2.dp,
                        )
                        Column {
                            Text(
                                text = if (availableDoctorCount == null)
                                    stringResource(R.string.pharmacy_flow_checking_capacity, marketName)
                                else
                                    stringResource(R.string.pharmacy_flow_waiting_capacity, marketName),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = AuTextPrimary,
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = stringResource(R.string.pharmacy_flow_request_registered),
                                style = MaterialTheme.typography.bodySmall,
                                color = AuTextSecondary,
                            )
                        }
                    }
                }
            }

            if (hasDispatchCapacity && !doctorAssigned) {
                Text(
                    text = stringResource(
                        R.string.pharmacy_flow_online_count,
                        availableDoctorCount ?: uiState.activeDoctors.count { it.isAvailable },
                        marketName,
                    ),
                    color = AuTextSecondary,
                    style = MaterialTheme.typography.bodySmall,
                    textAlign = TextAlign.Center,
                )
            }

            // 2. Ticker de Telemetría Dinámica (Dispatch Status Ticker)
            DispatchTelemetryTicker(dispatchAvailableDoctorCount = availableDoctorCount)

            Spacer(modifier = Modifier.height(16.dp))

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
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = AuSurface,
                    border = BorderStroke(1.dp, AuBorder),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            text = stringResource(R.string.pharmacy_flow_queue_position),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                        )
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                            text = when (positionMode) {
                                QueuePositionDisplayMode.CONFIRMED -> queuePositionLabel(uiState.queuePosition)
                                QueuePositionDisplayMode.UNAVAILABLE -> stringResource(R.string.pharmacy_flow_queue_unavailable)
                                QueuePositionDisplayMode.CALCULATING -> stringResource(R.string.pharmacy_flow_queue_calculating)
                            },
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = Primary,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = positionBasisText,
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = AuSurface,
                    border = BorderStroke(1.dp, AuBorder),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Outlined.Schedule,
                                contentDescription = null,
                                tint = AuTextTertiary,
                                modifier = Modifier.size(13.dp),
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = stringResource(R.string.pharmacy_flow_estimated_time),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextTertiary,
                            )
                        }
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                            text = when (estimateMode) {
                                QueuePositionDisplayMode.CONFIRMED -> waitingTimeLabel(uiState.estimatedMinutes)
                                QueuePositionDisplayMode.UNAVAILABLE -> stringResource(R.string.pharmacy_flow_estimate_unavailable)
                                QueuePositionDisplayMode.CALCULATING -> stringResource(R.string.pharmacy_flow_estimate_calculating)
                            },
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = AuTextPrimary,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = estimateBasisText,
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextTertiary,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Avoid showing a doctor roster that has not been verified for this country.
            // 5. Acción de Salir de la fila (Azul AutaMedica outline)
            if (!doctorAssigned && uiState.canCancelRequest) OutlinedButton(
                onClick = onCancelRequest,
                enabled = !uiState.isSubmitting,
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, Primary.copy(alpha = 0.35f)),
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = Primary,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
            ) {
                Text(
                    text = if (uiState.isSubmitting) stringResource(R.string.pharmacy_flow_cancelling) else stringResource(R.string.pharmacy_flow_cancel_request),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

@Composable
private fun CaseDetailsCard(
    uiState: PharmacyIntakeUiState,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = AuSurface,
        border = BorderStroke(1.dp, AuBorder),
        shadowElevation = 2.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Drag handle pill estilo Nubank
            Box(
                modifier = Modifier
                    .width(36.dp)
                    .height(4.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(AuBorder)
            )

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = uiState.patientName.ifBlank { stringResource(R.string.pharmacy_flow_patient) },
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AuTextPrimary,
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
                        style = MaterialTheme.typography.bodySmall,
                        color = AuTextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = PrimaryContainer,
                    border = BorderStroke(0.5.dp, AuAccent.copy(alpha = 0.3f)),
                ) {
                    Text(
                        text = stringResource(R.string.pharmacy_flow_immediate),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = PortalPatientsAction,
                        fontSize = 10.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun localizedPharmacyMessage(message: String): String = when (message) {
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

private fun formatDispatchPrice(priceMinor: Int?, currencyCode: String?): String? {
    if (priceMinor == null || priceMinor <= 0 || currencyCode !in setOf("BRL", "ARS")) return null
    return ExplicitCurrency.formatMinor(priceMinor.toLong(), currencyCode)
}
