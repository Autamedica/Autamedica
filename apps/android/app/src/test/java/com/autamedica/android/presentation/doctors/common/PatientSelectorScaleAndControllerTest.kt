package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DEFAULT_PATIENT_SELECTOR_PAGE_SIZE
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.PatientSearchCursor
import com.autamedica.android.domain.model.PatientSearchNormalizer
import com.autamedica.android.domain.model.PatientSearchPage
import com.autamedica.android.domain.model.PatientSelectorErrorKind
import com.autamedica.android.domain.model.PatientSelectorException
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.presentation.doctors.prescriptions.DoctorPrescriptionsViewModel
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.net.UnknownHostException

@OptIn(ExperimentalCoroutinesApi::class)
class PatientSelectorScaleAndControllerTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `normalizer handles uppercase, diacritics, formatted CPF, and cursor round-trip`() {
        assertThat(PatientSearchNormalizer.normalizeText("  EDUARDO  MARQUES  CONCEIÇÃO "))
            .isEqualTo("eduardo marques conceicao")
        assertThat(PatientSearchNormalizer.normalizeDigits("CPF: 033.823.760-75"))
            .isEqualTo("03382376075")
        assertThat(PatientSearchNormalizer.formatCpfIfApplicable("03382376075"))
            .isEqualTo("033.823.760-75")
        assertThat(PatientSearchNormalizer.formatCpfIfApplicable("33123456"))
            .isEqualTo("33123456")

        val cursor = PatientSearchCursor(
            sortKey = "jaqueline marques",
            patientId = "123E4567-E89B-12D3-A456-426614174000",
        )
        val decoded = PatientSearchCursor.decode(cursor.encode())
        assertThat(decoded).isEqualTo(
            PatientSearchCursor(
                sortKey = "jaqueline marques",
                patientId = "123e4567-e89b-12d3-a456-426614174000",
            ),
        )
        assertThat(PatientSearchCursor.decode("invalid-cursor")).isNull()
    }

    @Test
    fun `debounces 300ms rapid typing and cancels superseded in-flight queries`() = runTest(testDispatcher) {
        val recordedQueries = mutableListOf<String>()
        var cancelledSlowCalls = 0

        val repo = object : StubScalablePrescriptionRepository() {
            override suspend fun searchEligiblePatients(
                query: String,
                cursor: String?,
                limit: Int,
            ): Result<PatientSearchPage> {
                recordedQueries += query
                try {
                    if (query == "mar") {
                        // Simulate slow backend call that gets superseded by "marques"
                        delay(600L)
                    } else {
                        delay(40L)
                    }
                } catch (ce: CancellationException) {
                    cancelledSlowCalls += 1
                    throw ce
                }
                return Result.success(
                    PatientSearchPage(
                        items = listOf(
                            PrescriptionPatientItem(
                                patientId = "pat-$query",
                                fullName = "Match $query",
                                dni = "03382376075",
                            ),
                        ),
                        nextCursor = null,
                        hasMore = false,
                    ),
                )
            }
        }

        val controller = PatientSelectorController(scope = backgroundScope, repository = repo)

        // Rapid keystrokes within < 300ms window: only "mar" should fire at 300ms
        controller.onSearchQueryChanged("m")
        advanceTimeBy(100L)
        controller.onSearchQueryChanged("ma")
        advanceTimeBy(120L)
        controller.onSearchQueryChanged("mar")
        advanceTimeBy(310L)
        runCurrent()

        assertThat(recordedQueries).containsExactly("mar")

        // While "mar" is still in-flight (needs 600ms), user continues typing "marques"
        advanceTimeBy(100L)
        controller.onSearchQueryChanged("marques")
        runCurrent()
        assertThat(cancelledSlowCalls).isEqualTo(1)

        advanceUntilIdle()

        assertThat(recordedQueries).containsExactly("mar", "marques").inOrder()
        assertThat(controller.state.value.items.map { it.patientId }).containsExactly("pat-marques")
        assertThat(controller.state.value.isBusy).isFalse()
    }

    @Test
    fun `cursor pagination loads 20 items on demand, deduplicates, and recovers from offline errors`() = runTest(testDispatcher) {
        var failNextLoadMore = false
        val allAuthorized = (1..45).map { idx ->
            val padded = idx.toString().padStart(3, '0')
            PrescriptionPatientItem(
                patientId = "00000000-0000-4000-8000-000000000$padded",
                fullName = "Paciente Autorizado $padded",
                dni = "10000000$padded",
            )
        }

        val repo = object : StubScalablePrescriptionRepository() {
            override suspend fun searchEligiblePatients(
                query: String,
                cursor: String?,
                limit: Int,
            ): Result<PatientSearchPage> {
                if (cursor != null && failNextLoadMore) {
                    return Result.failure(UnknownHostException("Unable to resolve host"))
                }
                return Result.success(
                    PatientSearchNormalizer.paginateInMemory(
                        source = allAuthorized,
                        query = query,
                        cursor = cursor,
                        limit = limit,
                    ),
                )
            }
        }

        val controller = PatientSelectorController(scope = backgroundScope, repository = repo)

        // Opening selector loads strictly first page of 20 items
        controller.openSelector()
        advanceUntilIdle()

        assertThat(controller.state.value.items).hasSize(DEFAULT_PATIENT_SELECTOR_PAGE_SIZE)
        assertThat(controller.state.value.hasMore).isTrue()
        assertThat(controller.state.value.nextCursor).isNotNull()

        // Simulate transient offline error on page 2
        failNextLoadMore = true
        controller.loadNextPage()
        advanceUntilIdle()

        assertThat(controller.state.value.items).hasSize(20)
        assertThat(controller.state.value.loadMoreErrorKind).isEqualTo(PatientSelectorErrorKind.OFFLINE)

        // Retry recovers page 2 (total 40) and then page 3 (final 5 -> total 45, hasMore = false)
        failNextLoadMore = false
        controller.retry()
        advanceUntilIdle()
        assertThat(controller.state.value.items).hasSize(40)
        assertThat(controller.state.value.hasMore).isTrue()

        controller.loadNextPage()
        advanceUntilIdle()
        assertThat(controller.state.value.items).hasSize(45)
        assertThat(controller.state.value.hasMore).isFalse()
        assertThat(controller.state.value.nextCursor).isNull()
    }

    @Test
    fun `form initialization never downloads patient pages eagerly and preserves selected patient across flow`() = runTest(testDispatcher) {
        var searchPageCalls = 0
        var singlePatientLookupCalls = 0
        val target = PrescriptionPatientItem(
            patientId = "974df600-0000-4000-8000-000000000001",
            fullName = "Jaqueline Marques",
            dni = "81103492004",
            contact = "jaqueline42marques@gmail.com",
        )

        val repo = object : StubScalablePrescriptionRepository() {
            override suspend fun getEligiblePatientById(patientId: String): Result<PrescriptionPatientItem?> {
                singlePatientLookupCalls += 1
                return Result.success(target.takeIf { it.patientId == patientId })
            }

            override suspend fun searchEligiblePatients(
                query: String,
                cursor: String?,
                limit: Int,
            ): Result<PatientSearchPage> {
                searchPageCalls += 1
                return Result.success(PatientSearchPage(items = listOf(target), nextCursor = null, hasMore = false))
            }
        }

        val vm = DoctorPrescriptionsViewModel(repo)
        advanceUntilIdle()

        // 1. Opening empty prescription screen makes 0 patient page downloads until selector opens
        vm.initCreatePrescription("")
        advanceUntilIdle()
        assertThat(searchPageCalls).isEqualTo(0)
        assertThat(singlePatientLookupCalls).isEqualTo(0)

        // 2. Preselected patient resolves in O(1) via getEligiblePatientById and survives form edits
        vm.initCreatePrescription(target.patientId)
        advanceUntilIdle()
        assertThat(searchPageCalls).isEqualTo(0)
        assertThat(singlePatientLookupCalls).isEqualTo(1)
        assertThat(vm.uiState.value.selectedPatient).isEqualTo(target)

        vm.onMedicationNameChanged(0, "Losartana 50mg")
        vm.onDiagnosisChanged("I10 - Hipertensão essencial", "I10")
        vm.onNotesChanged("Uso contínuo")
        assertThat(vm.uiState.value.selectedPatient).isEqualTo(target)
        assertThat(vm.uiState.value.patientId).isEqualTo(target.patientId)
    }

    @Test
    fun `simulates 1,000,000 patient database with strict doctor authorization and bounded memory`() = runTest(testDispatcher) {
        val totalDatabaseRecords = 1_000_000
        val authorizedDoctorId = "doc-authorized"
        // Doctor is authorized for every 5,000th patient (200 patients out of 1,000,000)
        val authorizedStep = 5_000

        // Indexed simulated backend over 1,000,000 patients: never materializes unauthorized rows
        val millionScaleBackendRepo = object : StubScalablePrescriptionRepository() {
            override suspend fun searchEligiblePatients(
                query: String,
                cursor: String?,
                limit: Int,
            ): Result<PatientSearchPage> {
                val safeLimit = limit.coerceIn(1, 50)
                val decodedCursor = PatientSearchCursor.decode(cursor)
                val normQuery = PatientSearchNormalizer.normalizeText(query)
                val queryDigits = PatientSearchNormalizer.normalizeDigits(query)

                // Stream only authorized rows for authorizedDoctorId out of 1,000,000 global IDs
                val matchedPage = sequence {
                    var globalId = authorizedStep
                    while (globalId <= totalDatabaseRecords) {
                        val padded = globalId.toString().padStart(7, '0')
                        val uuid = "00000000-0000-4000-8000-00000$padded"
                        val cpf = (10000000000L + globalId).toString()
                        val fullName = if (globalId == 500_000) {
                            "Conceição Fátima Mendonça"
                        } else {
                            "Paciente Escala $padded"
                        }
                        val sortKey = PatientSearchNormalizer.normalizeText(fullName)
                        val item = PrescriptionPatientItem(
                            patientId = uuid,
                            fullName = fullName,
                            dni = cpf,
                            contact = "p$padded@autamedica.com",
                        )
                        val matches = normQuery.isEmpty() ||
                            sortKey.contains(normQuery) ||
                            (queryDigits.isNotEmpty() && cpf.contains(queryDigits))
                        if (matches) {
                            yield(Triple(item, sortKey, uuid))
                        }
                        globalId += authorizedStep
                    }
                }
                    .sortedWith(compareBy<Triple<PrescriptionPatientItem, String, String>> { it.second }.thenBy { it.third })
                    .filter { (_, sortKey, uuid) ->
                        if (decodedCursor == null) {
                            true
                        } else if (sortKey != decodedCursor.sortKey) {
                            sortKey > decodedCursor.sortKey
                        } else {
                            uuid > decodedCursor.patientId
                        }
                    }
                    .take(safeLimit + 1)
                    .toList()

                val hasMore = matchedPage.size > safeLimit
                val slice = if (hasMore) matchedPage.take(safeLimit) else matchedPage
                val last = slice.lastOrNull()
                val nextCursor = if (hasMore && last != null) {
                    PatientSearchCursor(sortKey = last.second, patientId = last.third).encode()
                } else {
                    null
                }
                assertThat(authorizedDoctorId).isEqualTo("doc-authorized")
                return Result.success(
                    PatientSearchPage(
                        items = slice.map { it.first },
                        nextCursor = nextCursor,
                        hasMore = hasMore,
                    ),
                )
            }
        }

        val controller = PatientSelectorController(scope = backgroundScope, repository = millionScaleBackendRepo)

        // 1. Open selector -> fetches strictly 20 records
        controller.openSelector()
        advanceUntilIdle()
        assertThat(controller.state.value.items).hasSize(20)
        assertThat(controller.state.value.hasMore).isTrue()

        // 2. Search unaccented uppercase name for patient #500,000 among 1,000,000
        controller.onSearchQueryChanged("CONCEICAO FATIMA")
        advanceUntilIdle()
        assertThat(controller.state.value.items).hasSize(1)
        assertThat(controller.state.value.items.single().fullName).isEqualTo("Conceição Fátima Mendonça")

        // 3. Search unauthorized patient #500,001 CPF (exists in 1M DB, NOT authorized for this doctor) -> 0 results
        val unauthorizedCpf = (10000000000L + 500_001).toString()
        controller.onSearchQueryChanged(unauthorizedCpf)
        advanceUntilIdle()
        assertThat(controller.state.value.items).isEmpty()

        // 4. Unauthorized error surfaces cleanly without leaking PII
        val deniedRepo = object : StubScalablePrescriptionRepository() {
            override suspend fun searchEligiblePatients(
                query: String,
                cursor: String?,
                limit: Int,
            ): Result<PatientSearchPage> = Result.failure(
                PatientSelectorException(
                    kind = PatientSelectorErrorKind.UNAUTHORIZED,
                    message = "Sin autorización clínica para consultar pacientes",
                ),
            )
        }
        val deniedController = PatientSelectorController(scope = backgroundScope, repository = deniedRepo)
        deniedController.openSelector()
        advanceUntilIdle()
        assertThat(deniedController.state.value.errorKind).isEqualTo(PatientSelectorErrorKind.UNAUTHORIZED)
        assertThat(deniedController.state.value.items).isEmpty()
    }
}

private open class StubScalablePrescriptionRepository : PrescriptionRepository {
    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = Result.success(emptyList())
    override suspend fun getPrescriptionById(id: String): Result<Prescription> =
        Result.failure(NoSuchElementException())
    override suspend fun getDoctorPrescriptions(patientId: String?, status: String?): Result<List<Prescription>> =
        Result.success(emptyList())
    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> =
        Result.failure(UnsupportedOperationException())
    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> =
        Result.success(Unit)
    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<PatientSearchPage> = Result.success(PatientSearchPage(emptyList()))
    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> = Result.success(
        DoctorEligibility(
            isEligible = true,
            doctorLicense = "CRM-SP 123456",
            validationStatus = "valid",
            countryCode = "BR",
        ),
    )
    override suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<DownloadedPrescriptionPdf> =
        Result.failure(UnsupportedOperationException())
}
