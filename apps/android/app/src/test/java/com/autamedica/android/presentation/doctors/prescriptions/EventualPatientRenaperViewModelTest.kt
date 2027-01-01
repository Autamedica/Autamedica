package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.EventualPatientRenaperPreview
import com.autamedica.android.domain.model.PatientSearchPage
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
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
class EventualPatientRenaperViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var repository: FakeRenaperPrescriptionRepository
    private lateinit var viewModel: DoctorPrescriptionsViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        repository = FakeRenaperPrescriptionRepository()
        viewModel = DoctorPrescriptionsViewModel(repository)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `lookupEventualPatientRenaper exposes official name and masked address before confirmation`() = runTest {
        repository.nextPreviewResult = Result.success(
            EventualPatientRenaperPreview(
                matched = true,
                fallbackToManual = false,
                identityStatus = "verified_renaper",
                source = "msal_bus_renaper",
                officialFullName = "LAURA SYNTHETIC DEMO",
                maskedDni = "*****456",
                sex = "F",
                gender = "female",
                birthDate = "1991-06-15",
                maskedCuil = "27-******-8",
                maskedAddress = "*** · ROSARIO, SANTA FE",
                hasAddress = true,
                coverageName = "OSDE",
            ),
        )

        viewModel.lookupEventualPatientRenaper("30123456", "F")

        val state = viewModel.uiState.value
        assertThat(state.isLookingUpRenaper).isFalse()
        assertThat(state.needsManualName).isFalse()
        assertThat(state.renaperPreview?.officialFullName).isEqualTo("LAURA SYNTHETIC DEMO")
        assertThat(state.renaperPreview?.maskedAddress).isEqualTo("*** · ROSARIO, SANTA FE")
        assertThat(state.renaperPreview?.isVerifiedRenaper).isTrue()
    }

    @Test
    fun `lookupEventualPatientRenaper falls back cleanly to manual inline mode when RENAPER fails`() = runTest {
        repository.nextPreviewResult = Result.failure(IllegalStateException("network_down"))

        viewModel.lookupEventualPatientRenaper("30123456", "M")

        val state = viewModel.uiState.value
        assertThat(state.isLookingUpRenaper).isFalse()
        assertThat(state.needsManualName).isTrue()
        assertThat(state.renaperPreview?.matched).isFalse()
        assertThat(state.renaperPreview?.fallbackToManual).isTrue()
        assertThat(state.renaperPreview?.identityStatus).isEqualTo("unverified")
    }

    @Test
    fun `registerEventualPatientWithIdentity confirms patient and clears preview without blocking on empty address`() = runTest {
        val registered = PrescriptionPatientItem(
            patientId = "pat-eventual-1531",
            fullName = "CARLOS MANUAL DEMO",
            dni = "32444555",
            birthDate = "1988-03-10",
            contact = "+5491144443333",
            identityStatus = "unverified",
            maskedAddress = null,
        )
        repository.nextRegisterResult = Result.success(registered)

        viewModel.registerEventualPatientWithIdentity(
            dni = "32444555",
            gender = "M",
            contact = "+5491144443333",
            manualName = "CARLOS MANUAL DEMO",
            birthDate = "1988-03-10",
            addressOptional = null,
            manualFallback = true,
        )

        val state = viewModel.uiState.value
        assertThat(state.isRegisteringDni).isFalse()
        assertThat(state.selectedPatient?.patientId).isEqualTo("pat-eventual-1531")
        assertThat(state.patientId).isEqualTo("pat-eventual-1531")
        assertThat(state.renaperPreview).isNull()
        assertThat(repository.lastManualFallback).isTrue()
        assertThat(repository.lastAddressOptional).isNull()
    }

    private class FakeRenaperPrescriptionRepository : PrescriptionRepository {
        var nextPreviewResult: Result<EventualPatientRenaperPreview> = Result.success(
            EventualPatientRenaperPreview(
                matched = false,
                fallbackToManual = true,
                identityStatus = "unverified",
                reason = "not_found",
            ),
        )
        var nextRegisterResult: Result<PrescriptionPatientItem> = Result.failure(IllegalStateException("unset"))
        var lastManualFallback: Boolean = false
        var lastAddressOptional: String? = null

        override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(emptyList())
        override suspend fun getPrescriptionById(id: String): Result<Prescription> = Result.failure(UnsupportedOperationException())
        override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> = Result.success(emptyList())
        override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> = Result.failure(UnsupportedOperationException())
        override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = Result.success(Unit)
        override suspend fun searchEligiblePatients(query: String, cursor: String?, limit: Int): Result<PatientSearchPage> =
            Result.success(PatientSearchPage(items = emptyList(), nextCursor = null, hasMore = false))
        override suspend fun getDoctorEligibility(): Result<DoctorEligibility> = Result.success(
            DoctorEligibility(
                isEligible = true,
                doctorLicense = "MN 12345",
                validationStatus = "valid",
                countryCode = "AR",
            ),
        )
        override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<DownloadedPrescriptionPdf> =
            Result.failure(UnsupportedOperationException())

        override suspend fun lookupEventualPatientRenaper(dni: String, gender: String): Result<EventualPatientRenaperPreview> =
            nextPreviewResult

        override suspend fun registerEventualPatientWithIdentity(
            documentNumber: String,
            gender: String,
            contact: String,
            fullNameFallback: String?,
            birthDate: String?,
            addressOptional: String?,
            manualFallback: Boolean,
        ): Result<PrescriptionPatientItem> {
            lastManualFallback = manualFallback
            lastAddressOptional = addressOptional
            return nextRegisterResult
        }
    }
}
