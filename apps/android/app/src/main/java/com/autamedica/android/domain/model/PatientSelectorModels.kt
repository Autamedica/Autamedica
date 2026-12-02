package com.autamedica.android.domain.model

import java.text.Normalizer
import java.util.Base64

const val DEFAULT_PATIENT_SELECTOR_PAGE_SIZE: Int = 20
const val MAX_PATIENT_SELECTOR_PAGE_SIZE: Int = 50

data class PatientSearchCursor(
    val sortKey: String,
    val patientId: String,
) {
    fun encode(): String {
        val escapedSort = sortKey
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
        val escapedId = patientId
            .trim()
            .lowercase()
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
        val json = """{"s":"$escapedSort","id":"$escapedId"}"""
        return Base64.getUrlEncoder()
            .withoutPadding()
            .encodeToString(json.toByteArray(Charsets.UTF_8))
    }

    companion object {
        private val SORT_KEY_REGEX = Regex(""""s"\s*:\s*"((?:\\.|[^"\\])*)"""")
        private val ID_KEY_REGEX = Regex(""""id"\s*:\s*"((?:\\.|[^"\\])*)"""")

        fun decode(raw: String?): PatientSearchCursor? {
            val trimmed = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
            return runCatching {
                val decoded = String(Base64.getUrlDecoder().decode(trimmed), Charsets.UTF_8)
                val sortMatch = SORT_KEY_REGEX.find(decoded)?.groupValues?.get(1) ?: return null
                val idMatch = ID_KEY_REGEX.find(decoded)?.groupValues?.get(1) ?: return null
                val unescapedSort = sortMatch.replace("\\\"", "\"").replace("\\\\", "\\")
                val unescapedId = idMatch.replace("\\\"", "\"").replace("\\\\", "\\").trim().lowercase()
                if (unescapedId.isEmpty()) return null
                PatientSearchCursor(sortKey = unescapedSort, patientId = unescapedId)
            }.getOrNull()
        }
    }
}

data class PatientSearchPage(
    val items: List<PrescriptionPatientItem>,
    val nextCursor: String? = null,
    val hasMore: Boolean = false,
)

enum class PatientSelectorErrorKind {
    OFFLINE,
    UNAUTHORIZED,
    SERVER,
}

class PatientSelectorException(
    val kind: PatientSelectorErrorKind,
    override val message: String,
    override val cause: Throwable? = null,
) : RuntimeException(message, cause)

object PatientSearchNormalizer {
    private val DIACRITICS_REGEX = Regex("\\p{Mn}+")
    private val WHITESPACE_REGEX = Regex("\\s+")
    private val NON_DIGIT_REGEX = Regex("[^0-9]")

    fun normalizeText(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        val decomposed = Normalizer.normalize(raw, Normalizer.Form.NFD)
        return DIACRITICS_REGEX
            .replace(decomposed, "")
            .lowercase()
            .replace(WHITESPACE_REGEX, " ")
            .trim()
    }

    fun normalizeDigits(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return NON_DIGIT_REGEX.replace(raw, "")
    }

    fun formatCpfIfApplicable(raw: String?): String? {
        val trimmed = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val digits = normalizeDigits(trimmed)
        return if (digits.length == 11) {
            "${digits.substring(0, 3)}.${digits.substring(3, 6)}.${digits.substring(6, 9)}-${digits.substring(9, 11)}"
        } else {
            trimmed
        }
    }

    fun matchesQuery(patient: PrescriptionPatientItem, rawQuery: String?): Boolean {
        val normQuery = normalizeText(rawQuery)
        if (normQuery.isEmpty()) return true

        if (normalizeText(patient.fullName).contains(normQuery)) return true
        if (normalizeText(patient.contact).contains(normQuery)) return true

        val queryDigits = normalizeDigits(rawQuery)
        if (queryDigits.isNotEmpty()) {
            if (normalizeDigits(patient.dni).contains(queryDigits)) return true
            if (normalizeDigits(patient.contact).contains(queryDigits)) return true
        }
        return false
    }

    fun paginateInMemory(
        source: List<PrescriptionPatientItem>,
        query: String = "",
        cursor: String? = null,
        limit: Int = DEFAULT_PATIENT_SELECTOR_PAGE_SIZE,
    ): PatientSearchPage {
        val pageSize = limit.coerceIn(1, MAX_PATIENT_SELECTOR_PAGE_SIZE)
        val decodedCursor = PatientSearchCursor.decode(cursor)

        val sorted = source
            .asSequence()
            .distinctBy { it.patientId }
            .filter { matchesQuery(it, query) }
            .map { item ->
                val sortKey = normalizeText(item.fullName)
                val idLower = item.patientId.lowercase()
                Triple(item, sortKey, idLower)
            }
            .sortedWith(compareBy<Triple<PrescriptionPatientItem, String, String>> { it.second }.thenBy { it.third })
            .filter { (_, sortKey, idLower) ->
                if (decodedCursor == null) {
                    true
                } else if (sortKey != decodedCursor.sortKey) {
                    sortKey > decodedCursor.sortKey
                } else {
                    idLower > decodedCursor.patientId
                }
            }
            .take(pageSize + 1)
            .toList()

        val hasMore = sorted.size > pageSize
        val pageEntries = if (hasMore) sorted.take(pageSize) else sorted
        val last = pageEntries.lastOrNull()
        val nextCursor = if (hasMore && last != null) {
            PatientSearchCursor(sortKey = last.second, patientId = last.first.patientId).encode()
        } else {
            null
        }
        return PatientSearchPage(
            items = pageEntries.map { it.first },
            nextCursor = nextCursor,
            hasMore = hasMore,
        )
    }
}
