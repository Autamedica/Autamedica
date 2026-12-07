package com.autamedica.android.presentation.videocall.components

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale

class SoapEvolutionLocalizationTest {

    @Test
    fun localizedCommonCie10DiagnosesReturnsPortugueseDescriptionsForBrazilLocale() {
        val ptList = localizedCommonCie10Diagnoses(Locale("pt", "BR"))
        val esList = localizedCommonCie10Diagnoses(Locale("es", "AR"))

        assertEquals(esList.map { it.code }, ptList.map { it.code })
        assertEquals("Hipertensão essencial", ptList.first { it.code == "I10" }.description)
        assertEquals("Enxaqueca", ptList.first { it.code == "G43" }.description)
        assertEquals("Dor lombar baixa", ptList.first { it.code == "M54.5" }.description)
        assertEquals("Tosse", ptList.first { it.code == "R05" }.description)

        val spanishLeaks = listOf("Hipertensión", "Migraña", "Lumbago", "Fiebre", "Infección", "Trastorno")
        ptList.forEach { item ->
            spanishLeaks.forEach { leak ->
                assertFalse(
                    "Portuguese CID-10 item ${item.code} leaked Spanish term '$leak': ${item.description}",
                    item.description.contains(leak, ignoreCase = true),
                )
            }
        }
    }

    @Test
    fun localizedCommonCie10DiagnosesReturnsSpanishDescriptionsForArgentinaLocale() {
        val esList = localizedCommonCie10Diagnoses(Locale("es", "AR"))
        assertTrue(esList.isNotEmpty())
        assertEquals("Hipertensión esencial", esList.first { it.code == "I10" }.description)
        assertEquals("Migraña", esList.first { it.code == "G43" }.description)
    }
}
