package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DEFAULT_PATIENT_SELECTOR_PAGE_SIZE
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.EventualPatientRenaperPreview
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.PatientSearchNormalizer
import com.autamedica.android.domain.model.PatientSearchPage
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenEvaluationRequest
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumIngredientSuggestion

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
     * Executes a backend-filtered, cursor-paginated search over authorized patients for this doctor
     * without loading the full patient database in memory or issuing COUNT(*) scans.
     */
    suspend fun searchEligiblePatients(
        query: String = "",
        cursor: String? = null,
        limit: Int = DEFAULT_PATIENT_SELECTOR_PAGE_SIZE,
    ): Result<PatientSearchPage>

    /**
     * Resolves a single authorized patient by patient UUID (or exact document digits) in O(1)
     * without downloading the full eligible patients list.
     */
    suspend fun getEligiblePatientById(patientId: String): Result<PrescriptionPatientItem?> {
        val trimmed = patientId.trim()
        if (trimmed.isEmpty()) return Result.success(null)
        val targetDigits = PatientSearchNormalizer.normalizeDigits(trimmed)
        return searchEligiblePatients(query = trimmed, cursor = null, limit = 5).map { page ->
            page.items.firstOrNull { it.patientId.equals(trimmed, ignoreCase = true) }
                ?: page.items.firstOrNull {
                    targetDigits.isNotEmpty() &&
                        PatientSearchNormalizer.normalizeDigits(it.dni) == targetDigits
                }
        }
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
     * Server-side RENAPER preview for an Argentine eventual patient (DNI + sex)
     * returning official full name and masked address for confirmation before drug selection.
     */
    suspend fun lookupEventualPatientRenaper(
        dni: String,
        gender: String,
    ): Result<EventualPatientRenaperPreview> = Result.failure(UnsupportedOperationException("Not implemented"))

    /**
     * Registers or reuses an eventual patient with optional manual fallback fields
     * (birthDate, optional address) while preserving full backward compatibility.
     */
    suspend fun registerEventualPatientWithIdentity(
        documentNumber: String,
        gender: String,
        contact: String,
        fullNameFallback: String? = null,
        birthDate: String? = null,
        addressOptional: String? = null,
        manualFallback: Boolean = false,
    ): Result<PrescriptionPatientItem> = registerOrLookupEventualPatient(
        documentNumber = documentNumber,
        gender = gender,
        contact = contact,
        fullNameFallback = fullNameFallback,
    )

    /**
     * Persists missing single identity fields for the patient or doctor directly from the
     * prescription screen so issuance can continue without losing the current draft.
     */
    suspend fun completeMissingIdentity(
        target: String,
        patientId: String? = null,
        fields: Map<String, String>,
    ): Result<Unit> = Result.failure(UnsupportedOperationException("Not implemented"))

    /**
     * Verifies the doctor's professional license under the applicable jurisdiction registry (SISA/REFEPS for AR, CFM/CRM for BR).
     */
    suspend fun getDoctorEligibility(): Result<DoctorEligibility>

    /** Downloads the patient-owned provider PDF and verifies its persisted SHA-256. */
    suspend fun downloadPatientPrescriptionPdf(prescriptionId: String): Result<DownloadedPrescriptionPdf>

    /** Searches active ingredients in the validated & published Vademécum catalog (ES/EN/PT-BR). */
    suspend fun searchVademecumIngredients(
        query: String,
        limit: Int = 12,
    ): Result<List<VademecumIngredientSuggestion>> = Result.success(emptyList())

    /**
     * Searches real Argentine Farmalink presentations via the protected backend endpoint
     * `GET /api/doctors/prescriptions/ar-presentations` without duplicating any catalog in the APK.
     */
    suspend fun searchArPresentations(
        query: String,
        limit: Int = 15,
    ): Result<List<ArPresentationOption>> = Result.success(emptyList())

    /** Hydrates patient age, allergies, chronic conditions, and active prescriptions across all doctors. */
    suspend fun getPatientActiveTreatmentContext(
        patientId: String,
    ): Result<PatientActiveTreatmentContext> = Result.success(PatientActiveTreatmentContext(patientId = patientId))

    /** Evaluates the FULL treatment regimen (all new items + baseline comedications + patient context). */
    suspend fun evaluateTreatmentGuardia(
        request: RegimenEvaluationRequest,
    ): Result<RegimenEvaluationResult> = Result.success(RegimenEvaluationResult())

    /** Persists an immutable evaluation/override snapshot for regulatory traceability. */
    suspend fun logVademecumRegimenEvaluation(
        patientId: String,
        request: RegimenEvaluationRequest,
        evaluation: RegimenEvaluationResult,
        overrideReason: String? = null,
        prescriptionId: String? = null,
    ): Result<String?> = Result.success(null)
}
