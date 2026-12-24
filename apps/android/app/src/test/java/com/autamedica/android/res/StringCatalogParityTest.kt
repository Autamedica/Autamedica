package com.autamedica.android.res

import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class StringCatalogParityTest {

    private val resDir: File by lazy {
        listOf(
            File("src/main/res"),
            File("app/src/main/res"),
            File("apps/android/app/src/main/res"),
        ).first { it.exists() }
    }

    @Test
    fun `pt and pt-rBR catalogs have 100 percent key parity with base values`() {
        val base = loadStrings(File(resDir, "values"))
        val pt = loadStrings(File(resDir, "values-pt"))
        val ptBr = loadStrings(File(resDir, "values-pt-rBR"))

        assertWithMessage("Missing keys in values-pt")
            .that(base.keys - pt.keys)
            .isEmpty()
        assertWithMessage("Extra keys in values-pt")
            .that(pt.keys - base.keys)
            .isEmpty()

        assertWithMessage("Missing keys in values-pt-rBR")
            .that(base.keys - ptBr.keys)
            .isEmpty()
        assertWithMessage("Extra keys in values-pt-rBR")
            .that(ptBr.keys - base.keys)
            .isEmpty()
    }

    @Test
    fun `format specifiers match base across es, es-rAR, pt and pt-rBR`() {
        val base = loadStrings(File(resDir, "values"))
        val placeholderRegex = Regex("""%\d+\$[sd]""")

        listOf("values-es", "values-es-rAR", "values-pt", "values-pt-rBR").forEach { localeDir ->
            val localized = loadStrings(File(resDir, localeDir))
            assertWithMessage("Orphan keys in $localeDir not present in base values")
                .that(localized.keys - base.keys)
                .isEmpty()
            localized.forEach { (key, value) ->
                val baseValue = base[key] ?: return@forEach
                val basePlaceholders = placeholderRegex.findAll(baseValue).map { it.value }.sorted().toList()
                val locPlaceholders = placeholderRegex.findAll(value).map { it.value }.sorted().toList()
                assertWithMessage("Format specifier mismatch for $localeDir/$key")
                    .that(locPlaceholders)
                    .isEqualTo(basePlaceholders)
            }
        }
    }

    @Test
    fun `pt and pt-rBR catalogs do not leak Spanish voseo verbs`() {
        val accentedVoseoRegex = Regex(
            """\b(completá|tocá|elegí|ingresá|podés|tenés|abrí|solicitá|actualizá)\b""",
            RegexOption.IGNORE_CASE,
        )
        listOf("values-pt", "values-pt-rBR").forEach { localeDir ->
            val localized = loadStrings(File(resDir, localeDir))
            localized.forEach { (key, value) ->
                assertWithMessage("Spanish voseo leak in %s/%s: %s", localeDir, key, value)
                    .that(accentedVoseoRegex.containsMatchIn(value))
                    .isFalse()
            }
        }
    }

    @Test
    fun `dispatch notification keys are localized in pt and pt-rBR`() {
        val requiredKeys = listOf(
            "notification_dispatch_channel",
            "notification_dispatch_title",
            "notification_dispatch_title_default",
            "notification_dispatch_text",
            "notification_dispatch_offer_title",
            "notification_dispatch_offer_text",
            "notification_dispatch_accept",
            "notification_dispatch_decline",
        )
        val base = loadStrings(File(resDir, "values"))
        val pt = loadStrings(File(resDir, "values-pt"))
        val ptBr = loadStrings(File(resDir, "values-pt-rBR"))

        requiredKeys.forEach { key ->
            assertThat(base[key]).isNotEmpty()
            assertThat(pt[key]).isNotEmpty()
            assertThat(ptBr[key]).isNotEmpty()
            assertThat(ptBr[key]).isNotEqualTo(base[key])
        }
    }

    @Test
    fun `pt and pt-rBR non-AR strings do not leak Argentine regulatory copy`() {
        val arRegulatoryRegex = Regex(
            """\b(decreto\s*63|cuir|sisa|refeps|ley\s*27\.?553|lei\s*27\.?553|matr[ií]cula\s+nacional|matr[ií]cula\s+provincial)\b""",
            RegexOption.IGNORE_CASE,
        )

        listOf("values-pt", "values-pt-rBR").forEach { localeDir ->
            val localized = loadStrings(File(resDir, localeDir))
            localized.forEach { (key, value) ->
                val isExplicitArKey = key.contains("_ar", ignoreCase = true) ||
                    key.startsWith("renaper_") ||
                    key.contains("refeps", ignoreCase = true) ||
                    key == "reg_eligibility_sisa_pending"
                if (!isExplicitArKey) {
                    assertWithMessage("Argentine regulatory leak in %s/%s: %s", localeDir, key, value)
                        .that(arRegulatoryRegex.containsMatchIn(value))
                        .isFalse()
                }
            }
        }
    }

    private fun loadStrings(folder: File): Map<String, String> {
        val result = linkedMapOf<String, String>()
        val factory = DocumentBuilderFactory.newInstance()
        folder.listFiles { f -> f.isFile && f.extension == "xml" }
            ?.sortedBy { it.name }
            ?.forEach { file ->
                val doc = factory.newDocumentBuilder().parse(file)
                val nodes = doc.getElementsByTagName("string")
                for (i in 0 until nodes.length) {
                    val el = nodes.item(i) as? Element ?: continue
                    if (el.getAttribute("translatable") == "false") continue
                    val name = el.getAttribute("name")
                    if (name.isNotBlank()) {
                        result[name] = el.textContent.orEmpty()
                    }
                }
            }
        return result
    }
}
