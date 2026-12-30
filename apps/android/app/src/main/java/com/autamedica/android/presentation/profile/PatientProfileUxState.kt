package com.autamedica.android.presentation.profile

import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole

internal enum class PatientProfileSection {
    LANGUAGE_REGION,
    PERSONAL_DATA,
    IDENTITY,
    WALLET,
    NOTIFICATIONS,
    PRIVACY,
}

internal enum class PatientProfileScreenState {
    LOADING,
    ERROR,
    EMPTY,
    CONTENT,
}

internal enum class PatientPrivacyAction {
    TOGGLE_SECTION,
    REQUEST_ACCOUNT_DELETION,
    SIGN_OUT,
}

internal fun resolvePatientProfileScreenState(
    isLoading: Boolean,
    hasUser: Boolean,
    error: String?,
): PatientProfileScreenState = when {
    isLoading -> PatientProfileScreenState.LOADING
    !hasUser && !error.isNullOrBlank() -> PatientProfileScreenState.ERROR
    !hasUser -> PatientProfileScreenState.EMPTY
    else -> PatientProfileScreenState.CONTENT
}

internal fun shouldShowRenaperSection(
    role: UserRole?,
    careCountry: String?,
    cpf: String?,
): Boolean = role == UserRole.PATIENT && careCountry == "AR" && cpf.isNullOrBlank()

internal fun shouldShowRenaperSection(
    user: User?,
    snapshot: PatientProfileSnapshot?,
): Boolean = shouldShowRenaperSection(
    role = user?.role,
    careCountry = snapshot?.careCountry,
    cpf = snapshot?.cpf,
)

internal fun initialPatientProfileSection(
    showRenaper: Boolean,
    dni: String?,
): PatientProfileSection? = if (showRenaper && dni.isNullOrBlank()) {
    PatientProfileSection.IDENTITY
} else {
    null
}

internal fun togglePatientProfileSection(
    current: PatientProfileSection?,
    target: PatientProfileSection,
): PatientProfileSection? = if (current == target) null else target

internal fun requiresPrivacyConfirmation(action: PatientPrivacyAction): Boolean = when (action) {
    PatientPrivacyAction.REQUEST_ACCOUNT_DELETION,
    PatientPrivacyAction.SIGN_OUT,
    -> true
    PatientPrivacyAction.TOGGLE_SECTION -> false
}

internal fun countMissingPersonalFields(
    phone: String?,
    birthDate: String?,
    gender: String?,
): Int = listOf(phone, birthDate, gender).count { it.isNullOrBlank() }

internal fun resolveCareCountryHint(
    careCountry: String?,
    marketCurrency: String?,
): String? = careCountry
    ?.trim()
    ?.uppercase()
    ?.takeIf { it.isNotBlank() }
    ?: when (marketCurrency?.trim()?.uppercase()) {
        "BRL" -> "BR"
        "ARS" -> "AR"
        else -> null
    }

internal fun formatPatientLocaleSummary(
    languageTag: String,
    careCountry: String?,
    marketCurrency: String? = null,
): String {
    val normalizedLang = languageTag.trim().lowercase()
    val country = resolveCareCountryHint(careCountry, marketCurrency)
    val languageLabel = when {
        normalizedLang.startsWith("pt") -> "Português"
        else -> "Español"
    }
    return if (country != null) "$languageLabel ($country)" else languageLabel
}
