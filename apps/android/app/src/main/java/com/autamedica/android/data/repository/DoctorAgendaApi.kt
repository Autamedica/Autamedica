package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import com.autamedica.android.data.remote.currentAuthenticatedUserIdOrNull
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.LiveAttendanceState
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.logging.HttpLoggingInterceptor
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DoctorAgendaApi @Inject constructor(
    private val supabaseClient: SupabaseClient,
    httpClient: OkHttpClient,
    private val json: Json,
    @IoDispatcher private val ioDispatcher: CoroutineDispatcher,
) {
    internal var origin = BuildConfig.WEB_API_URL.trimEnd('/')

    // The shared debug interceptor logs bearer headers and attendance evidence.
    private val client = httpClient.newBuilder().apply {
        interceptors().removeAll { it is HttpLoggingInterceptor }
        networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        callTimeout(10, TimeUnit.SECONDS)
    }.build()

    suspend fun attendance(appointmentId: String): LiveAttendanceState = withContext(ioDispatcher) {
        val session = checkNotNull(supabaseClient.auth.currentSessionOrNull())
        val userId = checkNotNull(session.user?.id)
        check(userId.isNotBlank() && session.accessToken.isNotBlank())
        val url = "$origin/api/calls/attendance".toHttpUrl().newBuilder()
            .addQueryParameter("appointmentId", appointmentId)
            .build()
        val request = Request.Builder().url(url)
            .header("Authorization", "Bearer ${session.accessToken}")
            .build()
        val data = client.newCall(request).execute().use { response ->
            check(response.isSuccessful)
            val result = json.decodeFromString<AttendanceResponse>(checkNotNull(response.body).string())
            check(result.success && supabaseClient.currentAuthenticatedUserIdOrNull() == userId)
            result.data
        }
        check(data.appointmentId == appointmentId)
        if (data.finalState != null) return@withContext LiveAttendanceState.NONE
        when (data.androidLiveState) {
            "WAITING_DOCTOR" -> LiveAttendanceState.WAITING_DOCTOR
            "IN_ATTENDANCE" -> LiveAttendanceState.IN_ATTENDANCE
            "READY_WAITING" -> if (data.liveState == "esperando_paciente") {
                LiveAttendanceState.WAITING_PATIENT
            } else {
                LiveAttendanceState.READY_WAITING
            }
            else -> LiveAttendanceState.NONE
        }
    }
}

@Serializable
private data class AttendanceResponse(val success: Boolean, val data: Attendance)

@Serializable
private data class Attendance(
    val appointmentId: String,
    val androidLiveState: String,
    val liveState: String? = null,
    val finalState: String? = null,
)
