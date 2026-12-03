package com.autamedica.android.domain.model

/**
 * Defence-in-depth for RENAPER address previews.
 * Even if the server accidentally returns unredacted data, Android shows
 * no more than the first 3 letters per comma-separated address fragment.
 * All house numbers are masked. This must never become an edit field.
 */
object RenaperPreviewPrivacy {
    fun maskAddress(value: String?): String {
        if (value.isNullOrBlank()) return ""
        return value.trim().take(240).split(',').joinToString(",") { part ->
            var visibleLetters = 0
            buildString {
                part.forEach { char ->
                    if (char.isLetter() && visibleLetters < 3) {
                        append(char)
                        visibleLetters++
                    } else if (char.isLetterOrDigit()) {
                        append('*')
                    } else {
                        append(char)
                    }
                }
            }
        }
    }

    /** Defensive CUIL masking when server marks access as unpaid/partial. */
    fun maskCuil(value: String?): String {
        val trimmed = value?.trim().orEmpty().take(32)
        if (trimmed.isBlank()) return ""
        val digits = trimmed.filter(Char::isDigit)
        if (trimmed.contains('*') && digits.length <= 3) return trimmed
        if (digits.length >= 11) {
            return "${digits.take(2)}-******-${digits.takeLast(1)}"
        }
        return trimmed.map { if (it.isDigit()) '*' else it }.joinToString("")
    }

    /** Defensive birth date masking when server marks access as unpaid/partial. */
    fun maskBirthDate(value: String?): String {
        val trimmed = value?.trim().orEmpty().take(32)
        if (trimmed.isBlank()) return ""
        return trimmed.map { if (it.isDigit()) '*' else it }.joinToString("")
    }
}
