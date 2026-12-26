package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.ActiveBaselinePrescription
import com.autamedica.android.domain.model.ActiveBaselinePrescriptionItem
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalEvaluationScope
import com.autamedica.android.domain.model.ClinicalEvidenceTrace
import com.autamedica.android.domain.model.ClinicalInteractionStatus
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.GuardiaContextAlert
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaInteractionAlert
import com.autamedica.android.domain.model.GuardiaJustifiedAlternative
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenEvaluationRequest
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.google.common.truth.Truth.assertThat
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorPrescriptionsViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var fakeRepository: FakeDoctorPrescriptionRepository
    private lateinit var viewModel: DoctorPrescriptionsViewModel

    private val samplePrescriptions = listOf(
        Prescription(
            id = "rx-101",
            status = "signed",
            cuir = "AR-MD-1A2B-C3D4E5",
            signedPdfUrl = "https://storage.autamedica.com/rx101.pdf",
            qrCodeContent = "https://autamedica.com/verify/AR-MD-1A2B-C3D4E5",
            medicationName = "Losartán 50 mg",
            dosage = "50 mg",
            frequency = "Cada 12 horas",
            instructions = "Con abundante agua",
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            createdAt = "2026-09-10T14:00:00Z",
            countryCode = "AR",
            duration = "Por 30 días",
            diagnosis = "I10 - Hipertensión esencial",
            patientName = "Carlos Tévez",
            patientDni = "33123456",
            items = listOf(
                PrescriptionItem(
                    medicationName = "Losartán 50 mg",
                    dosage = "50 mg",
                    frequency = "Cada 12 horas",
                    duration = "Por 30 días"
                )
            ),
        ),
        Prescription(
            id = "rx-102",
            status = "dispensed",
            cuir = "AR-MD-2B3C-D4E5F6",
            signedPdfUrl = null,
            qrCodeContent = "https://autamedica.com/verify/AR-MD-2B3C-D4E5F6",
            medicationName = "Amoxicilina 500 mg",
            dosage = "500 mg",
            frequency = "Cada 8 horas",
            instructions = "Tomar junto a las comidas",
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            createdAt = "2026-09-05T10:00:00Z",
            countryCode = "AR",
            duration = "Por 7 días",
            diagnosis = "J02.9 - Faringitis aguda",
            patientName = "Lionel Messi",
            patientDni = "30987654",
            items = listOf(
                PrescriptionItem(
                    medicationName = "Amoxicilina 500 mg",
                    dosage = "500 mg",
                    frequency = "Cada 8 horas",
                    duration = "Por 7 días"
                )
            ),
        ),
        Prescription(
            id = "rx-103",
            status = "cancelled",
            cuir = "AR-MD-3C4D-E5F6A7",
            signedPdfUrl = null,
            qrCodeContent = null,
            medicationName = "Clonazepam 0.5 mg",
            dosage = "0.5 mg",
            frequency = "Antes de dormir",
            instructions = "Uso condicionado",
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            createdAt = "2026-08-20T18:00:00Z",
            countryCode = "AR",
            duration = "Por 15 días",
            diagnosis = "F41.1 - Ansiedad generalizada",
            patientName = "Ángel Di María",
            patientDni = "32456789",
        ),
    )

    private val samplePatients = listOf(
        PrescriptionPatientItem(
            patientId = "pat-1",
            fullName = "Carlos Tévez",
            dni = "33123456",
            birthDate = "1984-02-05"
        ),
        PrescriptionPatientItem(
            patientId = "pat-2",
            fullName = "Lionel Messi",
            dni = "30987654",
            birthDate = "1987-06-24"
        ),
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeRepository = FakeDoctorPrescriptionRepository(
            prescriptions = samplePrescriptions.toMutableList(),
            patients = samplePatients
        )
        viewModel = DoctorPrescriptionsViewModel(fakeRepository)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun initialStateLoadsPrescriptionsAndComputesMetrics() = runTest {
        val state = viewModel.uiState.value
        assertThat(state.isLoading).isFalse()
        assertThat(state.prescriptions).hasSize(3)
        assertThat(state.totalCount).isEqualTo(3)
        assertThat(state.activeCount).isEqualTo(1)
        assertThat(state.draftCount).isEqualTo(0)
        assertThat(state.dispensedCount).isEqualTo(1)
        assertThat(state.expiredCount).isEqualTo(0)
        assertThat(state.pendingCount).isEqualTo(0)
        assertThat(state.cancelledCount).isEqualTo(1)
        assertThat(
            state.activeCount + state.draftCount + state.dispensedCount +
                state.expiredCount + state.pendingCount + state.cancelledCount,
        ).isEqualTo(state.totalCount)
        assertThat(state.filteredPrescriptions).hasSize(3)
    }

    @Test
    fun mixedPrescriptionStatusesSumHonestlyToTotalAndFilterExactly() = runTest {
        val mixed = samplePrescriptions + listOf(
            Prescription(
                id = "rx-draft-1",
                status = "draft",
                cuir = null,
                signedPdfUrl = null,
                qrCodeContent = null,
                medicationName = "Paracetamol 500 mg",
                dosage = "500 mg",
                frequency = "A cada 8 horas",
                instructions = "Com alimentos",
                doctorName = "Dr. Sintetico",
                doctorLicense = "CRM-SP 000001",
                createdAt = "2026-12-19T10:00:00Z",
                countryCode = "BR",
                patientName = "Ana Silva",
            ),
            Prescription(
                id = "rx-draft-2",
                status = "draft",
                cuir = null,
                signedPdfUrl = null,
                qrCodeContent = null,
                medicationName = "Dipirona 500 mg",
                dosage = "500 mg",
                frequency = "A cada 6 horas",
                instructions = "Se dor",
                doctorName = "Dr. Sintetico",
                doctorLicense = "CRM-SP 000001",
                createdAt = "2026-12-20T10:00:00Z",
                countryCode = "BR",
                patientName = "Bruno Costa",
            ),
            Prescription(
                id = "rx-expired-1",
                status = "expired",
                cuir = "BR-RX-EXP-001",
                signedPdfUrl = "https://storage.autamedica.com/exp.pdf",
                qrCodeContent = null,
                medicationName = "Omeprazol 20 mg",
                dosage = "20 mg",
                frequency = "1x ao dia",
                instructions = "Em jejum",
                doctorName = "Dr. Sintetico",
                doctorLicense = "CRM-SP 000001",
                createdAt = "2026-10-01T10:00:00Z",
                countryCode = "BR",
                patientName = "Carla Souza",
            ),
            Prescription(
                id = "rx-pending-1",
                status = "signed",
                cuir = "BR-RX-PEND-001",
                signedPdfUrl = null,
                qrCodeContent = null,
                medicationName = "Metformina 850 mg",
                dosage = "850 mg",
                frequency = "12/12h",
                instructions = "Com refeição",
                doctorName = "Dr. Sintetico",
                doctorLicense = "CRM-SP 000001",
                createdAt = "2026-12-21T10:00:00Z",
                countryCode = "BR",
                patientName = "Diego Lima",
            ),
        )
        val vm = DoctorPrescriptionsViewModel(
            FakeDoctorPrescriptionRepository(
                prescriptions = mixed.toMutableList(),
                patients = samplePatients,
            ),
        )

        val state = vm.uiState.value
        assertThat(state.totalCount).isEqualTo(7)
        assertThat(state.activeCount).isEqualTo(1)
        assertThat(state.draftCount).isEqualTo(2)
        assertThat(state.dispensedCount).isEqualTo(1)
        assertThat(state.expiredCount).isEqualTo(1)
        assertThat(state.pendingCount).isEqualTo(1)
        assertThat(state.cancelledCount).isEqualTo(1)
        assertThat(
            state.activeCount + state.draftCount + state.dispensedCount +
                state.expiredCount + state.pendingCount + state.cancelledCount,
        ).isEqualTo(state.totalCount)

        vm.onStatusFilterChanged("borrador")
        assertThat(vm.uiState.value.filteredPrescriptions.map { it.id })
            .containsExactly("rx-draft-1", "rx-draft-2")

        vm.onStatusFilterChanged("vencida")
        assertThat(vm.uiState.value.filteredPrescriptions.map { it.id })
            .containsExactly("rx-expired-1")

        vm.onStatusFilterChanged("pendiente")
        assertThat(vm.uiState.value.filteredPrescriptions.map { it.id })
            .containsExactly("rx-pending-1")
    }

    @Test
    fun searchingByDniOrMedicationFiltersCorrectly() = runTest {
        viewModel.onSearchQueryChanged("30987654")
        var state = viewModel.uiState.value
        assertThat(state.filteredPrescriptions).hasSize(1)
        assertThat(state.filteredPrescriptions.first().patientName).isEqualTo("Lionel Messi")

        viewModel.onSearchQueryChanged("Amoxicilina")
        state = viewModel.uiState.value
        assertThat(state.filteredPrescriptions).hasSize(1)
        assertThat(state.filteredPrescriptions.first().id).isEqualTo("rx-102")

        viewModel.onSearchQueryChanged("Inexistente")
        state = viewModel.uiState.value
        assertThat(state.filteredPrescriptions).isEmpty()
    }

    @Test
    fun filteringByStatusReturnsCorrectSubset() = runTest {
        viewModel.onStatusFilterChanged("activa")
        assertThat(viewModel.uiState.value.filteredPrescriptions).hasSize(1)
        assertThat(viewModel.uiState.value.filteredPrescriptions.first().id).isEqualTo("rx-101")

        viewModel.onStatusFilterChanged("dispensada")
        assertThat(viewModel.uiState.value.filteredPrescriptions).hasSize(1)
        assertThat(viewModel.uiState.value.filteredPrescriptions.first().id).isEqualTo("rx-102")

        viewModel.onStatusFilterChanged("cancelada")
        assertThat(viewModel.uiState.value.filteredPrescriptions).hasSize(1)
        assertThat(viewModel.uiState.value.filteredPrescriptions.first().id).isEqualTo("rx-103")

        viewModel.onStatusFilterChanged("todas")
        assertThat(viewModel.uiState.value.filteredPrescriptions).hasSize(3)
    }

    @Test
    fun cancellationFlowRequiresMotiveAndUpdatesState() = runTest {
        val target = samplePrescriptions.first()
        viewModel.onRequestCancelPrescription(target)
        assertThat(viewModel.uiState.value.prescriptionToCancel).isEqualTo(target)

        // Attempt without motive
        viewModel.onConfirmCancelPrescription("")
        assertThat(viewModel.uiState.value.cancellationError).isNotNull()
        assertThat(viewModel.uiState.value.prescriptionToCancel).isEqualTo(target)

        // Confirm with valid clinical motive
        viewModel.onConfirmCancelPrescription("Ajuste de dosis a 100 mg")
        assertThat(viewModel.uiState.value.prescriptionToCancel).isNull()
        assertThat(fakeRepository.lastCancelledId).isEqualTo("rx-101")
        assertThat(fakeRepository.lastCancellationReason).isEqualTo("Ajuste de dosis a 100 mg")
    }

    @Test
    fun createPrescriptionValidatesMandatoryFields() = runTest {
        viewModel.initCreatePrescription("")

        // 1. Missing patient
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createError).contains("paciente")

        // Select patient
        viewModel.onSelectPatient(samplePatients.first())

        // 2. Missing medication name
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createError).contains("medicamento")

        // Fill medication name, miss dosage
        viewModel.onMedicationNameChanged(0, "Ibuprofeno 400 mg")
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createError).contains("dosis")

        // Fill dosage, miss frequency
        viewModel.onDosageChanged(0, "400 mg")
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createError).contains("frecuencia")

        // Fill frequency, miss diagnosis
        viewModel.onFrequencyChanged(0, "Cada 8 horas")
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createError).contains("diagnóstico")
    }

    @Test
    fun multiItemFormAllowsUpToThreeItems() = runTest {
        viewModel.initCreatePrescription("")
        assertThat(viewModel.uiState.value.items).hasSize(1)

        viewModel.onAddMedicationItem()
        assertThat(viewModel.uiState.value.items).hasSize(2)

        viewModel.onAddMedicationItem()
        assertThat(viewModel.uiState.value.items).hasSize(3)

        // Cannot exceed 3
        viewModel.onAddMedicationItem()
        assertThat(viewModel.uiState.value.items).hasSize(3)

        // Remove item
        viewModel.onRemoveMedicationItem(1)
        assertThat(viewModel.uiState.value.items).hasSize(2)
    }

    @Test
    fun pendingApprovalWithRealLicenseCannotSubmitPrescription() = runTest {
        fakeRepository.doctorEligibility = DoctorEligibility(false, "MN 12345", "pending_review", countryCode = "AR")
        viewModel.loadEligibility()
        viewModel.initCreatePrescription(samplePatients.first().patientId)
        viewModel.onSelectPatient(samplePatients.first())
        viewModel.onMedicationNameChanged(0, "Medicamento de prueba")
        viewModel.onDosageChanged(0, "10 mg")
        viewModel.onFrequencyChanged(0, "Cada 24 horas")
        viewModel.onDurationChanged(0, "7 días")
        viewModel.onDiagnosisChanged("Control", "I10")
        viewModel.onSubmitPrescription()
        assertThat(fakeRepository.creations).isEqualTo(0)
        assertThat(viewModel.uiState.value.createdPrescription).isNull()
    }

    @Test
    fun createPrescriptionSuccessEmitsOfficialCuir() = runTest {
        viewModel.initCreatePrescription(samplePatients.first().patientId)
        viewModel.onSelectPatient(samplePatients.first())
        viewModel.onMedicationNameChanged(0, "Enalapril 10 mg")
        viewModel.onDosageChanged(0, "10 mg")
        viewModel.onFrequencyChanged(0, "Cada 24 horas")
        viewModel.onDurationChanged(0, "Tratamiento crónico")
        viewModel.onDiagnosisChanged("Hipertensión esencial", "I10")

        var successCalled = false
        viewModel.onSubmitPrescription { created ->
            successCalled = true
            assertThat(created.cuir).startsWith("AR-MD-")
        }

        val state = viewModel.uiState.value
        assertThat(state.isSubmitting).isFalse()
        assertThat(state.createdPrescription).isNotNull()
        assertThat(state.createdPrescription?.cuir).isNotNull()
        assertThat(successCalled).isTrue()
    }

    @Test
    fun missingMedicationNameStoresIntegerFormatArgAndBrazilNativeSubmissionProceeds() = runTest {
        viewModel.initCreatePrescription(samplePatients.first().patientId)
        viewModel.onSelectPatient(samplePatients.first())
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createErrorArgs).containsExactly(1).inOrder()

        fakeRepository.doctorEligibility = DoctorEligibility(
            isEligible = true,
            doctorLicense = "CRM-RS 12345",
            validationStatus = "valid",
            countryCode = "BR",
        )
        viewModel.loadEligibility()
        viewModel.onMedicationNameChanged(0, "Dipirona 500 mg")
        viewModel.onDosageChanged(0, "1 comprimido")
        viewModel.onFrequencyChanged(0, "A cada 8 horas")
        viewModel.onDiagnosisChanged("Cefaleia", "R51")

        var brSuccess = false
        viewModel.onSubmitPrescription { created ->
            brSuccess = true
            assertThat(created.countryCode).isEqualTo("BR")
        }

        assertThat(brSuccess).isTrue()
        assertThat(viewModel.uiState.value.createError).isNull()
        assertThat(viewModel.uiState.value.createdPrescription?.countryCode).isEqualTo("BR")
    }

    @Test
    fun fullTreatmentEvaluationCombinesActiveBaselineComedicationsAndBlocksContraindicationsUntilOverridden() = runTest {
        fakeRepository.treatmentContextByPatient[samplePatients.first().patientId] = PatientActiveTreatmentContext(
            patientId = samplePatients.first().patientId,
            ageYears = 72,
            allergies = listOf("Niega alergias"),
            chronicConditions = listOf("Hipertensión arterial", "Insuficiencia renal crónica"),
            anamnesisMedicationsText = "Furosemida 40 mg; Omeprazol 20 mg",
            activePrescriptions = listOf(
                ActiveBaselinePrescription(
                    prescriptionId = "rx-other-doc-1",
                    status = "signed",
                    items = listOf(
                        ActiveBaselinePrescriptionItem(
                            medicationName = "Enalapril 10 mg",
                            genericName = "Enalapril",
                            dosage = "10 mg",
                            vademecumDrugId = "DRG-ENALAPRIL",
                        )
                    ),
                )
            ),
        )
        fakeRepository.searchResults = listOf(
            VademecumIngredientSuggestion(
                id = "DRG-IBUPROFENO",
                innEs = "Ibuprofeno",
                innEn = "Ibuprofen",
                dcbPt = "Ibuprofeno",
                familyId = "FAM-NSAID-PROPIONICOS",
                category = "AINE",
            )
        )
        fakeRepository.evaluationResponder = { req ->
            val hasIbuprofen = req.candidateDrugs.any { it.drugId == "DRG-IBUPROFENO" || it.rawName.contains("Ibuprofeno", true) }
            val hasEnalaprilAndFurosemida = req.comedicationDrugs.any { it.rawName.contains("Enalapril", true) } &&
                req.comedicationDrugs.any { it.rawName.contains("Furosemida", true) }
            if (hasIbuprofen && hasEnalaprilAndFurosemida) {
                RegimenEvaluationResult(
                    overallDecision = GuardiaDecisionTier.MAJOR_ACTION_REQUIRED,
                    requiresOverrideReason = true,
                    resolvedCount = 4,
                    interactions = listOf(
                        GuardiaInteractionAlert(
                            interactionId = "INT-CH42-003",
                            scope = "candidate_vs_comedication",
                            leftDrugId = "DRG-IBUPROFENO",
                            leftInnEs = "Ibuprofeno",
                            leftRole = "candidate",
                            rightDrugId = "DRG-ENALAPRIL",
                            rightInnEs = "Enalapril",
                            rightRole = "comedication",
                            interactionType = "pharmacodynamic",
                            severityTier = "major_action_required",
                            clinicalConsequence = "Triple Whammy: riesgo de lesión renal aguda",
                            actionNow = "Evitar AINE y sustituir por alternativa segura",
                        )
                    ),
                )
            } else {
                RegimenEvaluationResult(overallDecision = GuardiaDecisionTier.CLEAR, resolvedCount = 3)
            }
        }

        viewModel.initCreatePrescription(samplePatients.first().patientId)
        viewModel.onSelectPatient(samplePatients.first())
        viewModel.onMedicationNameChanged(0, "Ibu")
        val suggestion = viewModel.uiState.value.ingredientSuggestionsByIndex[0]!!.first()
        viewModel.onSelectVademecumIngredient(0, suggestion)
        viewModel.onDosageChanged(0, "400 mg")
        viewModel.onFrequencyChanged(0, "Cada 8 horas")
        viewModel.onDiagnosisChanged("Lumbalgia aguda", "M54.5")

        val evalReq = fakeRepository.lastEvaluationRequest!!
        assertThat(evalReq.candidateDrugs.map { it.drugId }).containsExactly("DRG-IBUPROFENO")
        assertThat(evalReq.comedicationDrugs.map { it.rawName }).containsAtLeast("Enalapril", "Furosemida 40 mg")
        assertThat(evalReq.patientContext.ageYears).isEqualTo(72)
        assertThat(evalReq.patientContext.clinicalFlags).containsAtLeast("hypertension", "ckd")
        assertThat(viewModel.uiState.value.regimenEvaluation?.overallDecision)
            .isEqualTo(GuardiaDecisionTier.MAJOR_ACTION_REQUIRED)

        // Attempt submit without override reason -> must block issuance
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createdPrescription).isNull()
        assertThat(viewModel.uiState.value.createErrorResId)
            .isEqualTo(com.autamedica.android.R.string.doctor_rx_val_safety_override_required)

        // Provide explicit clinical justification -> allowed & audited
        viewModel.onSafetyOverrideReasonChanged("Control estricto de creatinina en 48h, ciclo corto 48h")
        viewModel.onSubmitPrescription()
        assertThat(viewModel.uiState.value.createdPrescription).isNotNull()
        assertThat(viewModel.uiState.value.createdPrescription?.items?.first()?.vademecumDrugId)
            .isEqualTo("DRG-IBUPROFENO")
        assertThat(fakeRepository.loggedEvaluations).hasSize(1)
        assertThat(fakeRepository.loggedEvaluations.first().second)
            .isEqualTo("Control estricto de creatinina en 48h, ciclo corto 48h")
    }

    @Test
    fun applyApprovedClinicalMedicationRequiresGateAndBumpsEvaluationGeneration() = runTest {
        val pat = samplePatients.first()
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)
        val genBefore = viewModel.uiState.value.evaluationGeneration

        val approvedSheet = ClinicalDrugSheet(
            populationScope = "ADULT",
            evidenceTrace = ClinicalEvidenceTrace(
                sourceId = "CH-29",
                sourceVersion = "Goodman 14e",
                reviewedAt = "2026-12-01T00:00:00Z",
                scope = "ADULT",
                validationStatus = "APPROVED_FOR_PUBLICATION",
            ),
        )
        val item = VademecumCatalogItem(
            medicationId = "DRG-ENALAPRIL",
            displayName = "Enalapril",
            activeIngredients = listOf("Enalapril"),
            clinicalSheetStatus = ClinicalSheetStatus.AVAILABLE,
            clinicalSheet = approvedSheet,
        )
        val validEval = EvaluateClinicalCandidateResponse(
            evaluationStatus = ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE,
            evaluatedPatientId = pat.patientId,
            evaluatedCandidateMedicationId = "DRG-ENALAPRIL",
            evaluationScope = ClinicalEvaluationScope.FULL_PATIENT_REGIMEN,
            patientMedicationListReconciled = true,
            sourceCoverageComplete = true,
            evaluatedMedicationIds = listOf("DRG-ENALAPRIL"),
            evidenceTrace = ClinicalEvidenceTrace(
                sourceId = "guardia_vademecum",
                sourceVersion = "goodman_14e",
                reviewedAt = "2026-12-01T00:00:00Z",
                scope = "FULL_PATIENT_REGIMEN",
                validationStatus = "APPROVED_FOR_PUBLICATION",
            ),
        )

        // Mismatched patient -> fail-closed
        val rejectedWrongPatient = viewModel.onApplyApprovedClinicalMedication(
            item = item,
            sheetStatus = ClinicalSheetStatus.AVAILABLE,
            clinicalSheet = approvedSheet,
            isEvaluating = false,
            evaluation = validEval,
            evaluationMessage = null,
            expectedPatientId = "other-patient",
        )
        assertThat(rejectedWrongPatient).isFalse()
        assertThat(viewModel.uiState.value.items.first().medicationName).isEmpty()

        // Pending publication sheet -> fail-closed
        val rejectedPending = viewModel.onApplyApprovedClinicalMedication(
            item = item,
            sheetStatus = ClinicalSheetStatus.AVAILABLE,
            clinicalSheet = approvedSheet.copy(
                evidenceTrace = approvedSheet.evidenceTrace?.copy(validationStatus = "PENDING_CLINICAL_APPROVAL"),
            ),
            isEvaluating = false,
            evaluation = validEval,
            evaluationMessage = null,
            expectedPatientId = pat.patientId,
        )
        assertThat(rejectedPending).isFalse()
        assertThat(viewModel.uiState.value.items.first().medicationName).isEmpty()

        // Valid published sheet + full regimen matching patient -> applied & bumps generation
        val applied = viewModel.onApplyApprovedClinicalMedication(
            item = item,
            sheetStatus = ClinicalSheetStatus.AVAILABLE,
            clinicalSheet = approvedSheet,
            isEvaluating = false,
            evaluation = validEval,
            evaluationMessage = null,
            expectedPatientId = pat.patientId,
        )
        assertThat(applied).isTrue()
        assertThat(viewModel.uiState.value.items.first().medicationName).isEqualTo("Enalapril")
        assertThat(viewModel.uiState.value.items.first().vademecumDrugId).isEqualTo("DRG-ENALAPRIL")
        assertThat(viewModel.uiState.value.evaluationGeneration).isGreaterThan(genBefore)
    }

    private val hepatic = "severe_hepatic_impairment_prodrug_activation"
    private val pregnancy = "pregnancy_fetopathy_contraindicated"
    private val lisinopril = GuardiaJustifiedAlternative(
        alternativeId = "ALT-CH30-004", problematicDrugId = "DRG-ENALAPRIL", problematicInnEs = "Enalapril",
        alternativeDrugId = "DRG-LISINOPRIL", alternativeInnEs = "Lisinopril", triggerCode = hepatic,
        blockingScenarioEs = "test", clinicalJustification = "test",
        metabolicOrSafetyAdvantage = "test", crossReactivityStatus = "test",
    )
    private val context = GuardiaPatientContextInput(
        ageYears = 35, egfrMlMin = 80.0, hepaticChildPugh = "severe", pregnancyStatusKnown = true,
        lactationStatusKnown = true, allergyClasses = listOf("test"), clinicalFlags = listOf("ckd"),
    )
    private val clear = RegimenEvaluationResult(coverageVerified = true, resolvedCount = 1)

    private fun alert(id: String, key: String, tier: String) = GuardiaContextAlert(
        ruleId = "rule-$key", regimenRole = "candidate", targetDrugId = id, targetInnEs = id,
        contextDomain = if (key == pregnancy) "pregnancy" else "hepatic",
        conditionKey = key, conditionLabelEs = key, thresholdSpec = "", severityTier = tier,
        clinicalConsequence = "test", doseAdjustmentRule = "", actionNow = "test",
    )

    private fun prepareReplacement(
        alt: GuardiaJustifiedAlternative = lisinopril,
        patient: GuardiaPatientContextInput = context,
        probe: (RegimenEvaluationRequest) -> RegimenEvaluationResult = { clear },
    ) {
        val pat = samplePatients.first()
        fakeRepository.treatmentContextByPatient[pat.patientId] = PatientActiveTreatmentContext(
            patientId = pat.patientId, ageYears = 35, historyComplete = true,
        )
        fakeRepository.evaluationResponder = { request ->
            val id = request.candidateDrugs.firstOrNull()?.drugId.orEmpty()
            if (id == alt.alternativeDrugId) {
                probe(request)
            } else if (id == alt.problematicDrugId) {
                val pregnant = request.patientContext.isPregnant
                clear.copy(
                    resolvedCount = request.candidateDrugs.size + request.comedicationDrugs.size,
                    overallDecision = if (pregnant) GuardiaDecisionTier.CONTRAINDICATED else GuardiaDecisionTier.MODERATE_MONITOR,
                    requiresOverrideReason = pregnant,
                    patientContextAlerts = buildList {
                        add(alert(id, alt.triggerCode, "moderate_monitor"))
                        if (pregnant) add(alert(id, pregnancy, "contraindicated"))
                    },
                    justifiedAlternatives = listOf(alt),
                )
            } else clear
        }
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)
        viewModel.onUpdatePatientSafetyContext { patient }
    }

    private fun selectEnalapril() {
        viewModel.onSelectVademecumIngredient(0, VademecumIngredientSuggestion("DRG-ENALAPRIL", "Enalapril"))
    }

    private fun suggestions() =
        SafetyAlertsModel.from(checkNotNull(viewModel.uiState.value.regimenEvaluation), Locale.ROOT)
            .cards.flatMap { it.suggestions }

    @Test
    fun coughOnlyOffersLosartanAfterCheckingTheSubstitutionWithoutPregnancy() = runTest {
        val losartan = lisinopril.copy(
            alternativeId = "ALT-CH30-001", triggerCode = "acei_induced_dry_cough",
            alternativeDrugId = "DRG-LOSARTAN", alternativeInnEs = "Losartán",
        )
        val patient = context.copy(hepaticChildPugh = null, conditionKeys = listOf(losartan.triggerCode))
        val probes = mutableListOf<RegimenEvaluationRequest>()
        prepareReplacement(losartan, patient) {
            probes += it
            clear
        }
        selectEnalapril()
        assertThat(probes.single().patientContext).isEqualTo(patient)
        assertThat(probes.single().candidateDrugs.single().drugId).isEqualTo("DRG-LOSARTAN")
        assertThat(suggestions().single().alternativeDrugId).isEqualTo("DRG-LOSARTAN")
    }

    @Test
    fun hepaticTriggerWithPregnancyRechecksLisinoprilAndRetainsOriginalAlerts() = runTest {
        val pregnant = context.copy(isPregnant = true, gestationalWeeks = 12)
        val probes = mutableListOf<RegimenEvaluationRequest>()
        prepareReplacement(patient = pregnant) {
            probes += it
            clear.copy(
                overallDecision = GuardiaDecisionTier.CONTRAINDICATED, requiresOverrideReason = true,
                patientContextAlerts = listOf(alert("DRG-LISINOPRIL", pregnancy, "contraindicated")),
            )
        }
        selectEnalapril()
        assertThat(probes.single().candidateDrugs.single().drugId).isEqualTo("DRG-LISINOPRIL")
        assertThat(probes.single().patientContext).isEqualTo(pregnant)
        assertThat(suggestions()).isEmpty()
        val evaluation = checkNotNull(viewModel.uiState.value.regimenEvaluation)
        assertThat(evaluation.patientContextAlerts.map { it.conditionKey }).containsExactly(hepatic, pregnancy)
        assertThat(evaluation.requiresOverrideReason).isTrue()
    }

    @Test
    fun replacementChecksIncludeBaselineManualDrugsAndEveryPatientFactor() = runTest {
        val patient = context.copy(isLactating = true)
        val probes = mutableListOf<RegimenEvaluationRequest>()
        prepareReplacement(patient = patient) {
            probes += it
            clear.copy(
                resolvedCount = 3, overallDecision = GuardiaDecisionTier.MAJOR_ACTION_REQUIRED,
                requiresOverrideReason = true,
            )
        }
        val pat = samplePatients.first()
        fakeRepository.treatmentContextByPatient[pat.patientId] = PatientActiveTreatmentContext(
            patientId = pat.patientId, ageYears = 35, historyComplete = true, anamnesisMedicationsText = "Baseline",
        )
        viewModel.onSelectPatient(pat)
        viewModel.onUpdatePatientSafetyContext { patient }
        viewModel.onAddManualComedication("Manual", "DRG-MANUAL")
        selectEnalapril()
        val request = probes.single()
        assertThat(request.patientContext).isEqualTo(patient)
        assertThat(request.comedicationDrugs.map { it.rawName }).containsExactly("Baseline", "Manual")
        assertThat(suggestions()).isEmpty()
    }

    @Test
    fun majorFindingOnConfirmationRejectsPreviouslySafeReplacementEvenWithOverride() = runTest {
        var calls = 0
        prepareReplacement {
            calls++
            if (calls == 1) clear else clear.copy(
                patientContextAlerts = listOf(alert("DRG-LISINOPRIL", "renal", "major_action_required")),
            )
        }
        selectEnalapril()
        val suggestion = suggestions().single()
        assertThat(suggestion.alternativeDrugId).isEqualTo("DRG-LISINOPRIL")
        viewModel.onSafetyOverrideReasonChanged("test")
        val before = viewModel.uiState.value.items
        assertThat(viewModel.onApplyDrugReplacement(suggestion)).isFalse()
        assertThat(calls).isEqualTo(2)
        assertThat(viewModel.uiState.value.items).isEqualTo(before)
        assertThat(viewModel.uiState.value.lastDrugReplacement).isNull()
        assertThat(suggestions()).isEmpty()
    }

    @Test
    fun staleOrForgedReplacementCannotMutatePrescription() = runTest {
        prepareReplacement()
        selectEnalapril()
        val suggestion = suggestions().single()
        assertThat(viewModel.onApplyDrugReplacement(suggestion.copy(triggerCode = pregnancy))).isFalse()
        assertThat(viewModel.onApplyDrugReplacement(suggestion.copy(alternativeDrugId = "DRG-OTHER"))).isFalse()
        viewModel.onUpdatePatientSafetyContext { it.copy(isPregnant = true) }
        assertThat(viewModel.onApplyDrugReplacement(suggestion)).isFalse()
        assertThat(viewModel.uiState.value.items.single().vademecumDrugId).isEqualTo("DRG-ENALAPRIL")
    }

    @Test
    fun newBaselineMedicationBetweenPreviewAndConfirmationInvalidatesReplacement() = runTest {
        prepareReplacement()
        selectEnalapril()
        val suggestion = suggestions().single()
        val history = checkNotNull(viewModel.uiState.value.patientTreatmentContext)
        fakeRepository.treatmentContextByPatient[history.patientId] = history.copy(anamnesisMedicationsText = "Other")
        assertThat(viewModel.onApplyDrugReplacement(suggestion)).isFalse()
        assertThat(viewModel.uiState.value.items.single().vademecumDrugId).isEqualTo("DRG-ENALAPRIL")
        assertThat(suggestions()).isEmpty()
    }

    @Test
    fun missingContextAndIncompleteOrUnapprovedProbesAreNeverActionable() = runTest {
        var check = clear
        prepareReplacement(patient = context.copy(egfrMlMin = null)) { check }
        selectEnalapril()
        assertThat(suggestions()).isEmpty()
        viewModel.onUpdatePatientSafetyContext { context.copy(lactationStatusKnown = false) }
        assertThat(suggestions()).isEmpty()
        viewModel.onUpdatePatientSafetyContext { context.copy(pregnancyStatusKnown = false) }
        assertThat(suggestions()).isEmpty()
        viewModel.onUpdatePatientSafetyContext { context.copy(isPregnant = false, gestationalWeeks = 12) }
        assertThat(suggestions()).isEmpty()
        for (invalid in listOf(
            clear.copy(coverageVerified = false), clear.copy(publishedOnly = false),
            clear.copy(pendingApprovalCount = 1), clear.copy(unresolvedCount = 1),
            clear.copy(overallDecision = GuardiaDecisionTier.INCOMPLETE_COVERAGE),
            clear.copy(requiresOverrideReason = true),
        )) {
            check = invalid
            viewModel.onUpdatePatientSafetyContext { context }
            assertThat(suggestions()).isEmpty()
        }
    }

    @Test
    fun applyDrugReplacementSwapsOnlyTheDrugKeepsDoseAndCanBeUndone() = runTest {
        fakeRepository.searchResults = listOf(
            VademecumIngredientSuggestion(id = "DRG-IBUPROFENO", innEs = "Ibuprofeno"),
        )
        prepareReplacement(alt = lisinopril.copy(
            alternativeId = "ALT-TEST", triggerCode = "test",
            problematicDrugId = "DRG-IBUPROFENO", problematicInnEs = "Ibuprofeno",
            alternativeDrugId = "DRG-PARACETAMOL", alternativeInnEs = "Paracetamol",
        ))
        viewModel.onMedicationNameChanged(0, "Ibu")
        val suggestion = viewModel.uiState.value.ingredientSuggestionsByIndex[0]!!.first()
        viewModel.onSelectVademecumIngredient(0, suggestion)
        viewModel.onDosageChanged(0, "400 mg")
        viewModel.onFrequencyChanged(0, "Cada 8 horas")
        val replacement = SafetyAlertSuggestion(
            problematicDrugId = suggestion.id,
            problematicName = suggestion.innEs,
            problematicInnEs = suggestion.innEs,
            alternativeDrugId = "DRG-PARACETAMOL",
            alternativeInnEs = "Paracetamol",
            alternativeName = "Paracetamol",
            triggerCode = "test",
        )
        val itemsBefore = viewModel.uiState.value.items

        assertThat(viewModel.uiState.value.canReplaceDrug(replacement)).isTrue()
        assertThat(viewModel.onApplyDrugReplacement(replacement)).isTrue()

        val applied = viewModel.uiState.value
        assertThat(applied.items).hasSize(itemsBefore.size)
        assertThat(applied.items.first().vademecumDrugId).isEqualTo("DRG-PARACETAMOL")
        assertThat(applied.items.first().genericName).isEqualTo("Paracetamol")
        assertThat(applied.items.first().dosage).isEqualTo("400 mg")
        assertThat(applied.items.first().frequency).isEqualTo("Cada 8 horas")
        assertThat(applied.lastDrugReplacement).isNotNull()

        viewModel.onUndoDrugReplacement()

        assertThat(viewModel.uiState.value.items).isEqualTo(itemsBefore)
        assertThat(viewModel.uiState.value.lastDrugReplacement).isNull()
    }

    @Test
    fun applyDrugReplacementDoesNothingWhenProblematicDrugIsNotEditable() = runTest {
        val pat = samplePatients.first()
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)
        val replacement = SafetyAlertSuggestion(
            problematicDrugId = "DRG-NOT-IN-REGIMEN",
            problematicName = "Nadaquimico",
            problematicInnEs = "Nadaquimico",
            alternativeDrugId = "DRG-PARACETAMOL",
            alternativeInnEs = "Paracetamol",
            alternativeName = "Paracetamol",
        )
        val before = viewModel.uiState.value.items

        assertThat(viewModel.uiState.value.canReplaceDrug(replacement)).isFalse()
        assertThat(viewModel.onApplyDrugReplacement(replacement)).isFalse()
        assertThat(viewModel.uiState.value.items).isEqualTo(before)
    }

    @Test
    fun selectingVademecumCatalogMedicationAddsItToPrescriptionAndNeverAsksForSelectedName() = runTest {
        val pat = samplePatients.first()
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)
        viewModel.onDiagnosisChanged("Cefalea", "R51")

        val furosemida = VademecumCatalogItem(
            medicationId = "DRG-FUROSEMIDA",
            displayName = "Furosemida",
            activeIngredients = listOf("Furosemida"),
        )
        viewModel.onSelectCatalogMedicationForPrescription(furosemida)

        val afterSelect = viewModel.uiState.value
        assertThat(afterSelect.items.first().medicationName).isEqualTo("Furosemida")
        assertThat(afterSelect.items.first().genericName).isEqualTo("Furosemida")
        assertThat(afterSelect.items.first().vademecumDrugId).isEqualTo("DRG-FUROSEMIDA")
        assertThat(afterSelect.manualComedications).isEmpty()

        // Submit without dosage -> asks specifically for dosage of Furosemida with DOSAGE focus target, never name
        viewModel.onSubmitPrescription()
        val missingDosageState = viewModel.uiState.value
        assertThat(missingDosageState.createErrorResId)
            .isEqualTo(com.autamedica.android.R.string.doctor_rx_val_dosage_required)
        assertThat(missingDosageState.createErrorArgs).containsExactly("Furosemida")
        assertThat(missingDosageState.validationError?.field).isEqualTo(PrescriptionValidationField.DOSAGE)
        assertThat(missingDosageState.validationError?.itemIndex).isEqualTo(0)

        // Fill dosage, submit without frequency -> asks specifically for frequency of Furosemida with FREQUENCY focus target
        viewModel.onDosageChanged(0, "40 mg")
        assertThat(viewModel.uiState.value.validationError).isNull()
        viewModel.onSubmitPrescription()
        val missingFreqState = viewModel.uiState.value
        assertThat(missingFreqState.createErrorResId)
            .isEqualTo(com.autamedica.android.R.string.doctor_rx_val_frequency_required)
        assertThat(missingFreqState.createErrorArgs).containsExactly("Furosemida")
        assertThat(missingFreqState.validationError?.field).isEqualTo(PrescriptionValidationField.FREQUENCY)
        assertThat(missingFreqState.validationError?.itemIndex).isEqualTo(0)

        // Complete frequency -> submits cleanly and issues CUIR
        viewModel.onFrequencyChanged(0, "Cada 24 horas")
        viewModel.onSubmitPrescription()
        val emitted = viewModel.uiState.value.createdPrescription
        assertThat(emitted).isNotNull()
        assertThat(emitted?.items?.first()?.medicationName).isEqualTo("Furosemida")
        assertThat(emitted?.items?.first()?.dosage).isEqualTo("40 mg")
        assertThat(emitted?.items?.first()?.frequency).isEqualTo("Cada 24 horas")
    }

    @Test
    fun promotingHabitualMedicationMovesManualComedToPrescriptionAndPreservesBaseline() = runTest {
        val pat = samplePatients.first()
        fakeRepository.treatmentContextByPatient[pat.patientId] = PatientActiveTreatmentContext(
            patientId = pat.patientId,
            activePrescriptions = listOf(
                ActiveBaselinePrescription(
                    prescriptionId = "rx-base-1",
                    status = "signed",
                    items = listOf(
                        ActiveBaselinePrescriptionItem(
                            medicationName = "Enalapril",
                            genericName = "Enalapril",
                            dosage = "10 mg",
                            vademecumDrugId = "DRG-ENALAPRIL",
                        ),
                    ),
                ),
            ),
        )
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)

        viewModel.onAddManualComedication("Furosemida", "DRG-FUROSEMIDA")
        assertThat(viewModel.uiState.value.manualComedications).hasSize(1)
        assertThat(viewModel.uiState.value.items.first().medicationName).isEmpty()

        // Promote manual habitual drug -> enters prescription and leaves manualComedications to avoid self-duplication
        viewModel.onPromoteHabitualMedicationToPrescription(
            rawName = "Furosemida",
            drugId = "DRG-FUROSEMIDA",
            removeManualComedIndex = 0,
        )
        assertThat(viewModel.uiState.value.items.first().medicationName).isEqualTo("Furosemida")
        assertThat(viewModel.uiState.value.items.first().vademecumDrugId).isEqualTo("DRG-FUROSEMIDA")
        assertThat(viewModel.uiState.value.manualComedications).isEmpty()

        // Promote baseline habitual drug -> fills prescription + dosage while keeping baseline read-only
        val baseline = viewModel.uiState.value.baselineComedications.single()
        viewModel.onPromoteHabitualMedicationToPrescription(
            rawName = baseline.rawName,
            drugId = baseline.drugId,
            dosage = baseline.dosage,
            removeManualComedIndex = null,
        )
        assertThat(viewModel.uiState.value.items.first().medicationName).isEqualTo("Enalapril")
        assertThat(viewModel.uiState.value.items.first().dosage).isEqualTo("10 mg")
        assertThat(viewModel.uiState.value.baselineComedications).hasSize(1)
    }

    @Test
    fun switchingCatalogMedicationClearsStalePosologyWhileReselectingSameDrugPreservesIt() = runTest {
        val pat = samplePatients.first()
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)

        val enalapril = VademecumCatalogItem(
            medicationId = "DRG-ENALAPRIL",
            displayName = "Enalapril",
            activeIngredients = listOf("Enalapril"),
            strengthText = "10 mg",
        )
        val furosemida = VademecumCatalogItem(
            medicationId = "DRG-FUROSEMIDA",
            displayName = "Furosemida",
            activeIngredients = listOf("Furosemida"),
            strengthText = "40 mg",
        )

        viewModel.onSelectCatalogMedicationForPrescription(enalapril)
        viewModel.onFrequencyChanged(0, "Cada 12 horas")
        viewModel.onDurationChanged(0, "Por 30 días")

        // Re-selecting same drug preserves posology
        viewModel.onSelectCatalogMedicationForPrescription(enalapril)
        assertThat(viewModel.uiState.value.items.first().dosage).isEqualTo("10 mg")
        assertThat(viewModel.uiState.value.items.first().frequency).isEqualTo("Cada 12 horas")
        assertThat(viewModel.uiState.value.items.first().duration).isEqualTo("Por 30 días")

        // Switching to a different drug applies new strengthText and clears stale frequency/duration
        viewModel.onSelectCatalogMedicationForPrescription(furosemida)
        val switched = viewModel.uiState.value.items.first()
        assertThat(switched.medicationName).isEqualTo("Furosemida")
        assertThat(switched.dosage).isEqualTo("40 mg")
        assertThat(switched.frequency).isEmpty()
        assertThat(switched.duration).isEmpty()
    }

    @Test
    fun repeatedValidationFailuresEmitMonotonicTriggerIdsForFocus() = runTest {
        val pat = samplePatients.first()
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)

        viewModel.onSubmitPrescription()
        val firstErr = checkNotNull(viewModel.uiState.value.validationError)
        assertThat(firstErr.field).isEqualTo(PrescriptionValidationField.MEDICATION_NAME)

        viewModel.onSubmitPrescription()
        val secondErr = checkNotNull(viewModel.uiState.value.validationError)
        assertThat(secondErr.field).isEqualTo(PrescriptionValidationField.MEDICATION_NAME)
        assertThat(secondErr.triggerId).isGreaterThan(firstErr.triggerId)
    }

    @Test
    fun comedicationSearchRanksFurosemidaFirstForFuAndRecoversMisspelledQueries() = runTest {
        val pat = samplePatients.first()
        val formoterol = VademecumIngredientSuggestion(
            id = "DRG-FORMOTEROL",
            innEs = "Formoterol",
            innEn = "Formoterol",
            dcbPt = "Formoterol",
            category = "Agonista beta2 adrenergico de accion prolongada e inicio rapido (LABA)",
        )
        val furosemida = VademecumIngredientSuggestion(
            id = "DRG-FUROSEMIDA",
            innEs = "Furosemida",
            innEn = "Furosemide",
            dcbPt = "Furosemida",
            category = "Diurético de asa (inhibidor NKCC2)",
        )
        val nitrofurantoina = VademecumIngredientSuggestion(
            id = "DRG-NITROFURANTOINA",
            innEs = "Nitrofurantoína",
            innEn = "Nitrofurantoin",
            dcbPt = "Nitrofurantoína",
            category = "Antiséptico urinario nitrofurano",
        )
        fakeRepository.customIngredientSearchResponder = { query, _ ->
            when (query.lowercase(Locale.ROOT)) {
                "fu" -> Result.success(listOf(formoterol, nitrofurantoina, furosemida))
                "furosemida" -> Result.success(listOf(furosemida))
                else -> Result.success(emptyList())
            }
        }
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)

        // Searching "fu" puts Furosemida first and drops salt-only Formoterol noise
        viewModel.onManualComedicationQueryChanged("fu")
        val stateFu = viewModel.uiState.value
        assertThat(stateFu.isSearchingComedications).isFalse()
        assertThat(stateFu.comedicationSearchError).isFalse()
        assertThat(stateFu.comedicationSuggestions.map { it.id })
            .containsExactly("DRG-FUROSEMIDA", "DRG-NITROFURANTOINA")
            .inOrder()

        // Misspelled query recovers Furosemida via orthographic fallback
        viewModel.onManualComedicationQueryChanged("furocemida")
        val stateTypo = viewModel.uiState.value
        assertThat(stateTypo.isSearchingComedications).isFalse()
        assertThat(stateTypo.comedicationSearchError).isFalse()
        assertThat(stateTypo.comedicationCorrectedQuery).isEqualTo("Furosemida")
        assertThat(stateTypo.comedicationSuggestions.map { it.id }).containsExactly("DRG-FUROSEMIDA")

        // No-results state is explicit when catalog returns nothing
        viewModel.onManualComedicationQueryChanged("zxqdrug")
        val stateEmpty = viewModel.uiState.value
        assertThat(stateEmpty.comedicationSuggestions).isEmpty()
        assertThat(stateEmpty.comedicationSearchError).isFalse()
        assertThat(stateEmpty.comedicationSearchQuery).isEqualTo("zxqdrug")
    }

    @Test
    fun comedicationSearchErrorRetriesAndAddRemoveDeduplicatesAccentsAndDoubleTaps() = runTest {
        val pat = samplePatients.first()
        val losartan = VademecumIngredientSuggestion(
            id = "DRG-LOSARTAN",
            innEs = "Losartán",
            dcbPt = "Losartana",
            category = "Antagonista selectivo receptor AT1 (ARA2)",
        )
        var shouldFail = true
        fakeRepository.customIngredientSearchResponder = { _, _ ->
            if (shouldFail) Result.failure(IllegalStateException("network_timeout"))
            else Result.success(listOf(losartan))
        }
        viewModel.initCreatePrescription(pat.patientId)
        viewModel.onSelectPatient(pat)

        // Error state
        viewModel.onManualComedicationQueryChanged("los")
        assertThat(viewModel.uiState.value.comedicationSearchError).isTrue()
        assertThat(viewModel.uiState.value.comedicationSuggestions).isEmpty()

        // Retry recovers cleanly
        shouldFail = false
        viewModel.onRetryComedicationSearch()
        assertThat(viewModel.uiState.value.comedicationSearchError).isFalse()
        assertThat(viewModel.uiState.value.comedicationSuggestions.map { it.id }).containsExactly("DRG-LOSARTAN")

        // Add -> clears search & suggestions; duplicate tap or accent variant does not duplicate
        viewModel.onAddManualComedication("Losartán", "DRG-LOSARTAN")
        viewModel.onAddManualComedication("Losartán", "DRG-LOSARTAN")
        viewModel.onAddManualComedication("losartan", null)
        assertThat(viewModel.uiState.value.manualComedications).hasSize(1)
        assertThat(viewModel.uiState.value.manualComedicationInput).isEmpty()
        assertThat(viewModel.uiState.value.comedicationSuggestions).isEmpty()
        assertThat(viewModel.uiState.value.comedicationSearchQuery).isEmpty()

        // Remove works cleanly
        viewModel.onRemoveManualComedication(0)
        assertThat(viewModel.uiState.value.manualComedications).isEmpty()
    }
}

private class FakeDoctorPrescriptionRepository(
    private val prescriptions: MutableList<Prescription> = mutableListOf(),
    private val patients: List<PrescriptionPatientItem> = emptyList(),
) : PrescriptionRepository {

    var lastCancelledId: String? = null
    var lastCancellationReason: String? = null
    var doctorEligibility = DoctorEligibility(isEligible = true, doctorLicense = "MN 12345", validationStatus = "valid")
    val treatmentContextByPatient = mutableMapOf<String, PatientActiveTreatmentContext>()
    var searchResults: List<VademecumIngredientSuggestion> = emptyList()
    var customIngredientSearchResponder: ((String, Int) -> Result<List<VademecumIngredientSuggestion>>)? = null
    var lastEvaluationRequest: RegimenEvaluationRequest? = null
    var evaluationResponder: (RegimenEvaluationRequest) -> RegimenEvaluationResult = {
        RegimenEvaluationResult(overallDecision = GuardiaDecisionTier.CLEAR, resolvedCount = it.candidateDrugs.size)
    }
    val loggedEvaluations = mutableListOf<Pair<String, String?>>()

    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> =
        Result.success(prescriptions)

    override suspend fun getPrescriptionById(id: String): Result<Prescription> {
        val found = prescriptions.find { it.id == id }
        return if (found != null) Result.success(found) else Result.failure(NoSuchElementException())
    }

    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> {
        var filtered = prescriptions.toList()
        if (!patientId.isNullOrBlank()) {
            filtered = filtered.filter { it.patientDni == patientId || it.id == patientId }
        }
        if (!status.isNullOrBlank()) {
            filtered = when (status.lowercase()) {
                "activa", "signed" -> filtered.filter { it.isActive }
                "dispensada" -> filtered.filter { it.isDispensed }
                "cancelada" -> filtered.filter { it.isCancelled }
                else -> filtered
            }
        }
        return Result.success(filtered)
    }

    var creations = 0
    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> {
        creations++
        val cuir = "AR-MD-${System.currentTimeMillis().toString(16).uppercase()}-112233"
        val firstItem = request.items.first()
        val created = Prescription(
            id = "rx-new-${System.currentTimeMillis()}",
            status = "signed",
            cuir = cuir,
            signedPdfUrl = null,
            qrCodeContent = "https://autamedica.com/verify/$cuir",
            medicationName = firstItem.medicationName,
            dosage = firstItem.dosage,
            frequency = firstItem.frequency,
            instructions = firstItem.instructions,
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            createdAt = "2026-09-11T20:00:00Z",
            countryCode = request.countryCode,
            duration = firstItem.duration,
            diagnosis = request.diagnosis,
            notes = request.notes,
            patientName = patients.find { it.patientId == request.patientId }?.fullName,
            patientDni = patients.find { it.patientId == request.patientId }?.dni,
            items = request.items,
        )
        prescriptions.add(0, created)
        return Result.success(created)
    }

    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> {
        lastCancelledId = prescriptionId
        lastCancellationReason = reason
        val idx = prescriptions.indexOfFirst { it.id == prescriptionId }
        if (idx != -1) {
            val old = prescriptions[idx]
            prescriptions[idx] = old.copy(status = "cancelled")
        }
        return Result.success(Unit)
    }

    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<com.autamedica.android.domain.model.PatientSearchPage> =
        Result.success(com.autamedica.android.domain.model.PatientSearchNormalizer.paginateInMemory(patients, query, cursor, limit))

    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<com.autamedica.android.domain.model.DownloadedPrescriptionPdf> =
        Result.failure(UnsupportedOperationException("PDF download is not exercised by this test"))

    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> =
        Result.success(doctorEligibility)

    override suspend fun searchVademecumIngredients(
        query: String,
        limit: Int,
    ): Result<List<VademecumIngredientSuggestion>> =
        customIngredientSearchResponder?.invoke(query, limit)
            ?: Result.success(searchResults.filter {
                it.innEs.contains(query, ignoreCase = true) || it.innEn.contains(query, ignoreCase = true)
            })

    override suspend fun getPatientActiveTreatmentContext(
        patientId: String,
    ): Result<PatientActiveTreatmentContext> =
        Result.success(treatmentContextByPatient[patientId] ?: PatientActiveTreatmentContext(patientId = patientId))

    override suspend fun evaluateTreatmentGuardia(
        request: RegimenEvaluationRequest,
    ): Result<RegimenEvaluationResult> {
        lastEvaluationRequest = request
        return Result.success(evaluationResponder(request))
    }

    override suspend fun logVademecumRegimenEvaluation(
        patientId: String,
        request: RegimenEvaluationRequest,
        evaluation: RegimenEvaluationResult,
        overrideReason: String?,
        prescriptionId: String?,
    ): Result<String?> {
        loggedEvaluations += patientId to overrideReason
        return Result.success("eval-audit-1")
    }
}
