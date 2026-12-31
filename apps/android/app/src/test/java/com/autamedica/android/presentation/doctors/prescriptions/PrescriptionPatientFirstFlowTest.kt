package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.PatientSearchNormalizer
import com.autamedica.android.domain.model.PatientSearchPage
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.google.common.truth.Truth.assertThat
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PrescriptionPatientFirstFlowTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    private val androidResDir: File by lazy {
        listOf(
            File("src/main/res"),
            File("app/src/main/res"),
            File("apps/android/app/src/main/res"),
        ).first { it.exists() }
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `resolvePrescriptionEntryStep stays in PATIENT_FIRST until a patient is confirmed`() {
        assertThat(
            resolvePrescriptionEntryStep(
                selectedPatient = null,
                patientId = "",
                initialPatientId = "",
            ),
        ).isEqualTo(PrescriptionEntryStep.PATIENT_FIRST)

        assertThat(
            resolvePrescriptionEntryStep(
                selectedPatient = null,
                patientId = "",
                initialPatientId = "pat-preselected",
            ),
        ).isEqualTo(PrescriptionEntryStep.MEDICATION)

        val patient = PrescriptionPatientItem(patientId = "pat-1", fullName = "Paciente Demo")
        assertThat(
            resolvePrescriptionEntryStep(
                selectedPatient = patient,
                patientId = patient.patientId,
                initialPatientId = "",
            ),
        ).isEqualTo(PrescriptionEntryStep.MEDICATION)
    }

    @Test
    fun `canSubmitMinimalNewPatient requires only DNI, sex, and contact in Argentina`() {
        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "30111222",
                genderInput = "F",
                contactInput = "demo@example.com",
                manualNameInput = "",
                isBrazil = false,
                needsManualName = false,
                isRegisteringDni = false,
            ),
        ).isTrue()

        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "30.111.222",
                genderInput = "X",
                contactInput = "+5491100001111",
                manualNameInput = "",
                isBrazil = false,
                needsManualName = false,
                isRegisteringDni = false,
            ),
        ).isTrue()

        // Invalid DNI length
        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "12345",
                genderInput = "M",
                contactInput = "demo@example.com",
                manualNameInput = "",
                isBrazil = false,
                needsManualName = false,
                isRegisteringDni = false,
            ),
        ).isFalse()

        // Missing contact
        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "30111222",
                genderInput = "M",
                contactInput = "   ",
                manualNameInput = "",
                isBrazil = false,
                needsManualName = false,
                isRegisteringDni = false,
            ),
        ).isFalse()

        // Fallback name requested by backend
        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "30111222",
                genderInput = "F",
                contactInput = "demo@example.com",
                manualNameInput = "",
                isBrazil = false,
                needsManualName = true,
                isRegisteringDni = false,
            ),
        ).isFalse()

        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "30111222",
                genderInput = "F",
                contactInput = "demo@example.com",
                manualNameInput = "Paciente Demo",
                isBrazil = false,
                needsManualName = true,
                isRegisteringDni = false,
            ),
        ).isTrue()

        // Brazil rejects sex X and requires 11-digit CPF + name
        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "123.456.789-01",
                genderInput = "X",
                contactInput = "demo@example.com",
                manualNameInput = "Paciente Demo",
                isBrazil = true,
                needsManualName = false,
                isRegisteringDni = false,
            ),
        ).isFalse()

        assertThat(
            canSubmitMinimalNewPatient(
                dniInput = "123.456.789-01",
                genderInput = "F",
                contactInput = "demo@example.com",
                manualNameInput = "Paciente Demo",
                isBrazil = true,
                needsManualName = false,
                isRegisteringDni = false,
            ),
        ).isTrue()
    }

    @Test
    fun `one-tap patient selection and minimal new-patient creation both advance immediately to medication step`() = runTest {
        val existing = PrescriptionPatientItem(
            patientId = "pat-existing-1",
            fullName = "Paciente Existente",
            dni = "30111222",
            contact = "paciente1@example.com",
        )
        val created = PrescriptionPatientItem(
            patientId = "pat-new-1",
            fullName = "Paciente Nuevo",
            dni = "30999888",
            contact = "nuevo@example.com",
        )
        val repo = PatientFirstFakePrescriptionRepo(
            patients = listOf(existing),
            registeredPatient = created,
        )
        val vm = DoctorPrescriptionsViewModel(repo)

        // 1. Open without preselected patient -> stays in PATIENT_FIRST with 0 eager downloads
        vm.initCreatePrescription("")
        assertThat(
            resolvePrescriptionEntryStep(vm.uiState.value.selectedPatient, vm.uiState.value.patientId),
        ).isEqualTo(PrescriptionEntryStep.PATIENT_FIRST)
        assertThat(repo.searchCalls).isEqualTo(0)

        // 2. Patient-first screen loads page 1 inline without opening modal sheet
        vm.onEnsurePatientFirstListLoaded()
        assertThat(repo.searchCalls).isEqualTo(1)
        assertThat(vm.uiState.value.patientSelector.isSheetOpen).isFalse()
        assertThat(vm.uiState.value.patientSelector.items).containsExactly(existing)

        // 3. Tap 1 on Mis pacientes advances immediately to MEDICATION
        vm.onSelectPatient(existing)
        assertThat(vm.uiState.value.selectedPatient).isEqualTo(existing)
        assertThat(
            resolvePrescriptionEntryStep(vm.uiState.value.selectedPatient, vm.uiState.value.patientId),
        ).isEqualTo(PrescriptionEntryStep.MEDICATION)

        // 4. Minimal Nuevo paciente (DNI + sexo + email/WhatsApp) advances immediately to MEDICATION
        val vm2 = DoctorPrescriptionsViewModel(repo)
        vm2.initCreatePrescription("")
        assertThat(
            resolvePrescriptionEntryStep(vm2.uiState.value.selectedPatient, vm2.uiState.value.patientId),
        ).isEqualTo(PrescriptionEntryStep.PATIENT_FIRST)

        vm2.registerEventualPatientByDni(
            dni = "30999888",
            gender = "F",
            contact = "nuevo@example.com",
            manualName = null,
        )
        assertThat(repo.lastRegisteredArgs).isEqualTo(listOf("30999888", "F", "nuevo@example.com", null))
        assertThat(vm2.uiState.value.selectedPatient).isEqualTo(created)
        assertThat(
            resolvePrescriptionEntryStep(vm2.uiState.value.selectedPatient, vm2.uiState.value.patientId),
        ).isEqualTo(PrescriptionEntryStep.MEDICATION)
    }

    @Test
    fun `create prescription screen gates drug flow behind patient-first step with white-blue-sky palette and XML parity`() {
        val screenSrc = File(
            androidMainDir,
            "presentation/doctors/prescriptions/CreatePrescriptionScreen.kt",
        ).readText()
        val patientFirstSrc = File(
            androidMainDir,
            "presentation/doctors/prescriptions/RxPatientFirstStep.kt",
        ).readText()

        // Screen gates both body and sticky submit bar behind PATIENT_FIRST
        assertThat(screenSrc).contains("resolvePrescriptionEntryStep(")
        assertThat(screenSrc).contains("entryStep == PrescriptionEntryStep.PATIENT_FIRST")
        assertThat(screenSrc).contains("RxPatientFirstStep(")
        assertThat(screenSrc).contains("entryStep == PrescriptionEntryStep.MEDICATION")

        // Patient-first component exposes both primary modes and stays strictly within white/blue/sky palette
        assertThat(patientFirstSrc).contains("R.string.rx_patient_first_tab_my_patients")
        assertThat(patientFirstSrc).contains("R.string.rx_patient_first_tab_new_patient")
        assertThat(patientFirstSrc).contains("R.string.rx_patient_first_new_dni_label")
        assertThat(patientFirstSrc).contains("R.string.rx_patient_first_new_sex_label")
        assertThat(patientFirstSrc).contains("R.string.rx_patient_first_new_contact_label")
        assertThat(patientFirstSrc).doesNotContain("AuCyan")
        assertThat(patientFirstSrc).doesNotContain("AuNavy")
        assertThat(patientFirstSrc).doesNotContain("DeepNavy")
        assertThat(patientFirstSrc).doesNotContain("Amber")
        assertThat(patientFirstSrc).doesNotContain("PortalPatientsAction")
        assertThat(patientFirstSrc).doesNotContain("RxDrugFirstSearchCard")

        // XML string parity across es, pt, and pt-rBR
        val keyRegex = Regex("""<(?:string|plurals) name="([^"]+)">""")
        val esKeys = keyRegex.findAll(androidResDir.resolve("values/strings_rx_safety_panel.xml").readText())
            .map { it.groupValues[1] }.toSet()
        val ptKeys = keyRegex.findAll(androidResDir.resolve("values-pt/strings_rx_safety_panel.xml").readText())
            .map { it.groupValues[1] }.toSet()
        val ptBrKeys = keyRegex.findAll(androidResDir.resolve("values-pt-rBR/strings_rx_safety_panel.xml").readText())
            .map { it.groupValues[1] }.toSet()

        assertThat(esKeys).containsAtLeast(
            "rx_patient_first_title",
            "rx_patient_first_tab_my_patients",
            "rx_patient_first_tab_new_patient",
            "rx_patient_first_new_dni_label",
            "rx_patient_first_new_cpf_label",
            "rx_patient_first_new_sex_label",
            "rx_patient_first_new_contact_label",
            "rx_patient_first_new_submit",
            "rx_patient_first_empty_cta",
        )
        assertThat(ptKeys).containsExactlyElementsIn(esKeys)
        assertThat(ptBrKeys).containsExactlyElementsIn(esKeys)
    }
}

private class PatientFirstFakePrescriptionRepo(
    private val patients: List<PrescriptionPatientItem>,
    private val registeredPatient: PrescriptionPatientItem,
) : PrescriptionRepository {
    var searchCalls = 0
    var lastRegisteredArgs: List<String?>? = null

    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun getPrescriptionById(id: String): Result<Prescription> = Result.failure(NoSuchElementException())
    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> =
        Result.success(emptyList())
    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> =
        Result.failure(UnsupportedOperationException())
    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = Result.success(Unit)
    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<PatientSearchPage> {
        searchCalls += 1
        return Result.success(PatientSearchNormalizer.paginateInMemory(patients, query, cursor, limit))
    }

    override suspend fun registerOrLookupEventualPatient(
        documentNumber: String,
        gender: String,
        contact: String,
        fullNameFallback: String?,
    ): Result<PrescriptionPatientItem> {
        lastRegisteredArgs = listOf(documentNumber, gender, contact, fullNameFallback)
        return Result.success(registeredPatient)
    }

    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> = Result.success(
        DoctorEligibility(
            isEligible = true,
            doctorLicense = "MN 12345",
            validationStatus = "valid",
            countryCode = "AR",
        ),
    )

    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<DownloadedPrescriptionPdf> =
        Result.failure(UnsupportedOperationException())
}
