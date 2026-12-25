package com.autamedica.android.presentation.videocall.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.CallClinicalGuidance
import com.autamedica.android.domain.model.SuggestedClinicalQuestion
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

/**
 * Frosted glass Clinical Guide overlay for the physician during video consultation.
 *
 * Floats cleanly over the lower portion of the full-bleed patient video without ever
 * covering the full screen or using dark navy/cyan/amber tones.
 * Preserves chief complaint, quick clinical facts, red flags, progressive step-by-step
 * suggested questions, and direct semantic shortcuts to Receta (sky), Atestado (green),
 * Pedido/Exames (violet), and Ficha/SOAP.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DoctorClinicalGuidePanel(
    guidance: CallClinicalGuidance,
    onOpenFicha: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    patientName: String = "",
    patientDetail: String = "",
    patientQuickFacts: List<String> = emptyList(),
    countryCode: String? = null,
    onEmitPrescription: (() -> Unit)? = null,
    onEmitCertificate: (() -> Unit)? = null,
    onEmitOrder: (() -> Unit)? = null,
) {
    val reducedMotion = LocalReducedMotion.current
    val questions = remember(guidance.suggestedQuestions) {
        guidance.suggestedQuestions.take(5)
    }
    var checkedQuestions by remember(questions) { mutableStateOf(setOf<Int>()) }
    var manualQuestionIdx by remember(questions) { mutableIntStateOf(0) }

    val motivo = guidance.chiefComplaint?.takeIf { it.isNotBlank() }
        ?: stringResource(R.string.videocall_guide_default_complaint)
    val isBrazil = countryCode.equals("BR", ignoreCase = true)
    val prescriptionLabel = if (isBrazil) {
        stringResource(R.string.videocall_guide_action_prescription_br)
    } else {
        stringResource(R.string.videocall_guide_action_prescription)
    }
    val certificateLabel = if (isBrazil) {
        stringResource(R.string.videocall_guide_action_certificate_br)
    } else {
        stringResource(R.string.videocall_guide_action_certificate_ar)
    }
    val primaryRedFlag = guidance.redFlags.firstOrNull()

    Surface(
        shape = AutamedicaTokens.Shapes.Sheet,
        color = AutamedicaTokens.VideoOverlay.GlassPanel,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
        modifier = modifier
            .fillMaxWidth()
            .floatingGlassShadow(
                shape = AutamedicaTokens.Shapes.Sheet,
                elevation = AutamedicaTokens.VideoOverlay.FloatingPanelShadowElevation,
            ),
    ) {
        Column(
            modifier = Modifier
                .verticalScroll(rememberScrollState())
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            // Header: Chief Complaint + Patient + Close
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clickable(onClick = onOpenFicha),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = stringResource(R.string.videocall_guide_title),
                            color = AutamedicaTokens.Colors.BrandCeleste,
                            style = AutamedicaTokens.Typography.Badge,
                        )
                        if (patientName.isNotBlank()) {
                            Text(
                                text = "• $patientName",
                                color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                style = AutamedicaTokens.Typography.Badge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    Text(
                        text = motivo,
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                        style = AutamedicaTokens.Typography.Section,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (patientDetail.isNotBlank() && patientDetail != motivo) {
                        Text(
                            text = patientDetail,
                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                            style = AutamedicaTokens.Typography.Caption,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                IconButton(
                    onClick = onClose,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.VideoOverlay.GlassControl),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.videocall_guide_collapse_cd),
                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }

            // Patient Quick Facts & Red Flags
            if (patientQuickFacts.isNotEmpty() || primaryRedFlag != null) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    patientQuickFacts.take(4).forEach { fact ->
                        val isAlert = fact.startsWith("Alergia", ignoreCase = true)
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = if (isAlert) {
                                AutamedicaTokens.VideoOverlay.AlertSurface
                            } else {
                                AutamedicaTokens.VideoOverlay.GlassCard
                            },
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                if (isAlert) {
                                    AutamedicaTokens.VideoOverlay.AlertBorder
                                } else {
                                    AutamedicaTokens.VideoOverlay.GlassBorder
                                },
                            ),
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                    vertical = AutamedicaTokens.Spacing.Xxs,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                if (isAlert) {
                                    Icon(
                                        imageVector = Icons.Rounded.Warning,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.VideoOverlay.AlertText,
                                        modifier = Modifier.size(14.dp),
                                    )
                                }
                                Text(
                                    text = fact,
                                    color = if (isAlert) {
                                        AutamedicaTokens.VideoOverlay.AlertText
                                    } else {
                                        AutamedicaTokens.VideoOverlay.OnScrim
                                    },
                                    style = AutamedicaTokens.Typography.Badge,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }

                    if (primaryRedFlag != null && patientQuickFacts.none { it.contains(primaryRedFlag, ignoreCase = true) }) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = AutamedicaTokens.VideoOverlay.AlertSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.AlertBorder,
                            ),
                        ) {
                            Row(
                                modifier = Modifier.padding(
                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                    vertical = AutamedicaTokens.Spacing.Xxs,
                                ),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Warning,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.VideoOverlay.AlertText,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = primaryRedFlag,
                                    color = AutamedicaTokens.VideoOverlay.AlertText,
                                    style = AutamedicaTokens.Typography.Badge,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }

            // Suggested Clinical Questions (step-by-step)
            AnimatedVisibility(
                visible = questions.isNotEmpty(),
                enter = fadeIn(AutamedicaMotion.quickTween(reducedMotion)),
                exit = fadeOut(AutamedicaMotion.microTween(reducedMotion)),
            ) {
                val allCompleted = checkedQuestions.size >= questions.size
                val currentIdx = manualQuestionIdx.coerceIn(0, (questions.size - 1).coerceAtLeast(0))

                if (allCompleted) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.Colors.Success.copy(alpha = 0.25f),
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.SuccessBorder,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.SuccessBorder,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                                Text(
                                    text = stringResource(
                                        R.string.videocall_guide_completed,
                                        questions.size,
                                        questions.size,
                                    ),
                                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                text = stringResource(R.string.videocall_guide_reset),
                                color = AutamedicaTokens.Colors.BrandCeleste,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .clickable {
                                        checkedQuestions = emptySet()
                                        manualQuestionIdx = 0
                                    }
                                    .padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xs),
                            )
                        }
                    }
                } else {
                    val currentQuestion = questions[currentIdx]
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Text(
                                    text = stringResource(
                                        R.string.videocall_guide_step_progress,
                                        currentIdx + 1,
                                        questions.size,
                                    ),
                                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    style = AutamedicaTokens.Typography.Badge,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                                    questions.indices.forEach { idx ->
                                        val isDone = checkedQuestions.contains(idx)
                                        val isCurrent = idx == currentIdx
                                        Box(
                                            modifier = Modifier
                                                .size(if (isCurrent) 8.dp else 6.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    when {
                                                        isDone -> AutamedicaTokens.Colors.Success
                                                        isCurrent -> AutamedicaTokens.Colors.BrandCeleste
                                                        else -> AutamedicaTokens.VideoOverlay.GlassBorder
                                                    },
                                                ),
                                        )
                                    }
                                }
                            }

                            if (questions.size > 1) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(
                                        onClick = {
                                            manualQuestionIdx = if (currentIdx > 0) currentIdx - 1 else questions.lastIndex
                                        },
                                        modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                                    ) {
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                                            contentDescription = stringResource(R.string.videocall_guide_prev_question_cd),
                                            tint = AutamedicaTokens.VideoOverlay.OnScrim,
                                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                        )
                                    }
                                    IconButton(
                                        onClick = {
                                            manualQuestionIdx = (currentIdx + 1) % questions.size
                                        },
                                        modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                                    ) {
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                            contentDescription = stringResource(R.string.videocall_guide_next_question_cd),
                                            tint = AutamedicaTokens.VideoOverlay.OnScrim,
                                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                        )
                                    }
                                }
                            }
                        }

                        AnimatedContent(
                            targetState = currentIdx to currentQuestion,
                            transitionSpec = {
                                if (reducedMotion) {
                                    fadeIn(AutamedicaMotion.microTween(true)) togetherWith
                                        fadeOut(AutamedicaMotion.microTween(true))
                                } else {
                                    (fadeIn(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) +
                                        slideInVertically(AutamedicaMotion.quickTween(false, AutamedicaMotion.Easing.Decelerate)) { it / 4 }) togetherWith
                                        (fadeOut(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Linear)) +
                                            slideOutVertically(AutamedicaMotion.microTween(false, AutamedicaMotion.Easing.Accelerate)) { -it / 4 })
                                }
                            },
                            label = "stepQuestionTransition",
                        ) { (idx, question) ->
                            SingleStepQuestionCard(
                                question = question,
                                isChecked = checkedQuestions.contains(idx),
                                onAdvance = {
                                    val updated = checkedQuestions + idx
                                    checkedQuestions = updated
                                    val nextUnchecked = questions.indices.firstOrNull { it > idx && !updated.contains(it) }
                                        ?: questions.indices.firstOrNull { !updated.contains(it) }
                                    if (nextUnchecked != null) {
                                        manualQuestionIdx = nextUnchecked
                                    }
                                },
                            )
                        }
                    }
                }
            }

            // Semantic clinical shortcuts (Celeste Receta · Verde Atestado · Violeta Exames)
            if (onEmitPrescription != null || onEmitCertificate != null || onEmitOrder != null) {
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    if (onEmitPrescription != null) {
                        FilledTonalButton(
                            onClick = onEmitPrescription,
                            modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                            shape = AutamedicaTokens.Shapes.Pill,
                            contentPadding = PaddingValues(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                            colors = ButtonDefaults.filledTonalButtonColors(
                                containerColor = AutamedicaTokens.Colors.SkyAction,
                                contentColor = AutamedicaTokens.Colors.OnSkyAction,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Medication,
                                contentDescription = null,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = prescriptionLabel,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                            )
                        }
                    }

                    if (onEmitCertificate != null) {
                        FilledTonalButton(
                            onClick = onEmitCertificate,
                            modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                            shape = AutamedicaTokens.Shapes.Pill,
                            contentPadding = PaddingValues(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                            colors = ButtonDefaults.filledTonalButtonColors(
                                containerColor = AutamedicaTokens.Colors.Success,
                                contentColor = AutamedicaTokens.Colors.OnSuccess,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = certificateLabel,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                            )
                        }
                    }

                    if (onEmitOrder != null) {
                        FilledTonalButton(
                            onClick = onEmitOrder,
                            modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                            shape = AutamedicaTokens.Shapes.Pill,
                            contentPadding = PaddingValues(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                            colors = ButtonDefaults.filledTonalButtonColors(
                                containerColor = AutamedicaTokens.Colors.OrdersVivid,
                                contentColor = AutamedicaTokens.Colors.OnSuccess,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Science,
                                contentDescription = null,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = stringResource(R.string.videocall_rail_orders_cd),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SingleStepQuestionCard(
    question: SuggestedClinicalQuestion,
    isChecked: Boolean,
    onAdvance: () -> Unit,
) {
    val priorityColor = when (question.priority) {
        "critical" -> AutamedicaTokens.Colors.Danger
        "high" -> AutamedicaTokens.Colors.BrandCeleste
        else -> AutamedicaTokens.VideoOverlay.GlassBorderStrong
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.VideoOverlay.GlassCard,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, priorityColor),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
            .clickable(onClick = onAdvance),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Sm,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Surface(
                shape = CircleShape,
                color = if (isChecked) AutamedicaTokens.Colors.Success else priorityColor.copy(alpha = 0.25f),
                border = BorderStroke(AutamedicaTokens.Sizing.BorderInteractive, priorityColor),
                modifier = Modifier.size(24.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = stringResource(R.string.videocall_guide_mark_question_cd),
                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }

            Text(
                text = question.question,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f),
            )

            Text(
                text = stringResource(R.string.videocall_guide_next_action),
                color = AutamedicaTokens.Colors.BrandCeleste,
                style = AutamedicaTokens.Typography.Badge,
            )
        }
    }
}
