package com.autamedica.android.domain.model

/**
 * Shared client-side mirror of AutaMedica's canonical Argentine CUIR specification
 * (Disposición 1/2025 / Ley 27.553 / ReNaPDiS Platform ID 0268, matching @autamedica/prescriptions).
 *
 * Android NEVER generates CUIRs locally; issuance always runs server-side.
 * This pure domain helper validates canonical 0268 CUIRs and recognizes historical
 * read-only identifiers so legacy prescriptions stay readable without altering them.
 */
object CuirCode {
    const val RENAPDIS_PLATFORM_ID: String = "0268"
    const val CANONICAL_LENGTH: Int = 41

    val INDEC_JURISDICTION_CODES: Set<String> = setOf(
        "02", "06", "10", "14", "18", "22", "26", "30",
        "34", "38", "42", "46", "50", "54", "58", "62",
        "66", "70", "74", "78", "82", "86", "90", "94",
    )

    private val CANONICAL_DIGITS_REGEX = Regex("""^\d{41}$""")
    private val HISTORICAL_AR_LEGACY_REGEX = Regex("""^AR-\d{8}-[A-F0-9]{8}$""")
    private val HISTORICAL_AR_PREFIX_REGEX = Regex("""^AR-(?:MD|RX)-[A-Z0-9]{4,8}-[A-Z0-9]{6,12}$""")
    private val BR_AUTA_REGEX = Regex("""^BR-AUTA-[A-Z0-9]+-[A-F0-9]{8}$""")

    data class ParsedCanonicalCuir(
        val raw: String,
        val platformId: String,
        val repositoryId: String,
        val jurisdictionCode: String,
        val prescriptionType: String,
        val expendioType: String,
        val groupId: String,
        val itemNumber: String,
    )

    enum class ReadKind {
        CANONICAL_0268,
        CANONICAL_OTHER_PLATFORM,
        HISTORICAL_AR_LEGACY,
        HISTORICAL_BR_AUTA,
        INVALID,
    }

    fun parseCanonical(cuir: String?): ParsedCanonicalCuir? {
        if (cuir == null || !CANONICAL_DIGITS_REGEX.matches(cuir)) return null
        val platformId = cuir.substring(0, 4)
        val repositoryId = cuir.substring(4, 8)
        val jurisdictionCode = cuir.substring(8, 10)
        val prescriptionType = cuir.substring(10, 12)
        val expendioType = cuir.substring(12, 14)
        val groupId = cuir.substring(14, 39)
        val itemNumber = cuir.substring(39, 41)

        if (
            jurisdictionCode !in INDEC_JURISDICTION_CODES ||
            prescriptionType == "00" ||
            expendioType == "00" ||
            itemNumber == "00"
        ) {
            return null
        }

        return ParsedCanonicalCuir(
            raw = cuir,
            platformId = platformId,
            repositoryId = repositoryId,
            jurisdictionCode = jurisdictionCode,
            prescriptionType = prescriptionType,
            expendioType = expendioType,
            groupId = groupId,
            itemNumber = itemNumber,
        )
    }

    fun isCanonical(cuir: String?, requiredPlatformId: String? = RENAPDIS_PLATFORM_ID): Boolean {
        val parsed = parseCanonical(cuir) ?: return false
        return requiredPlatformId == null || parsed.platformId == requiredPlatformId
    }

    fun classifyForRead(cuir: String?): ReadKind {
        if (cuir.isNullOrBlank() || cuir != cuir.trim()) return ReadKind.INVALID
        val parsed = parseCanonical(cuir)
        if (parsed != null) {
            return if (parsed.platformId == RENAPDIS_PLATFORM_ID) {
                ReadKind.CANONICAL_0268
            } else {
                ReadKind.CANONICAL_OTHER_PLATFORM
            }
        }
        if (HISTORICAL_AR_LEGACY_REGEX.matches(cuir) || HISTORICAL_AR_PREFIX_REGEX.matches(cuir)) {
            return ReadKind.HISTORICAL_AR_LEGACY
        }
        if (BR_AUTA_REGEX.matches(cuir)) {
            return ReadKind.HISTORICAL_BR_AUTA
        }
        return ReadKind.INVALID
    }

    fun isReadableVerifiableArCuir(cuir: String?): Boolean {
        val kind = classifyForRead(cuir)
        return kind == ReadKind.CANONICAL_0268 || kind == ReadKind.HISTORICAL_AR_LEGACY
    }
}
