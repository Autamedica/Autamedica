package com.autamedica.android.presentation.patients

import com.autamedica.android.domain.model.PatientSummary
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter

class DoctorPatientsMomentResolverTest {

    private fun patient(
        id: String,
        first: String,
        last: String,
        next: String? = null,
        prev: String? = null,
        appointments: Int = 1,
        isExternal: Boolean = false,
    ) = PatientSummary(
        id = id,
        userId = "$id-user",
        firstName = first,
        lastName = last,
        lastAppointment = prev,
        nextAppointment = next,
        appointmentCount = appointments,
        isExternal = isExternal,
    )

    private fun isoDate(dt: OffsetDateTime): String =
        dt.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)

    private fun stateWith(
        patients: List<PatientSummary>,
        query: String = "",
        filter: PatientFilter = PatientFilter.ALL,
        isLoading: Boolean = false,
        error: String? = null,
    ): PatientsUiState = PatientsUiState(
        patients = patients,
        searchQuery = query,
        filter = filter,
        groups = PatientListLogic.buildResults(patients, query, filter),
        totalCount = patients.size,
        upcomingCount = PatientListLogic.upcomingCount(patients),
        recentCount = PatientListLogic.recentCount(patients),
        externalCount = PatientListLogic.externalCount(patients),
        isLoading = isLoading,
        error = error,
    )

    private val tomorrow = OffsetDateTime.now().plusDays(1)
    private val inThreeDays = OffsetDateTime.now().plusDays(3)
    private val yesterday = OffsetDateTime.now().minusDays(1)

    @Test
    fun `loading takes precedence over error and empty state`() {
        val state = stateWith(patients = emptyList(), isLoading = true, error = "boom")

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.LOADING)
        assertThat(moment.heroPatient).isNull()
        assertThat(moment.remainingPatients).isEmpty()
    }

    @Test
    fun `error interrupts when not loading`() {
        val state = stateWith(patients = emptyList(), error = "network")

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.ERROR)
    }

    @Test
    fun `empty roster resolves when doctor has no patients`() {
        val state = stateWith(patients = emptyList())

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.EMPTY_ROSTER)
    }

    @Test
    fun `empty filter match resolves when roster exists but active filter returns none`() {
        val patients = listOf(patient("a", "Ana", "Lopez", prev = isoDate(yesterday)))
        val state = stateWith(patients = patients, filter = PatientFilter.UPCOMING)

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.EMPTY_FILTER_MATCH)
        assertThat(moment.hasActiveFilterOrSearch).isTrue()
        assertThat(moment.heroPatient).isNull()
        assertThat(moment.remainingPatients).isEmpty()
    }

    @Test
    fun `upcoming next promotes nearest upcoming patient to hero without duplicating in list`() {
        val patients = listOf(
            patient("later", "Ana", "Lopez", next = isoDate(inThreeDays)),
            patient("soonest", "Bruno", "Perez", next = isoDate(tomorrow)),
            patient("attended", "Carla", "Diaz", prev = isoDate(yesterday)),
        )
        val state = stateWith(patients = patients)

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.UPCOMING_NEXT)
        assertThat(moment.heroPatient?.id).isEqualTo("soonest")
        assertThat(moment.remainingPatients.map { it.id }).containsExactly("later", "attended").inOrder()
    }

    @Test
    fun `single upcoming patient uses hero and leaves remaining list empty`() {
        val patients = listOf(patient("only", "Bruno", "Perez", next = isoDate(tomorrow)))
        val state = stateWith(patients = patients)

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.UPCOMING_NEXT)
        assertThat(moment.heroPatient?.id).isEqualTo("only")
        assertThat(moment.remainingPatients).isEmpty()
    }

    @Test
    fun `active search query keeps all results in flat roster without hero`() {
        val patients = listOf(
            patient("a", "Bruno", "Perez", next = isoDate(tomorrow)),
            patient("b", "Bruna", "Silva", prev = isoDate(yesterday)),
        )
        val state = stateWith(patients = patients, query = "brun")

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.BROWSE_ROSTER)
        assertThat(moment.heroPatient).isNull()
        assertThat(moment.remainingPatients.map { it.id }).containsExactly("a", "b").inOrder()
        assertThat(moment.hasActiveFilterOrSearch).isTrue()
    }

    @Test
    fun `recent filter with only attended patients resolves browse roster`() {
        val patients = listOf(patient("a", "Carla", "Diaz", prev = isoDate(yesterday)))
        val state = stateWith(patients = patients, filter = PatientFilter.RECENT)

        val moment = DoctorPatientsMomentResolver.resolve(state)

        assertThat(moment.kind).isEqualTo(DoctorPatientsMomentKind.BROWSE_ROSTER)
        assertThat(moment.heroPatient).isNull()
        assertThat(moment.remainingPatients.map { it.id }).containsExactly("a")
    }

    @Test
    fun `toggleExpandedPatientId allows only one expanded row at a time`() {
        val afterFirstTap = DoctorPatientsMomentResolver.toggleExpandedPatientId(null, "p1")
        assertThat(afterFirstTap).isEqualTo("p1")

        val afterSecondRowTap = DoctorPatientsMomentResolver.toggleExpandedPatientId(afterFirstTap, "p2")
        assertThat(afterSecondRowTap).isEqualTo("p2")

        val afterCollapseTap = DoctorPatientsMomentResolver.toggleExpandedPatientId(afterSecondRowTap, "p2")
        assertThat(afterCollapseTap).isNull()
    }

    @Test
    fun `reconcileExpandedPatientId clears selection when patient leaves visible list`() {
        val visible = listOf(patient("p1", "Ana", "Lopez"))

        assertThat(DoctorPatientsMomentResolver.reconcileExpandedPatientId("p1", visible))
            .isEqualTo("p1")
        assertThat(DoctorPatientsMomentResolver.reconcileExpandedPatientId("p2", visible))
            .isNull()
        assertThat(DoctorPatientsMomentResolver.reconcileExpandedPatientId(null, visible))
            .isNull()
    }
}
