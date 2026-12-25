package com.autamedica.android.presentation.videocall

import androidx.compose.ui.graphics.Color
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.videocall.components.CLINICAL_RAIL_ITEMS
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

class ClinicalVideoCallRailContractTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `single-active clinical rail switches cleanly and collapses on repeat tap`() {
        var active: ClinicalRailFunction? = null

        active = resolveNextClinicalRailFunction(active, ClinicalRailFunction.PRESCRIPTION)
        assertThat(active).isEqualTo(ClinicalRailFunction.PRESCRIPTION)

        // Switching to Orders closes Prescription while preserving drafts in state
        active = resolveNextClinicalRailFunction(active, ClinicalRailFunction.ORDERS)
        assertThat(active).isEqualTo(ClinicalRailFunction.ORDERS)

        // Tapping the active function returns to clean full-bleed camera view
        active = resolveNextClinicalRailFunction(active, ClinicalRailFunction.ORDERS)
        assertThat(active).isNull()
    }

    @Test
    fun `collapsed clinical guide pill stays visible during document emission and hides in clean camera or expanded guide`() {
        assertThat(shouldShowCollapsedGuidePill(null)).isFalse()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.PRESCRIPTION)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.CERTIFICATE)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.ORDERS)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.CHART_SOAP)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.GUIDE)).isFalse()
    }

    @Test
    fun `in-call clinical drafts detect user edits and survive function switches`() {
        val emptyRx = InCallPrescriptionDraft()
        assertThat(emptyRx.hasDraftContent).isFalse()

        val editedRx = emptyRx.copy(
            items = listOf(
                InCallPrescriptionDraftItem(
                    medicationName = "Paracetamol",
                    dosage = "500 mg",
                    frequency = "Cada 8 horas",
                ),
            ),
            diagnosis = "Cefalea tensional",
        )
        assertThat(editedRx.hasDraftContent).isTrue()

        val emptyCert = InCallCertificateDraft()
        assertThat(emptyCert.hasDraftContent).isFalse()
        assertThat(emptyCert.copy(type = CertificateType.CONSTANCIA_ATENCION).hasDraftContent).isTrue()
        assertThat(emptyCert.copy(daysOfRest = 5).hasDraftContent).isTrue()

        val emptyOrder = InCallOrderDraft()
        assertThat(emptyOrder.hasDraftContent).isFalse()
        val editedOrder = emptyOrder.copy(
            studyType = StudyType.LABORATORY,
            practices = listOf("Hemograma completo"),
            diagnosis = "Control clínico",
        )
        assertThat(editedOrder.hasDraftContent).isTrue()
    }

    @Test
    fun `vertical clinical rail defines 5 distinct semantic colors in approved order with WCAG AA contrast and no glow`() {
        assertThat(CLINICAL_RAIL_ITEMS.map { it.function }).containsExactly(
            ClinicalRailFunction.PRESCRIPTION,
            ClinicalRailFunction.CERTIFICATE,
            ClinicalRailFunction.ORDERS,
            ClinicalRailFunction.CHART_SOAP,
            ClinicalRailFunction.GUIDE,
        ).inOrder()

        // Distinct semantic colors per function, with strictly ONE sky-blue token (never all-blue)
        val distinctContainers = CLINICAL_RAIL_ITEMS.map { it.selectedContainerColor }.distinct()
        assertThat(distinctContainers).hasSize(5)

        val skyTokens = setOf(
            AutamedicaTokens.Colors.BrandCeleste,
            AutamedicaTokens.Colors.BrandCelestePressed,
            AutamedicaTokens.Colors.SkyAction,
        )
        assertWithMessage("Vertical clinical rail must use at most ONE sky-blue token (Receta only)")
            .that(CLINICAL_RAIL_ITEMS.count { it.selectedContainerColor in skyTokens })
            .isEqualTo(1)

        val byFunction = CLINICAL_RAIL_ITEMS.associateBy { it.function }
        assertThat(byFunction.getValue(ClinicalRailFunction.PRESCRIPTION).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.BrandCeleste)
        assertThat(byFunction.getValue(ClinicalRailFunction.CERTIFICATE).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.Success)
        assertThat(byFunction.getValue(ClinicalRailFunction.ORDERS).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.OrdersVivid)
        assertThat(byFunction.getValue(ClinicalRailFunction.CHART_SOAP).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.OtherOrdersVivid)
        assertThat(byFunction.getValue(ClinicalRailFunction.GUIDE).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.Surface)

        CLINICAL_RAIL_ITEMS.forEach { spec ->
            assertWithMessage("Rail item ${spec.function} selected contrast must satisfy WCAG AA")
                .that(contrastRatio(spec.selectedContentColor, spec.selectedContainerColor))
                .isAtLeast(4.5)
        }

        // Unselected icons stay visibly subdued until tapped
        assertThat(AutamedicaTokens.VideoOverlay.RailUnselectedAlpha)
            .isLessThan(AutamedicaTokens.VideoOverlay.RailSelectedAlpha)
        assertThat(AutamedicaTokens.VideoOverlay.RailSelectedAlpha).isEqualTo(1.0f)
    }

    @Test
    fun `patientQuickFacts never exposes Anamnesis percentage`() {
        val state = VideoCallUiState(
            isDoctor = true,
            patientClinicalContext = PatientClinicalContext(
                hasAnamnesis = true,
                ageYears = 42,
                allergies = listOf("Penicilina"),
                chronicDiseases = listOf("Hipertension"),
                medications = "Enalapril 10 mg",
                anamnesisCompletion = 85,
            ),
        )
        val facts = state.patientQuickFacts
        assertThat(facts.any { it.contains("42") }).isTrue()
        assertThat(facts.any { it.contains("Penicilina") }).isTrue()
        assertThat(facts.any { it.contains("Anamnes", ignoreCase = true) || it.contains("85%") }).isFalse()
    }

    @Test
    fun `videocall surfaces follow camera-first clinical model without zoom dock, overflow sheet, navy, or amber`() {
        val componentsDir = File(androidMainDir, "presentation/videocall/components")
        assertWithMessage("Media overflow sheet must be removed in favor of single collapsible media button")
            .that(File(componentsDir, "CallActionsOverflowSheet.kt").exists())
            .isFalse()

        val screenSrc = File(androidMainDir, "presentation/videocall/VideoCallScreen.kt").readText()
        val railSrc = File(componentsDir, "ClinicalVerticalRail.kt").readText()
        val controlsSrc = File(componentsDir, "CallControlsBar.kt").readText()
        val topBarSrc = File(componentsDir, "CallTopBar.kt").readText()
        val avatarSrc = File(componentsDir, "RemoteAvatarFallback.kt").readText()
        val preconsultSrc = File(componentsDir, "PatientPreconsultationSection.kt").readText()
        val dispatchSrc = File(androidMainDir, "presentation/dashboard/components/UberIncomingDispatchAlert.kt").readText()

        // Camera-first doctor workspace wiring: no self-PiP, no chat, no minimize arrow, bounded panel <= 44%
        assertThat(screenSrc).contains("ClinicalVerticalRail(")
        assertThat(screenSrc).contains("CollapsedClinicalGuidePill(")
        assertThat(screenSrc).contains("DoctorMinimalCameraControls(")
        assertThat(screenSrc).contains("InCallPrescriptionGlassPanel(")
        assertThat(screenSrc).contains("InCallCertificateGlassPanel(")
        assertThat(screenSrc).contains("InCallOrdersGlassPanel(")
        assertThat(screenSrc).contains("ClinicalChartSoapGlassPanel(")
        assertThat(screenSrc).contains("MemedPrescriberWebView(")
        assertThat(screenSrc).contains("showCompactSelfPip = !uiState.isDoctor")
        assertThat(screenSrc).contains("visible = !uiState.isDoctor && uiState.isChatOpen")
        assertThat(screenSrc).contains("onMinimize = if (uiState.isDoctor) null else onMinimizeCall")
        assertThat(screenSrc).doesNotContain("fillMaxHeight(0.54f)")
        assertThat(screenSrc).doesNotContain("CallActionsOverflowSheet")

        // Doctor media controls: ONLY hangup + tiny secondary mic/camera-flip/torch (NO speaker, NO chat, NO cam toggle)
        val doctorControlsBody = controlsSrc.substringAfter("fun DoctorMinimalCameraControls(")
        assertThat(doctorControlsBody).contains("AutamedicaTokens.Sizing.HangupButtonSize")
        assertThat(doctorControlsBody).contains("SecondaryMediaCollapsedAlpha")
        assertThat(doctorControlsBody).doesNotContain("VolumeUp")
        assertThat(doctorControlsBody).doesNotContain("VolumeOff")
        assertThat(doctorControlsBody).doesNotContain("toggleSpeaker")
        assertThat(doctorControlsBody).doesNotContain("Chat")
        assertThat(doctorControlsBody).doesNotContain("toggleChat")
        assertThat(doctorControlsBody).doesNotContain("Videocam")
        assertThat(doctorControlsBody).doesNotContain("toggleVideo")

        // Rail circles are matte (zero elevation/glow) and have zero Text inside ClinicalVerticalRail
        val railComposableBody = railSrc.substringBefore("fun CollapsedClinicalGuidePill(")
        assertThat(railComposableBody).contains("shadowElevation = AutamedicaTokens.Elevation.None")
        assertThat(railComposableBody).contains("AutamedicaTokens.Sizing.MinTouchTarget")
        assertThat(railComposableBody).doesNotContain("Text(")

        // Controls: 64dp red hangup + collapsible secondary media menu, zero navy/teal dock
        assertThat(controlsSrc).contains("AutamedicaTokens.Sizing.HangupButtonSize")
        assertThat(controlsSrc).contains("AutamedicaTokens.Sizing.MinTouchTarget")
        assertThat(controlsSrc).doesNotContain("0xA80F172A")
        assertThat(controlsSrc).doesNotContain("0xFF0D9488")

        // TopBar: handles ConnectionState.CLOSED, zero navy, zero amber timer, 48dp minimize button
        assertThat(topBarSrc).contains("ConnectionState.CLOSED")
        assertThat(topBarSrc).doesNotContain("0xA80F172A")
        assertThat(topBarSrc).doesNotContain("0xFFFBBF24")
        assertThat(topBarSrc).contains("AutamedicaTokens.Sizing.MinTouchTarget")

        // RemoteAvatarFallback & PatientPreconsultationSection: zero doll icon, zero navy 0xFF0F172A
        assertThat(avatarSrc).doesNotContain("Icons.Rounded.Person")
        assertThat(avatarSrc).doesNotContain("0xFF0F172A")
        assertThat(preconsultSrc).doesNotContain("0xFF0F172A")

        // Dispatch alert: no sub-48dp critical buttons
        assertThat(dispatchSrc).doesNotContain(".size(34.dp)")
        assertThat(dispatchSrc).doesNotContain(".height(36.dp)")
    }

    private fun relativeLuminance(color: Color): Double {
        fun linearize(channel: Float): Double {
            val c = channel.toDouble()
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * linearize(color.red) +
            0.7152 * linearize(color.green) +
            0.0722 * linearize(color.blue)
    }

    private fun contrastRatio(foreground: Color, background: Color): Double {
        val l1 = relativeLuminance(foreground)
        val l2 = relativeLuminance(background)
        val lighter = max(l1, l2)
        val darker = min(l1, l2)
        return (lighter + 0.05) / (darker + 0.05)
    }
}
