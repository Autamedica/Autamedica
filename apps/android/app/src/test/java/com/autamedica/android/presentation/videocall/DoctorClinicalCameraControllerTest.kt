package com.autamedica.android.presentation.videocall

import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.StudyType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Synthetic unit and contract tests for the #1258 clinical camera + vertical rail overlay.
 * Zero PII, zero real patient data, zero network dependencies.
 */
class DoctorClinicalCameraControllerTest {

    @Test
    fun railHasExactlyFiveClinicalFunctionsInApprovedOrder() {
        assertEquals(
            listOf(
                DoctorClinicalRailTool.GUIDE,
                DoctorClinicalRailTool.PRESCRIPTION,
                DoctorClinicalRailTool.CERTIFICATE,
                DoctorClinicalRailTool.ORDER,
                DoctorClinicalRailTool.FICHA_SOAP,
            ),
            DoctorClinicalRailTool.entries,
        )
    }

    @Test
    fun strictlyOneClinicalPanelOpenAtATimeAndTappingSameToolClosesIt() {
        var state = DoctorClinicalCameraState()
        assertNull(state.activeTool)
        assertFalse(state.isAnyClinicalPanelOpen)
        assertTrue(state.shouldShowLocalSelfPreview)

        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.PRESCRIPTION)
        assertEquals(DoctorClinicalRailTool.PRESCRIPTION, state.activeTool)
        assertTrue(state.isAnyClinicalPanelOpen)
        assertFalse(state.shouldShowLocalSelfPreview)

        // Switching to another function closes previous panel cleanly
        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.ORDER)
        assertEquals(DoctorClinicalRailTool.ORDER, state.activeTool)

        // Tapping active tool closes panel back to full-bleed patient view
        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.ORDER)
        assertNull(state.activeTool)
        assertFalse(state.isAnyClinicalPanelOpen)
        assertTrue(state.shouldShowLocalSelfPreview)
    }

    @Test
    fun switchingClinicalFunctionsPreservesAllActiveDraftsWithoutLoss() {
        var state = DoctorClinicalCameraState()
        state = DoctorClinicalCameraReducer.openTool(state, DoctorClinicalRailTool.PRESCRIPTION)
        state = state.copy(
            prescriptionDraft = state.prescriptionDraft.copy(
                medicationName = "Amoxicilina",
                dosage = "500 mg",
                diagnosis = "Faringitis bacteriana sintetica",
                instructions = "Cada 8 horas por 7 dias",
            ),
        )
        state = DoctorClinicalCameraReducer.addPrescriptionDraftItem(state)
        state = state.copy(
            prescriptionDraft = state.prescriptionDraft.copy(
                medicationName = "Ibuprofeno",
                dosage = "400 mg",
            ),
        )
        assertTrue(state.hasUnsavedDraft(DoctorClinicalRailTool.PRESCRIPTION))

        // Switch to Certificate and type draft
        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.CERTIFICATE)
        state = state.copy(
            certificateDraft = state.certificateDraft.copy(
                type = CertificateType.REPOSO_LABORAL,
                daysOfRest = 3,
                diagnosis = "Cuadro febril sintetico",
                hideDiagnosis = true,
            ),
        )

        // Switch to Order (violeta) and add practices
        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.ORDER)
        state = state.copy(
            orderDraft = state.orderDraft.copy(
                studyType = StudyType.LABORATORY,
                practiceInput = "Hemograma completo",
                diagnosis = "Control sintetico",
            ),
        )
        state = DoctorClinicalCameraReducer.addOrderPractice(state)

        // Switch to Ficha/SOAP and back to Prescription: every draft must remain intact
        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.FICHA_SOAP)
        state = DoctorClinicalCameraReducer.selectFichaSubTab(state, FichaSoapSubTab.EVOLUTION_SOAP)
        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.PRESCRIPTION)

        assertEquals(DoctorClinicalRailTool.PRESCRIPTION, state.activeTool)
        assertEquals(1, state.prescriptionDraft.items.size)
        assertEquals("Amoxicilina", state.prescriptionDraft.items.first().medicationName)
        assertEquals("Ibuprofeno", state.prescriptionDraft.medicationName)
        assertEquals("Faringitis bacteriana sintetica", state.prescriptionDraft.diagnosis)
        assertEquals(3, state.certificateDraft.daysOfRest)
        assertTrue(state.certificateDraft.hideDiagnosis)
        assertEquals(1, state.orderDraft.practices.size)
        assertEquals("Hemograma completo", state.orderDraft.practices.first().name)
        assertEquals(FichaSoapSubTab.EVOLUTION_SOAP, state.fichaSubTab)
    }

    @Test
    fun guideCollapsesToPillDuringEmissionAndExpandsCleanly() {
        var state = DoctorClinicalCameraState()
        assertFalse(state.isGuideCollapsedToPill)

        for (emittingTool in listOf(
            DoctorClinicalRailTool.PRESCRIPTION,
            DoctorClinicalRailTool.CERTIFICATE,
            DoctorClinicalRailTool.ORDER,
            DoctorClinicalRailTool.FICHA_SOAP,
        )) {
            state = DoctorClinicalCameraReducer.openTool(state, emittingTool)
            assertTrue("Guide must collapse into pill when $emittingTool is open", state.isGuideCollapsedToPill)
        }

        // Expanding guide replaces emitting panel (still 1 panel at a time) and hides pill
        state = DoctorClinicalCameraReducer.openTool(state, DoctorClinicalRailTool.GUIDE)
        assertEquals(DoctorClinicalRailTool.GUIDE, state.activeTool)
        assertFalse(state.isGuideCollapsedToPill)
    }

    @Test
    fun secondaryMediaTrayStartsCollapsedAndAutoCollapsesWhenClinicalToolSelected() {
        var state = DoctorClinicalCameraState()
        assertFalse(state.isMediaTrayExpanded)

        state = DoctorClinicalCameraReducer.toggleMediaTray(state)
        assertTrue(state.isMediaTrayExpanded)

        state = DoctorClinicalCameraReducer.selectTool(state, DoctorClinicalRailTool.GUIDE)
        assertFalse(state.isMediaTrayExpanded)
        assertEquals(DoctorClinicalRailTool.GUIDE, state.activeTool)
    }

    @Test
    fun orderPracticeAdditionDeduplicatesCaseInsensitivelyAndSupportsRemoval() {
        var state = DoctorClinicalCameraState(
            orderDraft = InCallOrderDraft(practiceInput = "  Glucemia  "),
        )
        state = DoctorClinicalCameraReducer.addOrderPractice(state)
        assertEquals(1, state.orderDraft.practices.size)
        assertEquals("Glucemia", state.orderDraft.practices.first().name)
        assertEquals("", state.orderDraft.practiceInput)

        // Duplicate entry is ignored
        state = state.copy(orderDraft = state.orderDraft.copy(practiceInput = "glucemia"))
        state = DoctorClinicalCameraReducer.addOrderPractice(state)
        assertEquals(1, state.orderDraft.practices.size)

        // Remove works cleanly and out-of-bounds is a safe no-op
        state = DoctorClinicalCameraReducer.removeOrderPractice(state, 99)
        assertEquals(1, state.orderDraft.practices.size)
        state = DoctorClinicalCameraReducer.removeOrderPractice(state, 0)
        assertTrue(state.orderDraft.practices.isEmpty())
    }

    @Test
    fun prescriptionItemRemovalWorksCleanly() {
        var state = DoctorClinicalCameraState(
            prescriptionDraft = InCallPrescriptionDraft(
                medicationName = "Paracetamol",
                dosage = "1 g",
            ),
        )
        state = DoctorClinicalCameraReducer.addPrescriptionDraftItem(state)
        assertEquals(1, state.prescriptionDraft.items.size)
        assertEquals("", state.prescriptionDraft.medicationName)

        state = DoctorClinicalCameraReducer.removePrescriptionDraftItem(state, 0)
        assertTrue(state.prescriptionDraft.items.isEmpty())
    }

    @Test
    fun patientQuickFactsNeverExposesAnamnesisPercentage() {
        val uiState = VideoCallUiState(
            isDoctor = true,
            patientClinicalContext = PatientClinicalContext(
                hasAnamnesis = true,
                ageYears = 42,
                allergies = listOf("Penicilina"),
                chronicDiseases = listOf("Hipertension"),
                medications = "Enalapril 10 mg",
                anamnesisCompletion = 85,
            ),
        )

        val facts = uiState.patientQuickFacts
        assertTrue(facts.any { it.contains("42") })
        assertTrue(facts.any { it.contains("Penicilina") })
        assertFalse(
            "Anamnese/Anamnesis percentage must never appear in #1258 UI",
            facts.any { it.contains("Anamnes", ignoreCase = true) || it.contains("85%") },
        )
    }

    @Test
    fun clinicalCameraOverlayContainsNoForbiddenNavyCyanAmberOrInventedCopy() {
        val overlayFile = locateMainSource(
            "java/com/autamedica/android/presentation/videocall/components/DoctorClinicalCameraOverlay.kt",
        )
        val panelsFile = locateMainSource(
            "java/com/autamedica/android/presentation/videocall/components/DoctorClinicalGlassPanels.kt",
        )
        val topBarFile = locateMainSource(
            "java/com/autamedica/android/presentation/videocall/components/CallTopBar.kt",
        )

        val combined = listOf(overlayFile, panelsFile, topBarFile).joinToString("\n") { it.readText() }
        val forbidden = listOf(
            "0xA80F172A",
            "0xFFFBBF24",
            "Anamnese 85%",
            "Anamnesis 85%",
            "AuNavy",
            "DeepNavy",
            "AuCyan",
            "BrandCyan",
        )
        for (token in forbidden) {
            assertFalse(
                "Forbidden token '$token' found in clinical camera UI",
                combined.contains(token),
            )
        }
    }

    private fun locateMainSource(relativePath: String): File {
        val candidates = listOf(
            File("src/main/$relativePath"),
            File("app/src/main/$relativePath"),
            File("apps/android/app/src/main/$relativePath"),
        )
        return candidates.firstOrNull { it.exists() }
            ?: error("Could not locate $relativePath from ${File(".").absolutePath}")
    }
}
