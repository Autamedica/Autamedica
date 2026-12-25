package com.autamedica.android.presentation.videocall.components

import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import android.media.AudioManager
import android.media.ToneGenerator
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.presentation.theme.AutamedicaTokens

private val GlassSurface = Color(0xEB0A1324)
private val GlassBorder = Color(0x1FFFFFFF)
private val PrimarySky = Color(0xFF0284C7)

@Composable
fun PatientWaitingRoomOverlay(
    isAudioEnabled: Boolean,
    isVideoEnabled: Boolean,
    statusMessage: String?,
    isConnecting: Boolean,
    onToggleAudio: () -> Unit,
    onToggleVideo: () -> Unit,
    onSwitchCamera: () -> Unit,
    onJoinOrRetry: () -> Unit,
    onCancelCall: () -> Unit = {},
    onExit: () -> Unit,
    modifier: Modifier = Modifier,
    doctorName: String = "",
    doctorRole: String = "",
    doctorCrm: String = "",
    clinicName: String = "AUTAMEDICA",
    preconsultationReason: String = "",
    preconsultationSymptoms: String = "",
    preconsultationEvolution: String = "",
    isPreconsultationSaved: Boolean = false,
    onReasonSelected: (String) -> Unit = {},
    onSymptomsChanged: (String) -> Unit = {},
    onEvolutionSelected: (String) -> Unit = {},
    onSavePreconsultation: () -> Unit = {},
) {
    var showPreconsultationSection by remember { mutableStateOf(!isPreconsultationSaved) }

    // Tono de timbrado de llamada saliente ("Llamando al médico...")
    DisposableEffect(isConnecting) {
        var toneGen: ToneGenerator? = null
        if (isConnecting) {
            try {
                toneGen = ToneGenerator(AudioManager.STREAM_MUSIC, 85)
                toneGen.startTone(ToneGenerator.TONE_SUP_RINGTONE)
            } catch (_: Throwable) {
                // Fallback silencioso si el dispositivo bloquea el canal de audio
            }
        }
        onDispose {
            try {
                toneGen?.stopTone()
                toneGen?.release()
            } catch (_: Throwable) {}
        }
    }

    Box(
        modifier = modifier.fillMaxSize(),
    ) {
        // ── 1. Background Gradient Overlays (Full-Bleed Vignette) ──
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(150.dp)
                .align(Alignment.TopCenter)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color.Black.copy(alpha = 0.80f), Color.Transparent),
                    ),
                ),
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(220.dp)
                .align(Alignment.BottomCenter)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.88f)),
                    ),
                ),
        )

        // ── 2. Unified Header (FaceTime / Uber Style, Zero Dotted Lines, Zero Generic Logos) ──
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs)
                .align(Alignment.TopCenter),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Row 1: Exit Button + AutaMedica Brand [Left] | "En espera" Status [Right]
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    IconButton(
                        onClick = onExit,
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(Color(0x66000000)),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = stringResource(R.string.videocall_exit),
                            tint = Color.White,
                            modifier = Modifier.size(18.dp),
                        )
                    }

                    Text(
                        text = "AutaMedica",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                        letterSpacing = (-0.3).sp,
                    )
                }

                // Minimalist Room Status (Green Dot / Cyan Pulsing + Text)
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    color = Color(0x66000000),
                    border = BorderStroke(1.dp, if (isConnecting) Color(0x4D38BDF8) else Color(0x33FFFFFF)),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(if (isConnecting) Color(0xFF38BDF8) else Color(0xFF22C55E)),
                        )
                        Text(
                            text = if (isConnecting) stringResource(R.string.videocall_connecting_ellipsis) else stringResource(R.string.videocall_waiting),
                            color = Color(0xFFF1F5F9),
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }

            // Row 2: Doctor Identity Strip (Clean Frosted Glass Pill)
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = Color(0x88000000),
                border = BorderStroke(1.dp, Color(0x26FFFFFF)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        modifier = Modifier.weight(1f),
                    ) {
                        Surface(
                            modifier = Modifier.size(36.dp),
                            shape = CircleShape,
                            color = Color(0x3338BDF8),
                            border = BorderStroke(1.dp, Color(0x4D38BDF8)),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = null,
                                    tint = Color(0xFF38BDF8),
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = doctorName,
                                color = Color.White,
                                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Text(
                                    text = doctorRole,
                                    color = Color(0xFF38BDF8),
                                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false),
                                )
                                if (doctorCrm.isNotBlank()) {
                                    Text(
                                        text = "• $doctorCrm",
                                        color = Color(0xFF94A3B8),
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // ── 4. Preconsultation Bottom Sheet Section (Uber / Nubank Style) ──
        AnimatedVisibility(
            visible = showPreconsultationSection,
            enter = fadeIn(tween(200)),
            exit = fadeOut(tween(200)),
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.60f))
                    .clickable { showPreconsultationSection = false },
            )
        }

        AnimatedVisibility(
            visible = showPreconsultationSection,
            enter = slideInVertically(tween(250)) { it } + fadeIn(tween(250)),
            exit = slideOutVertically(tween(200)) { it } + fadeOut(tween(200)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth(),
        ) {
            PatientPreconsultationSection(
                doctorName = doctorName,
                doctorRole = doctorRole,
                doctorCrm = doctorCrm,
                selectedReason = preconsultationReason,
                symptomsDescription = preconsultationSymptoms,
                isSaved = isPreconsultationSaved,
                onReasonSelected = onReasonSelected,
                onSymptomsChanged = onSymptomsChanged,
                onSavePreconsultation = {
                    onSavePreconsultation()
                    showPreconsultationSection = false
                },
                onClose = {
                    showPreconsultationSection = false
                },
            )
        }

        // ── 5. Floating Action Dock (Lower Peripheral HUD when preconsultation is collapsed) ──
        AnimatedVisibility(
            visible = !showPreconsultationSection,
            enter = fadeIn() + slideInVertically { it },
            exit = fadeOut() + slideOutVertically { it },
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                // Floating Media Control Pill (iOS / Nubank level)
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    color = GlassSurface,
                    border = BorderStroke(1.dp, GlassBorder),
                    shadowElevation = 16.dp,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xs),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(
                            onClick = onToggleAudio,
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(if (isAudioEnabled) Color(0x26FFFFFF) else Color(0xFFDC2626)),
                        ) {
                            Icon(
                                imageVector = if (isAudioEnabled) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                                contentDescription = stringResource(R.string.videocall_audio_control),
                                tint = Color.White,
                                modifier = Modifier.size(20.dp),
                            )
                        }

                        IconButton(
                            onClick = onToggleVideo,
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(if (isVideoEnabled) Color(0x26FFFFFF) else Color(0xFFDC2626)),
                        ) {
                            Icon(
                                imageVector = if (isVideoEnabled) Icons.Rounded.Videocam else Icons.Rounded.VideocamOff,
                                contentDescription = stringResource(R.string.videocall_video_control),
                                tint = Color.White,
                                modifier = Modifier.size(20.dp),
                            )
                        }

                        IconButton(
                            onClick = onSwitchCamera,
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(Color(0x26FFFFFF)),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = stringResource(R.string.videocall_switch_camera),
                                tint = Color.White,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                }

                // Preconsultation Summary Button / Pill
                Surface(
                    onClick = { showPreconsultationSection = true },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    color = GlassSurface,
                    border = BorderStroke(
                        1.dp,
                        if (isPreconsultationSaved) Color(0x4D10B981) else Color(0x3338BDF8),
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            modifier = Modifier.weight(1f, fill = false),
                        ) {
                            Icon(
                                imageVector = if (isPreconsultationSaved) Icons.Rounded.Check else Icons.Outlined.Description,
                                contentDescription = null,
                                tint = if (isPreconsultationSaved) Color(0xFF10B981) else Color(0xFF38BDF8),
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                text = if (isPreconsultationSaved) {
                                    val cleanReason = preconsultationReason
                                        .replace("Motivo:", "")
                                        .replace("Motivo", "")
                                        .trim()
                                    if (cleanReason.isNotBlank()) stringResource(R.string.videocall_preconsultation_ready_reason, cleanReason) else stringResource(R.string.videocall_preconsultation_ready)
                                } else {
                                    stringResource(R.string.videocall_medical_record_optional)
                                },
                                color = Color.White,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Text(
                            text = if (isPreconsultationSaved) stringResource(R.string.videocall_edit) else stringResource(R.string.videocall_complete),
                            color = Color(0xFF38BDF8),
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                // Feedback claro del estado de la sala / conexión
                if (!statusMessage.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                        color = Color(0xCC0F172A),
                        border = BorderStroke(1.dp, if (isConnecting) Color(0x4D38BDF8) else Color(0x26FFFFFF)),
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            if (isConnecting) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(12.dp),
                                    color = Color(0xFF38BDF8),
                                    strokeWidth = 2.dp,
                                )
                            } else {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(Color(0xFF22C55E)),
                                )
                            }
                            Text(
                                text = statusMessage,
                                color = if (isConnecting) Color(0xFFE2E8F0) else Color(0xFF94A3B8),
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Medium,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }

                // Primary CTA: "Llamar al médico" vs "Cancelar llamada" (Colgar)
                if (isConnecting) {
                    Button(
                        onClick = onCancelCall,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFFDC2626),
                            contentColor = Color.White,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CallEnd,
                            contentDescription = stringResource(R.string.videocall_cancel_call),
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.videocall_cancel_call),
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                } else {
                    Button(
                        onClick = onJoinOrRetry,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = PrimarySky,
                            contentColor = Color.White,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Videocam,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.videocall_call_doctor),
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                // Microcopy Legal / Compliance
                Text(
                    text = stringResource(R.string.videocall_terms_notice),
                    color = Color(0xFF94A3B8),
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    lineHeight = AutamedicaTokens.Typography.Badge.lineHeight,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md),
                )
            }
        }
    }
}
