package com.autamedica.android.presentation.theme

import androidx.compose.ui.unit.dp
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File

class IconographyAndNavigationContractTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `presentation uses only Rounded and Outlined Material icon families`() {
        val presentationDir = File(androidMainDir, "presentation")
        val forbiddenUsageRegex = Regex("""\bIcons\.(AutoMirrored\.)?(Default|Filled|Sharp|TwoTone)\.[A-Za-z0-9_]+""")
        val forbiddenImportRegex = Regex("""^\s*import\s+androidx\.compose\.material\.icons\.(automirrored\.)?(filled|sharp|twotone)\.""")

        val violations = mutableListOf<String>()
        presentationDir.walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .sortedBy { it.path }
            .forEach { file ->
                val relPath = file.relativeTo(presentationDir).path
                file.readLines().forEachIndexed { index, line ->
                    val lineNumber = index + 1
                    if (forbiddenImportRegex.containsMatchIn(line) || forbiddenUsageRegex.containsMatchIn(line)) {
                        violations += "$relPath:$lineNumber -> ${line.trim()}"
                    }
                }
            }

        assertWithMessage("Found non-Rounded/Outlined Material icons in presentation:\n${violations.joinToString("\n")}")
            .that(violations)
            .isEmpty()
    }

    @Test
    fun `main bottom navigation uses 24dp IconNav and sober sky celeste active styling for patient and doctor`() {
        assertThat(AutamedicaTokens.Sizing.IconNav).isEqualTo(24.dp)

        val mainSrc = File(androidMainDir, "presentation/main/MainScreen.kt").readText()

        assertThat(mainSrc).contains("Modifier.size(AutamedicaTokens.Sizing.IconNav)")
        assertThat(mainSrc).doesNotContain("Modifier.size(23.dp)")
        assertThat(mainSrc).contains("selectedIconColor = AutamedicaTokens.Colors.SkyAction")
        assertThat(mainSrc).contains("selectedTextColor = AutamedicaTokens.Colors.SkyAction")
        assertThat(mainSrc).contains("indicatorColor = AutamedicaTokens.Colors.RxSurface")
        assertThat(mainSrc).doesNotContain("AutamedicaTokens.Colors.CertificateText")
        assertThat(mainSrc).doesNotContain("AutamedicaTokens.Colors.CertificateTint")
        assertThat(mainSrc).doesNotContain("AutamedicaTokens.Colors.OrdersText")
        assertThat(mainSrc).doesNotContain("AutamedicaTokens.Colors.OrdersSurface")

        // Preserve patient and doctor navigation destinations & labels
        listOf(
            "R.string.nav_patient_home",
            "R.string.nav_patient_consult",
            "R.string.nav_patient_prescriptions",
            "R.string.nav_patient_profile",
            "R.string.doctor_tab_home",
            "R.string.doctor_tab_prescriptions",
            "R.string.doctor_tab_patients",
            "R.string.doctor_tab_profile",
        ).forEach { labelRef ->
            assertWithMessage("Missing bottom navigation tab label: $labelRef")
                .that(mainSrc)
                .contains(labelRef)
        }
    }
}
