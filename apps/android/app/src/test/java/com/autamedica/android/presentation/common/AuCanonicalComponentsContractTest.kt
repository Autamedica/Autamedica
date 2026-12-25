package com.autamedica.android.presentation.common

import androidx.compose.ui.graphics.Color
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

class AuCanonicalComponentsContractTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `all 9 canonical Figma components exist in presentation common and are adopted in pilot emission`() {
        val coreSrc = File(androidMainDir, "presentation/common/AuCoreComponents.kt").readText()
        val clinicalSrc = File(androidMainDir, "presentation/common/AuClinicalComponents.kt").readText()
        val commonSrc = coreSrc + "\n" + clinicalSrc

        val canonicalDeclarations = listOf(
            "fun AuButton(",
            "fun AuTextField(",
            "fun AuCard(",
            "fun AuTopAppBar(",
            "fun PatientStrip(",
            "fun SeverityBadge(",
            "fun VademecumCard(",
            "fun DocumentListCard(",
            "fun StickySubmitBar(",
        )
        canonicalDeclarations.forEach { decl ->
            assertWithMessage("Missing canonical declaration: $decl")
                .that(commonSrc)
                .contains(decl)
        }

        // Pilot emission adoption contracts
        val emissionComponents = File(androidMainDir, "presentation/doctors/common/DoctorEmissionComponents.kt").readText()
        val patientSelector = File(androidMainDir, "presentation/doctors/components/EventualPatientDniSelectorCard.kt").readText()
        val safetyPanel = File(androidMainDir, "presentation/doctors/prescriptions/RxSafetyAlertsPanel.kt").readText()
        val createCert = File(androidMainDir, "presentation/doctors/certificates/CreateCertificateScreen.kt").readText()
        val createOrder = File(androidMainDir, "presentation/doctors/medicalorders/CreateMedicalOrderScreen.kt").readText()
        val rxList = File(androidMainDir, "presentation/doctors/prescriptions/DoctorPrescriptionsScreen.kt").readText()
        val certList = File(androidMainDir, "presentation/doctors/certificates/DoctorCertificatesScreen.kt").readText()
        val orderList = File(androidMainDir, "presentation/doctors/medicalorders/DoctorMedicalOrdersScreen.kt").readText()

        assertThat(emissionComponents).contains("AuTopAppBar(")
        assertThat(emissionComponents).contains("AuButton(")
        assertThat(patientSelector).contains("PatientStrip(")
        assertThat(safetyPanel).contains("VademecumCard(")
        assertThat(safetyPanel).contains("StickySubmitBar(")
        assertThat(safetyPanel).contains("AuTextField(")
        assertThat(safetyPanel).contains("AuCard(")
        assertThat(safetyPanel).contains("AuButton(")
        assertThat(safetyPanel).doesNotContain("private fun SeverityBadge(")
        assertThat(createCert).contains("StickySubmitBar(")
        assertThat(createOrder).contains("StickySubmitBar(")
        assertThat(rxList).contains("DocumentListCard(")
        assertThat(certList).contains("DocumentListCard(")
        assertThat(orderList).contains("DocumentListCard(")
    }

    @Test
    fun `button variants, severity badges, card tones, and document types satisfy WCAG AA with zero navy or amber`() {
        val forbiddenDarkNavy = setOf(
            AutamedicaTokens.BrandIdentity.DeepNavy,
            Color(0xFF0A0F1D),
            Color(0xFF0F172A),
            Color(0xFF1E293B),
            Color(0xFF090E1A),
            Color(0xFF09090B),
        )

        AuButtonVariant.entries.forEach { variant ->
            val effectiveBg = if (variant.containerColor == Color.Transparent) {
                AutamedicaTokens.Colors.Background
            } else {
                variant.containerColor
            }
            assertWithMessage("Button variant $variant must meet WCAG AA text contrast")
                .that(contrastRatio(variant.contentColor, effectiveBg))
                .isAtLeast(4.5)
            assertNotNavyOrAmber("AuButtonVariant.$variant.containerColor", effectiveBg, forbiddenDarkNavy)
            assertNotNavyOrAmber("AuButtonVariant.$variant.contentColor", variant.contentColor, forbiddenDarkNavy)
        }

        SeverityBadgeLevel.entries.forEach { level ->
            assertWithMessage("SeverityBadgeLevel.$level must meet WCAG AA text contrast")
                .that(contrastRatio(level.contentColor, level.containerColor))
                .isAtLeast(4.5)
            assertNotNavyOrAmber("SeverityBadgeLevel.$level.containerColor", level.containerColor, forbiddenDarkNavy)
            assertNotNavyOrAmber("SeverityBadgeLevel.$level.contentColor", level.contentColor, forbiddenDarkNavy)
        }

        AuCardTone.entries.forEach { tone ->
            assertNotNavyOrAmber("AuCardTone.$tone.containerColor", tone.containerColor, forbiddenDarkNavy)
            assertNotNavyOrAmber("AuCardTone.$tone.borderColor", tone.borderColor, forbiddenDarkNavy)
        }

        DocumentListType.entries.forEach { type ->
            assertNotNavyOrAmber("DocumentListType.$type.containerColor", type.containerColor, forbiddenDarkNavy)
        }

        assertThat(StickySubmitVariant.RECEITA.buttonVariant).isEqualTo(AuButtonVariant.PRIMARY_RECEITA)
        assertThat(StickySubmitVariant.ATESTADO.buttonVariant).isEqualTo(AuButtonVariant.PRIMARY_ATESTADO)
        assertThat(StickySubmitVariant.PEDIDO.buttonVariant).isEqualTo(AuButtonVariant.PRIMARY_PEDIDO)
        assertThat(StickySubmitVariant.SKY_ACTION.buttonVariant).isEqualTo(AuButtonVariant.SKY_ACTION)
    }

    @Test
    fun `patientInitials handles single, multi-word, accented, and blank names`() {
        assertThat(patientInitials("Mariana Silva")).isEqualTo("MS")
        assertThat(patientInitials("Carlos Eduardo Mendes")).isEqualTo("CM")
        assertThat(patientInitials("Ana")).isEqualTo("AN")
        assertThat(patientInitials("   ")).isEqualTo("?")
        assertThat(patientInitials("")).isEqualTo("?")
    }

    private fun assertNotNavyOrAmber(name: String, color: Color, forbiddenDarkNavy: Set<Color>) {
        assertWithMessage("$name must not use dark navy")
            .that(forbiddenDarkNavy)
            .doesNotContain(color)
        val (hue, sat) = rgbToHueSat(color)
        val isAmberOrYellow = sat > 0.15 && hue in 25.0..65.0
        assertWithMessage("$name must not use amber/yellow (hue=$hue, sat=$sat)")
            .that(isAmberOrYellow)
            .isFalse()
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

    private fun rgbToHueSat(color: Color): Pair<Double, Double> {
        val r = color.red.toDouble()
        val g = color.green.toDouble()
        val b = color.blue.toDouble()
        val maxChannel = max(r, max(g, b))
        val minChannel = min(r, min(g, b))
        val delta = maxChannel - minChannel
        val saturation = if (maxChannel == 0.0) 0.0 else delta / maxChannel
        val hue = when {
            delta == 0.0 -> 0.0
            maxChannel == r -> 60.0 * (((g - b) / delta) % 6.0)
            maxChannel == g -> 60.0 * (((b - r) / delta) + 2.0)
            else -> 60.0 * (((r - g) / delta) + 4.0)
        }.let { if (it < 0.0) it + 360.0 else it }
        return hue to saturation
    }
}
