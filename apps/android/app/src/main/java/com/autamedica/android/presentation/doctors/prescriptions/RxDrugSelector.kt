package com.autamedica.android.presentation.doctors.prescriptions

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuSegmentedBar
import com.autamedica.android.presentation.theme.AuTabTransition
import com.autamedica.android.presentation.theme.AutamedicaMotion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion

internal enum class DrugFirstSearchPanelState { IDLE, MIN_CHARS, LOADING, ERROR, RESULTS, NO_RESULTS }

internal fun DoctorPrescriptionsUiState.drugSearchPanelState(isArgentina: Boolean): DrugFirstSearchPanelState {
    val query = drugSearchQuery.trim()
    val searching = if (isArgentina) isSearchingArPresentations else isSearchingDrugs
    val error = if (isArgentina) arPresentationSearchError else drugSearchError
    val lastQuery = if (isArgentina) arPresentationLastQuery else drugSearchLastQuery
    val hasResults = if (isArgentina) arPresentationResults.isNotEmpty() else drugSearchResults.isNotEmpty()
    return when {
        query.isEmpty() && isLoading && frequentDrugs.isEmpty() -> DrugFirstSearchPanelState.LOADING
        query.isEmpty() -> DrugFirstSearchPanelState.IDLE
        query.length == 1 -> DrugFirstSearchPanelState.MIN_CHARS
        // The previous list may still be in memory while the next request is in flight.
        searching || !lastQuery.equals(query, ignoreCase = true) -> DrugFirstSearchPanelState.LOADING
        error -> DrugFirstSearchPanelState.ERROR
        hasResults -> DrugFirstSearchPanelState.RESULTS
        else -> DrugFirstSearchPanelState.NO_RESULTS
    }
}

internal enum class DrugFormIcon(val form: DoseForm, @DrawableRes val drawable: Int, @StringRes val label: Int) {
    TABLET(DoseForm.TABLET, R.drawable.ic_rx_tablet, R.string.rx_form_tablet),
    DROPS(DoseForm.DROPS, R.drawable.ic_rx_drops, R.string.rx_form_drops),
    CREAM(DoseForm.TOPICAL, R.drawable.ic_rx_cream, R.string.rx_form_topical),
    INHALER(DoseForm.INHALER, R.drawable.ic_rx_inhaler, R.string.rx_form_inhaler),
    INJECTION(DoseForm.INJECTION, R.drawable.ic_rx_injection, R.string.rx_form_injection),
    SYRUP(DoseForm.ORAL_LIQUID, R.drawable.ic_rx_syrup, R.string.rx_form_oral_liquid),
}

internal fun DoseForm.selectorIcon(): DrugFormIcon? = DrugFormIcon.entries.firstOrNull { it.form == this }

@Composable
internal fun DrugFormBadge(form: DoseForm, selected: Boolean = false) {
    val icon = form.selectorIcon()
    val background = if (selected) DrugSelectorPalette.SkyAction else DrugSelectorPalette.SkySurfaceActive
    val tint = if (selected) DrugSelectorPalette.OnSkyAction else DrugSelectorPalette.SkyText
    Box(
        modifier = Modifier
            .size(AutamedicaTokens.Sizing.MinTouchTarget)
            .background(background, AutamedicaTokens.Shapes.Card),
        contentAlignment = Alignment.Center,
    ) {
        if (icon == null) {
            Icon(Icons.Outlined.Medication, null, Modifier.size(32.dp), tint = tint)
        } else {
            Icon(
                painter = painterResource(icon.drawable),
                contentDescription = stringResource(icon.label),
                modifier = Modifier.size(32.dp),
                tint = tint,
            )
        }
    }
}

internal enum class DrugHistoryTab(@StringRes val label: Int) {
    FREQUENT(R.string.rx_flow_frequent_drugs_label),
    RECENT(R.string.rx_flow_recent_drugs_label),
}

@Composable
internal fun DrugHistory(
    frequent: List<FrequentDoctorDrug>,
    recent: List<FrequentDoctorDrug>,
    active: DrugHistoryTab,
    onTabChange: (DrugHistoryTab) -> Unit,
    onSelect: (FrequentDoctorDrug) -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
        AuSegmentedBar {
            DrugHistoryTab.entries.forEach { tab ->
                val selected = tab == active
                val background by animateColorAsState(
                    targetValue = if (selected) DrugSelectorPalette.SkyAction else DrugSelectorPalette.White,
                    animationSpec = AutamedicaMotion.microTween(reducedMotion),
                    label = "DrugHistoryTabColor",
                )
                val ink by animateColorAsState(
                    targetValue = if (selected) DrugSelectorPalette.OnSkyAction else DrugSelectorPalette.SkyText,
                    animationSpec = AutamedicaMotion.microTween(reducedMotion),
                    label = "DrugHistoryTabContent",
                )
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(background)
                        .selectable(selected, role = Role.Tab) { onTabChange(tab) }
                        .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                        .padding(AutamedicaTokens.Spacing.Xs),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs, Alignment.CenterVertically),
                ) {
                    Icon(
                        imageVector = if (tab == DrugHistoryTab.RECENT) Icons.Rounded.History else Icons.Rounded.Star,
                        contentDescription = null,
                        tint = ink,
                        modifier = Modifier.size(30.dp),
                    )
                    Text(
                        text = stringResource(tab.label),
                        style = AutamedicaTokens.Typography.LabelButton,
                        color = ink,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
        if (frequent.isEmpty() && recent.isEmpty()) {
            // Illustration only. No fabricated medications or selectable examples without history.
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                DrugFormIcon.entries.forEach { icon ->
                    Icon(painterResource(icon.drawable), null, Modifier.size(32.dp), tint = DrugSelectorPalette.SkyBlueDark)
                }
            }
            Text(
                text = stringResource(R.string.rx_flow_history_empty),
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        } else {
            AuTabTransition(targetState = active, orderOf = { it.ordinal }, label = "DrugHistory") { tab ->
                val drugs = if (tab == DrugHistoryTab.RECENT) recent else frequent
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    drugs.forEach { drug ->
                        val names = listOfNotNull(drug.commercialName, drug.genericName)
                            .filterNot { it.isBlank() || it.equals(drug.medicationName, ignoreCase = true) }
                            .distinct()
                        DrugChoice(
                            title = drug.chipLabel,
                            subtitle = names.joinToString(" · "),
                            presentation = drug.presentation,
                            laboratory = drug.laboratory,
                            onSelect = { if (tab == active) onSelect(drug) },
                        )
                    }
                }
            }
        }
    }
}

/** The entire choice, including its visible add action, is a single touch and accessibility target. */
@Composable
internal fun DrugChoice(
    title: String,
    subtitle: String,
    onSelect: () -> Unit,
    modifier: Modifier = Modifier,
    presentation: String? = null,
    laboratory: String? = null,
    showPresentationAction: Boolean = false,
    priceContent: @Composable () -> Unit = {},
) {
    val form = remember(presentation) { doseForm(presentation) }
    AuCard(
        modifier = modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
        shape = AutamedicaTokens.Shapes.Card,
        borderColor = DrugSelectorPalette.SkyBorder,
        shadowElevation = AutamedicaTokens.Elevation.None,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Xs),
        onClick = onSelect,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            DrugFormBadge(form)
            Column(modifier = Modifier.weight(1f)) {
                Text(title, style = AutamedicaTokens.Typography.Section, color = AutamedicaTokens.Colors.TextPrimary)
                if (subtitle.isNotBlank()) {
                    Text(subtitle, style = AutamedicaTokens.Typography.Body, color = DrugSelectorPalette.SkyText)
                }
            }
            if (!showPresentationAction) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = stringResource(R.string.rx_vademecum_add_to_rx_cd),
                    tint = DrugSelectorPalette.SkyText,
                    modifier = Modifier.size(28.dp),
                )
            }
        }
        val details = listOfNotNull(presentation, laboratory).filter { it.isNotBlank() }.joinToString(" · ")
        if (details.isNotBlank()) {
            Text(
                text = details,
                modifier = Modifier.padding(top = AutamedicaTokens.Spacing.Xxs),
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
        }
        priceContent()
        if (showPresentationAction) {
            Spacer(Modifier.height(AutamedicaTokens.Spacing.Xs))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .background(DrugSelectorPalette.SkyAction, AutamedicaTokens.Shapes.Pill)
                    .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.Add, null, Modifier.size(28.dp), tint = DrugSelectorPalette.OnSkyAction)
                Text(
                    text = stringResource(R.string.rx_flow_add_presentation),
                    style = AutamedicaTokens.Typography.LabelButton,
                    color = DrugSelectorPalette.OnSkyAction,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}
