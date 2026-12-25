package com.autamedica.android.presentation.videocall

import androidx.compose.ui.graphics.Color
import com.autamedica.android.domain.model.CertificateType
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
    fun `collapsed clinical guide pill stays visible during document emission and hides when guide is expanded`() {
        assertThat(shouldShowCollapsedGuidePill(null)).isTrue()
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
    fun `vertical clinical rail defines 5 distinct semantic colors with WCAG AA contrast and no glow`() {
        assertThat(CLINICAL_RAIL_ITEMS.map { it.function }).containsExactly(
            ClinicalRailFunction.GUIDE,
            ClinicalRailFunction.PRESCRIPTION,
            ClinicalRailFunction.CERTIFICATE,
            ClinicalRailFunction.ORDERS,
            ClinicalRailFunction.CHART_SOAP,
        ).inOrder()

        // Distinct semantic colors per function (never all-blue)
        val distinctContainers = CLINICAL_RAIL_ITEMS.map { it.selectedContainerColor }.distinct()
        assertThat(distinctContainers).hasSize(5)

        val byFunction = CLINICAL_RAIL_ITEMS.associateBy { it.function }
        assertThat(byFunction.getValue(ClinicalRailFunction.PRESCRIPTION).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.SkyAction)
        assertThat(byFunction.getValue(ClinicalRailFunction.CERTIFICATE).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.Success)
        assertThat(byFunction.getValue(ClinicalRailFunction.ORDERS).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.OrdersVivid)
        assertThat(byFunction.getValue(ClinicalRailFunction.CHART_SOAP).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.ImagingVivid)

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
    fun `videocall surfaces follow camera-first clinical model without zoom dock, overflow sheet, navy, or amber`() {
        val componentsDir = File(androidMainDir, "presentation/videocall/components")
        assertWithMessage("Media overflow sheet must be removed in favor of single collapsible media button")
            .that(File(componentsDir, "CallActionsOverflowSheet.kt").exists())
            .isFalse()

        val screenSrc = File(androidMainDir, "presentation/videocall/VideoCallScreen.kt").readText()
        val railSrc = File(componentsDir, "ClinicalVerticalRail.kt").readText()
        val controlsSrc = File(componentsDir, "CallControlsBar.kt").readText()
        val topBarSrc = File(componentsDir, "CallTopBar.kt").readText()
        val dispatchSrc = File(androidMainDir, "presentation/dashboard/components/UberIncomingDispatchAlert.kt").readText()

        // Camera-first doctor workspace wiring
        assertThat(screenSrc).contains("ClinicalVerticalRail(")
        assertThat(screenSrc).contains("CollapsedClinicalGuidePill(")
        assertThat(screenSrc).contains("InCallPrescriptionGlassPanel(")
        assertThat(screenSrc).contains("InCallCertificateGlassPanel(")
        assertThat(screenSrc).contains("InCallOrdersGlassPanel(")
        assertThat(screenSrc).contains("ClinicalChartSoapGlassPanel(")
        assertThat(screenSrc).contains("MemedPrescriberWebView(")
        assertThat(screenSrc).doesNotContain("CallActionsOverflowSheet")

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

        // TopBar: zero navy, zero amber timer, 48dp minimize button
        assertThat(topBarSrc).doesNotContain("0xA80F172A")
        assertThat(topBarSrc).doesNotContain("0xFFFBBF24")
        assertThat(topBarSrc).contains("AutamedicaTokens.Sizing.MinTouchTarget")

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
