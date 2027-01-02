package com.autamedica.android.data.repository

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.domain.model.DoctorDutyStatus
import com.autamedica.android.domain.model.LiveAttendanceState
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.MemorySessionManager
import io.github.jan.supabase.auth.MemoryCodeVerifierCache
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.Postgrest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import io.mockk.every
import io.mockk.mockk
import org.junit.After
import org.junit.Before
import org.junit.Test
import timber.log.Timber
import java.util.Collections
import java.util.concurrent.TimeUnit
import java.util.Base64

private class FakeAuthRepository(initialUser: User? = null) : AuthRepository {
    private val _session = MutableStateFlow(initialUser)
    var currentUser: User?
        get() = _session.value
        set(value) {
            _session.value = value
        }

    override fun observeSession(): Flow<User?> = _session
    override suspend fun login(email: String, password: String, selectedRole: UserRole?): Result<User> =
        Result.failure(Exception("No user"))
    override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?): Result<User> =
        Result.failure(Exception("No user"))
    override suspend fun register(email: String, password: String, selectedRole: UserRole): Result<UserRegistrationResult> =
        Result.failure(Exception("No user"))
    override suspend fun logout() {}
    override suspend fun getCurrentUser(): User? = currentUser
}

@OptIn(ExperimentalCoroutinesApi::class)
class PharmacyDispatchRepositoryImplTest {

    private lateinit var mockWebServer: MockWebServer
    private lateinit var supabaseClient: SupabaseClient
    private lateinit var repository: PharmacyDispatchRepositoryImpl
    private lateinit var fakeAuthRepository: FakeAuthRepository
    private val testDispatcher = UnconfinedTestDispatcher()
    private val secureValues = mutableMapOf<String, String>()
    private val securePrefs = mockk<SecurePreferences>()

    @Before
    fun setUp() {
        secureValues.clear()
        every { securePrefs.getString(any()) } answers { secureValues[firstArg<String>()] }
        every { securePrefs.putString(any(), any()) } answers {
            secureValues[firstArg<String>()] = secondArg<String>()
            Unit
        }
        every { securePrefs.remove(any()) } answers {
            secureValues.remove(firstArg<String>())
            Unit
        }
        mockWebServer = MockWebServer()
        mockWebServer.start()

        supabaseClient = createSupabaseClient(
            supabaseUrl = mockWebServer.url("/").toString(),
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

        fakeAuthRepository = FakeAuthRepository()
        repository = PharmacyDispatchRepositoryImpl(
            supabaseClient = supabaseClient,
            authRepository = fakeAuthRepository,
            ioDispatcher = testDispatcher,
            httpClient = OkHttpClient(),
            json = Json { ignoreUnknownKeys = true },
            securePreferences = securePrefs,
        )
        repository.guestApiOrigin = mockWebServer.url("/").toString().trimEnd('/')
    }

    @After
    fun tearDown() {
        mockWebServer.shutdown()
    }

    private fun syntheticAuthenticatedJwt(userId: String): String {
        val encoder = Base64.getUrlEncoder().withoutPadding()
        val header = encoder.encodeToString("""{"alg":"none","typ":"JWT"}""".toByteArray())
        val payload = encoder.encodeToString(
            """{"sub":"$userId","aud":"authenticated","role":"authenticated","exp":4102444800,"iat":1700000000}"""
                .toByteArray(),
        )
        return "$header.$payload.synthetic-signature"
    }

    private suspend fun authenticateDoctor(userId: String) {
        val email = "doctor@example.invalid"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"id":"$userId","aud":"authenticated","role":"authenticated","email":"$email","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}""",
                ),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = syntheticAuthenticatedJwt(userId),
            retrieveUser = true,
            autoRefresh = false,
        )
        val authRequest = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(authRequest?.path).contains("/auth/v1/user")
        fakeAuthRepository.currentUser = User(
            id = userId,
            email = email,
            role = UserRole.DOCTOR,
        )
    }

    private suspend fun createSyntheticGuestRequest(): String {
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{
                      "success": true,
                      "data": {
                        "request": {
                          "id": "11111111-1111-4111-8111-111111111111",
                          "patient_dni": "00000000",
                          "patient_phone": "000000000",
                          "patient_name": "Synthetic Example",
                          "tier_requested": "general",
                          "status": "searching",
                          "cloudflare_room_id": "synthetic-room-cancel",
                          "created_at": "2026-11-04T00:00:00Z"
                        },
                        "accessToken": "synthetic-signed-cancel-token",
                        "recoveryToken": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
                      }
                    }""".trimIndent()
                )
        )
        val result = repository.createPatientDispatchRequest(
            patientDni = "00000000",
            patientPhone = "000000000",
            patientName = "Synthetic Example",
            tierRequested = "general",
            symptomSummary = null,
            patientCpf = null,
            careCountry = "AR",
        )
        val id = result.getOrThrow().id
        assertThat(mockWebServer.takeRequest().path).isEqualTo("/api/pharmacy/dispatch/request")
        return id
    }


    @Test
    fun `guest SFU token is returned only for the matching stored room`() = runTest {
        val requestId = createSyntheticGuestRequest()
        assertThat(repository.getGuestAccessTokenForRoom("synthetic-room-cancel"))
            .isEqualTo("synthetic-signed-cancel-token")
        val requestsBeforeMismatch = mockWebServer.requestCount
        assertThat(repository.getGuestAccessTokenForRoom("different-room")).isNull()
        assertThat(mockWebServer.requestCount).isEqualTo(requestsBeforeMismatch)
        assertThat(requestId).isEqualTo("11111111-1111-4111-8111-111111111111")
    }

    @Test
    fun `Brazilian QR payment requires signed scope and does not trust pending checkout as approved`() = runTest {
        val requestId = "12345678-1234-4234-8234-123456789012"
        val partnerId = "22222222-2222-4222-8222-222222222222"
        val recovery = "a".repeat(64)
        val created = """
            {"success":true,"data":{
              "request":{"id":"$requestId","care_country":"BR",
                "referral_partner_id":"$partnerId",
                "patient_cpf":"12345678909","patient_phone":"+5551987654321",
                "patient_name":"Synthetic Patient","tier_requested":"general",
                "status":"searching","cloudflare_room_id":"cf-room-br-qr",
                "created_at":"2026-11-05T12:00:00Z"},
              "accessToken":"signed-intake-token","recoveryToken":"$recovery"
            }}
        """.trimIndent()
        mockWebServer.enqueue(MockResponse().setResponseCode(200)
            .setHeader("Content-Type","application/json").setBody(created))
        val intake = repository.createPatientDispatchRequest(
            patientDni="12345678909",patientPhone="+5551987654321",
            patientName="Synthetic Patient",tierRequested="general",
            symptomSummary="Consulta geral",patientCpf="12345678909",
            careCountry="BR",referralCode="JORDAN",acceptedTeleconsultation=true,
        ).getOrThrow()
        assertThat(intake.referralPartnerId).isEqualTo(partnerId)
        val request = mockWebServer.takeRequest()
        assertThat(request.path).isEqualTo("/api/pharmacy/dispatch/request")
        assertThat(request.body.readUtf8()).contains("\"referralCode\":\"JORDAN\"")

        mockWebServer.enqueue(MockResponse().setResponseCode(200)
            .setHeader("Content-Type","application/json")
            .setBody("""{"success":true,"data":{"status":"pending","checkoutUrl":"https://www.mercadopago.com.br/checkout/"}}"""))
        val checkout = repository.startDispatchCheckout(requestId).getOrThrow()
        assertThat(checkout.status).isEqualTo("pending")
        assertThat(checkout.checkoutUrl).startsWith("https://")
        val post = mockWebServer.takeRequest()
        assertThat(post.path).isEqualTo("/api/pharmacy/dispatch/payment/create")
        assertThat(post.body.readUtf8()).contains("signed-intake-token")
        assertThat(post.getHeader("Authorization")).isNull()

        mockWebServer.enqueue(MockResponse().setResponseCode(200)
            .setHeader("Content-Type","application/json")
            .setBody("""{"success":true,"data":{"status":"pending","amountCents":7900,"currency":"BRL"}}"""))
        val status = repository.getDispatchPaymentStatus(requestId).getOrThrow()
        assertThat(status.status).isEqualTo("pending")
        assertThat(status.fundedByCredit).isFalse()
        assertThat(mockWebServer.takeRequest().path).isEqualTo("/api/pharmacy/dispatch/payment/status")
        // No redundant /resume HTTP roundtrip or recovery database write during polling.
        assertThat(mockWebServer.requestCount).isEqualTo(3)
    }

    @Test
    fun `authenticated recovery includes cancelled requests and recognizes patient wallet funding`() = runTest {
        authenticatePatient("owner")
        mockWebServer.enqueue(
            MockResponse().setHeader("Content-Type", "application/json").setBody(
                """[{
                    "id":"terminal","status":"cancelled","care_country":"AR",
                    "payment_funding_source":"patient_wallet","fundedByCredit":false,
                    "currency":"ARS","price_minor":3800000,"patient_phone":"",
                    "cloudflare_room_id":"","created_at":"2027-01-01T00:00:00Z"
                }]""",
            ),
        )
        val restored = repository.getActivePatientDispatchRequest().getOrThrow()
        assertThat(mockWebServer.takeRequest().requestUrl?.queryParameter("status")).contains("cancelled")
        assertThat(restored?.status).isEqualTo("cancelled")
        assertThat(restored?.fundedByCredit).isTrue()
        assertThat(restored?.paymentFundingSource).isEqualTo("patient_wallet")
    }

    @Test
    fun `anonymous queue can be restored after process death without exposing long lived JWT`() = runTest {
        val requestId = "01234567-89ab-4cde-8f01-23456789abcd"
        val recoveryToken = "a".repeat(64)
        secureValues["pharmacy_guest_queue_recovery_v1"] = "$requestId:$recoveryToken"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{
                      "success": true,
                      "data": {
                        "request": {
                          "id": "$requestId",
                          "patient_dni": "00000000",
                          "patient_phone": "000000000",
                          "patient_name": "Synthetic Guest",
                          "tier_requested": "general",
                          "status": "searching",
                          "care_country": "AR",
                          "cloudflare_room_id": "guest-room-1",
                          "created_at": "2026-11-05T00:00:00Z"
                        },
                        "accessToken": "renewed-two-hour-test-token"
                      }
                    }""".trimIndent(),
                ),
        )
        val restored = repository.getActivePatientDispatchRequest().getOrThrow()
        assertThat(restored?.id).isEqualTo(requestId)
        assertThat(restored?.status).isEqualTo("searching")
        assertThat(restored?.careCountry).isEqualTo("AR")
        val posted = mockWebServer.takeRequest()
        assertThat(posted.method).isEqualTo("POST")
        assertThat(posted.path).isEqualTo("/api/pharmacy/dispatch/resume")
        assertThat(posted.body.readUtf8()).contains(recoveryToken)
    }

    @Test
    fun `doctor refusal without an authenticated session fails closed`() = runTest {
        val result = repository.declinePharmacyOffer("44444444-4444-4444-8444-444444444444")

        assertThat(result.isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(0)
    }

    @Test
    fun `doctor refusal sends exact offer id to server guarded RPC`() = runTest {
        val doctorUserId = "33333333-3333-4333-8333-333333333333"
        authenticateDoctor(doctorUserId)
        val offerId = "44444444-4444-4444-8444-444444444444"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"declined":true}"""),
        )

        assertThat(repository.declinePharmacyOffer(offerId).getOrThrow()).isTrue()

        val request = mockWebServer.takeRequest()
        assertThat(request.method).isEqualTo("POST")
        assertThat(request.path).isEqualTo("/rest/v1/rpc/decline_my_pharmacy_dispatch_offer")
        assertThat(request.body.readUtf8()).contains("\"p_offer_id\":\"$offerId\"")
        assertThat(mockWebServer.requestCount).isEqualTo(2)
    }

    @Test
    fun `guest cancellation without a signed intake token fails closed`() = runTest {
        val result = repository.cancelPatientDispatchRequest("no-issued-token")
        assertThat(result.isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(0)
    }

    @Test
    fun `guest cancellation uses signed API and requires confirmed true`() = runTest {
        val id = createSyntheticGuestRequest()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"success":true,"data":{"cancelled":true}}""")
        )
        assertThat(repository.cancelPatientDispatchRequest(id).getOrThrow()).isTrue()
        val sent = mockWebServer.takeRequest()
        assertThat(sent.method).isEqualTo("POST")
        assertThat(sent.path).isEqualTo("/api/pharmacy/on-demand/cancel")
        val body = sent.body.readUtf8()
        assertThat(body).contains(id)
        assertThat(body).contains("synthetic-signed-cancel-token")
        assertThat(sent.getHeader("Authorization")).isNull()

        // Token was consumed only after confirmation; subsequent attempts fail closed.
        assertThat(repository.cancelPatientDispatchRequest(id).isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(2)
    }

    @Test
    fun `refused cancellation retains guest token for status updates and retry`() = runTest {
        val id = createSyntheticGuestRequest()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"success":true,"data":{"cancelled":false}}""")
        )
        assertThat(repository.cancelPatientDispatchRequest(id).getOrThrow()).isFalse()
        mockWebServer.takeRequest()

        mockWebServer.enqueue(
            MockResponse().setResponseCode(401)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"success":false,"error":{"code":"UNAUTHENTICATED"}}""")
        )
        assertThat(repository.cancelPatientDispatchRequest(id).isFailure).isTrue()
        assertThat(mockWebServer.takeRequest().path).isEqualTo("/api/pharmacy/on-demand/cancel")
    }

    @Test
    fun `getDoctorDutyStatus returns successful duty status and active tiers`() = runTest {
        val doctorId = "doc-uuid-123"
        authenticateDoctor(doctorId)
        val responseBody = """
            [
                {
                    "doctor_id": "$doctorId",
                    "is_on_duty": true,
                    "active_tiers": ["general", "cardiologia", "pediatria"],
                    "current_active_request_id": "req-active-001"
                }
            ]
        """.trimIndent()

        mockWebServer.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(responseBody)
        )

        val result = repository.getDoctorDutyStatus(doctorId)

        assertThat(result.isSuccess).isTrue()
        val duty = result.getOrNull()
        assertThat(duty).isNotNull()
        assertThat(duty?.doctorId).isEqualTo(doctorId)
        assertThat(duty?.isOnDuty).isTrue()
        assertThat(duty?.activeTiers).containsExactly("general", "cardiologia", "pediatria").inOrder()
        assertThat(duty?.currentActiveRequestId).isEqualTo("req-active-001")

        val recordedRequest = mockWebServer.takeRequest()
        assertThat(recordedRequest.path).contains("doctor_duty_status")
        assertThat(recordedRequest.path).contains("doctor_id=eq.$doctorId")
        assertThat(mockWebServer.requestCount).isEqualTo(2)
    }

    @Test
    fun `pending offer polling skips the protected RPC without an authenticated session`() = runTest {
        repository.observeSearchingRequests()

        // The observer starts before sign-in on some app paths. It must not
        // issue the protected PostgREST RPC with the project's anon credential.
        val request = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(request).isNull()
    }

    @Test
    fun `pending offers transition from anon to authenticated session and clear on logout`() = runTest {
        val anonymousOffers = repository.observeSearchingRequests()
        assertThat(anonymousOffers.value).isEmpty()
        assertThat(mockWebServer.requestCount).isEqualTo(0)

        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"id":"authenticated-user-id","aud":"authenticated","role":"authenticated","email":"patient@example.test","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}"""),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhdXRoZW50aWNhdGVkLWRvY3Rvci1pZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImV4cCI6NDEwMjQ0NDgwMCwiaWF0IjoxNzAwMDAwMDAwfQ.c3ludGhldGljLXNpZ25hdHVyZQ",
            retrieveUser = true,
            autoRefresh = false,
        )
        val authUserRequest = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(authUserRequest?.path).contains("/auth/v1/user")
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[
                      {
                        "id": "offer-request-123",
                        "patient_phone": "+5491100000000",
                        "patient_name": "Synthetic Patient",
                        "tier_requested": "general",
                        "status": "searching",
                        "cloudflare_room_id": "synthetic-doctor-room",
                        "created_at": "2026-11-19T00:00:00Z",
                        "care_country": "AR",
                        "offer_id": "offer-123",
                        "offer_expires_at": "2026-11-19T00:10:00Z"
                      }
                    ]""".trimIndent(),
                ),
        )

        val authenticatedOffers = repository.observeSearchingRequests()
        // Drive the session-aware worker login-resume poll in this JVM fixture.
        testDispatcher.scheduler.advanceTimeBy(1_001L)
        val rpc = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(rpc).isNotNull()
        assertThat(rpc!!.path).isEqualTo("/rest/v1/rpc/get_my_pending_dispatch_offers")
        assertThat(rpc.getHeader("Authorization"))
            .isEqualTo("Bearer eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJhdXRoZW50aWNhdGVkLWRvY3Rvci1pZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImV4cCI6NDEwMjQ0NDgwMCwiaWF0IjoxNzAwMDAwMDAwfQ.c3ludGhldGljLXNpZ25hdHVyZQ")
        val receivedOffers = withContext(Dispatchers.Default) {
            withTimeout(5_000L) {
                authenticatedOffers.first { offers ->
                    offers.any { it.id == "offer-request-123" }
                }
            }
        }
        assertThat(receivedOffers.map { it.id })
            .containsExactly("offer-request-123")

        mockWebServer.enqueue(MockResponse().setResponseCode(204))
        supabaseClient.auth.signOut()
        val loggedOutOffers = repository.observeSearchingRequests()
        val logout = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(logout?.path).contains("/auth/v1/logout")
        assertThat(loggedOutOffers.value).isEmpty()
        assertThat(mockWebServer.requestCount).isEqualTo(3)
    }

    @Test
    fun `active on duty doctors RPC is skipped without an authenticated Supabase session`() = runTest {
        val result = repository.getActiveOnDutyDoctors()

        assertThat(result.isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(0)
    }

    @Test
    fun `doctor heartbeat without an authenticated Supabase session never uses anon credentials`() = runTest {
        val result = repository.sendDoctorHeartbeat("doc-uuid-456")
        assertThat(result.isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(0)
    }

    @Test
    fun `online presence heartbeat without an authenticated Supabase session never uses anon credentials`() = runTest {
        val result = repository.sendDoctorPresenceHeartbeat()
        assertThat(result.isFailure).isTrue()
        assertThat(repository.reconfirmDoctorPresence().isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(0)
    }

    @Test
    fun `automatic presence heartbeat never posts an explicit reconfirmation`() = runTest {
        authenticateDoctor("doc-user-presence-1")
        mockWebServer.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"online":true,"last_seen_at":"2026-12-30T14:22:00Z"}"""),
        )

        assertThat(repository.sendDoctorPresenceHeartbeat().isSuccess).isTrue()
        assertThat(repository.observeAgendaConfirmation("doc-user-presence-1").first()).isNull()
        val request = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(request?.path).contains("rpc/heartbeat_my_doctor_presence")
        assertThat(mockWebServer.requestCount).isEqualTo(2)
    }

    @Test
    fun `one tap shares only the authenticated doctor server timestamp across screens`() = runTest {
        authenticateDoctor("doc-presence")
        mockWebServer.enqueue(
            MockResponse().setHeader("Content-Type", "application/json")
                .setBody("""{"online":true,"last_seen_at":"2026-12-30T14:22:00Z"}"""),
        )
        val confirmation = repository.reconfirmDoctorPresence().getOrThrow()
        assertThat(confirmation.online).isTrue()
        assertThat(confirmation.lastSeenAt).isEqualTo("2026-12-30T14:22:00Z")
        assertThat(repository.observeAgendaConfirmation("doc-presence").first()).isEqualTo(confirmation.lastSeenAt)
        assertThat(repository.observeAgendaConfirmation("other").first()).isNull()
        val request = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(request?.path).isEqualTo("/rest/v1/rpc/heartbeat_my_doctor_presence")
        assertThat(request?.getHeader("Authorization")).isEqualTo("Bearer ${syntheticAuthenticatedJwt("doc-presence")}")
        assertThat(mockWebServer.requestCount).isEqualTo(2)
    }

    @Test
    fun `manual presence never invents a timestamp on missing data or rejection`() = runTest {
        authenticateDoctor("doc-presence")
        for (body in listOf("""{"online":true}""", """{"online":true,"last_seen_at":"invalid"}""", """{"online":false}""")) {
            mockWebServer.enqueue(MockResponse().setHeader("Content-Type", "application/json").setBody(body))
            assertThat(repository.reconfirmDoctorPresence().isFailure).isTrue()
        }
        assertThat(repository.observeAgendaConfirmation("doc-presence").first()).isNull()
    }

    @Test
    fun `attendance follows the authorized appointment including both waits and final state`() = runTest {
        authenticateDoctor("doc-attendance")
        val agendaApi = DoctorAgendaApi(
            supabaseClient, OkHttpClient(), Json { ignoreUnknownKeys = true }, Dispatchers.IO,
        ).apply {
            origin = mockWebServer.url("/").toString().trimEnd('/')
        }
        val id = "11111111-1111-4111-8111-111111111111"
        val states = listOf(
            Triple("WAITING_DOCTOR", "esperando_medico", LiveAttendanceState.WAITING_DOCTOR),
            Triple("READY_WAITING", "esperando_paciente", LiveAttendanceState.WAITING_PATIENT),
            Triple("READY_WAITING", "sin_presencia", LiveAttendanceState.READY_WAITING),
            Triple("IN_ATTENDANCE", "en_atencion", LiveAttendanceState.IN_ATTENDANCE),
            Triple("NONE", "esperando_paciente", LiveAttendanceState.NONE),
        )
        for ((android, live, expected) in states) {
            mockWebServer.enqueue(MockResponse().setBody(
                """{"success":true,"data":{"appointmentId":"$id","androidLiveState":"$android",
                    "liveState":"$live","finalState":null,"isPaid":true}}""",
            ))
            assertThat(agendaApi.attendance(id)).isEqualTo(expected)
            val request = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
            assertThat(request?.method).isEqualTo("GET")
            assertThat(request?.path).isEqualTo("/api/calls/attendance?appointmentId=$id")
            assertThat(request?.getHeader("Authorization")).isEqualTo("Bearer ${syntheticAuthenticatedJwt("doc-attendance")}")
        }
        mockWebServer.enqueue(MockResponse().setBody(
            """{"success":true,"data":{"appointmentId":"$id","androidLiveState":"IN_ATTENDANCE","finalState":"atendida"}}""",
        ))
        assertThat(agendaApi.attendance(id)).isEqualTo(LiveAttendanceState.NONE)
        mockWebServer.enqueue(MockResponse().setBody(
            """{"success":true,"data":{"appointmentId":"other","androidLiveState":"IN_ATTENDANCE"}}""",
        ))
        assertThat(runCatching { agendaApi.attendance(id) }.isFailure).isTrue()
    }

    @Test
    fun `forbidden consultation finish never falls back to direct clinical updates`() = runTest {
        authenticateDoctor("doc-uuid-1")
        mockWebServer.enqueue(
            MockResponse()
                .setResponseCode(403)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"code":"42501","message":"doctor_not_authorized"}""")
        )
        val result = repository.finishPharmacyRequest("doc-uuid-1", "request-uuid-2")
        assertThat(result.isFailure).isTrue()
        assertThat(mockWebServer.requestCount).isEqualTo(2)
        val request = mockWebServer.takeRequest()
        assertThat(request.path).contains("rpc/finish_pharmacy_consultation")
    }

    @Test
    fun `anonymous dispatch uses signed server API instead of reading PostgREST`() = runTest {
        val responseBody = """
            {
              "success": true,
              "data": {
                "request": {
                  "id": "request-synthetic-1",
                  "patient_dni": "00000000",
                  "patient_phone": "000000000",
                  "patient_name": "Patient Example",
                  "tier_requested": "general",
                  "symptom_summary": "synthetic symptom",
                  "status": "searching",
                  "assigned_doctor_id": null,
                  "cloudflare_room_id": "synthetic-room",
                  "created_at": "2026-10-21T00:00:00Z"
                },
                "accessToken": "synthetic-signed-token",
                        "recoveryToken": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
              }
            }
        """.trimIndent()

        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(responseBody)
        )

        val result = repository.createPatientDispatchRequest(
            patientDni = "00000000",
            patientPhone = "000000000",
            patientName = "Patient Example",
            tierRequested = "general",
            symptomSummary = "synthetic symptom",
            patientCpf = null,
            careCountry = "AR",
        )

        // Fail with the underlying exception, not a generic Boolean assertion.
        val created = result.getOrThrow()
        assertThat(created.id).isEqualTo("request-synthetic-1")
        val request = mockWebServer.takeRequest()
        assertThat(request.method).isEqualTo("POST")
        assertThat(request.path).isEqualTo("/api/pharmacy/dispatch/request")
        assertThat(request.body.readUtf8()).contains("patientDni")
    }

    @Test
    fun `anonymous dispatch refuses unsigned or malformed server responses`() = runTest {
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"success":true,"data":{"request":{"id":"bad-request"},"accessToken":""}}"""
                )
        )

        val result = repository.createPatientDispatchRequest(
            patientDni = "00000000",
            patientPhone = "000000000",
            patientName = "Patient Example",
            tierRequested = "general",
            symptomSummary = null,
            patientCpf = null,
            careCountry = "AR",
        )
        assertThat(result.isFailure).isTrue()
    }

    @Test
    fun `authenticated Brazilian intake uses signed API with Bearer token, lgpdConsent and handles pending_payment`() = runTest {
        val patientUserId = "77777777-7777-4777-8777-777777777777"
        val email = "paciente.br@example.invalid"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"id":"$patientUserId","aud":"authenticated","role":"authenticated","email":"$email","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}""",
                ),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = syntheticAuthenticatedJwt(patientUserId),
            retrieveUser = true,
            autoRefresh = false,
        )
        mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        fakeAuthRepository.currentUser = User(id = patientUserId, email = email, role = UserRole.PATIENT)

        // 1) patients care_country verification query
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"care_country":"BR"}]"""),
        )
        // 2) Signed API response returning pending_payment + recoveryToken
        val requestId = "88888888-8888-4888-8888-888888888888"
        val recovery = "b".repeat(64)
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{
                      "success": true,
                      "data": {
                        "request": {
                          "id": "$requestId",
                          "care_country": "BR",
                          "patient_cpf": "12345678909",
                          "patient_phone": "+5551987654321",
                          "patient_name": "Paciente Brasil",
                          "tier_requested": "general",
                          "status": "pending_payment",
                          "currency": "BRL",
                          "price_minor": 7900,
                          "cloudflare_room_id": "cf-room-br-auth",
                          "created_at": "2026-11-21T18:00:00Z"
                        },
                        "accessToken": "signed-br-auth-token",
                        "recoveryToken": "$recovery"
                      }
                    }""".trimIndent(),
                ),
        )

        val created = repository.createPatientDispatchRequest(
            patientDni = "12345678909",
            patientPhone = "+5551987654321",
            patientName = "Paciente Brasil",
            tierRequested = "general",
            symptomSummary = "Renovação de receita",
            patientCpf = "12345678909",
            careCountry = "BR",
            acceptedTeleconsultation = true,
            referralCode = null,
        ).getOrThrow()

        assertThat(created.id).isEqualTo(requestId)
        assertThat(created.status).isEqualTo("pending_payment")
        assertThat(created.priceMinor).isEqualTo(7900)
        assertThat(created.currency).isEqualTo("BRL")

        val countryCheckReq = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(countryCheckReq?.path).contains("/rest/v1/patients")

        val dispatchReq = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(dispatchReq?.path).isEqualTo("/api/pharmacy/dispatch/request")
        assertThat(dispatchReq?.getHeader("Authorization")).startsWith("Bearer ")
        val sentBody = dispatchReq?.body?.readUtf8().orEmpty()
        assertThat(sentBody).contains("\"careCountry\":\"BR\"")
        assertThat(sentBody).contains("\"lgpdConsent\":true")
        assertThat(sentBody).contains("\"telemedicineConsent\":true")
        assertThat(sentBody).contains("\"patientCpf\":\"12345678909\"")
    }

    @Test
    fun `signed API rejection surfaces allowlisted error code without leaking PHI`() = runTest {
        mockWebServer.enqueue(
            MockResponse().setResponseCode(409)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"success":false,"error":"no_doctors_available_now"}"""),
        )
        val result = repository.createPatientDispatchRequest(
            patientDni = "12345678909",
            patientPhone = "+5551987654321",
            patientName = "Paciente Brasil",
            tierRequested = "general",
            symptomSummary = "Consulta",
            patientCpf = "12345678909",
            careCountry = "BR",
            acceptedTeleconsultation = true,
        )
        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()?.message).contains("no_doctors_available_now")
        assertThat(extractSafeDispatchErrorCode("""{"error":"CPF 12345678909 leaked"}""")).isNull()
    }

    @Test
    fun `authenticated patient without guest recovery uses Bearer token for checkout`() = runTest {
        val patientUserId = "77777777-7777-4777-8777-777777777777"
        val email = "paciente.br@example.invalid"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"id":"$patientUserId","aud":"authenticated","role":"authenticated","email":"$email","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}""",
                ),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = syntheticAuthenticatedJwt(patientUserId),
            retrieveUser = true,
            autoRefresh = false,
        )
        mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        fakeAuthRepository.currentUser = User(id = patientUserId, email = email, role = UserRole.PATIENT)

        val requestId = "99999999-9999-4999-8999-999999999999"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"success":true,"data":{"status":"pending","checkoutUrl":"https://www.mercadopago.com.br/checkout/auth-test"}}"""),
        )

        val checkout = repository.startDispatchCheckout(requestId).getOrThrow()
        assertThat(checkout.status).isEqualTo("pending")
        assertThat(checkout.checkoutUrl).isEqualTo("https://www.mercadopago.com.br/checkout/auth-test")

        val post = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(post?.path).isEqualTo("/api/pharmacy/dispatch/payment/create")
        assertThat(post?.getHeader("Authorization")).startsWith("Bearer ")
        val sentBody = post?.body?.readUtf8().orEmpty()
        assertThat(sentBody).contains("\"requestId\":\"$requestId\"")
        assertThat(sentBody).doesNotContain("accessToken")
    }

    @Test
    fun `authenticated dispatch distinguishes missing patient profile from unset care_country and country mismatch`() = runTest {
        val patientUserId = "66666666-6666-4666-8666-666666666666"
        val email = "paciente.ar@example.invalid"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"id":"$patientUserId","aud":"authenticated","role":"authenticated","email":"$email","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}""",
                ),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = syntheticAuthenticatedJwt(patientUserId),
            retrieveUser = true,
            autoRefresh = false,
        )
        mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        fakeAuthRepository.currentUser = User(id = patientUserId, email = email, role = UserRole.PATIENT)

        // 1) No active patient row -> patient_profile_missing
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[]"""),
        )
        val missingProfile = repository.createPatientDispatchRequest(
            patientDni = "35123456",
            patientPhone = "+5491155551234",
            patientName = "Reina Test",
            tierRequested = "general",
            symptomSummary = "Renovación de receta",
            patientCpf = null,
            careCountry = "AR",
        )
        assertThat(missingProfile.exceptionOrNull()?.message).isEqualTo("patient_profile_missing")

        // 2) Active patient row with care_country=null -> care_country_required
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"care_country":null}]"""),
        )
        val missingCountry = repository.createPatientDispatchRequest(
            patientDni = "35123456",
            patientPhone = "+5491155551234",
            patientName = "Reina Test",
            tierRequested = "general",
            symptomSummary = "Renovación de receta",
            patientCpf = null,
            careCountry = "AR",
        )
        assertThat(missingCountry.exceptionOrNull()?.message).isEqualTo("care_country_required")

        // 3) Active patient row with BR requesting AR -> care_country_dispatch_mismatch
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("""[{"care_country":"BR"}]"""),
        )
        val countryMismatch = repository.createPatientDispatchRequest(
            patientDni = "35123456",
            patientPhone = "+5491155551234",
            patientName = "Reina Test",
            tierRequested = "general",
            symptomSummary = "Renovación de receta",
            patientCpf = null,
            careCountry = "AR",
        )
        assertThat(countryMismatch.exceptionOrNull()?.message).isEqualTo("care_country_dispatch_mismatch")
    }

    @Test
    fun `getMyPendingOffer returns matching offer when authenticated and propagates RPC errors`() = runTest(testDispatcher) {
        // Unauthenticated fails closed to Result.success(null) without making RPC calls
        val unauthenticated = repository.getMyPendingOffer("offer-123")
        assertThat(unauthenticated.isSuccess).isTrue()
        assertThat(unauthenticated.getOrNull()).isNull()

        authenticateDoctor("doctor-user-1")

        // Transient server/network failure must propagate as Result.failure so FCM verifier can retry
        mockWebServer.enqueue(
            MockResponse().setResponseCode(500)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"message":"temporary_db_error"}"""),
        )
        val failed = repository.getMyPendingOffer("offer-123")
        assertThat(failed.isFailure).isTrue()

        // Valid RPC response returns the matching server-verified offer
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    [
                      {
                        "id": "req-123",
                        "patient_cpf": "73928461591",
                        "patient_phone": "+5511999991234",
                        "patient_name": "Paciente QA",
                        "tier_requested": "general",
                        "symptom_summary": "Cefaleia",
                        "status": "searching",
                        "cloudflare_room_id": "cf-room-123",
                        "created_at": "2026-12-06T21:00:00Z",
                        "care_country": "BR",
                        "offer_id": "offer-123",
                        "offer_expires_at": "2026-12-06T21:00:30Z"
                      }
                    ]
                    """.trimIndent(),
                ),
        )
        val matched = repository.getMyPendingOffer("offer-123")
        assertThat(matched.isSuccess).isTrue()
        assertThat(matched.getOrNull()?.offerId).isEqualTo("offer-123")
        assertThat(matched.getOrNull()?.id).isEqualTo("req-123")
    }

    @Test
    fun `getPatientQueueStatus skips PostgREST RPC without session or guest token`() = runTest {
        val result = repository.getPatientQueueStatus("11111111-1111-4111-8111-111111111111")
        assertThat(result.isSuccess).isTrue()
        assertThat(result.getOrNull()).isNull()
        assertThat(mockWebServer.requestCount).isEqualTo(0)
    }

    @Test
    fun `getPatientQueueStatus parses authenticated RPC queue status payload`() = runTest {
        val patientUserId = "55555555-5555-4555-8555-555555555555"
        authenticateDoctor(patientUserId)
        val requestId = "11111111-1111-4111-8111-111111111111"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "found": true,
                      "request_id": "$requestId",
                      "status": "searching",
                      "queue_position": 2,
                      "requests_ahead": 1,
                      "position_basis": "searching_fifo",
                      "present_doctors_count": 2,
                      "attending_doctors_count": 1,
                      "free_doctors_count": 1,
                      "assumed_avg_minutes": 8,
                      "estimated_minutes": 4,
                      "estimate_basis": "present_doctors_formula",
                      "computed_at": "2026-12-19T23:00:00Z"
                    }
                    """.trimIndent(),
                ),
        )

        val status = repository.getPatientQueueStatus(requestId).getOrThrow()
        assertThat(status).isNotNull()
        assertThat(status?.queuePosition).isEqualTo(2)
        assertThat(status?.requestsAhead).isEqualTo(1)
        assertThat(status?.presentDoctorsCount).isEqualTo(2)
        assertThat(status?.attendingDoctorsCount).isEqualTo(1)
        assertThat(status?.freeDoctorsCount).isEqualTo(1)
        assertThat(status?.assumedAvgMinutes).isEqualTo(8)
        assertThat(status?.estimatedMinutes).isEqualTo(4)
        assertThat(status?.estimateBasis).isEqualTo("present_doctors_formula")

        val recorded = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(recorded?.path).isEqualTo("/rest/v1/rpc/get_my_pharmacy_dispatch_queue_status")
        assertThat(recorded?.body?.readUtf8()).contains("\"p_request_id\":\"$requestId\"")
    }

    @Test
    fun `getPatientQueueStatus parses guest API queueStatus payload without Supabase session`() = runTest {
        val requestId = createSyntheticGuestRequest()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "success": true,
                      "data": {
                        "request": {
                          "id": "$requestId",
                          "patient_dni": "00000000",
                          "patient_phone": "000000000",
                          "patient_name": "Synthetic Example",
                          "tier_requested": "general",
                          "status": "searching",
                          "cloudflare_room_id": "synthetic-room-cancel",
                          "created_at": "2026-12-19T23:00:00Z"
                        },
                        "queueStatus": {
                          "found": true,
                          "request_id": "$requestId",
                          "status": "searching",
                          "queue_position": 1,
                          "requests_ahead": 0,
                          "position_basis": "searching_fifo",
                          "present_doctors_count": 0,
                          "attending_doctors_count": 0,
                          "free_doctors_count": 0,
                          "assumed_avg_minutes": 8,
                          "estimated_minutes": 8,
                          "estimate_basis": "no_present_doctors_baseline",
                          "computed_at": "2026-12-19T23:00:00Z"
                        }
                      }
                    }
                    """.trimIndent(),
                ),
        )

        val status = repository.getPatientQueueStatus(requestId).getOrThrow()
        assertThat(status).isNotNull()
        assertThat(status?.queuePosition).isEqualTo(1)
        assertThat(status?.estimatedMinutes).isEqualTo(8)
        assertThat(status?.estimateBasis).isEqualTo("no_present_doctors_baseline")
        val recorded = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(recorded?.path).isEqualTo("/api/pharmacy/dispatch/$requestId")
    }

    private suspend fun authenticatePatient(userId: String) {
        val email = "patient@example.invalid"
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"id":"$userId","aud":"authenticated","role":"authenticated","email":"$email","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"],"role":"patient"},"user_metadata":{},"identities":[]}""",
                ),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = syntheticAuthenticatedJwt(userId),
            retrieveUser = true,
            autoRefresh = false,
        )
        val authRequest = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(authRequest?.path).contains("/auth/v1/user")
        fakeAuthRepository.currentUser = User(
            id = userId,
            email = email,
            role = UserRole.PATIENT,
        )
    }

    @Test
    fun `getActiveOnDutyDoctors without authenticated session fails without logging Sentry ERROR`() = runTest {
        val recordedErrors = Collections.synchronizedList(mutableListOf<String>())
        val recordingTree = object : Timber.Tree() {
            override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
                if (priority >= 6) recordedErrors.add(message)
            }
        }
        Timber.plant(recordingTree)
        try {
            val result = repository.getActiveOnDutyDoctors()
            assertThat(result.isFailure).isTrue()
            assertThat(mockWebServer.requestCount).isEqualTo(0)
            assertThat(recordedErrors).isEmpty()
        } finally {
            Timber.uproot(recordingTree)
        }
    }

    @Test
    fun `observeActiveOnDutyDoctors skips RPC and emits empty list without authenticated session`() = runTest {
        val recordedErrors = Collections.synchronizedList(mutableListOf<String>())
        val recordingTree = object : Timber.Tree() {
            override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
                if (priority >= 6) recordedErrors.add(message)
            }
        }
        Timber.plant(recordingTree)
        try {
            val doctors = withContext(Dispatchers.Default) {
                withTimeout(5_000L) {
                    repository.observeActiveOnDutyDoctors().first()
                }
            }
            assertThat(doctors).isEmpty()
            assertThat(mockWebServer.requestCount).isEqualTo(0)
            assertThat(recordedErrors).isEmpty()
        } finally {
            Timber.uproot(recordingTree)
        }
    }

    @Test
    fun `observeActiveOnDutyDoctors recovers from transient 503 without logging Sentry ERROR`() = runTest {
        authenticatePatient("patient-stream-503")
        repository.onDutyDoctorsPollDelayProvider = { 50L }
        mockWebServer.enqueue(
            MockResponse().setResponseCode(503)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"message":"Service Unavailable"}"""),
        )
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[
                      {
                        "id": "doc-synthetic-1",
                        "name": "Dr. Synthetic Guard",
                        "short_name": "Dr. Guard",
                        "specialty": "Medicina General",
                        "initials": "SG",
                        "status_text": "De guardia",
                        "is_available": true,
                        "registration": "MN 1001"
                      }
                    ]""".trimIndent(),
                ),
        )

        val recordedErrors = Collections.synchronizedList(mutableListOf<String>())
        val recordedWarnings = Collections.synchronizedList(mutableListOf<String>())
        val recordingTree = object : Timber.Tree() {
            override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
                if (priority >= 6) recordedErrors.add(message)
                if (priority == 5) recordedWarnings.add(message)
            }
        }
        Timber.plant(recordingTree)
        try {
            val doctors = withContext(Dispatchers.Default) {
                withTimeout(5_000L) {
                    repository.observeActiveOnDutyDoctors().first { it.isNotEmpty() }
                }
            }
            assertThat(doctors.map { it.id }).containsExactly("doc-synthetic-1")
            assertThat(recordedErrors).isEmpty()
            assertThat(recordedWarnings).isNotEmpty()

            val firstRpc = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
            val secondRpc = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
            assertThat(firstRpc?.path).isEqualTo("/rest/v1/rpc/get_active_on_duty_doctors")
            assertThat(secondRpc?.path).isEqualTo("/rest/v1/rpc/get_active_on_duty_doctors")
        } finally {
            Timber.uproot(recordingTree)
        }
    }

    @Test
    fun `observeActiveOnDutyDoctors cancellation while RPC is in flight does not log Sentry ERROR`() = runTest {
        authenticatePatient("patient-stream-cancel")
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody("[]")
                .setBodyDelay(1, TimeUnit.SECONDS),
        )

        val recordedErrors = Collections.synchronizedList(mutableListOf<String>())
        val recordingTree = object : Timber.Tree() {
            override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
                if (priority >= 6) recordedErrors.add(message)
            }
        }
        Timber.plant(recordingTree)
        try {
            withContext(Dispatchers.Default) {
                withTimeout(5_000L) {
                    val job = launch {
                        repository.observeActiveOnDutyDoctors().collect { }
                    }
                    val inFlight = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
                    assertThat(inFlight?.path).isEqualTo("/rest/v1/rpc/get_active_on_duty_doctors")
                    job.cancelAndJoin()
                }
            }
            assertThat(recordedErrors).isEmpty()
        } finally {
            Timber.uproot(recordingTree)
        }
    }

    @Test
    fun `observeActiveOnDutyDoctors reports persistent 403 error once without hiding it or flooding`() = runTest {
        authenticatePatient("patient-stream-403")
        repository.onDutyDoctorsPollDelayProvider = { 50L }
        val forbiddenBody = """{"code":"42501","message":"permission denied for function get_active_on_duty_doctors"}"""
        repeat(3) {
            mockWebServer.enqueue(
                MockResponse().setResponseCode(403)
                    .setHeader("Content-Type", "application/json")
                    .setBody(forbiddenBody),
            )
        }
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[
                      {
                        "id": "doc-recovered-1",
                        "name": "Dr. Synthetic Recovered",
                        "short_name": "Dr. Recovered",
                        "specialty": "Medicina General",
                        "initials": "SR",
                        "status_text": "De guardia",
                        "is_available": true,
                        "registration": "MN 2002"
                      }
                    ]""".trimIndent(),
                ),
        )

        val recordedErrors = Collections.synchronizedList(mutableListOf<String>())
        val recordedWarnings = Collections.synchronizedList(mutableListOf<String>())
        val recordingTree = object : Timber.Tree() {
            override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
                if (priority >= 6) recordedErrors.add(message)
                if (priority == 5) recordedWarnings.add(message)
            }
        }
        Timber.plant(recordingTree)
        try {
            val doctors = withContext(Dispatchers.Default) {
                withTimeout(5_000L) {
                    repository.observeActiveOnDutyDoctors().first { it.isNotEmpty() }
                }
            }
            assertThat(doctors.map { it.id }).containsExactly("doc-recovered-1")
            assertThat(recordedErrors).hasSize(1)
            assertThat(recordedErrors.single())
                .contains("[PharmacyDispatch] Failed fetching active on-duty doctors in realtime stream")
            assertThat(
                recordedWarnings.count {
                    it.contains("[PharmacyDispatch] Active on-duty doctors fetch still failing")
                },
            ).isEqualTo(2)
        } finally {
            Timber.uproot(recordingTree)
        }
    }

}
