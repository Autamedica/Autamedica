package com.autamedica.android.domain.model

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CallClinicalGuidanceI18nTest {

    @Test
    fun `shouldUsePortuguese prioritizes explicit country code over device locale`() {
        assertTrue(CallClinicalGuidanceBuilder.shouldUsePortuguese(countryCode = "BR", languageTag = "es"))
        assertTrue(CallClinicalGuidanceBuilder.shouldUsePortuguese(countryCode = "br", languageTag = "en"))
        assertFalse(CallClinicalGuidanceBuilder.shouldUsePortuguese(countryCode = "AR", languageTag = "pt"))
        assertTrue(CallClinicalGuidanceBuilder.shouldUsePortuguese(countryCode = null, languageTag = "pt"))
        assertFalse(CallClinicalGuidanceBuilder.shouldUsePortuguese(countryCode = null, languageTag = "es"))
    }

    @Test
    fun `brazil clinical guidance generates portuguese questions and red flags without spanish leakage`() {
        val context = PatientClinicalContext(
            chiefComplaint = "Dor / mal-estar",
            allergies = listOf("Dipirona"),
            chronicDiseases = listOf("Hipertensão"),
            medications = "Losartana 50mg",
            hasAnamnesis = true,
        )

        val guidance = CallClinicalGuidanceBuilder.fromLocalContext(
            context = context,
            appointmentNotes = null,
            preconsultationReason = "Dor / mal-estar",
            countryCode = "BR",
        )

        assertTrue(guidance.redFlags.any { it == "Medicação atual: Losartana 50mg" })
        assertTrue(guidance.redFlags.none { it.contains("Medicación") })
        assertTrue(guidance.suggestedQuestions.isNotEmpty())
        assertTrue(
            guidance.suggestedQuestions.any {
                it.question.contains("Antes de prescrever medicamentos: confirmar alergias")
            },
        )
        assertTrue(
            guidance.suggestedQuestions.any {
                it.question == "Desde quando e como evoluiu o sintoma principal?"
            },
        )
        assertTrue(guidance.suggestedQuestions.none { it.question.contains("¿") })
        assertTrue(guidance.suggestedQuestions.none { it.question.contains("síntoma") })
    }

    @Test
    fun `brazil clinical guidance matches portuguese symptom keywords`() {
        val headache = CallClinicalGuidanceBuilder.fromLocalContext(
            context = null,
            appointmentNotes = null,
            preconsultationReason = "Dor de cabeça intensa",
            countryCode = "BR",
        )
        assertTrue(headache.suggestedQuestions.any { it.question.contains("rigidez de nuca") && it.priority == "critical" })
        assertTrue(headache.suggestedQuestions.none { it.question.contains("¿") })

        val dyspnea = CallClinicalGuidanceBuilder.fromLocalContext(
            context = null,
            appointmentNotes = null,
            preconsultationReason = "Falta de ar aos esforços",
            countryCode = "BR",
        )
        assertTrue(dyspnea.suggestedQuestions.any { it.question.contains("Asma/DPOC") })
    }

    @Test
    fun `argentina clinical guidance keeps spanish questions and red flags`() {
        val context = PatientClinicalContext(
            chiefComplaint = "Dolor general",
            medications = "Enalapril 10mg",
            hasAnamnesis = true,
        )

        val guidance = CallClinicalGuidanceBuilder.fromLocalContext(
            context = context,
            appointmentNotes = null,
            preconsultationReason = "Dolor general",
            countryCode = "AR",
        )

        assertTrue(guidance.redFlags.any { it == "Medicación actual: Enalapril 10mg" })
        assertTrue(
            guidance.suggestedQuestions.any {
                it.question == "¿Desde cuándo y cómo evolucionó el síntoma principal?"
            },
        )
    }
}
