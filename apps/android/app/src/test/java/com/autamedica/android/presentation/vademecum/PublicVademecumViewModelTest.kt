package com.autamedica.android.presentation.vademecum

import com.autamedica.android.domain.model.PublicVademecum
import com.autamedica.android.domain.model.PublishedInteraction
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.repository.PublicVademecumRepository
import com.autamedica.android.presentation.doctors.prescriptions.SafetyActionLabel
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.Test
import java.io.IOException

class PublicVademecumViewModelTest {
    @Test
    fun publicInteractionsReuseAllSixPrescriptionLabels() {
        val major = PublishedInteraction(
            id = "AB", drug = "Alfa", target = "Beta",
            severity = VademecumSeverityTier.MAJOR_ACTION_REQUIRED,
            consequence = "Consecuencia", action = "Evitar la combinación.",
        )
        val cases = listOf(
            major.copy(severity = VademecumSeverityTier.CONTRAINDICATED) to SafetyActionLabel.NO_DAR,
            major to SafetyActionLabel.EVITAR,
            major.copy(consequence = "Pérdida total de eficacia.") to SafetyActionLabel.NO_SIRVE,
            major.copy(action = "Ajustar la dosis.") to SafetyActionLabel.AJUSTAR_DOSIS,
            major.copy(action = "Separar las tomas.") to SafetyActionLabel.SEPARAR_HORARIOS,
            major.copy(severity = VademecumSeverityTier.MODERATE_MONITOR, action = "Controlar.") to
                SafetyActionLabel.VIGILAR,
        )
        for ((interaction, expected) in cases) {
            assertThat(interaction.actionLabel()).isEqualTo(expected)
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun failedLoadShowsUnavailableAndResolvesOnRetry() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        try {
            var attempts = 0
            val catalog = PublicVademecum(emptyList())
            val viewModel = PublicVademecumViewModel(PublicVademecumRepository {
                if (++attempts == 1) throw IOException()
                catalog
            })
            assertThat(viewModel.uiState.value).isEqualTo(PublicVademecumState.Loading)
            advanceUntilIdle()
            assertThat(viewModel.uiState.value).isEqualTo(PublicVademecumState.Unavailable)
            viewModel.load()
            advanceUntilIdle()
            assertThat(viewModel.uiState.value).isEqualTo(PublicVademecumState.Ready(catalog))
        } finally {
            Dispatchers.resetMain()
        }
    }
}
