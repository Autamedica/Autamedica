package com.autamedica.android.presentation.profile

import com.autamedica.android.domain.model.DoctorLinkedValidation
import com.autamedica.android.domain.model.DoctorPublicLicense
import com.autamedica.android.domain.model.DoctorPublicProfile
import com.autamedica.android.domain.model.DoctorPublicProfileUpdate
import com.autamedica.android.domain.model.DoctorSocialLinks
import com.autamedica.android.domain.model.DoctorSocialNetwork
import com.autamedica.android.domain.model.SocialUrlValidationErrorCode
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumVerdict
import com.autamedica.android.domain.repository.DoctorPublicProfileRepository
import com.google.common.truth.Truth.assertThat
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

private class FakeDoctorPublicProfileRepository(
    var nextGetResult: Result<DoctorPublicProfile>,
) : DoctorPublicProfileRepository {
    val updates = mutableListOf<DoctorPublicProfileUpdate>()
    var nextPatchError: Throwable? = null

    override suspend fun getPublicProfile(): Result<DoctorPublicProfile> = nextGetResult

    override suspend fun updatePublicProfile(
        currentProfile: DoctorPublicProfile,
        update: DoctorPublicProfileUpdate,
    ): Result<DoctorPublicProfile> {
        updates += update
        nextPatchError?.let { return Result.failure(it) }
        val nextOptOut = update.publicProfileOptOut ?: currentProfile.publicProfileOptOut
        val nextEnabled = (update.publicProfileEnabled ?: currentProfile.publicProfileEnabled) && !nextOptOut
        val merged = currentProfile.copy(
            publicProfileEnabled = nextEnabled,
            publicProfileOptOut = nextOptOut,
            publicProfileAcceptsConsultations = update.publicProfileAcceptsConsultations
                ?: currentProfile.publicProfileAcceptsConsultations,
            socialLinks = update.socialLinks ?: currentProfile.socialLinks,
            socialLinksPublicConsent = update.socialLinksPublicConsent
                ?: currentProfile.socialLinksPublicConsent,
        )
        nextGetResult = Result.success(merged)
        return Result.success(merged)
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class DoctorPublicProfileViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private val publishedProfile = DoctorPublicProfile(
        doctorId = "doc-ar-1",
        careCountry = "AR",
        enrollmentJurisdiction = "CABA",
        firstName = "Eduardo",
        lastName = "Marques",
        licenses = listOf(DoctorPublicLicense("MN", "154321")),
        vademecumValidationsCount = 3,
        linkedValidations = listOf(
            DoctorLinkedValidation(
                interactionId = "INT-CH01-001",
                drugANameEs = "Warfarina",
                targetNameEs = "Amiodarona",
                verdict = VademecumVerdict.CORRECT,
                severityTier = VademecumSeverityTier.MAJOR_ACTION_REQUIRED,
                publicUrl = "https://www.autamedica.com/vademecum/interacciones/warfarina-y-amiodarona",
            ),
        ),
        publicProfileEnabled = true,
        publicProfileSlug = "eduardo-marques",
        publicProfileOptOut = false,
        publicProfileAcceptsConsultations = true,
        socialLinks = DoctorSocialLinks(
            linkedin = "https://www.linkedin.com/in/eduardo-marques",
        ),
        socialLinksPublicConsent = false,
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `initial load populates slug validations and social fields`() = runTest(testDispatcher) {
        val repo = FakeDoctorPublicProfileRepository(Result.success(publishedProfile))
        val vm = DoctorPublicProfileViewModel(repo)
        advanceUntilIdle()

        val state = vm.uiState.value
        assertThat(state.isLoading).isFalse()
        assertThat(state.isPersistedPubliclyVisible).isTrue()
        assertThat(state.canonicalProfileUrl).endsWith("/ar/medicos/eduardo-marques")
        assertThat(state.validationsAnchorUrl)
            .endsWith("/ar/medicos/eduardo-marques#vademecum-validations-heading")
        assertThat(state.profile?.linkedValidations).hasSize(1)
        assertThat(state.linkedinInput).isEqualTo("https://www.linkedin.com/in/eduardo-marques")
        assertThat(state.canSave).isFalse()
    }

    @Test
    fun `invalid social url is rejected locally without hitting repository`() = runTest(testDispatcher) {
        val repo = FakeDoctorPublicProfileRepository(Result.success(publishedProfile))
        val vm = DoctorPublicProfileViewModel(repo)
        advanceUntilIdle()

        vm.onSocialInputChanged(DoctorSocialNetwork.INSTAGRAM, "http://instagram.com/dr.marques")
        vm.saveChanges()
        advanceUntilIdle()

        assertThat(repo.updates).isEmpty()
        assertThat(vm.uiState.value.socialFieldErrors[DoctorSocialNetwork.INSTAGRAM])
            .isEqualTo(SocialUrlValidationErrorCode.HTTPS_REQUIRED)
    }

    @Test
    fun `saving social links while opted out preserves opt out without touching visibility flags`() =
        runTest(testDispatcher) {
            val optedOutProfile = publishedProfile.copy(
                publicProfileEnabled = false,
                publicProfileOptOut = true,
            )
            val repo = FakeDoctorPublicProfileRepository(Result.success(optedOutProfile))
            val vm = DoctorPublicProfileViewModel(repo)
            advanceUntilIdle()

            assertThat(vm.uiState.value.isPersistedPubliclyVisible).isFalse()
            assertThat(vm.uiState.value.isPersistedOptedOut).isTrue()

            vm.onSocialInputChanged(DoctorSocialNetwork.INSTAGRAM, "instagram.com/dr.marques")
            vm.onSocialConsentChanged(true)
            vm.saveChanges()
            advanceUntilIdle()

            assertThat(repo.updates).hasSize(1)
            val sent = repo.updates.single()
            assertThat(sent.publicProfileEnabled).isNull()
            assertThat(sent.publicProfileOptOut).isNull()
            assertThat(sent.socialLinks?.instagram).isEqualTo("https://www.instagram.com/dr.marques")
            assertThat(sent.socialLinksPublicConsent).isTrue()

            val after = vm.uiState.value
            assertThat(after.saveSuccess).isTrue()
            assertThat(after.isPersistedOptedOut).isTrue()
            assertThat(after.isPersistedPubliclyVisible).isFalse()
            assertThat(after.instagramInput).isEqualTo("https://www.instagram.com/dr.marques")
        }

    @Test
    fun `disabling visibility records explicit opt out and re enabling clears opt out`() =
        runTest(testDispatcher) {
            val repo = FakeDoctorPublicProfileRepository(Result.success(publishedProfile))
            val vm = DoctorPublicProfileViewModel(repo)
            advanceUntilIdle()

            // Turn OFF -> explicit opt-out
            vm.onPublicProfileEnabledChanged(false)
            vm.saveChanges()
            advanceUntilIdle()

            assertThat(repo.updates).hasSize(1)
            assertThat(repo.updates[0].publicProfileEnabled).isFalse()
            assertThat(repo.updates[0].publicProfileOptOut).isTrue()
            assertThat(vm.uiState.value.isPersistedOptedOut).isTrue()
            assertThat(vm.uiState.value.isPersistedPubliclyVisible).isFalse()

            // Turn ON -> clears opt-out
            vm.onPublicProfileEnabledChanged(true)
            vm.saveChanges()
            advanceUntilIdle()

            assertThat(repo.updates).hasSize(2)
            assertThat(repo.updates[1].publicProfileEnabled).isTrue()
            assertThat(repo.updates[1].publicProfileOptOut).isFalse()
            assertThat(vm.uiState.value.isPersistedOptedOut).isFalse()
            assertThat(vm.uiState.value.isPersistedPubliclyVisible).isTrue()
        }

    @Test
    fun `clearing a social link sends explicit null on save`() = runTest(testDispatcher) {
        val repo = FakeDoctorPublicProfileRepository(Result.success(publishedProfile))
        val vm = DoctorPublicProfileViewModel(repo)
        advanceUntilIdle()

        vm.onClearSocialInput(DoctorSocialNetwork.LINKEDIN)
        vm.saveChanges()
        advanceUntilIdle()

        assertThat(repo.updates).hasSize(1)
        assertThat(repo.updates.single().socialLinks?.linkedin).isNull()
        assertThat(vm.uiState.value.linkedinInput).isEmpty()
    }
}
