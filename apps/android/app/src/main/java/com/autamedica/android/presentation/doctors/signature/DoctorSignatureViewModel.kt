package com.autamedica.android.presentation.doctors.signature

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.DoctorVisualIdentityClient
import com.autamedica.android.data.repository.DoctorVisualIdentityException
import com.autamedica.android.data.repository.SssRefepsAutocompleteClient
import com.autamedica.android.domain.model.DOCTOR_BRAZIL_UFS
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.DoctorCredentialFile
import com.autamedica.android.domain.model.DoctorProfessionalProfileUpdate
import com.autamedica.android.domain.model.DoctorProfileMissingException
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.isProvisionalLicense
import com.autamedica.android.domain.model.isRealRefepsId
import com.autamedica.android.domain.model.isValidBrazilianCpf
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.domain.model.resolveSssAutocompleteCandidate
import com.autamedica.android.domain.model.validateDoctorProfessionalProfileUpdate
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.logging.SecureLog
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

data class DoctorSignatureState(
    val isLoading: Boolean = false,
    val isLoadingProfile: Boolean = true,
    val blockedAccess: DoctorAccess? = null,
    val doctorUserId: String? = null,
    val files: List<DoctorCredentialFile> = emptyList(),
    val uploading: DoctorCredential? = null,
    val fileError: DoctorCredential? = null,
    val savedProfessional: DoctorProfessionalProfileUpdate? = null,
    val errorMessage: String? = null,
    val errorMessageRes: Int? = null,
    val sisaValidated: Boolean = false,
    val validationStatus: String? = null,
    val validationMessage: String? = null,
    val validationMessageRes: Int? = null,
    val lastCheckedAt: String? = null,
    val careCountry: String? = null,
    val licenseType: String? = null,
    val ufBrazil: String? = null,
    // Visual assets (stored via POST /api/doctors/signature — visual only, not PAdES)
    val signatureImageUrl: String? = null,
    val stampImageUrl: String? = null,
    val isUploadingSignature: Boolean = false,
    val isUploadingStamp: Boolean = false,
    @StringRes val signatureSuccessRes: Int? = null,
    @StringRes val signatureErrorRes: Int? = null,
    @StringRes val stampSuccessRes: Int? = null,
    @StringRes val stampErrorRes: Int? = null,
    // Editable professional credentials (saved via POST /api/profiles/doctors)
    val licenseNumber: String = "",
    val specialty: String = "",
    val subspecialty: String = "",
    val rqeNumber: String = "",
    val cpf: String = "",
    val refepsId: String = "",
    val enrollmentEntity: String = "",
    val enrollmentJurisdiction: String = "",
    val professionalAddress: String = "",
    val isSavingProfile: Boolean = false,
    @StringRes val profileSaveSuccessRes: Int? = null,
    @StringRes val profileSaveErrorRes: Int? = null,
    val isLookingUpSssRefeps: Boolean = false,
    val refepsAutocompletedFromSss: Boolean = false,
    @StringRes val sssLookupStatusRes: Int? = null,
) {
    val professional: DoctorProfessionalProfileUpdate get() = DoctorProfessionalProfileUpdate(
        careCountry = careCountry.orEmpty(),
        licenseType = licenseType.orEmpty(),
        licenseNumber = licenseNumber.trim(),
        specialty = specialty.trim(),
        subspecialty = subspecialty.trim().ifBlank { null },
        ufBrazil = ufBrazil?.trim().orEmpty().ifBlank { null },
        rqeNumber = rqeNumber.trim().ifBlank { null },
        cpf = cpf.trim().ifBlank { null },
        refepsId = refepsId.trim().ifBlank { null },
        enrollmentEntity = enrollmentEntity.trim().ifBlank { null },
        enrollmentJurisdiction = enrollmentJurisdiction.trim().ifBlank { null },
        professionalAddress = professionalAddress.trim().ifBlank { null },
    )
    val hasChanges: Boolean get() = savedProfessional != null && professional != savedProfessional
}

@HiltViewModel
class DoctorSignatureViewModel @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val securePreferences: SecurePreferences,
    private val visualIdentityClient: DoctorVisualIdentityClient,
    private val doctorRepository: DoctorRepository,
    private val profileRepository: ProfileRepository? = null,
    private val sssRefepsClient: SssRefepsAutocompleteClient? = null,
) : ViewModel() {
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()
    private val _state = MutableStateFlow(DoctorSignatureState())
    val state: StateFlow<DoctorSignatureState> = _state.asStateFlow()

    fun loadDoctorJurisdiction() {
        _state.update { it.copy(isLoadingProfile = true, blockedAccess = null) }
        viewModelScope.launch {
            try {
                val userId = checkNotNull(securePreferences.getString(SecurePreferences.KEY_USER_ID))
                val doctor = withTimeoutOrNull(15_000L) {
                    doctorRepository.getDoctorProfile(userId).getOrThrow()
                } ?: throw java.io.IOException("doctor_profile_timeout")
                check(doctor.userId == userId && doctor.id.isNotBlank())
                if (doctor.countryCode.orEmpty() !in setOf("AR", "BR") || doctor.licenseNumber.isProvisionalLicense()) {
                    _state.value = DoctorSignatureState(isLoadingProfile = false, blockedAccess = DoctorAccess.resolve(userId, doctor))
                    return@launch
                }
                val persistedRefeps = doctor.refepsId.orEmpty()
                val canonicalProfile = if (doctor.countryCode == "AR" && !isRealRefepsId(persistedRefeps)) {
                    try {
                        withTimeoutOrNull(5_000L) { profileRepository?.getProfile()?.getOrNull() }
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        null
                    }
                } else {
                    null
                }
                val sssSuggestedRefeps = resolveSssAutocompleteCandidate(
                    doctor = doctor,
                    sssMatriculaNacional = canonicalProfile?.sssMatriculaNacional,
                    sssValidationStatusOverride = canonicalProfile?.sssValidationStatus,
                )
                val loaded = DoctorSignatureState(
                    isLoadingProfile = false,
                    doctorUserId = userId,
                    careCountry = doctor.countryCode,
                    licenseType = doctor.licenseType,
                    ufBrazil = doctor.ufBrazil?.trim()?.uppercase().orEmpty(),
                    signatureImageUrl = doctor.signatureImageUrl,
                    stampImageUrl = doctor.stampImageUrl,
                    licenseNumber = doctor.licenseNumber.trim(),
                    specialty = doctor.specialty.trim(),
                    subspecialty = doctor.subspecialty.orEmpty(),
                    rqeNumber = doctor.rqeNumber.orEmpty(),
                    cpf = doctor.cpf.orEmpty(),
                    refepsId = persistedRefeps,
                    enrollmentEntity = doctor.enrollmentEntity.orEmpty(),
                    enrollmentJurisdiction = doctor.enrollmentJurisdiction.orEmpty(),
                    professionalAddress = doctor.professionalAddress.orEmpty(),
                    sisaValidated = doctor.isLicenseValidated,
                    validationStatus = doctor.verificationStatus,
                    lastCheckedAt = doctor.lastCheckedAt,
                    files = doctor.credentialFiles,
                )
                val savedSnapshot = loaded.professional
                _state.value = if (sssSuggestedRefeps != null) {
                    loaded.copy(
                        refepsId = sssSuggestedRefeps,
                        refepsAutocompletedFromSss = true,
                        sssLookupStatusRes = R.string.doctor_refeps_sss_autocompleted,
                        savedProfessional = savedSnapshot,
                    )
                } else {
                    loaded.copy(savedProfessional = savedSnapshot)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (err: Exception) {
                _state.value = DoctorSignatureState(
                    isLoadingProfile = false,
                    blockedAccess = if (err is DoctorProfileMissingException) DoctorAccess.missingProfile()
                    else DoctorAccess.error(DoctorAccessError.PROFILE),
                )
            }
        }
    }

    fun onCredentialPickerError(item: DoctorCredential) {
        _state.update { it.copy(fileError = item) }
    }

    fun uploadCredential(item: DoctorCredential, bytes: ByteArray) {
        val current = _state.value
        val userId = current.doctorUserId ?: return
        if (current.isLoadingProfile || current.uploading != null || item.fileKind == null) return
        _state.update { it.copy(uploading = item, fileError = null) }
        viewModelScope.launch {
            visualIdentityClient.uploadCredential(item, bytes, userId).fold(
                onSuccess = { file ->
                    _state.update { state ->
                        state.copy(
                            uploading = null,
                            files = state.files.filterNot { it.kind == file.kind } + file,
                        )
                    }
                },
                onFailure = { failure ->
                    if (failure is CancellationException) throw failure
                    _state.update { it.copy(uploading = null, fileError = item) }
                },
            )
        }
    }

    fun onLicenseTypeChange(type: String) {
        val normalized = type.trim().uppercase()
        if (_state.value.careCountry == "BR") return
        if (normalized == "MN" || normalized == "MP") {
            _state.update { it.copy(licenseType = normalized, profileSaveErrorRes = null, profileSaveSuccessRes = null) }
        }
    }

    fun onLicenseNumberChange(value: String) {
        _state.update { it.copy(licenseNumber = value, profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onUfBrazilChange(uf: String) {
        val normalized = uf.trim().uppercase()
        if (normalized.isEmpty() || normalized in DOCTOR_BRAZIL_UFS) {
            _state.update { it.copy(ufBrazil = normalized, profileSaveErrorRes = null, profileSaveSuccessRes = null) }
        }
    }

    fun onRqeNumberChange(value: String) {
        _state.update { it.copy(rqeNumber = value.take(32), profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onCpfChange(value: String) {
        val cleaned = value.filter { it.isDigit() || it in ".-" }.take(14)
        _state.update { it.copy(cpf = cleaned, profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onSpecialtyChange(value: String) {
        _state.update { it.copy(specialty = value, profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onSubspecialtyChange(value: String) {
        _state.update { it.copy(subspecialty = value.take(120), profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onRefepsIdChange(value: String) {
        _state.update {
            it.copy(
                refepsId = value.take(64),
                refepsAutocompletedFromSss = false,
                sssLookupStatusRes = null,
                profileSaveErrorRes = null,
                profileSaveSuccessRes = null,
            )
        }
    }

    /**
     * Looks up the Argentine doctor's REFEPS code from SSS when available
     * (first from persisted SSS-validated profile metadata, then live public SSS datastore).
     * Never overwrites an already-saved real REFEPS code unless explicitly cleared, and
     * requires the doctor to save via `/api/profiles/doctors` to persist.
     */
    fun autocompleteRefepsFromSss(dni: String = "") {
        val current = _state.value
        if (current.careCountry == "BR" || current.isLoadingProfile || current.isSavingProfile || current.isLookingUpSssRefeps) {
            return
        }
        val cleanDni = dni.filter(Char::isDigit).takeIf { it.length in 7..9 }
        val cleanLicense = current.licenseNumber.trim().takeIf { it.length >= 3 && !it.isProvisionalLicense() }
        if (cleanDni == null && cleanLicense == null) {
            _state.update { it.copy(sssLookupStatusRes = R.string.doctor_refeps_sss_missing_input) }
            return
        }

        _state.update { it.copy(isLookingUpSssRefeps = true, sssLookupStatusRes = null) }

        viewModelScope.launch {
            val sssResult = sssRefepsClient?.lookupByDniOrLicense(
                dni = cleanDni,
                licenseNumber = cleanLicense,
            )
            val liveMatch = sssResult?.getOrNull()
            if (liveMatch != null && isRealRefepsId(liveMatch.refepsCode)) {
                _state.update { state ->
                    state.copy(
                        isLookingUpSssRefeps = false,
                        refepsId = liveMatch.refepsCode.take(64),
                        specialty = if (state.specialty.isBlank() && !liveMatch.profession.isNullOrBlank()) {
                            liveMatch.profession
                        } else {
                            state.specialty
                        },
                        refepsAutocompletedFromSss = true,
                        sssLookupStatusRes = R.string.doctor_refeps_sss_autocompleted,
                        profileSaveErrorRes = null,
                        profileSaveSuccessRes = null,
                    )
                }
                return@launch
            }

            // Fallback to persisted SSS-validated matricula_nacional if public lookup returned empty.
            val persistedCandidate = try {
                withTimeoutOrNull(4_000L) {
                    val user = profileRepository?.getProfile()?.getOrNull()
                    if (user?.sssValidationStatus.equals("valid", ignoreCase = true)) {
                        user?.sssMatriculaNacional?.trim()?.takeIf(::isRealRefepsId)
                    } else {
                        null
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            }

            if (persistedCandidate != null) {
                _state.update { state ->
                    state.copy(
                        isLookingUpSssRefeps = false,
                        refepsId = persistedCandidate.take(64),
                        refepsAutocompletedFromSss = true,
                        sssLookupStatusRes = R.string.doctor_refeps_sss_autocompleted,
                        profileSaveErrorRes = null,
                        profileSaveSuccessRes = null,
                    )
                }
                return@launch
            }

            val statusRes = if (sssResult?.isFailure == true) {
                R.string.doctor_refeps_sss_unavailable
            } else {
                R.string.doctor_refeps_sss_not_found
            }
            _state.update {
                it.copy(
                    isLookingUpSssRefeps = false,
                    sssLookupStatusRes = statusRes,
                )
            }
        }
    }

    fun onEnrollmentEntityChange(value: String) {
        _state.update { it.copy(enrollmentEntity = value.take(120), profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onEnrollmentJurisdictionChange(value: String) {
        _state.update { it.copy(enrollmentJurisdiction = value.take(80), profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onProfessionalAddressChange(value: String) {
        _state.update { it.copy(professionalAddress = value.take(200), profileSaveErrorRes = null, profileSaveSuccessRes = null) }
    }

    fun onAssetPickerError(type: DoctorVisualAssetType, @StringRes errorRes: Int) {
        _state.update {
            when (type) {
                DoctorVisualAssetType.SIGNATURE -> it.copy(signatureErrorRes = errorRes, signatureSuccessRes = null)
                DoctorVisualAssetType.STAMP -> it.copy(stampErrorRes = errorRes, stampSuccessRes = null)
            }
        }
    }

    fun uploadVisualAsset(
        type: DoctorVisualAssetType,
        bytes: ByteArray,
        mimeType: String,
    ) {
        val current = _state.value
        val userId = current.doctorUserId ?: return
        if (current.isLoadingProfile) return
        if (type == DoctorVisualAssetType.SIGNATURE && current.isUploadingSignature) return
        if (type == DoctorVisualAssetType.STAMP && current.isUploadingStamp) return

        _state.update {
            when (type) {
                DoctorVisualAssetType.SIGNATURE -> it.copy(
                    isUploadingSignature = true,
                    signatureErrorRes = null,
                    signatureSuccessRes = null,
                )
                DoctorVisualAssetType.STAMP -> it.copy(
                    isUploadingStamp = true,
                    stampErrorRes = null,
                    stampSuccessRes = null,
                )
            }
        }

        viewModelScope.launch {
            visualIdentityClient.uploadVisualAsset(type, bytes, mimeType, userId).fold(
                onSuccess = { uploadedUrl ->
                    _state.update {
                        when (type) {
                            DoctorVisualAssetType.SIGNATURE -> it.copy(
                                isUploadingSignature = false,
                                signatureImageUrl = uploadedUrl,
                                signatureSuccessRes = R.string.doctor_visual_signature_saved,
                                signatureErrorRes = null,
                            )
                            DoctorVisualAssetType.STAMP -> it.copy(
                                isUploadingStamp = false,
                                stampImageUrl = uploadedUrl,
                                stampSuccessRes = R.string.doctor_visual_stamp_saved,
                                stampErrorRes = null,
                            )
                        }
                    }
                },
                onFailure = { failure ->
                    if (failure is CancellationException) throw failure
                    SecureLog.warn("[DoctorSignature] Visual asset upload failed")
                    val errorRes = mapVisualAssetError(failure)
                    _state.update {
                        when (type) {
                            DoctorVisualAssetType.SIGNATURE -> it.copy(
                                isUploadingSignature = false,
                                signatureErrorRes = errorRes,
                                signatureSuccessRes = null,
                            )
                            DoctorVisualAssetType.STAMP -> it.copy(
                                isUploadingStamp = false,
                                stampErrorRes = errorRes,
                                stampSuccessRes = null,
                            )
                        }
                    }
                },
            )
        }
    }

    fun saveProfessionalProfile() {
        val current = _state.value
        if (current.isSavingProfile || current.isLoadingProfile || current.isLoading || current.doctorUserId == null) return
        val candidate = current.professional
        val validated = runCatching { validateDoctorProfessionalProfileUpdate(candidate) }
            .getOrElse { validationError ->
                _state.update {
                    it.copy(
                        profileSaveErrorRes = mapProfileValidationError(validationError.message),
                        profileSaveSuccessRes = null,
                    )
                }
                return
            }

        if (!current.hasChanges) return
        _state.update {
            it.copy(
                isSavingProfile = true,
                profileSaveErrorRes = null,
                profileSaveSuccessRes = null,
            )
        }

        viewModelScope.launch {
            visualIdentityClient.updateProfessionalProfile(validated, current.doctorUserId).fold(
                onSuccess = {
                    // Saving a professional edit cannot preserve a prior approval in memory.
                    // Only a fresh server decision can validate this version of the license.
                    _state.update {
                        it.copy(
                            isSavingProfile = false,
                            savedProfessional = current.professional,
                            refepsAutocompletedFromSss = false,
                            sssLookupStatusRes = null,
                            sisaValidated = false,
                            validationStatus = null,
                            validationMessage = null,
                            validationMessageRes = null,
                            profileSaveSuccessRes = R.string.doctor_credentials_saved_success,
                            profileSaveErrorRes = null,
                        )
                    }
                },
                onFailure = { failure ->
                    if (failure is CancellationException) throw failure
                    SecureLog.warn("[DoctorSignature] Professional update failed")
                    _state.update {
                        it.copy(
                            isSavingProfile = false,
                            profileSaveErrorRes = mapProfileApiError(failure),
                            profileSaveSuccessRes = null,
                        )
                    }
                },
            )
        }
    }

    fun validateDoctorLicense(dni: String, medicalLicense: String) {
        if (_state.value.hasChanges || _state.value.isSavingProfile || _state.value.isLoading) return
        val normalizedDocument = dni.trim()
        val normalizedLicense = medicalLicense.trim()
        if (normalizedLicense.length < 3) {
            val currentJurisdiction = resolveRegulatoryJurisdiction(
                countryCode = _state.value.careCountry,
                licenseType = _state.value.licenseType,
                ufBrazil = _state.value.ufBrazil,
                doctorLicense = _state.value.licenseNumber,
            )
            _state.update {
                it.copy(
                    isLoading = false,
                    sisaValidated = false,
                    errorMessage = null,
                    errorMessageRes = RegulatoryJurisdictionCopy.signatureInvalidLicenseErrorRes(currentJurisdiction),
                )
            }
            return
        }

        viewModelScope.launch {
            _state.update {
                it.copy(
                    isLoading = true,
                    errorMessage = null,
                    errorMessageRes = null,
                    validationMessage = null,
                    validationMessageRes = null,
                )
            }
            runCatching {
                val userId = _state.value.doctorUserId ?: throw IllegalStateException("doctor_session_missing")
                val doctor = doctorRepository.getDoctorProfile(userId).getOrThrow()
                check(doctor.userId == userId && doctor.countryCode in listOf("AR", "BR"))

                _state.update {
                    it.copy(
                        careCountry = doctor.countryCode,
                        licenseType = doctor.licenseType,
                        ufBrazil = doctor.ufBrazil,
                    )
                }

                if (doctor.licenseType?.uppercase() == "CRM" || doctor.countryCode?.uppercase() == "BR") {
                    if (!isValidBrazilianCpf(normalizedDocument)) throw IllegalArgumentException("invalid_brazil_cpf")
                    val cpfOnRecord = digits(doctor.cpf)
                    if (cpfOnRecord.isNotBlank() && cpfOnRecord != digits(normalizedDocument)) {
                        throw IllegalArgumentException("brazil_cpf_mismatch")
                    }
                    val enteredCrm = parseBrazilianCrm(normalizedLicense)
                        ?: throw IllegalArgumentException("cfm_license_invalid")
                    val doctorCrm = digits(doctor.licenseNumber)
                    val uf = doctor.ufBrazil?.uppercase().orEmpty()
                    if (doctor.licenseType?.uppercase() != "CRM" ||
                        enteredCrm.first != doctorCrm ||
                        enteredCrm.second != uf ||
                        !uf.matches(Regex("^[A-Z]{2}$"))
                    ) {
                        throw IllegalArgumentException("cfm_license_invalid")
                    }
                    if (!DoctorAccess.resolve(userId, doctor).canPractice) {
                        throw IllegalStateException("cfm_license_not_verified")
                    }
                    _state.update {
                        it.copy(
                            isLoading = false,
                            sisaValidated = true,
                            validationStatus = "valid",
                            validationMessage = null,
                            validationMessageRes = R.string.signature_status_cfm_verified,
                            lastCheckedAt = doctor.lastCheckedAt,
                            errorMessage = null,
                            errorMessageRes = null,
                        )
                    }
                    return@launch
                }

                check(normalizedLicense == doctor.licenseNumber.trim()) { "license_changed" }
                if (!normalizedDocument.matches(Regex("^\\d{7,9}$"))) {
                    throw IllegalArgumentException("invalid_argentine_dni")
                }
                val accessToken = supabaseClient.auth.currentSessionOrNull()?.takeIf { it.user?.id == userId }?.accessToken
                    ?: throw IllegalStateException("doctor_session_missing")
                val payload = buildJsonObject {
                    put("dni", normalizedDocument)
                    put("matricula", normalizedLicense)
                }
                val endpoint = BuildConfig.SUPABASE_URL.trimEnd('/') + "/functions/v1/verify-doctor-license"
                val (httpCode, responseText) = withContext(Dispatchers.IO) {
                    val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
                    val httpRequest = Request.Builder()
                        .url(endpoint)
                        .header("Authorization", "Bearer $accessToken")
                        .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
                        .header("Accept", "application/json")
                        .post(body)
                        .build()
                    httpClient.newCall(httpRequest).execute().use { resp ->
                        resp.code to resp.body?.string().orEmpty()
                    }
                }
                val dto = runCatching {
                    Json { ignoreUnknownKeys = true }.decodeFromString<VerifyDoctorLicenseResponseDto>(responseText)
                }.getOrNull()
                if (httpCode !in 200..299) {
                    if (dto?.code == "LICENSE_PENDING_REVIEW") {
                        _state.update {
                            it.copy(
                                isLoading = false,
                                sisaValidated = false,
                                validationStatus = "pending_review",
                                validationMessage = dto.error ?: dto.message,
                                validationMessageRes = R.string.signature_status_unverified,
                                lastCheckedAt = dto.data?.checkedAt,
                                errorMessage = dto.error ?: dto.message ?: dto.code,
                                errorMessageRes = R.string.signature_status_unverified,
                            )
                        }
                        return@launch
                    }
                    throw IllegalStateException(
                        dto?.message ?: dto?.error ?: dto?.code ?: "verify_doctor_license_http_$httpCode",
                    )
                }
                val parsedDto = dto ?: throw IllegalStateException("verify_doctor_license_invalid_response")
                val status = parsedDto.data?.status
                val verified = (status == "valid" || status == "exempt") &&
                    doctorRepository.getDoctorProfile(userId).getOrNull()?.let { refreshed ->
                        refreshed.licenseNumber.trim() == normalizedLicense &&
                            DoctorAccess.resolve(userId, refreshed).canPractice
                    } == true
                val messageRes = when (status?.takeIf { verified }) {
                    "valid" -> R.string.signature_status_sisa_verified
                    "exempt" -> R.string.signature_status_exempt
                    else -> R.string.signature_status_unverified
                }
                val autofilledRefeps = if (verified && !isRealRefepsId(_state.value.refepsId)) {
                    val fromProfile = try {
                        withTimeoutOrNull(4_000L) {
                            profileRepository?.getProfile()?.getOrNull()?.sssMatriculaNacional
                        }
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        null
                    }?.trim()?.takeIf(::isRealRefepsId)
                    fromProfile ?: sssRefepsClient
                        ?.lookupByDniOrLicense(dni = normalizedDocument, licenseNumber = normalizedLicense)
                        ?.getOrNull()
                        ?.refepsCode
                        ?.takeIf(::isRealRefepsId)
                } else {
                    null
                }
                _state.update {
                    it.copy(
                        isLoading = false,
                        sisaValidated = verified,
                        validationStatus = status ?: "pending_review",
                        validationMessage = null,
                        validationMessageRes = messageRes,
                        lastCheckedAt = parsedDto.data?.checkedAt,
                        refepsId = autofilledRefeps ?: it.refepsId,
                        refepsAutocompletedFromSss = if (autofilledRefeps != null) true else it.refepsAutocompletedFromSss,
                        sssLookupStatusRes = if (autofilledRefeps != null) R.string.doctor_refeps_sss_autocompleted else it.sssLookupStatusRes,
                        errorMessage = if (verified) null else parsedDto.message ?: parsedDto.error ?: parsedDto.code,
                        errorMessageRes = if (verified) null else messageRes,
                    )
                }
            }.onFailure { error ->
                if (error is CancellationException) throw error
                val errorRes = mapSignatureVerificationErrorRes(error.message)
                _state.update {
                    it.copy(
                        isLoading = false,
                        sisaValidated = false,
                        validationStatus = null,
                        validationMessage = null,
                        validationMessageRes = errorRes,
                        errorMessage = null,
                        errorMessageRes = errorRes,
                    )
                }
            }
        }
    }

    private fun parseBrazilianCrm(value: String): Pair<String, String>? {
        val input = value.trim().uppercase()
        val patterns = listOf(
            Regex("^CRM\\s*[-/]\\s*([A-Z]{2})\\s*(\\d{3,})$"),
            Regex("^CRM\\s*(\\d{3,})\\s*[-/]\\s*([A-Z]{2})$"),
            Regex("^(\\d{3,})\\s*[-/]\\s*([A-Z]{2})$"),
            Regex("^([A-Z]{2})\\s*[-/]?\\s*(\\d{3,})$"),
        )
        patterns.forEachIndexed { index, pattern ->
            val match = pattern.matchEntire(input) ?: return@forEachIndexed
            return when (index) {
                0, 3 -> match.groupValues[2] to match.groupValues[1]
                else -> match.groupValues[1] to match.groupValues[2]
            }
        }
        return null
    }

    private fun digits(value: String?): String = value.orEmpty().filter(Char::isDigit)

    @StringRes
    private fun mapVisualAssetError(failure: Throwable): Int {
        val apiError = failure as? DoctorVisualIdentityException
        val code = apiError?.errorCode?.lowercase().orEmpty()
        val msg = failure.message.orEmpty().lowercase()
        return when {
            code.contains("image_too_large") || msg.contains("image_too_large") ->
                R.string.doctor_visual_asset_error_too_large
            code.contains("invalid_image_format") || code.contains("missing_image_data") || msg.contains("invalid_image_format") ->
                R.string.doctor_visual_asset_error_format
            apiError?.httpStatus == 404 || code.contains("doctor_profile_not_found") ->
                R.string.doctor_visual_asset_error_not_found
            else -> R.string.doctor_visual_asset_error_generic
        }
    }

    @StringRes
    private fun mapProfileValidationError(code: String?): Int = when (code) {
        "invalid_license_number", "invalid_ar_license_type" -> R.string.doctor_credentials_error_license_invalid
        "specialty_required" -> R.string.doctor_credentials_error_specialty_required
        "uf_brazil_required" -> R.string.doctor_credentials_error_uf_required
        "invalid_brazil_cpf" -> R.string.doctor_credentials_error_cpf_invalid
        else -> R.string.doctor_credentials_error_generic
    }

    @StringRes
    private fun mapProfileApiError(failure: Throwable): Int {
        val apiError = failure as? DoctorVisualIdentityException
        val code = apiError?.errorCode?.lowercase().orEmpty()
        return when {
            apiError?.httpStatus == 409 || code.contains("license_number_already_exists") ->
                R.string.doctor_credentials_error_duplicate
            apiError?.httpStatus == 403 || code.contains("care_country_credential_change_requires_review") ->
                R.string.doctor_credentials_error_review_required
            apiError?.httpStatus == 400 || code.contains("invalid_doctor_credential_fields") ->
                R.string.doctor_credentials_error_license_invalid
            else -> R.string.doctor_credentials_error_generic
        }
    }

    fun clearError() {
        _state.update {
            it.copy(
                errorMessage = null,
                errorMessageRes = null,
                validationMessage = null,
                validationMessageRes = null,
            )
        }
    }
}

@Serializable
private data class VerifyDoctorLicenseResponseDto(
    val success: Boolean = false,
    val code: String? = null,
    val message: String? = null,
    val error: String? = null,
    val data: VerifyDoctorLicenseDataDto? = null,
)

@Serializable
private data class VerifyDoctorLicenseDataDto(
    val status: String? = null,
    val profession: String? = null,
    @SerialName("is_psychiatrist") val isPsychiatrist: Boolean? = null,
    @SerialName("checked_at") val checkedAt: String? = null,
)

internal fun mapSignatureVerificationErrorRes(code: String?): Int = when (code) {
    "invalid_brazil_cpf" -> R.string.signature_error_invalid_cpf
    "brazil_cpf_mismatch" -> R.string.signature_error_cpf_mismatch
    "cfm_license_invalid" -> R.string.reg_signature_error_invalid_license_br
    "cfm_license_not_verified" -> R.string.signature_error_cfm_not_verified
    "invalid_argentine_dni" -> R.string.reg_signature_error_invalid_dni_ar
    else -> R.string.signature_error_verification_failed
}
