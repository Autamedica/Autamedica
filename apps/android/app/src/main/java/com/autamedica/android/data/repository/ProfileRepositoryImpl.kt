package com.autamedica.android.data.repository

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.domain.model.ArgentinePatientIdentityException
import com.autamedica.android.domain.model.ArgentinePatientIdentityReason
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.RenaperLookupPolicy
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.storage.storage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ProfileRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val securePreferences: SecurePreferences,
) : ProfileRepository {

    override suspend fun getProfile(): Result<User> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No user ID found")

        val dto = supabaseClient.postgrest
            .from("profiles")
            .select(Columns.ALL) {
                filter { eq("user_id", userId) }
            }
            .decodeSingle<ProfileDto>()

        val meta = supabaseClient.auth.currentSessionOrNull()?.user?.userMetadata
        val fallbackAvatar = (meta?.stringValue("avatar_url") ?: meta?.stringValue("picture"))
        val domainUser = dto.toDomain()
        if (domainUser.avatarUrl.isNullOrBlank() && !fallbackAvatar.isNullOrBlank()) {
            domainUser.copy(avatarUrl = fallbackAvatar)
        } else {
            domainUser
        }
    }.onFailure {
        SecureLog.error("[Profile] Failed fetching profile", it)
    }

    private suspend fun authenticatedPatientUserId(): String {
        val sessionUserId = supabaseClient.auth.currentSessionOrNull()?.user?.id
            ?: throw IllegalStateException("invalid_mobile_session")
        val storedUserId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("invalid_mobile_session")
        check(sessionUserId == storedUserId) { "invalid_mobile_session" }
        return sessionUserId
    }

    override suspend fun getCareCountry(): Result<String?> = runCatching {
        val userId = authenticatedPatientUserId()
        val row = supabaseClient.postgrest
            .from("patients")
            .select(Columns.list("care_country")) {
                filter {
                    eq("user_id", userId)
                    eq("active", true)
                }
            }
            .decodeList<PatientCareCountryDto>()
            .firstOrNull()
        row?.careCountry?.takeIf { it == "AR" || it == "BR" }
    }.onFailure {
        SecureLog.error("[Profile] Failed fetching active patient care country", it)
    }

    // Intake may confirm a first selection but cannot overwrite a different country.
    override suspend fun persistCareCountry(country: String): Result<String> = runCatching {
        val current = getCareCountry().getOrThrow()
        check(current == null || current == country) { "care_country_dispatch_mismatch" }
        switchCareCountry(country, current).getOrThrow()
    }

    override suspend fun switchCareCountry(country: String, expected: String?): Result<String> = runCatching {
        val owner = authenticatedPatientUserId()
        require(country == "AR" || country == "BR") { "care_country_required" }
        val confirmed = supabaseClient.postgrest.rpc("set_my_care_country", buildJsonObject {
            put("p_country", country)
            put("p_expected_country", expected)
        }).decodeAs<String>()
        check(confirmed == country && owner == authenticatedPatientUserId()) {
            "care_country_persist_confirmation_failed"
        }
        confirmed
    }

    override suspend fun cancelPendingPaymentDispatches(): Result<Int> = runCatching {
        authenticatedPatientUserId()
        supabaseClient.postgrest
            .rpc("cancel_my_pending_payment_dispatches")
            .decodeAs<Int>()
    }.onFailure {
        if (it is CancellationException) throw it
        SecureLog.error("[Profile] Failed cancelling pending payment dispatches", it)
    }

    override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> = runCatching {
        val userId = authenticatedPatientUserId()
        supabaseClient.postgrest
            .from("patients")
            .select(Columns.ALL) {
                filter {
                    eq("user_id", userId)
                    eq("active", true)
                }
            }
            .decodeList<PatientProfileDto>()
            .firstOrNull()
            ?.toDomain()
    }.onFailure {
        SecureLog.error("[Profile] Failed fetching active patient snapshot", it)
    }

    override suspend fun persistLgpdConsent(
        userId: String,
        acceptedAt: String,
        version: String,
    ): Result<Unit> = runCatching {
        val consent = supabaseClient.postgrest
            .from("patients")
            .update({
                set("lgpd_consent", true)
                set("lgpd_consent_date", acceptedAt)
                set("lgpd_consent_version", version)
            }) {
                filter {
                    eq("user_id", userId)
                    eq("active", true)
                }
                select(Columns.list("lgpd_consent", "lgpd_consent_date", "lgpd_consent_version"))
            }
            .decodeSingleOrNull<PatientLgpdConsentDto>()

        check(
            consent?.lgpdConsent == true &&
                !consent.lgpdConsentDate.isNullOrBlank() &&
                consent.lgpdConsentVersion == version
        ) { "No se pudo confirmar el consentimiento LGPD" }
    }.onFailure {
        SecureLog.error("[Profile] Failed persisting LGPD consent", it)
    }

    override suspend fun updateProfile(
        firstName: String,
        lastName: String,
        phone: String?,
    ): Result<User> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No user ID found")

        val dto = supabaseClient.postgrest
            .from("profiles")
            .update({
                set("first_name", firstName)
                set("last_name", lastName)
                set("phone", phone)
            }) {
                filter { eq("user_id", userId) }
                select(Columns.ALL)
            }
            .decodeSingle<ProfileDto>()

        dto.toDomain()
    }.onFailure {
        SecureLog.error("[Profile] Failed updating profile", it)
    }

    override suspend fun updatePatientDemographics(
        birthDate: String?,
        gender: String?,
    ): Result<PatientProfileSnapshot> = runCatching {
        val userId = authenticatedPatientUserId()
        val normalizedBirthDate = birthDate?.trim()?.takeIf { it.isNotBlank() }
        if (normalizedBirthDate != null) {
            val parsed = runCatching { java.time.LocalDate.parse(normalizedBirthDate) }.getOrNull()
                ?: throw IllegalArgumentException("invalid_birth_date")
            require(!parsed.isAfter(java.time.LocalDate.now()) && parsed.year >= 1900) {
                "invalid_birth_date"
            }
        }
        val normalizedGender = gender?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
        if (normalizedGender != null) {
            require(normalizedGender in setOf("female", "male", "other", "prefer_not_to_say")) {
                "invalid_patient_gender"
            }
        }

        val current = supabaseClient.postgrest
            .from("patients")
            .select(Columns.list("id", "care_country", "identity_status")) {
                filter {
                    eq("user_id", userId)
                    eq("active", true)
                }
            }
            .decodeList<PatientIdentityGuardDto>()
            .firstOrNull()
            ?: throw IllegalStateException("patient_profile_not_found")
        val patientId = current.id ?: throw IllegalStateException("patient_profile_not_found")
        val isIdentityLocked = current.identityStatus == "verified_renaper"

        val updated = supabaseClient.postgrest
            .from("patients")
            .update({
                set("birth_date", normalizedBirthDate)
                if (!isIdentityLocked) {
                    set("gender", normalizedGender)
                }
            }) {
                filter {
                    eq("id", patientId)
                    eq("user_id", userId)
                    eq("active", true)
                }
                select(Columns.ALL)
            }
            .decodeList<PatientProfileDto>()
            .firstOrNull()
            ?: throw IllegalStateException("patient_demographics_update_confirmation_failed")

        updated.toDomain()
    }.onFailure {
        if (it is CancellationException) throw it
        SecureLog.error("[Profile] Failed updating patient demographics", it)
    }

    override suspend fun updatePatientArgentineIdentity(
        dni: String,
        gender: String?,
    ): Result<PatientProfileSnapshot> {
        val normalizedDni = RenaperLookupPolicy.normalizeArgentineDniInput(dni)
        return runCatching {
            val userId = authenticatedPatientUserId()
            val validDni = normalizedDni
                ?: throw ArgentinePatientIdentityException(ArgentinePatientIdentityReason.INVALID_DNI)
            val normalizedGender = gender?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
            if (normalizedGender != null && normalizedGender !in setOf("female", "male", "other")) {
                throw ArgentinePatientIdentityException(ArgentinePatientIdentityReason.INVALID_GENDER)
            }

            val current = supabaseClient.postgrest
                .from("patients")
                .select(Columns.ALL) {
                    filter {
                        eq("user_id", userId)
                        eq("active", true)
                    }
                }
                .decodeList<PatientProfileDto>()
                .firstOrNull()
                ?: throw IllegalStateException("patient_profile_not_found")
            val patientId = current.id ?: throw IllegalStateException("patient_profile_not_found")
            if (current.careCountry != "AR") {
                throw ArgentinePatientIdentityException(ArgentinePatientIdentityReason.CARE_COUNTRY_REQUIRED)
            }
            if (current.identityStatus == "verified_renaper") {
                throw ArgentinePatientIdentityException(ArgentinePatientIdentityReason.IDENTITY_LOCKED)
            }

            val currentDni = current.dni?.trim()?.takeIf { it.isNotBlank() }
            val currentGender = current.gender?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
            val dniUnchanged = currentDni == validDni
            val genderUnchanged = normalizedGender == null || currentGender == normalizedGender
            if (dniUnchanged && genderUnchanged) {
                return@runCatching current.toDomain()
            }

            val updated = try {
                supabaseClient.postgrest
                    .from("patients")
                    .update({
                        if (!dniUnchanged) {
                            set("dni", validDni)
                        }
                        if (normalizedGender != null && !genderUnchanged) {
                            set("gender", normalizedGender)
                        }
                    }) {
                        filter {
                            eq("id", patientId)
                            eq("user_id", userId)
                            eq("active", true)
                        }
                        select(Columns.ALL)
                    }
                    .decodeList<PatientProfileDto>()
                    .firstOrNull()
                    ?: throw IllegalStateException("patient_identity_update_confirmation_failed")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                throw classifyArgentinePatientIdentityFailure(e) ?: e
            }

            updated.toDomain()
        }.onFailure { error ->
            if (error is CancellationException) throw error
            val expected = error as? ArgentinePatientIdentityException
                ?: classifyArgentinePatientIdentityFailure(error)
            if (expected != null) {
                SecureLog.breadcrumb(
                    "profile.identity",
                    "[Profile] Argentine patient identity rejected (${expected.reason.code})",
                )
            } else {
                SecureLog.error(
                    "[Profile] Failed updating Argentine patient identity | ${
                        formatSanitizedArgentineIdentityFailure(error, normalizedDni ?: dni)
                    }",
                )
            }
        }
    }

    override suspend fun uploadAvatar(bytes: ByteArray, mimeType: String): Result<String> = runCatching {
        require(bytes.isNotEmpty()) { "La imagen seleccionada está vacía." }
        require(bytes.size <= MAX_AVATAR_SIZE_BYTES) { "La imagen supera el máximo de 2 MB." }

        val normalizedMime = mimeType.trim().lowercase().substringBefore(';').trim().let {
            if (it == "image/jpg") "image/jpeg" else it
        }
        val ext = when (normalizedMime) {
            "image/jpeg" -> "jpg"
            "image/png" -> "png"
            "image/webp" -> "webp"
            else -> throw IllegalArgumentException("Formato no soportado. Usá PNG, JPEG o WebP.")
        }

        val userId = supabaseClient.auth.currentSessionOrNull()?.user?.id
            ?: securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No user ID found")
        val storagePath = "$userId/profile/avatar.$ext"

        withContext(Dispatchers.IO) {
            supabaseClient.storage.from(AVATAR_BUCKET).upload(storagePath, bytes) {
                upsert = true
            }
        }

        val publicUrl = supabaseClient.storage.from(AVATAR_BUCKET).publicUrl(storagePath)
        val versionedUrl = "$publicUrl?v=${System.currentTimeMillis()}"

        supabaseClient.postgrest
            .from("profiles")
            .update({
                set("avatar_url", versionedUrl)
            }) {
                filter { eq("user_id", userId) }
            }

        versionedUrl
    }.onFailure {
        SecureLog.error("[Profile] Failed uploading avatar", it)
    }

    private companion object {
        const val AVATAR_BUCKET = "avatars"
        const val MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024
    }
}

@Serializable
private data class ProfileDto(
    @SerialName("user_id") val id: String,
    val email: String? = null,
    val role: String? = null,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val phone: String? = null,
    @SerialName("sss_validation_status") val sssValidationStatus: String? = null,
    @SerialName("matricula_nacional") val matriculaNacional: String? = null,
) {
    fun toDomain() = User(
        id = id,
        email = email ?: "",
        role = parseRole(role),
        firstName = firstName ?: "",
        lastName = lastName ?: "",
        phone = phone,
        avatarUrl = avatarUrl,
        sssValidationStatus = sssValidationStatus,
        sssMatriculaNacional = matriculaNacional,
    )

    private fun parseRole(raw: String?): UserRole = when (raw?.lowercase()) {
        "patient" -> UserRole.PATIENT
        "doctor" -> UserRole.DOCTOR
        "company" -> UserRole.COMPANY
        "company_admin" -> UserRole.COMPANY_ADMIN
        "organization_admin" -> UserRole.ORGANIZATION_ADMIN
        "admin" -> UserRole.ADMIN
        "platform_admin" -> UserRole.PLATFORM_ADMIN
        else -> UserRole.PATIENT
    }
}

@Serializable
private data class PatientCareCountryDto(
    val id: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
)

@Serializable
private data class PatientIdentityGuardDto(
    val id: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("identity_status") val identityStatus: String? = null,
)

@Serializable
private data class PatientProfileDto(
    val id: String? = null,
    val dni: String? = null,
    val cpf: String? = null,
    @SerialName("birth_date") val birthDate: String? = null,
    val gender: String? = null,
    @SerialName("blood_type") val bloodType: String? = null,
    val heightCm: Double? = null,
    val weightKg: Double? = null,
    @SerialName("emergency_contact") val emergencyContact: JsonObject? = null,
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("identity_status") val identityStatus: String? = null,
    @SerialName("identity_verified_at") val identityVerifiedAt: String? = null,
    @SerialName("puco_coverage_name") val pucoCoverageName: String? = null,
) {
    fun toDomain() = PatientProfileSnapshot(
        dni = dni,
        cpf = cpf,
        birthDate = birthDate,
        gender = gender,
        bloodType = bloodType,
        heightCm = heightCm,
        weightKg = weightKg,
        emergencyContactName = emergencyContact?.stringValue("name"),
        emergencyContactRelationship = emergencyContact?.stringValue("relationship")
            ?: emergencyContact?.stringValue("relation"),
        emergencyContactPhone = emergencyContact?.stringValue("phone"),
        emergencyContactEmail = emergencyContact?.stringValue("email"),
        careCountry = careCountry?.takeIf { it == "AR" || it == "BR" },
        identityStatus = identityStatus?.takeIf { it.isNotBlank() },
        identityVerifiedAt = identityVerifiedAt?.takeIf { it.isNotBlank() },
        pucoCoverageName = pucoCoverageName?.takeIf { it.isNotBlank() },
    )
}

@Serializable
private data class PatientLgpdConsentDto(
    @SerialName("lgpd_consent") val lgpdConsent: Boolean? = null,
    @SerialName("lgpd_consent_date") val lgpdConsentDate: String? = null,
    @SerialName("lgpd_consent_version") val lgpdConsentVersion: String? = null,
)

private fun JsonObject.stringValue(key: String): String? {
    return this[key]
        ?.jsonPrimitive
        ?.contentOrNull
        ?.takeIf { it.isNotBlank() }
}
