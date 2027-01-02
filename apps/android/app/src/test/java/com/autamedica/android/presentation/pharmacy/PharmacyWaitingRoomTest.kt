package com.autamedica.android.presentation.pharmacy

import android.app.Application
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.autamedica.android.R
import com.autamedica.android.domain.model.PharmacyConsultationStatus
import com.autamedica.android.domain.repository.PharmacyEncounterDocument
import com.autamedica.android.presentation.theme.AutamedicaTheme
import com.google.common.truth.Truth.assertThat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "es-rAR", application = Application::class)
class PharmacyWaitingRoomTest {
    @get:Rule val compose = createComposeRule()

    private val request = PharmacyIntakeUiState(
        activeRequestId = "dispatch",
        careCountry = "AR",
        currency = "ARS",
        priceMinor = 3_800_000,
        status = PharmacyConsultationStatus.PENDING,
    )

    @Test
    fun terminalStatesShowOneNoticeAndOneExitWithoutCheckout() {
        val cases = listOf(
            Triple(PharmacyConsultationStatus.CANCELLED, "approved", true),
            Triple(PharmacyConsultationStatus.CANCELLED, "pending", false),
            Triple(PharmacyConsultationStatus.EXPIRED, "pending", false),
            Triple(PharmacyConsultationStatus.EXPIRED, "unknown", false),
            Triple(PharmacyConsultationStatus.EXPIRED, "approved", true),
            Triple(PharmacyConsultationStatus.COMPLETED, "approved", false),
        )
        val state = mutableStateOf(request.copy(status = PharmacyConsultationStatus.CANCELLED))
        var clicks = 0
        compose.setContent {
            AutamedicaTheme {
                PharmacyWaitingRoomView(state.value, onStartNewConsultation = { clicks++ })
            }
        }
        val context = RuntimeEnvironment.getApplication()
        for ((status, payment, funded) in cases) {
            compose.runOnIdle {
                state.value = request.copy(
                    status = status,
                    paymentStatus = payment,
                    fundedByCredit = funded,
                    previousPayment = PreviousDispatchPayment("dispatch", payment, funded, false),
                    waitingSeconds = 1_000,
                    externalAmountMinor = 3_800_000L,
                )
            }
            val notice = when (status) {
                PharmacyConsultationStatus.COMPLETED -> R.string.pharmacy_flow_notice_completed
                PharmacyConsultationStatus.CANCELLED -> R.string.pharmacy_flow_notice_cancelled
                else -> R.string.pharmacy_flow_notice_expired
            }
            compose.onAllNodesWithText(context.getString(notice)).assertCountEquals(1)
            compose.onAllNodesWithText("Nueva consulta").assertCountEquals(1)
            compose.onNodeWithText("Consulta médica", substring = true).assertDoesNotExist()
            compose.onNodeWithText("Pagar", substring = true).assertDoesNotExist()
            compose.onNodeWithText(context.getString(R.string.pharmacy_flow_cancel_request)).assertDoesNotExist()
            compose.onNodeWithText(context.getString(R.string.pharmacy_payment_waiting_doctor)).assertDoesNotExist()
            compose.onNodeWithText("Nueva consulta").performClick()
        }
        compose.runOnIdle { assertThat(clicks).isEqualTo(cases.size) }
    }

    @Test
    fun completedKeepsDeliveredDocuments() {
        val document = PharmacyEncounterDocument(
            id = "doc", kind = "pdf", title = "Documento de prueba", provider = "",
            createdAt = "", status = "ready", verificationCode = null, accessCode = null,
            downloadUrl = "https://example.invalid/document",
        )
        compose.setContent {
            AutamedicaTheme {
                PharmacyWaitingRoomView(
                    request.copy(status = PharmacyConsultationStatus.COMPLETED, documents = listOf(document)),
                )
            }
        }
        compose.onNodeWithText(document.title).assertExists()
        compose.onNodeWithText("Abrir PDF").assertHasClickAction()
        compose.onNodeWithText("Nueva consulta").assertHasClickAction()
    }

    @Test
    fun walletShowsAppliedBalanceAndOnlyTheConfirmedDifference() {
        val state = mutableStateOf(request)
        compose.setContent { AutamedicaTheme { PharmacyWaitingRoomView(state.value) } }
        compose.onNodeWithText("Pagar", substring = true).assertDoesNotExist()
        compose.runOnIdle {
            state.value = request.copy(walletAppliedMinor = 3_800_000L, externalAmountMinor = 0L)
        }
        compose.onNodeWithText("Confirmar con mi saldo").assertHasClickAction()
        compose.onNodeWithText("Pagar", substring = true).assertDoesNotExist()
        compose.runOnIdle {
            state.value = request.copy(walletAppliedMinor = 2_000_000L, externalAmountMinor = 1_800_000L)
        }
        compose.onNodeWithText("Saldo aplicado de ARS 20.000,00").assertExists()
        compose.onNodeWithText("Pagar ARS 18.000,00").assertHasClickAction()
        compose.onNodeWithText("Pagar ARS 38.000,00").assertDoesNotExist()
    }
}
