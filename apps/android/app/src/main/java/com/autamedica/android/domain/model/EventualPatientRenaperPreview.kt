package com.autamedica.android.domain.model

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Privacy-minimized RENAPER preview for an Argentine eventual patient before drug selection.
 * Never carries raw residential street/number, raw 11-digit CUIL, or provider photo bytes.
 */
data class EventualPatientRenaperPreview(
    val matched: Boolean,
    val fallbackToManual: Boolean,
    val identityStatus: String,
    val source: String? = null,
    val checkedAt: String? = null,
    val officialFullName: String? = null,
    val maskedDni: String? = null,
    val sex: String? = null,
    val gender: String? = null,
    val birthDate: String? = null,
    val maskedCuil: String? = null,
    val maskedAddress: String? = null,
    val hasAddress: Boolean = false,
    val coverageName: String? = null,
    val photoAvailable: Boolean = false,
    val reason: String? = null,
) {
    val isVerifiedRenaper: Boolean
        get() = matched && identityStatus == "verified_renaper" && !officialFullName.isNullOrBlank()
}

internal fun maskDniForClientPreview(value: String?): String? {
    val trimmed = value?.trim().orEmpty()
    if (trimmed.isBlank()) return null
    val digits = trimmed.filter(Char::isDigit)
    if (trimmed.contains('*') && digits.length <= 4) return trimmed
    if (digits.length <= 3) return "*".repeat(digits.length).ifBlank { null }
    val visible = if (digits.length >= 7) 3 else 2
    return "*".repeat(digits.length - visible) + digits.takeLast(visible)
}

internal fun sanitizeMaskedLocationPreview(value: String?): String? {
    val trimmed = value?.trim().orEmpty().take(240)
    if (trimmed.isBlank()) return null
    // Server returns "*** · City, Province" without digits. If any digits are present
    // (defensive guard against unmasked address), apply strict RenaperPreviewPrivacy masking.
    if (trimmed.any(Char::isDigit)) {
        return RenaperPreviewPrivacy.maskAddress(trimmed).takeIf { it.isNotBlank() }
    }
    return trimmed
}

fun parseEventualRenaperPreviewResponse(
    rawBody: String,
    fallbackDni: String = "",
): EventualPatientRenaperPreview {
    val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
        ?: return EventualPatientRenaperPreview(
            matched = false,
            fallbackToManual = true,
            identityStatus = "unverified",
            reason = "service_unavailable",
        )
    val data = root["data"] as? JsonObject ?: root

    val matched = data["matched"]?.jsonPrimitive?.booleanOrNull == true
    val fallbackToManual = data["fallbackToManual"]?.jsonPrimitive?.booleanOrNull ?: !matched
    val identityStatus = data["identityStatus"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        ?: if (matched) "verified_renaper" else "unverified"
    val officialFullName = data["officialFullName"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotBlank() }
    val maskedDni = maskDniForClientPreview(
        data["maskedDni"]?.jsonPrimitive?.contentOrNull ?: fallbackDni,
    )
    val rawMaskedCuil = data["maskedCuil"]?.jsonPrimitive?.contentOrNull
    val safeMaskedCuil = rawMaskedCuil?.takeIf { it.isNotBlank() }?.let {
        RenaperPreviewPrivacy.maskCuil(it).takeIf { masked -> masked.isNotBlank() }
    }
    val safeMaskedAddress = sanitizeMaskedLocationPreview(
        data["maskedAddress"]?.jsonPrimitive?.contentOrNull,
    )

    if (!matched || officialFullName == null) {
        return EventualPatientRenaperPreview(
            matched = false,
            fallbackToManual = true,
            identityStatus = if (identityStatus == "mismatch") "mismatch" else "unverified",
            source = data["source"]?.jsonPrimitive?.contentOrNull,
            checkedAt = data["checkedAt"]?.jsonPrimitive?.contentOrNull,
            reason = data["reason"]?.jsonPrimitive?.contentOrNull ?: "not_found",
        )
    }

    return EventualPatientRenaperPreview(
        matched = true,
        fallbackToManual = fallbackToManual,
        identityStatus = identityStatus,
        source = data["source"]?.jsonPrimitive?.contentOrNull,
        checkedAt = data["checkedAt"]?.jsonPrimitive?.contentOrNull,
        officialFullName = officialFullName,
        maskedDni = maskedDni,
        sex = data["sex"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotBlank() },
        gender = data["gender"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotBlank() },
        birthDate = data["birthDate"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotBlank() },
        maskedCuil = safeMaskedCuil,
        maskedAddress = safeMaskedAddress,
        hasAddress = data["hasAddress"]?.jsonPrimitive?.booleanOrNull ?: (safeMaskedAddress != null),
        coverageName = data["coverageName"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotBlank() },
        photoAvailable = data["photoAvailable"]?.jsonPrimitive?.booleanOrNull ?: false,
        reason = data["reason"]?.jsonPrimitive?.contentOrNull,
    )
}
