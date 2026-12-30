package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.DoctorPublicProfile
import com.autamedica.android.domain.model.DoctorPublicProfileUpdate

interface DoctorPublicProfileRepository {
    suspend fun getPublicProfile(): Result<DoctorPublicProfile>
    suspend fun updatePublicProfile(
        currentProfile: DoctorPublicProfile,
        update: DoctorPublicProfileUpdate,
    ): Result<DoctorPublicProfile>
}
