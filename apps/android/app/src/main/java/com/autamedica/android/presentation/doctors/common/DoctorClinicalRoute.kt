package com.autamedica.android.presentation.doctors.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.DoctorSession
import com.autamedica.android.domain.repository.loadDoctorSession
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

@HiltViewModel
class DoctorRouteViewModel @Inject constructor(
    private val doctors: DoctorRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val state = MutableStateFlow(DoctorSession(null, DoctorAccess.loading()))
    val session = state.asStateFlow()
    private var job: Job? = null
    private var ownerId: String? = null

    init { refresh() }

    fun refresh() {
        job?.cancel()
        state.value = DoctorSession(null, DoctorAccess.loading())
        job = viewModelScope.launch {
            val resolved = doctors.loadDoctorSession(auth)
            ensureActive()
            // Never resurrect a draft, chart or conversation for a different session.
            val currentId = resolved.user?.id
            if (ownerId == null) ownerId = currentId
            state.value = if (ownerId == currentId) resolved
            else DoctorSession(null, DoctorAccess.error(DoctorAccessError.IDENTITY))
        }
    }
}

/** Check direct destinations too, before creating a clinical screen or its ViewModel. */
@Composable
internal fun DoctorClinicalRoute(
    onBack: () -> Unit,
    allowPatient: Boolean = false,
    forDocuments: Boolean = false,
    forPrescription: Boolean = false,
    viewModel: DoctorRouteViewModel = hiltViewModel(),
    content: @Composable (DoctorAccess) -> Unit,
) {
    val session by viewModel.session.collectAsStateWithLifecycle()
    RefreshDoctorOnReturn(viewModel::refresh)
    if (allowPatient && session.user?.role == UserRole.PATIENT) {
        content(session.access)
        return
    }
    val access = session.access
    DoctorLocale(access.profile?.countryCode) {
        val permitted = when {
            forPrescription -> access.canIssuePrescription
            forDocuments -> access.canIssue
            else -> access.canPractice
        }
        if (permitted) {
            content(session.access)
        } else {
            DoctorAccessScreen(access, viewModel::refresh, onBack, forDocuments || forPrescription, forPrescription)
        }
    }
}
