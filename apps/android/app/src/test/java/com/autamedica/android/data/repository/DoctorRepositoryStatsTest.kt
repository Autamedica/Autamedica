package com.autamedica.android.data.repository

import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.MemoryCodeVerifierCache
import io.github.jan.supabase.auth.MemorySessionManager
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Before
import org.junit.Test
import timber.log.Timber
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class DoctorRepositoryStatsTest {

    private lateinit var mockWebServer: MockWebServer
    private lateinit var supabaseClient: SupabaseClient
    private lateinit var repository: DoctorRepositoryImpl
    private val recordedErrors = CopyOnWriteArrayList<String>()
    private val recordedTree = object : Timber.Tree() {
        override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
            if (priority >= 6) {
                recordedErrors.add(message)
            }
        }
    }

    @Before
    fun setUp() {
        recordedErrors.clear()
        Timber.plant(recordedTree)

        mockWebServer = MockWebServer()
        mockWebServer.start()

        supabaseClient = createSupabaseClient(
            supabaseUrl = mockWebServer.url("/").toString(),
            supabaseKey = TEST_ANON_KEY,
        ) {
            install(Auth) {
                sessionManager = MemorySessionManager()
                codeVerifierCache = MemoryCodeVerifierCache()
                autoLoadFromStorage = false
                autoSaveToStorage = false
                alwaysAutoRefresh = false
                enableLifecycleCallbacks = false
            }
            install(Postgrest)
        }

        repository = DoctorRepositoryImpl(supabaseClient)
    }

    @After
    fun tearDown() {
        Timber.uproot(recordedTree)
        mockWebServer.shutdown()
    }

    private fun syntheticJwt(userId: String, tag: String = "v1"): String {
        val encoder = Base64.getUrlEncoder().withoutPadding()
        val header = encoder.encodeToString("""{"alg":"none","typ":"JWT"}""".toByteArray())
        val payload = encoder.encodeToString(
            """{"sub":"$userId","aud":"authenticated","role":"authenticated","jti":"$tag","exp":4102444800,"iat":1700000000}"""
                .toByteArray(),
        )
        return "$header.$payload.synthetic-signature-$tag"
    }

    private fun syntheticUserJson(userId: String): String =
        """{"id":"$userId","aud":"authenticated","role":"authenticated","email":"doctor@example.invalid","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}"""

    private fun syntheticTokenJson(userId: String, accessToken: String, refreshToken: String): String =
        """{"access_token":"$accessToken","refresh_token":"$refreshToken","expires_in":3600,"token_type":"bearer","user":${syntheticUserJson(userId)}}"""

    private fun todayNoonIso(): String {
        val zone = ZoneId.systemDefault()
        return LocalDate.now(zone).atTime(12, 0).atZone(zone).toOffsetDateTime()
            .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
    }

    private fun jsonResponse(code: Int, body: String): MockResponse =
        MockResponse()
            .setResponseCode(code)
            .setHeader("Content-Type", "application/json")
            .setBody(body)

    @Test
    fun `unauthenticated getDoctorStats skips all PostgREST queries without anon call or Sentry error`() = runTest {
        val result = repository.getDoctorStats("doctor-synthetic-1")

        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()).isInstanceOf(DoctorStatsSessionUnavailableException::class.java)
        assertThat(mockWebServer.requestCount).isEqualTo(0)
        assertThat(recordedErrors).isEmpty()
    }

    @Test
    fun `authenticated getDoctorStats sends doctor Bearer token to pharmacy_dispatch_requests and counts completed dispatch`() = runTest {
        val userId = "doctor-user-synthetic-1"
        val doctorId = "doctor-synthetic-1"
        val jwt = syntheticJwt(userId, "initial")
        val noonIso = todayNoonIso()
        val capturedRequests = CopyOnWriteArrayList<RecordedRequest>()

        mockWebServer.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                capturedRequests.add(request)
                val path = request.path.orEmpty()
                return when {
                    path.contains("/auth/v1/user") -> jsonResponse(200, syntheticUserJson(userId))
                    path.contains("/rest/v1/appointments") && path.contains("start_time") ->
                        jsonResponse(200, """[{"id":"appt-1","status":"completed","start_time":"$noonIso"}]""")
                    path.contains("/rest/v1/pharmacy_dispatch_requests") ->
                        jsonResponse(200, """[{"id":"disp-1","call_ended_at":"$noonIso"}]""")
                    path.contains("/rest/v1/doctor_patient") ->
                        jsonResponse(200, """[{"patient_id":"pat-1"}]""")
                    path.contains("/rest/v1/patient_care_team") ->
                        jsonResponse(200, """[]""")
                    path.contains("/rest/v1/appointments") ->
                        jsonResponse(200, """[{"patient_id":"pat-1"},{"patient_id":"pat-2"}]""")
                    else -> jsonResponse(404, """{"message":"unexpected path: $path"}""")
                }
            }
        }

        supabaseClient.auth.importAuthToken(
            accessToken = jwt,
            retrieveUser = true,
            autoRefresh = false,
        )

        val result = repository.getDoctorStats(doctorId)

        assertThat(result.isSuccess).isTrue()
        val stats = result.getOrThrow()
        assertThat(stats.todayAppointments).isEqualTo(1)
        assertThat(stats.completedToday).isEqualTo(2)
        assertThat(stats.totalPatients).isEqualTo(2)
        assertThat(recordedErrors).isEmpty()

        val dispatchRequests = capturedRequests.filter { it.path.orEmpty().contains("/rest/v1/pharmacy_dispatch_requests") }
        assertThat(dispatchRequests).hasSize(1)
        assertThat(dispatchRequests.first().getHeader("Authorization")).isEqualTo("Bearer $jwt")
        assertThat(capturedRequests.none { it.getHeader("Authorization") == "Bearer $TEST_ANON_KEY" }).isTrue()
    }

    @Test
    fun `mid-flight logout between appointments and dispatch never queries pharmacy_dispatch_requests as anon`() = runTest {
        val userId = "doctor-user-synthetic-2"
        val doctorId = "doctor-synthetic-2"
        val jwt = syntheticJwt(userId, "before-logout")
        val appointmentsEntered = CompletableDeferred<Unit>()
        val logoutCompleted = CountDownLatch(1)
        val capturedRequests = CopyOnWriteArrayList<RecordedRequest>()

        mockWebServer.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                capturedRequests.add(request)
                val path = request.path.orEmpty()
                return when {
                    path.contains("/auth/v1/user") -> jsonResponse(200, syntheticUserJson(userId))
                    path.contains("/auth/v1/logout") -> MockResponse().setResponseCode(204)
                    path.contains("/rest/v1/appointments") -> {
                        appointmentsEntered.complete(Unit)
                        logoutCompleted.await(5, TimeUnit.SECONDS)
                        jsonResponse(200, """[]""")
                    }
                    path.contains("/rest/v1/pharmacy_dispatch_requests") ->
                        jsonResponse(
                            401,
                            """{"code":"42501","details":null,"hint":null,"message":"permission denied for table pharmacy_dispatch_requests"}""",
                        )
                    else -> jsonResponse(200, """[]""")
                }
            }
        }

        supabaseClient.auth.importAuthToken(
            accessToken = jwt,
            retrieveUser = true,
            autoRefresh = false,
        )

        val statsDeferred = async { repository.getDoctorStats(doctorId) }
        appointmentsEntered.await()

        try {
            supabaseClient.auth.signOut()
        } finally {
            logoutCompleted.countDown()
        }

        val result = statsDeferred.await()

        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()).isInstanceOf(DoctorStatsSessionUnavailableException::class.java)
        assertThat(capturedRequests.none { it.path.orEmpty().contains("/rest/v1/pharmacy_dispatch_requests") }).isTrue()
        assertThat(recordedErrors).isEmpty()
    }

    @Test
    fun `expired JWT on pharmacy_dispatch_requests refreshes session once and retries authenticated`() = runTest {
        val userId = "doctor-user-synthetic-3"
        val doctorId = "doctor-synthetic-3"
        val staleJwt = syntheticJwt(userId, "stale")
        val freshJwt = syntheticJwt(userId, "fresh")
        val noonIso = todayNoonIso()
        val dispatchAttempts = AtomicInteger(0)
        val refreshAttempts = AtomicInteger(0)
        val capturedRequests = CopyOnWriteArrayList<RecordedRequest>()

        mockWebServer.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                capturedRequests.add(request)
                val path = request.path.orEmpty()
                return when {
                    path.contains("/auth/v1/token") && path.contains("grant_type=password") ->
                        jsonResponse(200, syntheticTokenJson(userId, staleJwt, "rt-synthetic-1"))
                    path.contains("/auth/v1/token") && path.contains("grant_type=refresh_token") -> {
                        refreshAttempts.incrementAndGet()
                        jsonResponse(200, syntheticTokenJson(userId, freshJwt, "rt-synthetic-2"))
                    }
                    path.contains("/rest/v1/appointments") ->
                        jsonResponse(200, """[]""")
                    path.contains("/rest/v1/pharmacy_dispatch_requests") -> {
                        val attempt = dispatchAttempts.incrementAndGet()
                        if (attempt == 1) {
                            jsonResponse(401, """{"code":"PGRST301","message":"JWT expired"}""")
                        } else {
                            jsonResponse(200, """[{"id":"disp-refreshed","call_ended_at":"$noonIso"}]""")
                        }
                    }
                    path.contains("/rest/v1/doctor_patient") || path.contains("/rest/v1/patient_care_team") ->
                        jsonResponse(200, """[]""")
                    else -> jsonResponse(404, """{"message":"unexpected path: $path"}""")
                }
            }
        }

        supabaseClient.auth.signInWith(Email) {
            email = "doctor@example.invalid"
            password = "synthetic-password-only"
        }

        val result = repository.getDoctorStats(doctorId)

        assertThat(result.isSuccess).isTrue()
        assertThat(result.getOrThrow().completedToday).isEqualTo(1)
        assertThat(refreshAttempts.get()).isEqualTo(1)
        assertThat(dispatchAttempts.get()).isEqualTo(2)
        assertThat(recordedErrors).isEmpty()

        val dispatchAuthHeaders = capturedRequests
            .filter { it.path.orEmpty().contains("/rest/v1/pharmacy_dispatch_requests") }
            .map { it.getHeader("Authorization") }
        assertThat(dispatchAuthHeaders).containsExactly("Bearer $staleJwt", "Bearer $freshJwt").inOrder()
    }

    @Test
    fun `authenticated 42501 permission denied on pharmacy_dispatch_requests is NOT swallowed and reports to Sentry`() = runTest {
        val userId = "doctor-user-synthetic-4"
        val doctorId = "doctor-synthetic-4"
        val jwt = syntheticJwt(userId, "active-42501")
        val refreshAttempts = AtomicInteger(0)

        mockWebServer.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path.orEmpty()
                return when {
                    path.contains("/auth/v1/token") && path.contains("grant_type=password") ->
                        jsonResponse(200, syntheticTokenJson(userId, jwt, "rt-synthetic-4"))
                    path.contains("/auth/v1/token") && path.contains("grant_type=refresh_token") -> {
                        refreshAttempts.incrementAndGet()
                        jsonResponse(200, syntheticTokenJson(userId, jwt, "rt-synthetic-4b"))
                    }
                    path.contains("/rest/v1/appointments") ->
                        jsonResponse(200, """[]""")
                    path.contains("/rest/v1/pharmacy_dispatch_requests") ->
                        jsonResponse(
                            401,
                            """{"code":"42501","details":null,"hint":null,"message":"permission denied for table pharmacy_dispatch_requests"}""",
                        )
                    else -> jsonResponse(200, """[]""")
                }
            }
        }

        supabaseClient.auth.signInWith(Email) {
            email = "doctor@example.invalid"
            password = "synthetic-password-only"
        }

        val result = repository.getDoctorStats(doctorId)

        assertThat(result.isFailure).isTrue()
        assertThat(refreshAttempts.get()).isEqualTo(0)
        assertThat(recordedErrors).hasSize(1)
        assertThat(recordedErrors.first()).contains("[DoctorRepo] Failed fetching doctor stats")
        assertThat(recordedErrors.first()).contains("permission denied for table pharmacy_dispatch_requests")
    }

    @Test
    fun `failure classifier distinguishes cancellation, session loss, expired JWT, and real 42501`() {
        assertThat(
            classifyDoctorStatsFailure(
                error = CancellationException("navigated away"),
                expectedUserId = "doc-1",
                currentUserId = "doc-1",
            ),
        ).isEqualTo(DoctorStatsFailureKind.CANCELLED)

        assertThat(
            classifyDoctorStatsFailure(
                error = IllegalStateException("permission denied for table pharmacy_dispatch_requests"),
                expectedUserId = "doc-1",
                currentUserId = null,
            ),
        ).isEqualTo(DoctorStatsFailureKind.SESSION_CHANGED)

        assertThat(
            classifyDoctorStatsFailure(
                error = IllegalStateException("PGRST301: JWT expired"),
                expectedUserId = "doc-1",
                currentUserId = "doc-1",
            ),
        ).isEqualTo(DoctorStatsFailureKind.AUTH_EXPIRED)

        assertThat(
            classifyDoctorStatsFailure(
                error = IllegalStateException("42501 permission denied for table pharmacy_dispatch_requests"),
                expectedUserId = "doc-1",
                currentUserId = "doc-1",
            ),
        ).isEqualTo(DoctorStatsFailureKind.UNEXPECTED)
    }

    companion object {
        private const val TEST_ANON_KEY = "test-anon-key"
    }
}
