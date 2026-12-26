package com.autamedica.android.presentation.doctors.certificates

import com.autamedica.android.R
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.CreateCertificateRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.InCallDocumentPolicy
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.repository.MedicalCertificateRepository
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorCertificatesViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var fakeCertRepo: FakeDoctorCertificateRepository
    private lateinit var fakePrescriptionRepo: FakeDoctorPrescriptionRepository
    private lateinit var viewModel: DoctorCertificatesViewModel

    private val sampleCertificates = listOf(
        MedicalCertificate(
            id = "cert-1",
            cuir = "AR-CERT-20260912-001091",
            status = "signed",
            certificateType = CertificateType.REPOSO_LABORAL,
            daysOfRest = 2,
            startDate = "2026-09-12",
            endDate = "2026-09-13",
            diagnosis = "Gastroenteritis aguda",
            hideDiagnosis = false,
            observations = "Reposo 48 hs",
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Maximiliano Gutierrez",
            patientDni = "95123456",
            signedPdfUrl = "certificates/signed/cert-1.pdf",
            signatureVerifiedAt = "2026-09-12T12:00:00Z",
            signatureHash = "a".repeat(64),
            signatureMethod = "ac_external",
            qrCodeContent = "https://autamedica.com/verify/AR-CERT-20260912-001091",
            countryCode = "AR",
            createdAt = "2026-09-12T00:00:00Z",
        ),
        MedicalCertificate(
            id = "cert-2",
            cuir = "AR-CERT-20260910-002488",
            status = "signed",
            certificateType = CertificateType.APTITUD_FISICA,
            daysOfRest = 0,
            startDate = "2026-09-10",
            endDate = "2027-09-10",
            diagnosis = "Apto para deportes",
            hideDiagnosis = false,
            observations = "Validez anual",
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Ana Gómez",
            patientDni = "34567890",
            signedPdfUrl = null,
            qrCodeContent = "https://autamedica.com/verify/AR-CERT-20260910-002488",
            countryCode = "AR",
            createdAt = "2026-09-10T00:00:00Z",
        ),
        MedicalCertificate(
            id = "cert-4",
            cuir = "BR-CERT-20260915-004000",
            status = "signed",
            certificateType = CertificateType.REPOSO_LABORAL,
            daysOfRest = 2,
            startDate = "2026-09-15",
            endDate = "2026-09-16",
            diagnosis = null,
            hideDiagnosis = true,
            observations = null,
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "CRM-RS-000000",
            patientName = "Paciente de teste",
            patientDni = "00000000000",
            signedPdfUrl = "certificates/signed/cert-4.pdf",
            signatureVerifiedAt = "2026-09-15T12:00:00Z",
            signatureHash = "b".repeat(64),
            signatureMethod = "ac_external",
            qrCodeContent = "https://autamedica.com/verify/BR-CERT-20260915-004000",
            countryCode = "BR",
            createdAt = "2026-09-15T00:00:00Z",
        ),
        MedicalCertificate(
            id = "cert-3",
            cuir = "AR-CERT-20260901-009999",
            status = "cancelled",
            certificateType = CertificateType.CONSTANCIA_ATENCION,
            daysOfRest = 0,
            startDate = "2026-09-01",
            endDate = null,
            diagnosis = "Consulta ambulatoria",
            hideDiagnosis = false,
            observations = "Anulado por error de carga",
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Carlos Pérez",
            patientDni = "28999111",
            signedPdfUrl = null,
            qrCodeContent = "https://autamedica.com/verify/AR-CERT-20260901-009999",
            countryCode = "AR",
            createdAt = "2026-09-01T00:00:00Z",
        )
    )

    private val samplePatients = listOf(
        PrescriptionPatientItem("pat-1", "Maximiliano Gutierrez", "95123456", "30 años"),
        PrescriptionPatientItem("pat-2", "Ana Gómez", "34567890", "28 años")
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeCertRepo = FakeDoctorCertificateRepository(sampleCertificates, samplePatients)
        fakePrescriptionRepo = FakeDoctorPrescriptionRepository(samplePatients)
        viewModel = DoctorCertificatesViewModel(fakeCertRepo, fakePrescriptionRepo)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun initialStateLoadsCertificatesAndCounts() = runTest {
        val state = viewModel.uiState.value
        assertThat(state.certificates).hasSize(4)
        assertThat(state.totalCount).isEqualTo(4)
        assertThat(state.validCount).isEqualTo(2)
        assertThat(state.draftCount).isEqualTo(0)
        assertThat(state.pendingCount).isEqualTo(1)
        assertThat(state.cancelledCount).isEqualTo(1)
        assertThat(
            state.validCount + state.draftCount + state.pendingCount + state.cancelledCount,
        ).isEqualTo(state.totalCount)
        assertThat(state.filteredCertificates).hasSize(4)
    }

    @Test
    fun certificateDraftAndPendingBucketsSumHonestlyToTotalAndFilterExactly() = runTest {
        val withDrafts = sampleCertificates + listOf(
            MedicalCertificate(
                id = "cert-draft-1",
                cuir = "BR-CERT-20261219-000001",
                status = "draft",
                certificateType = CertificateType.REPOSO_LABORAL,
                daysOfRest = 2,
                startDate = "2026-12-19",
                endDate = "2026-12-20",
                diagnosis = "Cid sintético",
                hideDiagnosis = true,
                patientName = "Ana Silva",
                countryCode = "BR",
                createdAt = "2026-12-19T08:00:00Z",
            ),
            MedicalCertificate(
                id = "cert-draft-2",
                cuir = "BR-CERT-20261220-000002",
                status = "draft",
                certificateType = CertificateType.CONSTANCIA_ATENCION,
                daysOfRest = 0,
                startDate = "2026-12-20",
                patientName = "Bruno Costa",
                countryCode = "BR",
                createdAt = "2026-12-20T09:00:00Z",
            ),
        )
        val vm = DoctorCertificatesViewModel(
            FakeDoctorCertificateRepository(withDrafts, samplePatients),
            fakePrescriptionRepo,
        )

        val state = vm.uiState.value
        assertThat(state.totalCount).isEqualTo(6)
        assertThat(state.validCount).isEqualTo(2)
        assertThat(state.draftCount).isEqualTo(2)
        assertThat(state.pendingCount).isEqualTo(1)
        assertThat(state.cancelledCount).isEqualTo(1)
        assertThat(
            state.validCount + state.draftCount + state.pendingCount + state.cancelledCount,
        ).isEqualTo(state.totalCount)

        vm.onSelectStatusFilter("borradores")
        assertThat(vm.uiState.value.filteredCertificates.map { it.id })
            .containsExactly("cert-draft-1", "cert-draft-2")

        vm.onSelectStatusFilter("pendientes")
        assertThat(vm.uiState.value.filteredCertificates.map { it.id })
            .containsExactly("cert-2")
    }

    @Test
    fun brazilCertificateRequiresVerifiedSignatureAndDownloadablePdf() = runTest {
        val brazilCertificate = sampleCertificates.first { it.id == "cert-4" }
        assertThat(brazilCertificate.isActive).isTrue()
        assertThat(brazilCertificate.copy(signatureHash = null).isActive).isFalse()
        assertThat(brazilCertificate.copy(signedPdfUrl = null).isActive).isFalse()
    }

    @Test
    fun filteringByStatusWorks() = runTest {
        viewModel.onSelectStatusFilter("validos")
        assertThat(viewModel.uiState.value.filteredCertificates).hasSize(2)

        viewModel.onSelectStatusFilter("cancelados")
        assertThat(viewModel.uiState.value.filteredCertificates).hasSize(1)
        assertThat(viewModel.uiState.value.filteredCertificates.first().id).isEqualTo("cert-3")
    }

    @Test
    fun searchingByPatientNameOrCuirWorks() = runTest {
        viewModel.onSearchQueryChange("Maximiliano")
        assertThat(viewModel.uiState.value.filteredCertificates).hasSize(1)
        assertThat(viewModel.uiState.value.filteredCertificates.first().id).isEqualTo("cert-1")

        viewModel.onSearchQueryChange("002488")
        assertThat(viewModel.uiState.value.filteredCertificates).hasSize(1)
        assertThat(viewModel.uiState.value.filteredCertificates.first().id).isEqualTo("cert-2")
    }

    @Test
    fun initCreateCertificatePreselectsPatientAndCalculatesCoherentEndAndReturnDates() = runTest {
        viewModel.initCreateCertificate("pat-1")
        val state = viewModel.uiState.value
        assertThat(state.selectedPatient).isNotNull()
        assertThat(state.selectedPatient?.patientId).isEqualTo("pat-1")
        assertThat(state.certificateType).isEqualTo(CertificateType.REPOSO_LABORAL)
        assertThat(state.daysOfRest).isEqualTo(2)

        val today = LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires"))
        assertThat(state.todayDate).isEqualTo(today.format(DateTimeFormatter.ISO_LOCAL_DATE))
        assertThat(state.yesterdayDate).isEqualTo(today.minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE))
        assertThat(state.endDate).isEqualTo(today.plusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE))
        assertThat(state.returnDate).isEqualTo(today.plusDays(2).format(DateTimeFormatter.ISO_LOCAL_DATE))
    }

    @Test
    fun changingDaysOfRestUpdatesInclusiveEndDateAndVisibleReturnDate() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onDaysOfRestChange(5)
        val state = viewModel.uiState.value
        assertThat(state.daysOfRest).isEqualTo(5)
        val start = LocalDate.parse(state.startDate)
        assertThat(state.endDate).isEqualTo(start.plusDays(4).format(DateTimeFormatter.ISO_LOCAL_DATE))
        assertThat(state.returnDate).isEqualTo(start.plusDays(5).format(DateTimeFormatter.ISO_LOCAL_DATE))
        assertThat(state.isDurationValidationError).isFalse()
    }

    @Test
    fun yesterdayStartWithEveryPresetDurationComputesCoherentDatesAndEmitsWithoutError() = runTest {
        val startStr = "2026-12-24"
        val start = LocalDate.parse(startStr)
        listOf(1, 2, 3, 5, 7, 14, 30).forEach { days ->
            val vm = DoctorCertificatesViewModel(fakeCertRepo, fakePrescriptionRepo)
            vm.initCreateCertificate("pat-1")
            vm.onStartDateChange(startStr)
            vm.onDaysOfRestChange(days)
            vm.onDiagnosisChange("Bronquitis aguda")

            val beforeSubmit = vm.uiState.value
            assertThat(beforeSubmit.startDate).isEqualTo(startStr)
            assertThat(beforeSubmit.returnDate).isEqualTo(start.plusDays(days.toLong()).format(DateTimeFormatter.ISO_LOCAL_DATE))
            assertThat(beforeSubmit.endDate).isEqualTo(start.plusDays(days.toLong() - 1).format(DateTimeFormatter.ISO_LOCAL_DATE))
            assertThat(beforeSubmit.isDurationValidationError).isFalse()
            assertThat(beforeSubmit.isStartDateValidationError).isFalse()

            vm.onSubmitCertificate()

            val afterSubmit = vm.uiState.value
            assertThat(afterSubmit.createError).isNull()
            assertThat(afterSubmit.createErrorRes).isNull()
            assertThat(afterSubmit.createdCertificate).isNotNull()
            assertThat(fakeCertRepo.lastRequest?.startDate).isEqualTo(startStr)
            assertThat(fakeCertRepo.lastRequest?.daysOfRest).isEqualTo(days)
            assertThat(fakeCertRepo.lastRequest?.endDate)
                .isEqualTo(InCallDocumentPolicy.inclusiveEndDate(start, days)?.format(DateTimeFormatter.ISO_LOCAL_DATE))
        }
    }

    @Test
    fun missingDaysDurationClearsReturnDateMarksFieldAndBlocksEmitBeforeRepository() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onRestPeriodUnitChange("none")
        viewModel.onRestPeriodUnitChange("days")
        viewModel.onStartDateChange("2026-12-24")
        viewModel.onDiagnosisChange("Bronquitis aguda")

        val stateBeforeEmit = viewModel.uiState.value
        assertThat(stateBeforeEmit.restPeriodUnit).isEqualTo("days")
        assertThat(stateBeforeEmit.daysOfRest).isEqualTo(0)
        assertThat(stateBeforeEmit.endDate).isNull()
        assertThat(stateBeforeEmit.returnDate).isNull()
        assertThat(stateBeforeEmit.isDurationValidationError).isTrue()
        assertThat(stateBeforeEmit.durationErrorRes).isEqualTo(R.string.cert_error_select_rest_days)

        viewModel.onSubmitCertificate()

        val stateAfterBlockedEmit = viewModel.uiState.value
        assertThat(fakeCertRepo.lastRequest).isNull()
        assertThat(stateAfterBlockedEmit.createdCertificate).isNull()
        assertThat(stateAfterBlockedEmit.isDurationValidationError).isTrue()
        assertThat(stateAfterBlockedEmit.createErrorRes).isEqualTo(R.string.cert_error_select_rest_days)

        viewModel.onDaysOfRestChange(5)
        val stateAfterSelectingDuration = viewModel.uiState.value
        assertThat(stateAfterSelectingDuration.isDurationValidationError).isFalse()
        assertThat(stateAfterSelectingDuration.durationErrorRes).isNull()
        assertThat(stateAfterSelectingDuration.endDate).isEqualTo("2026-12-28")
        assertThat(stateAfterSelectingDuration.returnDate).isEqualTo("2026-12-29")

        viewModel.onSubmitCertificate()
        assertThat(viewModel.uiState.value.createdCertificate).isNotNull()
        assertThat(fakeCertRepo.lastRequest?.endDate).isEqualTo("2026-12-28")
    }

    @Test
    fun switchingToHoursWithoutSelectingHoursMarksDurationFieldAndBlocksEmit() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onRestPeriodUnitChange("hours")
        viewModel.onDiagnosisChange("Control clínico")

        val beforeEmit = viewModel.uiState.value
        assertThat(beforeEmit.restHours).isEqualTo(0)
        assertThat(beforeEmit.endDate).isNull()
        assertThat(beforeEmit.returnDate).isNull()
        assertThat(beforeEmit.isDurationValidationError).isTrue()
        assertThat(beforeEmit.durationErrorRes).isEqualTo(R.string.cert_error_select_rest_hours)

        viewModel.onSubmitCertificate()
        assertThat(fakeCertRepo.lastRequest).isNull()
        assertThat(viewModel.uiState.value.createErrorRes).isEqualTo(R.string.cert_error_select_rest_hours)
    }

    @Test
    fun invalidStartDateMarksStartDateFieldWithSpecificMessageAndBlocksEmit() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onStartDateChange("2026-99-99")
        viewModel.onDiagnosisChange("Bronquitis aguda")

        val invalidState = viewModel.uiState.value
        assertThat(invalidState.isStartDateValidationError).isTrue()
        assertThat(invalidState.startDateErrorRes).isEqualTo(R.string.cert_error_invalid_start_date)
        assertThat(invalidState.endDate).isNull()
        assertThat(invalidState.returnDate).isNull()

        viewModel.onSubmitCertificate()
        assertThat(fakeCertRepo.lastRequest).isNull()
        assertThat(viewModel.uiState.value.createErrorRes).isEqualTo(R.string.cert_error_invalid_start_date)

        viewModel.onStartDateChange("2026-12-24")
        val recoveredState = viewModel.uiState.value
        assertThat(recoveredState.isStartDateValidationError).isFalse()
        assertThat(recoveredState.endDate).isEqualTo("2026-12-25")
        assertThat(recoveredState.returnDate).isEqualTo("2026-12-26")
    }

    @Test
    fun nonRestCertificateTypeClearsEndAndReturnDatesAndEmitsCleanly() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onSelectType(CertificateType.APTITUD_FISICA)
        viewModel.onDiagnosisChange("Apto físico escolar")

        val state = viewModel.uiState.value
        assertThat(state.restPeriodUnit).isEqualTo("none")
        assertThat(state.daysOfRest).isEqualTo(0)
        assertThat(state.endDate).isNull()
        assertThat(state.returnDate).isNull()

        viewModel.onSubmitCertificate()
        assertThat(viewModel.uiState.value.createdCertificate).isNotNull()
        assertThat(fakeCertRepo.lastRequest?.endDate).isNull()
    }

    @Test
    fun certificateCanBePreparedForAnHourBasedLeavePeriod() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onRestPeriodUnitChange("hours")
        viewModel.onRestHoursChange(4)
        viewModel.onDiagnosisChange("Consulta e avaliação clínica")

        viewModel.onSubmitCertificate()

        val state = viewModel.uiState.value
        assertThat(state.daysOfRest).isEqualTo(0)
        assertThat(state.restHours).isEqualTo(4)
        assertThat(state.endDate).isNull()
        assertThat(fakeCertRepo.lastRequest?.daysOfRest).isEqualTo(0)
        assertThat(fakeCertRepo.lastRequest?.restHours).isEqualTo(4)
        assertThat(state.createdCertificate?.restHours).isEqualTo(4)
    }

    @Test
    fun optionalCid10SurvivesDiagnosisEditsAndIsIncludedInDraftRequest() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onDiagnosisChange("Diagnóstico inicial")
        viewModel.onDiagnosisCodeChange("J20.9")
        viewModel.onDiagnosisChange("Diagnóstico actualizado")
        viewModel.onSubmitCertificate()

        assertThat(fakeCertRepo.lastRequest?.diagnosis).isEqualTo("Diagnóstico actualizado")
        assertThat(fakeCertRepo.lastRequest?.cid10Code).isEqualTo("J20.9")
    }

    @Test
    fun submitFailsWhenNoPatientSelected() = runTest {
        viewModel.initCreateCertificate("")
        viewModel.onDiagnosisChange("Diagnóstico válido")
        viewModel.onSubmitCertificate()

        assertThat(viewModel.uiState.value.createError).isEqualTo("Seleccione un paciente de la lista")
        assertThat(viewModel.uiState.value.createdCertificate).isNull()
    }

    @Test
    fun submitFailsWhenDiagnosisIsEmpty() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onDiagnosisChange("   ")
        viewModel.onSubmitCertificate()

        assertThat(viewModel.uiState.value.createError).isEqualTo("Ingrese un diagnóstico o motivo clínico de la certificación")
        assertThat(viewModel.uiState.value.createdCertificate).isNull()
    }

    @Test
    fun pendingApprovalWithRealLicenseCannotCreateCertificate() = runTest {
        fakePrescriptionRepo.eligible = false
        viewModel.loadEligibility()
        viewModel.initCreateCertificate("pat-1")
        viewModel.onDiagnosisChange("Control")
        viewModel.onSubmitCertificate()
        assertThat(fakeCertRepo.lastRequest).isNull()
        assertThat(viewModel.uiState.value.createdCertificate).isNull()
    }

    @Test
    fun submitSucceedsWithValidDataAndRespectsHideDiagnosis() = runTest {
        viewModel.initCreateCertificate("pat-1")
        viewModel.onDiagnosisChange("Bronquitis aguda")
        viewModel.onToggleHideDiagnosis(true)
        viewModel.onObservationsChange("Reposo en cama")

        viewModel.onSubmitCertificate()

        val state = viewModel.uiState.value
        assertThat(state.createError).isNull()
        assertThat(state.createdCertificate).isNotNull()
        assertThat(state.createdCertificate?.hideDiagnosis).isTrue()
        assertThat(state.createdCertificate?.diagnosis).isNull() // Hidden in public model
        assertThat(state.userMessage).contains("Borrador de certificado guardado")
    }
}

private class FakeDoctorCertificateRepository(
    private val certificates: List<MedicalCertificate>,
    private val patients: List<PrescriptionPatientItem>,
) : MedicalCertificateRepository {
    var lastRequest: CreateCertificateRequest? = null

    override suspend fun getPatientCertificates(): Result<List<MedicalCertificate>> =
        Result.success(certificates)

    override suspend fun getCertificateById(id: String): Result<MedicalCertificate> =
        Result.success(certificates.first())

    override suspend fun getCertificatePdfDownloadUrl(certificate: MedicalCertificate): Result<String> =
        Result.failure(UnsupportedOperationException("Certificate PDF download is not exercised by this test"))

    override suspend fun getDoctorCertificates(patientId: String?): Result<List<MedicalCertificate>> =
        Result.success(certificates)

    override suspend fun createCertificate(request: CreateCertificateRequest): Result<MedicalCertificate> {
        val parsedStart = LocalDate.parse(request.startDate)
        val expectedEndDate = InCallDocumentPolicy.inclusiveEndDate(parsedStart, request.daysOfRest)?.toString()
        require(request.endDate == expectedEndDate) {
            "Expected endDate=$expectedEndDate for startDate=${request.startDate} and daysOfRest=${request.daysOfRest}, got ${request.endDate}"
        }
        require(request.daysOfRest == 0 || request.restHours == 0) {
            "daysOfRest and restHours are mutually exclusive"
        }
        lastRequest = request
        val cert = MedicalCertificate(
            id = "new-cert",
            cuir = "AR-CERT-20260912-TEST01",
            status = "draft",
            certificateType = request.certificateType,
            daysOfRest = request.daysOfRest,
            restHours = request.restHours,
            startDate = request.startDate,
            endDate = request.endDate,
            diagnosis = if (request.hideDiagnosis) null else request.diagnosis,
            hideDiagnosis = request.hideDiagnosis,
            observations = request.observations,
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Maximiliano Gutierrez",
            patientDni = "95123456",
            signedPdfUrl = null,
            qrCodeContent = "https://autamedica.com/verify/AR-CERT-20260912-TEST01",
            countryCode = request.countryCode,
            createdAt = "2026-09-12T00:00:00Z"
        )
        return Result.success(cert)
    }
}

private class FakeDoctorPrescriptionRepository(
    private val patients: List<PrescriptionPatientItem>,
) : PrescriptionRepository {
    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun getPrescriptionById(id: String): Result<Prescription> = Result.failure(NoSuchElementException())
    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun createPrescription(request: com.autamedica.android.domain.model.CreatePrescriptionRequest): Result<Prescription> = Result.failure(NotImplementedError())
    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = Result.success(Unit)
    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<com.autamedica.android.domain.model.PatientSearchPage> =
        Result.success(com.autamedica.android.domain.model.PatientSearchNormalizer.paginateInMemory(patients, query, cursor, limit))
    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<com.autamedica.android.domain.model.DownloadedPrescriptionPdf> =
        Result.failure(UnsupportedOperationException("PDF download is not exercised by this test"))
    var eligible = true
    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> =
        Result.success(DoctorEligibility(eligible, "MP006402", if (eligible) "valid" else "pending_review", countryCode = "AR"))
}
