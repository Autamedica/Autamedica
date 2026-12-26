package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.data.repository.DoctorDocumentPatientResolver
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.PrescriptionItem
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File

class DoctorDocumentsDensityAndPatientResolutionTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    @Test
    fun `patient name resolver prefers profile, official_full_name, then RPC eventual identity without Paciente mask`() {
        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDisplayName(
                firstName = "Ana",
                lastName = "Silva",
                officialFullName = "ANA SILVA OFICIAL",
                rpcFullName = "Ana Silva RPC",
            ),
        ).isEqualTo("Ana Silva")

        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDisplayName(
                firstName = null,
                lastName = null,
                officialFullName = "BRUNO COSTA",
                rpcFullName = null,
            ),
        ).isEqualTo("BRUNO COSTA")

        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDisplayName(
                firstName = "",
                lastName = " ",
                officialFullName = null,
                rpcFullName = "Carla Souza",
            ),
        ).isEqualTo("Carla Souza")

        // Never returns generic placeholder or generated code as a real patient name
        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDisplayName(
                firstName = "Paciente",
                lastName = null,
                officialFullName = null,
                rpcFullName = "Paciente #e80516",
            ),
        ).isNull()

        assertThat(DoctorDocumentPatientResolver.isPlaceholderPatientName("Paciente")).isTrue()
        assertThat(DoctorDocumentPatientResolver.isPlaceholderPatientName("Paciente Atribuído")).isTrue()
        assertThat(DoctorDocumentPatientResolver.isPlaceholderPatientName("Diego Lima")).isFalse()
        assertThat(DoctorDocumentPatientResolver.isGeneratedPatientCode("Paciente #e80516")).isTrue()
    }

    @Test
    fun `patient document resolver prioritizes CPF in BR and DNI in AR`() {
        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDocumentNumber(
                careCountry = "BR",
                dni = "11111111",
                cpf = "12345678901",
                rpcDni = "99999999999",
            ),
        ).isEqualTo("12345678901")

        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDocumentNumber(
                careCountry = "BR",
                dni = null,
                cpf = null,
                rpcDni = "12345678901",
            ),
        ).isEqualTo("12345678901")

        assertThat(
            DoctorDocumentPatientResolver.resolvePatientDocumentNumber(
                careCountry = "AR",
                dni = "33123456",
                cpf = "12345678901",
                rpcDni = null,
            ),
        ).isEqualTo("33123456")
    }

    @Test
    fun `card formatters produce readable dates, compact medication and exam summaries, and clean patient titles`() {
        assertThat(formatDocumentShortDate("2026-12-19T04:52:00Z")).isEqualTo("19/12/2026")
        assertThat(formatDocumentShortDate("2026-12-12")).isEqualTo("12/12/2026")
        assertThat(formatDocumentShortDate("")).isNull()

        assertThat(
            formatPrimaryMedicationSummary(
                items = listOf(
                    PrescriptionItem("Paracetamol", dosage = "500 mg", frequency = "8/8h", duration = "5d"),
                ),
                extraOneLabel = "+1 medicamento",
                extraManyLabel = { "+$it medicamentos" },
            ),
        ).isEqualTo("Paracetamol 500 mg")

        assertThat(
            formatPrimaryMedicationSummary(
                items = listOf(
                    PrescriptionItem("Paracetamol 500 mg", dosage = "500 mg", frequency = "8/8h", duration = "5d"),
                    PrescriptionItem("Dipirona 500 mg", dosage = "500 mg", frequency = "6/6h", duration = "3d"),
                    PrescriptionItem("Omeprazol 20 mg", dosage = "20 mg", frequency = "24h", duration = "10d"),
                ),
                extraOneLabel = "+1 medicamento",
                extraManyLabel = { "+$it medicamentos" },
            ),
        ).isEqualTo("Paracetamol 500 mg · +2 medicamentos")

        assertThat(
            formatPrimaryOrderPracticeSummary(
                practices = listOf(PracticeItem("Hemograma completo"), PracticeItem("Glicemia em jejum")),
                fallbackStudyLabel = "Laboratório",
                extraOneLabel = "+1 exame",
                extraManyLabel = { "+$it exames" },
            ),
        ).isEqualTo("Hemograma completo · +1 exame")

        assertThat(
            formatPrimaryOrderPracticeSummary(
                practices = emptyList(),
                fallbackStudyLabel = "Laboratório",
                extraOneLabel = "+1 exame",
                extraManyLabel = { "+$it exames" },
            ),
        ).isEqualTo("Laboratório")

        assertThat(resolveVisiblePatientTitle("Ana Silva", "12345678901", "Paciente")).isEqualTo("Ana Silva")
        assertThat(resolveVisiblePatientTitle("Paciente", "12345678901", "Paciente"))
            .isEqualTo("Paciente · •••••••••01")
        assertThat(resolveVisiblePatientTitle(null, null, "Paciente")).isEqualTo("Paciente")
    }

    @Test
    fun `all three doctor document tabs enforce single-row filter bar, non-overlapping action bar, semantic colors, and no hardcoded Paciente mask`() {
        val rxScreen = File(androidMainDir, "presentation/doctors/prescriptions/DoctorPrescriptionsScreen.kt").readText()
        val certScreen = File(androidMainDir, "presentation/doctors/certificates/DoctorCertificatesScreen.kt").readText()
        val orderScreen = File(androidMainDir, "presentation/doctors/medicalorders/DoctorMedicalOrdersScreen.kt").readText()

        listOf(
            "DoctorPrescriptionsScreen" to rxScreen,
            "DoctorCertificatesScreen" to certScreen,
            "DoctorMedicalOrdersScreen" to orderScreen,
        ).forEach { (name, src) ->
            assertWithMessage("$name must use single-row scrollable AuFilterBar")
                .that(src)
                .contains("singleRow = true")
            assertWithMessage("$name must host AuFloatingActionButton in non-overlapping bottomBar")
                .that(src)
                .contains("bottomBar = {")
            assertWithMessage("$name must not float FAB over list items")
                .that(src)
                .doesNotContain("floatingActionButton = {")
            assertWithMessage("$name must not contain duplicate MetricsHeader")
                .that(src)
                .doesNotContain("MetricsHeader")
            assertWithMessage("$name must format compact dates with formatDocumentShortDate")
                .that(src)
                .contains("formatDocumentShortDate(")
            assertWithMessage("$name must resolve patient heading with resolveVisiblePatientTitle")
                .that(src)
                .contains("resolveVisiblePatientTitle(")
        }

        // Semantic document colors preserved across all three tabs
        assertThat(rxScreen).contains("AuButtonVariant.PRIMARY_RECEITA")
        assertThat(certScreen).contains("AuButtonVariant.PRIMARY_ATESTADO")
        assertThat(orderScreen).contains("AuButtonVariant.PRIMARY_PEDIDO")
        assertThat(orderScreen).contains("AutamedicaTokens.Colors.OrdersVivid")

        // Repositories must delegate to DoctorDocumentPatientResolver and never hardcode "Paciente"
        listOf(
            "data/repository/PrescriptionRepositoryImpl.kt",
            "data/repository/MedicalCertificateRepositoryImpl.kt",
            "data/repository/MedicalOrderRepositoryImpl.kt",
        ).forEach { relPath ->
            val repoSrc = File(androidMainDir, relPath).readText()
            assertWithMessage("$relPath must use DoctorDocumentPatientResolver")
                .that(repoSrc)
                .contains("DoctorDocumentPatientResolver.resolvePatientsInfo(")
            assertWithMessage("$relPath must not hardcode fallback \"Paciente\" in patient resolution")
                .that(repoSrc)
                .doesNotContain("""fullName.ifBlank { "Paciente" }""")
        }
    }
}
