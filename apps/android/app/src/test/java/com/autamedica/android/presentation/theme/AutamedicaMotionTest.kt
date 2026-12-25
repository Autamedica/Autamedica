package com.autamedica.android.presentation.theme

import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File

class AutamedicaMotionTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `named motion durations are strictly ordered and fast for clinical ER workflows`() {
        val durations = listOf(
            AutamedicaMotion.Duration.Instant,
            AutamedicaMotion.Duration.Micro,
            AutamedicaMotion.Duration.Quick,
            AutamedicaMotion.Duration.Standard,
            AutamedicaMotion.Duration.Emphasized,
        )
        assertThat(durations).isInStrictOrder()
        assertThat(AutamedicaMotion.Duration.Instant).isEqualTo(0)
        assertThat(AutamedicaMotion.Duration.Emphasized).isAtMost(300)
    }

    @Test
    fun `resolveDuration collapses every motion token to Instant when reduced motion is active`() {
        val tokens = listOf(
            AutamedicaMotion.Duration.Micro,
            AutamedicaMotion.Duration.Quick,
            AutamedicaMotion.Duration.Standard,
            AutamedicaMotion.Duration.Emphasized,
        )
        tokens.forEach { duration ->
            assertThat(AutamedicaMotion.resolveDuration(duration, reducedMotion = false)).isEqualTo(duration)
            assertThat(AutamedicaMotion.resolveDuration(duration, reducedMotion = true))
                .isEqualTo(AutamedicaMotion.Duration.Instant)
        }
    }

    @Test
    fun `named easing curves satisfy normalized start and end bounds without overshoot`() {
        val curves = listOf(
            "Standard" to AutamedicaMotion.Easing.Standard,
            "Decelerate" to AutamedicaMotion.Easing.Decelerate,
            "Accelerate" to AutamedicaMotion.Easing.Accelerate,
            "Linear" to AutamedicaMotion.Easing.Linear,
        )
        curves.forEach { (name, easing) ->
            assertWithMessage("$name easing at t=0").that(easing.transform(0f)).isWithin(1e-4f).of(0f)
            assertWithMessage("$name easing at t=1").that(easing.transform(1f)).isWithin(1e-4f).of(1f)
            val mid = easing.transform(0.5f)
            assertWithMessage("$name easing at t=0.5 stays within [0, 1]").that(mid).isAtLeast(0f)
            assertWithMessage("$name easing at t=0.5 stays within [0, 1]").that(mid).isAtMost(1f)
        }
    }

    @Test
    fun `theme wires LocalReducedMotion and motion governs tabs, filters, lists, and detail navigation`() {
        val themeSrc = File(androidMainDir, "presentation/theme/Theme.kt").readText()
        val navHostSrc = File(androidMainDir, "navigation/AppNavHost.kt").readText()
        val mainSrc = File(androidMainDir, "presentation/main/MainScreen.kt").readText()
        val docTabsSrc = File(androidMainDir, "presentation/doctors/prescriptions/DoctorDocumentsTabScreen.kt").readText()
        val consultTabsSrc = File(androidMainDir, "presentation/consultation/PatientConsultTabScreen.kt").readText()
        val rxListSrc = File(androidMainDir, "presentation/doctors/prescriptions/DoctorPrescriptionsScreen.kt").readText()
        val certListSrc = File(androidMainDir, "presentation/doctors/certificates/DoctorCertificatesScreen.kt").readText()
        val orderListSrc = File(androidMainDir, "presentation/doctors/medicalorders/DoctorMedicalOrdersScreen.kt").readText()
        val patientsSrc = File(androidMainDir, "presentation/patients/PatientsScreen.kt").readText()
        val patientDetailSrc = File(androidMainDir, "presentation/patients/PatientDetailScreen.kt").readText()
        val patientDocsSrc = File(androidMainDir, "presentation/prescriptions/PrescriptionsScreen.kt").readText()

        assertThat(themeSrc).contains("LocalReducedMotion provides reducedMotion")
        assertThat(themeSrc).contains("isSystemReducedMotionEnabled(context)")

        assertThat(navHostSrc).contains("AutamedicaMotion.detailScreenEnter(")
        assertThat(navHostSrc).contains("AutamedicaMotion.detailScreenExit(")
        assertThat(navHostSrc).contains("AutamedicaMotion.detailScreenPopEnter(")
        assertThat(navHostSrc).contains("AutamedicaMotion.detailScreenPopExit(")

        assertThat(mainSrc).contains("AuTabTransition(")
        assertThat(docTabsSrc).contains("AuTabTransition(")
        assertThat(consultTabsSrc).contains("AuTabTransition(")
        assertThat(patientDetailSrc).contains("AuTabTransition(")
        assertThat(patientDocsSrc).contains("AuTabTransition(")

        listOf(
            "DoctorPrescriptionsScreen" to rxListSrc,
            "DoctorCertificatesScreen" to certListSrc,
            "DoctorMedicalOrdersScreen" to orderListSrc,
        ).forEach { (name, src) ->
            assertWithMessage("$name must use AuStateTransition").that(src).contains("AuStateTransition(")
            assertWithMessage("$name must use AuFilterTransition").that(src).contains("AuFilterTransition(")
            assertWithMessage("$name must animate list items with AutamedicaMotion").that(src)
                .contains("AutamedicaMotion.listPlacementSpec(")
        }

        assertThat(patientsSrc).contains("AuStateTransition(")
        assertThat(patientsSrc).contains("AuFilterTransition(")
        assertThat(patientsSrc).contains("AuExpandableContent(")
        assertThat(patientsSrc).contains("AutamedicaMotion.listPlacementSpec(")

        assertThat(patientDocsSrc).contains("AuStateTransition(")
        assertThat(patientDocsSrc).contains("AuFilterTransition(")
        assertThat(patientDocsSrc).contains("AuExpandableContent(")
        assertThat(patientDocsSrc).contains("AutamedicaMotion.listPlacementSpec(")
    }
}
