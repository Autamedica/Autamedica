package com.autamedica.android.domain.model

enum class DoctorAccessStatus { LOADING, CREDENTIALS_REQUIRED, PENDING_REVIEW, APPROVED, IRREGULAR, ERROR }
enum class DoctorAccessError { SESSION, PROFILE, IDENTITY, APPROVAL, TIMEOUT }

enum class DoctorCredential(val fileKind: String? = null) {
    LICENSE, SPECIALTY, IDENTITY("identity"), DEGREE("degree"), STAMP, SIGNATURE, REFEPS, ADDRESS, CPF,
}

data class DoctorCredentialFile(
    val kind: String,
    val status: String,
    val submittedAt: String,
    val reviewedAt: String? = null,
    val correctionReason: String? = null,
)

/** A confirmed absence is different from a failed read or an RLS-filtered query. */
class DoctorProfileMissingException : IllegalStateException("DOCTOR_PROFILE_MISSING")

fun String?.isProvisionalLicense(): Boolean =
    isNullOrBlank() || trim().startsWith("PENDING", ignoreCase = true)

fun DoctorProfile?.credentialGaps(): List<DoctorCredential> = buildList {
    val doctor = this@credentialGaps
    val provisional = doctor?.licenseNumber.isProvisionalLicense()
    if (provisional || doctor?.countryCode == null ||
        InCallDocumentPolicy.doctorCountry(doctor.licenseType, doctor.countryCode, doctor.ufBrazil) != doctor.countryCode
    ) add(DoctorCredential.LICENSE)
    if (doctor?.specialty.isNullOrBlank() ||
        (provisional && doctor?.specialty?.trim().equals("General", ignoreCase = true))
    ) add(DoctorCredential.SPECIALTY)
    for (item in listOf(DoctorCredential.IDENTITY, DoctorCredential.DEGREE)) {
        if (doctor?.credentialFiles?.none { it.kind == item.fileKind && it.status in setOf("pending_review", "accepted") } != false) {
            add(item)
        }
    }
    if (doctor?.hasStamp != true) add(DoctorCredential.STAMP)
    if (doctor?.hasSignature != true) add(DoctorCredential.SIGNATURE)
    if (doctor?.countryCode == "AR") {
        if (doctor.refepsId.isNullOrBlank() || doctor.refepsId.trim().startsWith("demo", ignoreCase = true)) {
            add(DoctorCredential.REFEPS)
        }
        if (doctor.professionalAddress.isNullOrBlank()) add(DoctorCredential.ADDRESS)
    }
    if (doctor?.countryCode == "BR" && !isValidBrazilianCpf(doctor.cpf)) add(DoctorCredential.CPF)
}

/** Only a server decision for this identity grants access. A file upload never grants it. */
class DoctorAccess private constructor(
    val status: DoctorAccessStatus,
    val profile: DoctorProfile? = null,
    val failure: DoctorAccessError? = null,
) {
    val canPractice: Boolean get() = status == DoctorAccessStatus.APPROVED
    val credentials = DoctorCredential.entries.filter {
        when (it) {
            DoctorCredential.CPF -> profile?.countryCode == "BR"
            DoctorCredential.REFEPS, DoctorCredential.ADDRESS -> profile?.countryCode == "AR"
            else -> true
        }
    }
    val missing: List<DoctorCredential> = profile.credentialGaps()

    // Only the professional checklist and the administrator decision count.
    val totalChecks get() = credentials.size + 1
    val completedChecks get() = credentials.count { it !in missing } + if (canPractice) 1 else 0
    val completionPercent get() = 100 * completedChecks / totalChecks

    // Existing approvals predate private file uploads. Local AR documents also need
    // their visual assets. BR signatures are handled by the verified Memed flow.
    val canIssue: Boolean get() = canPractice && profile != null && DoctorCredential.SPECIALTY !in missing &&
        if (profile.countryCode == "BR") isValidBrazilianCpf(profile.cpf)
        else profile.hasSignature && profile.hasStamp

    val canIssuePrescription: Boolean get() = canIssue && DoctorCredential.REFEPS !in missing &&
        DoctorCredential.ADDRESS !in missing

    fun missingForIssuance(prescription: Boolean): List<DoctorCredential> = missing.filter {
        when (it) {
            DoctorCredential.REFEPS, DoctorCredential.ADDRESS -> prescription
            DoctorCredential.SPECIALTY -> true
            DoctorCredential.STAMP, DoctorCredential.SIGNATURE -> profile?.countryCode == "AR"
            DoctorCredential.CPF -> true
            else -> false
        }
    }

    companion object {
        fun loading() = DoctorAccess(DoctorAccessStatus.LOADING)
        fun error(problem: DoctorAccessError) = DoctorAccess(DoctorAccessStatus.ERROR, failure = problem)
        fun missingProfile() = DoctorAccess(DoctorAccessStatus.CREDENTIALS_REQUIRED)

        fun resolve(userId: String, doctor: DoctorProfile): DoctorAccess {
            if (userId.isBlank() || doctor.userId != userId || doctor.id.isBlank()) {
                return error(DoctorAccessError.IDENTITY)
            }
            if (doctor.guardApproved == null || doctor.verificationStatus.isNullOrBlank()) {
                return error(DoctorAccessError.APPROVAL)
            }
            val status = doctor.verificationStatus.lowercase()
            val gaps = doctor.credentialGaps()
            val state = when {
                status in setOf("rejected", "suspended", "cassado", "revoked", "invalid") ->
                    DoctorAccessStatus.IRREGULAR
                doctor.guardApproved -> {
                    val validated = when (doctor.countryCode) {
                        "AR" -> status in setOf("valid", "exempt") && doctor.sssValidationStatus == status
                        "BR" -> status == "valid" && doctor.ufBrazil.orEmpty() in DOCTOR_BRAZIL_UFS &&
                            doctor.licenseNumber.any(Char::isDigit)
                        else -> false
                    }
                    if (!validated || !doctor.active || !doctor.isLicenseValidated ||
                        DoctorCredential.LICENSE in gaps
                    ) DoctorAccessStatus.IRREGULAR else DoctorAccessStatus.APPROVED
                }
                doctor.credentialFiles.any { it.status == "rejected" } -> DoctorAccessStatus.IRREGULAR
                DoctorCredential.LICENSE in gaps || DoctorCredential.SPECIALTY in gaps ->
                    DoctorAccessStatus.CREDENTIALS_REQUIRED
                status !in setOf("pending", "pending_review") -> DoctorAccessStatus.IRREGULAR
                gaps.isNotEmpty() -> DoctorAccessStatus.CREDENTIALS_REQUIRED
                else -> DoctorAccessStatus.PENDING_REVIEW
            }
            return DoctorAccess(state, doctor)
        }
    }
}
