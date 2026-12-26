package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.UserRole
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.exceptions.RestException
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.SerializationException
import org.junit.Test
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

class OnDutyDoctorsStreamPolicyTest {

    private fun mockRestException(
        statusCode: Int,
        error: String,
        description: String? = null,
        message: String? = error,
    ): RestException {
        val ex = mockk<RestException>(relaxed = true)
        every { ex.statusCode } returns statusCode
        every { ex.error } returns error
        every { ex.description } returns description
        every { ex.message } returns message
        every { ex.cause } returns null
        return ex
    }

    @Test
    fun `shouldSubscribeDoctorDutyRealtime restricts table realtime to clinician and admin roles`() {
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.DOCTOR)).isTrue()
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.ORGANIZATION_ADMIN)).isTrue()
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.ADMIN)).isTrue()
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.PLATFORM_ADMIN)).isTrue()

        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.PATIENT)).isFalse()
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.PHARMACIST)).isFalse()
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.COMPANY)).isFalse()
        assertThat(shouldSubscribeDoctorDutyRealtime(UserRole.COMPANY_ADMIN)).isFalse()
    }

    @Test
    fun `coroutine CancellationException is classified as CANCELLED regardless of session state`() {
        val cancelled = CancellationException("Screen closed")

        assertThat(classifyOnDutyDoctorsFetchFailure(cancelled, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.CANCELLED)
        assertThat(classifyOnDutyDoctorsFetchFailure(cancelled, sessionStillValid = false))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.CANCELLED)
    }

    @Test
    fun `TimeoutCancellationException is classified as TRANSIENT instead of CANCELLED`() {
        val timeout = runBlocking {
            runCatching {
                withTimeout(1L) { awaitCancellation() }
            }.exceptionOrNull()!!
        }

        assertThat(classifyOnDutyDoctorsFetchFailure(timeout, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.TRANSIENT)
    }

    @Test
    fun `failures after session invalidation are classified as SESSION_CHANGED`() {
        val error = mockRestException(statusCode = 403, error = "permission_denied")

        assertThat(classifyOnDutyDoctorsFetchFailure(error, sessionStillValid = false))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.SESSION_CHANGED)
    }

    @Test
    fun `HTTP 401 and JWT expired errors are classified as AUTH_EXPIRED`() {
        val http401 = mockRestException(statusCode = 401, error = "Unauthorized")
        val jwtExpired = mockRestException(
            statusCode = 400,
            error = "PGRST301",
            description = "JWT expired",
        )

        assertThat(classifyOnDutyDoctorsFetchFailure(http401, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED)
        assertThat(classifyOnDutyDoctorsFetchFailure(jwtExpired, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED)
    }

    @Test
    fun `network IO exceptions and transient gateway HTTP codes are classified as TRANSIENT`() {
        val networkErrors = listOf(
            UnknownHostException("Unable to resolve host"),
            SocketTimeoutException("timeout"),
            IllegalStateException("transport wrapper", IOException("Connection reset by peer")),
            mockRestException(statusCode = 408, error = "Request Timeout"),
            mockRestException(statusCode = 429, error = "Too Many Requests"),
            mockRestException(statusCode = 502, error = "Bad Gateway"),
            mockRestException(statusCode = 503, error = "Service Unavailable"),
            mockRestException(statusCode = 504, error = "Gateway Timeout"),
        )

        networkErrors.forEach { error ->
            assertThat(classifyOnDutyDoctorsFetchFailure(error, sessionStillValid = true))
                .isEqualTo(OnDutyDoctorsFetchFailureKind.TRANSIENT)
        }
    }

    @Test
    fun `HTTP 403 RLS errors and serialization mismatches stay UNEXPECTED so Sentry still sees them`() {
        val rlsDenied = mockRestException(
            statusCode = 403,
            error = "42501",
            description = "permission denied for function get_active_on_duty_doctors",
        )
        val badRequest = mockRestException(
            statusCode = 400,
            error = "42703",
            description = "column does not exist",
        )
        val schemaMismatch = SerializationException("Field 'id' is required")

        assertThat(classifyOnDutyDoctorsFetchFailure(rlsDenied, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.UNEXPECTED)
        assertThat(classifyOnDutyDoctorsFetchFailure(badRequest, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.UNEXPECTED)
        assertThat(classifyOnDutyDoctorsFetchFailure(schemaMismatch, sessionStillValid = true))
            .isEqualTo(OnDutyDoctorsFetchFailureKind.UNEXPECTED)
    }

    @Test
    fun `exponential poll backoff starts at 2s and caps at 30s`() {
        assertThat(nextOnDutyDoctorsPollDelayMs(0)).isEqualTo(2_000L)
        assertThat(nextOnDutyDoctorsPollDelayMs(1)).isEqualTo(4_000L)
        assertThat(nextOnDutyDoctorsPollDelayMs(2)).isEqualTo(8_000L)
        assertThat(nextOnDutyDoctorsPollDelayMs(3)).isEqualTo(16_000L)
        assertThat(nextOnDutyDoctorsPollDelayMs(4)).isEqualTo(30_000L)
        assertThat(nextOnDutyDoctorsPollDelayMs(9)).isEqualTo(30_000L)
    }

    @Test
    fun `unexpectedOnDutyDoctorsFailureSignature deduplicates identical backend errors`() {
        val first = mockRestException(statusCode = 403, error = "42501")
        val second = mockRestException(statusCode = 403, error = "42501")
        val different = mockRestException(statusCode = 404, error = "PGRST202")

        assertThat(unexpectedOnDutyDoctorsFailureSignature(first))
            .isEqualTo(unexpectedOnDutyDoctorsFailureSignature(second))
        assertThat(unexpectedOnDutyDoctorsFailureSignature(first))
            .isNotEqualTo(unexpectedOnDutyDoctorsFailureSignature(different))
    }
}
