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

class AuStatesAndOverlaysContractTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    private val canonicalCommonFiles = setOf(
        "common/AuCoreComponents.kt",
        "common/AutamedicaComponents.kt",
        "common/AuStateComponents.kt",
        "common/AuOverlayComponents.kt",
        "common/AuControlComponents.kt",
    )

    @Test
    fun `all canonical state, overlay, and control contracts are declared and adopted`() {
        val commonDir = File(androidMainDir, "presentation/common")
        val commonSrc = listOf(
            "AutamedicaComponents.kt",
            "AuStateComponents.kt",
            "AuOverlayComponents.kt",
            "AuControlComponents.kt",
        ).joinToString("\n") { File(commonDir, it).readText() }

        val requiredDeclarations = listOf(
            "fun AuLoadingState(",
            "fun AuSpinner(",
            "fun AuProgressRing(",
            "fun AuSkeletonBox(",
            "fun AuSkeletonLine(",
            "fun AuSkeletonCard(",
            "fun AuErrorState(",
            "fun AuEmptyState(",
            "fun AuQueueState(",
            "fun AuOfflineState(",
            "fun AuDisabledExplainedNotice(",
            "fun AuSuccessState(",
            "fun AuPermissionState(",
            "fun AuDialog(",
            "fun AuDestructiveConfirmDialog(",
            "fun AuSheetDragHandle(",
            "fun AuModalBottomSheet(",
            "fun AuSnackbar(",
            "fun AuSnackbarHost(",
            "fun AuSwitch(",
            "fun AuCheckbox(",
            "fun AuRadioButton(",
            "fun AuFilterChip(",
        )
        requiredDeclarations.forEach { decl ->
            assertWithMessage("Missing canonical state/overlay/control declaration: $decl")
                .that(commonSrc)
                .contains(decl)
        }

        val presentationDir = File(androidMainDir, "presentation")
        val consumerSrc = presentationDir.walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .filter { it.relativeTo(presentationDir).path !in canonicalCommonFiles }
            .joinToString("\n") { it.readText() }

        val requiredConsumers = listOf(
            "AuLoadingState(",
            "AuSpinner(",
            "AuProgressRing(",
            "AuSkeletonCard(",
            "AuErrorState(",
            "AuEmptyState(",
            "AuQueueState(",
            "AuOfflineState(",
            "AuDisabledExplainedNotice(",
            "AuSuccessState(",
            "AuPermissionState(",
            "AuDialog(",
            "AuDestructiveConfirmDialog(",
            "AuModalBottomSheet(",
            "AuSnackbarHost(",
            "AuSwitch(",
            "AuCheckbox(",
            "AuRadioButton(",
            "AuFilterChip(",
        )
        requiredConsumers.forEach { usage ->
            assertWithMessage("Canonical component has no consumer outside presentation/common: $usage")
                .that(consumerSrc)
                .contains(usage)
        }
    }

    @Test
    fun `no raw Material progress, dialogs, sheets, snackbars, or selection controls bypass canonical wrappers`() {
        val presentationDir = File(androidMainDir, "presentation")
        val forbiddenPatterns = listOf(
            "CircularProgressIndicator" to Regex("""\bCircularProgressIndicator\s*\("""),
            "AlertDialog" to Regex("""(?<!Au)\bAlertDialog\s*\("""),
            "ModalBottomSheet" to Regex("""(?<!Au)\bModalBottomSheet\s*\("""),
            "SnackbarHost" to Regex("""(?<!Au)\bSnackbarHost\s*\("""),
            "Switch" to Regex("""(?<!Au)\bSwitch\s*\("""),
            "Checkbox" to Regex("""(?<!Au)\bCheckbox\s*\("""),
            "RadioButton" to Regex("""(?<!Au)\bRadioButton\s*\("""),
            "FilterChip" to Regex("""(?<!Au)\bFilterChip\s*\("""),
        )

        val violations = mutableListOf<String>()
        presentationDir.walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .sortedBy { it.path }
            .forEach { file ->
                val relPath = file.relativeTo(presentationDir).path.replace(File.separatorChar, '/')
                if (relPath in canonicalCommonFiles) return@forEach
                file.readLines().forEachIndexed { index, line ->
                    val trimmed = line.trimStart()
                    if (trimmed.startsWith("import ") || trimmed.startsWith("//") || trimmed.startsWith("*")) {
                        return@forEachIndexed
                    }
                    forbiddenPatterns.forEach { (label, regex) ->
                        if (regex.containsMatchIn(line)) {
                            violations += "$relPath:${index + 1} [$label] -> $trimmed"
                        }
                    }
                }
            }

        assertWithMessage("Found direct Material bypasses outside canonical wrappers:\n${violations.joinToString("\n")}")
            .that(violations)
            .isEmpty()
    }

    @Test
    fun `snackbar tones and filter chip accents satisfy WCAG AA with zero navy or amber`() {
        val forbiddenDarkNavy = setOf(
            AutamedicaTokens.BrandIdentity.DeepNavy,
            Color(0xFF0A0F1D),
            Color(0xFF0F172A),
            Color(0xFF1E293B),
            Color(0xFF090E1A),
            Color(0xFF09090B),
        )

        AuSnackbarTone.entries.forEach { tone ->
            assertWithMessage("AuSnackbarTone.$tone text must satisfy WCAG AA")
                .that(contrastRatio(tone.contentColor, tone.containerColor))
                .isAtLeast(4.5)
            assertWithMessage("AuSnackbarTone.$tone action must satisfy WCAG AA")
                .that(contrastRatio(tone.actionColor, tone.containerColor))
                .isAtLeast(4.5)
            assertNotNavyOrAmber("AuSnackbarTone.$tone.containerColor", tone.containerColor, forbiddenDarkNavy)
            assertNotNavyOrAmber("AuSnackbarTone.$tone.iconTint", tone.iconTint, forbiddenDarkNavy)
        }

        AuFilterChipAccent.entries.forEach { accent ->
            assertWithMessage("AuFilterChipAccent.$accent selected text must satisfy WCAG AA")
                .that(contrastRatio(accent.selectedContentColor, accent.selectedContainerColor))
                .isAtLeast(4.5)
            assertNotNavyOrAmber("AuFilterChipAccent.$accent.selectedContainerColor", accent.selectedContainerColor, forbiddenDarkNavy)
            assertNotNavyOrAmber("AuFilterChipAccent.$accent.selectedContentColor", accent.selectedContentColor, forbiddenDarkNavy)
        }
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
