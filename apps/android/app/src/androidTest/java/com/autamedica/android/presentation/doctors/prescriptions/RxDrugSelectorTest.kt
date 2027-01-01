package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.autamedica.android.R
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.presentation.theme.AutamedicaTheme
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.google.common.truth.Truth.assertThat
import java.util.Locale
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RxDrugSelectorTest {
    @get:Rule val compose = createComposeRule()
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext

    @OptIn(ExperimentalFoundationApi::class)
    private fun showSelector(
        state: DoctorPrescriptionsUiState,
        onPresentation: (ArPresentationOption) -> Unit = {},
        onShortcut: (FrequentDoctorDrug) -> Unit = {},
    ) {
        compose.setContent {
            AutamedicaTheme {
                CompositionLocalProvider(
                    LocalDensity provides Density(LocalDensity.current.density, fontScale = 1.5f),
                    LocalReducedMotion provides true,
                ) {
                    Column(Modifier.width(320.dp).verticalScroll(rememberScrollState())) {
                        RxDrugFirstSearchCard(
                            uiState = state,
                            displayLocale = Locale.forLanguageTag("es-AR"),
                            isArgentina = true,
                            searchFocusRequester = remember { FocusRequester() },
                            searchBringIntoViewRequester = remember { BringIntoViewRequester() },
                            isSearchError = false,
                            onQueryChanged = {},
                            onClearQuery = {},
                            onRetrySearch = {},
                            onSelectArPresentation = onPresentation,
                            onSelectSuggestion = {},
                            onSelectShortcut = onShortcut,
                            onUseFreeTextDrug = {},
                        )
                    }
                }
            }
        }
    }

    @Test
    fun longPresentationWrapsAndOneTapAddsTheExactProduct() {
        val product = ArPresentationOption(
            codProducto = "001",
            principioActivo = "Principio activo con nombre largo",
            marca = "Marca de prueba con nombre largo",
            presentacion = "0.5% sol.oft.x 10 ml",
            laboratorio = "Laboratorio con nombre largo",
            catalogVersion = "test",
            pvpReferenceArs = 12345.67,
        )
        val selected = mutableListOf<ArPresentationOption>()
        showSelector(
            state = DoctorPrescriptionsUiState(
                drugSearchQuery = "marca",
                arPresentationLastQuery = "marca",
                arPresentationResults = listOf(product),
            ),
            onPresentation = { selected.add(it) },
        )
        listOf(
            product.displayTitle,
            product.principioActivo,
            product.presentacion,
            requireNotNull(product.laboratorio),
            requireNotNull(formatArPvpReference(product.pvpReferenceArs)),
        ).forEach { value ->
            val layouts = mutableListOf<TextLayoutResult>()
            compose.onNodeWithText(value, substring = true, useUnmergedTree = true)
                .performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
            assertThat(layouts.single().hasVisualOverflow).isFalse()
        }
        compose.onNodeWithText(context.getString(R.string.rx_flow_add_presentation))
            .performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        compose.runOnIdle { assertThat(selected).containsExactly(product) }
    }

    @Test
    fun recentsTabReplacesTheFrequentListAndSelectsInOneTap() {
        val frequent = FrequentDoctorDrug(
            key = "1", medicationName = "Habitual", genericName = "Habitual", vademecumDrugId = null,
            dosage = "", frequency = "", duration = "", instructions = "", usageCount = 3,
        )
        val recent = frequent.copy(key = "2", medicationName = "Último", genericName = "Último", usageCount = 1)
        val selected = mutableListOf<FrequentDoctorDrug>()
        showSelector(
            state = DoctorPrescriptionsUiState(frequentDrugs = listOf(frequent), recentDrugs = listOf(recent)),
            onShortcut = { selected.add(it) },
        )
        compose.onNodeWithText(context.getString(R.string.rx_flow_frequent_drugs_label))
            .assertIsSelected().assertHeightIsAtLeast(48.dp)
        compose.onNodeWithText(frequent.chipLabel).assertHeightIsAtLeast(48.dp)
        compose.onNodeWithText(context.getString(R.string.rx_flow_recent_drugs_label))
            .assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText(frequent.chipLabel).assertDoesNotExist()
        compose.onNodeWithText(recent.chipLabel).performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        compose.runOnIdle { assertThat(selected).containsExactly(recent) }
    }
}
