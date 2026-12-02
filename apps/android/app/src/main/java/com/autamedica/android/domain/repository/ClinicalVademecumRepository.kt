package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalSheetResponse
import com.autamedica.android.domain.model.ClinicalVademecumSearchResponse
import com.autamedica.android.domain.model.EvaluateClinicalCandidateRequest
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.PrescriptionSafetyEvaluation
import com.autamedica.android.domain.model.ValidateClinicalPrescriptionRequest

/** Argentina-only clinical data and safety assessment contract. */
interface ClinicalVademecumRepository {
    suspend fun search(query: String, cursor: String? = null): Result<ClinicalVademecumSearchResponse>

    suspend fun getClinicalSheet(medicationId: String): Result<ClinicalSheetResponse>

    suspend fun evaluateCandidate(
        request: EvaluateClinicalCandidateRequest,
    ): Result<EvaluateClinicalCandidateResponse>

    suspend fun validatePrescription(
        request: ValidateClinicalPrescriptionRequest,
    ): Result<PrescriptionSafetyEvaluation>
}
