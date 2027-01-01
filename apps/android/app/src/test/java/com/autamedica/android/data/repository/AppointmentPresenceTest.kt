package com.autamedica.android.data.repository

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.domain.model.AppointmentStatus
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.MemoryCodeVerifierCache
import io.github.jan.supabase.auth.MemorySessionManager
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

class AppointmentPresenceTest {
    @Test
    fun `paused doctor stays visible on confirmed visits but cannot offer slots or new bookings`() = runTest {
        val paths = CopyOnWriteArrayList<String>()
        val server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path.orEmpty().substringBefore('?')
                paths.add(path)
                val body = when (path) {
                    "/rest/v1/patients" -> """[{"care_country":"AR"}]"""
                    "/rest/v1/rpc/get_patient_doctor_directory" -> """
                        [
                            {"id":"paused","user_id":"a","care_country":"AR","first_name":"A",
                             "agenda_paused":true,"has_recent_presence":false},
                            {"id":"recent","user_id":"b","care_country":"AR","has_recent_presence":true}
                        ]
                    """.trimIndent()
                    "/rest/v1/appointments" -> """
                        [{"id":"visit","doctor_id":"paused","start_time":"2027-01-15T16:00:00Z","status":"confirmed"}]
                    """.trimIndent()
                    else -> "[]"
                }
                return MockResponse().setHeader("Content-Type", "application/json").setBody(body)
            }
        }
        server.start()
        try {
            val client = createSupabaseClient(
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
            val prefs = mockk<SecurePreferences>()
            every { prefs.getString(SecurePreferences.KEY_USER_ID) } returns "viewer"
            every { prefs.getString(SecurePreferences.KEY_USER_ROLE) } returns "patient"
            val repository = AppointmentRepositoryImpl(client, prefs, mockk(), OkHttpClient())
            assertThat(repository.getAvailableDoctors().getOrThrow().map { it.id }).containsExactly("recent")
            val visit = repository.getAppointmentById("visit").getOrThrow()
            assertThat(visit.status).isEqualTo(AppointmentStatus.CONFIRMED)
            assertThat(visit.doctorName).isEqualTo("A")

            paths.clear()
            assertThat(repository.getAvailableSlots("paused", "2027-01-15").getOrThrow()).isEmpty()
            assertThat(repository.bookAppointment("paused", visit.startTime, "2027-01-15T16:45:00Z").isFailure).isTrue()
            assertThat(paths).containsExactly(
                "/rest/v1/rpc/get_patient_doctor_directory",
                "/rest/v1/rpc/get_patient_doctor_directory",
            )
        } finally {
            server.shutdown()
        }
    }
}
