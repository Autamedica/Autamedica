package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class VademecumGuardiaTest {

    @Test
    fun extractBaselineComedicationsCombinesCrossDoctorPrescriptionsAndAnamnesisWithoutNegations() {
        val ctx = PatientActiveTreatmentContext(
            patientId = "pat-1",
            ageYears = 69,
            allergies = listOf("Alergia a Ibuprofeno / AINEs", "Sulfonamidas"),
            chronicConditions = listOf("Hipertensión arterial", "Úlcera péptica previa"),
            anamnesisMedicationsText = "Furosemida 40 mg; Niega otros; Losartán 50 mg",
            activePrescriptions = listOf(
                ActiveBaselinePrescription(
                    prescriptionId = "rx-1",
                    status = "signed",
                    items = listOf(
                        ActiveBaselinePrescriptionItem(
                            medicationName = "Losartán 50 mg",
                            genericName = "Losartán",
                            dosage = "50 mg",
                            vademecumDrugId = "DRG-LOSARTAN",
                        ),
                        ActiveBaselinePrescriptionItem(
                            medicationName = "Warfarina 5 mg",
                            genericName = "Warfarina",
                            dosage = "5 mg",
                            vademecumDrugId = "DRG-WARFARINA",
                        ),
                    ),
                )
            ),
        )

        val meds = ctx.extractBaselineComedications()
        assertThat(meds.map { it.rawName }).containsAtLeast("Losartán", "Warfarina", "Furosemida 40 mg")
        assertThat(meds.map { it.rawName }).doesNotContain("Niega otros")

        val safetyInput = ctx.deriveInitialPatientContext(diagnosisCode = "i10")
        assertThat(safetyInput.ageYears).isEqualTo(69)
        assertThat(safetyInput.allergyClasses).containsAtLeast("nsaid", "salicylate", "sulfonamide")
        assertThat(safetyInput.clinicalFlags).containsAtLeast("hypertension", "gi_ulcer_history")
        assertThat(safetyInput.cie10Codes).containsExactly("I10")
    }

    @Test
    fun guardiaDecisionTierParsesAllRpcStatusesSafely() {
        assertThat(GuardiaDecisionTier.fromRpc("contraindicated")).isEqualTo(GuardiaDecisionTier.CONTRAINDICATED)
        assertThat(GuardiaDecisionTier.fromRpc("major_action_required")).isEqualTo(GuardiaDecisionTier.MAJOR_ACTION_REQUIRED)
        assertThat(GuardiaDecisionTier.fromRpc("pending_clinical_approval")).isEqualTo(GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL)
        assertThat(GuardiaDecisionTier.fromRpc("clear")).isEqualTo(GuardiaDecisionTier.CLEAR)
        assertThat(GuardiaDecisionTier.fromRpc("unknown_value")).isEqualTo(GuardiaDecisionTier.INCOMPLETE_COVERAGE)
    }

    @Test
    fun deriveInitialPatientContextNormalizesAccentsCompoundAllergiesAndAvoidsParacetamolFalsePositive() {
        val ctx = PatientActiveTreatmentContext(
            patientId = "pat-2",
            ageYears = 61,
            allergies = listOf(
                "Alergia a Paracetamol",
                "Sulfamidas y AINEs",
                "ARA-II / Enalapril",
            ),
            chronicConditions = listOf(
                "HTA e Insuficiencia cardíaca",
                "Insuficiencia hepática crónica",
                "Sin antecedentes conocidos",
            ),
            anamnesisMedicationsText = "Sin medicación habitual; Metformina 850 mg",
        )

        val meds = ctx.extractBaselineComedications()
        assertThat(meds.map { it.rawName }).containsExactly("Metformina 850 mg")

        val input = ctx.deriveInitialPatientContext()
        assertThat(input.allergyClasses).containsAtLeast("sulfonamide", "nsaid", "salicylate", "acei", "arb")
        assertThat(input.clinicalFlags).containsAtLeast("hypertension", "heart_failure", "hepatic_impairment")

        val paracetamolOnly = PatientActiveTreatmentContext(
            patientId = "pat-3",
            allergies = listOf("Alergia a Paracetamol"),
        ).deriveInitialPatientContext()
        assertThat(paracetamolOnly.allergyClasses).isEmpty()
    }
}
