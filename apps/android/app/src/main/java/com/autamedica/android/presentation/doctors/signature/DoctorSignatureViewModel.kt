package com.autamedica.android.presentation.doctors.signature

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.repository.DoctorVisualIdentityClient
import com.autamedica.android.data.repository.DoctorVisualIdentityException
import com.autamedica.android.domain.model.DOCTOR_BRAZIL_UFS
import com.autamedica.android.domain.model.DoctorProfessionalProfileUpdate
import com.autamedica.android.domain.model.DoctorVisualAssetType
import com.autamedica.android.domain.model.RegulatoryJurisdictionCopy
import com.autamedica.android.domain.model.isValidBrazilianCpf
import com.autamedica.android.domain.model.resolveRegulatoryJurisdiction
import com.autamedica.android.domain.model.validateDoctorProfessionalProfileUpdate
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit
import javax.inject.Inject

data class DoctorSignatureState(
    val isLoading: Boolean = false,
    val isLoadingProfile: Boolean = false,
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
    val firstName: String = "",
    val lastName: String = "",
    val phone: String = "",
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
)

@HiltViewModel
class DoctorSignatureViewModel @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val securePreferences: SecurePreferences,
    private val visualIdentityClient: DoctorVisualIdentityClient,
    private val doctorRepository: DoctorRepository,
    private val profileRepository: ProfileRepository,
) : ViewModel() {
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()
    private val _state = MutableStateFlow(DoctorSignatureState())
    val state: StateFlow<DoctorSignatureState> = _state.asStateFlow()

    fun loadDoctorJurisdiction() {
        viewModelScope.launch {
            _state.update { it.copy(isLoadingProfile = true) }
            try {
                val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
                if (userId.isNullOrBlank()) {
                    _state.update { it.copy(isLoadingProfile = false) }
                    return@launch
                }

                val profileUser = profileRepository.getProfile().getOrNull()
                val doctor = doctorRepository.getDoctorProfile(userId).getOrNull()

                if (doctor != null) {
                    val resolvedCountry = when {
                        doctor.countryCode == "BR" -> "BR"
                        doctor.countryCode == "AR" -> "AR"
                        doctor.licenseType.equals("CRM", ignoreCase = true) -> "BR"
                        else -> "AR"
                    }
                    val resolvedLicenseType = when {
                        resolvedCountry == "BR" -> "CRM"
                        doctor.licenseType.equals("MP", ignoreCase = true) -> "MP"
                        else -> "MN"
                    }
                    val sanitizedLicense = doctor.licenseNumber
                        .trim()
                        .takeUnless { Regex("^PENDING(-|$)", RegexOption.IGNORE_CASE).containsMatchIn(it) }
                        .orEmpty()

                    _state.update {
                        it.copy(
                            isLoadingProfile = false,
                            careCountry = resolvedCountry,
                            licenseType = resolvedLicenseType,
                            ufBrazil = doctor.ufBrazil?.trim()?.uppercase().orEmpty(),
                            signatureImageUrl = doctor.signatureImageUrl,
                            stampImageUrl = doctor.stampImageUrl,
                            firstName = profileUser?.firstName.orEmpty(),
                            lastName = profileUser?.lastName.orEmpty(),
                            phone = profileUser?.phone.orEmpty(),
                            licenseNumber = sanitizedLicense,
                            specialty = doctor.specialty.trim(),
                            subspecialty = doctor.subspecialty.orEmpty(),
                            rqeNumber = doctor.rqeNumber.orEmpty(),
                            cpf = doctor.cpf.orEmpty(),
                            refepsId = doctor.refepsId.orEmpty(),
                            enrollmentEntity = doctor.enrollmentEntity.orEmpty(),
                            enrollmentJurisdiction = doctor.enrollmentJurisdiction.orEmpty(),
                            professionalAddress = doctor.professionalAddress.orEmpty(),
                            sisaValidated = doctor.isLicenseValidated,
                        )
                    }
                } else {
                    val fallback = runCatching {
                        supabaseClient.postgrest.from("doctors")
                            .select(Columns.list("id", "license_number", "license_type", "uf_brazil", "care_country", "cpf")) {
                                filter { eq("user_id", userId) }
                            }.decodeSingleOrNull<DoctorValidationRecordDto>()
                    }.getOrNull()
                    _state.update {
                        it.copy(
                            isLoadingProfile = false,
                            careCountry = fallback?.careCountry ?: it.careCountry,
                            licenseType = fallback?.licenseType ?: it.licenseType,
                            ufBrazil = fallback?.ufBrazil ?: it.ufBrazil,
                            licenseNumber = fallback?.licenseNumber.orEmpty().ifBlank { it.licenseNumber },
                            cpf = fallback?.cpf.orEmpty().ifBlank { it.cpf },
                            firstName = profileUser?.firstName.orEmpty(),
                            lastName = profileUser?.lastName.orEmpty(),
                            phone = profileUser?.phone.orEmpty(),
                        )
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (err: Exception) {
                SecureLog.warn("[DoctorSignature] Failed loading doctor identity: ${err.message}")
                _state.update { it.copy(isLoadingProfile = false) }
            }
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
        _state.update { it.copy(refepsId = value.take(64), profileSaveErrorRes = null, profileSaveSuccessRes = null) }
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
            visualIdentityClient.uploadVisualAsset(type, bytes, mimeType).fold(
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
                    SecureLog.error("[DoctorSignature] Failed uploading ${type.apiValue}", failure)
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
        if (current.isSavingProfile) return

        val resolvedCountry = when {
            current.careCountry.equals("BR", ignoreCase = true) -> "BR"
            current.licenseType.equals("CRM", ignoreCase = true) -> "BR"
            else -> "AR"
        }
        val resolvedLicenseType = if (resolvedCountry == "BR") {
            "CRM"
        } else {
            current.licenseType?.trim()?.uppercase()?.takeIf { it == "MN" || it == "MP" } ?: "MN"
        }

        val candidate = DoctorProfessionalProfileUpdate(
            firstName = current.firstName.takeIf { it.isNotBlank() },
            lastName = current.lastName.takeIf { it.isNotBlank() },
            phone = current.phone.takeIf { it.isNotBlank() },
            careCountry = resolvedCountry,
            licenseType = resolvedLicenseType,
            licenseNumber = current.licenseNumber,
            specialty = current.specialty,
            subspecialty = current.subspecialty.takeIf { it.isNotBlank() },
            ufBrazil = current.ufBrazil,
            rqeNumber = current.rqeNumber.takeIf { it.isNotBlank() },
            cpf = current.cpf.takeIf { it.isNotBlank() },
            refepsId = current.refepsId.takeIf { it.isNotBlank() },
            enrollmentEntity = current.enrollmentEntity.takeIf { it.isNotBlank() },
            enrollmentJurisdiction = current.enrollmentJurisdiction.takeIf { it.isNotBlank() },
            professionalAddress = current.professionalAddress.takeIf { it.isNotBlank() },
        )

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

        _state.update {
            it.copy(
                isSavingProfile = true,
                profileSaveErrorRes = null,
                profileSaveSuccessRes = null,
            )
        }

        viewModelScope.launch {
            visualIdentityClient.updateProfessionalProfile(validated).fold(
                onSuccess = {
                    val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
                    val refreshed = userId?.let { doctorRepository.getDoctorProfile(it).getOrNull() }
                    _state.update { prev ->
                        prev.copy(
                            isSavingProfile = false,
                            careCountry = refreshed?.countryCode ?: validated.careCountry,
                            licenseType = refreshed?.licenseType ?: validated.licenseType,
                            licenseNumber = refreshed?.licenseNumber?.ifBlank { validated.licenseNumber } ?: validated.licenseNumber,
                            specialty = refreshed?.specialty?.ifBlank { validated.specialty } ?: validated.specialty,
                            subspecialty = refreshed?.subspecialty ?: validated.subspecialty.orEmpty(),
                            ufBrazil = refreshed?.ufBrazil ?: validated.ufBrazil.orEmpty(),
                            rqeNumber = refreshed?.rqeNumber ?: validated.rqeNumber.orEmpty(),
                            cpf = refreshed?.cpf ?: validated.cpf.orEmpty(),
                            refepsId = refreshed?.refepsId ?: validated.refepsId.orEmpty(),
                            enrollmentEntity = refreshed?.enrollmentEntity ?: validated.enrollmentEntity.orEmpty(),
                            enrollmentJurisdiction = refreshed?.enrollmentJurisdiction ?: validated.enrollmentJurisdiction.orEmpty(),
                            professionalAddress = refreshed?.professionalAddress ?: validated.professionalAddress.orEmpty(),
                            signatureImageUrl = refreshed?.signatureImageUrl ?: prev.signatureImageUrl,
                            stampImageUrl = refreshed?.stampImageUrl ?: prev.stampImageUrl,
                            profileSaveSuccessRes = R.string.doctor_credentials_saved_success,
                            profileSaveErrorRes = null,
                        )
                    }
                },
                onFailure = { failure ->
                    if (failure is CancellationException) throw failure
                    SecureLog.error("[DoctorSignature] Failed saving doctor credentials", failure)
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
                val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
                    ?: throw IllegalStateException("doctor_session_missing")
                val doctor = supabaseClient.postgrest.from("doctors")
                    .select(Columns.list("id", "license_number", "license_type", "uf_brazil", "care_country", "cpf")) {
                        filter { eq("user_id", userId) }
                    }.decodeSingleOrNull<DoctorValidationRecordDto>()
                    ?: throw IllegalStateException("doctor_profile_missing")

                _state.update {
                    it.copy(
                        careCountry = doctor.careCountry,
                        licenseType = doctor.licenseType,
                        ufBrazil = doctor.ufBrazil,
                    )
                }

                if (doctor.licenseType?.uppercase() == "CRM" || doctor.careCountry?.uppercase() == "BR") {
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
                    val licenses = supabaseClient.postgrest.from("doctor_licenses")
                        .select(
                            Columns.list(
                                "license_number", "license_type", "uf_brazil", "status",
                                "cfm_validation_status", "cfm_evidence_path", "cfm_review_notes",
                                "cfm_reviewed_by", "cfm_reviewed_at", "cfm_last_checked_at",
                            ),
                        ) {
                            filter {
                                eq("doctor_id", doctor.id)
                                eq("license_type", "CRM")
                                eq("status", "active")
                                eq("cfm_validation_status", "valid")
                            }
                        }.decodeList<CfmLicenseValidationDto>()
                    val verified = licenses.any { license ->
                        digits(license.licenseNumber) == doctorCrm &&
                            license.ufBrazil?.uppercase() == uf &&
                            !license.evidencePath.isNullOrBlank() &&
                            (license.reviewNotes?.trim()?.length ?: 0) >= 10 &&
                            !license.reviewedBy.isNullOrBlank() &&
                            !license.reviewedAt.isNullOrBlank() &&
                            !license.lastCheckedAt.isNullOrBlank()
                    }
                    if (!verified) throw IllegalStateException("cfm_license_not_verified")
                    _state.update {
                        it.copy(
                            isLoading = false,
                            sisaValidated = true,
                            validationStatus = "valid",
                            validationMessage = null,
                            validationMessageRes = R.string.signature_status_cfm_verified,
                            lastCheckedAt = licenses.firstOrNull()?.lastCheckedAt,
                            errorMessage = null,
                            errorMessageRes = null,
                        )
                    }
                    return@launch
                }

                if (!normalizedDocument.matches(Regex("^\\d{7,9}$"))) {
                    throw IllegalArgumentException("invalid_argentine_dni")
                }
                val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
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
                val verified = status == "valid" || status == "exempt"
                val messageRes = when (status) {
                    "valid" -> R.string.signature_status_sisa_verified
                    "exempt" -> R.string.signature_status_exempt
                    else -> R.string.signature_status_unverified
                }
                _state.update {
                    it.copy(
                        isLoading = false,
                        sisaValidated = verified,
                        validationStatus = status ?: "pending_review",
                        validationMessage = null,
                        validationMessageRes = messageRes,
                        lastCheckedAt = parsedDto.data?.checkedAt,
                        errorMessage = if (verified) null else parsedDto.message ?: parsedDto.error ?: parsedDto.code,
                        errorMessageRes = if (verified) null else messageRes,
                    )
                }
            }.onFailure { error ->
                if (error is CancellationException) throw error
                val errorRes = mapSignatureVerificationErrorRes(error.message)
                val errorMsg = if (errorRes == R.string.signature_error_verification_failed) {
                    UiErrorMapper.map(error, "No se pudo validar la matrícula").takeIf { it.isNotBlank() }
                } else {
                    null
                }
                _state.update {
                    it.copy(
                        isLoading = false,
                        sisaValidated = false,
                        validationStatus = "pending_review",
                        validationMessage = errorMsg,
                        validationMessageRes = if (errorMsg == null) errorRes else null,
                        errorMessage = errorMsg,
                        errorMessageRes = if (errorMsg == null) errorRes else null,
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
private data class DoctorValidationRecordDto(
    val id: String,
    @SerialName("license_number") val licenseNumber: String? = null,
    @SerialName("license_type") val licenseType: String? = null,
    @SerialName("uf_brazil") val ufBrazil: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
    val cpf: String? = null,
)

@Serializable
private data class CfmLicenseValidationDto(
    @SerialName("license_number") val licenseNumber: String? = null,
    @SerialName("license_type") val licenseType: String? = null,
    @SerialName("uf_brazil") val ufBrazil: String? = null,
    val status: String? = null,
    @SerialName("cfm_evidence_path") val evidencePath: String? = null,
    @SerialName("cfm_review_notes") val reviewNotes: String? = null,
    @SerialName("cfm_reviewed_by") val reviewedBy: String? = null,
    @SerialName("cfm_reviewed_at") val reviewedAt: String? = null,
    @SerialName("cfm_last_checked_at") val lastCheckedAt: String? = null,
)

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
