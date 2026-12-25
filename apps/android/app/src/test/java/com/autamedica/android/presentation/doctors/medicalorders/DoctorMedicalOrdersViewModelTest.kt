package com.autamedica.android.presentation.doctors.medicalorders

import androidx.lifecycle.SavedStateHandle
import com.autamedica.android.R
import com.autamedica.android.domain.model.CreateMedicalOrderRequest
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.IssuanceTwoFactorReason
import com.autamedica.android.domain.model.IssuanceTwoFactorRequiredException
import com.autamedica.android.domain.model.IssuanceTwoFactorStatus
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.StudyType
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

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorMedicalOrdersViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var fakeMedicalOrderRepo: FakeMedicalOrderRepository
    private lateinit var fakePrescriptionRepo: FakePrescriptionRepository
    private lateinit var viewModel: DoctorMedicalOrdersViewModel

    private val sampleOrders = listOf(
        MedicalOrder(
            id = "order-1",
            cuir = "AR-ORD-20260912-001091",
            status = "signed",
            studyType = StudyType.LABORATORY,
            practices = listOf(PracticeItem("Hemograma completo"), PracticeItem("Glucemia en ayunas")),
            diagnosis = "Control anual de rutina",
            notes = "Ayuno 8 hs",
            qrCodeContent = "https://autamedica.com/verify/AR-ORD-20260912-001091",
            signedPdfUrl = "https://bucket/order-1.pdf",
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Juan Pérez",
            patientDni = "30123456",
            createdAt = "2026-09-12T10:00:00Z",
        ),
        MedicalOrder(
            id = "order-2",
            cuir = "AR-ORD-20260910-002488",
            status = "signed",
            studyType = StudyType.IMAGING,
            practices = listOf(PracticeItem("Ecografía abdominal completa")),
            diagnosis = "Dolor en hipocondrio derecho",
            notes = "Ayuno 6 hs y vejiga llena",
            qrCodeContent = "https://autamedica.com/verify/AR-ORD-20260910-002488",
            signedPdfUrl = null,
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "María López",
            patientDni = "28987654",
            createdAt = "2026-09-10T15:30:00Z",
        ),
        MedicalOrder(
            id = "order-3",
            cuir = "AR-ORD-20260908-003311",
            status = "signed",
            studyType = StudyType.CARDIOLOGY,
            practices = listOf(PracticeItem("Electrocardiograma (ECG)")),
            diagnosis = "Palpitaciones y disnea de esfuerzo",
            notes = null,
            qrCodeContent = "https://autamedica.com/verify/AR-ORD-20260908-003311",
            signedPdfUrl = null,
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Carlos Rossi",
            patientDni = "25111222",
            createdAt = "2026-09-08T09:15:00Z",
        ),
    )

    private val samplePatients = listOf(
        PrescriptionPatientItem(
            patientId = "pat-1",
            fullName = "Juan Pérez",
            dni = "30123456",
            birthDate = "1985-05-12",
        ),
        PrescriptionPatientItem(
            patientId = "pat-2",
            fullName = "María López",
            dni = "28987654",
            birthDate = "1990-11-23",
        ),
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeMedicalOrderRepo = FakeMedicalOrderRepository(sampleOrders)
        fakePrescriptionRepo = FakePrescriptionRepository(samplePatients)
        viewModel = DoctorMedicalOrdersViewModel(fakeMedicalOrderRepo, fakePrescriptionRepo, SavedStateHandle())
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `loadOrders populates orders and computes counters correctly`() = runTest {
        val state = viewModel.uiState.value
        assertThat(state.orders).hasSize(3)
        assertThat(state.filteredOrders).hasSize(3)
        assertThat(state.totalCount).isEqualTo(3)
        assertThat(state.labCount).isEqualTo(1)
        assertThat(state.imagingCount).isEqualTo(1)
        assertThat(state.cardioCount).isEqualTo(1)
        assertThat(state.otherCount).isEqualTo(0)
    }

    @Test
    fun `filter by LABORATORY updates filtered orders list`() = runTest {
        viewModel.setFilter(OrderFilter.LABORATORY)
        val state = viewModel.uiState.value
        assertThat(state.filteredOrders).hasSize(1)
        assertThat(state.filteredOrders.first().studyType).isEqualTo(StudyType.LABORATORY)
    }

    @Test
    fun `search query filters by patient name or practice`() = runTest {
        viewModel.onSearchQueryChange("Ecografía")
        val state = viewModel.uiState.value
        assertThat(state.filteredOrders).hasSize(1)
        assertThat(state.filteredOrders.first().id).isEqualTo("order-2")
    }

    @Test
    fun `createOrder calls repository and reloads list`() = runTest {
        viewModel.selectPatient(samplePatients.first())
        viewModel.onStudyTypeChange(StudyType.OTHER)
        viewModel.updatePractice(0, "Espirometría computarizada")
        viewModel.onDiagnosisChange("Asma bronquial leve")
        viewModel.onNotesChange("Sin medicación inhalatoria 12 hs previas")

        var successCalled = false
        viewModel.createOrder(onSuccess = { successCalled = true })

        assertThat(successCalled).isTrue()
        val state = viewModel.uiState.value
        assertThat(state.orders).hasSize(4)
        assertThat(state.userMessage).contains("AR-ORD")
    }

    @Test
    fun `createOrder without diagnosis sets error message`() = runTest {
        viewModel.selectPatient(samplePatients.first())
        viewModel.updatePractice(0, "Hemograma")
        viewModel.onDiagnosisChange("")

        viewModel.createOrder()

        val state = viewModel.uiState.value
        assertThat(state.errorMessage).contains("diagnóstico")
    }

    @Test
    fun `createOrder failure propagates error detail into errorMessageArgs`() = runTest {
        fakeMedicalOrderRepo.createOrderError = IllegalStateException("El profesional no tiene vínculo clínico activo con este paciente.")
        viewModel.selectPatient(samplePatients.first())
        viewModel.updatePractice(0, "Hemograma completo")
        viewModel.onDiagnosisChange("Anemia ferropénica")

        viewModel.createOrder()

        val state = viewModel.uiState.value
        assertThat(state.errorMessage).contains("vínculo clínico activo")
        assertThat(state.errorMessageArgs).containsExactly("El profesional no tiene vínculo clínico activo con este paciente.")
    }

    @Test
    fun realLicenseWithoutApprovalAndFailedReloadBlockBothOrderEntryPointsAndExternalPatients() = runTest {
        fakePrescriptionRepo.eligibility = fakePrescriptionRepo.eligibility.copy(
            isEligible = false, validationStatus = "pending_review", countryCode = "AR",
        )
        viewModel.loadEligibility()
        viewModel.selectPatient(samplePatients.first())
        viewModel.updatePractice(0, "Hemograma")
        viewModel.onDiagnosisChange("Control")
        viewModel.createOrder()
        viewModel.registerEventualPatientByDni("00000000", "X", "synthetic@example.invalid")
        assertThat(fakeMedicalOrderRepo.createOrderCalls).isEqualTo(0)
        assertThat(fakePrescriptionRepo.registrations).isEqualTo(0)

        fakePrescriptionRepo.eligibility = fakePrescriptionRepo.eligibility.copy(isEligible = true)
        viewModel.loadEligibility()
        assertThat(viewModel.uiState.value.doctorEligibility?.isEligible).isTrue()
        fakePrescriptionRepo.failed = true
        viewModel.loadEligibility()
        assertThat(viewModel.uiState.value.doctorEligibility).isNull()
        assertThat(viewModel.uiState.value.isLoadingEligibility).isFalse()
        viewModel.createOrder("patient", StudyType.OTHER, listOf(PracticeItem("Estudio")), "Control")
        assertThat(fakeMedicalOrderRepo.createOrderCalls).isEqualTo(0)
    }

    @Test
    fun `createOrder blocks pending doctor with placeholder license before calling repository`() = runTest {
        fakePrescriptionRepo.eligibility = DoctorEligibility(
            isEligible = false,
            doctorLicense = "MN PENDING-368b9557",
            validationStatus = "pending",
            reason = "Tu matrícula aún está pendiente de verificación.",
            countryCode = "AR",
        )
        viewModel.loadEligibility()
        viewModel.selectPatient(samplePatients.first())
        viewModel.updatePractice(0, "Hemograma completo")
        viewModel.onDiagnosisChange("Control anual")

        var successCalled = false
        viewModel.createOrder(onSuccess = { successCalled = true })

        assertThat(successCalled).isFalse()
        assertThat(fakeMedicalOrderRepo.createOrderCalls).isEqualTo(0)
        val state = viewModel.uiState.value
        assertThat(state.errorMessage).contains("pendiente")
        assertThat(state.errorAction)
            .isEqualTo(com.autamedica.android.presentation.doctors.common.ClinicalErrorAction.ACTIVATE_CERTIFICATE)
    }

    @Test
    fun `entering orders detects missing two factor before doctor fills form`() = runTest {
        fakeMedicalOrderRepo.twoFactorStatusResult = Result.success(IssuanceTwoFactorStatus.NOT_ENROLLED)
        val freshVm = DoctorMedicalOrdersViewModel(fakeMedicalOrderRepo, fakePrescriptionRepo, SavedStateHandle())

        val state = freshVm.uiState.value
        assertThat(state.twoFactorStatus).isEqualTo(IssuanceTwoFactorStatus.NOT_ENROLLED)
        assertThat(state.requiresTwoFactorSetup).isTrue()
        assertThat(state.isCheckingTwoFactor).isFalse()
    }

    @Test
    fun `missing two factor stops submission without server call, preserves draft, and clears on return`() = runTest {
        fakeMedicalOrderRepo.twoFactorStatusResult = Result.success(IssuanceTwoFactorStatus.NOT_ENROLLED)
        val savedStateHandle = SavedStateHandle()
        val ordersVm = DoctorMedicalOrdersViewModel(fakeMedicalOrderRepo, fakePrescriptionRepo, savedStateHandle)

        ordersVm.initCreateOrder("")
        ordersVm.selectPatient(samplePatients.first())
        ordersVm.onStudyTypeChange(StudyType.IMAGING)
        ordersVm.updatePractice(0, "Radiografía de tórax")
        ordersVm.onDiagnosisChange("R05 - Tos")
        ordersVm.onNotesChange("Control en guardia")

        var successCalled = false
        ordersVm.createOrder(onSuccess = { successCalled = true })

        assertThat(successCalled).isFalse()
        assertThat(fakeMedicalOrderRepo.createOrderCalls).isEqualTo(0)
        val blockedState = ordersVm.uiState.value
        assertThat(blockedState.twoFactorErrorReason).isEqualTo(IssuanceTwoFactorReason.NOT_ENROLLED)
        assertThat(blockedState.errorMessageResId).isEqualTo(R.string.doctor_orders_2fa_err_not_enrolled)
        assertThat(blockedState.selectedPatient?.patientId).isEqualTo("pat-1")
        assertThat(blockedState.studyType).isEqualTo(StudyType.IMAGING)
        assertThat(blockedState.practices).containsExactly("Radiografía de tórax")
        assertThat(blockedState.diagnosis).isEqualTo("R05 - Tos")
        assertThat(blockedState.notes).isEqualTo("Control en guardia")

        // Doctor activates 2FA and returns to the app: status refreshes, error clears, draft remains intact
        fakeMedicalOrderRepo.twoFactorStatusResult = Result.success(IssuanceTwoFactorStatus.READY)
        ordersVm.loadTwoFactorStatus()

        val resumedState = ordersVm.uiState.value
        assertThat(resumedState.twoFactorStatus).isEqualTo(IssuanceTwoFactorStatus.READY)
        assertThat(resumedState.requiresTwoFactorSetup).isFalse()
        assertThat(resumedState.twoFactorErrorReason).isNull()
        assertThat(resumedState.errorMessageResId).isNull()
        assertThat(resumedState.diagnosis).isEqualTo("R05 - Tos")
        assertThat(resumedState.practices).containsExactly("Radiografía de tórax")

        ordersVm.createOrder(onSuccess = { successCalled = true })
        assertThat(successCalled).isTrue()
        assertThat(fakeMedicalOrderRepo.createOrderCalls).isEqualTo(1)
    }

    @Test
    fun `saved state handle restores loaded order draft when returning after process recreation`() = runTest {
        val sharedHandle = SavedStateHandle()
        val firstVm = DoctorMedicalOrdersViewModel(fakeMedicalOrderRepo, fakePrescriptionRepo, sharedHandle)
        firstVm.initCreateOrder("")
        firstVm.selectPatient(samplePatients.first())
        firstVm.onStudyTypeChange(StudyType.CARDIOLOGY)
        firstVm.updatePractice(0, "Electrocardiograma (ECG)")
        firstVm.addPractice("Troponina ultrasensible")
        firstVm.onDiagnosisChange("Dolor torácico agudo")
        firstVm.onNotesChange("Urgente guardia")

        val recreatedVm = DoctorMedicalOrdersViewModel(fakeMedicalOrderRepo, fakePrescriptionRepo, sharedHandle)
        recreatedVm.initCreateOrder("")

        val restored = recreatedVm.uiState.value
        assertThat(restored.patientId).isEqualTo("pat-1")
        assertThat(restored.studyType).isEqualTo(StudyType.CARDIOLOGY)
        assertThat(restored.practices).containsExactly("Electrocardiograma (ECG)", "Troponina ultrasensible").inOrder()
        assertThat(restored.diagnosis).isEqualTo("Dolor torácico agudo")
        assertThat(restored.notes).isEqualTo("Urgente guardia")
    }

    @Test
    fun `repository two factor required exception preserves draft and sets typed error reason`() = runTest {
        fakeMedicalOrderRepo.createOrderError = IssuanceTwoFactorRequiredException(
            reason = IssuanceTwoFactorReason.VERIFICATION_CANCELLED,
            message = "passkey_required",
        )
        viewModel.initCreateOrder("")
        viewModel.selectPatient(samplePatients.first())
        viewModel.updatePractice(0, "Hemograma completo")
        viewModel.onDiagnosisChange("Fiebre sin foco")

        viewModel.createOrder()

        val state = viewModel.uiState.value
        assertThat(state.twoFactorErrorReason).isEqualTo(IssuanceTwoFactorReason.VERIFICATION_CANCELLED)
        assertThat(state.errorMessageResId).isEqualTo(R.string.doctor_orders_2fa_err_verification_cancelled)
        assertThat(state.diagnosis).isEqualTo("Fiebre sin foco")
        assertThat(state.practices).containsExactly("Hemograma completo")
    }

    @Test
    fun `buildTwoFactorSetupUrl points directly to auth 2fa path without trailing slash duplication`() {
        assertThat(buildTwoFactorSetupUrl("https://www.autamedica.com/"))
            .isEqualTo("https://www.autamedica.com/auth/2fa")
        assertThat(buildTwoFactorSetupUrl("https://autamedica.com"))
            .isEqualTo("https://autamedica.com/auth/2fa")
    }
}

private class FakeMedicalOrderRepository(
    initialOrders: List<MedicalOrder> = emptyList(),
) : MedicalOrderRepository {

    private val orders = initialOrders.toMutableList()
    var createOrderError: Throwable? = null
    var createOrderCalls: Int = 0
    var twoFactorStatusResult: Result<IssuanceTwoFactorStatus> = Result.success(IssuanceTwoFactorStatus.READY)

    override suspend fun getIssuanceTwoFactorStatus(): Result<IssuanceTwoFactorStatus> {
        return twoFactorStatusResult
    }

    override suspend fun getDoctorMedicalOrders(): Result<List<MedicalOrder>> {
        return Result.success(orders)
    }

    override suspend fun getPatientMedicalOrders(): Result<List<MedicalOrder>> {
        return Result.success(orders)
    }

    override suspend fun getMedicalOrderById(id: String): Result<MedicalOrder> {
        val found = orders.firstOrNull { it.id == id }
        return if (found != null) Result.success(found) else Result.failure(NoSuchElementException())
    }

    override suspend fun createMedicalOrder(request: CreateMedicalOrderRequest): Result<MedicalOrder> {
        createOrderCalls++
        createOrderError?.let { return Result.failure(it) }
        val newOrder = MedicalOrder(
            id = "order-${orders.size + 1}",
            cuir = "AR-ORD-20260912-${orders.size + 1000}",
            status = "signed",
            studyType = request.studyType,
            practices = request.practices,
            diagnosis = request.diagnosis,
            notes = request.notes,
            qrCodeContent = "https://autamedica.com/verify/AR-ORD-20260912-${orders.size + 1000}",
            signedPdfUrl = null,
            doctorName = "Dr. Eduardo Da Rosa",
            doctorLicense = "MP006402",
            patientName = "Paciente Test",
            patientDni = "12345678",
            createdAt = "2026-09-12T12:00:00Z",
        )
        orders.add(0, newOrder)
        return Result.success(newOrder)
    }

    override suspend fun cancelMedicalOrder(orderId: String, reason: String): Result<Unit> {
        val index = orders.indexOfFirst { it.id == orderId }
        if (index != -1) {
            orders[index] = orders[index].copy(status = "cancelled")
            return Result.success(Unit)
        }
        return Result.failure(NoSuchElementException())
    }
}

private class FakePrescriptionRepository(
    private val patients: List<PrescriptionPatientItem>,
) : PrescriptionRepository {

    var failed = false
    var registrations = 0

    override suspend fun registerOrLookupEventualPatient(
        documentNumber: String,
        gender: String,
        contact: String,
        fullNameFallback: String?,
    ): Result<PrescriptionPatientItem> {
        registrations++
        return Result.success(patients.first())
    }

    var eligibility: DoctorEligibility = DoctorEligibility(
        isEligible = true,
        doctorLicense = "MP006402",
        validationStatus = "valid",
        reason = null,
    )

    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<com.autamedica.android.domain.model.PatientSearchPage> {
        return Result.success(com.autamedica.android.domain.model.PatientSearchNormalizer.paginateInMemory(patients, query, cursor, limit))
    }

    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> {
        return if (failed) Result.failure(IllegalStateException("permissions")) else Result.success(eligibility)
    }

    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun getPrescriptionById(id: String): Result<Prescription> = Result.failure(NotImplementedError())
    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> = Result.failure(NotImplementedError())
    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = Result.success(Unit)
    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<com.autamedica.android.domain.model.DownloadedPrescriptionPdf> =
        Result.failure(UnsupportedOperationException("PDF download is not exercised by this test"))
}
