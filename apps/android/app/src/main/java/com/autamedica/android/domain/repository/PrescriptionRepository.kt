package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem

/** A bounded page of patients the authenticated doctor is clinically allowed to access. */
data class EligiblePatientsPage(
    val patients: List<PrescriptionPatientItem>,
    val nextCursor: String?,
    val hasMore: Boolean,
)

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
    suspend fun getEligiblePatients(): Result<List<PrescriptionPatientItem>>

    /**
     * Searches patients on the server and returns a bounded keyset-paginated page.
     * Production implementations must derive doctor identity from the authenticated session.
     */
    suspend fun searchEligiblePatients(
        query: String = "",
        cursor: String? = null,
        limit: Int = 25,
        patientId: String? = null,
    ): Result<EligiblePatientsPage> = getEligiblePatients().map { allPatients ->
        val normalizedQuery = query.trim()
        val filtered = allPatients.filter { patient ->
            (patientId.isNullOrBlank() || patient.patientId == patientId) &&
                (normalizedQuery.isBlank() ||
                    patient.patientId.contains(normalizedQuery, ignoreCase = true) ||
                    patient.fullName.contains(normalizedQuery, ignoreCase = true) ||
                    patient.dni?.contains(normalizedQuery, ignoreCase = true) == true)
        }
        val offset = cursor?.toIntOrNull()?.coerceAtLeast(0) ?: 0
        val safeLimit = limit.coerceIn(1, 50)
        val page = filtered.drop(offset).take(safeLimit)
        val nextOffset = offset + page.size
        EligiblePatientsPage(
            patients = page,
            nextCursor = nextOffset.toString().takeIf { nextOffset < filtered.size },
            hasMore = nextOffset < filtered.size,
        )
    }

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
