package com.autamedica.android.data.repository

import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Resolves patient names and document numbers for doctor document lists (Receitas, Atestados,
 * Exames) without masking missing profile rows behind a hardcoded `"Paciente"` literal.
 *
 * Resolution priority:
 * 1. `profiles.first_name + last_name`
 * 2. `patients.official_full_name` (RENAPER / official identity)
 * 3. `search_doctor_eligible_patients` SECURITY DEFINER RPC (covers eventual patients stored in
 *    `patient_private_identities` where `patients.user_id IS NULL` and any RLS-scoped profile).
 */
internal object DoctorDocumentPatientResolver {

    private const val ELIGIBLE_BATCH_LIMIT = 50
    private const val MAX_INDIVIDUAL_RPC_LOOKUPS = 25

    private val PLACEHOLDER_NAME_REGEX = Regex(
        """^paciente(?:\s+(?:asignado|atribu[ií]do|atendido|en\s+consulta))?$""",
        RegexOption.IGNORE_CASE,
    )

    private val GENERATED_PATIENT_CODE_REGEX = Regex(
        """^paciente\s*#[0-9a-f]{4,}$""",
        RegexOption.IGNORE_CASE,
    )

    fun isPlaceholderPatientName(name: String?): Boolean {
        val trimmed = name?.trim().orEmpty()
        if (trimmed.isEmpty()) return true
        return PLACEHOLDER_NAME_REGEX.matches(trimmed)
    }

    fun isGeneratedPatientCode(name: String?): Boolean {
        val trimmed = name?.trim().orEmpty()
        if (trimmed.isEmpty()) return false
        return GENERATED_PATIENT_CODE_REGEX.matches(trimmed)
    }

    fun resolvePatientDisplayName(
        firstName: String?,
        lastName: String?,
        officialFullName: String?,
        rpcFullName: String? = null,
    ): String? {
        val profileFullName = listOfNotNull(firstName?.trim(), lastName?.trim())
            .filter { it.isNotEmpty() }
            .joinToString(" ")
            .takeIf { !isPlaceholderPatientName(it) }
        if (profileFullName != null) return profileFullName

        val official = officialFullName?.trim()
            ?.takeIf { !isPlaceholderPatientName(it) }
        if (official != null) return official

        val rpcReal = rpcFullName?.trim()
            ?.takeIf { !isPlaceholderPatientName(it) && !isGeneratedPatientCode(it) }
        if (rpcReal != null) return rpcReal

        return null
    }

    fun resolvePatientDocumentNumber(
        careCountry: String?,
        dni: String?,
        cpf: String?,
        rpcDni: String? = null,
    ): String? {
        val cleanDni = dni?.trim()?.takeIf { it.isNotEmpty() }
        val cleanCpf = cpf?.trim()?.takeIf { it.isNotEmpty() }
        val cleanRpcDni = rpcDni?.trim()?.takeIf { it.isNotEmpty() }
        return if (careCountry.equals("BR", ignoreCase = true)) {
            cleanCpf ?: cleanRpcDni ?: cleanDni
        } else {
            cleanDni ?: cleanRpcDni ?: cleanCpf
        }
    }

    suspend fun resolvePatientsInfo(
        supabaseClient: SupabaseClient,
        patientIds: List<String>,
        logTag: String,
    ): Pair<Map<String, String>, Map<String, String>> {
        val distinctIds = patientIds.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (distinctIds.isEmpty()) return emptyMap<String, String>() to emptyMap()

        val nameMap = mutableMapOf<String, String>()
        val dniMap = mutableMapOf<String, String>()

        val patients = try {
            supabaseClient.postgrest
                .from("patients")
                .select(Columns.list("id", "user_id", "dni", "cpf", "official_full_name", "care_country")) {
                    filter { isIn("id", distinctIds) }
                }
                .decodeList<DocumentPatientRecordDto>()
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            SecureLog.error("[$logTag] Failed loading patients info", e)
            emptyList()
        }

        val userIds = patients.mapNotNull { it.userId }.distinct()
        val profileByUser = if (userIds.isNotEmpty()) {
            try {
                supabaseClient.postgrest
                    .from("profiles")
                    .select(Columns.list("user_id", "first_name", "last_name")) {
                        filter { isIn("user_id", userIds) }
                    }
                    .decodeList<DocumentPatientProfileDto>()
                    .associateBy { it.userId }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                SecureLog.error("[$logTag] Failed loading patient profiles", e)
                emptyMap()
            }
        } else {
            emptyMap()
        }

        for (pat in patients) {
            val prof = pat.userId?.let { profileByUser[it] }
            resolvePatientDisplayName(
                firstName = prof?.firstName,
                lastName = prof?.lastName,
                officialFullName = pat.officialFullName,
            )?.let { nameMap[pat.id] = it }

            resolvePatientDocumentNumber(
                careCountry = pat.careCountry,
                dni = pat.dni,
                cpf = pat.cpf,
            )?.let { dniMap[pat.id] = it }
        }

        val missingIds = distinctIds.filter { nameMap[it].isNullOrBlank() }
        if (missingIds.isNotEmpty()) {
            hydrateMissingFromEligiblePatientsRpc(
                supabaseClient = supabaseClient,
                missingIds = missingIds,
                nameMap = nameMap,
                dniMap = dniMap,
                logTag = logTag,
            )
        }

        val stillUnresolved = distinctIds.count { nameMap[it].isNullOrBlank() }
        if (stillUnresolved > 0) {
            SecureLog.warn("[$logTag] Patient display name unresolved for $stillUnresolved/${distinctIds.size} records")
        }

        return nameMap to dniMap
    }

    private suspend fun hydrateMissingFromEligiblePatientsRpc(
        supabaseClient: SupabaseClient,
        missingIds: List<String>,
        nameMap: MutableMap<String, String>,
        dniMap: MutableMap<String, String>,
        logTag: String,
    ) {
        val missingSet = missingIds.toSet()
        try {
            val batchRows = supabaseClient.postgrest
                .rpc(
                    "search_doctor_eligible_patients",
                    buildJsonObject { put("p_limit", ELIGIBLE_BATCH_LIMIT) },
                )
                .decodeList<DocumentEligiblePatientRpcDto>()

            for (row in batchRows) {
                if (row.patientId !in missingSet) continue
                applyRpcRow(row, nameMap, dniMap)
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            SecureLog.warn("[$logTag] Batch eligible-patient RPC hydration unavailable (${e::class.simpleName})")
        }

        val remainingIds = missingIds.filter { nameMap[it].isNullOrBlank() }
        for (patientId in remainingIds.take(MAX_INDIVIDUAL_RPC_LOOKUPS)) {
            try {
                val rows = supabaseClient.postgrest
                    .rpc(
                        "search_doctor_eligible_patients",
                        buildJsonObject {
                            put("p_patient_id", patientId)
                            put("p_limit", 1)
                        },
                    )
                    .decodeList<DocumentEligiblePatientRpcDto>()
                rows.firstOrNull()?.let { applyRpcRow(it, nameMap, dniMap) }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                SecureLog.warn("[$logTag] Targeted eligible-patient RPC lookup failed (${e::class.simpleName})")
                break
            }
        }
    }

    private fun applyRpcRow(
        row: DocumentEligiblePatientRpcDto,
        nameMap: MutableMap<String, String>,
        dniMap: MutableMap<String, String>,
    ) {
        if (nameMap[row.patientId].isNullOrBlank()) {
            resolvePatientDisplayName(
                firstName = null,
                lastName = null,
                officialFullName = null,
                rpcFullName = row.fullName,
            )?.let { nameMap[row.patientId] = it }
        }
        if (dniMap[row.patientId].isNullOrBlank()) {
            row.dni?.trim()?.takeIf { it.isNotEmpty() }?.let { dniMap[row.patientId] = it }
        }
    }

    @Serializable
    private data class DocumentPatientRecordDto(
        val id: String,
        @SerialName("user_id") val userId: String? = null,
        val dni: String? = null,
        val cpf: String? = null,
        @SerialName("official_full_name") val officialFullName: String? = null,
        @SerialName("care_country") val careCountry: String? = null,
    )

    @Serializable
    private data class DocumentPatientProfileDto(
        @SerialName("user_id") val userId: String,
        @SerialName("first_name") val firstName: String? = null,
        @SerialName("last_name") val lastName: String? = null,
    )

    @Serializable
    private data class DocumentEligiblePatientRpcDto(
        @SerialName("patient_id") val patientId: String,
        @SerialName("full_name") val fullName: String? = null,
        val dni: String? = null,
        @SerialName("birth_date") val birthDate: String? = null,
        @SerialName("avatar_url") val avatarUrl: String? = null,
        val contact: String? = null,
        @SerialName("coverage_name") val coverageName: String? = null,
        @SerialName("sort_key") val sortKey: String? = null,
    )
}
