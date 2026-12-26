package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.ArgentinePatientIdentityException
import com.autamedica.android.domain.model.ArgentinePatientIdentityReason
import io.github.jan.supabase.exceptions.RestException

private val dniKeyDetailRegex = Regex(
    "Key\\s*\\([^)]*dni[^)]*\\)\\s*=\\s*\\([^)]*\\)",
    RegexOption.IGNORE_CASE,
)
private val argentineDocumentDigitsRegex = Regex("(?<!\\d)\\d{6,12}(?!\\d)")

internal fun classifyArgentinePatientIdentityFailure(
    error: Throwable?,
): ArgentinePatientIdentityException? {
    var current = error
    val visited = HashSet<Throwable>()
    while (current != null && visited.add(current)) {
        if (current is ArgentinePatientIdentityException) return current

        val rest = current as? RestException
        val statusCode = rest?.statusCode
        val combined = buildString {
            current.message?.let { append(it).append('\n') }
            rest?.error?.let { append(it).append('\n') }
            rest?.description?.let { append(it).append('\n') }
        }.lowercase()

        when {
            isDuplicateDniSignal(statusCode, combined) ->
                return ArgentinePatientIdentityException(ArgentinePatientIdentityReason.DUPLICATE_DNI)

            combined.contains("verified_patient_identity_locked") ||
                combined.contains("official_identity_server_managed") ->
                return ArgentinePatientIdentityException(ArgentinePatientIdentityReason.IDENTITY_LOCKED)

            combined.contains("invalid_argentine_dni") ->
                return ArgentinePatientIdentityException(ArgentinePatientIdentityReason.INVALID_DNI)

            combined.contains("invalid_patient_gender") ->
                return ArgentinePatientIdentityException(ArgentinePatientIdentityReason.INVALID_GENDER)

            combined.contains("argentina_care_country_required") ->
                return ArgentinePatientIdentityException(ArgentinePatientIdentityReason.CARE_COUNTRY_REQUIRED)
        }
        current = current.cause
    }
    return null
}

private fun isDuplicateDniSignal(statusCode: Int?, combinedLower: String): Boolean {
    if (combinedLower.contains("patients_dni_key")) return true
    if (combinedLower.contains("23505")) return true
    if (
        combinedLower.contains("duplicate key") &&
        (combinedLower.contains("unique constraint") || combinedLower.contains("dni"))
    ) {
        return true
    }
    if (
        statusCode == 409 &&
        (
            combinedLower.contains("duplicate") ||
                combinedLower.contains("unique") ||
                combinedLower.contains("already exists")
        )
    ) {
        return true
    }
    return false
}

/**
 * Formats an unexpected identity persistence failure for telemetry without
 * exposing PostgREST detail/URL payloads or patient document numbers.
 */
internal fun formatSanitizedArgentineIdentityFailure(
    error: Throwable,
    submittedDni: String?,
): String {
    val type = error::class.simpleName?.takeIf { it.isNotBlank() } ?: "Throwable"
    val rest = error as? RestException
    val raw = buildString {
        if (rest != null) {
            append("status=").append(rest.statusCode)
            val safeRestError = rest.error.trim()
            if (safeRestError.isNotBlank()) {
                append(' ').append(safeRestError)
            }
        } else {
            append(error.message?.takeIf { it.isNotBlank() } ?: "No details")
        }
    }
    var sanitized = raw
    val normalizedSubmittedDni = submittedDni?.trim().orEmpty()
    if (normalizedSubmittedDni.isNotBlank()) {
        sanitized = sanitized.replace(normalizedSubmittedDni, "[REDACTED_DNI]")
    }
    sanitized = sanitized.replace(dniKeyDetailRegex, "Key (dni)=([REDACTED_DNI])")
    sanitized = sanitized.replace(argentineDocumentDigitsRegex, "[REDACTED_ID]")
    return "$type: $sanitized"
}
