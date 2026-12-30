package com.autamedica.android.domain.model

const val DOCTOR_ACTIVATION_TOTAL_STEPS = 3

enum class DoctorActivationStepId {
    WHATSAPP_PHONE,
    SIGNATURE_AND_STAMP,
    REFEPS_CREDENTIAL,
}

enum class DoctorActivationStepStatus {
    COMPLETED,
    IN_PROGRESS,
    PENDING,
}

enum class DoctorActivationGap {
    WHATSAPP_PHONE,
    LICENSE,
    SPECIALTY,
    IDENTITY,
    DEGREE,
    SIGNATURE,
    STAMP,
    REFEPS,
    ADDRESS,
    CPF,
    ADMIN_REVIEW,
    IRREGULAR_REVIEW,
}

data class DoctorActivationStep(
    val id: DoctorActivationStepId,
    val status: DoctorActivationStepStatus,
    val hasSignature: Boolean = false,
    val hasStamp: Boolean = false,
    val sssAutocompleteAvailable: Boolean = false,
    val sssSuggestedRefeps: String? = null,
    val currentValuePreview: String? = null,
) {
    val isCompleted: Boolean
        get() = status == DoctorActivationStepStatus.COMPLETED
}

data class DoctorActivationChecklist(
    val careCountry: String?,
    val steps: List<DoctorActivationStep>,
    val canAttend: Boolean,
    val canPrescribe: Boolean,
    val missingToAttend: List<DoctorActivationGap>,
    val missingToPrescribe: List<DoctorActivationGap>,
) {
    val totalCount: Int get() = steps.size
    val completedCount: Int get() = steps.count { it.isCompleted }
    val completionPercent: Int
        get() = if (totalCount == 0) 0 else (completedCount * 100) / totalCount
    val isComplete: Boolean get() = totalCount > 0 && completedCount == totalCount
    val isBrazil: Boolean get() = careCountry.equals("BR", ignoreCase = true)
}

/**
 * Normalizes a doctor WhatsApp phone input while preserving a leading `+`
 * when supplied. Returns `null` when the phone has fewer than 8 or more than 15 digits.
 */
fun normalizeDoctorWhatsAppPhone(raw: String?): String? {
    val trimmed = raw?.trim().orEmpty()
    if (trimmed.isEmpty()) return null
    val digits = trimmed.filter(Char::isDigit)
    if (digits.length !in 8..15) return null
    val hasPlus = trimmed.startsWith("+")
    return if (hasPlus) "+$digits" else digits
}

fun isValidDoctorWhatsAppPhone(raw: String?): Boolean =
    normalizeDoctorWhatsAppPhone(raw) != null

fun isRealRefepsId(raw: String?): Boolean {
    val trimmed = raw?.trim().orEmpty()
    if (trimmed.length < 3) return false
    if (trimmed.startsWith("demo", ignoreCase = true)) return false
    if (trimmed.contains("-demo-", ignoreCase = true)) return false
    if (trimmed.startsWith("pending", ignoreCase = true)) return false
    return true
}

/**
 * Resolves a persisted SSS/REFEPS autocomplete suggestion when an Argentine doctor
 * has not yet configured a real REFEPS code and already has an SSS-validated credential.
 */
fun resolveSssAutocompleteCandidate(
    doctor: DoctorProfile?,
    sssMatriculaNacional: String?,
    sssValidationStatusOverride: String? = null,
): String? {
    if (doctor?.countryCode.equals("BR", ignoreCase = true)) return null
    if (isRealRefepsId(doctor?.refepsId)) return null
    val status = (doctor?.sssValidationStatus ?: sssValidationStatusOverride)?.trim()?.lowercase()
    if (status != "valid") return null
    return sssMatriculaNacional?.trim()?.takeIf(::isRealRefepsId)
}

/**
 * Builds the live 3-step post-registration activation checklist for a doctor:
 * 1. WhatsApp contact phone
 * 2. Visual signature & stamp (captured via phone camera, gallery, or drawing)
 * 3. REFEPS code (AR, autocompleted from SSS when available) or CRM/CPF (BR)
 *
 * Also computes explicit gaps for attending patients (`missingToAttend`) and
 * issuing prescriptions (`missingToPrescribe`) without relaxing server-backed
 * [DoctorAccess] gates.
 */
fun resolveDoctorActivationChecklist(
    access: DoctorAccess,
    phone: String?,
    sssMatriculaNacional: String? = null,
    sssValidationStatusOverride: String? = null,
): DoctorActivationChecklist {
    val profile = access.profile
    val careCountry = profile?.countryCode?.trim()?.uppercase()?.takeIf { it == "AR" || it == "BR" }
    val isBrazil = careCountry == "BR"

    val normalizedPhone = normalizeDoctorWhatsAppPhone(phone)
    val phoneStep = DoctorActivationStep(
        id = DoctorActivationStepId.WHATSAPP_PHONE,
        status = if (normalizedPhone != null) {
            DoctorActivationStepStatus.COMPLETED
        } else {
            DoctorActivationStepStatus.PENDING
        },
        currentValuePreview = phone?.trim()?.takeIf { normalizedPhone != null },
    )

    val hasSignature = profile?.hasSignature == true
    val hasStamp = profile?.hasStamp == true
    val visualStep = DoctorActivationStep(
        id = DoctorActivationStepId.SIGNATURE_AND_STAMP,
        status = when {
            hasSignature && hasStamp -> DoctorActivationStepStatus.COMPLETED
            hasSignature || hasStamp -> DoctorActivationStepStatus.IN_PROGRESS
            else -> DoctorActivationStepStatus.PENDING
        },
        hasSignature = hasSignature,
        hasStamp = hasStamp,
    )

    val sssCandidate = resolveSssAutocompleteCandidate(
        doctor = profile,
        sssMatriculaNacional = sssMatriculaNacional,
        sssValidationStatusOverride = sssValidationStatusOverride,
    )
    val refepsStep = if (isBrazil) {
        val hasValidCrm = !profile?.licenseNumber.isProvisionalLicense() &&
            profile?.ufBrazil?.trim()?.uppercase() in DOCTOR_BRAZIL_UFS
        val hasValidCpf = isValidBrazilianCpf(profile?.cpf)
        val brStatus = when {
            hasValidCrm && hasValidCpf -> DoctorActivationStepStatus.COMPLETED
            hasValidCrm || hasValidCpf -> DoctorActivationStepStatus.IN_PROGRESS
            else -> DoctorActivationStepStatus.PENDING
        }
        DoctorActivationStep(
            id = DoctorActivationStepId.REFEPS_CREDENTIAL,
            status = brStatus,
            currentValuePreview = if (hasValidCrm) {
                "CRM-${profile?.ufBrazil?.trim()?.uppercase()} ${profile?.licenseNumber?.filter(Char::isDigit)}"
            } else {
                null
            },
        )
    } else {
        val hasRefeps = isRealRefepsId(profile?.refepsId)
        val effectiveSssStatus = (profile?.sssValidationStatus ?: sssValidationStatusOverride)?.trim()?.lowercase()
        val hasSssReady = !hasRefeps && (sssCandidate != null || effectiveSssStatus == "valid")
        DoctorActivationStep(
            id = DoctorActivationStepId.REFEPS_CREDENTIAL,
            status = when {
                hasRefeps -> DoctorActivationStepStatus.COMPLETED
                hasSssReady -> DoctorActivationStepStatus.IN_PROGRESS
                else -> DoctorActivationStepStatus.PENDING
            },
            sssAutocompleteAvailable = hasSssReady,
            sssSuggestedRefeps = sssCandidate,
            currentValuePreview = profile?.refepsId?.trim()?.takeIf { hasRefeps },
        )
    }

    val missingToAttend = buildList {
        if (!access.canPractice) {
            if (DoctorCredential.LICENSE in access.missing) add(DoctorActivationGap.LICENSE)
            if (DoctorCredential.SPECIALTY in access.missing) add(DoctorActivationGap.SPECIALTY)
            if (DoctorCredential.IDENTITY in access.missing) add(DoctorActivationGap.IDENTITY)
            if (DoctorCredential.DEGREE in access.missing) add(DoctorActivationGap.DEGREE)
            when (access.status) {
                DoctorAccessStatus.PENDING_REVIEW -> add(DoctorActivationGap.ADMIN_REVIEW)
                DoctorAccessStatus.IRREGULAR -> add(DoctorActivationGap.IRREGULAR_REVIEW)
                else -> Unit
            }
        }
    }

    val missingToPrescribe = buildList {
        if (!access.canIssuePrescription) {
            if (!access.canPractice) {
                if (DoctorCredential.LICENSE in access.missing) add(DoctorActivationGap.LICENSE)
                if (access.status == DoctorAccessStatus.PENDING_REVIEW) add(DoctorActivationGap.ADMIN_REVIEW)
                if (access.status == DoctorAccessStatus.IRREGULAR) add(DoctorActivationGap.IRREGULAR_REVIEW)
            }
            if (DoctorCredential.SPECIALTY in access.missing) add(DoctorActivationGap.SPECIALTY)
            if (isBrazil) {
                if (!isValidBrazilianCpf(profile?.cpf)) add(DoctorActivationGap.CPF)
            } else {
                if (!hasSignature) add(DoctorActivationGap.SIGNATURE)
                if (!hasStamp) add(DoctorActivationGap.STAMP)
                if (!isRealRefepsId(profile?.refepsId)) add(DoctorActivationGap.REFEPS)
                if (profile?.professionalAddress.isNullOrBlank()) add(DoctorActivationGap.ADDRESS)
            }
        }
    }.distinct()

    return DoctorActivationChecklist(
        careCountry = careCountry,
        steps = listOf(phoneStep, visualStep, refepsStep),
        canAttend = access.canPractice,
        canPrescribe = access.canIssuePrescription,
        missingToAttend = missingToAttend,
        missingToPrescribe = missingToPrescribe,
    )
}
