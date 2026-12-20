package com.autamedica.android.presentation.auth

import com.autamedica.android.domain.model.UserRole
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OnboardingFlowPolicyTest {

    @Test
    fun `resolveInitialRole matches supported wire names case-insensitively`() {
        OnboardingFlowPolicy.supportedRoles.forEach { role ->
            assertEquals(
                role,
                OnboardingFlowPolicy.resolveInitialRole("  ${role.wireName.uppercase()}  "),
            )
        }
    }

    @Test
    fun `resolveInitialRole falls back to patient for unknown or blank roles`() {
        assertEquals(UserRole.PATIENT, OnboardingFlowPolicy.resolveInitialRole(""))
        assertEquals(UserRole.PATIENT, OnboardingFlowPolicy.resolveInitialRole("unknown_role"))
    }

    @Test
    fun `presentationFor computes step number progress and back navigation`() {
        val roleStep = OnboardingFlowPolicy.presentationFor(OnboardingStep.ROLE)
        assertEquals(1, roleStep.stepNumber)
        assertEquals(2, roleStep.totalSteps)
        assertEquals(0.5f, roleStep.progressFraction, 0.001f)
        assertFalse(roleStep.canGoBack)

        val accountStep = OnboardingFlowPolicy.presentationFor(OnboardingStep.ACCOUNT)
        assertEquals(2, accountStep.stepNumber)
        assertEquals(2, accountStep.totalSteps)
        assertEquals(1.0f, accountStep.progressFraction, 0.001f)
        assertTrue(accountStep.canGoBack)
    }

    @Test
    fun `step transitions advance and rewind within bounds`() {
        assertEquals(OnboardingStep.ACCOUNT, OnboardingFlowPolicy.nextStep(OnboardingStep.ROLE))
        assertEquals(OnboardingStep.ACCOUNT, OnboardingFlowPolicy.nextStep(OnboardingStep.ACCOUNT))
        assertEquals(OnboardingStep.ROLE, OnboardingFlowPolicy.previousStep(OnboardingStep.ACCOUNT))
        assertEquals(OnboardingStep.ROLE, OnboardingFlowPolicy.previousStep(OnboardingStep.ROLE))
    }

    @Test
    fun `canSubmitEmailRegistration requires non-blank fields accepted terms and idle state`() {
        assertTrue(
            OnboardingFlowPolicy.canSubmitEmailRegistration(
                email = "user@example.com",
                password = "secret",
                confirmPassword = "secret",
                acceptedTerms = true,
                isLoading = false,
                isGoogleLoading = false,
            ),
        )

        assertFalse(
            OnboardingFlowPolicy.canSubmitEmailRegistration(
                email = " ",
                password = "secret",
                confirmPassword = "secret",
                acceptedTerms = true,
                isLoading = false,
                isGoogleLoading = false,
            ),
        )

        assertFalse(
            OnboardingFlowPolicy.canSubmitEmailRegistration(
                email = "user@example.com",
                password = "secret",
                confirmPassword = "secret",
                acceptedTerms = false,
                isLoading = false,
                isGoogleLoading = false,
            ),
        )

        assertFalse(
            OnboardingFlowPolicy.canSubmitEmailRegistration(
                email = "user@example.com",
                password = "secret",
                confirmPassword = "secret",
                acceptedTerms = true,
                isLoading = true,
                isGoogleLoading = false,
            ),
        )

        assertFalse(
            OnboardingFlowPolicy.canSubmitEmailRegistration(
                email = "user@example.com",
                password = "secret",
                confirmPassword = "secret",
                acceptedTerms = true,
                isLoading = false,
                isGoogleLoading = true,
            ),
        )
    }
}
