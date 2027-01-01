package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.remote.awaitAuthenticatedUserIdOrNull
import com.autamedica.android.data.remote.invokeEdgeFunctionJson
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentTransitionRules
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.ClinicalWorkspaceLogic
import com.autamedica.android.domain.model.DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.SchedulingConflictException
import com.autamedica.android.domain.model.filterDoctorsByRecentPresencePolicy
import com.autamedica.android.domain.model.hasBookableAgenda
import com.autamedica.android.domain.model.sortDoctorBookingInfos
import com.autamedica.android.domain.repository.AppointmentPaymentExecution
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.logging.SecureLog
import java.time.OffsetDateTime
import java.time.LocalDate
import java.time.DayOfWeek
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.logging.HttpLoggingInterceptor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.firstOrNull
import javax.inject.Inject
import javax.inject.Singleton
import com.autamedica.android.data.local.room.dao.AppointmentDao
import com.autamedica.android.data.local.room.entity.toDomain
import com.autamedica.android.data.local.room.entity.toEntity

private const val KEY_CACHED_RECORD_ID = "cached_record_id"

private const val ACTIVE_WINDOW_MINUTES = 30L

private fun filterActiveWindow(appointments: List<Appointment>): List<Appointment> {
    val terminalStatuses = setOf(
        AppointmentStatus.COMPLETED,
        AppointmentStatus.CANCELLED,
        AppointmentStatus.NO_SHOW,
    )
    val now = OffsetDateTime.now()
    return appointments.filter { apt ->
        if (apt.status in terminalStatuses) {
            true
        } else {
            runCatching {
                OffsetDateTime.parse(apt.startTime).isAfter(now.minusMinutes(ACTIVE_WINDOW_MINUTES))
            }.getOrDefault(false)
        }
    }
}

@Singleton
class AppointmentRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val securePreferences: SecurePreferences,
    private val appointmentDao: AppointmentDao,
    private val okHttpClient: OkHttpClient,
) : AppointmentRepository {

    // Strip HTTP body logging so tokenized card payloads never appear in debug logs.
    private val bricksHttpClient: OkHttpClient by lazy {
        okHttpClient.newBuilder().apply {
            interceptors().removeAll { it is HttpLoggingInterceptor }
            networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        }.build()
    }

    override suspend fun getUpcomingAppointments(): Result<List<Appointment>> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No user ID found")
        val role = securePreferences.getString(SecurePreferences.KEY_USER_ROLE) ?: "patient"

        // Resolve record IDs: appointments.patient_id → patients.id, appointments.doctor_id → doctors.id
        val recordId = if (role == "doctor") {
            supabaseClient.postgrest.from("doctors")
                .select(Columns.list("id")) { filter { eq("user_id", userId) } }
                .decodeSingleOrNull<AppointmentRecordIdDto>()?.id
        } else {
            supabaseClient.postgrest.from("patients")
                .select(Columns.list("id")) { filter { eq("user_id", userId) } }
                .decodeSingleOrNull<AppointmentRecordIdDto>()?.id
        }

        if (recordId == null) {
            // Patient or doctor record does not exist yet (e.g. fresh account or pending onboarding)
            return@runCatching emptyList<Appointment>()
        }

        // Cache recordId for offline fallback
        securePreferences.putString(KEY_CACHED_RECORD_ID, recordId)

        val filterColumn = if (role == "doctor") "doctor_id" else "patient_id"

        val statusList = if (role == "doctor") {
            listOf("scheduled", "confirmed", "in_progress", "completed", "no_show")
        } else {
            listOf("payment_pending", "scheduled", "confirmed", "in_progress", "completed", "cancelled", "no_show")
        }

        val dtos = supabaseClient.postgrest
            .from("appointments")
            .select(Columns.ALL) {
                filter {
                    eq(filterColumn, recordId)
                    isIn("status", statusList)
                }
                order("start_time", Order.ASCENDING)
            }
            .decodeList<AppointmentDto>()

        val rawDomainModels = dtos.map { it.toDomain() }

        val reconciledModels = if (role != "doctor") {
            reconcileApprovedPayments(rawDomainModels)
        } else {
            rawDomainModels
        }

        val domainModels = if (role != "doctor") {
            enrichWithDoctorInfo(
                filterActiveWindow(reconciledModels)
            )
        } else {
            reconciledModels
        }

        // Phase 3: Cache data to Room for offline access
        appointmentDao.insertAppointments(domainModels.map { it.toEntity(ownerUserId = userId) })

        domainModels
    }.recoverCatching {
        SecureLog.error("[Appointments] Network failed, falling back to offline cache", it)
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: return@recoverCatching emptyList<Appointment>()
        val role = securePreferences.getString(SecurePreferences.KEY_USER_ROLE) ?: "patient"
        // Old Room entries carry no jurisdiction. Never replay them in another patient market.
        if (role != "doctor") throw it
        val cachedEntities = try {
            appointmentDao.getAppointmentsForUser(userId).firstOrNull() ?: emptyList()
        } catch (dbErr: Exception) {
            SecureLog.warn("[Appointments] Failed to read from cache", dbErr)
            emptyList()
        }
        cachedEntities.map { entity -> entity.toDomain() }
    }

    override suspend fun getAppointmentById(id: String): Result<Appointment> = runCatching {
        val dto = supabaseClient.postgrest
            .from("appointments")
            .select(Columns.ALL) {
                filter { eq("id", id) }
            }
            .decodeSingle<AppointmentDto>()

        val domain = dto.toDomain()
        val role = securePreferences.getString(SecurePreferences.KEY_USER_ROLE) ?: "patient"
        if (role != "doctor") {
            enrichWithDoctorInfo(listOf(domain)).first()
        } else {
            domain
        }
    }.onFailure {
        SecureLog.error("[Appointments] Failed fetching appointment", it)
    }

    override suspend fun updateAppointmentNotes(id: String, notes: String): Result<Unit> = runCatching {
        supabaseClient.postgrest
            .from("appointments")
            .update(mapOf("notes" to notes)) {
                filter { eq("id", id) }
            }
        Unit
    }.onFailure {
        SecureLog.error("[Appointments] Failed updating appointment notes", it)
    }

    override suspend fun updateAppointmentStatus(id: String, status: AppointmentStatus): Result<Unit> = runCatching {
        val wireStatus = when (status) {
            AppointmentStatus.PAYMENT_PENDING -> "payment_pending"
            AppointmentStatus.SCHEDULED -> "scheduled"
            AppointmentStatus.CONFIRMED -> "confirmed"
            AppointmentStatus.IN_PROGRESS -> "in_progress"
            AppointmentStatus.COMPLETED -> "completed"
            AppointmentStatus.CANCELLED -> "cancelled"
            AppointmentStatus.NO_SHOW -> "no_show"
        }
        supabaseClient.postgrest
            .from("appointments")
            .update(mapOf("status" to wireStatus)) {
                filter { eq("id", id) }
            }
        Unit
    }.onFailure {
        if (it is CancellationException) throw it
        SecureLog.error("[Appointments] Failed updating appointment status", it)
    }

    override suspend fun completeAppointmentForDoctor(id: String): Result<Unit> {
        return completeDoctorAppointment(
            fetchCurrentStatus = { fetchAppointmentStatusOrNull(id) },
            applyStatus = { targetStatus -> updateAppointmentStatus(id, targetStatus) },
        ).onFailure { error ->
            if (error is CancellationException) throw error
            SecureLog.error("[Appointments] Failed completing appointment for doctor", error)
        }
    }

    private suspend fun fetchAppointmentStatusOrNull(id: String): AppointmentStatus? {
        val row = supabaseClient.postgrest
            .from("appointments")
            .select(Columns.list("status")) {
                filter { eq("id", id) }
                limit(1)
            }
            .decodeSingleOrNull<AppointmentStatusOnlyDto>()
            ?: return null
        return parseKnownAppointmentStatus(row.status)
    }

    override suspend fun cancelAppointment(id: String): Result<Unit> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No user ID found")

        val appointment = getAppointmentById(id).getOrThrow()

        val currentStatus = appointment.status
        if (!AppointmentTransitionRules.isTransitionAllowed(currentStatus, AppointmentStatus.CANCELLED)) {
            throw IllegalStateException("Cannot cancel appointment with status $currentStatus")
        }

        supabaseClient.postgrest
            .from("appointments")
            .update(mapOf("status" to "cancelled")) {
                filter { eq("id", id) }
            }
        appointmentDao.clearAppointmentsForUser(userId)
        Unit
    }.onFailure {
        SecureLog.error("[Appointments] Failed canceling appointment", it)
    }

    override suspend fun rescheduleAppointment(
        id: String,
        newStartTime: String,
        newEndTime: String,
    ): Result<Unit> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No user ID found")

        val (newStart, newEnd) = AppointmentScheduleGuard.parseRescheduleWindow(newStartTime, newEndTime)
        if (newStart.isBefore(OffsetDateTime.now())) {
            throw IllegalStateException("No se puede reprogramar una cita en el pasado")
        }

        val appointment = getAppointmentById(id).getOrThrow()
        if (!AppointmentTransitionRules.isReschedulable(appointment.status)) {
            throw IllegalStateException("No se puede reprogramar una cita con estado ${appointment.status}")
        }
        val doctorId = appointment.doctorId ?: throw IllegalStateException("Cannot reschedule: no doctor assigned")

        val busy = runCatching {
            val params = buildJsonObject {
                put("p_doctor_id", doctorId)
                put("p_start_date", newStart.toLocalDate().minusDays(1).toString())
                put("p_end_date", newStart.toLocalDate().plusDays(1).toString())
            }
            supabaseClient.postgrest
                .rpc("get_doctor_busy_slots", params)
                .decodeList<DoctorBusySlotDto>()
        }.getOrElse { throw IllegalStateException("No se pudo confirmar la disponibilidad del médico", it) }

        val hasConflict = AppointmentScheduleGuard.hasConflict(
            newStart, newEnd, busy.map { it.startTime to it.endTime },
        )
        if (hasConflict) {
            throw SchedulingConflictException("SCHEDULING_CONFLICT")
        }

        try {
            supabaseClient.postgrest
                .from("appointments")
                .update(
                    mapOf(
                        "start_time" to newStartTime,
                        "end_time" to newEndTime,
                    ),
                ) {
                    filter { eq("id", id) }
                }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (SchedulingConflictException.isSchedulingConflict(e)) {
                throw SchedulingConflictException("SCHEDULING_CONFLICT", e)
            }
            throw e
        }
        appointmentDao.clearAppointmentsForUser(userId)
        Unit
    }.onFailure {
        if (it is CancellationException) throw it
        if (SchedulingConflictException.isSchedulingConflict(it)) {
            SecureLog.breadcrumb(
                "appointments.reschedule",
                "[Appointments] Slot already booked during reschedule (SCHEDULING_CONFLICT)",
            )
        } else {
            SecureLog.error("[Appointments] Failed rescheduling appointment", it)
        }
    }

    override suspend fun clearCachedAppointmentsForCurrentUser(): Result<Unit> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: return@runCatching
        appointmentDao.clearAppointmentsForUser(userId)
        securePreferences.remove(KEY_CACHED_RECORD_ID)
    }.onFailure {
        SecureLog.error("[Appointments] Failed clearing cached appointments", it)
    }

    override suspend fun getCareCountry(): Result<String?> = runCatching {
        val userId = requireNotNull(securePreferences.getString(SecurePreferences.KEY_USER_ID))
        supabaseClient.postgrest.from("patients")
            .select(Columns.list("care_country")) { filter { eq("user_id", userId) } }
            .decodeList<AppointmentPatientCareCountryDto>().firstOrNull()?.careCountry
    }

    override suspend fun selectCareCountry(country: String): Result<Unit> = runCatching {
        require(country == "AR" || country == "BR")
        val confirmed = supabaseClient.postgrest.rpc("set_my_care_country", buildJsonObject {
            put("p_country", country)
            put("p_expected_country", getCareCountry().getOrThrow())
        }).decodeAs<String>()
        check(confirmed == country) { "care_country_persist_confirmation_failed" }
    }

    private suspend fun patientDoctorDirectory(): List<DoctorBookingRowDto> =
        supabaseClient.postgrest.rpc("get_patient_doctor_directory").decodeList<DoctorBookingRowDto>()

    // Re-read the country-scoped directory when a selection may have outlived its presence window.
    private suspend fun isAgendaBookable(doctorId: String): Boolean {
        val row = patientDoctorDirectory().firstOrNull { it.id == doctorId } ?: return false
        return hasBookableAgenda(row.agendaPaused == true, row.hasRecentPresence, row.activityAt)
    }

    private suspend fun loadDoctorDirectory(): List<DoctorBookingInfo> {
        val country = getCareCountry().getOrThrow()
        check(country == "AR" || country == "BR") {
            "Seleccioná tu país de atención en Agenda / Selecione seu país de atendimento em Agenda"
        }
        // Do not fall back to unfiltered/inactive doctors if the active-only
        // query fails: this must surface as Result.failure.
        val doctors = patientDoctorDirectory()
        check(doctors.all { it.careCountry == country }) { "País de atención inconsistente" }
        if (doctors.isEmpty()) return emptyList()
        val profilesMap = doctors.associate { doctor ->
            doctor.userId to DoctorProfileBookingDto(
                userId = doctor.userId,
                firstName = doctor.firstName,
                lastName = doctor.lastName,
                avatarUrl = doctor.avatarUrl,
                sssValidationStatus = doctor.sssValidationStatus,
            )
        }

        val doctorIds = doctors.map { it.id }
        val specialtiesMap = if (doctorIds.isNotEmpty()) {
            try {
                supabaseClient.postgrest
                    .from("doctor_specialties")
                    .select(Columns.list("doctor_id", "specialty_name")) {
                        filter { isIn("doctor_id", doctorIds) }
                    }
                    .decodeList<DoctorSpecialtyBookingDto>()
                    .groupBy({ it.doctorId }, { it.specialtyName })
            } catch (e: Exception) {
                SecureLog.warn("[Appointments] Failed fetching doctor_specialties: ${e.message}")
                emptyMap()
            }
        } else emptyMap()

        val availabilityMap = if (doctorIds.isNotEmpty()) {
            try {
                val rawAvailabilities = supabaseClient.postgrest
                    .from("doctor_availability")
                    .select(Columns.list("doctor_id", "day_of_week", "start_time", "end_time", "is_active")) {
                        filter {
                            isIn("doctor_id", doctorIds)
                            eq("is_active", true)
                        }
                    }
                    .decodeList<DoctorAvailabilityDayDto>()

                rawAvailabilities
                    .groupBy { it.doctorId }
                    .filterValues { slots ->
                        val isFake = slots.size >= 7 && slots.all {
                            it.startTime.startsWith("00:00") && it.endTime.startsWith("23:59")
                        }
                        !isFake && slots.isNotEmpty()
                    }
                    .mapValues { entry ->
                        entry.value.map { it.dayOfWeek }.toSet()
                    }
            } catch (e: Exception) {
                SecureLog.warn("[Appointments] Failed fetching doctor availability days: ${e.message}")
                emptyMap()
            }
        } else emptyMap()

        return doctors.map { doc ->
            val profile = profilesMap[doc.userId]
            val firstName = profile?.firstName?.trim().orEmpty()
            val lastName = profile?.lastName?.trim().orEmpty()

            val rawName = when {
                firstName.isNotBlank() && lastName.isNotBlank() -> "$firstName $lastName"
                firstName.isNotBlank() -> firstName
                lastName.isNotBlank() -> lastName
                else -> ""
            }

            val fullName = rawName.ifBlank { "Médico Especialista" }

            val extraSpecs = specialtiesMap[doc.id].orEmpty()
            val rawSpecialty = doc.specialty?.takeIf { it.isNotBlank() }
                ?: extraSpecs.firstOrNull()
                ?: "Medicina General"
            val docSpecialty = if (rawSpecialty.equals("General", ignoreCase = true)) "Medicina General" else rawSpecialty

            val formattedLicense = formatDoctorCredential(doc.careCountry, doc.licenseType, doc.licenseNumber, doc.ufBrazil)

            val rawFee = doc.consultationFee
            // Same minor units as create-appointment-payment, including BRL amounts below 100.
            val normalizedFee = rawFee?.takeIf { it > 0 }?.div(100.0)

            val activeDays = availabilityMap[doc.id].orEmpty()

            DoctorBookingInfo(
                id = doc.id,
                userId = doc.userId,
                name = fullName,
                specialty = ClinicalWorkspaceLogic.localizeSpecialty(docSpecialty, country == "BR"),
                licenseNumber = formattedLicense,
                careCountry = doc.careCountry,
                consultationFee = normalizedFee,
                avatarUrl = profile?.avatarUrl?.takeIf { it.isNotBlank() },
                subspecialty = ClinicalWorkspaceLogic.localizeSpecialty(doc.subspecialty, country == "BR").ifBlank { null },
                availableSlots = emptyList(),
                availableDays = activeDays,
                sssValidationStatus = profile?.sssValidationStatus,
                rankPosition = doc.rankPosition,
                completedConsultations = doc.completedConsultations ?: 0,
                overallScore = doc.overallScore ?: 0.0,
                vademecumValidationsCount = doc.vademecumValidationsCount ?: 0,
                isVademecumValidator = doc.isVademecumValidator == true ||
                    (doc.vademecumValidationsCount ?: 0) > 0,
                lastSeenAt = doc.activityAt,
                hasRecentPresence = doc.hasRecentPresence,
                agendaPaused = doc.agendaPaused == true,
            )
        }
    }

    override suspend fun getAvailableDoctors(specialty: String?): Result<List<DoctorBookingInfo>> = runCatching {
        val (reachableDoctors, reachability) = filterDoctorsByRecentPresencePolicy(loadDoctorDirectory())
        SecureLog.info(
            "[AgendaPresence] Reachable doctors: ${reachability.reachableDoctors}/${reachability.totalDirectoryDoctors} " +
                "(recent=${reachability.withRecentPresence}, excluded=${reachability.pausedOrStaleDoctors}, window=${reachability.policyWindowDays}d)",
        )
        val doctorList = sortDoctorBookingInfos(reachableDoctors)

        if (!specialty.isNullOrBlank() && !specialty.equals("todas", ignoreCase = true) && !specialty.equals("all", ignoreCase = true)) {
            doctorList.filter { it.specialty.contains(specialty, ignoreCase = true) }
        } else {
            doctorList
        }
    }.onFailure {
        SecureLog.error("[Appointments] Failed fetching available doctors", it)
    }

    override suspend fun bookAppointment(
        doctorId: String,
        startTime: String,
        endTime: String,
        type: String,
        reason: String?,
        paymentRequired: Boolean,
    ): Result<Appointment> = runCatching {
        check(isAgendaBookable(doctorId)) { "appointments_error_booking" }
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?.takeIf { it.isNotBlank() }
            ?: supabaseClient.awaitAuthenticatedUserIdOrNull()
            ?: throw IllegalStateException("No authenticated user found")

        var patientId = runCatching {
            supabaseClient.postgrest.from("patients")
                .select(Columns.list("id")) { filter { eq("user_id", userId) } }
                .decodeSingleOrNull<AppointmentRecordIdDto>()?.id
        }.recoverCatching { initialLookupError ->
            SecureLog.warn("[Appointments] Initial patient lookup failed; retrying canonical user mapping")
            supabaseClient.postgrest.from("patients")
                .select(Columns.list("id")) { filter { eq("user_id", userId) } }
                .decodeSingleOrNull<AppointmentRecordIdDto>()
                ?.id
                ?: throw IllegalStateException(
                    "No canonical patients.id exists for the authenticated user",
                    initialLookupError,
                )
        }.getOrThrow()

        if (patientId == null) {
            // The initial lookup can race profile provisioning. Retry the canonical
            // auth.users.id -> patients.user_id relationship before attempting creation.
            patientId = runCatching {
                supabaseClient.postgrest.from("patients")
                    .insert(mapOf("user_id" to userId)) {
                        select(Columns.list("id"))
                    }
                    .decodeSingle<AppointmentRecordIdDto>().id
            }.recoverCatching { insertError ->
                SecureLog.warn("[Appointments] Patient profile insert failed; reloading canonical profile")
                supabaseClient.postgrest.from("patients")
                    .select(Columns.list("id")) {
                        filter { eq("user_id", userId) }
                    }
                    .decodeSingleOrNull<AppointmentRecordIdDto>()
                    ?.id
                    ?: throw IllegalStateException(
                        "No canonical patients.id exists for the authenticated user",
                        insertError,
                    )
            }.getOrThrow()
        }

        val roomId = "room-${UUID.randomUUID()}"

        val dto = try {
            supabaseClient.postgrest
                .from("appointments")
                .insert(
                    CreateAppointmentDto(
                        patientId = patientId,
                        doctorId = doctorId,
                        startTime = startTime,
                        endTime = endTime,
                        // Paid reservations remain invisible as confirmed until the payment
                        // backend confirms the wallet charge or Mercado Pago webhook.
                        status = if (paymentRequired) "payment_pending" else "scheduled",
                        type = type,
                        notes = reason,
                        meetingUrl = roomId,
                    )
                ) {
                    select(Columns.ALL)
                }
                .decodeSingle<AppointmentDto>()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (SchedulingConflictException.isSchedulingConflict(e)) {
                throw SchedulingConflictException("SCHEDULING_CONFLICT", e)
            }
            throw e
        }

        val domain = dto.toDomain()

        try {
            appointmentDao.insertAppointments(listOf(domain.toEntity(ownerUserId = userId)))
        } catch (e: Exception) {
            SecureLog.warn("[Appointments] Failed to cache appointment in Room: ${e.message}")
        }

        domain
    }.onFailure {
        if (it is CancellationException) throw it
        if (SchedulingConflictException.isSchedulingConflict(it)) {
            SecureLog.breadcrumb(
                "appointments.booking",
                "[Appointments] Slot already booked (SCHEDULING_CONFLICT)",
            )
        } else {
            SecureLog.error("[Appointments] Failed booking appointment", it)
        }
    }

    override suspend fun createDoctorAppointment(
        doctorId: String,
        patientId: String?,
        startTime: String,
        endTime: String,
        type: String,
        notes: String?,
        guestName: String?,
        guestPhone: String?,
    ): Result<Appointment> = runCatching {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?.takeIf { it.isNotBlank() }
            ?: supabaseClient.awaitAuthenticatedUserIdOrNull()
            ?: throw IllegalStateException("No authenticated user found")

        val formattedNotes = buildString {
            if (!guestName.isNullOrBlank()) {
                append("[INVITADO: ${guestName.trim()}")
                if (!guestPhone.isNullOrBlank()) {
                    append(" - Tel: ${guestPhone.trim()}")
                }
                append("] ")
            }
            if (!notes.isNullOrBlank()) {
                append(notes.trim())
            }
        }.trim().ifBlank { null }

        val roomId = "room-${UUID.randomUUID()}"

        val dto = try {
            supabaseClient.postgrest
                .from("appointments")
                .insert(
                    CreateAppointmentDto(
                        patientId = patientId,
                        doctorId = doctorId,
                        startTime = startTime,
                        endTime = endTime,
                        status = "confirmed",
                        type = type,
                        notes = formattedNotes,
                        meetingUrl = roomId,
                    )
                ) {
                    select(Columns.ALL)
                }
                .decodeSingle<AppointmentDto>()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (SchedulingConflictException.isSchedulingConflict(e)) {
                throw SchedulingConflictException("SCHEDULING_CONFLICT", e)
            }
            throw e
        }

        val domain = dto.toDomain()

        try {
            appointmentDao.insertAppointments(listOf(domain.toEntity(ownerUserId = userId)))
        } catch (e: Exception) {
            SecureLog.warn("[Appointments] Failed to cache doctor appointment in Room: ${e.message}")
        }

        domain
    }.onFailure {
        if (it is CancellationException) throw it
        if (SchedulingConflictException.isSchedulingConflict(it)) {
            SecureLog.breadcrumb(
                "appointments.doctor_create",
                "[Appointments] Slot already booked during doctor creation (SCHEDULING_CONFLICT)",
            )
        } else {
            SecureLog.error("[Appointments] Failed creating doctor appointment", it)
        }
    }

    override suspend fun getAvailableSlots(
        doctorId: String,
        date: String,
    ): Result<List<String>> = runCatching {
        if (!isAgendaBookable(doctorId)) return@runCatching emptyList()
        val targetDate = LocalDate.parse(date)
        val dayOfWeekInt = when (targetDate.dayOfWeek) {
            DayOfWeek.SUNDAY -> 0
            DayOfWeek.MONDAY -> 1
            DayOfWeek.TUESDAY -> 2
            DayOfWeek.WEDNESDAY -> 3
            DayOfWeek.THURSDAY -> 4
            DayOfWeek.FRIDAY -> 5
            DayOfWeek.SATURDAY -> 6
        }

        // 1. Check for specific date override in doctor_availability_overrides
        val override = try {
            supabaseClient.postgrest
                .from("doctor_availability_overrides")
                .select(Columns.ALL) {
                    filter {
                        eq("doctor_id", doctorId)
                        eq("override_date", date)
                    }
                }
                .decodeList<DoctorAvailabilityOverrideRowDto>()
                .firstOrNull()
        } catch (e: Exception) {
            SecureLog.warn("[Appointments] Failed fetching doctor availability overrides: ${e.message}")
            throw IllegalStateException("No se pudo confirmar la disponibilidad excepcional del profesional", e)
        }

        // If override explicitly marks day as not available (holiday, vacation, leave), return empty
        if (override != null && !override.isAvailable) {
            return@runCatching emptyList()
        }

        // 2. Resolve active time ranges: from override or weekly doctor_availability
        val timeRanges: List<DoctorAvailabilityRowDto> = if (override != null && override.isAvailable) {
            val start = override.startTime?.takeIf { it.isNotBlank() } ?: "09:00:00"
            val end = override.endTime?.takeIf { it.isNotBlank() } ?: "17:00:00"
            listOf(
                DoctorAvailabilityRowDto(
                    doctorId = doctorId,
                    dayOfWeek = dayOfWeekInt,
                    startTime = if (start.length == 5) "$start:00" else start,
                    endTime = if (end.length == 5) "$end:00" else end,
                    slotDuration = 30,
                    isActive = true,
                )
            )
        } else {
            val weeklyAvailabilities = try {
                supabaseClient.postgrest
                    .from("doctor_availability")
                    .select(Columns.ALL) {
                        filter {
                            eq("doctor_id", doctorId)
                            eq("day_of_week", dayOfWeekInt)
                            eq("is_active", true)
                        }
                    }
                    .decodeList<DoctorAvailabilityRowDto>()
            } catch (e: Exception) {
                SecureLog.warn("[Appointments] Failed fetching doctor availability: ${e.message}")
                throw IllegalStateException("No se pudo consultar la agenda semanal del profesional", e)
            }

            // Exclude fake 24/7 preset (7 days, 00:00 to 23:59)
            val isFake = weeklyAvailabilities.all {
                it.startTime.startsWith("00:00") && it.endTime.startsWith("23:59")
            }
            if (isFake) emptyList() else weeklyAvailabilities
        }

        // If no availability configured for this day, doctor does NOT work. Return empty.
        if (timeRanges.isEmpty()) {
            return@runCatching emptyList()
        }

        // 3. Fetch busy ranges (appointments already booked).
        // Query [targetDate - 1, targetDate + 1] because get_doctor_busy_slots filters by UTC
        // dates while AR/BR (-03:00) evening slots roll over into the next UTC calendar day.
        val busyRanges = try {
            val params = buildJsonObject {
                put("p_doctor_id", doctorId)
                put("p_start_date", targetDate.minusDays(1).toString())
                put("p_end_date", targetDate.plusDays(1).toString())
            }
            supabaseClient.postgrest
                .rpc("get_doctor_busy_slots", params)
                .decodeList<DoctorBusySlotDto>()
        } catch (e: Exception) {
            SecureLog.warn("[Appointments] Failed calling get_doctor_busy_slots: ${e.message}")
            throw IllegalStateException("No se pudieron verificar los turnos ocupados del profesional", e)
        }

        val argZone = ZoneId.of("America/Argentina/Buenos_Aires")
        val generatedSlots = AppointmentScheduleGuard.generateAvailableSlots(
            targetDate = targetDate,
            windows = timeRanges.map { avail ->
                AppointmentScheduleGuard.AvailabilityWindow(
                    startTime = avail.startTime,
                    endTime = avail.endTime,
                    slotDurationMinutes = avail.slotDuration,
                )
            },
            busyIntervals = busyRanges.map { it.startTime to it.endTime },
            zone = argZone,
            bookingDurationMinutes = DEFAULT_APPOINTMENT_BOOKING_DURATION_MINUTES,
        )

        val nowInArg = ZonedDateTime.now(argZone)
        val filtered = if (targetDate == nowInArg.toLocalDate()) {
            val currentHour = nowInArg.hour
            val currentMin = nowInArg.minute
            generatedSlots.filter { slot ->
                val parts = slot.split(":")
                val h = parts.getOrNull(0)?.toIntOrNull() ?: 0
                val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
                h > currentHour || (h == currentHour && m > currentMin + 15)
            }
        } else {
            generatedSlots
        }

        filtered.distinct().sorted()
    }.onFailure {
        SecureLog.error("[Appointments] Failed fetching available slots", it)
    }

    private suspend fun enrichWithDoctorInfo(appointments: List<Appointment>): List<Appointment> {
        if (appointments.isEmpty()) return emptyList()
        // Keep the credential and country checks, but a pause must never hide existing appointments.
        val doctors = loadDoctorDirectory().associateBy { it.id }
        return appointments.mapNotNull { appointment ->
            val doctor = appointment.doctorId?.let { doctors[it] } ?: return@mapNotNull null
            appointment.copy(
                doctorName = doctor.name,
                doctorSpecialty = doctor.specialty,
                doctorAvatarUrl = doctor.avatarUrl,
                doctorFee = doctor.consultationFee,
                doctorLicenseNumber = doctor.licenseNumber,
            )
        }
    }

    /**
     * Reconciles local appointment status against the backend payment ledger.
     * If a turno is PAYMENT_PENDING or SCHEDULED but its appointment_payment is
     * already 'approved' (e.g. the MercadoPago webhook arrived after Android's
     * 60s polling window expired), it is promoted locally to CONFIRMED so the UI
     * reflects the true backend state on next load.
     */
    private suspend fun reconcileApprovedPayments(appointments: List<Appointment>): List<Appointment> {
        val reconcilable = appointments.filter { apt ->
            apt.status == AppointmentStatus.PAYMENT_PENDING || apt.status == AppointmentStatus.SCHEDULED
        }
        if (reconcilable.isEmpty()) return appointments

        val approvedIds = runCatching {
            val pendingIds = reconcilable.map { it.id }
            val statuses = supabaseClient.postgrest
                .from("appointment_payments")
                .select(Columns.list("appointment_id", "status")) {
                    filter {
                        isIn("appointment_id", pendingIds)
                    }
                }
                .decodeList<AppointmentPaymentIdStatusDto>()
                .filter { it.status == "approved" }
                .map { it.appointmentId }
                .toSet()
            statuses
        }.onFailure { e ->
            SecureLog.warn("[Appointments] Failed reconciling approved payments: ${e.message}")
        }.getOrDefault(emptySet())

        if (approvedIds.isEmpty()) return appointments

        return appointments.map { apt ->
            if ((apt.status == AppointmentStatus.PAYMENT_PENDING || apt.status == AppointmentStatus.SCHEDULED) &&
                apt.id in approvedIds
            ) {
                apt.copy(status = AppointmentStatus.CONFIRMED)
            } else {
                apt
            }
        }
    }

    override suspend fun createAppointmentPayment(
        appointmentId: String,
    ): Result<AppointmentPaymentExecution> = runCatching {
        val payload = buildJsonObject {
            put("appointmentId", appointmentId)
        }
        val text = supabaseClient.invokeEdgeFunctionJson("create-appointment-payment", payload)
        val json = Json { ignoreUnknownKeys = true }
        val dto = json.decodeFromString<AppointmentPaymentResponseDto>(text)
        AppointmentPaymentExecution(
            status = dto.status,
            checkoutUrl = dto.checkoutUrl,
            amountCents = dto.externalAmountCents ?: dto.amountCents,
            totalAmountCents = dto.totalAmountCents,
            walletAppliedCents = dto.walletAppliedCents ?: 0L,
            externalAmountCents = dto.externalAmountCents ?: dto.amountCents,
            currency = dto.currency,
            paymentSource = dto.paymentSource,
        )
    }

    override suspend fun submitAppointmentBricksPayment(
        appointmentId: String,
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> = withContext(Dispatchers.IO) {
        runCatching {
            require(appointmentId.isNotBlank()) { "appointment_not_found" }
            require(idempotencyKey.matches(Regex("^[A-Za-z0-9_-]{16,96}$"))) {
                "invalid_bricks_idempotency_key"
            }
            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException("Sesión expirada. Volvé a iniciar sesión para pagar el turno.")

            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val payload = buildJsonObject {
                put("currency", "ARS")
                put("idempotencyKey", idempotencyKey)
                put("formData", formData.toSafeJsonObject())
            }.toString()

            val request = Request.Builder()
                .url("$baseUrl/api/patients/appointments/$appointmentId/payment/bricks")
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            bricksHttpClient.newCall(request).execute().use { response ->
                val rawBody = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val code = parseSafeBricksErrorCode(rawBody)
                    val suffix = if (code != null) " [$code]" else ""
                    throw IllegalStateException("No se pudo procesar el pago del turno (HTTP ${response.code})$suffix")
                }
                parseBricksSubmissionResponse(rawBody)
            }
        }.onFailure { err ->
            SecureLog.warn("[AppointmentRepository] submitAppointmentBricksPayment failed: ${err.message}")
        }
    }

    override suspend fun getAppointmentPaymentStatus(
        appointmentId: String,
    ): Result<String?> = runCatching {
        val result = supabaseClient.postgrest
            .from("appointment_payments")
            .select(Columns.list("status")) {
                filter { eq("appointment_id", appointmentId) }
                limit(1)
            }
            .decodeList<AppointmentPaymentStatusDto>()
            .firstOrNull()
            ?.status
        result
    }
}

@Serializable
private data class AppointmentRecordIdDto(val id: String)

@Serializable
private data class AppointmentDto(
    val id: String,
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("doctor_id") val doctorId: String? = null,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String? = null,
    @SerialName("duration_minutes") val durationMinutes: Int? = null,
    val type: String? = null,
    val status: String,
    val notes: String? = null,
    @SerialName("meeting_url") val meetingUrl: String? = null,
) {
    fun toDomain() = Appointment(
        id = id,
        patientId = patientId,
        doctorId = doctorId,
        startTime = startTime,
        endTime = endTime,
        durationMinutes = durationMinutes,
        type = parseType(type),
        status = parseStatus(status),
        notes = notes,
        meetingUrl = meetingUrl,
    )

    private fun parseType(raw: String?): AppointmentType = when (raw?.lowercase()) {
        "consultation" -> AppointmentType.CONSULTATION
        "follow_up" -> AppointmentType.FOLLOW_UP
        "emergency" -> AppointmentType.EMERGENCY
        "telemedicine" -> AppointmentType.TELEMEDICINE
        "lab_test" -> AppointmentType.LAB_TEST
        "checkup" -> AppointmentType.CHECKUP
        else -> AppointmentType.CONSULTATION
    }

    private fun parseStatus(raw: String): AppointmentStatus = when (raw.lowercase()) {
        "payment_pending" -> AppointmentStatus.PAYMENT_PENDING
        "scheduled" -> AppointmentStatus.SCHEDULED
        "confirmed" -> AppointmentStatus.CONFIRMED
        "in_progress" -> AppointmentStatus.IN_PROGRESS
        "completed" -> AppointmentStatus.COMPLETED
        "cancelled" -> AppointmentStatus.CANCELLED
        "no_show" -> AppointmentStatus.NO_SHOW
        else -> AppointmentStatus.SCHEDULED
    }
}

@Serializable
private data class AppointmentStatusOnlyDto(
    val status: String? = null,
)

@Serializable
private data class AppointmentPaymentResponseDto(
    val ok: Boolean = false,
    val status: String = "pending",
    @SerialName("payment_source") val paymentSource: String? = null,
    @SerialName("checkout_url") val checkoutUrl: String? = null,
    @SerialName("preference_id") val preferenceId: String? = null,
    @SerialName("appointment_payment_id") val appointmentPaymentId: String? = null,
    @SerialName("amount_cents") val amountCents: Long? = null,
    @SerialName("total_amount_cents") val totalAmountCents: Long? = null,
    @SerialName("wallet_applied_cents") val walletAppliedCents: Long? = null,
    @SerialName("external_amount_cents") val externalAmountCents: Long? = null,
    val currency: String? = null,
)

private val bricksResponseJson = Json { ignoreUnknownKeys = true }

internal fun parseBricksSubmissionResponse(rawBody: String): BricksSubmissionResult {
    val root = runCatching { bricksResponseJson.parseToJsonElement(rawBody).jsonObject }.getOrNull()
        ?: throw IllegalStateException("Respuesta inválida del servidor de pagos")
    val payload = root["data"]?.let { it as? JsonObject } ?: root
    val status = payload["status"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException("Estado de pago ausente en la respuesta del servidor")
    val amountCents = payload["amountCents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull()
    return BricksSubmissionResult(
        status = status,
        paymentId = payload["paymentId"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
        amountCents = amountCents,
        totalAmountCents = payload["totalAmountCents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull(),
        walletAppliedCents = payload["walletAppliedCents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: 0L,
        externalAmountCents = payload["externalAmountCents"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: amountCents,
        walletReleased = payload["walletReleased"]?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull() ?: false,
        currency = payload["currency"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() } ?: "ARS",
        fundedByCredit = payload["fundedByCredit"]?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull() ?: false,
        reconciled = payload["reconciled"]?.jsonPrimitive?.contentOrNull?.toBooleanStrictOrNull() ?: false,
    )
}

internal fun parseSafeBricksErrorCode(rawBody: String): String? {
    val root = runCatching { bricksResponseJson.parseToJsonElement(rawBody).jsonObject }.getOrNull()
        ?: return null
    val err = root["error"]
    val candidates = listOfNotNull(
        (err as? JsonObject)?.get("message")?.jsonPrimitive?.contentOrNull,
        (err as? JsonObject)?.get("code")?.jsonPrimitive?.contentOrNull,
        runCatching { err?.jsonPrimitive?.contentOrNull }.getOrNull(),
        root["message"]?.jsonPrimitive?.contentOrNull,
    )
    return candidates
        .map { it.trim().lowercase(java.util.Locale.ROOT) }
        .firstOrNull { Regex("^[a-z][a-z0-9_]{2,80}$").matches(it) }
}

@Serializable
private data class AppointmentPaymentStatusDto(
    val status: String,
)

@Serializable
private data class AppointmentPaymentIdStatusDto(
    @SerialName("appointment_id") val appointmentId: String,
    val status: String,
)


@Serializable
private data class DoctorBookingRowDto(
    @SerialName("license_type") val licenseType: String? = null,
    @SerialName("uf_brazil") val ufBrazil: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("sss_validation_status") val sssValidationStatus: String? = null,
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("license_number") val licenseNumber: String? = null,
    val specialty: String? = null,
    val subspecialty: String? = null,
    @SerialName("consultation_fee") val consultationFee: Double? = null,
    val active: Boolean = true,
    @SerialName("rank_position") val rankPosition: Int? = null,
    @SerialName("completed_consultations") val completedConsultations: Int? = null,
    @SerialName("overall_score") val overallScore: Double? = null,
    @SerialName("vademecum_validations_count") val vademecumValidationsCount: Int? = null,
    @SerialName("is_vademecum_validator") val isVademecumValidator: Boolean? = null,
    @SerialName("last_seen_at") val lastSeenAt: String? = null,
    @SerialName("presence_last_seen_at") val presenceLastSeenAt: String? = null,
    @SerialName("has_recent_presence") val hasRecentPresence: Boolean? = null,
    @SerialName("agenda_paused") val agendaPaused: Boolean? = null,
) {
    // #1429 returns the latest qualifying activity in last_seen_at, including explicit reconfirmation.
    val activityAt: String? get() = lastSeenAt ?: presenceLastSeenAt
}

@Serializable
private data class DoctorProfileBookingDto(
    @SerialName("user_id") val userId: String,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("sss_validation_status") val sssValidationStatus: String? = null,
)

@Serializable
private data class DoctorSpecialtyBookingDto(
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("specialty_name") val specialtyName: String,
)

@Serializable
private data class CreateAppointmentDto(
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String,
    val status: String = "scheduled",
    val type: String = "telemedicine",
    val notes: String? = null,
    @SerialName("meeting_url") val meetingUrl: String? = null,
)

@Serializable
private data class DoctorAvailabilityRowDto(
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("day_of_week") val dayOfWeek: Int,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String,
    @SerialName("slot_duration") val slotDuration: Int = 30,
    @SerialName("is_active") val isActive: Boolean = true,
)

@Serializable
private data class DoctorAvailabilityOverrideRowDto(
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("override_date") val overrideDate: String,
    @SerialName("is_available") val isAvailable: Boolean = false,
    @SerialName("start_time") val startTime: String? = null,
    @SerialName("end_time") val endTime: String? = null,
)

@Serializable
private data class DoctorAvailabilityDayDto(
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("day_of_week") val dayOfWeek: Int,
    @SerialName("start_time") val startTime: String = "",
    @SerialName("end_time") val endTime: String = "",
    @SerialName("is_active") val isActive: Boolean = true,
)

@Serializable
private data class DoctorBusySlotDto(
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String,
)

@Serializable
private data class AppointmentPatientCareCountryDto(@SerialName("care_country") val careCountry: String? = null)

