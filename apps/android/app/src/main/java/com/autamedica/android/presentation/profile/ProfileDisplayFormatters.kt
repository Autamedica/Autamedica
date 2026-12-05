package com.autamedica.android.presentation.profile

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import java.time.LocalDate

internal fun normalizeProfileGenderKey(value: String?): String? =
    when (value?.trim()?.lowercase()) {
        "male", "masculino", "m" -> "male"
        "female", "femenino", "feminino", "f" -> "female"
        "other", "otro", "outro", "non_binary" -> "other"
        "prefer_not_to_say" -> "prefer_not_to_say"
        null, "" -> null
        else -> value.trim()
    }

internal fun isValidIsoBirthDate(value: String?): Boolean {
    val clean = value?.trim().orEmpty()
    if (clean.isEmpty()) return true
    val parsed = runCatching { LocalDate.parse(clean) }.getOrNull() ?: return false
    return !parsed.isAfter(LocalDate.now()) && parsed.year >= 1900
}

@Composable
internal fun profileGenderLabel(value: String?, fallback: String): String =
    when (val key = normalizeProfileGenderKey(value)) {
        "male" -> stringResource(R.string.patient_profile_gender_male)
        "female" -> stringResource(R.string.patient_profile_gender_female)
        "other" -> stringResource(R.string.patient_profile_gender_other)
        "prefer_not_to_say" -> stringResource(R.string.patient_profile_gender_prefer_not_to_say)
        null -> fallback
        else -> key.replaceFirstChar { it.uppercase() }
    }
