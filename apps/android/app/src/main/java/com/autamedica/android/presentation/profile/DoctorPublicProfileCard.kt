package com.autamedica.android.presentation.profile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.DoctorLinkedValidation
import com.autamedica.android.domain.model.DoctorPublicProfile
import com.autamedica.android.domain.model.DoctorSocialNetwork
import com.autamedica.android.domain.model.SocialUrlValidationErrorCode
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCheckbox
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.common.AuSwitch
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Doctor Public Profile card for Android ProfileScreen (Ref #1491).
 * Exposes clean public slug + sharing, reciprocal Vademecum validations,
 * explicit visibility opt-out controls, and editable social links (Facebook, LinkedIn, Instagram)
 * with explicit public consent. Pure white + sky celeste palette (`AutamedicaTokens`).
 */
@Composable
fun DoctorPublicProfileCard(
    uiState: DoctorPublicProfileUiState,
    onRetry: () -> Unit,
    onNavigateToVademecumValidator: (() -> Unit)?,
    onPublicProfileEnabledChanged: (Boolean) -> Unit,
    onAcceptsConsultationsChanged: (Boolean) -> Unit,
    onSocialInputChanged: (DoctorSocialNetwork, String) -> Unit,
    onSocialInputNormalize: (DoctorSocialNetwork) -> Unit,
    onClearSocialInput: (DoctorSocialNetwork) -> Unit,
    onSocialConsentChanged: (Boolean) -> Unit,
    onSave: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    var copiedFeedback by remember { mutableStateOf(false) }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            HeaderRow(uiState = uiState)

            when {
                uiState.isLoading && uiState.profile == null -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        AuSpinner(size = 20.dp, strokeWidth = 2.dp, color = AutamedicaTokens.Colors.SkyAction)
                        Text(
                            text = stringResource(R.string.doctor_public_profile_loading),
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }

                uiState.profile == null -> {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.DangerSurface,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.DangerBorder,
                        ),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Text(
                                text = resolveProfileErrorMessage(
                                    errorCode = uiState.loadErrorCode,
                                    fallback = uiState.loadError ?: stringResource(R.string.doctor_public_profile_load_error),
                                ),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.DangerText,
                                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                            )
                            AuButton(
                                text = stringResource(R.string.doctor_public_profile_retry),
                                onClick = onRetry,
                                variant = AuButtonVariant.SKY_ACTION,
                                leadingIcon = Icons.Rounded.Refresh,
                                shape = AutamedicaTokens.Shapes.Pill,
                            )
                        }
                    }
                }

                else -> {
                    val profile = uiState.profile
                    val canonicalUrl = uiState.canonicalProfileUrl
                    val validationsUrl = uiState.validationsAnchorUrl

                    PublicSlugShareSection(
                        profile = profile,
                        canonicalUrl = canonicalUrl,
                        copiedFeedback = copiedFeedback,
                        onShare = { url ->
                            sharePublicProfileUrl(
                                context = context,
                                subject = context.getString(R.string.doctor_public_profile_share_subject),
                                chooserTitle = context.getString(R.string.doctor_public_profile_share_chooser),
                                shareText = context.getString(R.string.doctor_public_profile_share_text, url),
                            )
                        },
                        onCopy = { url ->
                            copyPublicProfileUrl(
                                context = context,
                                label = context.getString(R.string.doctor_public_profile_slug_label),
                                url = url,
                            )
                            copiedFeedback = true
                        },
                        onOpen = { url ->
                            runCatching { uriHandler.openUri(url) }
                        },
                    )

                    LinkedValidationsSection(
                        profile = profile,
                        validationsUrl = validationsUrl,
                        onNavigateToVademecumValidator = onNavigateToVademecumValidator,
                        onOpenUrl = { url -> runCatching { uriHandler.openUri(url) } },
                    )

                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)

                    VisibilityControlsSection(
                        publicProfileEnabled = uiState.publicProfileEnabledDraft,
                        acceptsConsultations = uiState.acceptsConsultationsDraft,
                        isSaving = uiState.isSaving,
                        onPublicProfileEnabledChanged = { enabled ->
                            copiedFeedback = false
                            onPublicProfileEnabledChanged(enabled)
                        },
                        onAcceptsConsultationsChanged = onAcceptsConsultationsChanged,
                    )

                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)

                    SocialLinksEditorSection(
                        uiState = uiState,
                        onSocialInputChanged = onSocialInputChanged,
                        onSocialInputNormalize = onSocialInputNormalize,
                        onClearSocialInput = onClearSocialInput,
                        onSocialConsentChanged = onSocialConsentChanged,
                    )

                    AnimatedVisibility(visible = uiState.saveError != null || uiState.saveErrorCode != null) {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.DangerSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.DangerBorder,
                            ),
                        ) {
                            Text(
                                text = resolveProfileErrorMessage(
                                    errorCode = uiState.saveErrorCode,
                                    fallback = uiState.saveError
                                        ?: stringResource(R.string.doctor_public_profile_save_error_generic),
                                ),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.DangerText,
                                modifier = Modifier
                                    .padding(AutamedicaTokens.Spacing.Sm)
                                    .semantics { liveRegion = LiveRegionMode.Assertive },
                            )
                        }
                    }

                    AnimatedVisibility(
                        visible = uiState.saveSuccess,
                        enter = fadeIn(),
                        exit = fadeOut(),
                    ) {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.SuccessSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.SuccessBorder,
                            ),
                        ) {
                            Text(
                                text = stringResource(R.string.doctor_public_profile_saved_feedback),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = AutamedicaTokens.Colors.SuccessText,
                                modifier = Modifier
                                    .padding(AutamedicaTokens.Spacing.Sm)
                                    .semantics { liveRegion = LiveRegionMode.Polite },
                            )
                        }
                    }

                    AuButton(
                        text = if (uiState.isSaving) {
                            stringResource(R.string.doctor_public_profile_saving)
                        } else {
                            stringResource(R.string.doctor_public_profile_save_cta)
                        },
                        onClick = onSave,
                        modifier = Modifier.fillMaxWidth(),
                        variant = AuButtonVariant.SKY_ACTION,
                        enabled = uiState.canSave,
                        isLoading = uiState.isSaving,
                        leadingIcon = Icons.Rounded.Check,
                        shape = AutamedicaTokens.Shapes.Pill,
                    )
                }
            }
        }
    }
}

@Composable
private fun HeaderRow(uiState: DoctorPublicProfileUiState) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(AutamedicaTokens.Shapes.Card)
                .background(AutamedicaTokens.Colors.RxSurface),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.Public,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.SkyAction,
                modifier = Modifier.size(22.dp),
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = stringResource(R.string.doctor_public_profile_title),
                style = AutamedicaTokens.Typography.Section,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            Text(
                text = stringResource(R.string.doctor_public_profile_subtitle),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
        }
        if (uiState.profile != null) {
            val (badgeLabel, badgeBg, badgeBorder, badgeText) = when {
                uiState.isPersistedPubliclyVisible -> Quadruple(
                    stringResource(R.string.doctor_public_profile_status_published),
                    AutamedicaTokens.Colors.RxSurface,
                    AutamedicaTokens.Colors.RxBorder,
                    AutamedicaTokens.Colors.RxText,
                )
                uiState.isPersistedOptedOut -> Quadruple(
                    stringResource(R.string.doctor_public_profile_status_opted_out),
                    AutamedicaTokens.Colors.WarningSurface,
                    AutamedicaTokens.Colors.WarningBorder,
                    AutamedicaTokens.Colors.WarningContent,
                )
                else -> Quadruple(
                    stringResource(R.string.doctor_public_profile_status_hidden),
                    AutamedicaTokens.Colors.SurfaceMuted,
                    AutamedicaTokens.Colors.Border,
                    AutamedicaTokens.Colors.TextSecondary,
                )
            }
            Surface(
                modifier = Modifier.wrapContentWidth(),
                shape = AutamedicaTokens.Shapes.Pill,
                color = badgeBg,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, badgeBorder),
            ) {
                Text(
                    text = badgeLabel,
                    style = AutamedicaTokens.Typography.Badge,
                    color = badgeText,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 4.dp),
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PublicSlugShareSection(
    profile: DoctorPublicProfile,
    canonicalUrl: String?,
    copiedFeedback: Boolean,
    onShare: (String) -> Unit,
    onCopy: (String) -> Unit,
    onOpen: (String) -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = if (profile.isPubliclyVisible) {
            AutamedicaTokens.Colors.RxSurface
        } else {
            AutamedicaTokens.Colors.SurfaceSubtle
        },
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (profile.isPubliclyVisible) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Text(
                text = stringResource(R.string.doctor_public_profile_slug_label),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = if (profile.isPubliclyVisible) {
                    AutamedicaTokens.Colors.RxText
                } else {
                    AutamedicaTokens.Colors.TextSecondary
                },
            )

            if (canonicalUrl != null) {
                Text(
                    text = canonicalUrl.removePrefix("https://"),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            } else {
                Text(
                    text = stringResource(R.string.doctor_public_profile_country_missing_notice),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            if (profile.isPubliclyVisible && canonicalUrl != null) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AuButton(
                        text = stringResource(R.string.doctor_public_profile_share_cta),
                        onClick = { onShare(canonicalUrl) },
                        variant = AuButtonVariant.SKY_ACTION,
                        leadingIcon = Icons.Rounded.Share,
                        shape = AutamedicaTokens.Shapes.Pill,
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 10.dp),
                    )
                    OutlinedButton(
                        onClick = { onCopy(canonicalUrl) },
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Surface,
                            contentColor = AutamedicaTokens.Colors.SkyAction,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.ContentCopy,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.doctor_public_profile_copy_cta),
                            style = AutamedicaTokens.Typography.LabelButton,
                            maxLines = 1,
                        )
                    }
                    OutlinedButton(
                        onClick = { onOpen(canonicalUrl) },
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Surface,
                            contentColor = AutamedicaTokens.Colors.SkyAction,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.doctor_public_profile_open_cta),
                            style = AutamedicaTokens.Typography.LabelButton,
                            maxLines = 1,
                        )
                    }
                }
                if (copiedFeedback) {
                    Text(
                        text = stringResource(R.string.doctor_public_profile_copied_feedback),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Medium,
                        color = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            } else {
                Row(
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.VisibilityOff,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = if (profile.publicProfileOptOut) {
                            stringResource(R.string.doctor_public_profile_opt_out_notice)
                        } else {
                            stringResource(R.string.doctor_public_profile_hidden_notice)
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LinkedValidationsSection(
    profile: DoctorPublicProfile,
    validationsUrl: String?,
    onNavigateToVademecumValidator: (() -> Unit)?,
    onOpenUrl: (String) -> Unit,
) {
    val licensesSummary = buildList {
        if (profile.formattedLicenses.isNotEmpty()) {
            add(profile.formattedLicenses.joinToString(" · "))
        } else {
            add(stringResource(R.string.doctor_public_profile_license_pending))
        }
        profile.jurisdictionLabel?.let { add(it) }
    }.joinToString(" · ")

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Verified,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(20.dp),
                )
                Text(
                    text = stringResource(R.string.doctor_public_profile_validations_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            }

            Text(
                text = licensesSummary,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
            )

            Text(
                text = stringResource(
                    R.string.doctor_public_profile_validations_count,
                    profile.vademecumValidationsCount,
                ),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.RxText,
            )

            Text(
                text = stringResource(R.string.doctor_public_profile_validations_reciprocal_hint),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )

            if (profile.linkedValidations.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    profile.linkedValidations.forEach { entry ->
                        LinkedValidationRow(entry = entry, onClick = { onOpenUrl(entry.publicUrl) })
                    }
                }
            }

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                if (onNavigateToVademecumValidator != null) {
                    OutlinedButton(
                        onClick = onNavigateToVademecumValidator,
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.RxBorder,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Surface,
                            contentColor = AutamedicaTokens.Colors.SkyAction,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.doctor_public_profile_validations_open_validator),
                            style = AutamedicaTokens.Typography.LabelButton,
                            maxLines = 1,
                        )
                    }
                }
                if (profile.isPubliclyVisible && profile.vademecumValidationsCount > 0 && validationsUrl != null) {
                    OutlinedButton(
                        onClick = { onOpenUrl(validationsUrl) },
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.RxBorder,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Surface,
                            contentColor = AutamedicaTokens.Colors.SkyAction,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.doctor_public_profile_validations_open_on_profile),
                            style = AutamedicaTokens.Typography.LabelButton,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LinkedValidationRow(
    entry: DoctorLinkedValidation,
    onClick: () -> Unit,
) {
    val verdictLabel = when (entry.verdict) {
        VademecumVerdict.CORRECT -> stringResource(R.string.doctor_public_profile_verdict_correct)
        VademecumVerdict.CORRECT_WITH_NUANCE -> stringResource(R.string.doctor_public_profile_verdict_nuance)
        VademecumVerdict.INCORRECT -> stringResource(R.string.doctor_public_profile_verdict_incorrect)
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
            .clip(AutamedicaTokens.Shapes.Card)
            .clickable(role = Role.Button, onClick = onClick),
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = entry.pairAnchorLabel,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = verdictLabel,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.RxText,
                    maxLines = 1,
                )
            }
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.SkyAction,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

@Composable
private fun VisibilityControlsSection(
    publicProfileEnabled: Boolean,
    acceptsConsultations: Boolean,
    isSaving: Boolean,
    onPublicProfileEnabledChanged: (Boolean) -> Unit,
    onAcceptsConsultationsChanged: (Boolean) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
        Text(
            text = stringResource(R.string.doctor_public_profile_visibility_title),
            style = AutamedicaTokens.Typography.BodyStrong,
            color = AutamedicaTokens.Colors.TextPrimary,
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.doctor_public_profile_publish_label),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = stringResource(R.string.doctor_public_profile_publish_hint),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
            AuSwitch(
                checked = publicProfileEnabled,
                onCheckedChange = onPublicProfileEnabledChanged,
                enabled = !isSaving,
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.doctor_public_profile_consultations_label),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = stringResource(R.string.doctor_public_profile_consultations_hint),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
            AuSwitch(
                checked = acceptsConsultations,
                onCheckedChange = onAcceptsConsultationsChanged,
                enabled = !isSaving,
            )
        }
    }
}

@Composable
private fun SocialLinksEditorSection(
    uiState: DoctorPublicProfileUiState,
    onSocialInputChanged: (DoctorSocialNetwork, String) -> Unit,
    onSocialInputNormalize: (DoctorSocialNetwork) -> Unit,
    onClearSocialInput: (DoctorSocialNetwork) -> Unit,
    onSocialConsentChanged: (Boolean) -> Unit,
) {
    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
        focusedContainerColor = AutamedicaTokens.Colors.Surface,
        unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
        focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
        unfocusedBorderColor = AutamedicaTokens.Colors.Border,
        errorBorderColor = AutamedicaTokens.Colors.Danger,
        focusedLabelColor = AutamedicaTokens.Colors.SkyAction,
        unfocusedLabelColor = AutamedicaTokens.Colors.TextMuted,
        cursorColor = AutamedicaTokens.Colors.SkyAction,
    )

    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
        Text(
            text = stringResource(R.string.doctor_public_profile_social_title),
            style = AutamedicaTokens.Typography.BodyStrong,
            color = AutamedicaTokens.Colors.TextPrimary,
        )
        Text(
            text = stringResource(R.string.doctor_public_profile_social_hint),
            style = AutamedicaTokens.Typography.Caption,
            color = AutamedicaTokens.Colors.TextMuted,
        )

        DoctorSocialNetwork.entries.forEach { network ->
            val label = when (network) {
                DoctorSocialNetwork.FACEBOOK -> stringResource(R.string.doctor_public_profile_social_facebook_label)
                DoctorSocialNetwork.LINKEDIN -> stringResource(R.string.doctor_public_profile_social_linkedin_label)
                DoctorSocialNetwork.INSTAGRAM -> stringResource(R.string.doctor_public_profile_social_instagram_label)
            }
            val placeholder = when (network) {
                DoctorSocialNetwork.FACEBOOK -> stringResource(R.string.doctor_public_profile_social_facebook_placeholder)
                DoctorSocialNetwork.LINKEDIN -> stringResource(R.string.doctor_public_profile_social_linkedin_placeholder)
                DoctorSocialNetwork.INSTAGRAM -> stringResource(R.string.doctor_public_profile_social_instagram_placeholder)
            }
            val value = uiState.socialInput(network)
            val errorCode = uiState.socialFieldErrors[network]
            var hadFocus by remember(network) { mutableStateOf(false) }

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                OutlinedTextField(
                    value = value,
                    onValueChange = { onSocialInputChanged(network, it) },
                    label = { Text(label) },
                    placeholder = {
                        Text(
                            text = placeholder,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    },
                    singleLine = true,
                    enabled = !uiState.isSaving,
                    isError = errorCode != null,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                    trailingIcon = if (value.isNotEmpty()) {
                        {
                            IconButton(
                                onClick = { onClearSocialInput(network) },
                                enabled = !uiState.isSaving,
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Close,
                                    contentDescription = stringResource(
                                        R.string.doctor_public_profile_social_clear_cd,
                                        label,
                                    ),
                                    tint = AutamedicaTokens.Colors.TextMuted,
                                )
                            }
                        }
                    } else {
                        null
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .onFocusChanged { focusState ->
                            if (focusState.isFocused) {
                                hadFocus = true
                            } else if (hadFocus) {
                                hadFocus = false
                                onSocialInputNormalize(network)
                            }
                        },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = fieldColors,
                )

                if (errorCode != null) {
                    Text(
                        text = socialValidationErrorMessage(label, errorCode),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = AutamedicaTokens.Shapes.Card,
            color = AutamedicaTokens.Colors.RxSurface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(
                        enabled = !uiState.isSaving,
                        role = Role.Checkbox,
                        onClick = { onSocialConsentChanged(!uiState.socialLinksPublicConsentDraft) },
                    )
                    .padding(AutamedicaTokens.Spacing.Xs),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                AuCheckbox(
                    checked = uiState.socialLinksPublicConsentDraft,
                    onCheckedChange = null,
                    enabled = !uiState.isSaving,
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_public_profile_social_consent_label),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = stringResource(R.string.doctor_public_profile_social_consent_hint),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }
        }
    }
}

@Composable
private fun socialValidationErrorMessage(
    networkLabel: String,
    code: SocialUrlValidationErrorCode,
): String = when (code) {
    SocialUrlValidationErrorCode.HTTPS_REQUIRED ->
        stringResource(R.string.doctor_public_profile_social_err_https, networkLabel)
    SocialUrlValidationErrorCode.DOMAIN_MISMATCH ->
        stringResource(R.string.doctor_public_profile_social_err_domain, networkLabel)
    SocialUrlValidationErrorCode.INVALID_PROFILE_PATH ->
        stringResource(R.string.doctor_public_profile_social_err_path, networkLabel)
    SocialUrlValidationErrorCode.URL_TOO_LONG ->
        stringResource(R.string.doctor_public_profile_social_err_length, networkLabel)
    SocialUrlValidationErrorCode.INVALID_URL_FORMAT ->
        stringResource(R.string.doctor_public_profile_social_err_format, networkLabel)
}

@Composable
private fun resolveProfileErrorMessage(
    errorCode: String?,
    fallback: String,
): String = when (errorCode) {
    "public_profile_schema_pending",
    "social_links_persistence_unavailable",
    -> stringResource(R.string.doctor_public_profile_schema_pending_error)
    else -> fallback
}

private fun sharePublicProfileUrl(
    context: Context,
    subject: String,
    chooserTitle: String,
    shareText: String,
) {
    val sendIntent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, subject)
        putExtra(Intent.EXTRA_TEXT, shareText)
    }
    val chooser = Intent.createChooser(sendIntent, chooserTitle).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { context.startActivity(chooser) }
}

private fun copyPublicProfileUrl(
    context: Context,
    label: String,
    url: String,
) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, url))
}

private data class Quadruple<A, B, C, D>(
    val first: A,
    val second: B,
    val third: C,
    val fourth: D,
)
