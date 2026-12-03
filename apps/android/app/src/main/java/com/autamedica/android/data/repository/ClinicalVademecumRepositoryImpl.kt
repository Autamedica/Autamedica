package com.autamedica.android.data.repository

import com.autamedica.android.data.remote.invokeEdgeFunctionJson
import com.autamedica.android.domain.model.ClinicalSheetRequest
import com.autamedica.android.domain.model.ClinicalSheetResponse
import com.autamedica.android.domain.model.ClinicalVademecumSearchRequest
import com.autamedica.android.domain.model.ClinicalVademecumSearchResponse
import com.autamedica.android.domain.model.EvaluateClinicalCandidateRequest
import com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse
import com.autamedica.android.domain.model.PrescriptionSafetyEvaluation
import com.autamedica.android.domain.model.ValidateClinicalPrescriptionRequest
import com.autamedica.android.domain.model.ValidateClinicalPrescriptionResponse
import com.autamedica.android.domain.repository.ClinicalVademecumRepository
import io.github.jan.supabase.SupabaseClient
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Client for the future Argentina clinical-vademecum Edge Function.
 *
 * The function is intentionally not assumed to exist in production. Until it is
 * deployed with the matching contract and validated clinical data, requests fail
 * visibly and the UI must not infer that a drug combination is safe.
 */
@Singleton
class ClinicalVademecumRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
) : ClinicalVademecumRepository {

    override suspend fun search(
        query: String,
        cursor: String?,
    ): Result<ClinicalVademecumSearchResponse> = runCatching {
        require(query.isNotBlank()) { "Ingresá un nombre o principio activo." }
        invoke(
            ClinicalVademecumSearchRequest(
                query = query.trim(),
                cursor = cursor,
            ),
        )
    }

    override suspend fun getClinicalSheet(
        medicationId: String,
    ): Result<ClinicalSheetResponse> = runCatching {
        require(medicationId.isNotBlank()) { "El medicamento no tiene identificador clínico." }
        invoke(ClinicalSheetRequest(medicationId = medicationId))
    }

    override suspend fun evaluateCandidate(
        request: EvaluateClinicalCandidateRequest,
    ): Result<EvaluateClinicalCandidateResponse> = runCatching {
        require(request.countryCode == "AR") { "El servicio clínico solo admite el catálogo argentino." }
        require(request.patientId.isNotBlank()) { "Se requiere un paciente para evaluar el contexto clínico." }
        require(request.candidateMedicationId.isNotBlank()) { "Se requiere el medicamento candidato." }
        invoke(request)
    }

    override suspend fun validatePrescription(
        request: ValidateClinicalPrescriptionRequest,
    ): Result<PrescriptionSafetyEvaluation> = runCatching {
        require(request.countryCode == "AR") { "El servicio clínico solo admite el catálogo argentino." }
        require(request.patientId.isNotBlank()) { "Se requiere un paciente para validar la receta." }
        require(request.plannedRegimens.isNotEmpty()) { "La receta no contiene medicamentos para validar." }
        val response = invoke<ValidateClinicalPrescriptionRequest, ValidateClinicalPrescriptionResponse>(request)
        response.evaluation
    }

    private suspend inline fun <reified Request : Any, reified Response : Any> invoke(
        request: Request,
    ): Response {
        val body: JsonObject = json.encodeToJsonElement(request).jsonObject
        val responseText = supabaseClient.invokeEdgeFunctionJson(
            functionName = CLINICAL_FUNCTION_NAME,
            body = body,
        )
        return json.decodeFromString(responseText)
    }

    companion object {
        /** Deploy this function only after the clinical data source and policies are approved. */
        const val CLINICAL_FUNCTION_NAME = "ar-vademecum-clinical"
        private val json = Json {
            ignoreUnknownKeys = true
            encodeDefaults = true
            explicitNulls = false
        }
    }
}
