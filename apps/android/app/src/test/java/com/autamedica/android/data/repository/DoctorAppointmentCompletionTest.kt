package com.autamedica.android.data.repository

import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentTransitionRules
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.test.runTest
import org.junit.Test

class DoctorAppointmentCompletionTest {

    private fun simulatedDbGuardApply(
        stateBox: Array<AppointmentStatus>,
        applied: MutableList<AppointmentStatus>,
    ): suspend (AppointmentStatus) -> Result<Unit> = { target ->
        val current = stateBox[0]
        if (current == target) {
            applied.add(target)
            Result.success(Unit)
        } else if (AppointmentTransitionRules.isTransitionAllowed(current, target)) {
            stateBox[0] = target
            applied.add(target)
            Result.success(Unit)
        } else {
            Result.failure(
                IllegalStateException("42501: appointment_doctor_transition_not_allowed ($current -> $target)"),
            )
        }
    }

    @Test
    fun `scheduled appointment transitions through in_progress then completed without guard error`() = runTest {
        val state = arrayOf(AppointmentStatus.SCHEDULED)
        val applied = mutableListOf<AppointmentStatus>()

        val result = completeDoctorAppointment(
            fetchCurrentStatus = { state[0] },
            applyStatus = simulatedDbGuardApply(state, applied),
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(applied).containsExactly(AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED).inOrder()
        assertThat(state[0]).isEqualTo(AppointmentStatus.COMPLETED)
    }

    @Test
    fun `confirmed appointment transitions through in_progress then completed without guard error`() = runTest {
        val state = arrayOf(AppointmentStatus.CONFIRMED)
        val applied = mutableListOf<AppointmentStatus>()

        val result = completeDoctorAppointment(
            fetchCurrentStatus = { state[0] },
            applyStatus = simulatedDbGuardApply(state, applied),
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(applied).containsExactly(AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED).inOrder()
        assertThat(state[0]).isEqualTo(AppointmentStatus.COMPLETED)
    }

    @Test
    fun `in_progress appointment transitions directly to completed`() = runTest {
        val state = arrayOf(AppointmentStatus.IN_PROGRESS)
        val applied = mutableListOf<AppointmentStatus>()

        val result = completeDoctorAppointment(
            fetchCurrentStatus = { state[0] },
            applyStatus = simulatedDbGuardApply(state, applied),
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(applied).containsExactly(AppointmentStatus.COMPLETED)
        assertThat(state[0]).isEqualTo(AppointmentStatus.COMPLETED)
    }

    @Test
    fun `completed cancelled no_show and payment_pending issue zero updates and do not fail SOAP`() = runTest {
        val nonCompletable = listOf(
            AppointmentStatus.COMPLETED,
            AppointmentStatus.CANCELLED,
            AppointmentStatus.NO_SHOW,
            AppointmentStatus.PAYMENT_PENDING,
        )

        for (status in nonCompletable) {
            val applied = mutableListOf<AppointmentStatus>()
            val result = completeDoctorAppointment(
                fetchCurrentStatus = { status },
                applyStatus = { target ->
                    applied.add(target)
                    Result.success(Unit)
                },
            )
            assertThat(result.isSuccess).isTrue()
            assertThat(applied).isEmpty()
        }
    }

    @Test
    fun `missing appointment row for on demand dispatch UUID succeeds without update`() = runTest {
        val applied = mutableListOf<AppointmentStatus>()

        val result = completeDoctorAppointment(
            fetchCurrentStatus = { null },
            applyStatus = { target ->
                applied.add(target)
                Result.success(Unit)
            },
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(applied).isEmpty()
    }

    @Test
    fun `concurrent transition to completed between read and write settles cleanly`() = runTest {
        var fetchCount = 0
        val applied = mutableListOf<AppointmentStatus>()

        val result = completeDoctorAppointment(
            fetchCurrentStatus = {
                fetchCount += 1
                if (fetchCount == 1) AppointmentStatus.SCHEDULED else AppointmentStatus.COMPLETED
            },
            applyStatus = { target ->
                applied.add(target)
                Result.failure(IllegalStateException("42501: appointment_doctor_transition_not_allowed"))
            },
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(fetchCount).isEqualTo(2)
        assertThat(applied).containsExactly(AppointmentStatus.IN_PROGRESS)
    }

    @Test
    fun `concurrent transition to in_progress recovers and completes appointment`() = runTest {
        var fetchCount = 0
        val applied = mutableListOf<AppointmentStatus>()

        val result = completeDoctorAppointment(
            fetchCurrentStatus = {
                fetchCount += 1
                if (fetchCount == 1) AppointmentStatus.SCHEDULED else AppointmentStatus.IN_PROGRESS
            },
            applyStatus = { target ->
                applied.add(target)
                if (target == AppointmentStatus.IN_PROGRESS) {
                    Result.failure(IllegalStateException("42501: appointment_doctor_transition_not_allowed"))
                } else {
                    Result.success(Unit)
                }
            },
        )

        assertThat(result.isSuccess).isTrue()
        assertThat(fetchCount).isEqualTo(2)
        assertThat(applied).containsExactly(AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED).inOrder()
    }

    @Test
    fun `non transition network failure is propagated`() = runTest {
        val result = completeDoctorAppointment(
            fetchCurrentStatus = { AppointmentStatus.IN_PROGRESS },
            applyStatus = { Result.failure(RuntimeException("503 Service Unavailable")) },
        )

        assertThat(result.isFailure).isTrue()
        assertThat(result.exceptionOrNull()?.message).contains("503")
    }

    @Test
    fun `cancellation exception is rethrown and never swallowed`() = runTest {
        var rethrown = false
        try {
            completeDoctorAppointment(
                fetchCurrentStatus = { AppointmentStatus.IN_PROGRESS },
                applyStatus = { throw CancellationException("cancelled") },
            )
        } catch (_: CancellationException) {
            rethrown = true
        }
        assertThat(rethrown).isTrue()
    }

    @Test
    fun `parseKnownAppointmentStatus maps all wire statuses and rejects unknown values`() {
        assertThat(parseKnownAppointmentStatus("payment_pending")).isEqualTo(AppointmentStatus.PAYMENT_PENDING)
        assertThat(parseKnownAppointmentStatus("scheduled")).isEqualTo(AppointmentStatus.SCHEDULED)
        assertThat(parseKnownAppointmentStatus("CONFIRMED")).isEqualTo(AppointmentStatus.CONFIRMED)
        assertThat(parseKnownAppointmentStatus(" in_progress ")).isEqualTo(AppointmentStatus.IN_PROGRESS)
        assertThat(parseKnownAppointmentStatus("completed")).isEqualTo(AppointmentStatus.COMPLETED)
        assertThat(parseKnownAppointmentStatus("cancelled")).isEqualTo(AppointmentStatus.CANCELLED)
        assertThat(parseKnownAppointmentStatus("no_show")).isEqualTo(AppointmentStatus.NO_SHOW)
        assertThat(parseKnownAppointmentStatus(null)).isNull()
        assertThat(parseKnownAppointmentStatus("unexpected")).isNull()
    }
}
