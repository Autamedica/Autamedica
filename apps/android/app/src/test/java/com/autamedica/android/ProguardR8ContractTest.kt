package com.autamedica.android

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ProguardR8ContractTest {

    private val proguardRulesFile: File by lazy {
        listOf(
            File("proguard-rules.pro"),
            File("app/proguard-rules.pro"),
            File("apps/android/app/proguard-rules.pro"),
        ).first { it.exists() }
    }

    @Test
    fun `proguard rules keep reflective no-arg constructors for Firebase and ML Kit registrars under R8 full mode`() {
        val rules = proguardRulesFile.readText()
        val normalized = rules.replace(Regex("\\s+"), " ")

        assertTrue(
            "Expected R8 keep rule for ComponentRegistrar no-arg constructors",
            normalized.contains("-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }"),
        )
        assertTrue(
            "Expected R8 keep rule for Firebase Registrar no-arg constructors",
            normalized.contains("-keep class com.google.firebase.**Registrar { <init>(); }"),
        )
        assertTrue(
            "Expected R8 keep rule for ML Kit Registrar no-arg constructors",
            normalized.contains("-keep class com.google.mlkit.**Registrar { <init>(); }"),
        )
    }
}
