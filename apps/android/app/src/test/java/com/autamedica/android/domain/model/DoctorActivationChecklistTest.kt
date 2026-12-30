package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorActivationChecklistTest {

    private val approvedArDoctor = DoctorProfile(
        id = "doc-ar-1",
        userId = "user-ar-1",
        licenseNumber = "145890",
        licenseType = "MN",
        countryCode = "AR",
        specialty = "Clínica Médica",
        active = true,
        isLicenseValidated = true,
        sssValidationStatus = "valid",
        guardApproved = true,
        verificationStatus = "valid",
        hasSignature = false,
        hasStamp = false,
        refepsId = null,
        professionalAddress = "Av. Santa Fe 1500, CABA",
    )

    @Test
    fun `argentine doctor funnel progresses cleanly from 0 of 3 to 3 of 3`() {
        val step0 = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve("user-ar-1", approvedArDoctor),
            phone = null,
            sssMatriculaNacional = null,
        )
        assertThat(step0.totalCount).isEqualTo(3)
        assertThat(step0.completedCount).isEqualTo(0)
        assertThat(step0.isComplete).isFalse()
        assertThat(step0.canAttend).isTrue()
        assertThat(step0.canPrescribe).isFalse()
        assertThat(step0.missingToAttend).isEmpty()
        assertThat(step0.missingToPrescribe).containsExactly(
            DoctorActivationGap.SIGNATURE,
            DoctorActivationGap.STAMP,
            DoctorActivationGap.REFEPS,
        )

        val step1 = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve("user-ar-1", approvedArDoctor.copy(hasSignature = true)),
            phone = "+54 9 11 5555-6666",
            sssMatriculaNacional = "MN145890",
        )
        assertThat(step1.completedCount).isEqualTo(1)
        assertThat(step1.steps[0].status).isEqualTo(DoctorActivationStepStatus.COMPLETED)
        assertThat(step1.steps[1].status).isEqualTo(DoctorActivationStepStatus.IN_PROGRESS)
        assertThat(step1.steps[1].hasSignature).isTrue()
        assertThat(step1.steps[1].hasStamp).isFalse()
        assertThat(step1.steps[2].status).isEqualTo(DoctorActivationStepStatus.IN_PROGRESS)
        assertThat(step1.steps[2].sssAutocompleteAvailable).isTrue()
        assertThat(step1.steps[2].sssSuggestedRefeps).isEqualTo("MN145890")

        val step2 = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve(
                "user-ar-1",
                approvedArDoctor.copy(hasSignature = true, hasStamp = true),
            ),
            phone = "+5491155556666",
            sssMatriculaNacional = "MN145890",
        )
        assertThat(step2.completedCount).isEqualTo(2)
        assertThat(step2.steps[1].status).isEqualTo(DoctorActivationStepStatus.COMPLETED)
        assertThat(step2.missingToPrescribe).containsExactly(DoctorActivationGap.REFEPS)

        val step3 = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve(
                "user-ar-1",
                approvedArDoctor.copy(
                    hasSignature = true,
                    hasStamp = true,
                    refepsId = "541000000001",
                ),
            ),
            phone = "+5491155556666",
            sssMatriculaNacional = "MN145890",
        )
        assertThat(step3.completedCount).isEqualTo(3)
        assertThat(step3.completionPercent).isEqualTo(100)
        assertThat(step3.isComplete).isTrue()
        assertThat(step3.canAttend).isTrue()
        assertThat(step3.canPrescribe).isTrue()
        assertThat(step3.missingToPrescribe).isEmpty()
        assertThat(step3.steps[2].sssAutocompleteAvailable).isFalse()
    }

    @Test
    fun `demo or placeholder refeps never marks step 3 complete and allows SSS suggestion`() {
        val withDemoRefeps = approvedArDoctor.copy(refepsId = "DEMO-REFEPS-AR-001")
        val checklist = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve("user-ar-1", withDemoRefeps),
            phone = "+5491155556666",
            sssMatriculaNacional = "MN145890",
        )
        assertThat(checklist.steps[2].isCompleted).isFalse()
        assertThat(checklist.steps[2].sssAutocompleteAvailable).isTrue()
        assertThat(checklist.steps[2].sssSuggestedRefeps).isEqualTo("MN145890")
        assertThat(isRealRefepsId("DEMO-123")).isFalse()
        assertThat(isRealRefepsId("PENDING-123")).isFalse()
        assertThat(isRealRefepsId("541000000001")).isTrue()
    }

    @Test
    fun `unapproved doctor sees explicit gaps for both attending and prescribing`() {
        val pendingDoctor = approvedArDoctor.copy(
            active = false,
            isLicenseValidated = false,
            guardApproved = false,
            verificationStatus = "pending_review",
            sssValidationStatus = "pending_review",
            professionalAddress = "",
        )
        val checklist = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve("user-ar-1", pendingDoctor),
            phone = "",
        )
        assertThat(checklist.canAttend).isFalse()
        assertThat(checklist.canPrescribe).isFalse()
        assertThat(checklist.missingToAttend).containsAtLeast(
            DoctorActivationGap.IDENTITY,
            DoctorActivationGap.DEGREE,
        )
        assertThat(checklist.missingToPrescribe).containsAtLeast(
            DoctorActivationGap.SIGNATURE,
            DoctorActivationGap.STAMP,
            DoctorActivationGap.REFEPS,
            DoctorActivationGap.ADDRESS,
        )
    }

    @Test
    fun `brazil doctor checklist uses CRM and CPF without REFEPS or SSS autocomplete`() {
        val brDoctor = DoctorProfile(
            id = "doc-br-1",
            userId = "user-br-1",
            licenseNumber = "123456",
            licenseType = "CRM",
            countryCode = "BR",
            ufBrazil = "SP",
            specialty = "Cardiologia",
            active = true,
            isLicenseValidated = true,
            sssValidationStatus = "pending",
            guardApproved = true,
            verificationStatus = "valid",
            hasSignature = true,
            hasStamp = true,
            cpf = null,
        )
        val checklist = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve("user-br-1", brDoctor),
            phone = "+55 11 98888-7777",
            sssMatriculaNacional = "SHOULD_NOT_APPLY",
        )
        assertThat(checklist.isBrazil).isTrue()
        assertThat(checklist.completedCount).isEqualTo(2)
        assertThat(checklist.steps[2].sssAutocompleteAvailable).isFalse()
        assertThat(checklist.steps[2].sssSuggestedRefeps).isNull()
        assertThat(checklist.missingToPrescribe).containsExactly(DoctorActivationGap.CPF)

        val completeBr = resolveDoctorActivationChecklist(
            access = DoctorAccess.resolve("user-br-1", brDoctor.copy(cpf = "52998224725")),
            phone = "+5511988887777",
        )
        assertThat(completeBr.completedCount).isEqualTo(3)
        assertThat(completeBr.isComplete).isTrue()
        assertThat(completeBr.canPrescribe).isTrue()
    }

    @Test
    fun `whatsapp phone validator accepts real numbers and rejects short or empty inputs`() {
        assertThat(normalizeDoctorWhatsAppPhone("+54 9 11 5555-6666")).isEqualTo("+5491155556666")
        assertThat(normalizeDoctorWhatsAppPhone("1155556666")).isEqualTo("1155556666")
        assertThat(isValidDoctorWhatsAppPhone("12345")).isFalse()
        assertThat(isValidDoctorWhatsAppPhone("")).isFalse()
        assertThat(isValidDoctorWhatsAppPhone(null)).isFalse()
    }
}
