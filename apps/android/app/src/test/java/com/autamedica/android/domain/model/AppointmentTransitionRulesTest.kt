package com.autamedica.android.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppointmentTransitionRulesTest {

    @Test
    fun `payment pending only transitions to confirmed or cancelled`() {
        assertTrue(AppointmentTransitionRules.isTransitionAllowed(AppointmentStatus.PAYMENT_PENDING, AppointmentStatus.CONFIRMED))
        assertTrue(AppointmentTransitionRules.isTransitionAllowed(AppointmentStatus.PAYMENT_PENDING, AppointmentStatus.CANCELLED))
        assertFalse(AppointmentTransitionRules.isTransitionAllowed(AppointmentStatus.PAYMENT_PENDING, AppointmentStatus.IN_PROGRESS))
        assertFalse(AppointmentTransitionRules.isTransitionAllowed(AppointmentStatus.PAYMENT_PENDING, AppointmentStatus.COMPLETED))
    }

    @Test
    fun `in progress only transitions to completed`() {
        assertEquals(
            setOf(AppointmentStatus.COMPLETED),
            AppointmentTransitionRules.getValidTransitions(AppointmentStatus.IN_PROGRESS),
        )
        assertTrue(AppointmentTransitionRules.isTransitionAllowed(AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED))
        assertFalse(AppointmentTransitionRules.isTransitionAllowed(AppointmentStatus.IN_PROGRESS, AppointmentStatus.CANCELLED))
    }

    @Test
    fun `terminal states have no valid outgoing transitions`() {
        assertTrue(AppointmentTransitionRules.getValidTransitions(AppointmentStatus.COMPLETED).isEmpty())
        assertTrue(AppointmentTransitionRules.getValidTransitions(AppointmentStatus.CANCELLED).isEmpty())
        assertTrue(AppointmentTransitionRules.getValidTransitions(AppointmentStatus.NO_SHOW).isEmpty())
    }

    @Test
    fun `reschedulable only allows pre-consultation statuses`() {
        assertTrue(AppointmentTransitionRules.isReschedulable(AppointmentStatus.PAYMENT_PENDING))
        assertTrue(AppointmentTransitionRules.isReschedulable(AppointmentStatus.SCHEDULED))
        assertTrue(AppointmentTransitionRules.isReschedulable(AppointmentStatus.CONFIRMED))
        assertFalse(AppointmentTransitionRules.isReschedulable(AppointmentStatus.IN_PROGRESS))
        assertFalse(AppointmentTransitionRules.isReschedulable(AppointmentStatus.COMPLETED))
        assertFalse(AppointmentTransitionRules.isReschedulable(AppointmentStatus.CANCELLED))
    }

    @Test
    fun `canDoctorStartConsultation only allows scheduled and confirmed`() {
        assertTrue(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.SCHEDULED))
        assertTrue(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.CONFIRMED))
        assertFalse(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.PAYMENT_PENDING))
        assertFalse(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.IN_PROGRESS))
        assertFalse(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.COMPLETED))
        assertFalse(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.CANCELLED))
        assertFalse(AppointmentTransitionRules.canDoctorStartConsultation(AppointmentStatus.NO_SHOW))
    }

    @Test
    fun `doctorCompletionSteps walks through in progress before completed`() {
        assertEquals(
            listOf(AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED),
            AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.SCHEDULED),
        )
        assertEquals(
            listOf(AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED),
            AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.CONFIRMED),
        )
        assertEquals(
            listOf(AppointmentStatus.COMPLETED),
            AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.IN_PROGRESS),
        )
        assertTrue(AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.COMPLETED).isEmpty())
        assertTrue(AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.CANCELLED).isEmpty())
        assertTrue(AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.NO_SHOW).isEmpty())
        assertTrue(AppointmentTransitionRules.doctorCompletionSteps(AppointmentStatus.PAYMENT_PENDING).isEmpty())
    }
}
