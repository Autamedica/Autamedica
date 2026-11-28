package com.autamedica.android.data.repository

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MemedAtestadoFilterTest {
    @Test
    fun `pure Memed atestado with generic medication_name is filtered from prescriptions`() {
        val provider = Json.parseToJsonElement(
            """
            {
              "document_type": "atestado",
              "has_atestado": true,
              "medications": [],
              "medication_name": "Atestado médico Memed"
            }
            """.trimIndent(),
        ).jsonObject

        assertTrue(isPureMemedAtestado(provider))
    }

    @Test
    fun `mixed Memed prescription with medication and atestado remains in prescriptions`() {
        val provider = Json.parseToJsonElement(
            """
            {
              "document_type": "prescription",
              "has_atestado": true,
              "medications": [{"nome": "Dipirona 500mg"}],
              "medication_name": "Dipirona 500mg"
            }
            """.trimIndent(),
        ).jsonObject

        assertFalse(isPureMemedAtestado(provider))
    }

    @Test
    fun `pure Memed atestado with only custom atestado medication item is filtered`() {
        val provider = Json.parseToJsonElement(
            """
            {
              "document_type": "atestado",
              "has_atestado": true,
              "medications": [{"tipo": "custom", "custom_categoria": "atestado", "nome": "Atestado 2 dias"}],
              "medication_name": "Atestado médico Memed"
            }
            """.trimIndent(),
        ).jsonObject

        assertTrue(isPureMemedAtestado(provider))
    }

    @Test
    fun `standard Memed prescription is never filtered`() {
        val provider = Json.parseToJsonElement(
            """
            {
              "document_type": "prescription",
              "has_atestado": false,
              "medications": [{"nome": "Losartana 50mg"}],
              "medication_name": "Losartana 50mg"
            }
            """.trimIndent(),
        ).jsonObject

        assertFalse(isPureMemedAtestado(provider))
    }

    @Test
    fun `malformed non-primitive provider fields do not crash isPureMemedAtestado`() {
        val provider = Json.parseToJsonElement(
            """
            {
              "document_type": {"unexpected": "object"},
              "has_atestado": [true],
              "medications": [{"tipo": ["custom"], "custom_categoria": {"nested": "atestado"}}],
              "medication_name": {"text": "Atestado"}
            }
            """.trimIndent(),
        ).jsonObject

        assertFalse(isPureMemedAtestado(provider))
        assertFalse(isPureMemedAtestado(null))
    }
}
