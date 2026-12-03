package com.autamedica.android.domain.model

import java.util.Base64

const val MAX_DOCTOR_VISUAL_ASSET_BYTES = 500 * 1024

val ALLOWED_DOCTOR_VISUAL_ASSET_MIMES = setOf(
    "image/png",
    "image/webp",
    "image/jpeg",
)

val DOCTOR_BRAZIL_UFS = listOf(
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
    "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
    "RS", "RO", "RR", "SC", "SP", "SE", "TO",
)

val DOCTOR_ARGENTINE_PROVINCES = listOf(
    "Buenos Aires",
    "CABA",
    "Catamarca",
    "Chaco",
    "Chubut",
    "Córdoba",
    "Corrientes",
    "Entre Ríos",
    "Formosa",
    "Jujuy",
    "La Pampa",
    "La Rioja",
    "Mendoza",
    "Misiones",
    "Neuquén",
    "Río Negro",
    "Salta",
    "San Juan",
    "San Luis",
    "Santa Cruz",
    "Santa Fe",
    "Santiago del Estero",
    "Tierra del Fuego",
    "Tucumán",
)

enum class DoctorVisualAssetType(val apiValue: String) {
    SIGNATURE("signature"),
    STAMP("stamp"),
}

data class DoctorProfessionalProfileUpdate(
    val firstName: String? = null,
    val lastName: String? = null,
    val phone: String? = null,
    val careCountry: String,
    val licenseType: String,
    val licenseNumber: String,
    val specialty: String,
    val subspecialty: String? = null,
    val ufBrazil: String? = null,
    val rqeNumber: String? = null,
    val cpf: String? = null,
    val refepsId: String? = null,
    val enrollmentEntity: String? = null,
    val enrollmentJurisdiction: String? = null,
    val professionalAddress: String? = null,
)

fun normalizeDoctorVisualAssetMime(rawMime: String?): String? {
    val clean = rawMime
        ?.trim()
        ?.lowercase()
        ?.substringBefore(';')
        ?.trim()
        ?.let { if (it == "image/jpg") "image/jpeg" else it }
        ?: return null
    return clean.takeIf { it in ALLOWED_DOCTOR_VISUAL_ASSET_MIMES }
}

fun encodeDoctorVisualAssetDataUrl(
    bytes: ByteArray,
    mimeType: String,
): String {
    require(bytes.isNotEmpty()) { "missing_image_data" }
    require(bytes.size <= MAX_DOCTOR_VISUAL_ASSET_BYTES) { "image_too_large" }
    val normalizedMime = normalizeDoctorVisualAssetMime(mimeType)
        ?: throw IllegalArgumentException("invalid_image_format")
    val encoded = Base64.getEncoder().encodeToString(bytes)
    return "data:$normalizedMime;base64,$encoded"
}

fun isValidBrazilianCpf(raw: String?): Boolean {
    val cpf = raw.orEmpty().filter(Char::isDigit)
    if (!cpf.matches(Regex("^\\d{11}$")) || cpf.all { it == cpf.first() }) return false
    for (length in 9..10) {
        var sum = 0
        for (index in 0 until length) {
            sum += cpf[index].digitToInt() * (length + 1 - index)
        }
        val remainder = (sum * 10) % 11
        val expected = if (remainder == 10) 0 else remainder
        if (expected != cpf[length].digitToInt()) return false
    }
    return true
}

fun validateDoctorProfessionalProfileUpdate(
    update: DoctorProfessionalProfileUpdate,
): DoctorProfessionalProfileUpdate {
    val careCountry = update.careCountry.trim().uppercase()
    require(careCountry == "AR" || careCountry == "BR") { "invalid_care_country" }

    val licenseNumber = update.licenseNumber.trim()
    require(licenseNumber.length >= 3) { "invalid_license_number" }
    require(!Regex("^PENDING(-|$)", RegexOption.IGNORE_CASE).containsMatchIn(licenseNumber)) {
        "invalid_license_number"
    }

    val specialty = update.specialty.trim()
    require(specialty.isNotBlank()) { "specialty_required" }

    val licenseType = if (careCountry == "BR") {
        "CRM"
    } else {
        update.licenseType.trim().uppercase().also {
            require(it == "MN" || it == "MP") { "invalid_ar_license_type" }
        }
    }

    val ufBrazil = if (careCountry == "BR") {
        update.ufBrazil?.trim()?.uppercase()?.takeIf { it.isNotBlank() }.also {
            require(it != null && it in DOCTOR_BRAZIL_UFS) { "uf_brazil_required" }
        }
    } else {
        null
    }

    val cpfDigits = if (careCountry == "BR") {
        update.cpf?.filter(Char::isDigit)?.takeIf { it.isNotBlank() }?.also {
            require(isValidBrazilianCpf(it)) { "invalid_brazil_cpf" }
        }
    } else {
        null
    }

    val rqeNumber = if (careCountry == "BR") {
        update.rqeNumber?.trim()?.takeIf { it.isNotBlank() }?.take(32)
    } else {
        null
    }

    val refepsId = if (careCountry == "AR") {
        update.refepsId?.trim()?.takeIf { it.isNotBlank() }?.take(64)
    } else {
        null
    }

    val enrollmentEntity = if (careCountry == "AR") {
        update.enrollmentEntity?.trim()?.takeIf { it.isNotBlank() }?.take(120)
    } else {
        null
    }

    val enrollmentJurisdiction = if (careCountry == "AR") {
        update.enrollmentJurisdiction?.trim()?.takeIf { it.isNotBlank() }?.take(80)
    } else {
        null
    }

    return DoctorProfessionalProfileUpdate(
        firstName = update.firstName?.trim()?.takeIf { it.isNotBlank() },
        lastName = update.lastName?.trim()?.takeIf { it.isNotBlank() },
        phone = update.phone?.trim()?.takeIf { it.isNotBlank() },
        careCountry = careCountry,
        licenseType = licenseType,
        licenseNumber = licenseNumber,
        specialty = specialty,
        subspecialty = update.subspecialty?.trim()?.takeIf { it.isNotBlank() }?.take(120),
        ufBrazil = ufBrazil,
        rqeNumber = rqeNumber,
        cpf = cpfDigits,
        refepsId = refepsId,
        enrollmentEntity = enrollmentEntity,
        enrollmentJurisdiction = enrollmentJurisdiction,
        professionalAddress = update.professionalAddress?.trim()?.takeIf { it.isNotBlank() }?.take(200),
    )
}
