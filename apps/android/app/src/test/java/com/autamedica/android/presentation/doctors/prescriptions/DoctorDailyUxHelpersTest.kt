package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorDailyUxHelpersTest {

    @Test
    fun `only CONTRAINDICATED and MAJOR cards default to expanded`() {
        assertThat(SafetyAlertKind.CONTRAINDICATED.isDefaultExpandedAlert()).isTrue()
        assertThat(SafetyAlertKind.MAJOR.isDefaultExpandedAlert()).isTrue()
        assertThat(SafetyAlertKind.MODERATE.isDefaultExpandedAlert()).isFalse()
        assertThat(SafetyAlertKind.DUPLICATION.isDefaultExpandedAlert()).isFalse()
        assertThat(SafetyAlertKind.ADR.isDefaultExpandedAlert()).isFalse()
    }

    @Test
    fun `only ADR alerts render as compact single-line rows when collapsed`() {
        assertThat(SafetyAlertKind.ADR.isCompactRowAlert()).isTrue()
        assertThat(SafetyAlertKind.CONTRAINDICATED.isCompactRowAlert()).isFalse()
        assertThat(SafetyAlertKind.MAJOR.isCompactRowAlert()).isFalse()
        assertThat(SafetyAlertKind.MODERATE.isCompactRowAlert()).isFalse()
        assertThat(SafetyAlertKind.DUPLICATION.isCompactRowAlert()).isFalse()
    }

    @Test
    fun `buildClinicalContextSummaryParts returns empty list when no context is configured`() {
        val parts = buildClinicalContextSummaryParts(
            context = GuardiaPatientContextInput(),
            comedicationCount = 0,
            pregnantLabel = "Gestação",
            lactatingLabel = "Lactação",
            hepaticLabel = "Insuf. Hepática",
            egfrFormatter = { "TFG $it" },
            comedCountFormatter = { "$it medicações" },
        )

        assertThat(parts).isEmpty()
    }

    @Test
    fun `buildClinicalContextSummaryParts formats active flags renal clearance and comedications in order`() {
        val parts = buildClinicalContextSummaryParts(
            context = GuardiaPatientContextInput(
                isPregnant = true,
                isLactating = true,
                hepaticChildPugh = "severe",
                egfrMlMin = 42.0,
            ),
            comedicationCount = 2,
            pregnantLabel = "Embarazo",
            lactatingLabel = "Lactancia",
            hepaticLabel = "Insuf. Hepática",
            egfrFormatter = { "TFG $it" },
            comedCountFormatter = { "$it medicaciones" },
        )

        assertThat(parts).containsExactly(
            "Embarazo",
            "Lactancia",
            "Insuf. Hepática",
            "TFG 42",
            "2 medicaciones",
        ).inOrder()
    }

    @Test
    fun `clinicalSeverityLabelRes maps every severity value to a localized resource`() {
        val expected = mapOf(
            ClinicalSeverity.CONTRAINDICATED to R.string.rx_vademecum_severity_contraindicated,
            ClinicalSeverity.HIGH to R.string.rx_vademecum_severity_high,
            ClinicalSeverity.MODERATE to R.string.rx_vademecum_severity_moderate,
            ClinicalSeverity.LOW to R.string.rx_vademecum_severity_low,
            ClinicalSeverity.NONE to R.string.rx_vademecum_severity_none,
        )

        ClinicalSeverity.entries.forEach { severity ->
            assertThat(clinicalSeverityLabelRes(severity)).isEqualTo(expected[severity])
        }
    }

    @Test
    fun `filterDrugSuggestionsFuzzy matches accents typos and transpositions`() {
        val catalog = listOf(
            "Amoxicilina 500 mg",
            "Ibuprofeno 400 mg",
            "Losartán 50 mg",
            "Paracetamol 500 mg",
        )

        assertThat(filterDrugSuggestionsFuzzy("losartan", catalog)).contains("Losartán 50 mg")
        assertThat(filterDrugSuggestionsFuzzy("amoxiclina", catalog).first()).isEqualTo("Amoxicilina 500 mg")
        assertThat(filterDrugSuggestionsFuzzy("ibuprofeon", catalog).first()).isEqualTo("Ibuprofeno 400 mg")
        assertThat(filterDrugSuggestionsFuzzy("paracetmol", catalog).first()).isEqualTo("Paracetamol 500 mg")
    }

    @Test
    fun `suggestTypoCorrectedQuery recovers misspelled drug stem without altering valid queries`() {
        assertThat(suggestTypoCorrectedQuery("amoxiclina")).isEqualTo("Amoxicilina")
        assertThat(suggestTypoCorrectedQuery("ibuprofeon")).isEqualTo("Ibuprofeno")
        assertThat(suggestTypoCorrectedQuery("amoxicilina")).isNull()
        assertThat(suggestTypoCorrectedQuery("ab")).isNull()
    }

    @Test
    fun `toggleRecommendationInInstructions adds removes and detects recommendations cleanly`() {
        val added = toggleRecommendationInInstructions("", "Con comidas")
        assertThat(added).isEqualTo("Con comidas")
        assertThat(hasRecommendationSelected(added, "con comidas")).isTrue()

        val withSecond = toggleRecommendationInInstructions(added, "Con abundante agua")
        assertThat(withSecond).isEqualTo("Con comidas · Con abundante agua")

        val removed = toggleRecommendationInInstructions(withSecond, "Con comidas")
        assertThat(removed).isEqualTo("Con abundante agua")
        assertThat(hasRecommendationSelected(removed, "Con comidas")).isFalse()
    }

    @Test
    fun `formatPosologyPreview joins only non blank segments`() {
        assertThat(
            formatPosologyPreview(
                dosage = "500 mg",
                frequency = "Cada 8 horas",
                duration = "Por 7 días",
                instructions = "Con comidas",
            ),
        ).isEqualTo("500 mg · Cada 8 horas · Por 7 días · Con comidas")

        assertThat(formatPosologyPreview("500 mg", "", "Por 5 días", "")).isEqualTo("500 mg · Por 5 días")
    }
}
