package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.User

interface ProfileRepository {
    suspend fun getProfile(): Result<User>
    suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?>
    suspend fun getCareCountry(): Result<String?> = Result.success(null)
    suspend fun persistCareCountry(country: String): Result<String> = Result.failure(UnsupportedOperationException("Care country persistence is not implemented"))
    suspend fun switchCareCountry(country: String, expected: String?): Result<String> =
        Result.failure(UnsupportedOperationException("Care country switching is not implemented"))
    suspend fun cancelPendingPaymentDispatches(): Result<Int> =
        Result.failure(UnsupportedOperationException("Pending payment dispatch cancellation is not implemented"))
    suspend fun updateProfile(firstName: String, lastName: String, phone: String?): Result<User>
    suspend fun updatePatientDemographics(
        birthDate: String?,
        gender: String?,
    ): Result<PatientProfileSnapshot> =
        Result.failure(UnsupportedOperationException("Patient demographics update is not implemented"))
    suspend fun updatePatientArgentineIdentity(
        dni: String,
        gender: String?,
    ): Result<PatientProfileSnapshot> =
        Result.failure(UnsupportedOperationException("Patient Argentine identity update is not implemented"))
    suspend fun uploadAvatar(bytes: ByteArray, mimeType: String): Result<String> =
        Result.failure(UnsupportedOperationException("Avatar upload is not implemented"))
    suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String): Result<Unit>
}
