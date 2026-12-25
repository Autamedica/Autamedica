package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.model.VademecumTargetType
import com.autamedica.android.domain.model.VademecumValidationError
import com.autamedica.android.domain.model.VademecumValidationRules
import com.autamedica.android.domain.model.VademecumVerdict
import com.google.common.truth.Truth.assertThat
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import java.io.File
import java.io.IOException

class VademecumValidationErrorMappingTest {

    @Test
    fun mapsAllContractRpcErrorsDeterministically() {
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("doctor_verification_required")))
            .isEqualTo(VademecumValidationError.DoctorVerificationRequired)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("42501: validation_locked_pending_peer_review")))
            .isEqualTo(VademecumValidationError.ValidationLocked)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("23505 duplicate key value")))
            .isEqualTo(VademecumValidationError.ValidationConflict)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("JWT expired 401")))
            .isEqualTo(VademecumValidationError.SessionExpired)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("P0002 interaction_not_found")))
            .isEqualTo(VademecumValidationError.InteractionNotFound)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("22023 interaction_not_published")))
            .isEqualTo(VademecumValidationError.InteractionNotPublished)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("22023 nuance_comment_too_long")))
            .isEqualTo(VademecumValidationError.NuanceCommentTooLong)
        assertThat(VademecumValidationRules.mapThrowable(IllegalStateException("PGRST202 Could not find the function")))
            .isEqualTo(VademecumValidationError.ServiceUnavailable)
        assertThat(VademecumValidationRules.mapThrowable(IOException("timeout")))
            .isEqualTo(VademecumValidationError.Network)
    }

    @Test
    fun parsesSyntheticQueueAndUpsertPayloadsMatchingWebRpcSchema() {
        val queueJson = Json.parseToJsonElement(
            """
            {
              "items": [
                {
                  "id": "INT-SYNTH-01",
                  "source_chapter_id": "CH-58",
                  "source_pages": "p. 1140",
                  "drug_a_id": "DRG-A",
                  "drug_a_name_es": "Amoxicilina",
                  "drug_a_priority": "P1",
                  "target_type": "family",
                  "target_family_id": "FAM-B",
                  "target_family_name_es": "Anticoagulantes orales",
                  "interaction_type": "pharmacodynamic",
                  "severity_tier": "moderate_monitor",
                  "clinical_consequence": "Aumento de RIN.",
                  "action_now": "Monitorear RIN.",
                  "bibliographic_ref": "Goodman & Gilman 14e",
                  "total_validations": 3,
                  "correct_count": 2,
                  "correct_with_nuance_count": 1,
                  "incorrect_count": 0,
                  "my_validation": {
                    "id": "val-synth-01",
                    "verdict": "correct_with_nuance",
                    "nuance_comment": "Vigilar en mayores de 65 años",
                    "status": "active",
                    "revision_number": 2,
                    "updated_at": "2026-12-25T15:00:00Z"
                  }
                }
              ],
              "total": 12,
              "limit": 25,
              "offset": 0,
              "caller_is_verified_doctor": true
            }
            """.trimIndent(),
        ).jsonObject

        val page = VademecumValidationJsonParser.parseQueuePage(queueJson)
        assertThat(page.total).isEqualTo(12)
        assertThat(page.callerIsVerifiedDoctor).isTrue()
        assertThat(page.items).hasSize(1)

        val item = page.items.single()
        assertThat(item.id).isEqualTo("INT-SYNTH-01")
        assertThat(item.targetType).isEqualTo(VademecumTargetType.FAMILY)
        assertThat(item.severityTier).isEqualTo(VademecumSeverityTier.MODERATE_MONITOR)
        assertThat(item.myValidation?.verdict).isEqualTo(VademecumVerdict.CORRECT_WITH_NUANCE)
        assertThat(item.myValidation?.revisionNumber).isEqualTo(2)
    }

    @Test
    fun spanishAndPortugueseStringResourcesHaveExactKeyParityAndZeroForbiddenClaims() {
        val resRoot = listOf(
            File("src/main/res"),
            File("app/src/main/res"),
            File("apps/android/app/src/main/res"),
        ).firstOrNull { File(it, "values/strings_vademecum_validator.xml").exists() }
        assertThat(resRoot).isNotNull()

        val esFile = File(resRoot!!, "values/strings_vademecum_validator.xml")
        val ptFile = File(resRoot, "values-pt/strings_vademecum_validator.xml")
        val ptBrFile = File(resRoot, "values-pt-rBR/strings_vademecum_validator.xml")

        val keyRegex = Regex("""<string\s+name="([^"]+)"""")
        val esText = esFile.readText()
        val ptText = ptFile.readText()
        val ptBrText = ptBrFile.readText()

        val esKeys = keyRegex.findAll(esText).map { it.groupValues[1] }.toSet()
        val ptKeys = keyRegex.findAll(ptText).map { it.groupValues[1] }.toSet()
        val ptBrKeys = keyRegex.findAll(ptBrText).map { it.groupValues[1] }.toSet()

        assertThat(esKeys).isNotEmpty()
        assertThat(ptKeys).containsExactlyElementsIn(esKeys)
        assertThat(ptBrKeys).containsExactlyElementsIn(esKeys)

        // Never promise Eduardo's license or a new central clinical approver gate
        for (content in listOf(esText, ptText, ptBrText)) {
            val lower = content.lowercase()
            assertThat(lower).doesNotContain("eduardo")
            assertThat(lower).doesNotContain("aprobador clínico")
            assertThat(lower).doesNotContain("aprovador clínico")
        }
    }
}
