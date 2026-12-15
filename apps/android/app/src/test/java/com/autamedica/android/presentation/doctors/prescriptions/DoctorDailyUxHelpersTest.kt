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
}
