package com.autamedica.android.presentation.doctors.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorActivationChecklist
import com.autamedica.android.domain.model.DoctorActivationGap
import com.autamedica.android.domain.model.DoctorActivationStep
import com.autamedica.android.domain.model.DoctorActivationStepId
import com.autamedica.android.domain.model.DoctorActivationStepStatus
import com.autamedica.android.domain.model.isValidDoctorWhatsAppPhone
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens

const val DOCTOR_SIGNATURE_SECTION_VISUAL_ASSETS = "VISUAL_ASSETS"

/**
 * Live 3-step post-registration activation checklist for doctors:
 * 1. WhatsApp phone
 * 2. Signature & stamp (phone camera photo, gallery, or draw)
 * 3. REFEPS (AR, autocompleted from SSS when available) / CRM + CPF (BR)
 *
 * Clearly separates what is missing to attend patients vs issue prescriptions,
 * styled in pure white + sky celeste ([AutamedicaTokens.Colors]).
 */
@Composable
fun DoctorActivationChecklistCard(
    checklist: DoctorActivationChecklist,
    onEditWhatsAppPhone: () -> Unit,
    onOpenSignatureAndStamp: () -> Unit,
    onOpenRefepsOrCredentials: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val progress = if (checklist.totalCount > 0) {
        checklist.completedCount.toFloat() / checklist.totalCount.toFloat()
    } else {
        0f
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (checklist.isComplete) AutamedicaTokens.Sizing.BorderHairline else AutamedicaTokens.Sizing.BorderInteractive,
            color = if (checklist.isComplete) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.RxBorder,
        ),
        shadowElevation = AutamedicaTokens.Elevation.Subtle,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = stringResource(R.string.doctor_activation_checklist_title),
                        style = AutamedicaTokens.Typography.Section,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        text = stringResource(
                            if (checklist.isComplete) R.string.doctor_activation_checklist_subtitle_done
                            else R.string.doctor_activation_checklist_subtitle,
                        ),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = if (checklist.isComplete) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.RxSurface,
                    modifier = Modifier
                        .wrapContentWidth(unbounded = false)
                        .semantics { liveRegion = LiveRegionMode.Polite },
                ) {
                    Text(
                        text = stringResource(
                            R.string.doctor_activation_progress_ratio,
                            checklist.completedCount,
                            checklist.totalCount,
                        ),
                        style = AutamedicaTokens.Typography.Badge,
                        fontWeight = FontWeight.Bold,
                        color = if (checklist.isComplete) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.RxText,
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.padding(
                            horizontal = AutamedicaTokens.Spacing.Sm,
                            vertical = AutamedicaTokens.Spacing.Xxs,
                        ),
                    )
                }
            }

            LinearProgressIndicator(
                progress = { progress.coerceIn(0f, 1f) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(AutamedicaTokens.Shapes.Pill),
                color = if (checklist.isComplete) AutamedicaTokens.Colors.CertificateVivid else AutamedicaTokens.Colors.BrandCeleste,
                trackColor = AutamedicaTokens.Colors.RxSurface,
            )

            // Live clinical capability summary: what is missing to attend vs prescribe
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                CapabilityReadinessTile(
                    title = stringResource(R.string.doctor_activation_capability_attend),
                    ready = checklist.canAttend,
                    readyLabel = stringResource(R.string.doctor_activation_capability_ready),
                    missingDetail = formatActivationGapSummary(
                        gaps = checklist.missingToAttend,
                        isBrazil = checklist.isBrazil,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
                CapabilityReadinessTile(
                    title = stringResource(R.string.doctor_activation_capability_prescribe),
                    ready = checklist.canPrescribe,
                    readyLabel = stringResource(R.string.doctor_activation_capability_ready),
                    missingDetail = formatActivationGapSummary(
                        gaps = checklist.missingToPrescribe,
                        isBrazil = checklist.isBrazil,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }

            Column(modifier = Modifier.fillMaxWidth()) {
                checklist.steps.forEach { step ->
                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                    ActivationStepRow(
                        step = step,
                        isBrazil = checklist.isBrazil,
                        onClick = when (step.id) {
                            DoctorActivationStepId.WHATSAPP_PHONE -> onEditWhatsAppPhone
                            DoctorActivationStepId.SIGNATURE_AND_STAMP -> onOpenSignatureAndStamp
                            DoctorActivationStepId.REFEPS_CREDENTIAL -> onOpenRefepsOrCredentials
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun CapabilityReadinessTile(
    title: String,
    ready: Boolean,
    readyLabel: String,
    missingDetail: String,
    modifier: Modifier = Modifier,
) {
    val bgColor = if (ready) AutamedicaTokens.Colors.CertificateTint else AutamedicaTokens.Colors.SurfaceSubtle
    val borderColor = if (ready) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.Border
    val iconTint = if (ready) AutamedicaTokens.Colors.CertificateVivid else AutamedicaTokens.Colors.SkyAction
    val detailColor = if (ready) AutamedicaTokens.Colors.CertificateText else AutamedicaTokens.Colors.TextSecondary

    Surface(
        modifier = modifier,
        shape = AutamedicaTokens.Shapes.Card,
        color = bgColor,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Icon(
                    imageVector = if (ready) Icons.Rounded.CheckCircle else Icons.Rounded.Schedule,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                text = if (ready) readyLabel else missingDetail,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = if (ready) FontWeight.SemiBold else FontWeight.Normal,
                color = detailColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun ActivationStepRow(
    step: DoctorActivationStep,
    isBrazil: Boolean,
    onClick: () -> Unit,
) {
    val icon: ImageVector = when (step.id) {
        DoctorActivationStepId.WHATSAPP_PHONE -> Icons.Rounded.Phone
        DoctorActivationStepId.SIGNATURE_AND_STAMP -> Icons.Outlined.CameraAlt
        DoctorActivationStepId.REFEPS_CREDENTIAL -> Icons.Rounded.VerifiedUser
    }

    val title = when (step.id) {
        DoctorActivationStepId.WHATSAPP_PHONE -> stringResource(R.string.doctor_activation_step_phone_title)
        DoctorActivationStepId.SIGNATURE_AND_STAMP -> stringResource(R.string.doctor_activation_step_signature_stamp_title)
        DoctorActivationStepId.REFEPS_CREDENTIAL -> stringResource(
            if (isBrazil) R.string.doctor_activation_step_crm_cpf_title
            else R.string.doctor_activation_step_refeps_title,
        )
    }

    val subtitle = when (step.id) {
        DoctorActivationStepId.WHATSAPP_PHONE -> step.currentValuePreview
            ?: stringResource(R.string.doctor_activation_step_phone_pending)

        DoctorActivationStepId.SIGNATURE_AND_STAMP -> when {
            step.hasSignature && step.hasStamp -> stringResource(R.string.doctor_activation_step_signature_stamp_done)
            step.hasSignature -> stringResource(R.string.doctor_activation_step_missing_stamp)
            step.hasStamp -> stringResource(R.string.doctor_activation_step_missing_signature)
            else -> stringResource(R.string.doctor_activation_step_signature_stamp_pending)
        }

        DoctorActivationStepId.REFEPS_CREDENTIAL -> when {
            isBrazil && step.isCompleted -> step.currentValuePreview
                ?: stringResource(R.string.doctor_activation_step_crm_cpf_done)
            isBrazil -> stringResource(R.string.doctor_activation_step_crm_cpf_pending)
            step.isCompleted -> stringResource(
                R.string.doctor_activation_step_refeps_done,
                step.currentValuePreview.orEmpty(),
            )
            step.sssAutocompleteAvailable -> stringResource(R.string.doctor_activation_step_refeps_sss_ready)
            else -> stringResource(R.string.doctor_activation_step_refeps_pending)
        }
    }

    val statusLabel = when (step.status) {
        DoctorActivationStepStatus.COMPLETED -> stringResource(R.string.doctor_activation_status_done)
        DoctorActivationStepStatus.IN_PROGRESS -> stringResource(R.string.doctor_activation_status_partial)
        DoctorActivationStepStatus.PENDING -> stringResource(R.string.doctor_activation_status_pending)
    }

    val statusBg = when (step.status) {
        DoctorActivationStepStatus.COMPLETED -> AutamedicaTokens.Colors.CertificateTint
        DoctorActivationStepStatus.IN_PROGRESS -> AutamedicaTokens.Colors.RxSurface
        DoctorActivationStepStatus.PENDING -> AutamedicaTokens.Colors.SurfaceMuted
    }
    val statusFg = when (step.status) {
        DoctorActivationStepStatus.COMPLETED -> AutamedicaTokens.Colors.CertificateText
        DoctorActivationStepStatus.IN_PROGRESS -> AutamedicaTokens.Colors.RxText
        DoctorActivationStepStatus.PENDING -> AutamedicaTokens.Colors.TextMuted
    }

    val badgeBg = when (step.status) {
        DoctorActivationStepStatus.COMPLETED -> AutamedicaTokens.Colors.CertificateVivid
        DoctorActivationStepStatus.IN_PROGRESS -> AutamedicaTokens.Colors.BrandCeleste
        DoctorActivationStepStatus.PENDING -> AutamedicaTokens.Colors.RxSurface
    }
    val badgeFg = when (step.status) {
        DoctorActivationStepStatus.COMPLETED -> Color.White
        DoctorActivationStepStatus.IN_PROGRESS -> Color.White
        DoctorActivationStepStatus.PENDING -> AutamedicaTokens.Colors.SkyAction
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 64.dp)
            .padding(vertical = AutamedicaTokens.Spacing.Xs),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(AutamedicaTokens.Shapes.Card)
                .background(badgeBg),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = if (step.isCompleted) Icons.Rounded.CheckCircle else icon,
                contentDescription = null,
                tint = badgeFg,
                modifier = Modifier.size(20.dp),
            )
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                if (!isBrazil && step.id == DoctorActivationStepId.REFEPS_CREDENTIAL && step.sssAutocompleteAvailable) {
                    Icon(
                        imageVector = Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.SkyAction,
                        modifier = Modifier.size(14.dp),
                    )
                }
                Text(
                    text = subtitle,
                    style = AutamedicaTokens.Typography.Caption,
                    color = if (step.sssAutocompleteAvailable && !step.isCompleted) {
                        AutamedicaTokens.Colors.RxText
                    } else {
                        AutamedicaTokens.Colors.TextSecondary
                    },
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Surface(
            shape = AutamedicaTokens.Shapes.Pill,
            color = statusBg,
            modifier = Modifier.wrapContentWidth(unbounded = false),
        ) {
            Text(
                text = statusLabel,
                style = AutamedicaTokens.Typography.Badge,
                fontWeight = FontWeight.SemiBold,
                color = statusFg,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier.padding(
                    horizontal = AutamedicaTokens.Spacing.Xs,
                    vertical = 3.dp,
                ),
            )
        }

        Icon(
            imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
            contentDescription = null,
            tint = AutamedicaTokens.Colors.TextMuted,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun formatActivationGapSummary(
    gaps: List<DoctorActivationGap>,
    isBrazil: Boolean,
): String {
    if (gaps.isEmpty()) return stringResource(R.string.doctor_activation_capability_pending)
    val labels = gaps.map { gap ->
        when (gap) {
            DoctorActivationGap.WHATSAPP_PHONE -> stringResource(R.string.doctor_activation_gap_phone)
            DoctorActivationGap.LICENSE -> stringResource(
                if (isBrazil) R.string.doctor_activation_gap_crm else R.string.doctor_activation_gap_license,
            )
            DoctorActivationGap.SPECIALTY -> stringResource(R.string.doctor_activation_gap_specialty)
            DoctorActivationGap.IDENTITY -> stringResource(R.string.doctor_activation_gap_identity)
            DoctorActivationGap.DEGREE -> stringResource(R.string.doctor_activation_gap_degree)
            DoctorActivationGap.SIGNATURE -> stringResource(R.string.doctor_activation_gap_signature)
            DoctorActivationGap.STAMP -> stringResource(R.string.doctor_activation_gap_stamp)
            DoctorActivationGap.REFEPS -> stringResource(R.string.doctor_activation_gap_refeps)
            DoctorActivationGap.ADDRESS -> stringResource(R.string.doctor_activation_gap_address)
            DoctorActivationGap.CPF -> stringResource(R.string.doctor_activation_gap_cpf)
            DoctorActivationGap.ADMIN_REVIEW -> stringResource(R.string.doctor_activation_gap_admin_review)
            DoctorActivationGap.IRREGULAR_REVIEW -> stringResource(R.string.doctor_activation_gap_irregular)
        }
    }
    return stringResource(R.string.doctor_activation_missing_prefix, labels.joinToString(", "))
}

/**
 * Lightweight inline dialog so the doctor can save their WhatsApp phone
 * directly from the 3-step checklist without losing context.
 */
@Composable
fun DoctorWhatsAppPhoneDialog(
    initialPhone: String,
    isSaving: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
    var phoneInput by remember(initialPhone) { mutableStateOf(initialPhone) }
    val isValid = isValidDoctorWhatsAppPhone(phoneInput)

    AuDialog(
        onDismissRequest = { if (!isSaving) onDismiss() },
        containerColor = AutamedicaTokens.Colors.Surface,
        title = {
            Text(
                text = stringResource(R.string.doctor_activation_phone_dialog_title),
                style = AutamedicaTokens.Typography.Section,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                Text(
                    text = stringResource(R.string.doctor_activation_phone_dialog_subtitle),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                OutlinedTextField(
                    value = phoneInput,
                    onValueChange = { next ->
                        phoneInput = next.filter { it.isDigit() || it in "+- ()" }.take(22)
                    },
                    label = { Text(stringResource(R.string.doctor_activation_phone_input_label)) },
                    placeholder = { Text(stringResource(R.string.doctor_activation_phone_input_placeholder)) },
                    singleLine = true,
                    enabled = !isSaving,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderInteractive,
                        focusedLabelColor = AutamedicaTokens.Colors.SkyAction,
                        unfocusedLabelColor = AutamedicaTokens.Colors.TextMuted,
                        focusedContainerColor = AutamedicaTokens.Colors.Surface,
                        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (!errorMessage.isNullOrBlank()) {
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
                onClick = { onSave(phoneInput) },
                enabled = isValid && !isSaving,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.SkyAction,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                if (isSaving) {
                    AuSpinner(
                        size = 16.dp,
                        strokeWidth = 2.dp,
                        color = AutamedicaTokens.Colors.OnSkyAction,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                }
                Text(
                    text = stringResource(R.string.doctor_activation_phone_save_cta),
                    fontWeight = FontWeight.SemiBold,
                )
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isSaving,
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
            ) {
                Text(
                    text = stringResource(R.string.common_cancel),
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        },
    )
}
