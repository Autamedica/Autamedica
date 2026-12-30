package com.autamedica.android.data.repository

import android.content.Context
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.domain.model.NotificationPreferences
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.MemorySessionManager
import io.github.jan.supabase.auth.MemoryCodeVerifierCache
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.MockResponse
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Before
import org.junit.Test

class NotificationRepositoryImplTest {
    private lateinit var server: MockWebServer
    private lateinit var repository: NotificationRepositoryImpl
    private val secureValues = mutableMapOf<String, String>()
    private val securePreferences = mockk<SecurePreferences>()
    private val authRepository = mockk<AuthRepository>(relaxed = true)
    private val sessionFlow = MutableStateFlow<User?>(null)
    private val pendingTokenRegistered = CountDownLatch(1)
    private lateinit var supabaseClient: io.github.jan.supabase.SupabaseClient

    @Before
    fun setUp() {
        server = MockWebServer().also { it.start() }
        every { securePreferences.getString(any()) } answers {
            secureValues[invocation.args[0] as String]
        }
        every { securePreferences.putString(any(), any()) } answers {
            val key = invocation.args[0] as String
            val value = invocation.args[1] as String
            secureValues[key] = value
            Unit
        }
        every { securePreferences.remove(any()) } answers {
            val key = invocation.args[0] as String
            secureValues.remove(key)
            if (key == "fcm_token_pending_registration") pendingTokenRegistered.countDown()
            Unit
        }
        every { authRepository.observeSession() } returns sessionFlow

        supabaseClient = createSupabaseClient(
            supabaseUrl = server.url("/").toString(),
            supabaseKey = "test-anon-key",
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
        repository = NotificationRepositoryImpl(
            context = mockk<Context>(relaxed = true),
            supabaseClient = supabaseClient,
            authRepository = authRepository,
            securePreferences = securePreferences,
            ioDispatcher = UnconfinedTestDispatcher(),
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `pending FCM token is registered automatically after authenticated login`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"id":"authenticated-user-id","aud":"authenticated","role":"authenticated","email":"patient@example.test","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}"""),
        )
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"fcm_token":"synthetic-login-fcm-token","device_platform":"android"}]"""),
        )
        secureValues[SecurePreferences.KEY_USER_ID] = "cached-profile-user"
        assertThat(repository.registerFcmToken("synthetic-login-fcm-token").isSuccess).isTrue()
        assertThat(server.requestCount).isEqualTo(0)

        supabaseClient.auth.importAuthToken(
            accessToken = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhdXRoZW50aWNhdGVkLXVzZXItaWQiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwicm9sZSI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDAsImlhdCI6MTcwMDAwMDAwMH0.c3ludGhldGljLXNpZ25hdHVyZQ",
            retrieveUser = true,
            autoRefresh = false,
        )
        val authUserRequest = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(authUserRequest?.path).contains("/auth/v1/user")
        sessionFlow.value = User(
            id = "authenticated-user-id",
            email = "patient@example.test",
            role = UserRole.PATIENT,
        )

        val request = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(request).isNotNull()
        assertThat(request!!.path).contains("/rest/v1/profiles")
        assertThat(request.getHeader("Authorization"))
            .isEqualTo("Bearer eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhdXRoZW50aWNhdGVkLXVzZXItaWQiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwicm9sZSI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDAsImlhdCI6MTcwMDAwMDAwMH0.c3ludGhldGljLXNpZ25hdHVyZQ")
        assertThat(pendingTokenRegistered.await(2, TimeUnit.SECONDS)).isTrue()
        assertThat(secureValues["fcm_token"]).isEqualTo("synthetic-login-fcm-token")
        assertThat(secureValues.containsKey("fcm_token_pending_registration")).isFalse()
    }

    @Test
    fun `new FCM token is held pending without session even when stale user id is cached`() = runTest {
        secureValues[SecurePreferences.KEY_USER_ID] = "stale-user-id"

        val result = repository.registerFcmToken("synthetic-pending-fcm-token")

        assertThat(result.isSuccess).isTrue()
        assertThat(repository.getCachedToken()).isEqualTo("synthetic-pending-fcm-token")
        assertThat(repository.hasActiveFcmToken()).isFalse()
        assertThat(server.requestCount).isEqualTo(0)
    }

    @Test
    fun `authenticated login without pending token fetches and persists active FCM token`() = runTest {
        var nowMs = 1_700_000_000_000L
        var currentToken = "synthetic-fresh-login-token"
        repository.fcmTokenFetcher = { currentToken }
        repository.nowMillisProvider = { nowMs }

        importAuthenticatedSession("doctor@example.test")
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"fcm_token":"synthetic-fresh-login-token","device_platform":"android"}]"""),
        )

        sessionFlow.value = User(
            id = "authenticated-user-id",
            email = "doctor@example.test",
            role = UserRole.DOCTOR,
        )

        val request = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(request).isNotNull()
        assertThat(request!!.path).contains("/rest/v1/profiles")
        assertThat(pendingTokenRegistered.await(2, TimeUnit.SECONDS)).isTrue()
        assertThat(repository.hasActiveFcmToken()).isTrue()

        // Fresh token within refresh window skips redundant network write
        assertThat(repository.refreshFcmToken(force = false).isSuccess).isTrue()
        assertThat(server.requestCount).isEqualTo(2)

        // Rotated token refreshes immediately
        currentToken = "synthetic-rotated-token"
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"fcm_token":"synthetic-rotated-token","device_platform":"android"}]"""),
        )
        assertThat(repository.refreshFcmToken(force = false).isSuccess).isTrue()
        val rotatedReq = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(rotatedReq?.path).contains("/rest/v1/profiles")
        assertThat(secureValues["fcm_token"]).isEqualTo("synthetic-rotated-token")

        // Stale token past refresh interval re-confirms persistence even if unchanged
        nowMs += NotificationRepositoryImpl.FCM_REFRESH_INTERVAL_MS + 1L
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"fcm_token":"synthetic-rotated-token","device_platform":"android"}]"""),
        )
        assertThat(repository.refreshFcmToken(force = false).isSuccess).isTrue()
        val staleReq = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(staleReq?.path).contains("/rest/v1/profiles")
    }

    @Test
    fun `patient notification preferences read defaults and persist updates`() = runTest {
        repository.fcmTokenFetcher = { null }
        importAuthenticatedSession("patient@example.test")

        // Empty row falls back to web-matching defaults (true/true)
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("[]"),
        )
        val initial = repository.getNotificationPreferences(UserRole.PATIENT).getOrThrow()
        assertThat(initial).isEqualTo(NotificationPreferences(emailEnabled = true, pushEnabled = true))
        assertThat(server.takeRequest(2, TimeUnit.SECONDS)?.path)
            .contains("/rest/v1/patient_notification_preferences")

        // Update returns empty (no row yet), then insert persists and confirms
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("[]"),
        )
        server.enqueue(
            MockResponse().setResponseCode(201)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"email_enabled":false,"push_enabled":false}]"""),
        )
        val saved = repository.updateNotificationPreferences(
            role = UserRole.PATIENT,
            emailEnabled = false,
            pushEnabled = false,
        ).getOrThrow()
        assertThat(saved).isEqualTo(NotificationPreferences(emailEnabled = false, pushEnabled = false))
        assertThat(server.takeRequest(2, TimeUnit.SECONDS)?.method).isEqualTo("PATCH")
        assertThat(server.takeRequest(2, TimeUnit.SECONDS)?.method).isEqualTo("POST")
    }

    @Test
    fun `doctor notification preferences read opt-in defaults and update existing row`() = runTest {
        repository.fcmTokenFetcher = { null }
        importAuthenticatedSession("doctor@example.test")

        // Doctor lookup + empty preference row -> opt-in defaults (false/false)
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"id":"doctor-row-1"}]"""),
        )
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("[]"),
        )
        val initial = repository.getNotificationPreferences(UserRole.DOCTOR).getOrThrow()
        assertThat(initial).isEqualTo(NotificationPreferences(emailEnabled = false, pushEnabled = false))
        assertThat(server.takeRequest(2, TimeUnit.SECONDS)?.path).contains("/rest/v1/doctors")
        assertThat(server.takeRequest(2, TimeUnit.SECONDS)?.path)
            .contains("/rest/v1/doctor_dispatch_alert_preferences")

        // Doctor lookup + existing row updated
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"id":"doctor-row-1"}]"""),
        )
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"queue_invite_email_enabled":true,"queue_invite_push_enabled":false}]"""),
        )
        val saved = repository.updateNotificationPreferences(
            role = UserRole.DOCTOR,
            emailEnabled = true,
            pushEnabled = false,
        ).getOrThrow()
        assertThat(saved).isEqualTo(NotificationPreferences(emailEnabled = true, pushEnabled = false))
        assertThat(server.takeRequest(2, TimeUnit.SECONDS)?.path).contains("/rest/v1/doctors")
        val patchReq = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(patchReq?.method).isEqualTo("PATCH")
        assertThat(patchReq?.path).contains("/rest/v1/doctor_dispatch_alert_preferences")
    }

    private suspend fun importAuthenticatedSession(email: String) {
        server.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"id":"authenticated-user-id","aud":"authenticated","role":"authenticated","email":"$email","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}"""),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = TEST_ACCESS_TOKEN,
            retrieveUser = true,
            autoRefresh = false,
        )
        val authUserRequest = server.takeRequest(2, TimeUnit.SECONDS)
        assertThat(authUserRequest?.path).contains("/auth/v1/user")
    }

    private companion object {
        const val TEST_ACCESS_TOKEN =
            "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhdXRoZW50aWNhdGVkLXVzZXItaWQiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwicm9sZSI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDAsImlhdCI6MTcwMDAwMDAwMH0.c3ludGhldGljLXNpZ25hdHVyZQ"
    }
}
