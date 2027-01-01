package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.LiveAttendanceState

data class TelemedicineSessionInfo(
    val sessionId: String,
    val roomId: String,
    val signalingUrl: String,
    val iceServers: List<IceServerInfo>,
)

data class IceServerInfo(
    val urls: List<String>,
    val username: String? = null,
    val credential: String? = null,
)

interface TelemedicineRepository {
    suspend fun getSession(sessionId: String): Result<TelemedicineSessionInfo>
    suspend fun startDoctorCall(appointmentId: String, patientId: String? = null): Result<TelemedicineSessionInfo> =
        getSession(appointmentId)
    suspend fun getJoinableAppointmentIds(appointments: List<Appointment>): Result<Set<String>>
    suspend fun getLiveAttendanceStates(appointments: List<Appointment>): Result<Map<String, LiveAttendanceState>> =
        Result.success(emptyMap())
    suspend fun updateCallStatus(callId: String, status: String): Result<Unit>
    suspend fun getIceServers(): Result<List<IceServerInfo>> = Result.success(emptyList())
}
