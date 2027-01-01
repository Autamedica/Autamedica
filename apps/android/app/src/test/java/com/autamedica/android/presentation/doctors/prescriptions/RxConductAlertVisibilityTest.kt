package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.google.common.truth.Truth.assertThat
import org.junit.Test

/** Issue #1529: the emission alert slot is 0 lines unless the alert changes conduct. */
class RxConductAlertVisibilityTest {

    @Test
    fun `hidden when there is no evaluation`() {
        assertThat(shouldShowConductChangingAlert(null, "")).isFalse()
    }

    @Test
    fun `hidden for tiers that do not change conduct`() {
        listOf(
            GuardiaDecisionTier.CLEAR,
            GuardiaDecisionTier.MODERATE_MONITOR,
            GuardiaDecisionTier.INCOMPLETE_COVERAGE,
            GuardiaDecisionTier.PENDING_CLINICAL_APPROVAL,
        ).forEach { tier ->
            assertThat(shouldShowConductChangingAlert(tier, "")).isFalse()
        }
    }

    @Test
    fun `visible for contraindicated and major action required`() {
        assertThat(shouldShowConductChangingAlert(GuardiaDecisionTier.CONTRAINDICATED, "")).isTrue()
        assertThat(shouldShowConductChangingAlert(GuardiaDecisionTier.MAJOR_ACTION_REQUIRED, "  ")).isTrue()
    }

    @Test
    fun `hidden once the doctor already justified the override`() {
        assertThat(
            shouldShowConductChangingAlert(GuardiaDecisionTier.MAJOR_ACTION_REQUIRED, "Beneficio supera el riesgo"),
        ).isFalse()
    }
}
