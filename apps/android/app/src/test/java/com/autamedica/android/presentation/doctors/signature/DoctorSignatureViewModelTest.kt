package com.autamedica.android.presentation.doctors.signature

import com.autamedica.android.R
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.DoctorVisualIdentityClient
import com.autamedica.android.data.repository.DoctorVisualIdentityException
import com.autamedica.android.data.repository.SssRefepsAutocompleteClient
import com.autamedica.android.data.repository.SssRefepsAutocompleteResult
import com.autamedica.android.domain.model.DoctorAccessStatus
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.DoctorCredentialFile
import com.autamedica.android.domain.model.DoctorProfessionalProfileUpdate
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.DoctorStats
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.autamedica.android.domain.model.PatientDetail
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Before
import org.junit.Test

private class FakeDoctorVisualIdentityClient : DoctorVisualIdentityClient(
    supabaseClient = mockk<SupabaseClient>(relaxed = true),
    sharedHttp = OkHttpClient(),
    json = Json { ignoreUnknownKeys = true },
) {
    var fileResult: Result<DoctorCredentialFile> = Result.failure(IllegalStateException("not submitted"))
    val credentialCalls = mutableListOf<Pair<DoctorCredential, String>>()

    override suspend fun uploadCredential(
        item: DoctorCredential,
        bytes: ByteArray,
        expectedUserId: String,
    ): Result<DoctorCredentialFile> {
        credentialCalls += item to expectedUserId
        return fileResult
    }

    val uploadResults = mutableMapOf<DoctorVisualAssetType, Result<String>>()
    var updateProfileResult: Result<String> = Result.success("doc-1")
    val uploadedAssets = mutableListOf<Pair<DoctorVisualAssetType, String>>()
    val profileUpdates = mutableListOf<DoctorProfessionalProfileUpdate>()

    override suspend fun uploadVisualAsset(
        type: DoctorVisualAssetType,
        bytes: ByteArray,
        mimeType: String,
        expectedUserId: String,
    ): Result<String> {
        uploadedAssets += type to mimeType
        return uploadResults[type] ?: Result.failure(IllegalStateException("no stub for $type"))
    }

    override suspend fun updateProfessionalProfile(
        update: DoctorProfessionalProfileUpdate,
        expectedUserId: String,
    ): Result<String> {
        profileUpdates += update
        return updateProfileResult
    }
}

private class FakeSignatureDoctorRepository(
    var profile: DoctorProfile? = null,
) : DoctorRepository {
    override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> =
        profile?.let { Result.success(it) } ?: Result.failure(IllegalStateException("missing doctor profile"))
    override suspend fun getDoctorStats(doctorId: String): Result<DoctorStats> = Result.success(DoctorStats())
    override suspend fun getDoctorPatients(doctorId: String): Result<List<PatientSummary>> = Result.success(emptyList())
    override suspend fun getPatientDetail(doctorId: String, patientId: String): Result<PatientDetail> =
        Result.failure(UnsupportedOperationException("unused"))
}

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorSignatureViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var supabaseClient: SupabaseClient
    private lateinit var securePreferences: SecurePreferences
    private lateinit var visualIdentityClient: FakeDoctorVisualIdentityClient
    private lateinit var doctorRepository: FakeSignatureDoctorRepository
    private lateinit var viewModel: DoctorSignatureViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        supabaseClient = mockk(relaxed = true)
        securePreferences = mockk(relaxed = true)
        visualIdentityClient = FakeDoctorVisualIdentityClient()
        doctorRepository = FakeSignatureDoctorRepository()
        viewModel = DoctorSignatureViewModel(
            supabaseClient = supabaseClient,
            securePreferences = securePreferences,
            visualIdentityClient = visualIdentityClient,
            doctorRepository = doctorRepository,
        )
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `rejects short license number before querying backend`() = runTest(testDispatcher) {
        viewModel.validateDoctorLicense(dni = "12345678909", medicalLicense = "12")
        val state = viewModel.state.value
        assertThat(state.isLoading).isFalse()
        assertThat(state.sisaValidated).isFalse()
        assertThat(state.errorMessageRes).isEqualTo(R.string.reg_signature_error_invalid_license_generic)
    }

    @Test
    fun `short license error uses AR resource for Argentine doctor instead of BR CRM message`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-ar"
        doctorRepository.profile = DoctorProfile(
            id = "doc-ar-1",
            userId = "doc-user-ar",
            licenseNumber = "44556",
            specialty = "Clínica Médica",
            countryCode = "AR",
            licenseType = "MN",
        )
        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()

        viewModel.validateDoctorLicense(dni = "32456789", medicalLicense = "12")
        assertThat(viewModel.state.value.errorMessageRes)
            .isEqualTo(R.string.reg_signature_error_invalid_license_ar)
    }

    @Test
    fun `clearError resets validation and error state`() = runTest(testDispatcher) {
        viewModel.validateDoctorLicense(dni = "12345678909", medicalLicense = "12")
        assertThat(viewModel.state.value.errorMessageRes).isNotNull()
        viewModel.clearError()
        assertThat(viewModel.state.value.errorMessageRes).isNull()
        assertThat(viewModel.state.value.errorMessage).isNull()
    }

    @Test
    fun missingIdentityCannotUploadAndFailedReplacementPreservesRejectionUntilSuccessfulRetry() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "owner"
        val bytes = "%PDF-synthetic".toByteArray()
        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()
        assertThat(viewModel.state.value.blockedAccess?.status).isEqualTo(DoctorAccessStatus.ERROR)
        viewModel.uploadCredential(DoctorCredential.DEGREE, bytes)
        advanceUntilIdle()
        assertThat(visualIdentityClient.credentialCalls).isEmpty()

        val rejected = DoctorCredentialFile("degree", "rejected", "2026-12-01", "2026-12-02", "Ilegible")
        doctorRepository.profile = DoctorProfile(
            id = "doctor", userId = "owner", specialty = "Clínica", licenseNumber = "123",
            licenseType = "MN", countryCode = "AR", active = false, credentialFiles = listOf(rejected),
        )
        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()
        viewModel.uploadCredential(DoctorCredential.DEGREE, bytes)
        advanceUntilIdle()
        assertThat(viewModel.state.value.fileError).isEqualTo(DoctorCredential.DEGREE)
        assertThat(viewModel.state.value.files).containsExactly(rejected)
        val submitted = DoctorCredentialFile("degree", "pending_review", "2026-12-03")
        visualIdentityClient.fileResult = Result.success(submitted)
        viewModel.uploadCredential(DoctorCredential.DEGREE, bytes)
        viewModel.uploadCredential(DoctorCredential.DEGREE, bytes)
        advanceUntilIdle()
        assertThat(visualIdentityClient.credentialCalls).hasSize(2)
        assertThat(visualIdentityClient.credentialCalls.last().second).isEqualTo("owner")
        assertThat(viewModel.state.value.files).containsExactly(submitted)
        assertThat(viewModel.state.value.fileError).isNull()
        assertThat(viewModel.state.value.sisaValidated).isFalse()
    }

    @Test
    fun `loadDoctorJurisdiction populates BR credentials and visual asset previews`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-br"
        doctorRepository.profile = DoctorProfile(
            id = "doc-1",
            userId = "doc-user-br",
            licenseNumber = "123456",
            specialty = "Cardiologia",
            countryCode = "BR",
            licenseType = "CRM",
            ufBrazil = "SP",
            rqeNumber = "77889",
            cpf = "52998224725",
            professionalAddress = "Av. Brasil 100",
            hasSignature = true,
            hasStamp = true,
            signatureImageUrl = "https://storage.test/sig.png",
            stampImageUrl = "https://storage.test/stamp.png",
            isLicenseValidated = true,
        )

        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()

        val state = viewModel.state.value
        assertThat(state.isLoadingProfile).isFalse()
        assertThat(state.careCountry).isEqualTo("BR")
        assertThat(state.licenseType).isEqualTo("CRM")
        assertThat(state.licenseNumber).isEqualTo("123456")
        assertThat(state.ufBrazil).isEqualTo("SP")
        assertThat(state.rqeNumber).isEqualTo("77889")
        assertThat(state.cpf).isEqualTo("52998224725")
        assertThat(state.signatureImageUrl).isEqualTo("https://storage.test/sig.png")
        assertThat(state.stampImageUrl).isEqualTo("https://storage.test/stamp.png")
        assertThat(state.sisaValidated).isTrue()
    }

    @Test
    fun `uploadVisualAsset stores signature and stamp URLs and maps errors`() = runTest(testDispatcher) {
        val sample = byteArrayOf(1, 2, 3)
        viewModel.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, sample, "image/png")
        advanceUntilIdle()
        assertThat(visualIdentityClient.uploadedAssets).isEmpty()
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "owner"
        doctorRepository.profile = DoctorProfile(
            id = "doctor", userId = "owner", licenseNumber = "12345", specialty = "Clínica",
            licenseType = "MN", countryCode = "AR", active = false, guardApproved = false,
            verificationStatus = "pending_review",
        )
        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()
        visualIdentityClient.uploadResults[DoctorVisualAssetType.SIGNATURE] =
            Result.success("https://storage.test/new-sig.png")
        visualIdentityClient.uploadResults[DoctorVisualAssetType.STAMP] =
            Result.failure(DoctorVisualIdentityException(404, "doctor_profile_not_found"))

        viewModel.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, sample, "image/png")
        advanceUntilIdle()

        assertThat(viewModel.state.value.signatureImageUrl).isEqualTo("https://storage.test/new-sig.png")
        assertThat(viewModel.state.value.signatureSuccessRes).isEqualTo(R.string.doctor_visual_signature_saved)
        assertThat(viewModel.state.value.signatureErrorRes).isNull()

        viewModel.uploadVisualAsset(DoctorVisualAssetType.STAMP, sample, "image/jpeg")
        advanceUntilIdle()

        assertThat(viewModel.state.value.stampImageUrl).isNull()
        assertThat(viewModel.state.value.stampErrorRes).isEqualTo(R.string.doctor_visual_asset_error_not_found)
        assertThat(visualIdentityClient.uploadedAssets).containsExactly(
            DoctorVisualAssetType.SIGNATURE to "image/png",
            DoctorVisualAssetType.STAMP to "image/jpeg",
        ).inOrder()
    }

    @Test
    fun `saveProfessionalProfile validates locally and maps API conflict and review errors`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-ar"
        doctorRepository.profile = DoctorProfile(
            id = "doc-ar-1",
            userId = "doc-user-ar",
            licenseNumber = "44556",
            specialty = "",
            countryCode = "AR",
            licenseType = "MN",
        )

        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()

        // Missing specialty fails locally without calling API.
        viewModel.saveProfessionalProfile()
        assertThat(viewModel.state.value.profileSaveErrorRes).isEqualTo(R.string.doctor_credentials_error_specialty_required)
        assertThat(visualIdentityClient.profileUpdates).isEmpty()

        // Valid AR profile succeeds and refreshes snapshot.
        viewModel.onSpecialtyChange("Pediatría")
        viewModel.onRefepsIdChange("REFEPS-99")
        viewModel.onEnrollmentJurisdictionChange("CABA")
        visualIdentityClient.updateProfileResult = Result.success("doc-ar-1")

        viewModel.saveProfessionalProfile()
        advanceUntilIdle()

        assertThat(visualIdentityClient.profileUpdates).hasSize(1)
        assertThat(viewModel.state.value.profileSaveSuccessRes).isEqualTo(R.string.doctor_credentials_saved_success)
        assertThat(viewModel.state.value.profileSaveErrorRes).isNull()

        viewModel.saveProfessionalProfile()
        advanceUntilIdle()
        assertThat(visualIdentityClient.profileUpdates).hasSize(1)
        assertThat(viewModel.state.value.hasChanges).isFalse()

        // 409 maps to duplicate error.
        viewModel.onLicenseNumberChange("55667")
        visualIdentityClient.updateProfileResult = Result.failure(
            DoctorVisualIdentityException(409, "license_number_already_exists"),
        )
        viewModel.saveProfessionalProfile()
        advanceUntilIdle()
        assertThat(viewModel.state.value.profileSaveErrorRes).isEqualTo(R.string.doctor_credentials_error_duplicate)

        // 403 maps to administrative review error.
        visualIdentityClient.updateProfileResult = Result.failure(
            DoctorVisualIdentityException(403, "care_country_credential_change_requires_review"),
        )
        viewModel.saveProfessionalProfile()
        advanceUntilIdle()
        assertThat(viewModel.state.value.profileSaveErrorRes).isEqualTo(R.string.doctor_credentials_error_review_required)
    }

    @Test
    fun `maps cfm_license_not_verified to localized pending verification resource instead of raw code`() {
        assertThat(mapSignatureVerificationErrorRes("cfm_license_not_verified"))
            .isEqualTo(R.string.signature_error_cfm_not_verified)
        assertThat(mapSignatureVerificationErrorRes("cfm_license_invalid"))
            .isEqualTo(R.string.reg_signature_error_invalid_license_br)
        assertThat(mapSignatureVerificationErrorRes("invalid_argentine_dni"))
            .isEqualTo(R.string.reg_signature_error_invalid_dni_ar)
        assertThat(mapSignatureVerificationErrorRes("unknown_error"))
            .isEqualTo(R.string.signature_error_verification_failed)
    }

    @Test
    fun `loadDoctorJurisdiction autocompletes missing AR REFEPS from SSS profile without overwriting saved values`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-ar"
        val profileRepo = object : ProfileRepository {
            override suspend fun getProfile(): Result<User> = Result.success(
                User(
                    id = "doc-user-ar",
                    email = "ar@example.invalid",
                    role = UserRole.DOCTOR,
                    sssValidationStatus = "valid",
                    sssMatriculaNacional = "MN145890",
                ),
            )
            override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> = Result.success(null)
            override suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User> =
                Result.failure(UnsupportedOperationException())
            override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit> =
                Result.success(Unit)
        }
        val vm = DoctorSignatureViewModel(
            supabaseClient = supabaseClient,
            securePreferences = securePreferences,
            visualIdentityClient = visualIdentityClient,
            doctorRepository = doctorRepository,
            profileRepository = profileRepo,
        )

        doctorRepository.profile = DoctorProfile(
            id = "doc-ar-1",
            userId = "doc-user-ar",
            licenseNumber = "145890",
            specialty = "Clínica Médica",
            countryCode = "AR",
            licenseType = "MN",
            sssValidationStatus = "valid",
            refepsId = null,
        )

        vm.loadDoctorJurisdiction()
        advanceUntilIdle()

        assertThat(vm.state.value.refepsId).isEqualTo("MN145890")
        assertThat(vm.state.value.refepsAutocompletedFromSss).isTrue()
        assertThat(vm.state.value.hasChanges).isTrue()

        // Existing real REFEPS is preserved and not overwritten by SSS candidate.
        doctorRepository.profile = doctorRepository.profile?.copy(refepsId = "541000000001")
        vm.loadDoctorJurisdiction()
        advanceUntilIdle()

        assertThat(vm.state.value.refepsId).isEqualTo("541000000001")
        assertThat(vm.state.value.refepsAutocompletedFromSss).isFalse()
        assertThat(vm.state.value.hasChanges).isFalse()
    }

    @Test
    fun `autocompleteRefepsFromSss populates AR REFEPS from live SSS client and ignores BR doctors`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-ar"
        var stubResult: Result<SssRefepsAutocompleteResult?> = Result.success(
            SssRefepsAutocompleteResult(
                refepsCode = "541000000099",
                matchedLicense = "MN 145890",
                profession = "Cardiología",
            ),
        )
        val fakeSssClient = object : SssRefepsAutocompleteClient(
            sharedHttp = OkHttpClient(),
            json = Json { ignoreUnknownKeys = true },
        ) {
            override suspend fun lookupByDniOrLicense(
                dni: String?,
                licenseNumber: String?,
            ): Result<SssRefepsAutocompleteResult?> = stubResult
        }

        val vm = DoctorSignatureViewModel(
            supabaseClient = supabaseClient,
            securePreferences = securePreferences,
            visualIdentityClient = visualIdentityClient,
            doctorRepository = doctorRepository,
            sssRefepsClient = fakeSssClient,
        )

        doctorRepository.profile = DoctorProfile(
            id = "doc-ar-1",
            userId = "doc-user-ar",
            licenseNumber = "145890",
            specialty = "",
            countryCode = "AR",
            licenseType = "MN",
            refepsId = null,
        )
        vm.loadDoctorJurisdiction()
        advanceUntilIdle()

        vm.autocompleteRefepsFromSss(dni = "30123456")
        advanceUntilIdle()

        assertThat(vm.state.value.refepsId).isEqualTo("541000000099")
        assertThat(vm.state.value.specialty).isEqualTo("Cardiología")
        assertThat(vm.state.value.refepsAutocompletedFromSss).isTrue()
        assertThat(vm.state.value.sssLookupStatusRes).isEqualTo(R.string.doctor_refeps_sss_autocompleted)

        stubResult = Result.success(null)
        vm.autocompleteRefepsFromSss(dni = "30123456")
        advanceUntilIdle()
        assertThat(vm.state.value.sssLookupStatusRes).isEqualTo(R.string.doctor_refeps_sss_not_found)
    }
}
