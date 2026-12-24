package com.autamedica.android.presentation.common

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.autamedica.android.presentation.theme.AutamedicaTheme
import com.google.common.truth.Truth.assertThat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AutamedicaDesignAccessibilityTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Test
    fun clinicalCredentialBadge_showsCrmUfForBrazilAndMnMpForArgentina() {
        composeTestRule.setContent {
            AutamedicaTheme {
                AuClinicalCredentialBadge(
                    licenseNumber = "123456",
                    licenseType = "CRM",
                    countryCode = "BR",
                    ufBrazil = "SP",
                )
                AuClinicalCredentialBadge(
                    licenseNumber = "98765",
                    licenseType = "MP",
                    countryCode = "AR",
                    ufBrazil = null,
                )
                // Mismatched country/type must never render
                AuClinicalCredentialBadge(
                    licenseNumber = "55555",
                    licenseType = "MN",
                    countryCode = "BR",
                    ufBrazil = "SP",
                )
            }
        }

        composeTestRule.onNodeWithText("CRM-SP 123456").assertIsDisplayed()
        composeTestRule.onNodeWithText("MP 98765").assertIsDisplayed()
        composeTestRule.onNodeWithText("MN 55555").assertDoesNotExist()
    }

    @Test
    fun statesAndPrimaryAction_meetMinimumTouchTargetAtScaledFontOn320dp() {
        var retried = false
        var emptiedAction = false

        composeTestRule.setContent {
            AutamedicaTheme {
                val baseDensity = LocalDensity.current
                CompositionLocalProvider(
                    LocalDensity provides Density(density = baseDensity.density, fontScale = 2.0f),
                ) {
                    Box(modifier = Modifier.width(320.dp)) {
                        AuErrorState(
                            title = "Error de conexión",
                            message = "No pudimos cargar las consultas.",
                            retryLabel = "Reintentar",
                            onRetry = { retried = true },
                        )
                        AuEmptyState(
                            icon = Icons.Outlined.MedicalServices,
                            title = "Sin consultas",
                            description = "Las solicitudes nuevas aparecen aquí.",
                            actionLabel = "Activar guardia",
                            onAction = { emptiedAction = true },
                        )
                    }
                }
            }
        }

        composeTestRule.onNodeWithText("Reintentar")
            .assertIsDisplayed()
            .assertHeightIsAtLeast(48.dp)
            .performClick()
        composeTestRule.onNodeWithText("Activar guardia")
            .assertIsDisplayed()
            .assertHeightIsAtLeast(48.dp)
            .performClick()

        assertThat(retried).isTrue()
        assertThat(emptiedAction).isTrue()
    }

    @Test
    fun primaryActionQueueStateAndStatusPill_renderLegiblyAcrossCompactWidthsAndFontScales() {
        var primaryClicks = 0

        composeTestRule.setContent {
            AutamedicaTheme {
                val baseDensity = LocalDensity.current
                Column {
                    CompositionLocalProvider(
                        LocalDensity provides Density(density = baseDensity.density, fontScale = 1.3f),
                    ) {
                        Box(modifier = Modifier.width(320.dp)) {
                            AuPrimaryAction(
                                text = "Iniciar teleconsulta",
                                onClick = { primaryClicks += 1 },
                            )
                        }
                    }
                    CompositionLocalProvider(
                        LocalDensity provides Density(density = baseDensity.density, fontScale = 1.5f),
                    ) {
                        Box(modifier = Modifier.width(360.dp)) {
                            AuQueueState(
                                title = "Buscando médico",
                                subtitle = "Asignación prioritaria en curso",
                                icon = Icons.Outlined.MedicalServices,
                                badgeText = "En cola",
                                isActive = true,
                            )
                        }
                    }
                    CompositionLocalProvider(
                        LocalDensity provides Density(density = baseDensity.density, fontScale = 2.0f),
                    ) {
                        Box(modifier = Modifier.width(412.dp)) {
                            AuStatusPill(
                                label = "Habilitado",
                                icon = Icons.Outlined.CheckCircle,
                            )
                        }
                    }
                }
            }
        }

        composeTestRule.onNodeWithText("Iniciar teleconsulta")
            .assertIsDisplayed()
            .assertHeightIsAtLeast(48.dp)
            .performClick()
        composeTestRule.onNodeWithText("Buscando médico").assertIsDisplayed()
        composeTestRule.onNodeWithText("En cola").assertIsDisplayed()
        composeTestRule.onNodeWithText("Habilitado").assertIsDisplayed()

        assertThat(primaryClicks).isEqualTo(1)
    }
}
