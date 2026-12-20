package com.autamedica.android.presentation.pharmacy

import com.autamedica.android.domain.model.estimateQueueWaitMinutes
import com.google.common.truth.Truth.assertThat
import org.junit.Test

class PharmacyWaitingLabelsTest {
    @Test fun unknownQueuePositionIsNeverPresentedAsFirstOrFinalPlaceholder() {
        assertThat(queuePositionLabel(0)).isEqualTo("—")
        assertThat(queuePositionLabel(-1)).isEqualTo("—")
        assertThat(queuePositionLabel(1)).isEqualTo("#1")
        assertThat(queuePositionLabel(5)).isEqualTo("#5")
    }

    @Test fun unknownWaitTimeIsNeverPresentedAsThreeMinutesOrFinalPlaceholder() {
        assertThat(waitingTimeLabel(0)).isEqualTo("—")
        assertThat(waitingTimeLabel(-1)).isEqualTo("—")
        assertThat(waitingTimeLabel(3)).isEqualTo("~3 min")
        assertThat(waitingTimeLabel(12)).isEqualTo("~12 min")
    }

    @Test fun displayModeDistinguishesConfirmedCalculatingAndUnavailable() {
        assertThat(resolveQueueDisplayMode(confirmedValue = 2, isUnavailable = false))
            .isEqualTo(QueuePositionDisplayMode.CONFIRMED)
        assertThat(resolveQueueDisplayMode(confirmedValue = 2, isUnavailable = true))
            .isEqualTo(QueuePositionDisplayMode.CONFIRMED)
        assertThat(resolveQueueDisplayMode(confirmedValue = 0, isUnavailable = false))
            .isEqualTo(QueuePositionDisplayMode.CALCULATING)
        assertThat(resolveQueueDisplayMode(confirmedValue = 0, isUnavailable = true))
            .isEqualTo(QueuePositionDisplayMode.UNAVAILABLE)
    }

    @Test fun estimatePositionOneWithFreePresentDoctorReturnsImmediateSlotEstimate() {
        val estimate = estimateQueueWaitMinutes(
            status = "searching",
            queuePosition = 1,
            presentDoctorsCount = 2,
            freeDoctorsCount = 1,
            avgConsultMinutes = 8,
        )
        assertThat(estimate.minutes).isEqualTo(2)
        assertThat(estimate.basis).isEqualTo("free_doctor_available")
    }

    @Test fun estimatePositionNWithBusyAndFreeDoctorsUsesPresentDoctorsFormula() {
        val posThree = estimateQueueWaitMinutes(
            status = "searching",
            queuePosition = 3,
            presentDoctorsCount = 2,
            freeDoctorsCount = 1,
            avgConsultMinutes = 8,
        )
        assertThat(posThree.minutes).isEqualTo(8)
        assertThat(posThree.basis).isEqualTo("present_doctors_formula")

        val posFourAllBusy = estimateQueueWaitMinutes(
            status = "searching",
            queuePosition = 4,
            presentDoctorsCount = 3,
            freeDoctorsCount = 0,
            avgConsultMinutes = 8,
        )
        assertThat(posFourAllBusy.minutes).isEqualTo(11)
        assertThat(posFourAllBusy.basis).isEqualTo("present_doctors_formula")
    }

    @Test fun estimateWithNoPresentDoctorsStillProducesDeclaredBaselineEstimate() {
        val posOne = estimateQueueWaitMinutes(
            status = "searching",
            queuePosition = 1,
            presentDoctorsCount = 0,
            freeDoctorsCount = 0,
            avgConsultMinutes = 8,
        )
        assertThat(posOne.minutes).isEqualTo(8)
        assertThat(posOne.basis).isEqualTo("no_present_doctors_baseline")

        val posThree = estimateQueueWaitMinutes(
            status = "pending_payment",
            queuePosition = 3,
            presentDoctorsCount = 0,
            freeDoctorsCount = 0,
            avgConsultMinutes = 8,
        )
        assertThat(posThree.minutes).isEqualTo(24)
        assertThat(posThree.basis).isEqualTo("no_present_doctors_baseline")
    }

    @Test fun estimateMatchedAndTerminalStatusesFollowContract() {
        val matched = estimateQueueWaitMinutes(
            status = "matched",
            queuePosition = 1,
            presentDoctorsCount = 0,
            freeDoctorsCount = 0,
        )
        assertThat(matched.minutes).isEqualTo(1)
        assertThat(matched.basis).isEqualTo("matched_connecting")

        val completed = estimateQueueWaitMinutes(
            status = "completed",
            queuePosition = 1,
            presentDoctorsCount = 2,
            freeDoctorsCount = 1,
        )
        assertThat(completed.minutes).isEqualTo(0)
        assertThat(completed.basis).isEqualTo("not_waiting")
    }

    @Test fun freeDoctorsExceedingPresentDoctorsAreClampedSafely() {
        val clamped = estimateQueueWaitMinutes(
            status = "searching",
            queuePosition = 2,
            presentDoctorsCount = 1,
            freeDoctorsCount = 5,
            avgConsultMinutes = 8,
        )
        assertThat(clamped.minutes).isEqualTo(8)
        assertThat(clamped.basis).isEqualTo("present_doctors_formula")
    }
}
