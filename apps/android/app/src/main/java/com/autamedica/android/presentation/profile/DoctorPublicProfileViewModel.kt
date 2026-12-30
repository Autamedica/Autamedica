package com.autamedica.android.presentation.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.BuildConfig
import com.autamedica.android.data.repository.DoctorPublicProfileException
import com.autamedica.android.domain.model.DoctorPublicProfile
import com.autamedica.android.domain.model.DoctorPublicProfileUpdate
import com.autamedica.android.domain.model.DoctorSocialLinks
import com.autamedica.android.domain.model.DoctorSocialLinksPolicy
import com.autamedica.android.domain.model.DoctorSocialNetwork
import com.autamedica.android.domain.model.SocialLinksValidationResult
import com.autamedica.android.domain.model.SocialUrlValidationErrorCode
import com.autamedica.android.domain.model.SocialUrlValidationResult
import com.autamedica.android.domain.repository.DoctorPublicProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorPublicProfileUiState(
    val isLoading: Boolean = true,
    val isSaving: Boolean = false,
    val profile: DoctorPublicProfile? = null,
    val loadError: String? = null,
    val loadErrorCode: String? = null,
    val saveError: String? = null,
    val saveErrorCode: String? = null,
    val saveSuccess: Boolean = false,
    val publicProfileEnabledDraft: Boolean = false,
    val acceptsConsultationsDraft: Boolean = true,
    val facebookInput: String = "",
    val linkedinInput: String = "",
    val instagramInput: String = "",
    val socialLinksPublicConsentDraft: Boolean = false,
    val socialFieldErrors: Map<DoctorSocialNetwork, SocialUrlValidationErrorCode> = emptyMap(),
) {
    fun socialInput(network: DoctorSocialNetwork): String = when (network) {
        DoctorSocialNetwork.FACEBOOK -> facebookInput
        DoctorSocialNetwork.LINKEDIN -> linkedinInput
        DoctorSocialNetwork.INSTAGRAM -> instagramInput
    }

    val isPersistedPubliclyVisible: Boolean
        get() = profile?.isPubliclyVisible == true

    val isPersistedOptedOut: Boolean
        get() = profile?.publicProfileOptOut == true

    val canonicalProfileUrl: String?
        get() = profile?.canonicalUrl(BuildConfig.WEB_API_URL)

    val validationsAnchorUrl: String?
        get() = profile?.validationsAnchorUrl(BuildConfig.WEB_API_URL)

    val hasUnsavedChanges: Boolean
        get() {
            val persisted = profile ?: return false
            return publicProfileEnabledDraft != persisted.isPubliclyVisible ||
                acceptsConsultationsDraft != persisted.publicProfileAcceptsConsultations ||
                socialLinksPublicConsentDraft != persisted.socialLinksPublicConsent ||
                facebookInput.trim() != persisted.socialLinks.facebook.orEmpty() ||
                linkedinInput.trim() != persisted.socialLinks.linkedin.orEmpty() ||
                instagramInput.trim() != persisted.socialLinks.instagram.orEmpty()
        }

    val canSave: Boolean
        get() = profile != null && !isLoading && !isSaving && hasUnsavedChanges
}

@HiltViewModel
class DoctorPublicProfileViewModel @Inject constructor(
    private val repository: DoctorPublicProfileRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(DoctorPublicProfileUiState())
    val uiState: StateFlow<DoctorPublicProfileUiState> = _uiState.asStateFlow()

    init {
        load()
    }

    fun retry() {
        if (_uiState.value.isLoading) return
        load()
    }

    fun refresh() {
        load()
    }

    fun onPublicProfileEnabledChanged(enabled: Boolean) {
        _uiState.update {
            it.copy(
                publicProfileEnabledDraft = enabled,
                saveSuccess = false,
                saveError = null,
                saveErrorCode = null,
            )
        }
    }

    fun onAcceptsConsultationsChanged(accepts: Boolean) {
        _uiState.update {
            it.copy(
                acceptsConsultationsDraft = accepts,
                saveSuccess = false,
                saveError = null,
                saveErrorCode = null,
            )
        }
    }

    fun onSocialInputChanged(network: DoctorSocialNetwork, value: String) {
        _uiState.update { state ->
            val nextErrors = state.socialFieldErrors - network
            when (network) {
                DoctorSocialNetwork.FACEBOOK -> state.copy(facebookInput = value)
                DoctorSocialNetwork.LINKEDIN -> state.copy(linkedinInput = value)
                DoctorSocialNetwork.INSTAGRAM -> state.copy(instagramInput = value)
            }.copy(
                socialFieldErrors = nextErrors,
                saveSuccess = false,
                saveError = null,
                saveErrorCode = null,
            )
        }
    }

    fun onSocialInputNormalize(network: DoctorSocialNetwork) {
        val currentValue = _uiState.value.socialInput(network)
        if (currentValue.isBlank()) {
            onClearSocialInput(network)
            return
        }
        when (val check = DoctorSocialLinksPolicy.validateAndNormalizeUrl(network, currentValue)) {
            is SocialUrlValidationResult.Valid -> {
                _uiState.update { state ->
                    val normalized = check.url.orEmpty()
                    when (network) {
                        DoctorSocialNetwork.FACEBOOK -> state.copy(facebookInput = normalized)
                        DoctorSocialNetwork.LINKEDIN -> state.copy(linkedinInput = normalized)
                        DoctorSocialNetwork.INSTAGRAM -> state.copy(instagramInput = normalized)
                    }.copy(socialFieldErrors = state.socialFieldErrors - network)
                }
            }
            is SocialUrlValidationResult.Invalid -> {
                _uiState.update { state ->
                    state.copy(socialFieldErrors = state.socialFieldErrors + (network to check.code))
                }
            }
        }
    }

    fun onClearSocialInput(network: DoctorSocialNetwork) {
        _uiState.update { state ->
            when (network) {
                DoctorSocialNetwork.FACEBOOK -> state.copy(facebookInput = "")
                DoctorSocialNetwork.LINKEDIN -> state.copy(linkedinInput = "")
                DoctorSocialNetwork.INSTAGRAM -> state.copy(instagramInput = "")
            }.copy(
                socialFieldErrors = state.socialFieldErrors - network,
                saveSuccess = false,
                saveError = null,
                saveErrorCode = null,
            )
        }
    }

    fun onSocialConsentChanged(consent: Boolean) {
        _uiState.update {
            it.copy(
                socialLinksPublicConsentDraft = consent,
                saveSuccess = false,
                saveError = null,
                saveErrorCode = null,
            )
        }
    }

    fun saveChanges() {
        val state = _uiState.value
        val persisted = state.profile ?: return
        if (state.isSaving || !state.hasUnsavedChanges) return

        val socialValidation = DoctorSocialLinksPolicy.validateLinks(
            facebook = state.facebookInput,
            linkedin = state.linkedinInput,
            instagram = state.instagramInput,
        )

        if (socialValidation is SocialLinksValidationResult.Invalid) {
            _uiState.update {
                it.copy(
                    socialFieldErrors = socialValidation.errors,
                    saveSuccess = false,
                )
            }
            return
        }

        val normalizedSocial = (socialValidation as SocialLinksValidationResult.Valid).links
        val update = buildDiffUpdate(
            persisted = persisted,
            enabledDraft = state.publicProfileEnabledDraft,
            acceptsConsultationsDraft = state.acceptsConsultationsDraft,
            normalizedSocial = normalizedSocial,
            socialConsentDraft = state.socialLinksPublicConsentDraft,
        )

        if (!update.hasChanges) {
            _uiState.update {
                it.copy(
                    facebookInput = normalizedSocial.facebook.orEmpty(),
                    linkedinInput = normalizedSocial.linkedin.orEmpty(),
                    instagramInput = normalizedSocial.instagram.orEmpty(),
                    socialFieldErrors = emptyMap(),
                )
            }
            return
        }

        _uiState.update {
            it.copy(
                isSaving = true,
                saveError = null,
                saveErrorCode = null,
                saveSuccess = false,
                socialFieldErrors = emptyMap(),
            )
        }

        viewModelScope.launch {
            repository.updatePublicProfile(persisted, update).fold(
                onSuccess = { updated ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            profile = updated,
                            publicProfileEnabledDraft = updated.isPubliclyVisible,
                            acceptsConsultationsDraft = updated.publicProfileAcceptsConsultations,
                            facebookInput = updated.socialLinks.facebook.orEmpty(),
                            linkedinInput = updated.socialLinks.linkedin.orEmpty(),
                            instagramInput = updated.socialLinks.instagram.orEmpty(),
                            socialLinksPublicConsentDraft = updated.socialLinksPublicConsent,
                            socialFieldErrors = emptyMap(),
                            saveError = null,
                            saveErrorCode = null,
                            saveSuccess = true,
                        )
                    }
                },
                onFailure = { failure ->
                    val typed = failure as? DoctorPublicProfileException
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            saveSuccess = false,
                            saveError = typed?.serverMessage ?: failure.message,
                            saveErrorCode = typed?.errorCode,
                            socialFieldErrors = typed?.fieldErrorCodes.orEmpty(),
                        )
                    }
                },
            )
        }
    }

    private fun load() {
        _uiState.update { it.copy(isLoading = true, loadError = null, loadErrorCode = null) }
        viewModelScope.launch {
            repository.getPublicProfile().fold(
                onSuccess = { profile ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            profile = profile,
                            loadError = null,
                            loadErrorCode = null,
                            publicProfileEnabledDraft = profile.isPubliclyVisible,
                            acceptsConsultationsDraft = profile.publicProfileAcceptsConsultations,
                            facebookInput = profile.socialLinks.facebook.orEmpty(),
                            linkedinInput = profile.socialLinks.linkedin.orEmpty(),
                            instagramInput = profile.socialLinks.instagram.orEmpty(),
                            socialLinksPublicConsentDraft = profile.socialLinksPublicConsent,
                            socialFieldErrors = emptyMap(),
                        )
                    }
                },
                onFailure = { failure ->
                    val typed = failure as? DoctorPublicProfileException
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            loadError = typed?.serverMessage ?: failure.message,
                            loadErrorCode = typed?.errorCode,
                        )
                    }
                },
            )
        }
    }

    internal companion object {
        /**
         * Computes a minimal PATCH payload so editing social links or consultation settings
         * never clears an existing explicit `public_profile_opt_out`.
         *
         * Visibility rules:
         * - Turning visibility `true -> false` sends `public_profile_enabled = false` AND
         *   `public_profile_opt_out = true` so explicit opt-out is persisted atomically.
         * - Turning visibility `false -> true` sends `public_profile_enabled = true` AND
         *   `public_profile_opt_out = false`.
         * - Leaving visibility unchanged omits both flags completely.
         */
        fun buildDiffUpdate(
            persisted: DoctorPublicProfile,
            enabledDraft: Boolean,
            acceptsConsultationsDraft: Boolean,
            normalizedSocial: DoctorSocialLinks,
            socialConsentDraft: Boolean,
        ): DoctorPublicProfileUpdate {
            val visibilityChanged = enabledDraft != persisted.isPubliclyVisible
            val consultationsChanged = acceptsConsultationsDraft != persisted.publicProfileAcceptsConsultations
            val socialLinksChanged = normalizedSocial != persisted.socialLinks
            val consentChanged = socialConsentDraft != persisted.socialLinksPublicConsent

            return DoctorPublicProfileUpdate(
                publicProfileEnabled = if (visibilityChanged) enabledDraft else null,
                publicProfileOptOut = if (visibilityChanged) !enabledDraft else null,
                publicProfileAcceptsConsultations = if (consultationsChanged) acceptsConsultationsDraft else null,
                socialLinks = if (socialLinksChanged) normalizedSocial else null,
                socialLinksPublicConsent = if (consentChanged) socialConsentDraft else null,
            )
        }
    }
}
