package com.autamedica.android.presentation.prescriptions

import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.CreateCertificateRequest
import com.autamedica.android.domain.model.CreateMedicalOrderRequest
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.repository.MedicalCertificateRepository
import com.autamedica.android.domain.repository.MedicalOrderRepository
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
import java.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class PrescriptionsViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var fakeRepository: FakePrescriptionRepository
    private lateinit var fakeCertificateRepository: FakeMedicalCertificateRepository
    private lateinit var fakeOrderRepository: FakeMedicalOrderRepository
    private lateinit var viewModel: PrescriptionsViewModel

    private val samplePrescriptions = listOf(
        Prescription(
            id = "rx-1",
            status = "activa",
            cuir = "CUIR-001",
            signedPdfUrl = "https://storage.autamedica.com/rx1.pdf",
            qrCodeContent = null,
            medicationName = "Losartán 50mg",
            dosage = "50mg",
            frequency = "Cada 12 hs",
            instructions = "En ayunas",
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            createdAt = Instant.now().toString(),
            countryCode = "AR",
            duration = "30 días",
        ),
        Prescription(
            id = "rx-2",
            status = "dispensada",
            cuir = "CUIR-002",
            signedPdfUrl = null,
            qrCodeContent = null,
            medicationName = "Amoxicilina 500mg",
            dosage = "500mg",
            frequency = "Cada 8 hs",
            instructions = "Completar 7 días",
            doctorName = "Dra. Ana López",
            doctorLicense = "MP 67890",
            createdAt = "2026-09-01T00:00:00Z",
            countryCode = "AR",
            duration = "7 días",
        ),
        Prescription(
            id = "rx-3",
            status = "completada",
            cuir = "CUIR-003",
            signedPdfUrl = null,
            qrCodeContent = null,
            medicationName = "Ibuprofeno 400mg",
            dosage = "400mg",
            frequency = "Cada 8 hs",
            instructions = "Con comida",
            doctorName = "Dr. Carlos Ruiz",
            doctorLicense = "MN 11111",
            createdAt = "2026-08-15T00:00:00Z",
            countryCode = "AR",
            duration = "3 días",
        ),
    )

    private val sampleCertificates = listOf(
        MedicalCertificate(
            id = "cert-1",
            cuir = "AR-CERT-001",
            status = "signed",
            certificateType = CertificateType.REPOSO_LABORAL,
            daysOfRest = 2,
            startDate = "2026-09-11",
            endDate = "2026-09-13",
            diagnosis = "Gastroenteritis aguda",
            hideDiagnosis = false,
            observations = "Reposo en domicilio con hidratación",
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            patientName = "Maximiliano",
            patientDni = "34567890",
            signedPdfUrl = "certificates/signed/cert-1.pdf",
            signatureVerifiedAt = "2026-09-11T12:00:00Z",
            signatureHash = "a".repeat(64),
            signatureMethod = "ac_external",
            qrCodeContent = "https://autamedica.com/verify/AR-CERT-001",
            countryCode = "AR",
            createdAt = "2026-09-11T12:00:00Z",
        ),
    )

    private val sampleOrders = listOf(
        MedicalOrder(
            id = "ord-1",
            cuir = "AR-ORD-001",
            status = "issued",
            studyType = StudyType.LABORATORY,
            practices = listOf(PracticeItem(name = "Hemograma completo", code = "660475")),
            diagnosis = "Control anual",
            notes = "Concurrir en ayunas de 8 hs",
            qrCodeContent = "https://autamedica.com/verify/AR-ORD-001",
            signedPdfUrl = "https://storage.autamedica.com/ord1.pdf",
            doctorName = "Dr. Eduardo Marques",
            doctorLicense = "MN 12345",
            createdAt = "2026-09-12T10:00:00Z",
        ),
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeRepository = FakePrescriptionRepository(samplePrescriptions)
        fakeCertificateRepository = FakeMedicalCertificateRepository(sampleCertificates)
        fakeOrderRepository = FakeMedicalOrderRepository(sampleOrders)
        viewModel = PrescriptionsViewModel(fakeRepository, fakeCertificateRepository, fakeOrderRepository)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun initialStateLoadsPrescriptionsAndCalculatesActiveCount() = runTest {
        val state = viewModel.uiState.value
        assertThat(state.isLoading).isFalse()
        assertThat(state.prescriptions).hasSize(3)
        assertThat(state.certificates).hasSize(1)
        assertThat(state.activeCount).isEqualTo(1)
        assertThat(state.activeCertificatesCount).isEqualTo(1)
        assertThat(state.selectedTab).isEqualTo(DocumentTab.RECETAS)
        assertThat(state.selectedFilter).isEqualTo(PrescriptionFilter.TODAS)
        assertThat(state.filteredPrescriptions).hasSize(3)
    }

    @Test
    fun switchingTabsUpdatesSelectedTabAcrossAllThreeTabs() = runTest {
        viewModel.selectTab(DocumentTab.ATESTADOS)
        assertThat(viewModel.uiState.value.selectedTab).isEqualTo(DocumentTab.ATESTADOS)

        viewModel.selectTab(DocumentTab.ORDENES)
        val state = viewModel.uiState.value
        assertThat(state.selectedTab).isEqualTo(DocumentTab.ORDENES)
        assertThat(state.orders).hasSize(1)
        assertThat(state.activeOrdersCount).isEqualTo(1)
    }

    @Test
    fun selectingAndClearingOrderUpdatesState() = runTest {
        val target = sampleOrders.first()
        viewModel.selectOrder(target)
        assertThat(viewModel.uiState.value.selectedOrder).isEqualTo(target)

        viewModel.clearSelectedOrder()
        assertThat(viewModel.uiState.value.selectedOrder).isNull()
    }

    @Test
    fun filteringByActivasReturnsOnlyActivePrescriptions() = runTest {
        viewModel.setFilter(PrescriptionFilter.ACTIVAS)
        val state = viewModel.uiState.value
        assertThat(state.selectedFilter).isEqualTo(PrescriptionFilter.ACTIVAS)
        assertThat(state.filteredPrescriptions).hasSize(1)
        assertThat(state.filteredPrescriptions.first().id).isEqualTo("rx-1")
    }

    @Test
    fun filteringByDispensadasReturnsOnlyDispensedPrescriptions() = runTest {
        viewModel.setFilter(PrescriptionFilter.DISPENSADAS)
        val state = viewModel.uiState.value
        assertThat(state.selectedFilter).isEqualTo(PrescriptionFilter.DISPENSADAS)
        assertThat(state.filteredPrescriptions).hasSize(1)
        assertThat(state.filteredPrescriptions.first().id).isEqualTo("rx-2")
    }

    @Test
    fun filteringByCompletadasReturnsOnlyCompletedPrescriptions() = runTest {
        viewModel.setFilter(PrescriptionFilter.COMPLETADAS)
        val state = viewModel.uiState.value
        assertThat(state.selectedFilter).isEqualTo(PrescriptionFilter.COMPLETADAS)
        assertThat(state.filteredPrescriptions).hasSize(1)
        assertThat(state.filteredPrescriptions.first().id).isEqualTo("rx-3")
    }

    @Test
    fun completedCourseAndIssuerExpiryStayDistinctInFilters() {
        val course = samplePrescriptions.first().copy(prescribedDate = "2020-01-01", duration = "7 días")
        val expired = course.copy(id = "rx-expired", validUntil = "2020-02-01")
        val state = PrescriptionsUiState(
            prescriptions = listOf(course, expired),
            selectedFilter = PrescriptionFilter.COMPLETADAS,
        )

        assertThat(state.activeCount).isEqualTo(0)
        assertThat(state.filteredPrescriptions).containsExactly(course)
        assertThat(course.displayStatus).isEqualTo("completed")
        assertThat(expired.displayStatus).isEqualTo("expired")
    }

    @Test
    fun selectingAndClearingPrescriptionUpdatesState() = runTest {
        val target = samplePrescriptions.first()
        viewModel.selectPrescription(target)
        assertThat(viewModel.uiState.value.selectedPrescription).isEqualTo(target)

        viewModel.clearSelectedPrescription()
        assertThat(viewModel.uiState.value.selectedPrescription).isNull()
    }

    @Test
    fun memedCertificateDownloadSuccessReturnsVerifiedLocalPath() = runTest {
        val certificate = sampleCertificates.first().copy(
            id = "memed-12345678-1234-4234-8234-123456789abc",
            source = "memed_br",
            providerSignatureReported = true,
            patientDeliveryEligible = true,
        )
        fakeRepository.downloadResult = Result.success(
            com.autamedica.android.domain.model.DownloadedPrescriptionPdf(
                localPath = "/cache/memed-atestado.pdf",
                sha256 = "a".repeat(64),
            ),
        )
        var openedPath: String? = null
        viewModel.openCertificatePdf(certificate, onReady = { openedPath = it }, onFailure = {})
        assertThat(openedPath).isEqualTo("/cache/memed-atestado.pdf")
    }

    @Test
    fun memedCertificateHttp403ReturnsExplicitUserFeedback() = runTest {
        val certificate = sampleCertificates.first().copy(
            id = "memed-12345678-1234-4234-8234-123456789abc",
            source = "memed_br",
            providerSignatureReported = true,
            patientDeliveryEligible = true,
        )
        fakeRepository.downloadResult = Result.failure(IllegalStateException("prescription_pdf_http_403"))
        var failureMessage: String? = null
        viewModel.openCertificatePdf(certificate, onReady = {}, onFailure = { failureMessage = it })
        assertThat(failureMessage).contains("HTTP 403")
        assertThat(failureMessage).contains("emisor digital")
        assertThat(failureMessage).doesNotContain("Memed")
    }

    @Test
    fun memedRpcFailureIsExposedAndDoesNotBecomeAnEmptyCertificateList() = runTest {
        fakeCertificateRepository.result = Result.failure(IllegalStateException("RPC unavailable"))
        viewModel.refresh()
        assertThat(viewModel.uiState.value.error).contains("Certificados")
        assertThat(viewModel.uiState.value.error).contains("RPC unavailable")
        assertThat(viewModel.uiState.value.certificates).containsExactlyElementsIn(sampleCertificates)
    }

    @Test
    fun pdfDownloadFailurePreservesTargetPrescriptionForRetryAndClearsCleanly() = runTest {
        val target = samplePrescriptions.first()
        fakeRepository.downloadResult = Result.failure(IllegalStateException("HTTP 503"))

        viewModel.downloadPrescriptionPdf(target)

        val failedState = viewModel.uiState.value
        assertThat(failedState.isDownloadingPdf).isFalse()
        assertThat(failedState.pdfDownloadFailed).isTrue()
        assertThat(failedState.failedPdfPrescription).isEqualTo(target)
        assertThat(failedState.pdfDownloadErrorDetail).isEqualTo("HTTP 503")

        viewModel.clearPdfDownloadFailure()

        val clearedState = viewModel.uiState.value
        assertThat(clearedState.pdfDownloadFailed).isFalse()
        assertThat(clearedState.failedPdfPrescription).isNull()
        assertThat(clearedState.pdfDownloadErrorDetail).isNull()
    }
}

private class FakePrescriptionRepository(
    private val items: List<Prescription> = emptyList(),
) : PrescriptionRepository {
    var downloadResult: Result<com.autamedica.android.domain.model.DownloadedPrescriptionPdf> =
        Result.failure(UnsupportedOperationException("PDF download is not exercised by this test"))
    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(items)
    override suspend fun getPrescriptionById(id: String): Result<Prescription> {
        val item = items.find { it.id == id }
        return if (item != null) Result.success(item) else Result.failure(NoSuchElementException())
    }

    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> =
        Result.success(items)

    override suspend fun createPrescription(request: com.autamedica.android.domain.model.CreatePrescriptionRequest): Result<Prescription> =
        Result.success(items.first())

    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> =
        Result.success(Unit)

    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<com.autamedica.android.domain.model.PatientSearchPage> =
        Result.success(com.autamedica.android.domain.model.PatientSearchPage(emptyList()))

    override suspend fun getDoctorEligibility(): Result<com.autamedica.android.domain.model.DoctorEligibility> =
        Result.success(com.autamedica.android.domain.model.DoctorEligibility(true, "MN 12345", "valid"))

    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<com.autamedica.android.domain.model.DownloadedPrescriptionPdf> =
        downloadResult
}

private class FakeMedicalCertificateRepository(
    private val items: List<MedicalCertificate> = emptyList(),
) : MedicalCertificateRepository {
    var result: Result<List<MedicalCertificate>> = Result.success(items)
    override suspend fun getPatientCertificates(): Result<List<MedicalCertificate>> = result
    override suspend fun getCertificateById(id: String): Result<MedicalCertificate> {
        val item = items.find { it.id == id }
        return if (item != null) Result.success(item) else Result.failure(NoSuchElementException())
    }

    override suspend fun getCertificatePdfDownloadUrl(certificate: MedicalCertificate): Result<String> =
        Result.failure(UnsupportedOperationException("Certificate PDF download is not exercised by this test"))

    override suspend fun getDoctorCertificates(patientId: String?): Result<List<MedicalCertificate>> =
        Result.success(items)

    override suspend fun createCertificate(request: CreateCertificateRequest): Result<MedicalCertificate> =
        Result.success(items.first())
}

private class FakeMedicalOrderRepository(
    private val items: List<MedicalOrder> = emptyList(),
) : MedicalOrderRepository {
    override suspend fun getDoctorMedicalOrders(): Result<List<MedicalOrder>> = Result.success(items)
    override suspend fun getPatientMedicalOrders(): Result<List<MedicalOrder>> = Result.success(items)
    override suspend fun getMedicalOrderById(id: String): Result<MedicalOrder> {
        val item = items.find { it.id == id }
        return if (item != null) Result.success(item) else Result.failure(NoSuchElementException())
    }
    override suspend fun createMedicalOrder(request: CreateMedicalOrderRequest): Result<MedicalOrder> =
        Result.success(items.first())
    override suspend fun cancelMedicalOrder(orderId: String, reason: String): Result<Unit> =
        Result.success(Unit)
}
