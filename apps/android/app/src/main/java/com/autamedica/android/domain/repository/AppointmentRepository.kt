package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.DoctorBookingInfo

interface AppointmentRepository {
    suspend fun getCareCountry(): Result<String?> = Result.success(null)
    suspend fun selectCareCountry(country: String): Result<Unit> = Result.failure(IllegalStateException("country_selection_unavailable"))
    suspend fun getUpcomingAppointments(): Result<List<Appointment>>
    suspend fun getAppointmentById(id: String): Result<Appointment>
    suspend fun updateAppointmentNotes(id: String, notes: String): Result<Unit>
    suspend fun updateAppointmentStatus(id: String, status: AppointmentStatus): Result<Unit> = Result.success(Unit)
    suspend fun completeAppointmentForDoctor(id: String): Result<Unit> = Result.success(Unit)
    suspend fun clearCachedAppointmentsForCurrentUser(): Result<Unit>
    suspend fun getAvailableDoctors(specialty: String? = null): Result<List<DoctorBookingInfo>>
    suspend fun bookAppointment(
        doctorId: String,
        startTime: String,
        endTime: String,
        type: String = "telemedicine",
        reason: String? = null,
        paymentRequired: Boolean = false,
    ): Result<Appointment>

    suspend fun createDoctorAppointment(
        doctorId: String,
        patientId: String?,
        startTime: String,
        endTime: String,
        type: String = "telemedicine",
        notes: String? = null,
        guestName: String? = null,
        guestPhone: String? = null,
    ): Result<Appointment> = Result.failure(NotImplementedError("createDoctorAppointment not implemented"))

    suspend fun getAvailableSlots(
        doctorId: String,
        date: String,
    ): Result<List<String>> = Result.success(emptyList())

    suspend fun createAppointmentPayment(
        appointmentId: String,
    ): Result<AppointmentPaymentExecution> = Result.failure(IllegalStateException("appointment_payment_creation_unavailable"))

    suspend fun submitAppointmentBricksPayment(
        appointmentId: String,
        idempotencyKey: String,
        formData: BricksFormData,
    ): Result<BricksSubmissionResult> = Result.failure(UnsupportedOperationException("appointment_bricks_payment_unavailable"))

    suspend fun getAppointmentPaymentStatus(
        appointmentId: String,
    ): Result<String?> = Result.failure(IllegalStateException("appointment_payment_status_unavailable"))

    suspend fun cancelAppointment(id: String): Result<Unit> = Result.success(Unit)

    suspend fun rescheduleAppointment(
        id: String,
        newStartTime: String,
        newEndTime: String,
    ): Result<Unit> = Result.success(Unit)
}

data class AppointmentPaymentExecution(
    val status: String,
    val checkoutUrl: String? = null,
    val amountCents: Long? = null,
    val totalAmountCents: Long? = null,
    val walletAppliedCents: Long = 0L,
    val externalAmountCents: Long? = null,
    val currency: String? = null,
    val paymentSource: String? = null,
)

