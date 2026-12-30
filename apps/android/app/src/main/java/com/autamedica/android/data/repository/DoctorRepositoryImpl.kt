package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.DoctorAvailabilitySlot
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.data.remote.awaitAuthenticatedUserIdOrNull
import com.autamedica.android.data.remote.currentAuthenticatedUserIdOrNull
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorCredentialFile
import com.autamedica.android.domain.model.DoctorProfileMissingException
import kotlinx.coroutines.withTimeoutOrNull
import com.autamedica.android.domain.model.DoctorStats
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.PatientDetail
import com.autamedica.android.domain.model.InvalidPatientReferenceException
import com.autamedica.android.domain.model.PatientNotAssignedException
import com.autamedica.android.domain.model.PatientNotFoundOrUnauthorizedException
import com.autamedica.android.domain.model.PatientSummary
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.Period
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DoctorRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
) : DoctorRepository {

    override suspend fun getDoctorProfile(userId: String): Result<DoctorProfile> = runCatching {
        supabaseClient.readOwnDoctorProfile(userId)
    }.onFailure {
        if (it is CancellationException) throw it
        // PostgREST errors may include row contents and private URLs.
        if (it !is DoctorProfileMissingException) SecureLog.warn("[DoctorRepo] Professional identity unavailable")
    }

    override suspend fun getDoctorStats(doctorId: String): Result<DoctorStats> {
        var sessionUserId: String? = null
        return runCatching {
            if (doctorId.isBlank()) {
                throw DoctorStatsSessionUnavailableException("doctor_id_blank")
            }
            val activeUserId = supabaseClient.awaitAuthenticatedUserIdOrNull()
                ?: throw DoctorStatsSessionUnavailableException("doctor_stats_unauthenticated")
            sessionUserId = activeUserId

            // The clinic's local calendar day, not midnight UTC.
            val localZone = ZoneId.systemDefault()
            val today = LocalDate.now(localZone)
            val todayStartIso = today.atStartOfDay(localZone).toOffsetDateTime()
                .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
            val weekStartIso = today.minusDays(6).atStartOfDay(localZone).toOffsetDateTime()
                .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
            val now = Instant.now()

            // Use a single lower-bound filter per column so supabase-kt never drops an upper-bound
            // filter on the same column; exact [todayStart, todayEnd) and [weekStart, todayEnd)
            // windows are enforced locally in computeDoctorStats().
            val appointmentsFromWeekStart = executeAuthenticatedStatsQuery(activeUserId) {
                supabaseClient.postgrest
                    .from("appointments")
                    .select(Columns.list("id", "status", "start_time")) {
                        filter {
                            eq("doctor_id", doctorId)
                            gte("start_time", weekStartIso)
                        }
                    }
                    .decodeList<DoctorStatsAppointmentDto>()
                    .map { DoctorStatsAppointmentSample(id = it.id, status = it.status, startTime = it.startTime) }
            }

            val completedDispatchesFromToday = executeAuthenticatedStatsQuery(activeUserId) {
                supabaseClient.postgrest
                    .from("pharmacy_dispatch_requests")
                    .select(Columns.list("id", "call_ended_at")) {
                        filter {
                            eq("assigned_doctor_id", doctorId)
                            eq("status", "completed")
                            gte("call_ended_at", todayStartIso)
                        }
                    }
                    .decodeList<DoctorStatsDispatchDto>()
                    .map { DoctorStatsDispatchSample(id = it.id, callEndedAt = it.callEndedAt) }
            }

            // Total unique patients across doctor_patient, active patient_care_team, and appointments
            val totalPatients = executeAuthenticatedStatsQuery(activeUserId) {
                resolveDoctorPatientIds(doctorId).size
            }

            ensureDoctorStatsSession(activeUserId)

            computeDoctorStats(
                appointments = appointmentsFromWeekStart,
                completedDispatches = completedDispatchesFromToday,
                totalPatients = totalPatients,
                today = today,
                now = now,
                zone = localZone,
            )
        }.onFailure { error ->
            when (
                classifyDoctorStatsFailure(
                    error = error,
                    expectedUserId = sessionUserId,
                    currentUserId = supabaseClient.currentAuthenticatedUserIdOrNull(),
                )
            ) {
                DoctorStatsFailureKind.CANCELLED -> throw error
                DoctorStatsFailureKind.SESSION_CHANGED -> {
                    SecureLog.breadcrumb(
                        "DoctorRepo",
                        "Skipped doctor stats fetch without active authenticated session",
                    )
                }
                DoctorStatsFailureKind.AUTH_EXPIRED -> {
                    SecureLog.warn("[DoctorRepo] Doctor stats session expired", error)
                }
                DoctorStatsFailureKind.UNEXPECTED -> {
                    SecureLog.error("[DoctorRepo] Failed fetching doctor stats", error)
                }
            }
        }
    }

    private fun ensureDoctorStatsSession(expectedUserId: String) {
        if (supabaseClient.currentAuthenticatedUserIdOrNull() != expectedUserId) {
            throw DoctorStatsSessionUnavailableException("doctor_session_changed")
        }
    }

    private suspend fun <T> executeAuthenticatedStatsQuery(
        expectedUserId: String,
        block: suspend () -> T,
    ): T {
        ensureDoctorStatsSession(expectedUserId)
        val result = try {
            block()
        } catch (error: Exception) {
            if (error is CancellationException && error !is TimeoutCancellationException) {
                throw error
            }
            if (supabaseClient.currentAuthenticatedUserIdOrNull() != expectedUserId) {
                throw DoctorStatsSessionUnavailableException("doctor_session_changed")
            }
            if (!isExpiredJwtRestFailure(error)) {
                throw error
            }
            val hasRefreshToken = supabaseClient.auth.currentSessionOrNull()
                ?.refreshToken
                ?.isNotBlank() == true
            if (!hasRefreshToken) {
                throw DoctorStatsSessionUnavailableException("doctor_session_expired")
            }
            val refreshed = try {
                supabaseClient.auth.refreshCurrentSession()
                true
            } catch (refreshError: Exception) {
                if (refreshError is CancellationException && refreshError !is TimeoutCancellationException) {
                    throw refreshError
                }
                false
            }
            if (!refreshed || supabaseClient.currentAuthenticatedUserIdOrNull() != expectedUserId) {
                throw DoctorStatsSessionUnavailableException("doctor_session_refresh_failed")
            }
            block()
        }
        ensureDoctorStatsSession(expectedUserId)
        return result
    }

    override suspend fun getDoctorPatients(doctorId: String): Result<List<PatientSummary>> = runCatching {
        // Unified patient IDs across doctor_patient, patient_care_team, and non-cancelled appointments
        val patientIds = resolveDoctorPatientIds(doctorId)

        if (patientIds.isEmpty()) return@runCatching emptyList()

        // Get patient details with profile info
        val patients = supabaseClient.postgrest
            .from("patients")
            .select(Columns.list("id", "user_id", "birth_date", "gender")) {
                filter { isIn("id", patientIds) }
            }
            .decodeList<PatientDto>()

        // Get profile info for each patient
        val userIds = patients.mapNotNull { it.userId }
        val profiles = if (userIds.isNotEmpty()) {
            supabaseClient.postgrest
                .from("profiles")
                .select(Columns.list("user_id", "first_name", "last_name", "avatar_url")) {
                    filter { isIn("user_id", userIds) }
                }
                .decodeList<DoctorPatientProfileDto>()
                .associateBy { it.userId }
        } else emptyMap()

        // Get last appointment for each patient
        val appointments = supabaseClient.postgrest
            .from("appointments")
            .select(Columns.list("patient_id", "start_time", "status")) {
                filter {
                    eq("doctor_id", doctorId)
                    isIn("patient_id", patientIds)
                }
                order("start_time", Order.DESCENDING)
            }
            .decodeList<PatientAppointmentDto>()

        val lastAppointmentMap = appointments
            .filter { it.status != "cancelled" }
            .groupBy { it.patientId }
            .mapValues { (_, appts) ->
                val nowDt = OffsetDateTime.now()
                val past = appts.filter {
                    try {
                        OffsetDateTime.parse(it.startTime).isBefore(nowDt)
                    } catch (_: Exception) { false }
                }
                val future = appts.filter {
                    try {
                        OffsetDateTime.parse(it.startTime).isAfter(nowDt)
                    } catch (_: Exception) { false }
                }
                past.firstOrNull()?.startTime to future.lastOrNull()?.startTime
            }

        patients.map { patient ->
            val profile = profiles[patient.userId]
            val (lastAppt, nextAppt) = lastAppointmentMap[patient.id] ?: (null to null)
            val apptCount = appointments.count { it.patientId == patient.id && it.status != "cancelled" }

            PatientSummary(
                id = patient.id,
                userId = patient.userId ?: "",
                firstName = profile?.firstName ?: "",
                lastName = profile?.lastName ?: "",
                avatarUrl = profile?.avatarUrl,
                birthDate = patient.birthDate,
                gender = patient.gender,
                lastAppointment = lastAppt,
                nextAppointment = nextAppt,
                appointmentCount = apptCount,
            )
        }.sortedByDescending { it.appointmentCount }
    }.onFailure {
        SecureLog.error("[DoctorRepo] Failed fetching doctor patients", it)
    }

    override suspend fun getPatientDetail(doctorId: String, patientId: String): Result<PatientDetail> = runCatching {
        if (doctorId.isBlank() || patientId.isBlank()) {
            throw InvalidPatientReferenceException()
        }

        // Require an authorized doctor-patient relationship across doctor_patient,
        // active patient_care_team, or non-cancelled appointments.
        if (!hasDoctorPatientRelationship(doctorId, patientId)) {
            throw PatientNotAssignedException()
        }

        // RLS remains the authority. Decode a list so an RLS-filtered/missing row
        // is classified as not found or unauthorized rather than a decoder crash.
        val patient = supabaseClient.postgrest
            .from("patients")
            .select(Columns.ALL) {
                filter { eq("id", patientId) }
            }
            .decodeList<PatientFullDto>()
            .firstOrNull() ?: throw PatientNotFoundOrUnauthorizedException()

        // A linked patient can still have an incomplete profile. Treat that as
        // optional identity data, not as a fatal failure of the clinical record.
        val profile = patient.userId?.let { uid ->
            supabaseClient.postgrest
                .from("profiles")
                .select(Columns.list("user_id", "first_name", "last_name", "avatar_url", "phone", "email")) {
                    filter { eq("user_id", uid) }
                }
                .decodeList<PatientProfileFullDto>()
                .firstOrNull()
        }

        // Keep history scoped to this doctor-patient pair.
        val appointments = supabaseClient.postgrest
            .from("appointments")
            .select(Columns.list(
                "id", "patient_id", "doctor_id", "start_time", "end_time",
                "duration_minutes", "type", "status", "notes", "meeting_url",
            )) {
                filter {
                    eq("doctor_id", doctorId)
                    eq("patient_id", patientId)
                }
                order("start_time", Order.DESCENDING)
            }
            .decodeList<AppointmentFullDto>()

        val nowDt = OffsetDateTime.now()
        val pastAppointments = appointments.filter {
            try {
                OffsetDateTime.parse(it.startTime).isBefore(nowDt)
            } catch (_: Exception) { true }
        }
        val futureAppointments = appointments.filter {
            try {
                OffsetDateTime.parse(it.startTime).isAfter(nowDt)
            } catch (_: Exception) { false }
        }

        PatientDetail(
            id = patient.id,
            userId = patient.userId ?: "",
            firstName = profile?.firstName.orEmpty(),
            lastName = profile?.lastName.orEmpty(),
            avatarUrl = profile?.avatarUrl,
            email = profile?.email,
            phone = profile?.phone,
            birthDate = patient.birthDate,
            gender = patient.gender,
            bloodType = patient.bloodType,
            allergies = normalizePatientAllergies(patient.allergies),
            appointmentHistory = appointments.map { it.toDomain() },
            totalAppointments = appointments.count { it.status != "cancelled" },
            lastAppointment = pastAppointments.firstOrNull()?.startTime,
            nextAppointment = futureAppointments.lastOrNull()?.startTime,
        )
    }.onFailure {
        SecureLog.warn("[DoctorRepo] Patient detail load failed")
    }

    override suspend fun getDoctorAvailability(doctorId: String): Result<List<DoctorAvailabilitySlot>> = runCatching {
        val dtos = supabaseClient.postgrest
            .from("doctor_availability")
            .select(Columns.ALL) {
                filter {
                    eq("doctor_id", doctorId)
                    eq("is_active", true)
                }
                order("day_of_week", Order.ASCENDING)
                order("start_time", Order.ASCENDING)
            }
            .decodeList<DoctorAvailabilityDto>()

        // Check if fake 24/7 preset exists (matching Web: 7 days, 00:00 to 23:59)
        val isFake = dtos.size >= 7 && dtos.all {
            it.startTime.startsWith("00:00") && it.endTime.startsWith("23:59")
        }
        if (isFake) emptyList() else dtos.map { it.toDomain() }
    }.onFailure {
        SecureLog.error("[DoctorRepo] Failed fetching doctor availability", it)
    }

    override suspend fun saveDoctorAvailability(
        doctorId: String,
        slots: List<DoctorAvailabilitySlot>,
    ): Result<Unit> = runCatching {
        // Delete existing availability for this doctor
        supabaseClient.postgrest
            .from("doctor_availability")
            .delete {
                filter { eq("doctor_id", doctorId) }
            }

        // Insert new slots
        if (slots.isNotEmpty()) {
            val insertRows = slots.map { s ->
                DoctorAvailabilityDto(
                    doctorId = doctorId,
                    dayOfWeek = s.dayOfWeek,
                    startTime = if (s.startTime.length == 5) "${s.startTime}:00" else s.startTime,
                    endTime = if (s.endTime.length == 5) "${s.endTime}:00" else s.endTime,
                    slotDuration = s.slotDuration,
                    location = s.location,
                    isActive = s.isActive,
                )
            }
            supabaseClient.postgrest
                .from("doctor_availability")
                .insert(insertRows)
        }
        Unit
    }.onFailure {
        SecureLog.error("[DoctorRepo] Failed saving doctor availability", it)
    }

    override suspend fun getPatientClinicalContext(patientId: String): Result<PatientClinicalContext> = runCatching {
        val patientRow = runCatching {
            supabaseClient.postgrest
                .from("patients")
                .select(Columns.list("id", "user_id", "birth_date", "gender", "blood_type", "allergies")) {
                    filter { eq("id", patientId) }
                    limit(1)
                }
                .decodeSingleOrNull<PatientFullDto>()
        }.getOrNull()

        val resolvedAgeYears = patientRow?.birthDate
            ?.take(10)
            ?.let { raw -> runCatching { LocalDate.parse(raw) }.getOrNull() }
            ?.let { dob -> Period.between(dob, LocalDate.now()).years.takeIf { it in 0..130 } }
        val patientAllergies: List<String> = normalizePatientAllergies(patientRow?.allergies)
            ?.split(",")
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
            ?.distinct()
            .orEmpty()

        val anamnesisList = supabaseClient.postgrest
            .from("anamnesis")
            .select(Columns.ALL) {
                filter { eq("patient_id", patientId) }
                order("updated_at", Order.DESCENDING)
                limit(1)
            }
            .decodeList<AnamnesisContextDto>()

        val anamnesis = anamnesisList.firstOrNull()
            ?: return@runCatching PatientClinicalContext(
                hasAnamnesis = false,
                allergies = patientAllergies,
                ageYears = resolvedAgeYears,
                gender = patientRow?.gender,
            )

        val sections = supabaseClient.postgrest
            .from("anamnesis_sections")
            .select(Columns.ALL) {
                filter { eq("anamnesis_id", anamnesis.id) }
            }
            .decodeList<AnamnesisContextSectionDto>()

        var chiefComplaint: String? = null
        var presentIllness: String? = null
        val allergies = patientAllergies.toMutableList()
        var medications: String? = null
        val chronicDiseases = mutableListOf<String>()
        val pathologicalHistory = mutableListOf<String>()
        val physiologicalHistory = mutableListOf<String>()
        val familyHistory = mutableListOf<String>()

        fun isMeaningfulValue(value: String): Boolean {
            val trimmed = value.trim()
            if (trimmed.isBlank()) return false
            val lower = trimmed.lowercase()
            return !lower.contains("no documentado") &&
                !lower.contains("niega") &&
                !lower.contains("sin antecedentes") &&
                !lower.contains("não informado") &&
                !lower.contains("nao informado") &&
                !lower.contains("sem antecedentes") &&
                lower != "nega" &&
                lower != "nenhum" &&
                lower != "nenhuma" &&
                lower != "ninguno" &&
                lower != "ninguna" &&
                lower != "no" &&
                lower != "não" &&
                lower != "nao"
        }

        for (sec in sections) {
            val sectionName = sec.section.lowercase()
            val stringValues = sec.data.values.mapNotNull {
                runCatching { it.jsonPrimitive.contentOrNull }.getOrNull()?.trim()
            }

            when {
                sectionName.contains("motivo") || sectionName.contains("queixa") -> {
                    val complaint = stringValues.firstOrNull { isMeaningfulValue(it) }
                    if (complaint != null && chiefComplaint == null) {
                        chiefComplaint = complaint
                    }
                }
                sectionName.contains("enfermedad_actual") ||
                    sectionName.contains("enfermedad actual") ||
                    sectionName.contains("doenca_atual") ||
                    sectionName.contains("doença atual") ||
                    sectionName.contains("sintoma") ||
                    sectionName.contains("síntoma") -> {
                    val illness = stringValues.filter { isMeaningfulValue(it) }.joinToString(" · ")
                    if (illness.isNotBlank() && presentIllness == null) {
                        presentIllness = illness
                    }
                }
                sectionName.contains("alergia") -> {
                    stringValues.forEach { valStr ->
                        if (isMeaningfulValue(valStr)) {
                            allergies.addAll(valStr.split(",").map { it.trim() }.filter { isMeaningfulValue(it) })
                        }
                    }
                }
                sectionName.contains("medicamento") || sectionName.contains("medication") || sectionName.contains("medicac") -> {
                    val medStr = stringValues.firstOrNull { isMeaningfulValue(it) }
                    if (medStr != null && medications == null) {
                        medications = medStr
                    }
                }
                sectionName.contains("familiar") || sectionName.contains("heredo") -> {
                    stringValues.forEach { valStr ->
                        if (isMeaningfulValue(valStr)) {
                            familyHistory.addAll(valStr.split(",").map { it.trim() }.filter { isMeaningfulValue(it) })
                        }
                    }
                }
                sectionName.contains("fisiolog") || sectionName.contains("habito") || sectionName.contains("hábito") || sectionName.contains("estilo") || sectionName.contains("lifestyle") -> {
                    stringValues.forEach { valStr ->
                        if (isMeaningfulValue(valStr)) {
                            physiologicalHistory.addAll(valStr.split(",").map { it.trim() }.filter { isMeaningfulValue(it) })
                        }
                    }
                }
                sectionName.contains("enfermedad") ||
                    sectionName.contains("patolog") ||
                    sectionName.contains("condition") ||
                    sectionName.contains("cirug") ||
                    sectionName.contains("doenca") ||
                    sectionName.contains("doença") -> {
                    stringValues.forEach { valStr ->
                        if (isMeaningfulValue(valStr)) {
                            val entries = valStr.split(",").map { it.trim() }.filter { isMeaningfulValue(it) }
                            chronicDiseases.addAll(entries)
                            pathologicalHistory.addAll(entries)
                        }
                    }
                }
            }
        }

        PatientClinicalContext(
            hasAnamnesis = true,
            chiefComplaint = chiefComplaint,
            allergies = allergies.distinct(),
            medications = medications,
            chronicDiseases = chronicDiseases.distinct(),
            ageYears = resolvedAgeYears,
            gender = patientRow?.gender,
            presentIllness = presentIllness,
            physiologicalHistory = physiologicalHistory.distinct(),
            pathologicalHistory = pathologicalHistory.distinct(),
            familyHistory = familyHistory.distinct(),
        )
    }.onFailure {
        SecureLog.error("[DoctorRepo] Failed fetching patient clinical context", it)
    }

    override suspend fun resolvePatientNames(patientIds: List<String>): Result<Map<String, String>> = runCatching {
        if (patientIds.isEmpty()) return@runCatching emptyMap()

        val patients = supabaseClient.postgrest
            .from("patients")
            .select(Columns.list("id", "user_id")) {
                filter { isIn("id", patientIds) }
            }
            .decodeList<PatientIdUserDto>()

        val userIds = patients.mapNotNull { it.userId }.distinct()
        if (userIds.isEmpty()) return@runCatching emptyMap()

        val profiles = supabaseClient.postgrest
            .from("profiles")
            .select(Columns.list("user_id", "first_name", "last_name")) {
                filter { isIn("user_id", userIds) }
            }
            .decodeList<DoctorPatientProfileDto>()
            .associateBy { it.userId }

        val nameMap = mutableMapOf<String, String>()
        for (patient in patients) {
            val profile = profiles[patient.userId]
            if (profile != null) {
                val fullName = "${profile.firstName.orEmpty()} ${profile.lastName.orEmpty()}".trim()
                if (fullName.isNotBlank()) {
                    nameMap[patient.id] = fullName
                }
            }
        }
        nameMap
    }.onFailure {
        SecureLog.error("[DoctorRepo] Failed resolving patient names", it)
    }

    override suspend fun resolvePatientSummaries(patientIds: List<String>): Result<Map<String, PatientSummary>> = runCatching {
        if (patientIds.isEmpty()) return@runCatching emptyMap()

        val patients = supabaseClient.postgrest
            .from("patients")
            .select(Columns.list("id", "user_id", "birth_date", "gender")) {
                filter { isIn("id", patientIds) }
            }
            .decodeList<PatientDto>()

        val userIds = patients.mapNotNull { it.userId }.distinct()
        val profiles = if (userIds.isNotEmpty()) {
            supabaseClient.postgrest
                .from("profiles")
                .select(Columns.list("user_id", "first_name", "last_name", "avatar_url")) {
                    filter { isIn("user_id", userIds) }
                }
                .decodeList<DoctorPatientProfileDto>()
                .associateBy { it.userId }
        } else emptyMap()

        val map = mutableMapOf<String, PatientSummary>()
        for (patient in patients) {
            val profile = profiles[patient.userId]
            val summary = PatientSummary(
                id = patient.id,
                userId = patient.userId ?: "",
                firstName = profile?.firstName.orEmpty(),
                lastName = profile?.lastName.orEmpty(),
                avatarUrl = profile?.avatarUrl,
                birthDate = patient.birthDate,
                gender = patient.gender,
            )
            map[patient.id] = summary
            if (!patient.userId.isNullOrBlank()) {
                map[patient.userId] = summary
            }
        }
        map
    }.onFailure {
        SecureLog.error("[DoctorRepo] Failed resolving patient summaries", it)
    }

    private suspend fun <T> querySourceSafely(
        sourceName: String,
        block: suspend () -> T,
    ): Result<T> = try {
        Result.success(block())
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        SecureLog.warn("[DoctorRepo] Querying $sourceName failed: ${e.message}")
        Result.failure(e)
    }

    private suspend fun resolveDoctorPatientIds(doctorId: String): List<String> = coroutineScope {
        val doctorPatientDeferred = async {
            querySourceSafely("doctor_patient") {
                supabaseClient.postgrest
                    .from("doctor_patient")
                    .select(Columns.list("patient_id")) {
                        filter { eq("doctor_id", doctorId) }
                    }
                    .decodeList<NullablePatientIdDto>()
                    .map { it.patientId }
            }
        }
        val careTeamDeferred = async {
            querySourceSafely("patient_care_team") {
                supabaseClient.postgrest
                    .from("patient_care_team")
                    .select(Columns.list("patient_id")) {
                        filter {
                            eq("doctor_id", doctorId)
                            eq("active", true)
                        }
                    }
                    .decodeList<NullablePatientIdDto>()
                    .map { it.patientId }
            }
        }
        val appointmentsDeferred = async {
            querySourceSafely("appointments") {
                supabaseClient.postgrest
                    .from("appointments")
                    .select(Columns.list("patient_id")) {
                        filter {
                            eq("doctor_id", doctorId)
                            neq("status", "cancelled")
                        }
                    }
                    .decodeList<NullablePatientIdDto>()
                    .map { it.patientId }
            }
        }

        val results = listOf(
            doctorPatientDeferred.await(),
            careTeamDeferred.await(),
            appointmentsDeferred.await(),
        )
        if (results.all { it.isFailure }) {
            throw results.firstNotNullOf { it.exceptionOrNull() }
        }

        mergeDoctorPatientIds(
            results[0].getOrDefault(emptyList()),
            results[1].getOrDefault(emptyList()),
            results[2].getOrDefault(emptyList()),
        )
    }

    private suspend fun hasDoctorPatientRelationship(
        doctorId: String,
        patientId: String,
    ): Boolean = coroutineScope {
        val doctorPatientDeferred = async {
            querySourceSafely("doctor_patient") {
                supabaseClient.postgrest
                    .from("doctor_patient")
                    .select(Columns.list("patient_id")) {
                        filter {
                            eq("doctor_id", doctorId)
                            eq("patient_id", patientId)
                        }
                        limit(1)
                    }
                    .decodeList<NullablePatientIdDto>()
                    .any { !it.patientId.isNullOrBlank() }
            }
        }
        val careTeamDeferred = async {
            querySourceSafely("patient_care_team") {
                supabaseClient.postgrest
                    .from("patient_care_team")
                    .select(Columns.list("patient_id")) {
                        filter {
                            eq("doctor_id", doctorId)
                            eq("patient_id", patientId)
                            eq("active", true)
                        }
                        limit(1)
                    }
                    .decodeList<NullablePatientIdDto>()
                    .any { !it.patientId.isNullOrBlank() }
            }
        }
        val appointmentsDeferred = async {
            querySourceSafely("appointments") {
                supabaseClient.postgrest
                    .from("appointments")
                    .select(Columns.list("patient_id")) {
                        filter {
                            eq("doctor_id", doctorId)
                            eq("patient_id", patientId)
                            neq("status", "cancelled")
                        }
                        limit(1)
                    }
                    .decodeList<NullablePatientIdDto>()
                    .any { !it.patientId.isNullOrBlank() }
            }
        }

        val results = listOf(
            doctorPatientDeferred.await(),
            careTeamDeferred.await(),
            appointmentsDeferred.await(),
        )
        if (results.all { it.isFailure }) {
            throw results.firstNotNullOf { it.exceptionOrNull() }
        }

        results.any { it.getOrDefault(false) }
    }
}

/**
 * Normalizes, filters non-blank, and deduplicates patient IDs across relationship sources
 * while preserving encounter order.
 */
internal fun mergeDoctorPatientIds(vararg sources: Iterable<String?>): List<String> {
    val merged = LinkedHashSet<String>()
    for (source in sources) {
        for (rawId in source) {
            val cleanId = rawId?.trim().orEmpty()
            if (cleanId.isNotEmpty()) {
                merged.add(cleanId)
            }
        }
    }
    return merged.toList()
}

// ── DTOs ────────────────────────────────────────────────────────────────────

internal suspend fun SupabaseClient.readOwnDoctorProfile(userId: String): DoctorProfile {
    check(userId.isNotBlank() && currentAuthenticatedUserIdOrNull() == userId) { "doctor_session_changed" }
    val dto = withTimeoutOrNull(15_000L) {
        postgrest.rpc("get_my_doctor_credentials").decodeAs<DoctorDto>()
    } ?: throw java.io.IOException("doctor_profile_timeout")
    check(currentAuthenticatedUserIdOrNull() == userId) { "doctor_session_changed" }
    return dto.toDomain(userId)
}

internal suspend fun SupabaseClient.requireClinicalDoctor(userId: String, issuing: Boolean = false): DoctorProfile {
    val profile = readOwnDoctorProfile(userId)
    val access = DoctorAccess.resolve(userId, profile)
    check(if (issuing) access.canIssue else access.canPractice) { "doctor_verification_required" }
    return profile
}

@Serializable
internal data class DoctorCredentialFileDto(
    val kind: String,
    val status: String,
    @SerialName("submitted_at") val submittedAt: String,
    @SerialName("reviewed_at") val reviewedAt: String? = null,
    @SerialName("correction_reason") val correctionReason: String? = null,
)

@Serializable
internal data class DoctorDto(
    val code: String,
    @SerialName("user_id") val userId: String,
    val id: String? = null,
    @SerialName("license_number") val licenseNumber: String? = null,
    val specialty: String? = null,
    val subspecialty: String? = null,
    @SerialName("years_experience") val yearsExperience: Int? = null,
    val bio: String? = null,
    @SerialName("consultation_fee") val consultationFee: Double? = null,
    val active: Boolean? = null,
    @SerialName("uf_brazil") val ufBrazil: String? = null,
    @SerialName("license_type") val licenseType: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("rqe_number") val rqeNumber: String? = null,
    val cpf: String? = null,
    @SerialName("refeps_id") val refepsId: String? = null,
    @SerialName("enrollment_entity") val enrollmentEntity: String? = null,
    @SerialName("enrollment_jurisdiction") val enrollmentJurisdiction: String? = null,
    @SerialName("professional_address") val professionalAddress: String? = null,
    @SerialName("signature_image_url") val signatureImageUrl: String? = null,
    @SerialName("stamp_image_url") val stampImageUrl: String? = null,
    @SerialName("guard_approved") val guardApproved: Boolean? = null,
    @SerialName("verification_status") val verificationStatus: String? = null,
    @SerialName("sss_validation_status") val sssValidationStatus: String? = null,
    @SerialName("last_checked_at") val lastCheckedAt: String? = null,
    @SerialName("credential_submitted_at") val credentialSubmittedAt: String? = null,
    @SerialName("credential_files") val credentialFiles: List<DoctorCredentialFileDto>? = null,
) {
    fun toDomain(expectedUserId: String): DoctorProfile {
        check(userId == expectedUserId && userId.isNotBlank()) { "doctor_session_changed" }
        if (code == "DOCTOR_PROFILE_MISSING" && id == null) throw DoctorProfileMissingException()
        check(!id.isNullOrBlank() && guardApproved != null && !verificationStatus.isNullOrBlank())
        check(code == if (guardApproved) "CLINICALLY_APPROVED" else "DOCTOR_PENDING_CLINICAL_APPROVAL")
        check(credentialFiles != null && credentialFiles.all {
            it.kind in setOf("identity", "degree") && it.status in setOf("pending_review", "accepted", "rejected")
        })
        return DoctorProfile(
            id = id, userId = userId, active = active == true,
            licenseNumber = licenseNumber.orEmpty(), specialty = specialty.orEmpty(),
            subspecialty = subspecialty, yearsExperience = yearsExperience ?: 0, bio = bio,
            consultationFee = consultationFee, sssValidationStatus = sssValidationStatus,
            licenseType = licenseType, ufBrazil = ufBrazil, countryCode = careCountry,
            // The server checks an active matching license and complete reviewer evidence.
            isLicenseValidated = guardApproved && active == true,
            guardApproved = guardApproved, verificationStatus = verificationStatus,
            lastCheckedAt = lastCheckedAt, credentialSubmittedAt = credentialSubmittedAt,
            hasSignature = !signatureImageUrl.isNullOrBlank(), hasStamp = !stampImageUrl.isNullOrBlank(),
            rqeNumber = rqeNumber, cpf = cpf, refepsId = refepsId,
            enrollmentEntity = enrollmentEntity, enrollmentJurisdiction = enrollmentJurisdiction,
            professionalAddress = professionalAddress, signatureImageUrl = signatureImageUrl,
            stampImageUrl = stampImageUrl,
            credentialFiles = credentialFiles.map {
                DoctorCredentialFile(it.kind, it.status, it.submittedAt, it.reviewedAt, it.correctionReason)
            },
        )
    }
}

@Serializable
private data class DoctorStatsAppointmentDto(
    val id: String,
    val status: String,
    @SerialName("start_time") val startTime: String? = null,
)

@Serializable
private data class DoctorStatsDispatchDto(
    val id: String,
    @SerialName("call_ended_at") val callEndedAt: String? = null,
)

@Serializable
private data class NullablePatientIdDto(
    @SerialName("patient_id") val patientId: String? = null,
)

@Serializable
private data class PatientDto(
    val id: String,
    @SerialName("user_id") val userId: String? = null,
    @SerialName("birth_date") val birthDate: String? = null,
    val gender: String? = null,
)

@Serializable
internal data class PatientFullDto(
    val id: String,
    @SerialName("user_id") val userId: String? = null,
    @SerialName("birth_date") val birthDate: String? = null,
    val gender: String? = null,
    @SerialName("blood_type") val bloodType: String? = null,
    val allergies: JsonElement? = null,
)

@Serializable
private data class DoctorPatientProfileDto(
    @SerialName("user_id") val userId: String,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
)

@Serializable
private data class PatientProfileFullDto(
    @SerialName("user_id") val userId: String,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val phone: String? = null,
    val email: String? = null,
)

@Serializable
private data class PatientAppointmentDto(
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("start_time") val startTime: String,
    val status: String,
)

@Serializable
private data class AppointmentFullDto(
    val id: String,
    @SerialName("patient_id") val patientId: String? = null,
    @SerialName("doctor_id") val doctorId: String? = null,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String? = null,
    @SerialName("duration_minutes") val durationMinutes: Int? = null,
    val type: String = "consultation",
    val status: String = "scheduled",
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

    private fun parseType(value: String): AppointmentType = when (value.lowercase()) {
        "follow_up" -> AppointmentType.FOLLOW_UP
        "emergency" -> AppointmentType.EMERGENCY
        "telemedicine" -> AppointmentType.TELEMEDICINE
        "lab_test" -> AppointmentType.LAB_TEST
        "checkup" -> AppointmentType.CHECKUP
        else -> AppointmentType.CONSULTATION
    }

    private fun parseStatus(value: String): AppointmentStatus = when (value.lowercase()) {
        "confirmed" -> AppointmentStatus.CONFIRMED
        "in_progress" -> AppointmentStatus.IN_PROGRESS
        "completed" -> AppointmentStatus.COMPLETED
        "cancelled" -> AppointmentStatus.CANCELLED
        "no_show" -> AppointmentStatus.NO_SHOW
        else -> AppointmentStatus.SCHEDULED
    }
}

@Serializable
private data class DoctorAvailabilityDto(
    val id: String? = null,
    @SerialName("doctor_id") val doctorId: String? = null,
    @SerialName("day_of_week") val dayOfWeek: Int,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String,
    @SerialName("slot_duration") val slotDuration: Int = 30,
    val location: String? = null,
    @SerialName("is_active") val isActive: Boolean = true,
) {
    fun toDomain() = DoctorAvailabilitySlot(
        id = id,
        dayOfWeek = dayOfWeek,
        startTime = startTime.take(5),
        endTime = endTime.take(5),
        slotDuration = slotDuration,
        location = location,
        isActive = isActive,
    )
}

@Serializable
private data class AnamnesisContextDto(
    val id: String,
    @SerialName("patient_id") val patientId: String,
    val status: String = "in_progress",
)

@Serializable
private data class AnamnesisContextSectionDto(
    val id: String,
    val section: String,
    val data: JsonObject = JsonObject(emptyMap()),
)

@Serializable
private data class PatientIdUserDto(
    val id: String,
    @SerialName("user_id") val userId: String? = null,
)
