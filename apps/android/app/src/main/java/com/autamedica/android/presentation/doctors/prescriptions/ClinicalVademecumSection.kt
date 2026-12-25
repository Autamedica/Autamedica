package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalInteractionStatus
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.hasCompleteClinicalRegimenAssessment
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.theme.AutamedicaTokens

data class ActiveDrugChipUi(
    val id: String,
    val label: String,
    val isPrescriptionItem: Boolean,
    val removable: Boolean,
    val drugId: String? = null,
    val dosage: String? = null,
    val isAlreadyInPrescription: Boolean = false,
    val manualComedIndex: Int? = null,
    val rxItemIndex: Int? = null,
)

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun ClinicalVademecumSection(
    state: ClinicalVademecumUiState,
    onQueryChanged: (String) -> Unit,
    onSearch: () -> Unit,
    onSelectItem: (VademecumCatalogItem) -> Unit,
    onLoadMore: () -> Unit,
    onAddSelected: (VademecumCatalogItem) -> Unit,
    modifier: Modifier = Modifier,
    onClearQuery: () -> Unit = { onQueryChanged("") },
    activeDrugChips: List<ActiveDrugChipUi> = emptyList(),
    onRemoveDrugChip: ((ActiveDrugChipUi) -> Unit)? = null,
    onPromoteHabitualToPrescription: ((ActiveDrugChipUi) -> Unit)? = null,
    onAddToPrescription: ((VademecumCatalogItem) -> Unit)? = null,
    onAddAsComedication: ((VademecumCatalogItem) -> Unit)? = null,
    prescriptionMedicationIds: Set<String> = emptySet(),
    prescriptionMedicationNames: Set<String> = emptySet(),
    selectedNeedsPosology: Boolean = false,
    onFocusPosology: (() -> Unit)? = null,
    searchFocusRequester: FocusRequester? = null,
    searchBringIntoViewRequester: BringIntoViewRequester? = null,
    isSearchError: Boolean = false,
) {
    val focusBringIntoView = rememberBringIntoViewOnFocusModifier()
    val prescriptionChips = activeDrugChips.filter { it.isPrescriptionItem }
    val habitualChips = activeDrugChips.filter { !it.isPrescriptionItem }

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = DrugSelectorPalette.White),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                VividFunctionIconBadge(
                    icon = Icons.Outlined.Medication,
                    containerColor = DrugSelectorPalette.SkyBlue,
                    size = 34.dp,
                    iconSize = 18.dp,
                    cornerRadius = AutamedicaTokens.Radius.Sm,
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.rx_vademecum_title),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = stringResource(R.string.rx_vademecum_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            if (prescriptionChips.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.rx_vademecum_prescription_drugs_title, prescriptionChips.size),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = DrugSelectorPalette.SkyText,
                    )
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        prescriptionChips.forEach { chip ->
                            InputChip(
                                selected = true,
                                onClick = {
                                    if (chip.removable) onRemoveDrugChip?.invoke(chip)
                                },
                                leadingIcon = {
                                    Icon(
                                        imageVector = Icons.Rounded.CheckCircle,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                },
                                label = {
                                    Text(
                                        text = chip.label,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                },
                                trailingIcon = if (chip.removable && onRemoveDrugChip != null) {
                                    {
                                        Icon(
                                            imageVector = Icons.Rounded.Close,
                                            contentDescription = stringResource(R.string.rx_vademecum_remove_cd),
                                            modifier = Modifier.size(14.dp),
                                        )
                                    }
                                } else {
                                    null
                                },
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = InputChipDefaults.inputChipColors(
                                    containerColor = DrugSelectorPalette.SkySurfaceActive,
                                    labelColor = DrugSelectorPalette.SkyText,
                                    selectedContainerColor = DrugSelectorPalette.SkySurfaceActive,
                                    selectedLabelColor = DrugSelectorPalette.SkyText,
                                    selectedLeadingIconColor = DrugSelectorPalette.SkyBlue,
                                    selectedTrailingIconColor = DrugSelectorPalette.SkyBlueDark,
                                ),
                                border = InputChipDefaults.inputChipBorder(
                                    enabled = true,
                                    selected = true,
                                    borderColor = DrugSelectorPalette.SkyBlue,
                                    selectedBorderColor = DrugSelectorPalette.SkyBlue,
                                ),
                            )
                        }
                    }
                }
            }

            if (habitualChips.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = stringResource(R.string.rx_vademecum_habitual_drugs_title, habitualChips.size),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = stringResource(R.string.rx_vademecum_habitual_drugs_hint),
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                        habitualChips.forEachIndexed { idx, chip ->
                            if (idx > 0) {
                                HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = listOfNotNull(
                                            chip.label,
                                            chip.dosage?.takeIf { it.isNotBlank() },
                                        ).joinToString(" · "),
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = stringResource(R.string.rx_vademecum_comed_chip_tag),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                    )
                                }
                                if (chip.isAlreadyInPrescription) {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        color = DrugSelectorPalette.SkySurface,
                                        border = BorderStroke(
                                            AutamedicaTokens.Sizing.BorderHairline,
                                            DrugSelectorPalette.SkyBorder,
                                        ),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(
                                                horizontal = AutamedicaTokens.Spacing.Xs,
                                                vertical = AutamedicaTokens.Spacing.Xxs,
                                            ),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Check,
                                                contentDescription = null,
                                                tint = DrugSelectorPalette.SkyBlue,
                                                modifier = Modifier.size(14.dp),
                                            )
                                            Text(
                                                text = stringResource(R.string.rx_vademecum_in_rx_badge),
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                color = DrugSelectorPalette.SkyText,
                                                maxLines = 1,
                                                softWrap = false,
                                            )
                                        }
                                    }
                                } else if (onPromoteHabitualToPrescription != null) {
                                    OutlinedButton(
                                        onClick = { onPromoteHabitualToPrescription(chip) },
                                        modifier = Modifier.minimumInteractiveComponentSize(),
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        contentPadding = PaddingValues(
                                            horizontal = AutamedicaTokens.Spacing.Sm,
                                            vertical = AutamedicaTokens.Spacing.Xxs,
                                        ),
                                        border = BorderStroke(
                                            AutamedicaTokens.Sizing.BorderHairline,
                                            DrugSelectorPalette.SkyBlue,
                                        ),
                                        colors = ButtonDefaults.outlinedButtonColors(
                                            containerColor = DrugSelectorPalette.SkySurface,
                                            contentColor = DrugSelectorPalette.SkyText,
                                        ),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.Add,
                                            contentDescription = null,
                                            tint = DrugSelectorPalette.SkyBlue,
                                            modifier = Modifier.size(16.dp),
                                        )
                                        Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                        Text(
                                            text = stringResource(R.string.rx_vademecum_promote_to_rx),
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                                if (chip.removable && onRemoveDrugChip != null) {
                                    IconButton(
                                        onClick = { onRemoveDrugChip(chip) },
                                        modifier = Modifier.minimumInteractiveComponentSize(),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.Close,
                                            contentDescription = stringResource(R.string.rx_vademecum_remove_cd),
                                            tint = AutamedicaTokens.Colors.TextSecondary,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            Column(
                modifier = focusBringIntoView.then(
                    if (searchBringIntoViewRequester != null) {
                        Modifier.bringIntoViewRequester(searchBringIntoViewRequester)
                    } else {
                        Modifier
                    },
                ),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    OutlinedTextField(
                        value = state.query,
                        onValueChange = onQueryChanged,
                        modifier = Modifier
                            .weight(1f)
                            .then(
                                if (searchFocusRequester != null) {
                                    Modifier.focusRequester(searchFocusRequester)
                                } else {
                                    Modifier
                                },
                            ),
                        singleLine = true,
                        isError = isSearchError,
                        label = { Text(stringResource(R.string.rx_vademecum_search_label)) },
                        placeholder = { Text(stringResource(R.string.rx_vademecum_search_placeholder)) },
                        supportingText = if (isSearchError) {
                            {
                                Text(
                                    text = stringResource(R.string.doctor_create_rx_med_name_error_supporting),
                                    color = AutamedicaTokens.Colors.DangerVivid,
                                )
                            }
                        } else {
                            null
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Search,
                                contentDescription = null,
                                tint = if (isSearchError) AutamedicaTokens.Colors.DangerVivid else DrugSelectorPalette.SkyBlue,
                                modifier = Modifier.size(20.dp),
                            )
                        },
                        trailingIcon = {
                            when {
                                state.isSearching -> CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    color = DrugSelectorPalette.SkyBlue,
                                    strokeWidth = 2.dp,
                                )
                                state.query.isNotEmpty() -> IconButton(onClick = onClearQuery) {
                                    Icon(
                                        imageVector = Icons.Rounded.Close,
                                        contentDescription = stringResource(R.string.rx_vademecum_clear_cd),
                                        tint = AutamedicaTokens.Colors.TextSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        },
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { onSearch() }),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedContainerColor = DrugSelectorPalette.White,
                            unfocusedContainerColor = DrugSelectorPalette.White,
                            focusedBorderColor = DrugSelectorPalette.SkyBlue,
                            unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                            errorBorderColor = AutamedicaTokens.Colors.DangerVivid,
                            errorLabelColor = AutamedicaTokens.Colors.DangerVivid,
                            focusedLabelColor = DrugSelectorPalette.SkyText,
                            unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                            cursorColor = DrugSelectorPalette.SkyBlue,
                        ),
                    )
                    Button(
                        onClick = onSearch,
                        enabled = state.query.isNotBlank() && !state.isSearching,
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 52.dp),
                        contentPadding = ButtonDefaults.ContentPadding,
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = DrugSelectorPalette.SkyAction,
                            contentColor = DrugSelectorPalette.OnSkyAction,
                            disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                            disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = stringResource(R.string.rx_vademecum_search_cd),
                        )
                    }
                }

                state.correctedQuery?.let { corrected ->
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = DrugSelectorPalette.SkySurface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
                    ) {
                        Text(
                            text = stringResource(R.string.rx_vademecum_typo_hint, corrected),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = DrugSelectorPalette.SkyText,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        )
                    }
                }

                val resolvedBrand = state.resolvedBrandName
                val resolvedGeneric = state.resolvedGenericName
                if (resolvedBrand != null && resolvedGeneric != null) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = DrugSelectorPalette.SkySurface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
                    ) {
                        Text(
                            text = stringResource(
                                R.string.rx_vademecum_brand_resolved_hint,
                                resolvedBrand,
                                resolvedGeneric,
                            ),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = DrugSelectorPalette.SkyText,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                        )
                    }
                }

                state.searchMessage?.let { message ->
                    ClinicalStatusBanner(
                        message = message,
                        severity = ClinicalSeverity.MODERATE,
                        isError = state.sheetStatus == ClinicalSheetStatus.QUERY_ERROR,
                    )
                }

                if (state.searchResults.isNotEmpty()) {
                    Text(
                        text = stringResource(R.string.rx_vademecum_live_suggestions),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = DrugSelectorPalette.White,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column {
                            state.searchResults.forEachIndexed { idx, item ->
                                val isSelected = state.selectedItem?.medicationId == item.medicationId
                                val isInPrescription = item.medicationId in prescriptionMedicationIds ||
                                    prescriptionMedicationNames.any { it.equals(item.displayName, ignoreCase = true) }
                                val subtitle = listOfNotNull(
                                    item.activeIngredients.takeIf { it.isNotEmpty() }?.joinToString(" + "),
                                    item.strengthText,
                                    item.dosageForm,
                                ).joinToString(" · ")

                                if (idx > 0) {
                                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                                }
                                Surface(
                                    color = if (isSelected || isInPrescription) DrugSelectorPalette.SkySurface else DrugSelectorPalette.White,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { onSelectItem(item) },
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = item.displayName,
                                                color = if (isSelected || isInPrescription) DrugSelectorPalette.SkyText else AutamedicaTokens.Colors.TextPrimary,
                                                fontWeight = FontWeight.SemiBold,
                                                style = MaterialTheme.typography.bodyMedium,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            if (subtitle.isNotBlank()) {
                                                Text(
                                                    text = subtitle,
                                                    color = AutamedicaTokens.Colors.TextSecondary,
                                                    style = MaterialTheme.typography.bodySmall,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                            val rowResolvedBrand = state.resolvedBrandName
                                            when {
                                                rowResolvedBrand != null -> Text(
                                                    text = stringResource(
                                                        R.string.rx_vademecum_match_brand,
                                                        rowResolvedBrand,
                                                    ),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    fontWeight = FontWeight.Medium,
                                                    color = AutamedicaTokens.Colors.TextMuted,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.wrapContentWidth(),
                                                )
                                                item.activeIngredients.isNotEmpty() -> Text(
                                                    text = stringResource(R.string.rx_vademecum_match_generic),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    fontWeight = FontWeight.Medium,
                                                    color = DrugSelectorPalette.SkyText,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.wrapContentWidth(),
                                                )
                                            }
                                        }
                                        IconButton(
                                            onClick = { (onAddToPrescription ?: onAddSelected).invoke(item) },
                                            modifier = Modifier.minimumInteractiveComponentSize(),
                                        ) {
                                            Icon(
                                                imageVector = if (isInPrescription) Icons.Rounded.CheckCircle else Icons.Rounded.Add,
                                                contentDescription = stringResource(
                                                    if (isInPrescription) {
                                                        R.string.rx_vademecum_in_rx_badge
                                                    } else {
                                                        R.string.rx_vademecum_add_to_rx_cd
                                                    },
                                                ),
                                                tint = DrugSelectorPalette.SkyBlue,
                                                modifier = Modifier.size(20.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (state.hasMoreResults) {
                    OutlinedButton(
                        onClick = onLoadMore,
                        enabled = !state.isSearching,
                        modifier = Modifier.fillMaxWidth(),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBlue),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = DrugSelectorPalette.SkyText),
                    ) {
                        Text(stringResource(R.string.rx_vademecum_load_more))
                    }
                }
            }

            state.selectedItem?.let { selected ->
                val isSelectedInPrescription = selected.medicationId in prescriptionMedicationIds ||
                    prescriptionMedicationNames.any { it.equals(selected.displayName, ignoreCase = true) }
                val isSelectedInHabituals = habitualChips.any {
                    (it.drugId != null && it.drugId == selected.medicationId) ||
                        it.label.equals(selected.displayName, ignoreCase = true)
                }
                HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                SelectedClinicalDrug(
                    item = selected,
                    sheet = state.clinicalSheet,
                    sheetStatus = state.sheetStatus,
                    isLoadingSheet = state.isLoadingSheet,
                    evaluation = state.evaluation,
                    isEvaluating = state.isEvaluating,
                    evaluationMessage = state.evaluationMessage,
                    patientIdForEvaluation = state.patientIdForEvaluation,
                    isInPrescription = isSelectedInPrescription,
                    needsPosology = selectedNeedsPosology,
                    onAdd = { onAddSelected(selected) },
                    onFocusPosology = onFocusPosology,
                    onAddAsComedication = if (
                        onAddAsComedication != null && !isSelectedInPrescription && !isSelectedInHabituals
                    ) {
                        { onAddAsComedication(selected) }
                    } else {
                        null
                    },
                )
            }
        }
    }
}

@Composable
private fun SelectedClinicalDrug(
    item: VademecumCatalogItem,
    sheet: ClinicalDrugSheet?,
    sheetStatus: ClinicalSheetStatus,
    isLoadingSheet: Boolean,
    evaluation: com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse?,
    isEvaluating: Boolean,
    evaluationMessage: String?,
    patientIdForEvaluation: String?,
    isInPrescription: Boolean,
    needsPosology: Boolean,
    onAdd: () -> Unit,
    onFocusPosology: (() -> Unit)?,
    onAddAsComedication: (() -> Unit)?,
) {
    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
        Text(
            text = item.displayName,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextPrimary,
        )
        val subtitle = listOfNotNull(
            item.activeIngredients.takeIf { it.isNotEmpty() }?.joinToString(" + "),
            item.strengthText,
            item.dosageForm,
        ).joinToString(" · ")
        if (subtitle.isNotBlank()) {
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = AutamedicaTokens.Colors.TextSecondary)
        }

        if (isInPrescription) {
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                color = DrugSelectorPalette.SkySurface,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        tint = DrugSelectorPalette.SkyBlue,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = stringResource(R.string.rx_vademecum_added_to_rx_banner),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = DrugSelectorPalette.SkyText,
                        modifier = Modifier.weight(1f),
                    )
                    if (needsPosology && onFocusPosology != null) {
                        TextButton(
                            onClick = onFocusPosology,
                            modifier = Modifier.minimumInteractiveComponentSize(),
                            contentPadding = PaddingValues(
                                horizontal = AutamedicaTokens.Spacing.Xs,
                                vertical = AutamedicaTokens.Spacing.Xxs,
                            ),
                        ) {
                            Text(
                                text = stringResource(R.string.rx_vademecum_complete_posology),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = DrugSelectorPalette.SkyBlueDark,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }
            }
        } else {
            Button(
                onClick = onAdd,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = DrugSelectorPalette.SkyAction,
                    contentColor = DrugSelectorPalette.OnSkyAction,
                    disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
            ) {
                Text(
                    text = stringResource(R.string.rx_vademecum_use_medication),
                    fontWeight = FontWeight.SemiBold,
                )
            }
            if (onAddAsComedication != null) {
                TextButton(
                    onClick = onAddAsComedication,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize(),
                ) {
                    Text(
                        text = stringResource(R.string.rx_vademecum_add_comed_hint),
                        style = MaterialTheme.typography.labelMedium,
                        color = DrugSelectorPalette.SkyText,
                    )
                }
            }
        }

        if (isLoadingSheet) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    strokeWidth = 2.dp,
                    color = DrugSelectorPalette.SkyBlue,
                )
                Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(stringResource(R.string.rx_vademecum_loading_sheet), style = MaterialTheme.typography.bodySmall)
            }
        } else if (sheetStatus != ClinicalSheetStatus.AVAILABLE || sheet == null) {
            val message = when (sheetStatus) {
                ClinicalSheetStatus.NOT_EVALUATED -> stringResource(R.string.rx_vademecum_sheet_not_evaluated)
                ClinicalSheetStatus.INSUFFICIENT_DATA -> stringResource(R.string.rx_vademecum_sheet_insufficient)
                ClinicalSheetStatus.QUERY_ERROR -> stringResource(R.string.rx_vademecum_sheet_query_error)
                ClinicalSheetStatus.NOT_FOUND -> stringResource(R.string.rx_vademecum_sheet_not_found)
                ClinicalSheetStatus.AVAILABLE -> stringResource(R.string.rx_vademecum_sheet_empty)
            }
            ClinicalStatusBanner(
                message = message,
                severity = ClinicalSeverity.MODERATE,
                isError = true,
            )
        } else {
            ClinicalSheetContent(sheet)
            SafetyAssessmentContent(
                evaluation = evaluation,
                isEvaluating = isEvaluating,
                evaluationMessage = evaluationMessage,
                patientIdForEvaluation = patientIdForEvaluation,
                candidateMedicationId = item.medicationId,
            )
            if (sheet.evidenceTrace?.validationStatus != "APPROVED_FOR_PUBLICATION") {
                ClinicalStatusBanner(
                    message = stringResource(R.string.rx_vademecum_pending_approval),
                    severity = ClinicalSeverity.HIGH,
                    isError = true,
                )
            }
        }
    }
}

@Composable
private fun ClinicalSheetContent(sheet: ClinicalDrugSheet) {
    sheet.populationNote?.takeIf { it.isNotBlank() }?.let {
        Text(it, style = MaterialTheme.typography.bodySmall, color = AutamedicaTokens.Colors.TextSecondary)
    }
    ClinicalListSection(stringResource(R.string.rx_vademecum_indications), sheet.indications)

    sheet.posology?.let { posology ->
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
            ClinicalSectionTitle(stringResource(R.string.rx_vademecum_posology, sheet.populationScope))
            posology.startingDose?.takeIf { it.isNotBlank() }?.let {
                ClinicalLabelValue(stringResource(R.string.rx_vademecum_dose_start), it)
            }
            posology.maintenanceDose?.takeIf { it.isNotBlank() }?.let {
                ClinicalLabelValue(stringResource(R.string.rx_vademecum_dose_maintenance), it)
            }
            posology.maximumDose?.takeIf { it.isNotBlank() }?.let {
                ClinicalLabelValue(stringResource(R.string.rx_vademecum_dose_max), it)
            }
            ClinicalListSection(null, posology.adjustmentsAndNotes)
        }
    }
    ClinicalListSection(stringResource(R.string.rx_vademecum_contraindications), sheet.contraindications, AutamedicaTokens.Colors.DangerVivid)
    ClinicalListSection(stringResource(R.string.rx_vademecum_precautions), sheet.precautions)
}

@Composable
private fun SafetyAssessmentContent(
    evaluation: com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse?,
    isEvaluating: Boolean,
    evaluationMessage: String?,
    patientIdForEvaluation: String?,
    candidateMedicationId: String,
) {
    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
    ClinicalSectionTitle(stringResource(R.string.rx_vademecum_safety_title))
    if (isEvaluating) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = DrugSelectorPalette.SkyBlue,
            )
            Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
            Text(stringResource(R.string.rx_vademecum_evaluating), style = MaterialTheme.typography.bodySmall)
        }
        return
    }

    if (evaluationMessage != null) {
        ClinicalStatusBanner(
            message = evaluationMessage,
            severity = ClinicalSeverity.MODERATE,
            isError = true,
        )
        return
    }

    if (evaluation == null) {
        ClinicalStatusBanner(
            message = stringResource(R.string.rx_vademecum_not_evaluated_null),
            severity = ClinicalSeverity.MODERATE,
            isError = true,
        )
        return
    }

    when (evaluation.evaluationStatus) {
        ClinicalInteractionStatus.INTERACTION_DETECTED -> {
            evaluation.interactions
                .filter { it.status == ClinicalInteractionStatus.INTERACTION_DETECTED }
                .forEach { interaction ->
                    val level = interaction.severity
                    val severityLabel = stringResource(clinicalSeverityLabelRes(level))
                    val riskText = interaction.clinicalRisk
                        ?.takeIf(String::isNotBlank)
                        ?.let { stringResource(R.string.rx_vademecum_risk_prefix, it) }
                    val actionText = interaction.recommendedAction
                        ?.takeIf(String::isNotBlank)
                        ?.let { stringResource(R.string.rx_vademecum_action_prefix, it) }
                    ClinicalStatusBanner(
                        message = listOfNotNull(severityLabel, riskText, actionText).joinToString("\n"),
                        severity = level,
                        isError = level == ClinicalSeverity.HIGH || level == ClinicalSeverity.CONTRAINDICATED,
                    )
                }
            ClinicalStatusBanner(
                message = stringResource(R.string.rx_vademecum_blocked_interaction),
                severity = ClinicalSeverity.HIGH,
                isError = true,
            )
        }
        ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE -> {
            val fullRegimenWasEvaluated = hasCompleteClinicalRegimenAssessment(
                evaluation = evaluation,
                expectedPatientId = patientIdForEvaluation,
                expectedMedicationId = candidateMedicationId,
            )
            ClinicalStatusBanner(
                message = stringResource(
                    if (fullRegimenWasEvaluated) {
                        R.string.rx_vademecum_no_known_interaction
                    } else {
                        R.string.rx_vademecum_incomplete_regimen
                    },
                ),
                severity = if (fullRegimenWasEvaluated) ClinicalSeverity.LOW else ClinicalSeverity.HIGH,
                isError = !fullRegimenWasEvaluated,
            )
        }
        ClinicalInteractionStatus.NOT_EVALUATED -> ClinicalStatusBanner(
            stringResource(R.string.rx_vademecum_not_evaluated),
            ClinicalSeverity.MODERATE,
            isError = true,
        )
        ClinicalInteractionStatus.INSUFFICIENT_PATIENT_DATA -> ClinicalStatusBanner(
            stringResource(R.string.rx_vademecum_insufficient_data),
            ClinicalSeverity.MODERATE,
            isError = true,
        )
        ClinicalInteractionStatus.QUERY_ERROR -> ClinicalStatusBanner(
            stringResource(R.string.rx_vademecum_query_error),
            ClinicalSeverity.HIGH,
            isError = true,
        )
    }
}

@Composable
private fun ClinicalListSection(
    title: String?,
    values: List<String>,
    titleColor: Color = AutamedicaTokens.Colors.TextSecondary,
) {
    if (values.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
        if (title != null) ClinicalSectionTitle(title, titleColor)
        values.forEach { value ->
            Text(
                text = "• $value",
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        }
    }
}

@Composable
private fun ClinicalLabelValue(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = AutamedicaTokens.Colors.TextSecondary)
        Text(
            value,
            style = MaterialTheme.typography.bodySmall,
            color = AutamedicaTokens.Colors.TextPrimary,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun ClinicalSectionTitle(
    title: String,
    color: Color = AutamedicaTokens.Colors.TextSecondary,
) {
    Text(
        text = title,
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.Bold,
        color = color,
    )
}

@Composable
private fun ClinicalStatusBanner(
    message: String,
    severity: ClinicalSeverity,
    isError: Boolean,
) {
    val tint = when {
        isError -> AutamedicaTokens.Colors.DangerVivid
        severity == ClinicalSeverity.LOW -> AutamedicaTokens.Colors.CertificateVivid
        severity == ClinicalSeverity.MODERATE -> DrugSelectorPalette.SkyBlue
        else -> AutamedicaTokens.Colors.DangerVivid
    }
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Tag,
        color = tint.copy(alpha = 0.08f),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, tint.copy(alpha = 0.35f)),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Rounded.Warning,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        }
    }
}
