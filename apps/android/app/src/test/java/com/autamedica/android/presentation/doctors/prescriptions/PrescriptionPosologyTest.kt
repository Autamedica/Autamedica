package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.R
import com.google.common.truth.Truth.assertThat
import java.util.Locale
import org.junit.Test

class PrescriptionPosologyTest {
    private fun suggestions(presentation: String?, reference: String): VademecumDosingPrefill =
        parseVademecumAdultDosing(reference, locale = Locale.forLanguageTag("es-AR")).forPresentation(presentation)

    @Test
    fun `dose hints come from the presentation even without a monograph`() {
        assertThat(doseForm("0.5% sol.oft.x 10 ml").placeholder).isEqualTo(R.string.rx_dose_drops)
        assertThat(doseForm("Gotas oftálmicas")).isEqualTo(DoseForm.DROPS)
        assertThat(doseForm("10 MG COMP. X 30")).isEqualTo(DoseForm.TABLET)
        assertThat(doseForm("Cápsulas x 30")).isEqualTo(DoseForm.CAPSULE)
        assertThat(doseForm("Jarabe x 100 mL")).isEqualTo(DoseForm.ORAL_LIQUID)
        assertThat(doseForm("Crema 1% x 30 g")).isEqualTo(DoseForm.TOPICAL)
        assertThat(doseForm("Inhalador x 120 dosis")).isEqualTo(DoseForm.INHALER)
        assertThat(doseForm("Sol. iny. IM")).isEqualTo(DoseForm.INJECTION)
        assertThat(doseForm("10 mL").placeholder).isEqualTo(R.string.doctor_create_rx_dosage_placeholder)
    }

    @Test
    fun `only the explicit administered amount is suggested for matching presentations`() {
        val examples = listOf(
            Triple("10 mg comp. x 30", "10 mg VO", "10 mg"),
            Triple("10 mg cápsulas x 30", "1 cápsula de 10 mg VO", "1 cápsula"),
            Triple("0.5% sol.oft.x 10 ml", "1 gota de 0,5% en cada ojo", "1 gota"),
            Triple("Jarabe 20 mg/5 mL x 100 mL", "5 mL (20 mg/5 mL) VO", "5 mL"),
            Triple("Crema 1% x 30 g", "1 aplicación de 1% tópica", "1 aplicación"),
            Triple("Inhalador 10 mcg/dosis x 120 dosis", "2 disparos de 10 mcg/dosis", "2 disparos"),
            Triple("10 mg sol. iny. IM", "10 mg IM", "10 mg"),
        )
        examples.forEach { (presentation, amount, expected) ->
            val regimen = "$amount cada 12 h."
            val prefill = suggestions(presentation, regimen)
            assertThat(prefill).isEqualTo(VademecumDosingPrefill(expected, "Cada 12 horas", "", regimen))
        }
    }

    @Test
    fun `missing information and conflicting form route or strength discard the whole suggestion`() {
        val incompatible = listOf(
            null to "500 mg VO",
            "500 mg x 30" to "500 mg VO",
            "0.5% sol.oft.x 10 ml" to "500 mg VO",
            "0.5% sol.oft.x 10 ml" to "1 g",
            "0.5% sol.oft.x 10 ml" to "1 comprimido",
            "0.5% sol.oft.x 10 ml" to "1 gota de 0.5% oral",
            "0.5% sol.oft.x 10 ml" to "1 gota de 1% oftálmica",
            "Jarabe 20 mg/5 mL x 100 mL" to "20 mg VO",
            "Jarabe 20 mg/5 mL x 100 mL" to "20 mg/5 mL VO",
            "Crema x 30 g" to "30 g",
            "10 mg comp. x 30" to "10 mg IV",
            "10 mg comp. x 30" to "20 mg VO",
            "10 mg comp. x 30" to "10 mcg VO",
            "10 mg comp. x 30" to "10 mg/kg",
            "10 mg comp. x 30" to "10 a 20 mg VO",
            "10 mg comp. x 30" to "10 mg VO o 20 mg IV",
            "10 mg comp. x 30" to "1 cápsula de 10 mg",
            "10 mg + 20 mg comp. x 30" to "10 mg VO",
            "5/10 mg comp. x 30" to "10 mg VO",
            "10 mg sol. iny. IM" to "10 mg IV",
            "10 mg sol. iny. IM" to "10 mg VO",
        )
        incompatible.forEach { (presentation, amount) ->
            assertThat(suggestions(presentation, "$amount cada 8 h por 5 días")).isEqualTo(VademecumDosingPrefill())
        }
        assertThat(suggestions("10 mg comp. x 30", "10 mg VO cada 8 a 12 h")).isEqualTo(VademecumDosingPrefill())
    }
}
