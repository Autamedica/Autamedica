package com.autamedica.android.presentation.auth

import com.autamedica.android.domain.model.UserRole

enum class OnboardingStep(val index: Int) {
    ROLE(0),
    ACCOUNT(1),
    ;

    val stepNumber: Int
        get() = index + 1

    companion object {
        val totalSteps: Int = entries.size
    }
}

enum class OnboardingAccessMode {
    QUICK,
    EMAIL,
}

data class OnboardingStepPresentation(
    val step: OnboardingStep,
    val stepNumber: Int,
    val totalSteps: Int,
    val progressFraction: Float,
    val canGoBack: Boolean,
)

object OnboardingFlowPolicy {

    val supportedRoles: List<UserRole> = listOf(
        UserRole.PATIENT,
        UserRole.DOCTOR,
        UserRole.PHARMACIST,
        UserRole.COMPANY,
    )

    fun resolveInitialRole(initialRoleName: String): UserRole {
        val normalized = initialRoleName.trim().lowercase()
        return supportedRoles.firstOrNull { it.wireName == normalized } ?: UserRole.PATIENT
    }

    fun presentationFor(step: OnboardingStep): OnboardingStepPresentation {
        val total = OnboardingStep.totalSteps
        return OnboardingStepPresentation(
            step = step,
            stepNumber = step.stepNumber,
            totalSteps = total,
            progressFraction = step.stepNumber.toFloat() / total.toFloat(),
            canGoBack = step != OnboardingStep.ROLE,
        )
    }

    fun nextStep(current: OnboardingStep): OnboardingStep = when (current) {
        OnboardingStep.ROLE -> OnboardingStep.ACCOUNT
        OnboardingStep.ACCOUNT -> OnboardingStep.ACCOUNT
    }

    fun previousStep(current: OnboardingStep): OnboardingStep = when (current) {
        OnboardingStep.ROLE -> OnboardingStep.ROLE
        OnboardingStep.ACCOUNT -> OnboardingStep.ROLE
    }

    fun canSubmitEmailRegistration(
        email: String,
        password: String,
        confirmPassword: String,
        acceptedTerms: Boolean,
        isLoading: Boolean,
        isGoogleLoading: Boolean,
    ): Boolean {
        return email.isNotBlank() &&
            password.isNotBlank() &&
            confirmPassword.isNotBlank() &&
            acceptedTerms &&
            !isLoading &&
            !isGoogleLoading
    }
}
