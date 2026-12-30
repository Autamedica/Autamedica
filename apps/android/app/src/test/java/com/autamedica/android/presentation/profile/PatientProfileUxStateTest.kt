package com.autamedica.android.presentation.profile

import com.autamedica.android.domain.model.UserRole
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class PatientProfileUxStateTest {

    @Test
    fun resolveScreenStateHandlesLoadingErrorEmptyAndContent() {
        assertThat(resolvePatientProfileScreenState(isLoading = true, hasUser = false, error = null))
            .isEqualTo(PatientProfileScreenState.LOADING)
        assertThat(resolvePatientProfileScreenState(isLoading = false, hasUser = false, error = "Sin conexión"))
            .isEqualTo(PatientProfileScreenState.ERROR)
        assertThat(resolvePatientProfileScreenState(isLoading = false, hasUser = false, error = null))
            .isEqualTo(PatientProfileScreenState.EMPTY)
        assertThat(resolvePatientProfileScreenState(isLoading = false, hasUser = true, error = "Aviso"))
            .isEqualTo(PatientProfileScreenState.CONTENT)
    }

    @Test
    fun toggleSectionKeepsAtMostOneSectionExpandedAtATime() {
        val openedLocale = togglePatientProfileSection(null, PatientProfileSection.LANGUAGE_REGION)
        assertThat(openedLocale).isEqualTo(PatientProfileSection.LANGUAGE_REGION)

        val switchedToNotifications = togglePatientProfileSection(openedLocale, PatientProfileSection.NOTIFICATIONS)
        assertThat(switchedToNotifications).isEqualTo(PatientProfileSection.NOTIFICATIONS)

        val switchedToPrivacy = togglePatientProfileSection(switchedToNotifications, PatientProfileSection.PRIVACY)
        assertThat(switchedToPrivacy).isEqualTo(PatientProfileSection.PRIVACY)

        val collapsedPrivacy = togglePatientProfileSection(switchedToPrivacy, PatientProfileSection.PRIVACY)
        assertThat(collapsedPrivacy).isNull()
    }

    @Test
    fun initialSectionInterruptsOnlyWhenArgentinePatientLacksDni() {
        assertThat(initialPatientProfileSection(showRenaper = true, dni = null))
            .isEqualTo(PatientProfileSection.IDENTITY)
        assertThat(initialPatientProfileSection(showRenaper = true, dni = "30111222"))
            .isNull()
        assertThat(initialPatientProfileSection(showRenaper = false, dni = null))
            .isNull()
    }

    @Test
    fun shouldShowRenaperSectionAppliesOnlyToArgentinePatientsWithoutCpf() {
        assertThat(shouldShowRenaperSection(UserRole.PATIENT, "AR", null)).isTrue()
        assertThat(shouldShowRenaperSection(UserRole.PATIENT, "AR", "")).isTrue()
        assertThat(shouldShowRenaperSection(UserRole.PATIENT, "AR", "12345678909")).isFalse()
        assertThat(shouldShowRenaperSection(UserRole.PATIENT, "BR", null)).isFalse()
        assertThat(shouldShowRenaperSection(UserRole.DOCTOR, "AR", null)).isFalse()
    }

    @Test
    fun privacyConfirmationRequiredOnlyForSensitiveActions() {
        assertThat(requiresPrivacyConfirmation(PatientPrivacyAction.REQUEST_ACCOUNT_DELETION)).isTrue()
        assertThat(requiresPrivacyConfirmation(PatientPrivacyAction.SIGN_OUT)).isTrue()
        assertThat(requiresPrivacyConfirmation(PatientPrivacyAction.TOGGLE_SECTION)).isFalse()
    }

    @Test
    fun countMissingPersonalFieldsReflectsBlankOptionalValues() {
        assertThat(countMissingPersonalFields("+541155551111", "1990-05-10", "female")).isEqualTo(0)
        assertThat(countMissingPersonalFields("", "1990-05-10", "female")).isEqualTo(1)
        assertThat(countMissingPersonalFields(null, " ", null)).isEqualTo(3)
    }

    @Test
    fun formatPatientLocaleSummaryFormatsPtAndEsWithCountryFallback() {
        assertThat(formatPatientLocaleSummary("pt-BR", "BR")).isEqualTo("Português (BR)")
        assertThat(formatPatientLocaleSummary("es-AR", "AR")).isEqualTo("Español (AR)")
        assertThat(formatPatientLocaleSummary("pt", null, marketCurrency = "BRL")).isEqualTo("Português (BR)")
        assertThat(formatPatientLocaleSummary("es", null, marketCurrency = "ARS")).isEqualTo("Español (AR)")
        assertThat(formatPatientLocaleSummary("es", null, marketCurrency = null)).isEqualTo("Español")
    }
}
