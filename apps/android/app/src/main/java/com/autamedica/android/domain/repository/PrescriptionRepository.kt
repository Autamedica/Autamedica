package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.EligiblePatientPage
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem

/**
 * Domain repository contract for accessing and issuing digital prescriptions (Decreto 63 / SISA REFEPS).
 */
interface PrescriptionRepository {

    /**
     * Retrieves all valid digital prescriptions for the currently authenticated patient.
     */
    suspend fun getPatientPrescriptions(): Result<List<Prescription>>

    /**
     * Retrieves a single digital prescription by its unique identifier.
     */
    suspend fun getPrescriptionById(id: String): Result<Prescription>

    /**
     * Retrieves all prescriptions issued by the authenticated doctor, optionally filtered by patient or status.
     */
    suspend fun getDoctorPrescriptions(patientId: String? = null, status: String? = null): Result<List<Prescription>>

    /**
     * Issues an official digital prescription with legal CUIR, CIE-10, and audit event logging.
     */
    suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription>

    /**
     * Cancels an active digital prescription with a mandatory clinical reason.
     */
    suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit>

    /**
     * Retrieves patients eligible to receive prescriptions from this doctor (active care team / appointments).
     */
    suspend fun searchEligiblePatients(
        query: String = "",
        cursorName: String? = null,
        cursorId: String? = null,
        pageSize: Int = 20,
        patientId: String? = null,
    ): Result<EligiblePatientPage> = getEligiblePatients().map { all ->
        val normalized = query.trim()
        val matches = all.asSequence()
            .filter { patientId == null || it.patientId == patientId }
            .filter {
                normalized.isBlank() ||
                    it.fullName.contains(normalized, ignoreCase = true) ||
                    (it.dni?.contains(normalized, ignoreCase = true) == true)
            }
            .sortedBy { it.fullName.lowercase() }
            .toList()
        val afterCursor = if (cursorName != null && cursorId != null) {
            matches.filter {
                val name = it.fullName.lowercase()
                name > cursorName.lowercase() ||
                    (name == cursorName.lowercase() && it.patientId > cursorId)
            }
        } else matches
        val size = pageSize.coerceIn(1, 50)
        val page = afterCursor.take(size)
        val last = page.lastOrNull()
        EligiblePatientPage(
            patients = page,
            nextCursorName = last?.fullName,
            nextCursorId = last?.patientId,
            hasMore = afterCursor.size > size,
        )
    }

    suspend fun getEligiblePatients(): Result<List<PrescriptionPatientItem>>

    /**
     * Registers or looks up an external/eventual patient by 3 core inputs (DNI/CPF, sex, and WhatsApp/Email),
     * automatically resolving official name, photo, and coverage via RENAPER/PUCO when in Argentina.
     */
    suspend fun registerOrLookupEventualPatient(
        documentNumber: String,
        gender: String,
        contact: String,
        fullNameFallback: String? = null,
    ): Result<PrescriptionPatientItem> = Result.failure(UnsupportedOperationException("Not implemented"))

    /**
     * Verifies the doctor's professional license under the applicable jurisdiction registry (SISA/REFEPS for AR, CFM/CRM for BR).
     */
    suspend fun getDoctorEligibility(): Result<DoctorEligibility>

    /** Downloads the patient-owned provider PDF and verifies its persisted SHA-256. */
    suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<DownloadedPrescriptionPdf>
}
