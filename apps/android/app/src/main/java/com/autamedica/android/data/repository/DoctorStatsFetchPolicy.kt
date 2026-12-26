package com.autamedica.android.data.repository

import io.github.jan.supabase.exceptions.RestException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException

internal class DoctorStatsSessionUnavailableException(
    message: String = "doctor_session_changed",
) : IllegalStateException(message)

internal enum class DoctorStatsFailureKind {
    /** Coroutine cancelled (navigation, refresh restart, or logout teardown). */
    CANCELLED,
    /** No active authenticated session or session ended/changed while fetching stats. */
    SESSION_CHANGED,
    /** Authenticated JWT expired (401 / PGRST301) and could not be refreshed. */
    AUTH_EXPIRED,
    /** Unexpected failure while an authenticated doctor session remains active. */
    UNEXPECTED,
}

internal fun isExpiredJwtRestFailure(error: Throwable): Boolean {
    val details = buildString {
        var cursor: Throwable? = error
        var depth = 0
        while (cursor != null && depth < 4) {
            if (cursor is RestException) {
                append(cursor.error).append(' ')
                cursor.description?.let { append(it).append(' ') }
            }
            cursor.message?.let { append(it).append(' ') }
            cursor = cursor.cause
            depth++
        }
    }.lowercase()

    // PostgREST returns 401/403 with SQLSTATE 42501 for table/RLS permission denial.
    // Never misclassify a real 42501 permission denied error as an expired JWT.
    if ("42501" in details || "permission denied" in details) {
        return false
    }

    if (
        "pgrst301" in details ||
        "jwt expired" in details ||
        "invalid jwt" in details ||
        "token is expired" in details
    ) {
        return true
    }

    return error is RestException && error.statusCode == 401
}

internal fun classifyDoctorStatsFailure(
    error: Throwable,
    expectedUserId: String?,
    currentUserId: String?,
): DoctorStatsFailureKind {
    if (error is CancellationException && error !is TimeoutCancellationException) {
        return DoctorStatsFailureKind.CANCELLED
    }
    if (error is DoctorStatsSessionUnavailableException) {
        return DoctorStatsFailureKind.SESSION_CHANGED
    }
    if (expectedUserId.isNullOrBlank() || currentUserId != expectedUserId) {
        return DoctorStatsFailureKind.SESSION_CHANGED
    }
    if (isExpiredJwtRestFailure(error)) {
        return DoctorStatsFailureKind.AUTH_EXPIRED
    }
    return DoctorStatsFailureKind.UNEXPECTED
}
