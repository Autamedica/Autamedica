package com.autamedica.android.presentation.videocall.components

import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.delay

private data class ClinicalReasonItem(
    val key: String,
    val labelRes: Int,
)

private val ClinicalReasonItems = listOf(
    ClinicalReasonItem("Dolor", R.string.videocall_reason_pain),
    ClinicalReasonItem("Control", R.string.videocall_reason_control),
    ClinicalReasonItem("Receta", R.string.videocall_reason_prescription),
    ClinicalReasonItem("Estudios", R.string.videocall_reason_tests),
)

@Composable
fun PatientPreconsultationSection(
    doctorName: String,
    doctorRole: String,
    doctorCrm: String,
    selectedReason: String,
    symptomsDescription: String,
    isSaved: Boolean,
    onReasonSelected: (String) -> Unit,
    onSymptomsChanged: (String) -> Unit,
    onSavePreconsultation: () -> Unit,
    modifier: Modifier = Modifier,
    onClose: (() -> Unit)? = null,
) {
    val scrollState = rememberScrollState()

    var isRecording by remember { mutableStateOf(false) }
    var hasAudioRecording by remember { mutableStateOf(false) }
    var isPlaying by remember { mutableStateOf(false) }
    var recordingDurationSeconds by remember { mutableIntStateOf(0) }

    LaunchedEffect(isRecording) {
        if (isRecording) {
            recordingDurationSeconds = 0
            while (isRecording && recordingDurationSeconds < 90) {
                delay(1000)
                recordingDurationSeconds++
            }
            if (recordingDurationSeconds >= 90) {
                isRecording = false
                hasAudioRecording = true
            }
        }
    }

    LaunchedEffect(isPlaying) {
        if (isPlaying) {
            delay((recordingDurationSeconds * 1000L).coerceAtLeast(3000L))
            isPlaying = false
        }
    }

    val buttonColor by animateColorAsState(
        targetValue = if (isSaved) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.SkyAction,
        animationSpec = tween(220),
        label = "saveButtonColor",
    )

    // Modal Blanco / Light Mode
    Surface(
        shape = RoundedCornerShape(topStart = AutamedicaTokens.Radius.Sheet, topEnd = AutamedicaTokens.Radius.Sheet),
        color = AutamedicaTokens.Colors.Background,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        shadowElevation = AutamedicaTokens.Elevation.Modal,
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = AutamedicaTokens.Spacing.Lg, end = AutamedicaTokens.Spacing.Lg, top = AutamedicaTokens.Spacing.Sm, bottom = AutamedicaTokens.Spacing.Lg)
                .verticalScroll(scrollState),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Drag Handle
            Box(
                modifier = Modifier
                    .size(width = 40.dp, height = 4.dp)
                    .clip(CircleShape)
                    .background(AutamedicaTokens.Colors.BorderStrong)
                    .align(Alignment.CenterHorizontally),
            )

            // Header: Doctor + Close Button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = stringResource(R.string.videocall_preconsultation_sheet_title),
                        color = AutamedicaTokens.Colors.TextPrimary,
                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.3).sp,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = doctorName,
                            color = AutamedicaTokens.Colors.TextMuted,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (doctorCrm.isNotBlank()) {
                            Text(
                                text = "•",
                                color = AutamedicaTokens.Colors.TextMuted,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            )
                            Text(
                                text = doctorCrm,
                                color = AutamedicaTokens.Colors.TextMuted,
                                fontFamily = FontFamily.Monospace,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            )
                        }
                    }
                }

                if (onClose != null) {
                    IconButton(
                        onClick = onClose,
                        modifier = Modifier
                            .size(AutamedicaTokens.Sizing.MinTouchTarget)
                            .clip(CircleShape)
                            .background(AutamedicaTokens.Colors.SurfaceMuted),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = stringResource(R.string.videocall_close),
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                    }
                }
            }

            // ── Relato de Voz Clínico (Clean Card) ──
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = when {
                    isRecording -> AutamedicaTokens.Colors.DangerSurface
                    hasAudioRecording -> AutamedicaTokens.Colors.SuccessSurface
                    else -> AutamedicaTokens.Colors.SurfaceSubtle
                },
                border = BorderStroke(
                    1.dp,
                    when {
                        isRecording -> AutamedicaTokens.Colors.DangerBorder
                        hasAudioRecording -> AutamedicaTokens.Colors.SuccessBorder
                        else -> AutamedicaTokens.Colors.Border
                    },
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                ) {
                    if (!isRecording && !hasAudioRecording) {
                        // Estado 1: Idle
                        Row(
                            modifier = Modifier.fillMaxWidth(),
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
                                    color = AutamedicaTokens.Colors.RxSurface,
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            imageVector = Icons.Rounded.Mic,
                                            contentDescription = null,
                                            tint = AutamedicaTokens.Colors.BrandCelestePressed,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                                Column {
                                    Text(
                                        text = stringResource(R.string.videocall_audio_symptoms_title),
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        text = stringResource(R.string.videocall_audio_symptoms_subtitle),
                                        color = AutamedicaTokens.Colors.TextMuted,
                                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    )
                                }
                            }

                            Button(
                                onClick = { isRecording = true },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.SkyAction,
                                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                                ),
                                shape = AutamedicaTokens.Shapes.Pill,
                                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = 0.dp),
                                modifier = Modifier.height(AutamedicaTokens.Sizing.ButtonHeight),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Mic,
                                    contentDescription = null,
                                    modifier = Modifier.size(14.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = stringResource(R.string.videocall_record_audio),
                                    fontWeight = FontWeight.Bold,
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                )
                            }
                        }
                    } else if (isRecording) {
                        // Estado 2: Recording (Live timer & dynamic wave)
                        val pulseTransition = rememberInfiniteTransition(label = "recPulse")
                        val pulseScale by pulseTransition.animateFloat(
                            initialValue = 0.85f,
                            targetValue = 1.25f,
                            animationSpec = infiniteRepeatable(
                                animation = tween(500),
                                repeatMode = RepeatMode.Reverse,
                            ),
                            label = "scale",
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .scale(pulseScale)
                                        .clip(CircleShape)
                                        .background(AutamedicaTokens.Colors.Danger),
                                )
                                val mins = recordingDurationSeconds / 60
                                val secs = recordingDurationSeconds % 60
                                Text(
                                    text = String.format("%02d:%02d", mins, secs),
                                    color = AutamedicaTokens.Colors.Danger,
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    fontWeight = FontWeight.Bold,
                                )
                            }

                            // Waveform animado
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f).padding(horizontal = AutamedicaTokens.Spacing.Sm),
                            ) {
                                val heights = listOf(6, 12, 20, 10, 24, 14, 8, 18, 22, 12, 18, 8, 18, 10)
                                heights.forEachIndexed { i, h ->
                                    val barH = (h * (0.6f + (i % 3) * 0.2f)).dp
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(barH)
                                            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                                            .background(AutamedicaTokens.Colors.Danger),
                                    )
                                }
                            }

                            IconButton(
                                onClick = {
                                    isRecording = false
                                    hasAudioRecording = true
                                },
                                modifier = Modifier
                                    .size(AutamedicaTokens.Sizing.MinTouchTarget)
                                    .clip(CircleShape)
                                    .background(AutamedicaTokens.Colors.Danger),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Stop,
                                    contentDescription = stringResource(R.string.videocall_stop_recording),
                                    tint = AutamedicaTokens.Colors.OnDanger,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                            }
                        }
                    } else {
                        // Estado 3: Recorded (Inline Player)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                                modifier = Modifier.weight(1f),
                            ) {
                                IconButton(
                                    onClick = { isPlaying = !isPlaying },
                                    modifier = Modifier
                                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                                        .clip(CircleShape)
                                        .background(AutamedicaTokens.Colors.SkyAction),
                                ) {
                                    Icon(
                                        imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                        contentDescription = stringResource(R.string.videocall_play_audio),
                                        tint = AutamedicaTokens.Colors.OnSkyAction,
                                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                    )
                                }

                                Column(modifier = Modifier.weight(1f)) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    ) {
                                        Text(
                                            text = if (isPlaying) stringResource(R.string.videocall_playing_audio) else stringResource(R.string.videocall_audio_attached),
                                            color = AutamedicaTokens.Colors.TextPrimary,
                                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                        )
                                        val mins = recordingDurationSeconds / 60
                                        val secs = recordingDurationSeconds % 60
                                        Text(
                                            text = String.format("%02d:%02d", mins, secs),
                                            color = AutamedicaTokens.Colors.SuccessText,
                                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                            fontFamily = FontFamily.Monospace,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }

                                    // Waveform bars
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(2.5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(top = 3.dp),
                                    ) {
                                        val heights = listOf(5, 10, 16, 8, 14, 20, 10, 7, 16, 12, 6, 14, 18, 9, 6, 12)
                                        heights.forEachIndexed { i, h ->
                                            val isPlayed = isPlaying && (i < (heights.size * 0.5f))
                                            Box(
                                                modifier = Modifier
                                                    .width(3.dp)
                                                    .height((h * 0.65f).dp)
                                                    .clip(RoundedCornerShape(AutamedicaTokens.Radius.Sm))
                                                    .background(
                                                        if (isPlayed) AutamedicaTokens.Colors.BrandCelestePressed
                                                        else AutamedicaTokens.Colors.BorderStrong,
                                                    ),
                                            )
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))

                            IconButton(
                                onClick = {
                                    hasAudioRecording = false
                                    isRecording = false
                                    isPlaying = false
                                    recordingDurationSeconds = 0
                                },
                                modifier = Modifier
                                    .size(AutamedicaTokens.Sizing.MinTouchTarget)
                                    .clip(CircleShape)
                                    .background(AutamedicaTokens.Colors.DangerSurface),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Delete,
                                    contentDescription = stringResource(R.string.videocall_rerecord_audio),
                                    tint = AutamedicaTokens.Colors.Danger,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                            }
                        }
                    }
                }
            }

            // ── Motivo de Consulta ──
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.videocall_main_reason),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.SemiBold,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    ClinicalReasonItems.forEach { item ->
                        val isSelected = selectedReason.startsWith(item.key) || selectedReason == item.key
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            color = if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.SurfaceMuted,
                            border = BorderStroke(
                                1.dp,
                                if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .clickable { onReasonSelected(item.key) },
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.padding(vertical = AutamedicaTokens.Spacing.Sm),
                            ) {
                                Text(
                                    text = stringResource(item.labelRes),
                                    color = if (isSelected) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextSecondary,
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                    maxLines = 1,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    }
                }
            }

            // ── Notas Clínicas Integradas ──
            OutlinedTextField(
                value = symptomsDescription,
                onValueChange = onSymptomsChanged,
                placeholder = {
                    Text(
                        text = stringResource(R.string.videocall_additional_notes_placeholder),
                        color = AutamedicaTokens.Colors.TextMuted,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    )
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                    unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                    focusedContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                    unfocusedContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                    focusedBorderColor = AutamedicaTokens.Colors.BrandCelestePressed,
                    unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                    cursorColor = AutamedicaTokens.Colors.BrandCelestePressed,
                ),
                maxLines = 2,
            )

            // ── Botón de Confirmación ──
            Button(
                onClick = onSavePreconsultation,
                colors = ButtonDefaults.buttonColors(
                    containerColor = buttonColor,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
            ) {
                if (isSaved) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.OnSuccess,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.videocall_preconsultation_saved_badge),
                        fontWeight = FontWeight.Bold,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    )
                } else {
                    Text(
                        text = stringResource(R.string.videocall_confirm_and_continue),
                        fontWeight = FontWeight.Bold,
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    )
                }
            }
        }
    }
}
