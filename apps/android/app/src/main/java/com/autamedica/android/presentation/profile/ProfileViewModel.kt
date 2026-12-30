package com.autamedica.android.presentation.profile

import android.webkit.CookieManager
import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.data.repository.RenaperIdentityClient
import com.autamedica.android.domain.model.ArgentinePatientIdentityException
import com.autamedica.android.domain.model.ArgentinePatientIdentityReason
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.NotificationPreferences
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.RenaperIdentity
import com.autamedica.android.domain.model.RenaperLookupException
import com.autamedica.android.domain.model.RenaperLookupPolicy
import com.autamedica.android.domain.model.RenaperSexId
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.model.WalletReceiptFormatter
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.WalletRepository
import com.autamedica.android.presentation.common.UiErrorMapper
import com.autamedica.android.presentation.payments.BricksPaymentContext
import com.autamedica.android.presentation.payments.BricksPaymentPolicy
import com.autamedica.android.presentation.payments.BricksPaymentSession
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ProfileUiState(
    val user: User? = null,
    val patientSnapshot: PatientProfileSnapshot? = null,
    val renaperLoading: Boolean = false,
    val renaperResult: RenaperIdentity? = null,
    val renaperErrorStatus: Int? = null,
    val isDniEditorOpen: Boolean = false,
    val dniInput: String = "",
    val genderInput: RenaperSexId? = null,
    val isSavingDni: Boolean = false,
    @StringRes val dniSaveErrorRes: Int? = null,
    val dniSaveSuccess: Boolean = false,
    val isLoading: Boolean = true,
    val error: String? = null,
    val isSaving: Boolean = false,
    val saveSuccess: Boolean = false,
    val firstName: String = "",
    val lastName: String = "",
    val phone: String = "",
    val isPatientEditDialogOpen: Boolean = false,
    val birthDateInput: String = "",
    val patientGenderInput: String? = null,
    val walletBalanceCents: Long = 0L,
    val walletLockedCreditCents: Long = 0L,
    val walletCurrency: String? = null,
    val walletMovements: List<WalletMovement> = emptyList(),
    val isWalletRefreshing: Boolean = false,
    val walletTopupStatus: WalletTopupStatus? = null,
    val isTopupLoading: Boolean = false,
    val topupError: String? = null,
    val checkoutUrlToLaunch: String? = null,
    val activeBricksPayment: BricksPaymentSession? = null,
    val pendingTopupAmount: Double? = null,
    val isTopupDialogOpen: Boolean = false,
    val isUploadingAvatar: Boolean = false,
    val avatarError: String? = null,
    val notificationPreferences: NotificationPreferences = NotificationPreferences(),
    val isSavingNotificationPreferences: Boolean = false,
    val notificationPreferencesError: String? = null,
    val notificationPreferencesSaved: Boolean = false,
    val hasActivePushToken: Boolean = false,
) {
    val canSaveContact: Boolean get() = user != null && !isSaving && firstName.isNotBlank() &&
        (firstName.trim() != user.firstName.trim() || lastName.trim() != user.lastName.trim() ||
            phone.trim() != user.phone.orEmpty().trim())
}

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val profileRepository: ProfileRepository,
    private val walletRepository: WalletRepository,
    private val authRepository: AuthRepository,
    private val renaperIdentityClient: RenaperIdentityClient,
    private val notificationRepository: NotificationRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ProfileUiState())
    private var renaperLookupJob: Job? = null
    val uiState: StateFlow<ProfileUiState> = _uiState.asStateFlow()

    init {
        loadProfile()
    }

    fun onFirstNameChange(value: String) {
        _uiState.update { it.copy(firstName = value, saveSuccess = false, error = null) }
    }

    fun onLastNameChange(value: String) {
        _uiState.update { it.copy(lastName = value, saveSuccess = false, error = null) }
    }

    fun onPhoneChange(value: String) {
        _uiState.update { it.copy(phone = value, saveSuccess = false, error = null) }
    }

    fun openPatientProfileEditor() {
        val state = _uiState.value
        val snapshot = state.patientSnapshot
        _uiState.update {
            it.copy(
                isPatientEditDialogOpen = true,
                firstName = state.user?.firstName ?: state.firstName,
                lastName = state.user?.lastName ?: state.lastName,
                phone = state.user?.phone.orEmpty(),
                birthDateInput = snapshot?.birthDate.orEmpty(),
                patientGenderInput = normalizeProfileGenderKey(snapshot?.gender),
                saveSuccess = false,
                error = null,
            )
        }
    }

    fun dismissPatientProfileEditor() {
        if (_uiState.value.isSaving) return
        _uiState.update { it.copy(isPatientEditDialogOpen = false, error = null) }
    }

    fun onBirthDateChange(value: String) {
        _uiState.update { it.copy(birthDateInput = value, saveSuccess = false, error = null) }
    }

    fun onPatientGenderChange(value: String?) {
        _uiState.update { it.copy(patientGenderInput = value, saveSuccess = false, error = null) }
    }

    fun savePatientProfile() {
        val state = _uiState.value
        val firstName = state.firstName.trim()
        if (firstName.isBlank()) {
            _uiState.update { it.copy(error = "Ingresá tu nombre") }
            return
        }
        val birthDate = state.birthDateInput.trim().ifBlank { null }
        if (!isValidIsoBirthDate(birthDate)) {
            _uiState.update { it.copy(error = "Usá el formato AAAA-MM-DD para la fecha de nacimiento") }
            return
        }

        val lastName = state.lastName.trim()
        val phone = state.phone.trim().ifBlank { null }
        val snapshot = state.patientSnapshot
        val isIdentityLocked = RenaperLookupPolicy.isIdentityLocked(snapshot)
        val gender = if (isIdentityLocked) snapshot?.gender else state.patientGenderInput

        _uiState.update { it.copy(isSaving = true, error = null) }

        viewModelScope.launch {
            val profileResult = profileRepository.updateProfile(
                firstName = firstName,
                lastName = lastName,
                phone = phone,
            )
            profileResult.fold(
                onSuccess = { updatedUser ->
                    val demographicsResult = if (updatedUser.role == UserRole.PATIENT) {
                        val currentBirth = snapshot?.birthDate?.trim()?.ifBlank { null }
                        val currentGender = normalizeProfileGenderKey(snapshot?.gender)
                        val changed = birthDate != currentBirth || (!isIdentityLocked && gender != currentGender)
                        if (changed) {
                            profileRepository.updatePatientDemographics(
                                birthDate = birthDate,
                                gender = gender,
                            )
                        } else {
                            Result.success(snapshot)
                        }
                    } else {
                        Result.success(snapshot)
                    }

                    demographicsResult.fold(
                        onSuccess = { updatedSnapshot ->
                            _uiState.update {
                                it.copy(
                                    user = updatedUser,
                                    patientSnapshot = updatedSnapshot ?: it.patientSnapshot,
                                    firstName = updatedUser.firstName,
                                    lastName = updatedUser.lastName,
                                    phone = updatedUser.phone.orEmpty(),
                                    birthDateInput = (updatedSnapshot ?: it.patientSnapshot)?.birthDate.orEmpty(),
                                    patientGenderInput = normalizeProfileGenderKey((updatedSnapshot ?: it.patientSnapshot)?.gender),
                                    isSaving = false,
                                    saveSuccess = true,
                                    isPatientEditDialogOpen = false,
                                    error = null,
                                )
                            }
                        },
                        onFailure = { error ->
                            _uiState.update {
                                it.copy(
                                    user = updatedUser,
                                    firstName = updatedUser.firstName,
                                    lastName = updatedUser.lastName,
                                    phone = updatedUser.phone.orEmpty(),
                                    isSaving = false,
                                    error = UiErrorMapper.map(error, "Error al guardar los datos"),
                                )
                            }
                        },
                    )
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            error = UiErrorMapper.map(error, "Error al guardar"),
                        )
                    }
                },
            )
        }
    }

    fun saveProfile() {
        val state = _uiState.value
        if (!state.canSaveContact) return

        _uiState.update { it.copy(isSaving = true, error = null) }

        viewModelScope.launch {
            profileRepository.updateProfile(
                firstName = state.firstName.trim(),
                lastName = state.lastName.trim(),
                phone = state.phone.trim().ifBlank { null },
            ).fold(
                onSuccess = { user ->
                    _uiState.update {
                        it.copy(
                            user = user,
                            firstName = user.firstName,
                            lastName = user.lastName,
                            phone = user.phone.orEmpty(),
                            isSaving = false,
                            saveSuccess = true,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            error = UiErrorMapper.map(error, "Error al guardar"),
                        )
                    }
                },
            )
        }
    }

    fun retryProfile() {
        if (_uiState.value.isLoading || _uiState.value.user != null) return
        _uiState.update { it.copy(isLoading = true, error = null) }
        loadProfile()
    }

    private fun loadProfile() {
        viewModelScope.launch {
            val walletDeferred = async { walletRepository.getWalletBalanceDetails() }
            val profileDeferred = async { profileRepository.getProfile() }

            val profileResult = profileDeferred.await()
            val walletResult = walletDeferred.await()

            profileResult.fold(
                onSuccess = { user ->
                    val patientSnapshot = if (user.role == UserRole.PATIENT) {
                        profileRepository.getPatientProfileSnapshot().getOrNull()
                    } else {
                        null
                    }
                    val notificationPrefs = notificationRepository
                        .getNotificationPreferences(user.role)
                        .getOrElse { NotificationPreferences.defaultsFor(user.role) }

                    _uiState.update {
                        it.copy(
                            user = user,
                            patientSnapshot = patientSnapshot,
                            firstName = user.firstName,
                            lastName = user.lastName,
                            phone = user.phone.orEmpty(),
                            birthDateInput = patientSnapshot?.birthDate.orEmpty(),
                            patientGenderInput = normalizeProfileGenderKey(patientSnapshot?.gender),
                            walletBalanceCents = walletResult.getOrNull()?.availableCreditCents ?: it.walletBalanceCents,
                            walletLockedCreditCents = walletResult.getOrNull()?.lockedCreditCents ?: it.walletLockedCreditCents,
                            walletCurrency = walletResult.getOrNull()?.currency,
                            walletMovements = walletResult.getOrNull()?.movements ?: it.walletMovements,
                            notificationPreferences = notificationPrefs,
                            notificationPreferencesError = null,
                            hasActivePushToken = notificationRepository.hasActiveFcmToken(),
                            isLoading = false,
                            error = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            error = UiErrorMapper.map(error, "Error cargando perfil"),
                        )
                    }
                },
            )
        }
    }

    fun openDniEditor() {
        val snapshot = _uiState.value.patientSnapshot
        if (RenaperLookupPolicy.isIdentityLocked(snapshot)) return
        _uiState.update {
            it.copy(
                isDniEditorOpen = true,
                dniInput = snapshot?.dni.orEmpty(),
                genderInput = RenaperLookupPolicy.registeredSex(snapshot),
                dniSaveErrorRes = null,
                dniSaveSuccess = false,
            )
        }
    }

    fun dismissDniEditor() {
        if (_uiState.value.isSavingDni) return
        _uiState.update {
            it.copy(
                isDniEditorOpen = false,
                isSavingDni = false,
                dniSaveErrorRes = null,
            )
        }
    }

    fun onDniInputChange(value: String) {
        val filtered = value.filter { it.isDigit() || it in ".- " }.take(14)
        _uiState.update {
            it.copy(dniInput = filtered, dniSaveErrorRes = null, dniSaveSuccess = false)
        }
    }

    fun onGenderInputChange(sex: RenaperSexId) {
        _uiState.update {
            it.copy(genderInput = sex, dniSaveErrorRes = null, dniSaveSuccess = false)
        }
    }

    fun saveArgentineDni() {
        val state = _uiState.value
        if (state.isSavingDni) return
        if (RenaperLookupPolicy.isIdentityLocked(state.patientSnapshot)) {
            _uiState.update { it.copy(dniSaveErrorRes = R.string.renaper_dni_editor_error_locked) }
            return
        }

        val normalizedDni = RenaperLookupPolicy.normalizeArgentineDniInput(state.dniInput)
        if (normalizedDni == null) {
            _uiState.update { it.copy(dniSaveErrorRes = R.string.renaper_dni_editor_error_invalid) }
            return
        }

        val selectedSex = state.genderInput ?: RenaperLookupPolicy.registeredSex(state.patientSnapshot)
        if (selectedSex == null) {
            _uiState.update { it.copy(dniSaveErrorRes = R.string.renaper_dni_editor_sex_required) }
            return
        }

        _uiState.update { it.copy(isSavingDni = true, dniSaveErrorRes = null, dniSaveSuccess = false) }
        viewModelScope.launch {
            profileRepository.updatePatientArgentineIdentity(
                dni = normalizedDni,
                gender = RenaperLookupPolicy.toDatabaseGender(selectedSex),
            ).fold(
                onSuccess = { updatedSnapshot ->
                    _uiState.update {
                        it.copy(
                            patientSnapshot = updatedSnapshot,
                            dniInput = updatedSnapshot.dni.orEmpty(),
                            genderInput = RenaperLookupPolicy.registeredSex(updatedSnapshot),
                            isSavingDni = false,
                            isDniEditorOpen = false,
                            dniSaveErrorRes = null,
                            dniSaveSuccess = true,
                            renaperErrorStatus = null,
                            renaperResult = null,
                        )
                    }
                },
                onFailure = { failure ->
                    val errorRes = mapArgentineIdentitySaveErrorRes(failure)
                    _uiState.update {
                        it.copy(
                            isSavingDni = false,
                            dniSaveErrorRes = errorRes,
                            dniSaveSuccess = false,
                        )
                    }
                },
            )
        }
    }

    /**
     * The DNI and jurisdiction are read from the authenticated patient profile.
     * A caller cannot replace the registered DNI with somebody else's number.
     * This is defence-in-depth; the server independently repeats the ownership check.
     */
    fun lookupRenaper(sex: RenaperSexId) {
        val state = _uiState.value
        if (state.user?.role != UserRole.PATIENT || state.renaperLoading) return

        val patient = state.patientSnapshot
        val dni = RenaperLookupPolicy.registeredArgentineDni(patient)
        if (dni == null || !RenaperLookupPolicy.sexMatchesPatient(patient, sex)) {
            _uiState.update { it.copy(renaperErrorStatus = 400, renaperResult = null) }
            return
        }

        _uiState.update {
            it.copy(
                renaperLoading = true,
                renaperErrorStatus = null,
                renaperResult = null,
                dniSaveSuccess = false,
            )
        }
        renaperLookupJob?.cancel()
        renaperLookupJob = viewModelScope.launch {
            val result = renaperIdentityClient.lookup(dni, sex)
            if (!isActive) return@launch
            result.fold(
                onSuccess = { identity ->
                    val refreshedSnapshot = profileRepository.getPatientProfileSnapshot().getOrNull()
                    val refreshedUser = profileRepository.getProfile().getOrNull()
                    if (!isActive) return@launch
                    _uiState.update { previous ->
                        previous.copy(
                            user = refreshedUser ?: previous.user,
                            patientSnapshot = refreshedSnapshot ?: previous.patientSnapshot,
                            firstName = refreshedUser?.firstName ?: previous.firstName,
                            lastName = refreshedUser?.lastName ?: previous.lastName,
                            renaperLoading = false,
                            renaperResult = identity,
                            renaperErrorStatus = null,
                        )
                    }
                },
                onFailure = { failure ->
                    _uiState.update {
                        it.copy(
                            renaperLoading = false,
                            renaperResult = null,
                            renaperErrorStatus = (failure as? RenaperLookupException)?.httpStatus ?: 500,
                        )
                    }
                },
            )
        }
    }

    fun clearRenaperResponse() {
        renaperLookupJob?.cancel()
        renaperLookupJob = null
        _uiState.update {
            it.copy(renaperLoading = false, renaperResult = null, renaperErrorStatus = null)
        }
    }

    fun refreshWallet() {
        viewModelScope.launch {
            _uiState.update { it.copy(isWalletRefreshing = true) }
            walletRepository.getWalletBalanceDetails().fold(
                onSuccess = { balance ->
                    _uiState.update {
                        it.copy(
                            walletBalanceCents = balance.availableCreditCents,
                            walletLockedCreditCents = balance.lockedCreditCents,
                            walletCurrency = balance.currency,
                            walletMovements = balance.movements,
                            isWalletRefreshing = false,
                        )
                    }
                },
                onFailure = {
                    _uiState.update { it.copy(isWalletRefreshing = false) }
                },
            )
        }
    }

    fun dismissWalletTopupStatus() {
        _uiState.update { it.copy(walletTopupStatus = null) }
    }

    fun setTopupDialogVisible(visible: Boolean) {
        _uiState.update { it.copy(isTopupDialogOpen = visible, topupError = null) }
    }

    fun clearCheckoutUrl() {
        _uiState.update { it.copy(checkoutUrlToLaunch = null) }
    }

    fun topupWallet(amount: Double) {
        val state = _uiState.value
        if (state.isTopupLoading || state.activeBricksPayment != null) return
        val currency = state.walletCurrency
        if (BricksPaymentPolicy.shouldUseBricks(
                careCountry = if (currency == "ARS") "AR" else null,
                currency = currency,
            )
        ) {
            val amountMinor = Math.round(amount * 100.0)
            if (amountMinor <= 0L) return
            _uiState.update {
                it.copy(
                    isTopupDialogOpen = false,
                    topupError = null,
                    pendingTopupAmount = amount,
                    activeBricksPayment = BricksPaymentSession(
                        context = BricksPaymentContext.WALLET_TOPUP,
                        referenceId = "wallet_$amountMinor",
                        amountMinor = amountMinor,
                        currency = "ARS",
                        careCountry = "AR",
                        summaryLabel = "Billetera AutaMedica",
                    ),
                )
            }
            return
        }
        launchWalletTopupCheckoutPro(amount)
    }

    suspend fun submitTopupBricksPayment(
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> {
        val amount = _uiState.value.pendingTopupAmount
            ?: return Result.failure(IllegalArgumentException("invalid_amount"))
        val result = walletRepository.submitWalletTopupBricksPayment(
            amount = amount,
            idempotencyKey = idempotencyKey,
            formData = formData,
        )
        return result.onSuccess { submission ->
            val topupStatus = WalletReceiptFormatter.resolveTopupWebhookStatus(submission)
            _uiState.update { it.copy(walletTopupStatus = topupStatus) }
            walletRepository.getWalletBalanceDetails().onSuccess { details ->
                _uiState.update {
                    it.copy(
                        walletBalanceCents = details.availableCreditCents,
                        walletLockedCreditCents = details.lockedCreditCents,
                        walletCurrency = details.currency ?: it.walletCurrency,
                        walletMovements = details.movements,
                    )
                }
            }
        }
    }

    fun fallbackToCheckoutProTopup() {
        val amount = _uiState.value.pendingTopupAmount ?: return
        _uiState.update { it.copy(activeBricksPayment = null) }
        launchWalletTopupCheckoutPro(amount)
    }

    fun dismissTopupBricksPayment() {
        _uiState.update { it.copy(activeBricksPayment = null) }
        refreshWallet()
    }

    private fun launchWalletTopupCheckoutPro(amount: Double) {
        viewModelScope.launch {
            _uiState.update { it.copy(isTopupLoading = true, topupError = null, pendingTopupAmount = amount) }
            walletRepository.createTopupPreference(amount).fold(
                onSuccess = { checkoutUrl ->
                    _uiState.update {
                        it.copy(
                            checkoutUrlToLaunch = checkoutUrl,
                            isTopupLoading = false,
                            topupError = null,
                            isTopupDialogOpen = false,
                            walletTopupStatus = WalletTopupStatus.PENDING_WEBHOOK,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isTopupLoading = false,
                            topupError = UiErrorMapper.map(error, "Error al generar enlace de recarga"),
                        )
                    }
                },
            )
        }
    }

    fun onAvatarError(message: String) {
        _uiState.update { it.copy(isUploadingAvatar = false, avatarError = message) }
    }

    fun uploadAvatar(bytes: ByteArray, mimeType: String) {
        if (_uiState.value.isUploadingAvatar) return
        _uiState.update { it.copy(isUploadingAvatar = true, avatarError = null) }
        viewModelScope.launch {
            profileRepository.uploadAvatar(bytes, mimeType).fold(
                onSuccess = { avatarUrl ->
                    _uiState.update {
                        it.copy(
                            user = it.user?.copy(avatarUrl = avatarUrl),
                            isUploadingAvatar = false,
                            avatarError = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isUploadingAvatar = false,
                            avatarError = UiErrorMapper.map(error, "No se pudo actualizar el avatar"),
                        )
                    }
                },
            )
        }
    }

    fun updateEmailNotifications(enabled: Boolean) {
        updateNotificationPreferences(
            emailEnabled = enabled,
            pushEnabled = _uiState.value.notificationPreferences.pushEnabled,
        )
    }

    fun updatePushNotifications(enabled: Boolean) {
        updateNotificationPreferences(
            emailEnabled = _uiState.value.notificationPreferences.emailEnabled,
            pushEnabled = enabled,
        )
    }

    private fun updateNotificationPreferences(
        emailEnabled: Boolean,
        pushEnabled: Boolean,
    ) {
        val state = _uiState.value
        val role = state.user?.role ?: return
        if (state.isSavingNotificationPreferences) return
        val previous = state.notificationPreferences
        val next = NotificationPreferences(emailEnabled = emailEnabled, pushEnabled = pushEnabled)

        _uiState.update {
            it.copy(
                notificationPreferences = next,
                isSavingNotificationPreferences = true,
                notificationPreferencesError = null,
                notificationPreferencesSaved = false,
            )
        }

        viewModelScope.launch {
            notificationRepository.updateNotificationPreferences(
                role = role,
                emailEnabled = emailEnabled,
                pushEnabled = pushEnabled,
            ).fold(
                onSuccess = { confirmed ->
                    _uiState.update {
                        it.copy(
                            notificationPreferences = confirmed,
                            isSavingNotificationPreferences = false,
                            notificationPreferencesError = null,
                            notificationPreferencesSaved = true,
                            hasActivePushToken = notificationRepository.hasActiveFcmToken(),
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            notificationPreferences = previous,
                            isSavingNotificationPreferences = false,
                            notificationPreferencesError = UiErrorMapper.map(error, ""),
                            notificationPreferencesSaved = false,
                        )
                    }
                },
            )
        }
    }

    fun logout(onComplete: () -> Unit) {
        clearRenaperResponse()
        viewModelScope.launch {
            notificationRepository.clearFcmToken()
            authRepository.logout()
            CookieManager.getInstance().removeAllCookies {
                CookieManager.getInstance().flush()
                onComplete()
            }
        }
    }
}

@StringRes
internal fun mapArgentineIdentitySaveErrorRes(failure: Throwable): Int {
    val typed = failure as? ArgentinePatientIdentityException
    if (typed != null) {
        return when (typed.reason) {
            ArgentinePatientIdentityReason.DUPLICATE_DNI -> R.string.renaper_dni_editor_error_duplicate
            ArgentinePatientIdentityReason.IDENTITY_LOCKED -> R.string.renaper_dni_editor_error_locked
            ArgentinePatientIdentityReason.INVALID_DNI -> R.string.renaper_dni_editor_error_invalid
            ArgentinePatientIdentityReason.INVALID_GENDER -> R.string.renaper_dni_editor_sex_required
            ArgentinePatientIdentityReason.CARE_COUNTRY_REQUIRED -> R.string.renaper_dni_editor_error_generic
        }
    }
    val raw = failure.message.orEmpty().lowercase()
    return when {
        raw.contains("23505") || raw.contains("patients_dni_key") || raw.contains("duplicate") || raw.contains("unique") ->
            R.string.renaper_dni_editor_error_duplicate
        raw.contains("verified_patient_identity_locked") || raw.contains("official_identity_server_managed") ->
            R.string.renaper_dni_editor_error_locked
        raw.contains("invalid_argentine_dni") ->
            R.string.renaper_dni_editor_error_invalid
        raw.contains("invalid_patient_gender") ->
            R.string.renaper_dni_editor_sex_required
        else -> R.string.renaper_dni_editor_error_generic
    }
}
