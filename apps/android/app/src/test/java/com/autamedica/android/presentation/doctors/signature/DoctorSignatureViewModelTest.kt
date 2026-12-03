package com.autamedica.android.presentation.doctors.signature

import com.autamedica.android.R
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.DoctorVisualIdentityClient
import com.autamedica.android.data.repository.DoctorVisualIdentityException
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorSignatureViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var supabaseClient: SupabaseClient
    private lateinit var securePreferences: SecurePreferences
    private lateinit var visualIdentityClient: DoctorVisualIdentityClient
    private lateinit var doctorRepository: DoctorRepository
    private lateinit var profileRepository: ProfileRepository
    private lateinit var viewModel: DoctorSignatureViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        supabaseClient = mockk(relaxed = true)
        securePreferences = mockk(relaxed = true)
        visualIdentityClient = mockk(relaxed = true)
        doctorRepository = mockk(relaxed = true)
        profileRepository = mockk(relaxed = true)
        viewModel = DoctorSignatureViewModel(
            supabaseClient = supabaseClient,
            securePreferences = securePreferences,
            visualIdentityClient = visualIdentityClient,
            doctorRepository = doctorRepository,
            profileRepository = profileRepository,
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
        assertThat(state.errorMessageRes).isEqualTo(R.string.signature_error_invalid_license)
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
    fun `loadDoctorJurisdiction populates BR credentials and visual asset previews`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-br"
        coEvery { profileRepository.getProfile() } returns Result.success(
            User(id = "doc-user-br", email = "dr@br.test", role = UserRole.DOCTOR, firstName = "Lucas", lastName = "Silva"),
        )
        coEvery { doctorRepository.getDoctorProfile("doc-user-br") } returns Result.success(
            DoctorProfile(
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
            ),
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
        coEvery {
            visualIdentityClient.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, sample, "image/png")
        } returns Result.success("https://storage.test/new-sig.png")
        coEvery {
            visualIdentityClient.uploadVisualAsset(DoctorVisualAssetType.STAMP, sample, "image/jpeg")
        } returns Result.failure(DoctorVisualIdentityException(404, "doctor_profile_not_found"))

        viewModel.uploadVisualAsset(DoctorVisualAssetType.SIGNATURE, sample, "image/png")
        advanceUntilIdle()

        assertThat(viewModel.state.value.signatureImageUrl).isEqualTo("https://storage.test/new-sig.png")
        assertThat(viewModel.state.value.signatureSuccessRes).isEqualTo(R.string.doctor_visual_signature_saved)
        assertThat(viewModel.state.value.signatureErrorRes).isNull()

        viewModel.uploadVisualAsset(DoctorVisualAssetType.STAMP, sample, "image/jpeg")
        advanceUntilIdle()

        assertThat(viewModel.state.value.stampImageUrl).isNull()
        assertThat(viewModel.state.value.stampErrorRes).isEqualTo(R.string.doctor_visual_asset_error_not_found)
    }

    @Test
    fun `saveProfessionalProfile validates locally and maps API conflict and review errors`() = runTest(testDispatcher) {
        every { securePreferences.getString(SecurePreferences.KEY_USER_ID) } returns "doc-user-ar"
        coEvery { profileRepository.getProfile() } returns Result.success(
            User(id = "doc-user-ar", email = "dr@ar.test", role = UserRole.DOCTOR, firstName = "Sofía", lastName = "Gómez"),
        )
        coEvery { doctorRepository.getDoctorProfile("doc-user-ar") } returns Result.success(
            DoctorProfile(
                id = "doc-ar-1",
                userId = "doc-user-ar",
                licenseNumber = "44556",
                specialty = "",
                countryCode = "AR",
                licenseType = "MN",
            ),
        )

        viewModel.loadDoctorJurisdiction()
        advanceUntilIdle()

        // Missing specialty fails locally without calling API.
        viewModel.saveProfessionalProfile()
        assertThat(viewModel.state.value.profileSaveErrorRes).isEqualTo(R.string.doctor_credentials_error_specialty_required)
        coVerify(exactly = 0) { visualIdentityClient.updateProfessionalProfile(any()) }

        // Valid AR profile succeeds and refreshes snapshot.
        viewModel.onSpecialtyChange("Pediatría")
        viewModel.onRefepsIdChange("REFEPS-99")
        viewModel.onEnrollmentJurisdictionChange("CABA")
        coEvery { visualIdentityClient.updateProfessionalProfile(any()) } returns Result.success("doc-ar-1")

        viewModel.saveProfessionalProfile()
        advanceUntilIdle()

        assertThat(viewModel.state.value.profileSaveSuccessRes).isEqualTo(R.string.doctor_credentials_saved_success)
        assertThat(viewModel.state.value.profileSaveErrorRes).isNull()

        // 409 maps to duplicate error.
        coEvery { visualIdentityClient.updateProfessionalProfile(any()) } returns Result.failure(
            DoctorVisualIdentityException(409, "license_number_already_exists"),
        )
        viewModel.saveProfessionalProfile()
        advanceUntilIdle()
        assertThat(viewModel.state.value.profileSaveErrorRes).isEqualTo(R.string.doctor_credentials_error_duplicate)

        // 403 maps to administrative review error.
        coEvery { visualIdentityClient.updateProfessionalProfile(any()) } returns Result.failure(
            DoctorVisualIdentityException(403, "care_country_credential_change_requires_review"),
        )
        viewModel.saveProfessionalProfile()
        advanceUntilIdle()
        assertThat(viewModel.state.value.profileSaveErrorRes).isEqualTo(R.string.doctor_credentials_error_review_required)
    }
}
