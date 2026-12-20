package com.autamedica.android.presentation.patients

import com.autamedica.android.domain.model.PatientSummary

enum class DoctorPatientsMomentKind {
    LOADING,
    ERROR,
    EMPTY_ROSTER,
    EMPTY_FILTER_MATCH,
    UPCOMING_NEXT,
    BROWSE_ROSTER,
}

data class DoctorPatientsMoment(
    val kind: DoctorPatientsMomentKind,
    val heroPatient: PatientSummary? = null,
    val remainingPatients: List<PatientSummary> = emptyList(),
    val hasActiveFilterOrSearch: Boolean = false,
)

object DoctorPatientsMomentResolver {

    fun resolve(state: PatientsUiState): DoctorPatientsMoment {
        if (state.isLoading) {
            return DoctorPatientsMoment(kind = DoctorPatientsMomentKind.LOADING)
        }
        if (state.error != null) {
            return DoctorPatientsMoment(kind = DoctorPatientsMomentKind.ERROR)
        }
        if (state.patients.isEmpty()) {
            return DoctorPatientsMoment(kind = DoctorPatientsMomentKind.EMPTY_ROSTER)
        }

        val displayed = state.groups.allItems
        val hasActiveFilterOrSearch =
            state.searchQuery.isNotBlank() || state.filter != PatientFilter.ALL

        if (displayed.isEmpty()) {
            return DoctorPatientsMoment(
                kind = DoctorPatientsMomentKind.EMPTY_FILTER_MATCH,
                hasActiveFilterOrSearch = hasActiveFilterOrSearch,
            )
        }

        val hero = if (state.searchQuery.isBlank()) {
            state.groups.upcoming.firstOrNull()
        } else {
            null
        }

        return if (hero != null) {
            DoctorPatientsMoment(
                kind = DoctorPatientsMomentKind.UPCOMING_NEXT,
                heroPatient = hero,
                remainingPatients = displayed.filterNot { it.id == hero.id },
                hasActiveFilterOrSearch = hasActiveFilterOrSearch,
            )
        } else {
            DoctorPatientsMoment(
                kind = DoctorPatientsMomentKind.BROWSE_ROSTER,
                remainingPatients = displayed,
                hasActiveFilterOrSearch = hasActiveFilterOrSearch,
            )
        }
    }

    fun toggleExpandedPatientId(currentExpandedId: String?, tappedPatientId: String): String? =
        if (currentExpandedId == tappedPatientId) null else tappedPatientId

    fun reconcileExpandedPatientId(
        currentExpandedId: String?,
        visiblePatients: List<PatientSummary>,
    ): String? = currentExpandedId?.takeIf { id -> visiblePatients.any { it.id == id } }
}
