package com.autamedica.android.presentation.dashboard.components

import com.autamedica.android.presentation.common.maskPatientDocument

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.outlined.LocalPharmacy
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.dispatchTierLabel
import com.autamedica.android.presentation.dashboard.cleanPatientName
import com.autamedica.android.service.DispatchAudioNotifier
import kotlinx.coroutines.delay

// Superficies blancas y acento celeste desde AutamedicaTokens (sin gradientes)
private val UberSheetBg = AutamedicaTokens.Colors.Background
private val UberCardBg = AutamedicaTokens.Colors.SurfaceSubtle
private val UberCardInner = AutamedicaTokens.Colors.Surface
private val SkyAccent = AutamedicaTokens.Colors.RxText
private val SkyAccentSurface = AutamedicaTokens.Colors.RxSurface
private val SkyAccentBorder = AutamedicaTokens.Colors.RxBorder
private val UberInkPrimary = AutamedicaTokens.Colors.TextPrimary
private val UberInkMuted = AutamedicaTokens.Colors.TextMuted
private val UberHairline = AutamedicaTokens.Colors.Border
private val UberHairlineStrong = AutamedicaTokens.Colors.BorderStrong
private val EmeraldAccept = AutamedicaTokens.Colors.Success
private val CrimsonReject = AutamedicaTokens.Colors.Danger

/**
 * Uber Driver-style incoming alert for On-Demand pharmacy dispatch.
 * Displays an animated 30-second radial countdown timer, patient intake info,
 * medical radar ping audio, haptic feedback, and one-tap atomic claim action.
 */
@Composable
fun UberIncomingDispatchAlert(
    request: PharmacyDispatchRequest?,
    isClaiming: Boolean,
    errorMessage: String?,
    onAccept: (requestId: String) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    totalSeconds: Int = 30,
) {
    val context = LocalContext.current
    val hapticFeedback = LocalHapticFeedback.current
    val reducedMotion = LocalReducedMotion.current

    AnimatedVisibility(
        visible = request != null,
        enter = if (reducedMotion) fadeIn(AutamedicaMotion.microTween(true)) else fadeIn() + slideInVertically { it },
        exit = if (reducedMotion) fadeOut(AutamedicaMotion.microTween(true)) else fadeOut() + slideOutVertically { it },
        modifier = modifier,
    ) {
        if (request == null) return@AnimatedVisibility

        // Expiry belongs to the backend offer; entering/recomposing the page
        // must never restart a fabricated 30-second countdown.
        val expiryMillis = remember(request.offerId, request.offerExpiresAt) {
            runCatching {
                java.time.OffsetDateTime.parse(requireNotNull(request.offerExpiresAt))
                    .toInstant().toEpochMilli()
            }.getOrNull()
        }
        val secondsInitially = ((expiryMillis ?: 0L) - System.currentTimeMillis())
            .coerceAtLeast(0L).div(1000L).toInt().coerceAtMost(totalSeconds)
        var remainingSeconds by remember(request.offerId, request.offerExpiresAt) {
            mutableIntStateOf(secondsInitially)
        }
        var progress by remember(request.offerId, request.offerExpiresAt) {
            mutableFloatStateOf(secondsInitially.toFloat() / totalSeconds.toFloat().coerceAtLeast(1f))
        }
        var isMinimized by remember(request.offerId, request.offerExpiresAt) { mutableStateOf(false) }

        // Start radar audio chime while alert is visible; stop on disposal
        DisposableEffect(request.offerId, request.offerExpiresAt) {
            if (secondsInitially > 0) {
                DispatchAudioNotifier.startPing(context, timeoutMs = secondsInitially * 1000L)
            }
            // Retroalimentación háptica inmediata al entrar la oferta
            hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
            onDispose {
                DispatchAudioNotifier.stopPing()
            }
        }

        // Countdown timer: ticks every 100ms for ultra-smooth radial arc
        LaunchedEffect(request.offerId, request.offerExpiresAt) {
            var lastHapticSecond = -1
            while (true) {
                val msLeft = ((expiryMillis ?: 0L) - System.currentTimeMillis()).coerceAtLeast(0L)
                val fraction = (msLeft.toFloat() / (totalSeconds * 1000f))
                    .coerceIn(0f, 1f)
                progress = fraction
                val secsLeft = (msLeft / 1000L).toInt()
                remainingSeconds = secsLeft
                if ((secsLeft == 10 || secsLeft == 5) && secsLeft != lastHapticSecond) {
                    hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    lastHapticSecond = secsLeft
                }
                // Expiration is a backend event, NOT a doctor rejection.
                if (msLeft <= 0L) break
                delay(100L)
            }
        }

        if (isMinimized) {
            // Tira flotante minimizada de alto contraste (Uber Driver Style)
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
                color = UberSheetBg,
                border = BorderStroke(1.dp, SkyAccentBorder),
                shadowElevation = 18.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs)
                    .clickable { isMinimized = false },
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    val cleanName = cleanPatientName(request.patientName).ifBlank { stringResource(R.string.doctor_dispatch_patient_waiting) }
                    val initials = getPatientInitials(request.patientName)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f),
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = SkyAccentSurface,
                            border = BorderStroke(1.dp, SkyAccentBorder),
                            modifier = Modifier.size(36.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = initials,
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    fontWeight = FontWeight.Bold,
                                    color = SkyAccent,
                                )
                            }
                        }
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(EmeraldAccept)
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                Text(
                                    text = stringResource(R.string.ui_uber_compact_title, remainingSeconds),
                                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = SkyAccent,
                                    letterSpacing = 0.5.sp,
                                )
                            }
                            Text(
                                text = stringResource(R.string.ui_uber_compact_expand, cleanName),
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                fontWeight = FontWeight.SemiBold,
                                color = UberInkPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Button(
                            onClick = {
                                hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                                onAccept(request.id)
                            },
                            modifier = Modifier.height(AutamedicaTokens.Sizing.ButtonHeight),
                            shape = AutamedicaTokens.Shapes.Pill,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AutamedicaTokens.Colors.Success,
                                contentColor = AutamedicaTokens.Colors.OnSuccess,
                            ),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md),
                        ) {
                            Text(
                                text = stringResource(R.string.ui_uber_answer),
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                fontWeight = FontWeight.ExtraBold,
                                color = AutamedicaTokens.Colors.OnSuccess,
                            )
                        }

                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

                        IconButton(
                            onClick = {
                                hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onDismiss()
                            },
                            modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = stringResource(R.string.ui_uber_close),
                                tint = UberInkMuted,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }
                }
            }
        } else {
            // Tarjeta Completa Uber Driver Nocturna / Alta Fidelidad Clínica
            Surface(
                shape = RoundedCornerShape(topStart = AutamedicaTokens.Radius.Sheet, topEnd = AutamedicaTokens.Radius.Sheet),
                color = UberSheetBg,
                border = BorderStroke(1.dp, SkyAccentBorder),
                shadowElevation = 28.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .shadow(
                        elevation = 20.dp,
                        shape = RoundedCornerShape(topStart = AutamedicaTokens.Radius.Sheet, topEnd = AutamedicaTokens.Radius.Sheet),
                        spotColor = SkyAccentBorder,
                    ),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    // Barra superior táctil para minimizar (Drag handle ergonómico)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { isMinimized = true }
                            .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(width = 44.dp, height = 4.dp)
                                .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                                .background(UberHairlineStrong)
                        )
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))

                    // Fila cabecera: Badge de telemetría de despacho + Botón de Minimizar
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                            color = SkyAccentSurface,
                            border = BorderStroke(1.dp, SkyAccentBorder),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.MedicalServices,
                                    contentDescription = null,
                                    tint = SkyAccent,
                                    modifier = Modifier.size(14.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(
                                        R.string.ui_uber_guard_title,
                                        when (request.careCountry) {
                                            "BR" -> "BR"
                                            "AR" -> "AR"
                                            else -> "?"
                                        },
                                    ),
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                        fontWeight = FontWeight.Black,
                                        letterSpacing = 0.6.sp,
                                    ),
                                    color = SkyAccent,
                                )
                            }
                        }

                        IconButton(
                            onClick = { isMinimized = true },
                            modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ExpandMore,
                                contentDescription = stringResource(R.string.ui_uber_minimize),
                                tint = UberInkMuted,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Radial Countdown Ring (Uber Driver Style) en celeste sólido
                    Box(
                        modifier = Modifier.size(96.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Canvas(modifier = Modifier.size(96.dp)) {
                            // Track background
                            drawCircle(
                                color = UberHairline,
                                style = Stroke(width = 7.dp.toPx()),
                            )
                            // Dynamic progress arc
                            drawArc(
                                color = SkyAccent,
                                startAngle = -90f,
                                sweepAngle = 360f * progress,
                                useCenter = false,
                                style = Stroke(width = 7.dp.toPx(), cap = StrokeCap.Round),
                            )
                        }

                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                text = "$remainingSeconds",
                                style = MaterialTheme.typography.titleLarge.copy(
                                    fontSize = 28.sp, // Excepción #1255: glifo de display (avatar/emoji/contador), fuera de la escala de texto Figma
                                    fontWeight = FontWeight.Black,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = UberInkPrimary,
                            )
                            Text(
                                text = stringResource(R.string.ui_uber_seconds_left),
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = 0.5.sp,
                                ),
                                color = SkyAccent,
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Patient Info Card estilo Dark Glass Slate
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        color = UberCardBg,
                        border = BorderStroke(1.dp, UberHairline),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(AutamedicaTokens.Spacing.Md),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                val cleanName = cleanPatientName(request.patientName)
                                val initials = getPatientInitials(request.patientName)

                                // Avatar con iniciales en Cyan
                                Surface(
                                    shape = CircleShape,
                                    color = SkyAccentSurface,
                                    border = BorderStroke(1.dp, SkyAccentBorder),
                                    modifier = Modifier.size(46.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Text(
                                            text = initials,
                                            fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                            fontWeight = FontWeight.Black,
                                            color = SkyAccent,
                                        )
                                    }
                                }

                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = cleanName.ifBlank { null }
                                            ?: stringResource(R.string.uber_dispatch_patient_kiosk),
                                        style = MaterialTheme.typography.titleMedium.copy(
                                            fontWeight = FontWeight.Bold,
                                            fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                        ),
                                        color = UberInkPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )

                                    Text(
                                        text = "${when (request.careCountry) { "BR" -> "CPF"; "AR" -> "DNI"; else -> stringResource(R.string.ui_document_generic) }} ${maskPatientDocument(request.patientDni)}",
                                        style = MaterialTheme.typography.bodySmall.copy(fontSize = AutamedicaTokens.Typography.Caption.fontSize),
                                        color = UberInkMuted,
                                    )
                                }

                                // Tier Badge - Cyan Quirúrgico
                                Surface(
                                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                                    color = SkyAccentSurface,
                                    border = BorderStroke(1.dp, SkyAccentBorder),
                                ) {
                                    Text(
                                        text = dispatchTierLabel(request.tierRequested),
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontWeight = FontWeight.Bold,
                                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                        ),
                                        color = SkyAccent,
                                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                                    )
                                }
                            }

                            // Symptom / Motivo Summary - Alto contraste
                            // No synthetic symptoms: a doctor must only see
                            // the reason actually entered by this patient.
                            val displayReason = request.symptomSummary?.takeIf { it.isNotBlank() }
                                ?: stringResource(R.string.ui_uber_reason_unspecified)
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                            Surface(
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                                color = UberCardInner,
                                border = BorderStroke(1.dp, UberHairlineStrong),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm)) {
                                    Text(
                                        text = stringResource(R.string.ui_uber_reported_reason),
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                            fontWeight = FontWeight.Bold,
                                            letterSpacing = 0.5.sp,
                                        ),
                                        color = SkyAccent,
                                    )
                                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                                    Text(
                                        text = displayReason,
                                        style = MaterialTheme.typography.bodySmall.copy(
                                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                            lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                                            fontWeight = FontWeight.Medium,
                                        ),
                                        color = UberInkPrimary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

                            // Origin badge
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Outlined.LocalPharmacy,
                                    contentDescription = null,
                                    tint = EmeraldAccept,
                                    modifier = Modifier.size(14.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(R.string.ui_uber_origin_immediate, stringResource(R.string.uber_dispatch_origin_label)),
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    color = EmeraldAccept,
                                )
                            }
                        }
                    }

                    // Inline Conflict or Error Message
                    if (!errorMessage.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            color = AutamedicaTokens.Colors.DangerSurface,
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.DangerBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = errorMessage,
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = AutamedicaTokens.Typography.Caption.fontSize),
                                color = CrimsonReject,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Xs),
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))

                    // Action Buttons Ergonómicos para el Pulgar
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        OutlinedButton(
                            onClick = {
                                hapticFeedback.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onDismiss()
                            },
                            enabled = !isClaiming && remainingSeconds > 0,
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.DangerBorder),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = CrimsonReject,
                            ),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 0.dp),
                            modifier = Modifier
                                .weight(1f)
                                .height(52.dp),
                        ) {
                            Text(
                                text = stringResource(R.string.uber_dispatch_reject_btn),
                                fontWeight = FontWeight.Bold,
                                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                maxLines = 1,
                            )
                        }

                        Button(
                            onClick = {
                                hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                                onAccept(request.id)
                            },
                            enabled = !isClaiming && remainingSeconds > 0,
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AutamedicaTokens.Colors.Success,
                                contentColor = AutamedicaTokens.Colors.OnSuccess,
                            ),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 0.dp),
                            modifier = Modifier
                                .weight(2.2f)
                                .height(52.dp)
                                .shadow(
                                    elevation = 8.dp,
                                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                                    spotColor = EmeraldAccept.copy(alpha = 0.4f),
                                ),
                        ) {
                            if (isClaiming) {
                                AuSpinner(
                                    color = AutamedicaTokens.Colors.OnSuccess,
                                    strokeWidth = 2.dp,
                                    size = 20.dp,
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Rounded.Videocam,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(R.string.uber_dispatch_accept_cta),
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    maxLines = 1,
                                    letterSpacing = 0.3.sp,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun getPatientInitials(name: String?): String {
    val clean = cleanPatientName(name)
    val parts = clean.trim().split("\\s+".toRegex()).filter { it.isNotBlank() }
    return when {
        parts.isEmpty() -> "PA"
        parts.size == 1 -> parts[0].take(2).uppercase()
        else -> "${parts[0].first().uppercase()}${parts[1].first().uppercase()}"
    }
}
