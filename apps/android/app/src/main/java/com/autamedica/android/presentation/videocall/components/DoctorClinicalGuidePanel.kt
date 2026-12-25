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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.CallClinicalGuidance
import com.autamedica.android.domain.model.SuggestedClinicalQuestion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.delay

// Translucent Clinical Glassmorphism palette (keeps patient visible through the HUD)
private val GlassHudSurface = Color(0xA80F172A)
private val GlassHudBorder = Color(0x4DE0F2FE)
private val GlassInnerPill = Color(0x22FFFFFF)
private val GlassInnerBorder = Color(0x33E0F2FE)
private val ClinicalSky = Color(0xFF38BDF8)
private val ClinicalPrimary = Color(0xFF0284C7)
private val ClinicalTeal = Color(0xFF0369A1)
private val ClinicalCyan = Color(0xFF009CD8)
private val ClinicalDanger = Color(0xFFEF4444)

/**
 * Senior Clinical Guide Panel for the Doctor during a video consultation.
 *
 * Design principles:
 * 1. Translucent Clinical Glassmorphism (`#A80F172A` + luminous `#4DE0F2FE` specular border)
 *    so the patient remains visible behind the guide.
 * 2. Step-by-Step Progressive Pacing: starts compact with Patient + Chief Complaint + Quick Facts
 *    during the initial greeting, then reveals 1 priority question at a time (`1 de N`).
 *    Tapping a question (`✓`) marks it answered and smoothly advances to the next one.
 * 3. Pinned 1-Tap Clinical Action Bar (`+ Receta · + Certificado/Atestado · Dictar Nota`)
 *    always accessible with zero scrolling.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DoctorClinicalGuidePanel(
    guidance: CallClinicalGuidance,
    onOpenFicha: () -> Unit,
    modifier: Modifier = Modifier,
    patientName: String = "",
    patientDetail: String = "",
    patientQuickFacts: List<String> = emptyList(),
    countryCode: String? = null,
    onEmitPrescription: (() -> Unit)? = null,
    onEmitCertificate: (() -> Unit)? = null,
    onOpenNotes: (() -> Unit)? = null,
) {
    val questions = remember(guidance.suggestedQuestions) {
        guidance.suggestedQuestions.take(5)
    }
    var checkedQuestions by remember(questions) { mutableStateOf(setOf<Int>()) }
    var manualQuestionIdx by remember(questions) { mutableIntStateOf(0) }
    var isCollapsed by remember { mutableStateOf(false) }
    var revealQuestionStep by remember { mutableStateOf(false) }

    // Progressive pacing: wait 2.2s after mount (greeting phase) before sliding in the first question
    LaunchedEffect(questions.size) {
        if (questions.isNotEmpty() && !revealQuestionStep) {
            delay(2_200L)
            revealQuestionStep = true
        }
    }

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

    if (isCollapsed) {
        Surface(
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
            color = GlassHudSurface,
            border = BorderStroke(1.dp, GlassHudBorder),
            shadowElevation = 10.dp,
            modifier = modifier.clickable { isCollapsed = false },
        ) {
            Row(
                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Description,
                    contentDescription = null,
                    tint = ClinicalSky,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = if (patientName.isNotBlank()) "$patientName • $motivo" else motivo,
                    color = Color.White,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (questions.isNotEmpty()) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                        color = GlassInnerPill,
                        border = BorderStroke(1.dp, GlassInnerBorder),
                    ) {
                        Text(
                            text = "${checkedQuestions.size}/${questions.size}",
                            color = ClinicalSky,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                        )
                    }
                }
                Icon(
                    imageVector = Icons.Rounded.KeyboardArrowUp,
                    contentDescription = stringResource(R.string.videocall_guide_expand_cd),
                    tint = Color(0xFFE0F2FE),
                    modifier = Modifier.size(18.dp),
                )
            }
        }
        return
    }

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = GlassHudSurface,
        border = BorderStroke(1.dp, GlassHudBorder),
        shadowElevation = 14.dp,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color(0x2438BDF8),
                            Color.Transparent,
                        ),
                    ),
                )
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            // 1. Single gesture handle pill + Header (tap to open full clinical sheet)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onOpenFicha),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .width(36.dp)
                        .height(4.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Pill))
                        .background(Color(0x66E0F2FE)),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clickable(onClick = onOpenFicha),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = stringResource(R.string.videocall_guide_title),
                            color = ClinicalSky,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.sp,
                        )
                        if (patientName.isNotBlank()) {
                            Text(
                                text = "• $patientName",
                                color = Color(0xFFF1F5F9),
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Text(
                            text = stringResource(R.string.videocall_guide_view_chart),
                            color = ClinicalSky,
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Text(
                        text = motivo,
                        color = Color.White,
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (patientDetail.isNotBlank() && patientDetail != motivo) {
                        Text(
                            text = patientDetail,
                            color = Color(0xFFCBD5E1),
                            fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                // Single clean collapse button (eliminates duplicate up/down arrows)
                IconButton(
                    onClick = { isCollapsed = true },
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(GlassInnerPill),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.KeyboardArrowDown,
                        contentDescription = stringResource(R.string.videocall_guide_collapse_cd),
                        tint = Color(0xFFE0F2FE),
                        modifier = Modifier.size(18.dp),
                    )
                }
            }

            // 2. Patient Quick Facts + Primary Red Flag in a single compact row
            if (patientQuickFacts.isNotEmpty() || primaryRedFlag != null) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                ) {
                    patientQuickFacts.take(4).forEach { fact ->
                        val isAlert = fact.startsWith("Alergia", ignoreCase = true)
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                            color = if (isAlert) Color(0x33EF4444) else GlassInnerPill,
                            border = BorderStroke(
                                1.dp,
                                if (isAlert) Color(0x80EF4444) else GlassInnerBorder,
                            ),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                if (isAlert) {
                                    Icon(
                                        imageVector = Icons.Rounded.Warning,
                                        contentDescription = null,
                                        tint = Color(0xFFFCA5A5),
                                        modifier = Modifier.size(11.dp),
                                    )
                                }
                                Text(
                                    text = fact,
                                    color = if (isAlert) Color(0xFFFECACA) else Color(0xFFE0F2FE),
                                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                    if (primaryRedFlag != null && patientQuickFacts.none { it.contains(primaryRedFlag, ignoreCase = true) }) {
                        Surface(
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxSurface.copy(alpha = 0.18f),
                            border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.BrandCeleste.copy(alpha = 0.45f)),
                        ) {
                            Text(
                                text = primaryRedFlag,
                                color = Color(0xFFE0F2FE),
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.5.dp),
                            )
                        }
                    }
                }
            }

            // 3. Step-by-Step Progressive Single Question Card (1 question at a time)
            AnimatedVisibility(
                visible = revealQuestionStep && questions.isNotEmpty(),
                enter = fadeIn() + slideInVertically { it / 2 },
                exit = fadeOut() + slideOutVertically { it / 2 },
            ) {
                val allCompleted = checkedQuestions.size >= questions.size
                val currentIdx = manualQuestionIdx.coerceIn(0, (questions.size - 1).coerceAtLeast(0))

                if (allCompleted) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        color = Color(0x260D9488),
                        border = BorderStroke(1.dp, Color(0x665EEAD4)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(onClick = onOpenFicha),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = Color(0xFF5EEAD4),
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    text = stringResource(
                                        R.string.videocall_guide_completed,
                                        questions.size,
                                        questions.size,
                                    ),
                                    color = Color(0xFFCCFBF1),
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                text = stringResource(R.string.videocall_guide_reset),
                                color = ClinicalSky,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.clickable {
                                    checkedQuestions = emptySet()
                                    manualQuestionIdx = 0
                                },
                            )
                        }
                    }
                } else {
                    val currentQuestion = questions[currentIdx]
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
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
                                    color = Color(0xFFE0F2FE),
                                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                    fontWeight = FontWeight.Bold,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                                    questions.indices.forEach { idx ->
                                        val isDone = checkedQuestions.contains(idx)
                                        val isCurrent = idx == currentIdx
                                        Box(
                                            modifier = Modifier
                                                .size(if (isCurrent) 7.dp else 5.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    when {
                                                        isDone -> Color(0xFF2DD4BF)
                                                        isCurrent -> ClinicalSky
                                                        else -> Color(0x4DFFFFFF)
                                                    },
                                                ),
                                        )
                                    }
                                }
                            }

                            if (questions.size > 1) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                                ) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                                        contentDescription = stringResource(R.string.videocall_guide_prev_question_cd),
                                        tint = Color(0xFFCBD5E1),
                                        modifier = Modifier
                                            .size(18.dp)
                                            .clip(CircleShape)
                                            .clickable {
                                                manualQuestionIdx = if (currentIdx > 0) currentIdx - 1 else questions.lastIndex
                                            },
                                    )
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                        contentDescription = stringResource(R.string.videocall_guide_next_question_cd),
                                        tint = Color(0xFFCBD5E1),
                                        modifier = Modifier
                                            .size(18.dp)
                                            .clip(CircleShape)
                                            .clickable {
                                                manualQuestionIdx = (currentIdx + 1) % questions.size
                                            },
                                    )
                                }
                            }
                        }

                        AnimatedContent(
                            targetState = currentIdx to currentQuestion,
                            transitionSpec = {
                                (fadeIn() + slideInVertically { it / 3 }) togetherWith
                                    (fadeOut() + slideOutVertically { -it / 3 })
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

            // 4. Pinned 1-Tap Clinical Action Bar (+ Receta · + Certificado/Atestado · Dictar Nota)
            if (onEmitPrescription != null || onEmitCertificate != null || onOpenNotes != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 2.dp),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (onEmitPrescription != null) {
                        FilledTonalButton(
                            onClick = onEmitPrescription,
                            modifier = Modifier
                                .weight(1f)
                                .height(36.dp),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 0.dp),
                            colors = ButtonDefaults.filledTonalButtonColors(
                                containerColor = ClinicalPrimary.copy(alpha = 0.85f),
                                contentColor = Color.White,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Medication,
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = prescriptionLabel,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                            )
                        }
                    }

                    if (onEmitCertificate != null) {
                        OutlinedButton(
                            onClick = onEmitCertificate,
                            modifier = Modifier
                                .weight(1f)
                                .height(36.dp),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 0.dp),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = GlassInnerPill,
                                contentColor = Color.White,
                            ),
                            border = BorderStroke(1.dp, GlassInnerBorder),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = certificateLabel,
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                        }
                    }

                    if (onOpenNotes != null) {
                        OutlinedButton(
                            onClick = onOpenNotes,
                            modifier = Modifier
                                .weight(1f)
                                .height(36.dp),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 0.dp),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = ClinicalTeal.copy(alpha = 0.30f),
                                contentColor = Color(0xFFCCFBF1),
                            ),
                            border = BorderStroke(1.dp, Color(0x662DD4BF)),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Mic,
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = stringResource(R.string.videocall_guide_action_dictate_note),
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                fontWeight = FontWeight.SemiBold,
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
        "critical" -> ClinicalDanger
        "high" -> ClinicalCyan
        else -> ClinicalSky
    }

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = GlassInnerPill,
        border = BorderStroke(1.dp, priorityColor.copy(alpha = 0.55f)),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onAdvance),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Surface(
                shape = CircleShape,
                color = if (isChecked) ClinicalTeal else priorityColor.copy(alpha = 0.22f),
                border = BorderStroke(1.5.dp, if (isChecked) Color(0xFF5EEAD4) else priorityColor),
                modifier = Modifier.size(22.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = stringResource(R.string.videocall_guide_mark_question_cd),
                        tint = if (isChecked) Color(0xFF5EEAD4) else Color.White.copy(alpha = 0.85f),
                        modifier = Modifier.size(14.dp),
                    )
                }
            }

            Text(
                text = question.question,
                color = Color.White,
                fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                fontWeight = FontWeight.Medium,
                lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )

            Text(
                text = stringResource(R.string.videocall_guide_next_action),
                color = ClinicalSky,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}
