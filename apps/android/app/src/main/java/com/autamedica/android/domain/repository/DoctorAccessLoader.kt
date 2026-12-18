package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.DoctorProfileMissingException
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull

data class DoctorSession(val user: User?, val access: DoctorAccess)

/** Resolve the live session and professional record together, with a bounded retryable outcome. */
suspend fun DoctorRepository.loadDoctorSession(auth: AuthRepository): DoctorSession {
    var user: User? = null
    return try {
        withTimeoutOrNull(15_000L) {
            val current = auth.getCurrentUser()
            user = current
            if (current == null || current.role != UserRole.DOCTOR || current.id.isBlank()) {
                return@withTimeoutOrNull DoctorSession(current, DoctorAccess.error(DoctorAccessError.SESSION))
            }
            val access = getDoctorProfile(current.id).fold(
                onSuccess = { DoctorAccess.resolve(current.id, it) },
                onFailure = { cause ->
                    when (cause) {
                        is CancellationException -> throw cause
                        is DoctorProfileMissingException -> DoctorAccess.missingProfile()
                        else -> DoctorAccess.error(DoctorAccessError.PROFILE)
                    }
                },
            )
            DoctorSession(current, access)
        } ?: DoctorSession(user, DoctorAccess.error(DoctorAccessError.TIMEOUT))
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        DoctorSession(user, DoctorAccess.error(DoctorAccessError.PROFILE))
    }
}
