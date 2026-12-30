package com.autamedica.android.presentation.videocall.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.COMMON_DOSAGE_PRESETS
import com.autamedica.android.domain.model.COMMON_DURATION_PRESETS
import com.autamedica.android.domain.model.COMMON_FREQUENCY_PRESETS
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.InCallDocumentPolicy
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.presentation.common.AuCheckbox
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.doctors.prescriptions.formatArPvpReference
import com.autamedica.android.presentation.doctors.prescriptions.searchDrugMatches
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.videocall.InCallCertificateDraft
import com.autamedica.android.presentation.videocall.InCallOrderDraft
import com.autamedica.android.presentation.videocall.InCallPrescriptionDraft
import com.autamedica.android.presentation.videocall.InCallPrescriptionDraftItem
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

enum class InCallClinicalMode {
    PRESCRIPTION,
    CERTIFICATE,
    ORDERS,
}

/**
 * Frosted-glass in-call Prescription overlay (Celeste semantic identity).
 * Floats over the lower portion of the full-bleed patient video so the patient remains visible
 * throughout drug selection, dosing, adding/removing medications, signature verification, and issuance.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun InCallPrescriptionGlassPanel(
    draft: InCallPrescriptionDraft,
    patientName: String,
    countryCode: String?,
    patientCareCountryCode: String?,
    canIssueDocuments: Boolean,
    canIssuePrescription: Boolean,
    patientLinked: Boolean,
    memedEncounterAvailable: Boolean,
    isSubmitting: Boolean,
    isVerifyingMemedPrescription: Boolean,
    memedLaunchError: String?,
    memedLaunchNotice: String?,
    onOpenMemed: (() -> Unit)?,
    onUpdateDraft: ((InCallPrescriptionDraft) -> InCallPrescriptionDraft) -> Unit,
    onUpdateItem: (Int, (InCallPrescriptionDraftItem) -> InCallPrescriptionDraftItem) -> Unit,
    onAddItem: () -> Unit,
    onRemoveItem: (Int) -> Unit,
    onResetDraft: () -> Unit,
    onSubmitPrescription: () -> Unit,
    onDismiss: () -> Unit,
    allergyAlerts: List<String> = emptyList(),
    modifier: Modifier = Modifier,
    onSearchArPresentations: (Int, String) -> Unit = { _, _ -> },
    onSelectArPresentation: (Int, ArPresentationOption) -> Unit = { _, _ -> },
) {
    val medicationFocusRequester = remember { FocusRequester() }
    val diagnosisFocusRequester = remember { FocusRequester() }
    val successFocusRequester = remember { FocusRequester() }
    val eligible = canIssueDocuments && canIssuePrescription
    val countriesMatch = InCallDocumentPolicy.countriesMatchForDocumentIssuance(countryCode, patientCareCountryCode)
    val isBrazil = countryCode == "BR"
    val isArgentina = countryCode == "AR"
    val accent = AutamedicaTokens.Colors.SkyAction

    LaunchedEffect(draft.lastIssuedCuir) {
        if (draft.lastIssuedCuir != null) {
            runCatching { successFocusRequester.requestFocus() }
        }
    }

    FrostedDocumentPanelShell(
        icon = Icons.Outlined.Medication,
        accentColor = accent,
        title = stringResource(R.string.videocall_in_call_rx_title),
        patientName = patientName,
        showDraftBadge = draft.hasDraftContent && draft.lastIssuedCuir == null,
        isSubmitting = isSubmitting,
        onDismiss = onDismiss,
        modifier = modifier,
    ) {
        ClinicalEligibilityBanners(
            patientLinked = patientLinked,
            eligible = eligible,
            countriesMatch = countriesMatch,
        )

        val cleanedAllergies = remember(allergyAlerts) {
            allergyAlerts.map { it.trim() }.filter { it.isNotBlank() }.distinct()
        }
        if (cleanedAllergies.isNotEmpty() && draft.lastIssuedCuir == null) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { liveRegion = LiveRegionMode.Polite },
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.VideoOverlay.AlertSurface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.VideoOverlay.AlertBorder,
                ),
            ) {
                Row(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Warning,
                        contentDescription = stringResource(R.string.videocall_safety_alert_cd),
                        tint = AutamedicaTokens.VideoOverlay.AlertText,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Text(
                        text = "${stringResource(R.string.videocall_hud_section_allergies)}: ${cleanedAllergies.joinToString(", ")}",
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.VideoOverlay.AlertText,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        if (draft.lastIssuedCuir != null) {
            FrostedDocumentSuccessCard(
                title = stringResource(R.string.in_call_prescription_issued),
                referenceCode = draft.lastIssuedCuir,
                accentColor = accent,
                focusRequester = successFocusRequester,
                onBackToCall = onDismiss,
                onPrepareAnother = onResetDraft,
            )
        } else {
            if (!draft.errorMessage.isNullOrBlank()) {
                FrostedErrorBanner(message = draft.errorMessage)
            }

            if (isBrazil) {
                Text(
                    text = stringResource(R.string.in_call_memed_rx_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                )
                Text(
                    text = stringResource(R.string.in_call_memed_rx_description),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                )
                if (!memedLaunchError.isNullOrBlank()) {
                    FrostedErrorBanner(message = memedLaunchError)
                }
                if (!memedLaunchNotice.isNullOrBlank()) {
                    FrostedNoticeBanner(message = memedLaunchNotice, accentColor = accent)
                }
                Button(
                    onClick = { onOpenMemed?.invoke() },
                    enabled = onOpenMemed != null && !isSubmitting && memedEncounterAvailable && countriesMatch && eligible,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = accent,
                        contentColor = AutamedicaTokens.Colors.OnSkyAction,
                    ),
                ) {
                    if (isSubmitting || isVerifyingMemedPrescription) {
                        AuSpinner(
                            size = 20.dp,
                            color = AutamedicaTokens.Colors.OnSkyAction,
                            strokeWidth = 2.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    }
                    Text(
                        text = if (isSubmitting || isVerifyingMemedPrescription) {
                            stringResource(R.string.in_call_memed_rx_opening)
                        } else {
                            stringResource(R.string.in_call_memed_rx_open_action)
                        },
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                }
            } else {
                draft.items.forEachIndexed { index, item ->
                    val drugMatches = remember(item.medicationName, isArgentina) {
                        if (!isArgentina && item.medicationName.trim().length >= 2) {
                            searchDrugMatches(item.medicationName, limit = 4)
                        } else {
                            emptyList()
                        }
                    }
                    Surface(
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.VideoOverlay.GlassCard,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.VideoOverlay.GlassBorder,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = stringResource(R.string.videocall_in_call_rx_drug_item_label, index + 1),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.BrandCeleste,
                                )
                                if (draft.items.size > 1) {
                                    IconButton(
                                        onClick = { onRemoveItem(index) },
                                        enabled = !isSubmitting,
                                        modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Delete,
                                            contentDescription = stringResource(R.string.videocall_in_call_rx_remove_drug_cd),
                                            tint = AutamedicaTokens.VideoOverlay.AlertText,
                                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                        )
                                    }
                                }
                            }

                            OutlinedTextField(
                                value = item.medicationName,
                                onValueChange = { value ->
                                    onUpdateItem(index) {
                                        it.copy(
                                            medicationName = value,
                                            genericName = value,
                                            commercialName = null,
                                            presentation = null,
                                            laboratory = null,
                                            farmalinkCodProducto = null,
                                            catalogCountry = null,
                                            catalogItemId = null,
                                            catalogVersion = null,
                                            vademecumDrugId = null,
                                            vademecumAdultDosingReference = null,
                                            pvpReferenceArs = null,
                                        )
                                    }
                                    if (isArgentina) {
                                        onSearchArPresentations(index, value)
                                    }
                                },
                                label = { Text(stringResource(R.string.in_call_medication_label)) },
                                placeholder = {
                                    Text(
                                        stringResource(
                                            if (isArgentina) R.string.rx_ar_search_placeholder
                                            else R.string.videocall_in_call_rx_search_hint,
                                        ),
                                    )
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .then(if (index == 0) Modifier.focusRequester(medicationFocusRequester) else Modifier),
                                singleLine = true,
                                enabled = !isSubmitting,
                                colors = frostedTextFieldColors(accent),
                                shape = AutamedicaTokens.Shapes.Card,
                            )

                            if (isArgentina && draft.arSearchTargetIndex == index) {
                                if (draft.isSearchingArPresentations) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    ) {
                                        AuSpinner(
                                            size = 14.dp,
                                            strokeWidth = 2.dp,
                                            color = AutamedicaTokens.Colors.BrandCeleste,
                                        )
                                        Text(
                                            text = stringResource(R.string.rx_comed_searching),
                                            style = AutamedicaTokens.Typography.Caption,
                                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                        )
                                    }
                                } else if (draft.arSearchError) {
                                    Text(
                                        text = stringResource(R.string.rx_ar_search_error),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.VideoOverlay.AlertText,
                                    )
                                } else if (draft.arPresentationResults.isNotEmpty() && item.farmalinkCodProducto == null) {
                                    Column(
                                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        draft.arPresentationResults.take(5).forEach { option ->
                                            val pvpFormatted = remember(option.pvpReferenceArs) {
                                                formatArPvpReference(option.pvpReferenceArs)
                                            }
                                            Surface(
                                                shape = AutamedicaTokens.Shapes.Card,
                                                color = AutamedicaTokens.VideoOverlay.GlassControl,
                                                border = BorderStroke(
                                                    AutamedicaTokens.Sizing.BorderHairline,
                                                    AutamedicaTokens.Colors.BrandCeleste,
                                                ),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                                                    .clickable(enabled = !isSubmitting) {
                                                        onSelectArPresentation(index, option)
                                                    },
                                            ) {
                                                Column(
                                                    modifier = Modifier.padding(
                                                        horizontal = AutamedicaTokens.Spacing.Sm,
                                                        vertical = AutamedicaTokens.Spacing.Xs,
                                                    ),
                                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                                ) {
                                                    Text(
                                                        text = option.displayTitle,
                                                        style = AutamedicaTokens.Typography.Caption,
                                                        fontWeight = FontWeight.Bold,
                                                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    if (option.hasDistinctBrand) {
                                                        Text(
                                                            text = option.principioActivo,
                                                            style = AutamedicaTokens.Typography.Badge,
                                                            color = AutamedicaTokens.Colors.BrandCeleste,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                    }
                                                    Text(
                                                        text = listOfNotNull(
                                                            option.presentacion.takeIf { it.isNotBlank() },
                                                            option.laboratorio?.takeIf { it.isNotBlank() },
                                                        ).joinToString(" · "),
                                                        style = AutamedicaTokens.Typography.Badge,
                                                        color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                                        maxLines = 2,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    if (pvpFormatted != null) {
                                                        Text(
                                                            text = "${stringResource(R.string.rx_ar_pvp_reference_line, pvpFormatted)} · ${stringResource(R.string.rx_ar_pvp_legend)}",
                                                            style = AutamedicaTokens.Typography.Badge,
                                                            color = AutamedicaTokens.Colors.BrandCeleste,
                                                            maxLines = 2,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            if (isArgentina && (!item.presentation.isNullOrBlank() || !item.laboratory.isNullOrBlank())) {
                                val selectedPvp = remember(item.pvpReferenceArs) {
                                    formatArPvpReference(item.pvpReferenceArs)
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = listOfNotNull(
                                            item.genericName.takeIf {
                                                it.isNotBlank() && !it.equals(item.medicationName, ignoreCase = true)
                                            },
                                            item.presentation?.takeIf { it.isNotBlank() },
                                            item.laboratory?.takeIf { it.isNotBlank() },
                                        ).joinToString(" · "),
                                        style = AutamedicaTokens.Typography.Badge,
                                        color = AutamedicaTokens.Colors.BrandCeleste,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    if (selectedPvp != null) {
                                        Text(
                                            text = "${stringResource(R.string.rx_ar_pvp_reference_line, selectedPvp)} · ${stringResource(R.string.rx_ar_pvp_legend)}",
                                            style = AutamedicaTokens.Typography.Badge,
                                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    item.vademecumAdultDosingReference?.takeIf { it.isNotBlank() }?.let { dosingRef ->
                                        Text(
                                            text = stringResource(R.string.rx_flow_vademecum_dosing_source, dosingRef),
                                            style = AutamedicaTokens.Typography.Badge,
                                            color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }

                            if (drugMatches.isNotEmpty() && drugMatches.none { it.option.name.equals(item.medicationName.trim(), ignoreCase = true) }) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    drugMatches.forEach { match ->
                                        val label = if (!match.matchedBrand.isNullOrBlank()) {
                                            "${match.option.name} (${match.matchedBrand})"
                                        } else {
                                            match.option.name
                                        }
                                        Surface(
                                            shape = AutamedicaTokens.Shapes.Pill,
                                            color = AutamedicaTokens.VideoOverlay.GlassControl,
                                            border = BorderStroke(
                                                AutamedicaTokens.Sizing.BorderHairline,
                                                AutamedicaTokens.Colors.BrandCeleste,
                                            ),
                                            modifier = Modifier
                                                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                                                .clickable(enabled = !isSubmitting) {
                                                    val defaultDose = match.option.defaultDosage
                                                    onUpdateItem(index) { current ->
                                                        current.copy(
                                                            medicationName = match.option.name,
                                                            dosage = current.dosage.ifBlank { defaultDose },
                                                        )
                                                    }
                                                },
                                        ) {
                                            Box(
                                                contentAlignment = Alignment.Center,
                                                modifier = Modifier.padding(
                                                    horizontal = AutamedicaTokens.Spacing.Sm,
                                                    vertical = AutamedicaTokens.Spacing.Xs,
                                                ),
                                            ) {
                                                Text(
                                                    text = label,
                                                    style = AutamedicaTokens.Typography.Caption,
                                                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                        }
                                    }
                                }
                            }

                            OutlinedTextField(
                                value = item.dosage,
                                onValueChange = { value ->
                                    onUpdateItem(index) { it.copy(dosage = value) }
                                },
                                label = { Text(stringResource(R.string.in_call_dosage_label)) },
                                placeholder = { Text(stringResource(R.string.in_call_dosage_placeholder)) },
                                modifier = Modifier.fillMaxWidth(),
                                singleLine = true,
                                enabled = !isSubmitting,
                                colors = frostedTextFieldColors(accent),
                                shape = AutamedicaTokens.Shapes.Card,
                            )

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                COMMON_DOSAGE_PRESETS.take(5).forEach { dose ->
                                    val selected = item.dosage.equals(dose, ignoreCase = true)
                                    FrostedChoiceChip(
                                        label = dose,
                                        selected = selected,
                                        accentColor = accent,
                                        enabled = !isSubmitting,
                                        onClick = { onUpdateItem(index) { it.copy(dosage = dose) } },
                                    )
                                }
                            }

                            OutlinedTextField(
                                value = item.frequency,
                                onValueChange = { value ->
                                    onUpdateItem(index) { it.copy(frequency = value) }
                                },
                                label = { Text(stringResource(R.string.videocall_in_call_rx_frequency_label)) },
                                modifier = Modifier.fillMaxWidth(),
                                singleLine = true,
                                enabled = !isSubmitting,
                                colors = frostedTextFieldColors(accent),
                                shape = AutamedicaTokens.Shapes.Card,
                            )

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                COMMON_FREQUENCY_PRESETS.take(3).forEach { freq ->
                                    val selected = item.frequency.equals(freq, ignoreCase = true)
                                    FrostedChoiceChip(
                                        label = freq,
                                        selected = selected,
                                        accentColor = accent,
                                        enabled = !isSubmitting,
                                        onClick = { onUpdateItem(index) { it.copy(frequency = freq) } },
                                    )
                                }
                            }

                            if (isArgentina) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                ) {
                                    listOf(1, 2, 3).forEach { qty ->
                                        FrostedChoiceChip(
                                            label = pluralStringResource(R.plurals.rx_ar_quantity_unit, qty, qty),
                                            selected = item.quantity == qty,
                                            accentColor = accent,
                                            enabled = !isSubmitting,
                                            onClick = { onUpdateItem(index) { it.copy(quantity = qty) } },
                                        )
                                    }
                                }
                            }

                            OutlinedTextField(
                                value = item.duration,
                                onValueChange = { value ->
                                    onUpdateItem(index) { it.copy(duration = value) }
                                },
                                label = { Text(stringResource(R.string.videocall_in_call_rx_duration_label)) },
                                modifier = Modifier.fillMaxWidth(),
                                singleLine = true,
                                enabled = !isSubmitting,
                                colors = frostedTextFieldColors(accent),
                                shape = AutamedicaTokens.Shapes.Card,
                            )

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                COMMON_DURATION_PRESETS.take(4).forEach { dur ->
                                    val selected = item.duration.equals(dur, ignoreCase = true)
                                    FrostedChoiceChip(
                                        label = dur,
                                        selected = selected,
                                        accentColor = accent,
                                        enabled = !isSubmitting,
                                        onClick = { onUpdateItem(index) { it.copy(duration = dur) } },
                                    )
                                }
                            }

                            OutlinedTextField(
                                value = item.instructions,
                                onValueChange = { value ->
                                    onUpdateItem(index) { it.copy(instructions = value) }
                                },
                                label = { Text(stringResource(R.string.in_call_instructions_label)) },
                                placeholder = { Text(stringResource(R.string.in_call_instructions_placeholder)) },
                                modifier = Modifier.fillMaxWidth(),
                                minLines = 2,
                                maxLines = 4,
                                enabled = !isSubmitting,
                                colors = frostedTextFieldColors(accent),
                                shape = AutamedicaTokens.Shapes.Card,
                            )
                        }
                    }
                }

                if (!isArgentina && draft.items.size < 5) {
                    OutlinedButton(
                        onClick = onAddItem,
                        enabled = !isSubmitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .minimumInteractiveComponentSize()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BrandCeleste,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = AutamedicaTokens.VideoOverlay.OnScrim,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.videocall_in_call_rx_add_drug),
                            style = AutamedicaTokens.Typography.LabelButton,
                        )
                    }
                }

                OutlinedTextField(
                    value = draft.diagnosis,
                    onValueChange = { value -> onUpdateDraft { it.copy(diagnosis = value) } },
                    label = { Text(stringResource(R.string.in_call_diagnosis_required)) },
                    placeholder = { Text(stringResource(R.string.in_call_diagnosis_placeholder)) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(diagnosisFocusRequester),
                    singleLine = true,
                    enabled = !isSubmitting,
                    colors = frostedTextFieldColors(accent),
                    shape = AutamedicaTokens.Shapes.Card,
                )

                if (countryCode !in setOf("AR", "BR")) {
                    Text(
                        text = stringResource(R.string.in_call_country_unavailable),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.VideoOverlay.AlertText,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                    )
                }

                val hasValidDrug = draft.items.any { it.medicationName.isNotBlank() }
                Button(
                    onClick = {
                        if (!hasValidDrug) {
                            runCatching { medicationFocusRequester.requestFocus() }
                        } else if (draft.diagnosis.isBlank()) {
                            runCatching { diagnosisFocusRequester.requestFocus() }
                        }
                        onSubmitPrescription()
                    },
                    enabled = !isSubmitting && hasValidDrug && draft.diagnosis.isNotBlank() &&
                        countryCode in setOf("AR", "BR") && patientLinked && countriesMatch && eligible,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = accent,
                        contentColor = AutamedicaTokens.Colors.OnSkyAction,
                    ),
                ) {
                    if (isSubmitting) {
                        AuSpinner(
                            size = 20.dp,
                            color = AutamedicaTokens.Colors.OnSkyAction,
                            strokeWidth = 2.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.in_call_prescription_issuing),
                            style = AutamedicaTokens.Typography.LabelButton,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Outlined.Medication,
                            contentDescription = null,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.in_call_prescription_submit),
                            style = AutamedicaTokens.Typography.LabelButton,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Frosted-glass in-call Certificate / Atestado overlay (Green semantic identity).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun InCallCertificateGlassPanel(
    draft: InCallCertificateDraft,
    patientName: String,
    countryCode: String?,
    patientCareCountryCode: String?,
    canIssueDocuments: Boolean,
    patientLinked: Boolean,
    memedEncounterAvailable: Boolean,
    isSubmitting: Boolean,
    isVerifyingMemedPrescription: Boolean,
    memedLaunchError: String?,
    memedLaunchNotice: String?,
    onOpenMemed: (() -> Unit)?,
    onUpdateDraft: ((InCallCertificateDraft) -> InCallCertificateDraft) -> Unit,
    onResetDraft: () -> Unit,
    onSubmitCertificate: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val certDiagnosisFocusRequester = remember { FocusRequester() }
    val successFocusRequester = remember { FocusRequester() }
    val countriesMatch = InCallDocumentPolicy.countriesMatchForDocumentIssuance(countryCode, patientCareCountryCode)
    val isBrazil = countryCode == "BR"
    val accent = AutamedicaTokens.Colors.Success

    LaunchedEffect(draft.lastIssuedCuir) {
        if (draft.lastIssuedCuir != null) {
            runCatching { successFocusRequester.requestFocus() }
        }
    }

    FrostedDocumentPanelShell(
        icon = Icons.Outlined.Description,
        accentColor = accent,
        title = stringResource(R.string.in_call_tab_certificate),
        patientName = patientName,
        showDraftBadge = draft.hasDraftContent && draft.lastIssuedCuir == null,
        isSubmitting = isSubmitting,
        onDismiss = onDismiss,
        modifier = modifier,
    ) {
        ClinicalEligibilityBanners(
            patientLinked = patientLinked,
            eligible = canIssueDocuments,
            countriesMatch = countriesMatch,
        )

        if (draft.lastIssuedCuir != null) {
            FrostedDocumentSuccessCard(
                title = stringResource(R.string.in_call_certificate_draft_saved),
                referenceCode = draft.lastIssuedCuir,
                accentColor = accent,
                focusRequester = successFocusRequester,
                onBackToCall = onDismiss,
                onPrepareAnother = onResetDraft,
            )
        } else {
            if (!draft.errorMessage.isNullOrBlank()) {
                FrostedErrorBanner(message = draft.errorMessage)
            }

            if (isBrazil) {
                Text(
                    text = stringResource(R.string.in_call_memed_cert_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                )
                Text(
                    text = stringResource(R.string.in_call_memed_cert_description),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                )
                if (!memedLaunchError.isNullOrBlank()) {
                    FrostedErrorBanner(message = memedLaunchError)
                }
                if (!memedLaunchNotice.isNullOrBlank()) {
                    FrostedNoticeBanner(message = memedLaunchNotice, accentColor = accent)
                }
                Button(
                    onClick = { onOpenMemed?.invoke() },
                    enabled = onOpenMemed != null && !isSubmitting && memedEncounterAvailable && countriesMatch && canIssueDocuments,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = accent,
                        contentColor = AutamedicaTokens.Colors.OnSuccess,
                    ),
                ) {
                    if (isSubmitting || isVerifyingMemedPrescription) {
                        AuSpinner(
                            size = 20.dp,
                            color = AutamedicaTokens.Colors.OnSuccess,
                            strokeWidth = 2.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    }
                    Text(
                        text = if (isSubmitting || isVerifyingMemedPrescription) {
                            stringResource(R.string.in_call_memed_cert_opening)
                        } else {
                            stringResource(R.string.in_call_memed_cert_open_action)
                        },
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                }
            } else {
                Text(
                    text = stringResource(R.string.in_call_certificate_type),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                )
                val inCallJurisdiction = resolveRegulatoryJurisdiction(countryCode = countryCode)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    listOf(
                        CertificateType.REPOSO_LABORAL,
                        CertificateType.REPOSO_ESCOLAR,
                        CertificateType.APTITUD_FISICA,
                        CertificateType.CONSTANCIA_ATENCION,
                        CertificateType.TRATAMIENTO,
                    ).forEach { type ->
                        val label = stringResource(
                            when (type) {
                                CertificateType.REPOSO_LABORAL ->
                                    RegulatoryJurisdictionCopy.certificateWorkLeaveLabelRes(inCallJurisdiction)
                                CertificateType.REPOSO_ESCOLAR -> R.string.cert_type_reposo_escolar
                                CertificateType.APTITUD_FISICA -> R.string.cert_type_aptitud_fisica
                                CertificateType.CONSTANCIA_ATENCION -> R.string.cert_type_constancia_atencion
                                CertificateType.TRATAMIENTO -> R.string.cert_type_tratamiento
                                CertificateType.OTRO -> R.string.cert_type_otro
                            },
                        )
                        FrostedRadioChip(
                            label = label,
                            selected = draft.type == type,
                            accentColor = accent,
                            enabled = !isSubmitting,
                            onClick = { onUpdateDraft { it.copy(type = type) } },
                        )
                    }
                }

                Text(
                    text = stringResource(R.string.in_call_rest_days),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    listOf(0, 1, 2, 3, 5, 7, 10, 14).forEach { days ->
                        val label = if (days == 0) {
                            stringResource(R.string.cert_no_rest)
                        } else {
                            stringResource(R.string.cert_rest_days_format, days)
                        }
                        FrostedRadioChip(
                            label = label,
                            selected = draft.daysOfRest == days,
                            accentColor = accent,
                            enabled = !isSubmitting,
                            onClick = { onUpdateDraft { it.copy(daysOfRest = days) } },
                        )
                    }
                }

                if (draft.daysOfRest > 0) {
                    val arToday = remember { LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires")) }
                    val startDateText = remember(arToday) { arToday.format(DateTimeFormatter.ISO_LOCAL_DATE) }
                    val returnDateText = remember(arToday, draft.daysOfRest) {
                        InCallDocumentPolicy.returnDate(arToday, draft.daysOfRest)
                            ?.format(DateTimeFormatter.ISO_LOCAL_DATE)
                    }
                    if (returnDateText != null) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.VideoOverlay.GlassCard,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.VideoOverlay.GlassBorder,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = stringResource(R.string.cert_rest_start_date_label),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    )
                                    Text(
                                        text = startDateText,
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = stringResource(R.string.cert_rest_end_date_label),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    )
                                    Text(
                                        text = returnDateText,
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.SuccessBorder,
                                    )
                                }
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = draft.diagnosis,
                    onValueChange = { value -> onUpdateDraft { it.copy(diagnosis = value) } },
                    label = { Text(stringResource(R.string.in_call_certificate_diagnosis)) },
                    placeholder = { Text(stringResource(R.string.in_call_certificate_diagnosis_placeholder)) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(certDiagnosisFocusRequester),
                    singleLine = true,
                    enabled = !isSubmitting,
                    colors = frostedTextFieldColors(accent),
                    shape = AutamedicaTokens.Shapes.Card,
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                        .clickable(enabled = !isSubmitting) {
                            onUpdateDraft { it.copy(hideDiagnosis = !it.hideDiagnosis) }
                        },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    AuCheckbox(
                        checked = draft.hideDiagnosis,
                        onCheckedChange = { checked -> onUpdateDraft { it.copy(hideDiagnosis = checked) } },
                        enabled = !isSubmitting,
                        checkedColor = accent,
                        checkmarkColor = AutamedicaTokens.Colors.OnSuccess,
                    )
                    Text(
                        text = stringResource(R.string.in_call_hide_diagnosis),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                    )
                }

                Button(
                    onClick = {
                        if (draft.daysOfRest > 0 && draft.diagnosis.isBlank()) {
                            runCatching { certDiagnosisFocusRequester.requestFocus() }
                        }
                        onSubmitCertificate()
                    },
                    enabled = !isSubmitting && patientLinked && countriesMatch && canIssueDocuments,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = accent,
                        contentColor = AutamedicaTokens.Colors.OnSuccess,
                    ),
                ) {
                    if (isSubmitting) {
                        AuSpinner(
                            size = 20.dp,
                            color = AutamedicaTokens.Colors.OnSuccess,
                            strokeWidth = 2.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.in_call_certificate_saving),
                            style = AutamedicaTokens.Typography.LabelButton,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Outlined.Description,
                            contentDescription = null,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.in_call_certificate_submit),
                            style = AutamedicaTokens.Typography.LabelButton,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Frosted-glass in-call Medical Orders / Exames overlay (Violet semantic identity).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun InCallOrdersGlassPanel(
    draft: InCallOrderDraft,
    patientName: String,
    countryCode: String?,
    patientCareCountryCode: String?,
    canIssueDocuments: Boolean,
    patientLinked: Boolean,
    isSubmitting: Boolean,
    onUpdateDraft: ((InCallOrderDraft) -> InCallOrderDraft) -> Unit,
    onUpdatePractice: (Int, String) -> Unit,
    onAddPractice: () -> Unit,
    onRemovePractice: (Int) -> Unit,
    onResetDraft: () -> Unit,
    onSubmitOrder: () -> Unit,
    onDismiss: () -> Unit,
    onToggleSuggestedPractice: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val diagnosisFocusRequester = remember { FocusRequester() }
    val successFocusRequester = remember { FocusRequester() }
    val countriesMatch = InCallDocumentPolicy.countriesMatchForDocumentIssuance(countryCode, patientCareCountryCode)
    val accent = AutamedicaTokens.Colors.OrdersVivid

    LaunchedEffect(draft.lastIssuedCuir) {
        if (draft.lastIssuedCuir != null) {
            runCatching { successFocusRequester.requestFocus() }
        }
    }

    FrostedDocumentPanelShell(
        icon = Icons.Outlined.Science,
        accentColor = accent,
        title = stringResource(R.string.videocall_in_call_order_title),
        patientName = patientName,
        showDraftBadge = draft.hasDraftContent && draft.lastIssuedCuir == null,
        isSubmitting = isSubmitting,
        onDismiss = onDismiss,
        modifier = modifier,
    ) {
        ClinicalEligibilityBanners(
            patientLinked = patientLinked,
            eligible = canIssueDocuments,
            countriesMatch = countriesMatch,
        )

        if (draft.lastIssuedCuir != null) {
            FrostedDocumentSuccessCard(
                title = stringResource(R.string.videocall_in_call_order_issued),
                referenceCode = draft.lastIssuedCuir,
                accentColor = accent,
                focusRequester = successFocusRequester,
                onBackToCall = onDismiss,
                onPrepareAnother = onResetDraft,
            )
        } else {
            if (!draft.errorMessage.isNullOrBlank()) {
                FrostedErrorBanner(message = draft.errorMessage)
            }

            Text(
                text = stringResource(R.string.videocall_in_call_order_study_type),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                modifier = Modifier.fillMaxWidth(),
            ) {
                StudyType.entries.forEach { studyType ->
                    val label = stringResource(
                        when (studyType) {
                            StudyType.LABORATORY -> R.string.docs_study_type_lab
                            StudyType.IMAGING -> R.string.docs_study_type_imaging
                            StudyType.CARDIOLOGY -> R.string.docs_study_type_cardiology
                            StudyType.OTHER -> R.string.docs_study_type_other
                        },
                    )
                    FrostedRadioChip(
                        label = label,
                        selected = draft.studyType == studyType,
                        accentColor = accent,
                        enabled = !isSubmitting,
                        onClick = { onUpdateDraft { it.copy(studyType = studyType) } },
                    )
                }
            }

            Text(
                text = stringResource(R.string.videocall_in_call_order_practices_label),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
            )

            val orderSuggestions = when (draft.studyType) {
                StudyType.LABORATORY -> stringArrayResource(R.array.order_suggestions_lab)
                StudyType.IMAGING -> stringArrayResource(R.array.order_suggestions_imaging)
                StudyType.CARDIOLOGY -> stringArrayResource(R.array.order_suggestions_cardiology)
                StudyType.OTHER -> stringArrayResource(R.array.order_suggestions_other)
            }
            if (orderSuggestions.isNotEmpty()) {
                Text(
                    text = stringResource(R.string.doctor_create_order_suggestions_title),
                    style = AutamedicaTokens.Typography.Badge,
                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    orderSuggestions.forEach { suggestion ->
                        val isSelected = draft.practices.any { it.trim().equals(suggestion, ignoreCase = true) }
                        FrostedChoiceChip(
                            label = suggestion,
                            selected = isSelected,
                            accentColor = accent,
                            enabled = !isSubmitting,
                            onClick = { onToggleSuggestedPractice(suggestion) },
                        )
                    }
                }
            }

            draft.practices.forEachIndexed { index, practice ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    OutlinedTextField(
                        value = practice,
                        onValueChange = { onUpdatePractice(index, it) },
                        placeholder = { Text(stringResource(R.string.videocall_in_call_order_practice_placeholder)) },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        enabled = !isSubmitting,
                        colors = frostedTextFieldColors(accent),
                        shape = AutamedicaTokens.Shapes.Card,
                    )
                    if (draft.practices.size > 1) {
                        IconButton(
                            onClick = { onRemovePractice(index) },
                            enabled = !isSubmitting,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Delete,
                                contentDescription = stringResource(R.string.videocall_in_call_order_remove_practice_cd),
                                tint = AutamedicaTokens.VideoOverlay.AlertText,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }
                }
            }

            if (draft.practices.size < 8) {
                OutlinedButton(
                    onClick = onAddPractice,
                    enabled = !isSubmitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.OrdersBorder,
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = AutamedicaTokens.VideoOverlay.OnScrim,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.videocall_in_call_order_add_practice),
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                }
            }

            OutlinedTextField(
                value = draft.diagnosis,
                onValueChange = { value -> onUpdateDraft { it.copy(diagnosis = value) } },
                label = { Text(stringResource(R.string.videocall_in_call_order_diagnosis_label)) },
                placeholder = { Text(stringResource(R.string.in_call_diagnosis_placeholder)) },
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(diagnosisFocusRequester),
                singleLine = true,
                enabled = !isSubmitting,
                colors = frostedTextFieldColors(accent),
                shape = AutamedicaTokens.Shapes.Card,
            )

            OutlinedTextField(
                value = draft.notes,
                onValueChange = { value -> onUpdateDraft { it.copy(notes = value) } },
                label = { Text(stringResource(R.string.videocall_in_call_order_notes_label)) },
                modifier = Modifier.fillMaxWidth(),
                minLines = 2,
                maxLines = 3,
                enabled = !isSubmitting,
                colors = frostedTextFieldColors(accent),
                shape = AutamedicaTokens.Shapes.Card,
            )

            val hasPractice = draft.practices.any { it.isNotBlank() }
            Button(
                onClick = {
                    if (draft.diagnosis.isBlank()) {
                        runCatching { diagnosisFocusRequester.requestFocus() }
                    }
                    onSubmitOrder()
                },
                enabled = !isSubmitting && hasPractice && draft.diagnosis.isNotBlank() &&
                    patientLinked && countriesMatch && canIssueDocuments,
                modifier = Modifier
                    .fillMaxWidth()
                    .minimumInteractiveComponentSize()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = accent,
                    contentColor = AutamedicaTokens.Colors.OnSuccess,
                ),
            ) {
                if (isSubmitting) {
                    AuSpinner(
                        size = 20.dp,
                        color = AutamedicaTokens.Colors.OnSuccess,
                        strokeWidth = 2.dp,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.videocall_in_call_order_issuing),
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                } else {
                    Icon(
                        imageVector = Icons.Outlined.Science,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.videocall_in_call_order_submit),
                        style = AutamedicaTokens.Typography.LabelButton,
                    )
                }
            }
        }
    }
}

@Composable
private fun FrostedDocumentPanelShell(
    icon: ImageVector,
    accentColor: Color,
    title: String,
    patientName: String,
    showDraftBadge: Boolean,
    isSubmitting: Boolean,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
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
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Surface(
                    shape = CircleShape,
                    color = accentColor,
                    modifier = Modifier.size(40.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = icon,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.OnSuccess,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                    }
                }
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = title,
                            style = AutamedicaTokens.Typography.Section,
                            color = AutamedicaTokens.VideoOverlay.OnScrim,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (showDraftBadge) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = AutamedicaTokens.VideoOverlay.GlassCard,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    AutamedicaTokens.VideoOverlay.GlassBorder,
                                ),
                            ) {
                                Text(
                                    text = stringResource(R.string.videocall_in_call_rx_draft_active_badge),
                                    style = AutamedicaTokens.Typography.Badge,
                                    color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                                    modifier = Modifier.padding(
                                        horizontal = AutamedicaTokens.Spacing.Xs,
                                        vertical = 2.dp,
                                    ),
                                )
                            }
                        }
                    }
                    Text(
                        text = patientName.ifBlank { stringResource(R.string.in_call_patient_fallback) },
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                IconButton(
                    onClick = onDismiss,
                    enabled = !isSubmitting,
                    modifier = Modifier
                        .size(AutamedicaTokens.Sizing.MinTouchTarget)
                        .clip(CircleShape)
                        .background(AutamedicaTokens.VideoOverlay.GlassControl),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.in_call_close),
                        tint = AutamedicaTokens.VideoOverlay.OnScrim,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                }
            }

            content()
        }
    }
}

@Composable
private fun ClinicalEligibilityBanners(
    patientLinked: Boolean,
    eligible: Boolean,
    countriesMatch: Boolean,
) {
    if (!patientLinked) {
        FrostedErrorBanner(message = stringResource(R.string.in_call_patient_link_required))
    }
    if (!eligible) {
        Surface(
            shape = AutamedicaTokens.Shapes.Card,
            color = AutamedicaTokens.VideoOverlay.GlassCard,
            border = BorderStroke(
                AutamedicaTokens.Sizing.BorderHairline,
                AutamedicaTokens.VideoOverlay.GlassBorderStrong,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .semantics { liveRegion = LiveRegionMode.Assertive },
        ) {
            Row(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Lock,
                    contentDescription = null,
                    tint = AutamedicaTokens.VideoOverlay.OnScrim,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Text(
                    text = healthText(
                        "Completá tu perfil médico para emitir.",
                        "Complete seu perfil médico para emitir.",
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                )
            }
        }
    } else if (patientLinked && !countriesMatch) {
        FrostedErrorBanner(message = stringResource(R.string.in_call_country_mismatch))
    }
}

@Composable
private fun FrostedErrorBanner(message: String) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Assertive },
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.VideoOverlay.AlertSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.VideoOverlay.AlertBorder,
        ),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Outlined.ErrorOutline,
                contentDescription = null,
                tint = AutamedicaTokens.VideoOverlay.AlertText,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Text(
                text = message,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.VideoOverlay.AlertText,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun FrostedNoticeBanner(message: String, accentColor: Color) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Card,
        color = accentColor.copy(alpha = 0.25f),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, accentColor),
    ) {
        Text(
            text = message,
            style = AutamedicaTokens.Typography.Caption,
            color = AutamedicaTokens.VideoOverlay.OnScrim,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
        )
    }
}

@Composable
private fun FrostedDocumentSuccessCard(
    title: String,
    referenceCode: String,
    accentColor: Color,
    focusRequester: FocusRequester,
    onBackToCall: () -> Unit,
    onPrepareAnother: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .focusRequester(focusRequester)
            .focusable()
            .semantics { liveRegion = LiveRegionMode.Polite },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Success.copy(alpha = 0.28f),
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.SuccessBorder,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = Icons.Outlined.CheckCircle,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SuccessBorder,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                )
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.VideoOverlay.OnScrim,
                )
            }
            Text(
                text = stringResource(R.string.in_call_document_reference, referenceCode),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
            )
            Text(
                text = stringResource(R.string.in_call_chat_recorded),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.VideoOverlay.OnScrimMuted,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Button(
                    onClick = onBackToCall,
                    modifier = Modifier
                        .weight(1f)
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = accentColor,
                        contentColor = AutamedicaTokens.Colors.OnSuccess,
                    ),
                ) {
                    Text(
                        text = stringResource(R.string.in_call_back_to_call),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                    )
                }
                OutlinedButton(
                    onClick = onPrepareAnother,
                    modifier = Modifier
                        .weight(1f)
                        .minimumInteractiveComponentSize()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.VideoOverlay.GlassBorderStrong,
                    ),
                ) {
                    Text(
                        text = stringResource(R.string.in_call_prepare_another),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.VideoOverlay.OnScrim,
                    )
                }
            }
        }
    }
}

@Composable
private fun FrostedRadioChip(
    label: String,
    selected: Boolean,
    accentColor: Color,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = if (selected) accentColor else AutamedicaTokens.VideoOverlay.GlassCard,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (selected) AutamedicaTokens.VideoOverlay.GlassBorderStrong else AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        modifier = Modifier
            .minimumInteractiveComponentSize()
            .selectable(
                selected = selected,
                enabled = enabled,
                role = Role.RadioButton,
                onClick = onClick,
            ),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Sm,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            if (selected) {
                Icon(
                    imageVector = Icons.Rounded.Check,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.OnSuccess,
                    modifier = Modifier.size(16.dp),
                )
            }
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
            )
        }
    }
}

@Composable
private fun FrostedChoiceChip(
    label: String,
    selected: Boolean,
    accentColor: Color,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = if (selected) accentColor else AutamedicaTokens.VideoOverlay.GlassControl,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (selected) AutamedicaTokens.VideoOverlay.GlassBorderStrong else AutamedicaTokens.VideoOverlay.GlassBorder,
        ),
        modifier = Modifier
            .minimumInteractiveComponentSize()
            .clickable(enabled = enabled, onClick = onClick),
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.padding(
                horizontal = AutamedicaTokens.Spacing.Sm,
                vertical = AutamedicaTokens.Spacing.Xs,
            ),
        ) {
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Badge,
                color = AutamedicaTokens.VideoOverlay.OnScrim,
            )
        }
    }
}

@Composable
internal fun frostedTextFieldColors(accentColor: Color) = OutlinedTextFieldDefaults.colors(
    focusedTextColor = AutamedicaTokens.VideoOverlay.OnScrim,
    unfocusedTextColor = AutamedicaTokens.VideoOverlay.OnScrim,
    disabledTextColor = AutamedicaTokens.VideoOverlay.OnScrimMuted,
    focusedContainerColor = AutamedicaTokens.VideoOverlay.GlassControl,
    unfocusedContainerColor = AutamedicaTokens.VideoOverlay.GlassControl,
    disabledContainerColor = AutamedicaTokens.VideoOverlay.GlassControl,
    focusedBorderColor = accentColor,
    unfocusedBorderColor = AutamedicaTokens.VideoOverlay.GlassBorder,
    focusedLabelColor = AutamedicaTokens.VideoOverlay.OnScrim,
    unfocusedLabelColor = AutamedicaTokens.VideoOverlay.OnScrimMuted,
    focusedPlaceholderColor = AutamedicaTokens.VideoOverlay.OnScrimSubtle,
    unfocusedPlaceholderColor = AutamedicaTokens.VideoOverlay.OnScrimSubtle,
    cursorColor = accentColor,
)
