package com.autamedica.android.presentation.vademecum

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.domain.model.PublicVademecum
import com.autamedica.android.domain.model.PublishedIngredient
import com.autamedica.android.domain.model.PublishedInteraction
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuListRow
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuSearchField
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.theme.AutamedicaTokens.Colors
import com.autamedica.android.presentation.theme.AutamedicaTokens.Spacing
import com.autamedica.android.presentation.theme.AutamedicaTokens.Typography

@Composable
fun PublicVademecumEntry(onClick: () -> Unit) {
    AuCard(
        onClick = onClick,
        borderColor = Colors.RxBorder,
        contentPadding = PaddingValues(Spacing.Xs),
    ) {
        AuListRow(
            title = stringResource(R.string.public_vademecum_title),
            subtitle = stringResource(R.string.public_vademecum_subtitle),
            leadingContent = { Icon(Icons.Rounded.Medication, null, tint = Colors.BrandCelestePressed) },
            trailingContent = { ForwardIcon() },
        )
    }
}

@Composable
private fun ForwardIcon() {
    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = Colors.SkyAction)
}

@Composable
fun PublicVademecumScreen(
    onBack: () -> Unit,
    viewModel: PublicVademecumViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    var selectedId by rememberSaveable { mutableStateOf<String?>(null) }
    val back: () -> Unit = { if (selectedId == null) onBack() else selectedId = null }
    BackHandler(enabled = selectedId != null, onBack = back)

    Scaffold(
        containerColor = Colors.Surface,
        topBar = {
            AuTopAppBar(
                title = stringResource(R.string.public_vademecum_title),
                onBack = back,
                backContentDescription = stringResource(R.string.common_back),
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).imePadding().padding(horizontal = Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(Spacing.Sm),
        ) {
            when (val current = state) {
                PublicVademecumState.Loading -> AuLoadingState(
                    message = stringResource(R.string.public_vademecum_loading),
                    modifier = Modifier.fillMaxSize(),
                )
                PublicVademecumState.Unavailable -> {
                    Text(
                        text = stringResource(R.string.public_vademecum_unavailable),
                        style = Typography.Body,
                        color = Colors.TextPrimary,
                        modifier = Modifier.padding(top = Spacing.Md),
                    )
                    AuButton(
                        text = stringResource(R.string.common_retry),
                        onClick = viewModel::load,
                        variant = AuButtonVariant.SKY_ACTION,
                    )
                }
                is PublicVademecumState.Ready -> Catalog(current.catalog, selectedId) { selectedId = it }
            }
        }
    }
}

@Composable
private fun Catalog(
    catalog: PublicVademecum,
    selectedId: String?,
    onSelect: (String?) -> Unit,
) {
    val focus = LocalFocusManager.current
    var query by rememberSaveable { mutableStateOf("") }
    val results = remember(catalog, query) { catalog.search(query) }
    val selected = results.firstOrNull { it.id == selectedId }
    val resultsState = key(query) { rememberLazyListState() }
    AuSearchField(
        query = query,
        onQueryChange = {
            onSelect(null)
            query = it
        },
        placeholder = stringResource(R.string.public_vademecum_search),
        clearContentDescription = stringResource(R.string.rx_comed_clear_search_cd),
        accentColor = Colors.BrandCelestePressed,
        modifier = Modifier.padding(top = Spacing.Sm),
    )
    Text(
        text = stringResource(
            R.string.public_vademecum_coverage,
            catalog.totalIngredients, catalog.withDose, catalog.withoutDose, catalog.triggers,
        ),
        color = Colors.SkyAction,
        style = Typography.Caption,
    )
    if (selected == null) {
        LazyColumn(state = resultsState) {
            if (results.isEmpty()) {
                item { Notice(stringResource(R.string.public_vademecum_no_match)) }
            }
            items(results, key = { it.id }) { ingredient ->
                AuListRow(
                    title = ingredient.name,
                    subtitle = stringResource(
                        R.string.public_vademecum_summary,
                        ingredient.interactions.size,
                        doseStatus(ingredient),
                    ),
                    showDivider = true,
                    trailingContent = { ForwardIcon() },
                    onClick = {
                        focus.clearFocus()
                        onSelect(ingredient.id)
                    },
                )
            }
        }
    } else {
        IngredientDetail(selected)
    }
}

@Composable
private fun doseStatus(ingredient: PublishedIngredient) = stringResource(
    when {
        ingredient.isTrigger -> R.string.public_vademecum_trigger
        ingredient.dose == null -> R.string.public_vademecum_without_dose
        else -> R.string.public_vademecum_with_dose
    },
)

@Composable
private fun IngredientDetail(ingredient: PublishedIngredient) {
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(Spacing.Sm),
        contentPadding = PaddingValues(bottom = Spacing.Lg),
    ) {
        item {
            Text(ingredient.name, style = Typography.Title, color = Colors.TextPrimary)
            Notice(stringResource(R.string.public_vademecum_reference))
        }
        item {
            AuCard(borderColor = Colors.RxBorder) {
                val dose = ingredient.dose
                if (dose == null) {
                    Text(doseStatus(ingredient), style = Typography.BodyStrong, color = Colors.SkyAction)
                } else {
                    Text(
                        text = stringResource(R.string.public_vademecum_dose_source, dose.source),
                        style = Typography.BodyStrong,
                        color = Colors.SkyAction,
                    )
                    Text(dose.text, style = Typography.Body, color = Colors.TextPrimary)
                }
            }
        }
        item {
            Text(
                text = stringResource(R.string.public_vademecum_interactions, ingredient.interactions.size),
                style = Typography.BodyStrong,
                color = Colors.TextPrimary,
            )
            if (ingredient.interactions.isEmpty()) {
                Notice(stringResource(R.string.public_vademecum_no_interactions))
            }
        }
        items(ingredient.interactions, key = { it.id }) { interaction ->
            InteractionCard(interaction)
        }
    }
}

@Composable
private fun InteractionCard(interaction: PublishedInteraction) {
    val actionLabel = remember(interaction) { interaction.actionLabel() }
    val label = stringResource(actionLabel.labelRes())
    AuCard(borderColor = Colors.RxBorder) {
        Text(
            text = stringResource(R.string.public_vademecum_pair, interaction.drug, interaction.target),
            style = Typography.BodyStrong,
            color = Colors.TextPrimary,
        )
        // Keep the label inline with the full published instruction, even at large font sizes.
        Text(
            text = buildAnnotatedString {
                withStyle(SpanStyle(color = Colors.SkyAction, fontWeight = FontWeight.Bold)) {
                    append(label)
                }
                append(" · ")
                append(interaction.action.ifBlank { interaction.consequence })
            },
            style = Typography.Body,
            color = Colors.TextPrimary,
            modifier = Modifier.padding(vertical = Spacing.Xs),
        )
        if (interaction.action.isNotBlank() && interaction.consequence.isNotBlank()) {
            Text(interaction.consequence, style = Typography.Body, color = Colors.TextSecondary)
        }
    }
}

@Composable
private fun Notice(text: String) {
    Text(
        text = text,
        style = Typography.Caption,
        color = Colors.TextSecondary,
        modifier = Modifier.padding(vertical = Spacing.Xs),
    )
}
