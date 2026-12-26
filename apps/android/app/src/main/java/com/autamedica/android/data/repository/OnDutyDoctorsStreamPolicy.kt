package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.UserRole
import io.github.jan.supabase.exceptions.RestException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.serialization.SerializationException
import java.io.IOException
import java.util.Locale

internal const val ON_DUTY_POLL_BASE_INTERVAL_MS = 2_000L
internal const val ON_DUTY_POLL_MAX_BACKOFF_MS = 30_000L

private val TRANSIENT_HTTP_STATUS_CODES = setOf(408, 429, 500, 502, 503, 504)
private val TRANSIENT_EXCEPTION_SIMPLE_NAMES = setOf(
    "HttpRequestTimeoutException",
    "HttpRequestException",
    "ConnectTimeoutException",
    "SocketTimeoutException",
    "UnresolvedAddressException",
    "ClosedChannelException",
    "ClosedReceiveChannelException",
)
private val TRANSIENT_NETWORK_MESSAGE_MARKERS = listOf(
    "unable to resolve host",
    "failed to connect",
    "connection reset",
    "software caused connection abort",
    "broken pipe",
    "network is unreachable",
    "request timeout",
    "timed out",
    "unexpected end of stream",
)
private val AUTH_EXPIRED_MARKERS = listOf(
    "jwt expired",
    "pgrst301",
    "invalid jwt",
    "token is expired",
    "missing sub claim",
)

internal enum class OnDutyDoctorsFetchFailureKind {
    /** Coroutine was cancelled (navigation, logout, ViewModel clear, or collectLatest restart). */
    CANCELLED,

    /** Authenticated session ended or changed while the RPC was in flight. */
    SESSION_CHANGED,

    /** Access token expired or rejected with HTTP 401 / PGRST301 / JWT expired. */
    AUTH_EXPIRED,

    /** Transient transport, timeout, or upstream gateway error; retry with backoff. */
    TRANSIENT,

    /** Unexpected backend, RLS/permission (403/42501), or schema/serialization failure. */
    UNEXPECTED,
}

/**
 * Only roles that can satisfy `public.doctor_duty_status` SELECT RLS (`doctors.user_id = auth.uid()`)
 * should subscribe to `postgres_changes` on `doctor_duty_status`. Patients and non-clinician roles
 * observe on-duty doctors strictly through the authorized `SECURITY DEFINER` RPC
 * `public.get_active_on_duty_doctors()`.
 */
internal fun shouldSubscribeDoctorDutyRealtime(role: UserRole): Boolean =
    role == UserRole.DOCTOR ||
        role == UserRole.ORGANIZATION_ADMIN ||
        role == UserRole.ADMIN ||
        role == UserRole.PLATFORM_ADMIN

internal fun nextOnDutyDoctorsPollDelayMs(consecutiveFailures: Int): Long {
    if (consecutiveFailures <= 0) return ON_DUTY_POLL_BASE_INTERVAL_MS
    val shift = consecutiveFailures.coerceAtMost(4)
    return (ON_DUTY_POLL_BASE_INTERVAL_MS * (1L shl shift))
        .coerceAtMost(ON_DUTY_POLL_MAX_BACKOFF_MS)
}

internal fun classifyOnDutyDoctorsFetchFailure(
    error: Throwable,
    sessionStillValid: Boolean,
): OnDutyDoctorsFetchFailureKind {
    if (error is CancellationException && error !is TimeoutCancellationException) {
        return OnDutyDoctorsFetchFailureKind.CANCELLED
    }
    if (!sessionStillValid) {
        return OnDutyDoctorsFetchFailureKind.SESSION_CHANGED
    }

    val chain = throwableCauseChain(error)

    val restException = chain.firstNotNullOfOrNull { it as? RestException }
    if (restException != null) {
        val restText = listOfNotNull(
            restException.error,
            restException.description,
            restException.message,
        ).joinToString(" ").lowercase(Locale.ROOT)
        if (restException.statusCode == 401 || AUTH_EXPIRED_MARKERS.any { it in restText }) {
            return OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED
        }
        if (restException.statusCode in TRANSIENT_HTTP_STATUS_CODES) {
            return OnDutyDoctorsFetchFailureKind.TRANSIENT
        }
        // Keep 400/403/404 and RLS/SQL errors classified as UNEXPECTED so real regressions reach Sentry.
        return OnDutyDoctorsFetchFailureKind.UNEXPECTED
    }

    if (chain.any { it is SerializationException }) {
        return OnDutyDoctorsFetchFailureKind.UNEXPECTED
    }

    val combinedMessage = chain
        .mapNotNull { it.message }
        .joinToString(" ")
        .lowercase(Locale.ROOT)
    if (AUTH_EXPIRED_MARKERS.any { it in combinedMessage }) {
        return OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED
    }

    if (chain.any { cause ->
            cause is TimeoutCancellationException ||
                cause is IOException ||
                cause::class.simpleName in TRANSIENT_EXCEPTION_SIMPLE_NAMES
        }
    ) {
        return OnDutyDoctorsFetchFailureKind.TRANSIENT
    }

    if (TRANSIENT_NETWORK_MESSAGE_MARKERS.any { it in combinedMessage }) {
        return OnDutyDoctorsFetchFailureKind.TRANSIENT
    }

    return OnDutyDoctorsFetchFailureKind.UNEXPECTED
}

internal fun unexpectedOnDutyDoctorsFailureSignature(error: Throwable): String {
    val rest = throwableCauseChain(error).firstNotNullOfOrNull { it as? RestException }
    return if (rest != null) {
        "RestException:${rest.statusCode}:${rest.error.take(64)}"
    } else {
        "${error::class.simpleName ?: "Throwable"}:${error.message.orEmpty().take(64)}"
    }
}

private fun throwableCauseChain(root: Throwable, maxDepth: Int = 8): List<Throwable> {
    val result = ArrayList<Throwable>(4)
    var current: Throwable? = root
    var depth = 0
    while (current != null && depth < maxDepth && current !in result) {
        result.add(current)
        current = current.cause
        depth += 1
    }
    return result
}
