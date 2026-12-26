package com.autamedica.android.data.repository

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.domain.model.ArgentinePatientIdentityException
import com.autamedica.android.domain.model.ArgentinePatientIdentityReason
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.MemoryCodeVerifierCache
import io.github.jan.supabase.auth.MemorySessionManager
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Before
import org.junit.Test
import timber.log.Timber
import java.util.Base64
import java.util.concurrent.TimeUnit

class ProfileRepositoryArgentineIdentityTest {

    private lateinit var mockWebServer: MockWebServer
    private lateinit var supabaseClient: SupabaseClient
    private lateinit var repository: ProfileRepositoryImpl
    private val secureValues = mutableMapOf<String, String>()
    private val securePrefs = mockk<SecurePreferences>()

    private val recordedErrors = mutableListOf<String>()
    private val recordedInfos = mutableListOf<String>()
    private val recordedAll = mutableListOf<String>()
    private val recordingTree = object : Timber.Tree() {
        override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
            recordedAll.add(message)
            if (priority >= 6) recordedErrors.add(message)
            if (priority == 4) recordedInfos.add(message)
        }
    }

    @Before
    fun setUp() {
        secureValues.clear()
        recordedErrors.clear()
        recordedInfos.clear()
        recordedAll.clear()
        Timber.plant(recordingTree)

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

        repository = ProfileRepositoryImpl(
            supabaseClient = supabaseClient,
            securePreferences = securePrefs,
        )
    }

    @After
    fun tearDown() {
        Timber.uproot(recordingTree)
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

    private suspend fun authenticatePatient(userId: String = SYNTHETIC_USER_ID) {
        secureValues[SecurePreferences.KEY_USER_ID] = userId
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"id":"$userId","aud":"authenticated","role":"authenticated","email":"patient@example.invalid","email_confirmed_at":"2026-01-01T00:00:00Z","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","app_metadata":{"provider":"email","providers":["email"]},"user_metadata":{},"identities":[]}""",
                ),
        )
        supabaseClient.auth.importAuthToken(
            accessToken = syntheticAuthenticatedJwt(userId),
            retrieveUser = true,
            autoRefresh = false,
        )
        val authRequest = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(authRequest?.path).contains("/auth/v1/user")
    }

    @Test
    fun `duplicate DNI 23505 returns typed DUPLICATE_DNI without Sentry error or PII in logs`() = runTest {
        authenticatePatient()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[{"id":"$SYNTHETIC_PATIENT_ID","dni":null,"gender":null,"care_country":"AR","identity_status":"unverified"}]""",
                ),
        )
        mockWebServer.enqueue(
            MockResponse().setResponseCode(409)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"code":"23505","details":"Key (dni)=(00123456) already exists.","hint":null,"message":"duplicate key value violates unique constraint \"patients_dni_key\""}""",
                ),
        )

        val result = repository.updatePatientArgentineIdentity(
            dni = "00.123.456",
            gender = "female",
        )

        assertThat(result.isFailure).isTrue()
        val exception = result.exceptionOrNull()
        assertThat(exception).isInstanceOf(ArgentinePatientIdentityException::class.java)
        val identityError = exception as ArgentinePatientIdentityException
        assertThat(identityError.reason).isEqualTo(ArgentinePatientIdentityReason.DUPLICATE_DNI)
        assertThat(identityError.cause).isNull()
        assertThat(identityError.message).doesNotContain("00123456")

        assertThat(recordedErrors).isEmpty()
        assertThat(recordedInfos.any { it.contains("patients_dni_key_duplicate") }).isTrue()
        assertThat(recordedAll.none { it.contains("00123456") }).isTrue()

        val selectReq = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(selectReq?.method).isEqualTo("GET")
        assertThat(selectReq?.path).contains("/rest/v1/patients")

        val patchReq = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(patchReq?.method).isEqualTo("PATCH")
        val patchJson = Json.parseToJsonElement(patchReq?.body?.readUtf8().orEmpty()).jsonObject
        assertThat(patchJson["dni"]?.jsonPrimitive?.contentOrNull).isEqualTo("00123456")
        assertThat(patchJson["gender"]?.jsonPrimitive?.contentOrNull).isEqualTo("female")
    }

    @Test
    fun `unchanged DNI and gender returns idempotent success without issuing PATCH`() = runTest {
        authenticatePatient()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[{"id":"$SYNTHETIC_PATIENT_ID","dni":"00123456","gender":"female","care_country":"AR","identity_status":"unverified"}]""",
                ),
        )

        val result = repository.updatePatientArgentineIdentity(
            dni = "00.123.456",
            gender = "FEMALE",
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(result.getOrNull()?.dni).isEqualTo("00123456")
        assertThat(result.getOrNull()?.gender).isEqualTo("female")
        assertThat(recordedErrors).isEmpty()
        assertThat(mockWebServer.requestCount).isEqualTo(2) // /auth/v1/user + GET /rest/v1/patients
    }

    @Test
    fun `updating only gender when DNI is unchanged omits dni from PATCH payload`() = runTest {
        authenticatePatient()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[{"id":"$SYNTHETIC_PATIENT_ID","dni":"00123456","gender":"male","care_country":"AR","identity_status":"unverified"}]""",
                ),
        )
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[{"id":"$SYNTHETIC_PATIENT_ID","dni":"00123456","gender":"female","care_country":"AR","identity_status":"unverified"}]""",
                ),
        )

        val result = repository.updatePatientArgentineIdentity(
            dni = "00123456",
            gender = "female",
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(result.getOrNull()?.gender).isEqualTo("female")
        assertThat(recordedErrors).isEmpty()

        mockWebServer.takeRequest(2, TimeUnit.SECONDS) // GET
        val patchReq = mockWebServer.takeRequest(2, TimeUnit.SECONDS)
        assertThat(patchReq?.method).isEqualTo("PATCH")
        val patchJson = Json.parseToJsonElement(patchReq?.body?.readUtf8().orEmpty()).jsonObject
        assertThat(patchJson["gender"]?.jsonPrimitive?.contentOrNull).isEqualTo("female")
        assertThat(patchJson.containsKey("dni")).isFalse()
    }

    @Test
    fun `concurrent RENAPER verification lock maps to IDENTITY_LOCKED without Sentry error`() = runTest {
        authenticatePatient()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[{"id":"$SYNTHETIC_PATIENT_ID","dni":null,"gender":null,"care_country":"AR","identity_status":"unverified"}]""",
                ),
        )
        mockWebServer.enqueue(
            MockResponse().setResponseCode(400)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"code":"42501","details":null,"hint":null,"message":"verified_patient_identity_locked"}""",
                ),
        )

        val result = repository.updatePatientArgentineIdentity(
            dni = "00123456",
            gender = "female",
        )

        assertThat(result.isFailure).isTrue()
        val exception = result.exceptionOrNull()
        assertThat(exception).isInstanceOf(ArgentinePatientIdentityException::class.java)
        assertThat((exception as ArgentinePatientIdentityException).reason)
            .isEqualTo(ArgentinePatientIdentityReason.IDENTITY_LOCKED)
        assertThat(recordedErrors).isEmpty()
    }

    @Test
    fun `unexpected server failure still logs sanitized ERROR without leaking DNI PII`() = runTest {
        authenticatePatient()
        mockWebServer.enqueue(
            MockResponse().setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """[{"id":"$SYNTHETIC_PATIENT_ID","dni":null,"gender":null,"care_country":"AR","identity_status":"unverified"}]""",
                ),
        )
        mockWebServer.enqueue(
            MockResponse().setResponseCode(500)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"code":"XX000","details":"Key (dni)=(00654321) internal failure","hint":null,"message":"unexpected failure for dni 00654321"}""",
                ),
        )

        val result = repository.updatePatientArgentineIdentity(
            dni = "00654321",
            gender = "male",
        )

        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()).isNotInstanceOf(ArgentinePatientIdentityException::class.java)
        assertThat(recordedErrors).hasSize(1)
        assertThat(recordedErrors.single()).contains("status=500")
        assertThat(recordedErrors.single()).doesNotContain("00654321")
        assertThat(recordedAll.none { it.contains("00654321") }).isTrue()
    }

    @Test
    fun `unexpected failure sanitizer redacts six-digit DNI and key details while keeping error context`() {
        val formatted = formatSanitizedArgentineIdentityFailure(
            error = IllegalStateException("42501 permission denied: Key (dni)=(654321) already exists"),
            submittedDni = "654321",
        )

        assertThat(formatted).contains("42501")
        assertThat(formatted).contains("permission denied")
        assertThat(formatted).doesNotContain("654321")
        assertThat(formatted).contains("[REDACTED_DNI]")
    }

    private companion object {
        const val SYNTHETIC_USER_ID = "00000000-0000-4000-8000-000000000001"
        const val SYNTHETIC_PATIENT_ID = "00000000-0000-4000-8000-000000000010"
    }
}
