package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.LiveAttendanceState
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.postgrest.postgrest
import io.mockk.*
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Before
import org.junit.Test

class TelemedicineRepositoryImplTest {

    private val supabaseClient = mockk<SupabaseClient>(relaxed = true)
    private val agendaApi = mockk<DoctorAgendaApi>()
    private lateinit var repository: TelemedicineRepositoryImpl

    @Before
    fun setUp() {
        mockkStatic("io.github.jan.supabase.postgrest.PostgrestKt")
        repository = TelemedicineRepositoryImpl(supabaseClient, agendaApi)
    }

    @After
    fun tearDown() {
        unmockkAll()
    }

    @Test
    fun `live attendance isolates failed reads and does not infer attendance from in progress`() = runTest {
        val appointment = Appointment(
            id = "waiting", patientId = null, doctorId = "doc",
            startTime = java.time.OffsetDateTime.now().toString(), endTime = null, durationMinutes = 30,
            type = AppointmentType.TELEMEDICINE, status = AppointmentStatus.IN_PROGRESS,
            notes = null, meetingUrl = null,
        )
        coEvery { agendaApi.attendance("waiting") } returns LiveAttendanceState.WAITING_DOCTOR
        coEvery { agendaApi.attendance("closed") } returns LiveAttendanceState.NONE
        coEvery { agendaApi.attendance("offline") } throws java.io.IOException()
        val states = repository.getLiveAttendanceStates(
            listOf(appointment, appointment.copy(id = "closed"), appointment.copy(id = "offline")),
        ).getOrThrow()
        assertThat(states).containsExactly("waiting", LiveAttendanceState.WAITING_DOCTOR)
    }

    @Test
    fun getSessionWithEmptySessionIdReturnsFailure() = runTest {
        val result = repository.getSession("   ")
        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()).isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun getSessionPropagatesNetworkErrorsFromPostgrestQuery() = runTest {
        val postgrest = mockk<Postgrest>(relaxed = true)
        every { supabaseClient.postgrest } returns postgrest
        every { postgrest.from(any()) } throws RuntimeException("Database network timeout")

        val result = repository.getSession("call-123")
        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()?.message).contains("Database network timeout")
    }

    @Test
    fun defaultIceServersIncludesStunServers() {
        val servers = repository.getDefaultIceServers()
        assertThat(servers).isNotEmpty()
        val allUrls = servers.flatMap { it.urls }
        assertThat(allUrls.any { it.startsWith("stun:") }).isTrue()
        assertThat(allUrls).contains("stun:stun.l.google.com:19302")
    }

    @Test
    fun customIceServersProviderSupportsTurnRelay() = runTest {
        val customTurn = listOf(
            com.autamedica.android.domain.repository.IceServerInfo(
                urls = listOf("turn:turn.autamedica.com:3478", "turns:turn.autamedica.com:5349"),
                username = "telemed-user",
                credential = "telemed-password",
            ),
            com.autamedica.android.domain.repository.IceServerInfo(
                urls = listOf("stun:stun.l.google.com:19302"),
            )
        )
        repository.iceServersProvider = { customTurn }
        repository.sessionInfoFinder = { null }

        val result = repository.getSession("room-turn-test")
        assertThat(result.isSuccess).isTrue()
        val session = result.getOrNull()
        assertThat(session).isNotNull()
        assertThat(session?.iceServers).hasSize(2)
        val turnServer = session?.iceServers?.first()
        assertThat(turnServer?.urls).contains("turn:turn.autamedica.com:3478")
        assertThat(turnServer?.username).isEqualTo("telemed-user")
        assertThat(turnServer?.credential).isEqualTo("telemed-password")
    }

    @Test
    fun updateCallStatusWithEmptyCallIdReturnsSuccessImmediately() = runTest {
        val result = repository.updateCallStatus("   ", "completed")
        assertThat(result.isSuccess).isTrue()
    }

    @Test
    fun getSessionFallsBackToDirectRoomIdWhenNoPriorRecordExists() = runTest {
        repository.sessionInfoFinder = { null }
        val result = repository.getSession("custom-room-456")
        assertThat(result.isSuccess).isTrue()
        val session = result.getOrNull()
        assertThat(session).isNotNull()
        assertThat(session?.sessionId).isEqualTo("custom-room-456")
        assertThat(session?.roomId).isEqualTo("custom-room-456")
        assertThat(session?.signalingUrl).isNotEmpty()
    }

    @Test
    fun parseTurnIceServersJsonDecodesUrlsArrayAndExcludesPort53() {
        val jsonText = """
            {
                "ok": true,
                "iceServers": [
                    {
                        "urls": ["turn:turn.cloudflare.com:3478", "turn:turn.cloudflare.com:53"],
                        "username": "user1",
                        "credential": "pass1"
                    }
                ]
            }
        """.trimIndent()
        val result = repository.parseTurnIceServersJson(jsonText)
        assertThat(result).isNotNull()
        assertThat(result).hasSize(1)
        val server = result!!.first()
        assertThat(server.urls).containsExactly("turn:turn.cloudflare.com:3478")
        assertThat(server.username).isEqualTo("user1")
        assertThat(server.credential).isEqualTo("pass1")
    }

    @Test
    fun parseTurnIceServersJsonDecodesSingleUrlString() {
        val jsonText = """
            {
                "ok": true,
                "iceServers": [
                    {
                        "urls": "turn:turn.cloudflare.com:3478",
                        "username": "user2",
                        "credential": "pass2"
                    }
                ]
            }
        """.trimIndent()
        val result = repository.parseTurnIceServersJson(jsonText)
        assertThat(result).isNotNull()
        assertThat(result).hasSize(1)
        val server = result!!.first()
        assertThat(server.urls).containsExactly("turn:turn.cloudflare.com:3478")
        assertThat(server.username).isEqualTo("user2")
        assertThat(server.credential).isEqualTo("pass2")
    }

    @Test
    fun parseTurnIceServersJsonReturnsNullWhenNotOkOrEmpty() {
        val notOkJson = """{"ok": false, "iceServers": []}"""
        assertThat(repository.parseTurnIceServersJson(notOkJson)).isNull()

        val malformedJson = """not valid json"""
        assertThat(repository.parseTurnIceServersJson(malformedJson)).isNull()
    }

    @Test
    fun startDoctorCallFallsBackToGetSessionWhenEdgeFunctionFails() = runTest {
        repository.sessionInfoFinder = { null }
        val result = repository.startDoctorCall("appt-test-123", "patient-456")
        assertThat(result.isSuccess).isTrue()
        val session = result.getOrNull()
        assertThat(session).isNotNull()
        assertThat(session?.sessionId).isEqualTo("appt-test-123")
    }

    @Test
    fun updateCallStatusNormalizesLegacyStatusStrings() = runTest {
        val result1 = repository.updateCallStatus("call-123", "in_progress")
        assertThat(result1.isSuccess).isTrue()

        val result2 = repository.updateCallStatus("call-123", "completed")
        assertThat(result2.isSuccess).isTrue()
    }
}
