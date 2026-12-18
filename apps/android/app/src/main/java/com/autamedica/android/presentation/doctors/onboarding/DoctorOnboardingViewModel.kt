package com.autamedica.android.presentation.doctors.onboarding

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.repository.BRAZIL_UFS
import com.autamedica.android.data.repository.DoctorOnboardingClient
import com.autamedica.android.data.repository.DoctorOnboardingException
import com.autamedica.android.data.repository.DoctorOnboardingSubmission
import com.autamedica.android.data.repository.validateDoctorOnboardingSubmission
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.model.isProvisionalLicense
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.loadDoctorSession
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

data class DoctorOnboardingUiState(
    val isLoading: Boolean = true,
    val loadError: DoctorAccessError? = null,
    val doctorUserId: String? = null,
    val isSubmitting: Boolean = false,
    val submittedSuccess: Boolean = false,
    val error: String? = null,
    val firstName: String = "",
    val lastName: String = "",
    val phone: String = "",
    val careCountry: String = "AR",
    val licenseType: String = "MN",
    val licenseNumber: String = "",
    val ufBrazil: String = "",
    val enrollmentJurisdiction: String = "",
    val specialty: String = "",
    val cpf: String = "",
)

@HiltViewModel
class DoctorOnboardingViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val profileRepository: ProfileRepository,
    private val doctorRepository: DoctorRepository,
    private val onboardingClient: DoctorOnboardingClient,
) : ViewModel() {

    private val _uiState = MutableStateFlow(DoctorOnboardingUiState())
    val uiState: StateFlow<DoctorOnboardingUiState> = _uiState.asStateFlow()

    init {
        loadInitialData()
    }

    fun loadInitialData() {
        _uiState.update { it.copy(isLoading = true, loadError = null) }
        viewModelScope.launch {
            val (user, access) = doctorRepository.loadDoctorSession(authRepository)
            val doctorProfile = access.profile
            val profileUser = if (access.failure == null) {
                try {
                    withTimeoutOrNull(15_000L) { profileRepository.getProfile().getOrThrow() }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    null
                }
            } else null
            if (user == null || profileUser == null || profileUser.id != user.id || profileUser.role != UserRole.DOCTOR) {
                _uiState.update {
                    it.copy(isLoading = false, loadError = access.failure ?: DoctorAccessError.PROFILE)
                }
                return@launch
            }

            // getCareCountry reads the patient table. Only the professional record
            // or the explicit country selector determines the doctor's jurisdiction.
            val defaultCountry = when (doctorProfile?.countryCode) {
                "BR" -> "BR"
                "AR" -> "AR"
                else -> if (doctorProfile?.licenseType == "CRM") "BR" else "AR"
            }
            val defaultLicenseType = when {
                defaultCountry == "BR" -> "CRM"
                doctorProfile?.licenseType.equals("MP", ignoreCase = true) -> "MP"
                else -> "MN"
            }

            val sanitizedLicense = doctorProfile?.licenseNumber
                ?.trim()
                ?.takeUnless { it.isProvisionalLicense() }
                .orEmpty()

            val sanitizedSpecialty = doctorProfile?.specialty
                ?.trim()
                ?.takeUnless { sanitizedLicense.isEmpty() && it.equals("General", ignoreCase = true) }
                .orEmpty()

            val resolvedFirstName = profileUser.firstName?.trim()?.takeIf { it.isNotEmpty() }
                ?: user.firstName?.trim().orEmpty()
            val resolvedLastName = profileUser.lastName?.trim()?.takeIf { it.isNotEmpty() }
                ?: user.lastName?.trim().orEmpty()
            val resolvedPhone = profileUser.phone?.trim()?.takeIf { it.isNotEmpty() }
                ?: user.phone?.trim().orEmpty()

            _uiState.update {
                it.copy(
                    isLoading = false,
                    doctorUserId = user.id,
                    firstName = resolvedFirstName,
                    lastName = resolvedLastName,
                    phone = resolvedPhone,
                    careCountry = defaultCountry,
                    licenseType = defaultLicenseType,
                    licenseNumber = sanitizedLicense,
                    ufBrazil = doctorProfile?.ufBrazil?.trim()?.uppercase().orEmpty(),
                    specialty = sanitizedSpecialty,
                    enrollmentJurisdiction = doctorProfile?.enrollmentJurisdiction.orEmpty(),
                    cpf = doctorProfile?.cpf?.trim().orEmpty(),
                )
            }
        }
    }

    fun onFirstNameChange(value: String) {
        _uiState.update { it.copy(firstName = value, error = null) }
    }

    fun onLastNameChange(value: String) {
        _uiState.update { it.copy(lastName = value, error = null) }
    }

    fun onPhoneChange(value: String) {
        _uiState.update { it.copy(phone = value, error = null) }
    }

    fun onCountryChange(country: String) {
        val normalized = if (country.equals("BR", ignoreCase = true)) "BR" else "AR"
        _uiState.update { state ->
            state.copy(
                careCountry = normalized,
                licenseType = if (normalized == "BR") "CRM" else if (state.licenseType == "MP") "MP" else "MN",
                error = null,
            )
        }
    }

    fun onLicenseTypeChange(type: String) {
        val normalized = type.trim().uppercase()
        if (_uiState.value.careCountry == "BR") return
        if (normalized == "MN" || normalized == "MP") {
            _uiState.update { it.copy(licenseType = normalized, error = null) }
        }
    }

    fun onLicenseNumberChange(value: String) {
        _uiState.update { it.copy(licenseNumber = value, error = null) }
    }

    fun onUfBrazilChange(uf: String) {
        val normalized = uf.trim().uppercase()
        if (normalized in BRAZIL_UFS || normalized.isEmpty()) {
            _uiState.update { it.copy(ufBrazil = normalized, error = null) }
        }
    }

    fun onJurisdictionChange(value: String) {
        _uiState.update { it.copy(enrollmentJurisdiction = value, error = null) }
    }

    fun onSpecialtyChange(value: String) {
        _uiState.update { it.copy(specialty = value, error = null) }
    }

    fun onCpfChange(value: String) {
        _uiState.update { it.copy(cpf = value, error = null) }
    }

    fun submit() {
        val current = _uiState.value
        if (current.isSubmitting || current.isLoading || current.loadError != null || current.submittedSuccess) return

        val owner = current.doctorUserId ?: return
        val candidate = DoctorOnboardingSubmission(
            firstName = current.firstName,
            lastName = current.lastName,
            phone = current.phone,
            careCountry = current.careCountry,
            licenseType = current.licenseType,
            licenseNumber = current.licenseNumber,
            specialty = current.specialty,
            ufBrazil = current.ufBrazil,
            enrollmentJurisdiction = current.enrollmentJurisdiction,
            cpf = current.cpf,
        )

        val isPortuguese = current.careCountry == "BR"
        val validationError = runCatching {
            validateDoctorOnboardingSubmission(candidate, isPortuguese = isPortuguese)
        }.exceptionOrNull()
        if (validationError != null) {
            _uiState.update {
                it.copy(
                    error = validationError.message
                        ?: if (isPortuguese) "Revise os dados informados." else "Revisá los datos ingresados.",
                )
            }
            return
        }

        _uiState.update { it.copy(isSubmitting = true, error = null) }

        viewModelScope.launch {
            onboardingClient.submitOnboarding(candidate, owner).fold(
                onSuccess = {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            submittedSuccess = true,
                            error = null,
                        )
                    }
                },
                onFailure = { err ->
                    SecureLog.warn("[DoctorOnboarding] Could not submit professional data")
                    val message = when {
                        err is DoctorOnboardingException && err.httpStatus == 409 ->
                            if (isPortuguese) {
                                "Este registro profissional já está cadastrado em outra conta."
                            } else {
                                "Esa matrícula ya está registrada en otra cuenta."
                            }
                        else -> UiErrorMapper.map(
                            err,
                            if (isPortuguese) {
                                "Não foi possível enviar a solicitação profissional."
                            } else {
                                "No se pudo enviar la solicitud profesional."
                            },
                        )
                    }
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            error = message,
                        )
                    }
                },
            )
        }
    }
}
