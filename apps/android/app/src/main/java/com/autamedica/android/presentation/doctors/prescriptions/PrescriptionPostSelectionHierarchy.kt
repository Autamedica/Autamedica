package com.autamedica.android.presentation.doctors.prescriptions

import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.presentation.theme.AutamedicaTokens

internal object RxPostSelectionTypeScale {
    val DrugHeroStyle = AutamedicaTokens.Typography.Section.copy(
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.3).sp,
    )

    val DoseSecondaryStyle = AutamedicaTokens.Typography.Section.copy(
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.15).sp,
    )

    val SecondaryMetaStyle = AutamedicaTokens.Typography.Caption
}

internal enum class RxSecondaryAttributeFocus(@StringRes val label: Int) {
    PRESENTATION(R.string.rx_post_select_presentation_label),
    LABORATORY(R.string.rx_post_select_laboratory_label),
    PVP(R.string.rx_post_select_pvp_label),
}

/** Changing a drug clears its own slot, even when other items in a renewal are still filled. */
internal fun drugSearchItemIndex(items: List<PrescriptionItemFormState>): Int? {
    if (items.isEmpty()) return 0
    return items.indexOfFirst { it.medicationName.isBlank() && it.genericName.isBlank() }
        .takeIf { it >= 0 }
}

internal fun shouldExpandPosologyEditorByDefault(
    dosage: String,
    frequency: String,
    isArgentina: Boolean,
    isDosageError: Boolean = false,
    isFrequencyError: Boolean = false,
): Boolean = dosage.isBlank() ||
    (isArgentina && frequency.isBlank()) ||
    isDosageError ||
    isFrequencyError

// Keep salts and combination partners intact. A base-name search match alone is insufficient.
internal fun filterSameActiveIngredientVariants(
    targetActiveIngredient: String,
    candidates: List<ArPresentationOption>,
): List<ArPresentationOption> {
    if (candidates.isEmpty()) return emptyList()
    val target = normalizeDrugSearchText(targetActiveIngredient)
    if (target.isEmpty()) return emptyList()
    return candidates
        .asSequence()
        .filter { normalizeDrugSearchText(it.principioActivo) == target }
        .distinctBy { it.codProducto }
        .toList()
}

/**
 * Orders same-drug AR presentation variants for 1-tap switching based on the attribute tapped:
 * - [RxSecondaryAttributeFocus.PRESENTATION]: prioritizes same laboratory first, then presentation A–Z.
 * - [RxSecondaryAttributeFocus.LABORATORY]: prioritizes same presentation first, then laboratory A–Z.
 * - [RxSecondaryAttributeFocus.PVP]: orders by real ascending backend PVP (lowest first; null PVP last).
 */
internal fun orderVariantsForSecondaryAttribute(
    focus: RxSecondaryAttributeFocus,
    variants: List<ArPresentationOption>,
    currentCodProducto: String?,
    currentPresentation: String?,
    currentLaboratory: String?,
): List<ArPresentationOption> {
    if (variants.size <= 1) return variants
    val normalizedCurrentPres = normalizeDrugSearchText(currentPresentation.orEmpty())
    val normalizedCurrentLab = normalizeDrugSearchText(currentLaboratory.orEmpty())

    return when (focus) {
        RxSecondaryAttributeFocus.PRESENTATION -> variants.sortedWith(
            compareByDescending<ArPresentationOption> { it.codProducto == currentCodProducto }
                .thenByDescending {
                    normalizedCurrentLab.isNotEmpty() &&
                        normalizeDrugSearchText(it.laboratorio.orEmpty()) == normalizedCurrentLab
                }
                .thenComparator { a, b -> compareDrugAlphabetical(a.presentacion, b.presentacion) }
                .thenComparator { a, b -> compareDrugAlphabetical(a.laboratorio.orEmpty(), b.laboratorio.orEmpty()) },
        )

        RxSecondaryAttributeFocus.LABORATORY -> variants.sortedWith(
            compareByDescending<ArPresentationOption> { it.codProducto == currentCodProducto }
                .thenByDescending {
                    normalizedCurrentPres.isNotEmpty() &&
                        normalizeDrugSearchText(it.presentacion) == normalizedCurrentPres
                }
                .thenComparator { a, b ->
                    val aLab = a.laboratorio?.takeIf { it.isNotBlank() } ?: a.displayTitle
                    val bLab = b.laboratorio?.takeIf { it.isNotBlank() } ?: b.displayTitle
                    compareDrugAlphabetical(aLab, bLab)
                }
                .thenComparator { a, b -> compareDrugAlphabetical(a.presentacion, b.presentacion) },
        )

        RxSecondaryAttributeFocus.PVP -> variants.sortedWith(
            compareBy<ArPresentationOption> { it.pvpReferenceArs == null }
                .thenBy { it.pvpReferenceArs }
                .thenByDescending { it.codProducto == currentCodProducto }
                .thenComparator { a, b -> compareDrugAlphabetical(a.displayTitle, b.displayTitle) }
                .thenComparator { a, b -> compareDrugAlphabetical(a.presentacion, b.presentacion) },
        )
    }
}

/** Keep the draft for a change of pack or laboratory. Recheck the regimen for a new formulation. */
internal fun applySecondaryPresentationVariant(
    existing: PrescriptionItemFormState,
    option: ArPresentationOption,
): PrescriptionItemFormState {
    if (
        existing.isResolvingVademecumMapping || existing.genericName.isBlank() ||
        normalizeDrugSearchText(existing.genericName) != normalizeDrugSearchText(option.principioActivo)
    ) return existing
    val updated = existing.copy(
        medicationName = option.displayTitle,
        commercialName = option.marca,
        presentation = option.presentacion,
        laboratory = option.laboratorio,
        farmalinkCodProducto = option.codProducto,
        catalogCountry = "AR",
        catalogItemId = option.catalogItemId,
        catalogVersion = option.catalogVersion,
        pvpReferenceArs = option.pvpReferenceArs,
    )
    return if (dosePresentationKey(existing.presentation) == dosePresentationKey(option.presentacion)) {
        updated
    } else {
        updated.withSuggestedPosology()
    }
}

@Composable
internal fun PrescriptionSecondaryAttributes(
    item: PrescriptionItemFormState,
    isArgentina: Boolean,
    loadVariants: suspend (String) -> Result<List<ArPresentationOption>>,
    onSelectVariant: (ArPresentationOption) -> Unit,
) {
    val ingredient = item.genericName.trim()
    if (!isArgentina || ingredient.isBlank()) {
        val metadata = listOfNotNull(item.presentation, item.laboratory)
            .filter { it.isNotBlank() }.joinToString(" · ")
        if (metadata.isNotBlank()) SecondaryText(metadata)
        referencePriceLine(item.pvpReferenceArs)?.let { line ->
            SecondaryText("$line · ${stringResource(R.string.rx_ar_pvp_legend)}")
        }
        return
    }

    var focus by remember(ingredient) { mutableStateOf<RxSecondaryAttributeFocus?>(null) }
    var variants by remember(ingredient) { mutableStateOf<Result<List<ArPresentationOption>>?>(null) }
    // Recents and renewals carry a product code but no price. Only an exact product can supply it.
    val needsReference = item.pvpReferenceArs == null && !item.farmalinkCodProducto.isNullOrBlank()
    val shouldLoad = focus != null || needsReference
    LaunchedEffect(ingredient, shouldLoad, variants == null) {
        if (shouldLoad && variants == null) variants = loadVariants(ingredient)
    }
    val options = variants?.getOrNull().orEmpty()
    val price = item.pvpReferenceArs
        ?: options.firstOrNull { it.codProducto == item.farmalinkCodProducto }?.pvpReferenceArs
    val priceLine = referencePriceLine(price)

    Box {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
            AttributeControl(
                attribute = RxSecondaryAttributeFocus.PRESENTATION,
                value = item.presentation,
                modifier = Modifier.fillMaxWidth(),
                onOpen = { focus = it },
            )
            Row(horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                AttributeControl(
                    attribute = RxSecondaryAttributeFocus.LABORATORY,
                    value = item.laboratory,
                    modifier = Modifier.weight(1f),
                    onOpen = { focus = it },
                )
                AttributeControl(
                    attribute = RxSecondaryAttributeFocus.PVP,
                    value = priceLine,
                    modifier = Modifier.weight(1f),
                    onOpen = { focus = it },
                )
            }
            if (priceLine != null) SecondaryText(stringResource(R.string.rx_ar_pvp_legend))
        }

        val attribute = focus ?: return@Box
        DropdownMenu(
            expanded = true,
            onDismissRequest = { focus = null },
            containerColor = DrugSelectorPalette.White,
            modifier = Modifier.heightIn(max = 320.dp),
        ) {
            SecondaryText(stringResource(attribute.label), Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
            when {
                variants == null || item.isResolvingVademecumMapping -> SecondaryText(
                    stringResource(R.string.rx_post_select_variants_loading),
                    Modifier.padding(16.dp),
                )
                variants?.isFailure == true -> DropdownMenuItem(
                    text = {
                        Column {
                            SecondaryText(stringResource(R.string.rx_ar_search_error))
                            SecondaryText(stringResource(R.string.rx_comed_search_retry))
                        }
                    },
                    onClick = { variants = null },
                )
                options.none { it.codProducto != item.farmalinkCodProducto } -> SecondaryText(
                    stringResource(R.string.rx_post_select_variants_empty),
                    Modifier.padding(16.dp),
                )
                else -> {
                    val ordered = remember(
                        attribute, options, item.farmalinkCodProducto, item.presentation, item.laboratory,
                    ) {
                        orderVariantsForSecondaryAttribute(
                            attribute, options, item.farmalinkCodProducto, item.presentation, item.laboratory,
                        )
                    }
                    ordered.forEach { option ->
                        val current = option.codProducto == item.farmalinkCodProducto
                        DropdownMenuItem(
                            modifier = Modifier.semantics { selected = current },
                            text = { VariantDetails(option, current) },
                            onClick = {
                                focus = null
                                if (!current) onSelectVariant(option)
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun VariantDetails(option: ArPresentationOption, current: Boolean) {
    Column(modifier = Modifier.padding(vertical = 6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (current) {
                Icon(
                    Icons.Rounded.Check,
                    contentDescription = null,
                    tint = DrugSelectorPalette.SkyText,
                    modifier = Modifier.size(16.dp),
                )
            }
            Text(
                text = option.displayTitle,
                style = AutamedicaTokens.Typography.BodyStrong,
                color = DrugSelectorPalette.SkyText,
            )
        }
        SecondaryText(listOfNotNull(option.presentacion, option.laboratorio).joinToString(" · "))
        SecondaryText(
            referencePriceLine(option.pvpReferenceArs) ?: stringResource(R.string.rx_post_select_pvp_unavailable),
        )
    }
}

@Composable
private fun AttributeControl(
    attribute: RxSecondaryAttributeFocus,
    value: String?,
    modifier: Modifier,
    onOpen: (RxSecondaryAttributeFocus) -> Unit,
) {
    Surface(
        onClick = { onOpen(attribute) },
        modifier = modifier,
        color = DrugSelectorPalette.White,
        shape = AutamedicaTokens.Shapes.Card,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, DrugSelectorPalette.SkyBorder),
    ) {
        Row(
            modifier = Modifier.heightIn(min = 48.dp).padding(AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                if (attribute != RxSecondaryAttributeFocus.PVP || value == null) {
                    SecondaryText(stringResource(attribute.label))
                }
                if (!value.isNullOrBlank()) {
                    SecondaryText(value)
                } else if (attribute == RxSecondaryAttributeFocus.PVP) {
                    SecondaryText(stringResource(R.string.rx_post_select_pvp_unavailable))
                }
            }
            Icon(
                Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = DrugSelectorPalette.SkyText,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

@Composable
private fun referencePriceLine(price: Double?): String? {
    val formatted = remember(price) { formatArPvpReference(price) } ?: return null
    return stringResource(R.string.rx_ar_pvp_reference_line, formatted)
}

@Composable
private fun SecondaryText(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        modifier = modifier,
        style = RxPostSelectionTypeScale.SecondaryMetaStyle,
        color = DrugSelectorPalette.SkyText,
    )
}
