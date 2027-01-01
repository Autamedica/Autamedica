package com.autamedica.android.data.repository

import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.remote.EdgeFunctionException
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.CreatePrescriptionRequest
import com.autamedica.android.domain.model.DEFAULT_PATIENT_SELECTOR_PAGE_SIZE
import com.autamedica.android.domain.model.DownloadedPrescriptionPdf
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.EventualPatientRenaperPreview
import com.autamedica.android.domain.model.parseEventualRenaperPreviewResponse
import com.autamedica.android.domain.model.ActiveBaselinePrescription
import com.autamedica.android.domain.model.ActiveBaselinePrescriptionItem
import com.autamedica.android.domain.model.GuardiaContextAlert
import com.autamedica.android.domain.model.GuardiaDecisionTier
import com.autamedica.android.domain.model.GuardiaDuplicationAlert
import com.autamedica.android.domain.model.GuardiaInteractionAlert
import com.autamedica.android.domain.model.GuardiaJustifiedAlternative
import com.autamedica.android.domain.model.GuardiaRedFlagAdr
import com.autamedica.android.domain.model.GuardiaUnresolvedItem
import com.autamedica.android.domain.model.InCallDocumentPolicy
import com.autamedica.android.domain.model.MAX_PATIENT_SELECTOR_PAGE_SIZE
import com.autamedica.android.domain.model.PatientActiveTreatmentContext
import com.autamedica.android.domain.model.PatientSearchCursor
import com.autamedica.android.domain.model.PatientSearchNormalizer
import com.autamedica.android.domain.model.PatientSearchPage
import com.autamedica.android.domain.model.PatientSelectorErrorKind
import com.autamedica.android.domain.model.PatientSelectorException
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.domain.model.RegimenDrugInput
import com.autamedica.android.domain.model.RegimenEvaluationRequest
import com.autamedica.android.domain.model.RegimenEvaluationResult
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.domain.repository.PrescriptionRepository
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

internal fun isPureMemedAtestado(provider: JsonObject?): Boolean {
    if (provider == null) return false
    val documentType = (provider["document_type"] as? JsonPrimitive)?.contentOrNull?.takeIf(String::isNotBlank)
    val hasAtestado = (provider["has_atestado"] as? JsonPrimitive)?.contentOrNull == "true"
    if (documentType != "atestado" && !hasAtestado) return false

    val medications = provider["medications"] as? JsonArray
    if (medications != null) {
        val nonAtestadoMeds = medications.filter { element ->
            val med = element as? JsonObject ?: return@filter true
            val tipo = (med["tipo"] as? JsonPrimitive)?.contentOrNull
            val category = (med["custom_categoria"] as? JsonPrimitive)?.contentOrNull
            !(tipo == "custom" && category == "atestado")
        }
        return nonAtestadoMeds.isEmpty()
    }

    val medName = (provider["medication_name"] as? JsonPrimitive)?.contentOrNull?.takeIf(String::isNotBlank)
        ?: (provider["medicationName"] as? JsonPrimitive)?.contentOrNull?.takeIf(String::isNotBlank)
    return medName == null || medName.trim().startsWith("atestado", ignoreCase = true)
}

internal fun buildPrescriptionIssueRequest(
    baseUrl: String,
    apiKey: String,
    accessToken: String,
    payload: JsonObject,
): Request = Request.Builder()
    .url(baseUrl.trimEnd('/') + "/functions/v1/issue-prescription")
    .header("Authorization", "Bearer $accessToken")
    .header("apikey", apiKey)
    .header("Accept", "application/json")
    .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
    .build()

@Singleton
class PrescriptionRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val securePreferences: SecurePreferences,
    private val pdfDownloader: PrescriptionPdfDownloader,
) : PrescriptionRepository {

    override suspend fun downloadPatientPrescriptionPdf(
        prescriptionId: String,
    ): Result<DownloadedPrescriptionPdf> = pdfDownloader.download(prescriptionId)

    override suspend fun getPatientPrescriptions(): Result<List<Prescription>> = runCatching {
        val patient = resolvePatientMarket()
        val patientId = patient.id
        val market = requireNotNull(patient.countryCode?.takeIf { it == "AR" || it == "BR" })

        val rows = supabaseClient.postgrest
            .from("prescriptions")
            .select(Columns.ALL) {
                filter {
                    eq("patient_id", patientId)
                    eq("country_code", market)
                    neq("status", "draft")
                }
                order("created_at", Order.DESCENDING)
            }
            .decodeList<PrescriptionRowDto>()

        // Read the service-owned Memed feed as well as the normalized prescription
        // feed so Brazilian patients see provider records without a mirror dependency.
        val memedRows = if (market == "BR") supabaseClient.postgrest
            .rpc("patient_memed_prescriptions_get")
            .decodeList<MemedPrescriptionRowDto>() else emptyList()

        val doctorIds = (rows.mapNotNull { it.doctorId } + memedRows.map { it.doctorId }).distinct()
        val (doctorNameMap, doctorLicenseMap) = resolveDoctorsInfo(doctorIds)

        val normalized = rows.map { row ->
            val clinical = parseClinicalData(row.clinicalData)
            val docId = row.doctorId
            Prescription(
                id = row.id,
                status = row.status,
                cuir = row.cuir,
                signedPdfUrl = row.signedPdfUrl,
                qrCodeContent = row.qrCodeContent ?: row.cuir?.let { "https://autamedica.com/verify/$it" },
                medicationName = clinical.medicationName,
                dosage = clinical.dosage,
                frequency = clinical.frequency,
                instructions = clinical.instructions,
                doctorName = docId?.let { doctorNameMap[it] },
                doctorLicense = docId?.let { doctorLicenseMap[it] },
                createdAt = row.createdAt,
                countryCode = row.countryCode,
                validUntil = (row.clinicalData as? JsonObject)?.memedString("valid_until", "validUntil", "expires_at"),
                duration = clinical.duration,
                diagnosis = clinical.diagnosis,
                notes = clinical.notes,
                prescribedDate = clinical.prescribedDate ?: row.createdAt,
                items = clinical.items,
                vendorName = row.vendorName,
                signatureMethod = row.signatureMethod,
            )
        }

        val memed = memedRows.mapNotNull { row ->
            val provider = row.providerData as? JsonObject
            val links = row.digitalLinkData as? JsonObject
            if (isPureMemedAtestado(provider)) return@mapNotNull null
            val clinical = parseClinicalData(provider)
            val documentUrl = links?.memedString("pdf_url", "document_url", "url", "link")
                ?: provider?.memedString("pdf_url", "document_url", "digital_link", "url")
            val providerReportedSigned =
                provider?.get("provider_reported_signed")?.jsonPrimitive?.contentOrNull == "true"
            val deliveryEligible =
                provider?.get("patient_delivery_eligible")?.jsonPrimitive?.contentOrNull == "true"
            val canDownloadPdf = documentUrl != null && providerReportedSigned && deliveryEligible
            Prescription(
                id = "memed:${row.id}",
                status = if (row.status == "deleted") "cancelled" else "verified_at_provider",
                cuir = null,
                signedPdfUrl = if (canDownloadPdf) "/api/patients/prescriptions/memed-${row.id}/pdf" else null,
                qrCodeContent = links?.memedString("qr_code", "qrCode"),
                medicationName = clinical.medicationName.ifBlank { "Receita digital" },
                dosage = clinical.dosage,
                frequency = clinical.frequency,
                instructions = clinical.instructions,
                doctorName = doctorNameMap[row.doctorId],
                doctorLicense = doctorLicenseMap[row.doctorId],
                createdAt = row.createdAt,
                countryCode = "BR",
                validUntil = provider?.memedString("valid_until", "validUntil", "expires_at"),
                duration = clinical.duration,
                diagnosis = clinical.diagnosis,
                notes = clinical.notes,
                prescribedDate = clinical.prescribedDate ?: row.createdAt,
                items = clinical.items,
                providerId = row.memedId,
                accessCode = links?.memedString("unlock_code", "access_code", "password", "senha"),
            )
        }

        val mirroredMemedIds = rows.mapNotNull { row ->
            (row.clinicalData as? JsonObject)?.memedString("memed_prescription_id", "vendor_id")
        }.toSet()
        (normalized + memed.filterNot { it.providerId != null && it.providerId in mirroredMemedIds })
            .distinctBy { it.id }
            .sortedByDescending { runCatching { Instant.parse(it.createdAt) }.getOrNull() ?: Instant.EPOCH }
    }.onFailure {
        SecureLog.error("[Prescriptions] Failed fetching prescriptions", it)
    }

    override suspend fun getPrescriptionById(id: String): Result<Prescription> = runCatching {
        val row = supabaseClient.postgrest
            .from("prescriptions")
            .select(Columns.ALL) {
                filter { eq("id", id) }
                limit(1)
            }
            .decodeSingle<PrescriptionRowDto>()

        val (doctorNameMap, doctorLicenseMap) = resolveDoctorsInfo(listOfNotNull(row.doctorId))
        val (patientNameMap, patientDniMap) = resolvePatientsInfo(listOfNotNull(row.patientId))
        val clinical = parseClinicalData(row.clinicalData)
        val docId = row.doctorId
        val patId = row.patientId

        Prescription(
            id = row.id,
            status = row.status,
            cuir = row.cuir,
            signedPdfUrl = row.signedPdfUrl,
            qrCodeContent = row.qrCodeContent ?: row.cuir?.let { "https://autamedica.com/verify/$it" },
            medicationName = clinical.medicationName,
            dosage = clinical.dosage,
            frequency = clinical.frequency,
            instructions = clinical.instructions,
            doctorName = docId?.let { doctorNameMap[it] },
            doctorLicense = docId?.let { doctorLicenseMap[it] },
            createdAt = row.createdAt,
            countryCode = row.countryCode,
            validUntil = (row.clinicalData as? JsonObject)?.memedString("valid_until", "validUntil", "expires_at"),
            duration = clinical.duration,
            diagnosis = clinical.diagnosis,
            notes = clinical.notes,
            prescribedDate = clinical.prescribedDate ?: row.createdAt,
            patientName = patId?.let { patientNameMap[it] }
                ?: (row.clinicalData as? JsonObject)?.memedString("patient_name", "patientName")
                    ?.takeIf { !DoctorDocumentPatientResolver.isPlaceholderPatientName(it) },
            patientDni = patId?.let { patientDniMap[it] },
            items = clinical.items,
            vendorName = row.vendorName,
            signatureMethod = row.signatureMethod,
        )
    }.onFailure {
        SecureLog.error("[Prescriptions] Failed fetching prescription $id", it)
    }

    override suspend fun getDoctorPrescriptions(
        patientId: String?,
        status: String?,
    ): Result<List<Prescription>> = runCatching {
        val doctorId = resolveDoctorId()

        val rows = supabaseClient.postgrest
            .from("prescriptions")
            .select(Columns.ALL) {
                filter {
                    eq("doctor_id", doctorId)
                    if (!patientId.isNullOrBlank()) {
                        eq("patient_id", patientId)
                    }
                    if (!status.isNullOrBlank()) {
                        when (status.lowercase()) {
                            "activa", "active", "signed" -> isIn("status", listOf("signed", "sent", "activa", "active"))
                            "dispensada", "dispensed" -> isIn("status", listOf("dispensed", "dispensada", "dispensed_total", "dispensed_partial"))
                            "cancelada", "cancelled" -> isIn("status", listOf("cancelled", "cancelada"))
                            else -> eq("status", status)
                        }
                    }
                }
                order("created_at", Order.DESCENDING)
            }
            .decodeList<PrescriptionRowDto>()

        if (rows.isEmpty()) {
            return@runCatching emptyList()
        }

        val patientIds = rows.mapNotNull { it.patientId }.distinct()
        val (patientNameMap, patientDniMap) = resolvePatientsInfo(patientIds)
        val (doctorNameMap, doctorLicenseMap) = resolveDoctorsInfo(listOf(doctorId))

        rows.map { row ->
            val clinical = parseClinicalData(row.clinicalData)
            val patId = row.patientId
            Prescription(
                id = row.id,
                status = row.status,
                cuir = row.cuir,
                signedPdfUrl = row.signedPdfUrl,
                qrCodeContent = row.qrCodeContent ?: row.cuir?.let { "https://autamedica.com/verify/$it" },
                medicationName = clinical.medicationName,
                dosage = clinical.dosage,
                frequency = clinical.frequency,
                instructions = clinical.instructions,
                doctorName = doctorNameMap[doctorId],
                doctorLicense = doctorLicenseMap[doctorId],
                createdAt = row.createdAt,
                countryCode = row.countryCode,
                validUntil = (row.clinicalData as? JsonObject)?.memedString("valid_until", "validUntil", "expires_at"),
                duration = clinical.duration,
                diagnosis = clinical.diagnosis,
                notes = clinical.notes,
                prescribedDate = clinical.prescribedDate ?: row.createdAt,
                patientName = patId?.let { patientNameMap[it] }
                    ?: (row.clinicalData as? JsonObject)?.memedString("patient_name", "patientName")
                        ?.takeIf { !DoctorDocumentPatientResolver.isPlaceholderPatientName(it) },
                patientDni = patId?.let { patientDniMap[it] },
                items = clinical.items,
                vendorName = row.vendorName,
                signatureMethod = row.signatureMethod,
            )
        }
    }.onFailure {
        SecureLog.error("[Prescriptions] Failed fetching doctor prescriptions", it)
    }

    override suspend fun createPrescription(request: CreatePrescriptionRequest): Result<Prescription> = runCatching {
        require(request.patientId.isNotBlank()) { "ID de paciente requerido" }
        require(request.items.isNotEmpty()) { "Debe especificar al menos un medicamento" }
        val maxItems = if (request.countryCode.equals("AR", ignoreCase = true)) 1 else 3
        require(request.items.size <= maxItems) {
            if (maxItems == 1) {
                "En Argentina Farmalink admite 1 medicamento por receta. Emite cada medicamento en una receta separada."
            } else {
                "Máximo $maxItems medicamentos por receta según normativa"
            }
        }
        require(request.diagnosis.isNotBlank()) { "Diagnóstico clínico requerido" }
        InCallDocumentPolicy.requireCountry(request.countryCode)

        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No authenticated user ID found")

        val doctor = supabaseClient.requireClinicalDoctor(userId, issuing = true)
        check(com.autamedica.android.domain.model.DoctorAccess.resolve(userId, doctor).canIssuePrescription) { "doctor_credentials_required" }
        check(doctor.countryCode == request.countryCode) { "doctor_country_mismatch" }

        // The trusted issuer creates the reference. Never fabricate a CUIR in Android
        // or present a storage signed URL as proof of professional signature.
        val now = Instant.now().toString()

        // Resolver ID real en tabla patients si se paso user_id o dni
        val actualPatientId = runCatching {
            val byId = supabaseClient.postgrest.from("patients")
                .select(Columns.list("id")) { filter { eq("id", request.patientId) } }
                .decodeSingleOrNull<RecordIdDto>()?.id
            if (byId != null) return@runCatching byId

            val byUserId = supabaseClient.postgrest.from("patients")
                .select(Columns.list("id")) { filter { eq("user_id", request.patientId) } }
                .decodeSingleOrNull<RecordIdDto>()?.id
            if (byUserId != null) return@runCatching byUserId

            request.patientId
        }.getOrDefault(request.patientId)
        requireDoctorPatientAccess(doctor.id, actualPatientId)
        val patientCountry = supabaseClient.postgrest.from("patients")
            .select(Columns.list("id", "care_country")) {
                filter { eq("id", actualPatientId) }
            }.decodeSingleOrNull<PatientCountryDto>()?.countryCode
        InCallDocumentPolicy.requireMatchingPatientCountry(patientCountry, request.countryCode)

        // 2. Build structured clinical_data JSONB
        val firstItem = request.items.first()
        val itemsArray = buildJsonArray {
            for (item in request.items) {
                add(buildPrescriptionItemJsonObject(item))
            }
        }

        val clinicalData = buildJsonObject {
            put("medication_name", firstItem.medicationName)
            put("dosage", firstItem.dosage)
            put("frequency", firstItem.frequency)
            put("duration", firstItem.duration)
            put("instructions", firstItem.instructions)
            put("diagnosis", request.diagnosis)
            request.notes?.takeIf { it.isNotBlank() }?.let { put("notes", it) }
            put("items", itemsArray)
            put("prescribed_date", now)
            put("country_code", request.countryCode)
        }

        // 3. Invocar Edge Function issue-prescription
        // NO enviar prescriptionId para que la Edge Function cree un borrador nuevo con permisos service_role
        val issuePayload = buildJsonObject {
            put("doctorId", doctor.id)
            put("doctor_id", doctor.id)
            put("patientId", actualPatientId)
            put("patient_id", actualPatientId)
            put("clinicalData", clinicalData)
            put("clinical_data", clinicalData)
            put("items", itemsArray)
            put("diagnosis", request.diagnosis)
            request.notes?.takeIf { it.isNotBlank() }?.let { put("notes", it) }
            put("countryCode", request.countryCode)
            put("country_code", request.countryCode)
        }

        // Fail closed: a timeout, non-JSON response or incomplete issuance
        // must not be replaced with a locally signed/issued prescription.
        val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
            ?: throw IllegalStateException("Sesión autenticada requerida para emitir la receta")
        val req = buildPrescriptionIssueRequest(
            BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_ANON_KEY, accessToken, issuePayload,
        )
        val (httpCode, responseText) = withContext(Dispatchers.IO) {
            issuanceHttpClient.newCall(req).execute().use { resp ->
                resp.code to resp.body?.string().orEmpty()
            }
        }
        val responseObj = runCatching { Json.parseToJsonElement(responseText) as? JsonObject }.getOrNull()
            ?: throw IllegalStateException("El servicio de recetas devolvió una respuesta inválida (HTTP $httpCode)")
        if (httpCode !in 200..299 || responseObj["success"]?.jsonPrimitive?.contentOrNull != "true") {
            val errorObj = responseObj["error"]
            val errorCode = responseObj["code"]?.jsonPrimitive?.contentOrNull
                ?: (errorObj as? JsonObject)?.get("message")?.jsonPrimitive?.contentOrNull
                ?: (errorObj as? JsonObject)?.get("code")?.jsonPrimitive?.contentOrNull
                ?: (errorObj as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
            val details = responseObj["details"]?.jsonPrimitive?.contentOrNull
                ?: (errorObj as? JsonObject)?.get("details")?.jsonPrimitive?.contentOrNull
            val isBr = request.countryCode.equals("BR", ignoreCase = true)
            val friendlyMessage = when (errorCode) {
                "REFEPS_REQUIRED", "missing_refeps_id" ->
                    "Complete su código REFEPS en el perfil médico para emitir recetas en Argentina."
                "invalid_demo_refeps" ->
                    "Tu perfil registra un REFEPS de prueba. Actualizalo en Perfil Médico antes de emitir."
                "SSS_VALIDATION_REQUIRED", "OFFICIAL_LICENSE_VERIFICATION_REQUIRED",
                "REFEPS_LICENSE_IRREGULAR", "prescriber_validation_required" ->
                    "Tu matrícula requiere verificación oficial vigente en ReFePS antes de emitir."
                "missing_doctor_signature", "doctor_signature_asset_unavailable" ->
                    if (isBr) "Cadastre sua assinatura gráfica em Perfil Médico antes de emitir."
                    else "Cargá tu firma gráfica en Perfil Médico → Firma y Sello antes de emitir."
                "missing_doctor_stamp", "doctor_stamp_asset_unavailable" ->
                    if (isBr) "Cadastre seu carimbo profissional em Perfil Médico antes de emitir."
                    else "Cargá tu sello profesional en Perfil Médico → Firma y Sello antes de emitir."
                "DOCTOR_COUNTRY_MISMATCH", "ARGENTINE_LICENSE_REQUIRED", "doctor_country_mismatch" ->
                    if (isBr) "Seu registro e país profissional não habilitam esta emissão."
                    else "La matrícula y país del profesional no habilitan esta emisión."
                "PATIENT_COUNTRY_MISMATCH", "patient_country_required_or_mismatched" ->
                    if (isBr) "O país clínico do paciente não está verificado ou não coincide com o do médico."
                    else "El país clínico del paciente no está verificado o no coincide con el médico."
                "br_doctor_cpf_required", "BR_DOCTOR_CPF_REQUIRED" ->
                    "Registre um CPF válido no seu perfil médico para emitir receitas no Brasil."
                "br_cfm_license_required", "CRM_UF_REQUIRED", "CFM_LICENSE_NOT_VERIFIED" ->
                    "Valide seu CRM e UF junto ao CFM para emitir receitas no Brasil."
                "br_special_prescription_provider_required" ->
                    "Este medicamento exige emissão pelo emissor digital oficial."
                "br_requires_memed_provider" ->
                    "Receitas oficiais no Brasil devem ser emitidas pelo emissor digital oficial."
                "br_patient_cpf_required", "BR_PATIENT_CPF_REQUIRED" ->
                    if (isBr) "É obrigatório informar um CPF válido do paciente para emitir no Brasil."
                    else "Se requiere un CPF válido del paciente para emitir en Brasil."
                "patient_identity_consent_required" ->
                    "Registre o consentimento LGPD do paciente antes de emitir."
                "DOCTOR_PATIENT_ACCESS_REQUIRED" ->
                    if (isBr) "Sem vínculo clínico ativo com este paciente."
                    else "No existe vínculo clínico activo con este paciente."
                "missing_professional_address" ->
                    "Complete su domicilio profesional para emitir."
                "missing_patient_identification" ->
                    "Falta DNI o CUIL del paciente."
                "digital_signature_required", "digital_signature_failed" ->
                    if (isBr) "Ative sua assinatura digital profissional para concluir a emissão."
                    else "Active o renueve su certificado de firma digital profesional antes de emitir."
                "farmalink_mapping_failed" ->
                    if (!details.isNullOrBlank()) {
                        "Faltan datos requeridos para Farmalink ($details). Verificá tu perfil médico y los datos del paciente."
                    } else {
                        "Faltan datos requeridos para Farmalink. Verificá tu perfil médico y los datos del paciente."
                    }
                "farmalink_rejected" -> "Farmalink rechazó la solicitud de alta de receta."
                "farmalink_registration_failed" -> "No se pudo registrar la receta en Farmalink; intentá nuevamente."
                "farmalink_missing_config", "farmalink_governance_disabled" ->
                    "Las credenciales de producción de Farmalink todavía no fueron entregadas; reintentá o verificá el estado."
                "farmalink_pending_reconciliation", "farmalink_idempotency_unavailable" ->
                    "Emisión pendiente de conciliación con Farmalink; el borrador se conserva. No reintentes sin verificar."
                null -> if (isBr) "O serviço de receitas não confirmou a emissão (HTTP $httpCode)"
                else "El servicio de recetas no confirmó el registro (HTTP $httpCode)"
                else -> if (isBr) "Não foi possível concluir a emissão ($errorCode)"
                else "El servicio de recetas rechazó la emisión ($errorCode)"
            }
            throw EdgeFunctionException(
                statusCode = httpCode,
                errorCode = errorCode,
                message = friendlyMessage,
            )
        }
        val targetObj = responseObj["data"] as? JsonObject
            ?: throw IllegalStateException("El servicio de recetas no devolvió un documento")
        val prescriptionId = targetObj["id"]?.jsonPrimitive?.contentOrNull
            ?: throw IllegalStateException("Falta el identificador del documento")
        val finalCuir = targetObj["cuir"]?.jsonPrimitive?.contentOrNull
            ?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("Falta la referencia del servidor")
        val finalPdfUrl = targetObj["signed_pdf_url"]?.jsonPrimitive?.contentOrNull
        val finalStatus = targetObj["status"]?.jsonPrimitive?.contentOrNull
            ?: throw IllegalStateException("Falta el estado del documento")
        require(finalStatus in setOf("sent", "active") && !finalPdfUrl.isNullOrBlank()) {
            "La receta no tiene una emisión confirmada por el servicio"
        }
        val finalQr = targetObj["qr_code_content"]?.jsonPrimitive?.contentOrNull
        val finalExpiresAt = targetObj["expires_at"]?.jsonPrimitive?.contentOrNull
        val finalVendorName = targetObj["vendor_name"]?.jsonPrimitive?.contentOrNull
        val finalSignatureMethod = targetObj["signature_method"]?.jsonPrimitive?.contentOrNull
        val finalFarmalinkStatus = targetObj["farmalink_dispatch_status"]?.jsonPrimitive?.contentOrNull
        val finalFarmalinkNote = targetObj["farmalink_dispatch_note"]?.jsonPrimitive?.contentOrNull

        // 6. Resolve patient info for returning the fully hydrated Prescription
        val (patientNameMap, patientDniMap) = resolvePatientsInfo(listOf(actualPatientId))
        val (doctorNameMap, doctorLicenseMap) = resolveDoctorsInfo(listOf(doctor.id))

        Prescription(
            id = prescriptionId,
            status = finalStatus,
            cuir = finalCuir,
            signedPdfUrl = finalPdfUrl,
            qrCodeContent = finalQr,
            medicationName = firstItem.medicationName,
            dosage = firstItem.dosage,
            frequency = firstItem.frequency,
            instructions = firstItem.instructions,
            doctorName = doctorNameMap[doctor.id],
            doctorLicense = doctorLicenseMap[doctor.id] ?: doctor.licenseNumber,
            createdAt = now,
            countryCode = request.countryCode,
            duration = firstItem.duration,
            diagnosis = request.diagnosis,
            notes = request.notes,
            prescribedDate = now,
            patientName = patientNameMap[actualPatientId],
            patientDni = patientDniMap[actualPatientId],
            items = request.items,
            validUntil = finalExpiresAt,
            vendorName = finalVendorName,
            signatureMethod = finalSignatureMethod,
            farmalinkDispatchStatus = finalFarmalinkStatus,
            farmalinkDispatchNote = finalFarmalinkNote,
        )
    }.onFailure {
        SecureLog.error("[Prescriptions] Failed creating prescription", it)
    }

    override suspend fun cancelPrescription(prescriptionId: String, reason: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val trimmedReason = reason.trim()
            require(trimmedReason.isNotBlank()) { "Motivo clínico de cancelación obligatorio" }
            require(prescriptionId.isNotBlank()) { "Identificador de receta inválido" }

            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException("Sesión autenticada requerida")
            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val url = "$baseUrl/api/doctors/prescriptions/${java.net.URLEncoder.encode(prescriptionId, "UTF-8")}"
            val payload = buildJsonObject {
                put("status", "cancelada")
                put("cancellation_reason", trimmedReason)
            }.toString()

            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .patch(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            eventualHttpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val root = runCatching { Json.parseToJsonElement(raw).jsonObject }.getOrNull()
                    val errorObj = root?.get("error")
                    val message = (errorObj as? JsonObject)?.get("message")?.jsonPrimitive?.contentOrNull
                        ?: (errorObj as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
                        ?: root?.get("message")?.jsonPrimitive?.contentOrNull
                        ?: "No se pudo cancelar la receta (HTTP ${resp.code})"
                    throw IllegalStateException(message)
                }
            }
            Unit
        }.onFailure {
            SecureLog.error("[Prescriptions] Failed cancelling prescription $prescriptionId", it)
        }
    }

    override suspend fun searchEligiblePatients(
        query: String,
        cursor: String?,
        limit: Int,
    ): Result<PatientSearchPage> {
        return try {
            val page = executeBackendPatientSearch(
                query = query,
                cursor = cursor,
                limit = limit,
                targetPatientId = null,
            )
            Result.success(page)
        } catch (ce: CancellationException) {
            throw ce
        } catch (err: Throwable) {
            val classified = wrapSelectorException(err)
            SecureLog.warn("[Prescriptions] Eligible patient search failed (kind=${classified.kind})")
            Result.failure(classified)
        }
    }

    override suspend fun getEligiblePatientById(patientId: String): Result<PrescriptionPatientItem?> {
        val trimmed = patientId.trim()
        if (trimmed.isEmpty()) return Result.success(null)
        return try {
            val matched = if (UUID_REGEX.matches(trimmed)) {
                executeBackendPatientSearch(
                    query = "",
                    cursor = null,
                    limit = 1,
                    targetPatientId = trimmed,
                ).items.firstOrNull { it.patientId.equals(trimmed, ignoreCase = true) }
            } else {
                val digits = PatientSearchNormalizer.normalizeDigits(trimmed)
                if (digits.isEmpty()) {
                    null
                } else {
                    executeBackendPatientSearch(
                        query = digits,
                        cursor = null,
                        limit = 5,
                        targetPatientId = null,
                    ).items.firstOrNull {
                        PatientSearchNormalizer.normalizeDigits(it.dni) == digits
                    }
                }
            }
            Result.success(matched)
        } catch (ce: CancellationException) {
            throw ce
        } catch (err: Throwable) {
            val classified = wrapSelectorException(err)
            SecureLog.warn("[Prescriptions] Single eligible patient lookup failed (kind=${classified.kind})")
            Result.failure(classified)
        }
    }

    private suspend fun executeBackendPatientSearch(
        query: String,
        cursor: String?,
        limit: Int,
        targetPatientId: String?,
    ): PatientSearchPage {
        val safeLimit = limit.coerceIn(1, MAX_PATIENT_SELECTOR_PAGE_SIZE)
        val decodedCursor = PatientSearchCursor.decode(cursor)

        try {
            val rpcParams = buildJsonObject {
                query.trim().takeIf { it.isNotEmpty() }?.let { put("p_query", it) }
                put("p_limit", safeLimit)
                decodedCursor?.let {
                    put("p_cursor_sort", it.sortKey)
                    put("p_cursor_patient_id", it.patientId)
                }
                targetPatientId?.takeIf { it.isNotBlank() }?.let { put("p_patient_id", it) }
            }

            val rows = supabaseClient.postgrest
                .rpc("search_doctor_eligible_patients", rpcParams)
                .decodeList<SelectorPatientRpcRowDto>()

            val hasMore = rows.size > safeLimit
            val pageRows = if (hasMore) rows.take(safeLimit) else rows
            val lastRow = pageRows.lastOrNull()
            val nextCursor = if (hasMore && lastRow != null) {
                val sortKey = lastRow.sortKey?.takeIf { it.isNotEmpty() }
                    ?: PatientSearchNormalizer.normalizeText(lastRow.fullName)
                PatientSearchCursor(
                    sortKey = sortKey,
                    patientId = lastRow.patientId,
                ).encode()
            } else {
                null
            }

            val items = pageRows.map { row ->
                PrescriptionPatientItem(
                    patientId = row.patientId,
                    fullName = row.fullName?.trim()?.takeIf { it.isNotEmpty() }
                        ?: "Paciente #${row.patientId.take(6)}",
                    dni = row.dni?.trim()?.takeIf { it.isNotEmpty() },
                    birthDate = row.birthDate?.trim()?.takeIf { it.isNotEmpty() },
                    avatarUrl = row.avatarUrl?.trim()?.takeIf { it.isNotEmpty() },
                    contact = row.contact?.trim()?.takeIf { it.isNotEmpty() },
                    coverageName = row.coverageName?.trim()?.takeIf { it.isNotEmpty() },
                )
            }
            return PatientSearchPage(
                items = items,
                nextCursor = nextCursor,
                hasMore = hasMore,
            )
        } catch (ce: CancellationException) {
            throw ce
        } catch (rpcErr: Throwable) {
            if (!isMissingPatientSearchRpc(rpcErr)) {
                throw rpcErr
            }
            return fetchSelectorPageViaWebApi(
                query = query,
                cursor = cursor,
                limit = safeLimit,
                targetPatientId = targetPatientId,
            )
        }
    }

    private fun isMissingPatientSearchRpc(error: Throwable): Boolean {
        val msg = error.message?.lowercase().orEmpty()
        return msg.contains("pgrst202") ||
            msg.contains("42883") ||
            msg.contains("search_doctor_eligible_patients")
    }

    private suspend fun fetchSelectorPageViaWebApi(
        query: String,
        cursor: String?,
        limit: Int,
        targetPatientId: String?,
    ): PatientSearchPage = withContext(Dispatchers.IO) {
        val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
            ?: throw PatientSelectorException(
                kind = PatientSelectorErrorKind.UNAUTHORIZED,
                message = "Sesión autenticada requerida",
            )
        val baseUrl = (BuildConfig.WEB_API_URL.trimEnd('/') + "/api/doctors/patients")
            .toHttpUrlOrNull()
            ?: throw PatientSelectorException(
                kind = PatientSelectorErrorKind.SERVER,
                message = "Configuración de servicio inválida",
            )
        val urlBuilder = baseUrl.newBuilder()
            .addQueryParameter("mode", "selector")
            .addQueryParameter("limit", limit.toString())
        query.trim().takeIf { it.isNotEmpty() }?.let { urlBuilder.addQueryParameter("q", it) }
        cursor?.trim()?.takeIf { it.isNotEmpty() }?.let { urlBuilder.addQueryParameter("cursor", it) }
        targetPatientId?.trim()?.takeIf { it.isNotEmpty() }?.let { urlBuilder.addQueryParameter("patientId", it) }

        val req = Request.Builder()
            .url(urlBuilder.build())
            .header("Authorization", "Bearer $accessToken")
            .header("Accept", "application/json")
            .get()
            .build()

        val (statusCode, rawBody) = executeCancellableHttpCall(req)
        if (statusCode == 401 || statusCode == 403) {
            throw PatientSelectorException(
                kind = PatientSelectorErrorKind.UNAUTHORIZED,
                message = "Sin autorización clínica para consultar pacientes",
            )
        }
        if (statusCode !in 200..299) {
            throw PatientSelectorException(
                kind = PatientSelectorErrorKind.SERVER,
                message = "No se pudo consultar el directorio de pacientes (HTTP $statusCode)",
            )
        }

        val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
            ?: throw PatientSelectorException(
                kind = PatientSelectorErrorKind.SERVER,
                message = "Respuesta inválida del servicio de pacientes",
            )

        when (val dataEl = root["data"]) {
            is JsonObject -> {
                val itemsArr = dataEl["items"] as? JsonArray ?: JsonArray(emptyList())
                val items = itemsArr.mapNotNull { el ->
                    val obj = el as? JsonObject ?: return@mapNotNull null
                    val pid = obj["patientId"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                        ?: return@mapNotNull null
                    val name = obj["fullName"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                        ?: "Paciente #${pid.take(6)}"
                    PrescriptionPatientItem(
                        patientId = pid,
                        fullName = name,
                        dni = obj["dni"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                        birthDate = obj["birthDate"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                        avatarUrl = obj["avatarUrl"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                        contact = obj["contact"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                        coverageName = obj["coverageName"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                    )
                }
                val nextCursor = dataEl["nextCursor"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                val hasMore = dataEl["hasMore"]?.jsonPrimitive?.contentOrNull == "true" && nextCursor != null
                PatientSearchPage(items = items, nextCursor = nextCursor, hasMore = hasMore)
            }
            is JsonArray -> {
                // Rolling-deployment compatibility if Web API returns legacy array shape.
                val mapped = dataEl.mapNotNull { el ->
                    val obj = el as? JsonObject ?: return@mapNotNull null
                    val pid = obj["id"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                        ?: return@mapNotNull null
                    val profileObj = obj["profile"] as? JsonObject
                    val first = profileObj?.get("firstName")?.jsonPrimitive?.contentOrNull
                        ?: profileObj?.get("first_name")?.jsonPrimitive?.contentOrNull
                    val last = profileObj?.get("lastName")?.jsonPrimitive?.contentOrNull
                        ?: profileObj?.get("last_name")?.jsonPrimitive?.contentOrNull
                    val fullName = listOfNotNull(first?.trim(), last?.trim())
                        .filter { it.isNotEmpty() }
                        .joinToString(" ")
                        .ifBlank { "Paciente #${pid.take(6)}" }
                    val contact = profileObj?.get("phone")?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                        ?: profileObj?.get("email")?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                    PrescriptionPatientItem(
                        patientId = pid,
                        fullName = fullName,
                        dni = obj["dni"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                            ?: obj["cpf"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                        birthDate = obj["birthDate"]?.jsonPrimitive?.contentOrNull
                            ?: obj["birth_date"]?.jsonPrimitive?.contentOrNull,
                        avatarUrl = profileObj?.get("avatarUrl")?.jsonPrimitive?.contentOrNull
                            ?: profileObj?.get("avatar_url")?.jsonPrimitive?.contentOrNull,
                        contact = contact,
                    )
                }.filter { targetPatientId == null || it.patientId.equals(targetPatientId, ignoreCase = true) }
                PatientSearchNormalizer.paginateInMemory(
                    source = mapped,
                    query = query,
                    cursor = cursor,
                    limit = limit,
                )
            }
            else -> PatientSearchPage(items = emptyList(), nextCursor = null, hasMore = false)
        }
    }

    private suspend fun executeCancellableHttpCall(request: Request): Pair<Int, String> =
        suspendCancellableCoroutine { cont ->
            val call = eventualHttpClient.newCall(request)
            cont.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    if (cont.isCancelled) return
                    cont.resumeWithException(e)
                }

                override fun onResponse(call: Call, response: Response) {
                    response.use { resp ->
                        val bodyText = runCatching { resp.body?.string().orEmpty() }.getOrDefault("")
                        if (!cont.isCancelled) {
                            cont.resume(resp.code to bodyText)
                        }
                    }
                }
            })
        }

    private fun wrapSelectorException(error: Throwable): PatientSelectorException {
        if (error is PatientSelectorException) return error
        var cur: Throwable? = error
        while (cur != null) {
            if (cur is IOException) {
                return PatientSelectorException(
                    kind = PatientSelectorErrorKind.OFFLINE,
                    message = "Sin conexión a internet para consultar pacientes",
                    cause = error,
                )
            }
            val msg = cur.message?.lowercase().orEmpty()
            if (msg.contains("401") || msg.contains("403") || msg.contains("forbidden") || msg.contains("unauthorized")) {
                return PatientSelectorException(
                    kind = PatientSelectorErrorKind.UNAUTHORIZED,
                    message = "Sin autorización clínica para consultar pacientes",
                    cause = error,
                )
            }
            cur = cur.cause
        }
        return PatientSelectorException(
            kind = PatientSelectorErrorKind.SERVER,
            message = "No se pudo consultar el directorio de pacientes",
            cause = error,
        )
    }

    private val eventualHttpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .build()
    }

    private val issuanceHttpClient by lazy {
        eventualHttpClient.newBuilder()
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .build()
    }

    override suspend fun lookupEventualPatientRenaper(
        dni: String,
        gender: String,
    ): Result<EventualPatientRenaperPreview> = withContext(Dispatchers.IO) {
        runCatching {
            val userId = checkNotNull(securePreferences.getString(SecurePreferences.KEY_USER_ID))
            supabaseClient.requireClinicalDoctor(userId)
            val cleanDni = dni.filter(Char::isDigit)
            require(cleanDni.length in 7..8) {
                "Ingrese un DNI argentino válido (7 u 8 dígitos)"
            }
            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException("Sesión autenticada requerida")
            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val url = "$baseUrl/api/doctors/patients/eventual/renaper-lookup"
            val payload = buildJsonObject {
                put("dni", cleanDni)
                put("gender", gender)
            }.toString()

            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            eventualHttpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (resp.code == 429) {
                    return@runCatching EventualPatientRenaperPreview(
                        matched = false,
                        fallbackToManual = true,
                        identityStatus = "unverified",
                        reason = "rate_limited",
                    )
                }
                if (resp.code == 401 || resp.code == 403) {
                    throw parseEventualPatientApiError(rawBody = raw, isBrazilDocument = false)
                }
                if (!resp.isSuccessful) {
                    return@runCatching EventualPatientRenaperPreview(
                        matched = false,
                        fallbackToManual = true,
                        identityStatus = "unverified",
                        reason = "service_unavailable",
                    )
                }
                parseEventualRenaperPreviewResponse(rawBody = raw, fallbackDni = cleanDni)
            }
        }
    }

    override suspend fun registerOrLookupEventualPatient(
        documentNumber: String,
        gender: String,
        contact: String,
        fullNameFallback: String?,
    ): Result<PrescriptionPatientItem> = registerEventualPatientWithIdentity(
        documentNumber = documentNumber,
        gender = gender,
        contact = contact,
        fullNameFallback = fullNameFallback,
    )

    override suspend fun registerEventualPatientWithIdentity(
        documentNumber: String,
        gender: String,
        contact: String,
        fullNameFallback: String?,
        birthDate: String?,
        addressOptional: String?,
        manualFallback: Boolean,
    ): Result<PrescriptionPatientItem> = withContext(Dispatchers.IO) {
        runCatching {
            val userId = checkNotNull(securePreferences.getString(SecurePreferences.KEY_USER_ID))
            supabaseClient.requireClinicalDoctor(userId)
            val cleanDoc = documentNumber.filter(Char::isDigit)
            require(cleanDoc.length in 7..11) {
                "Ingrese un DNI (7-8 dígitos) o CPF (11 dígitos) válido"
            }
            val cleanContact = contact.trim()
            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException("Sesión autenticada requerida")
            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val url = "$baseUrl/api/doctors/patients/eventual"
            val payload = buildJsonObject {
                put("documentNumber", cleanDoc)
                put("gender", gender)
                if (cleanContact.isNotBlank()) {
                    put("contact", cleanContact)
                }
                if (!fullNameFallback.isNullOrBlank()) {
                    put("fullName", fullNameFallback.trim())
                }
                if (!birthDate.isNullOrBlank()) {
                    put("birthDate", birthDate.trim())
                }
                if (!addressOptional.isNullOrBlank()) {
                    put("address", addressOptional.trim())
                }
                if (manualFallback) {
                    put("manualFallback", true)
                }
                put("consentAccepted", true)
                put("careCountryConfirmed", true)
            }.toString()

            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            eventualHttpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val root = runCatching { Json.parseToJsonElement(raw).jsonObject }.getOrNull()
                if (!resp.isSuccessful) {
                    throw parseEventualPatientApiError(
                        rawBody = raw,
                        isBrazilDocument = cleanDoc.length == 11,
                    )
                }
                val data = root?.get("data")?.jsonObject
                    ?: throw IllegalStateException("Respuesta inválida del servidor")
                val patientId = data["patientId"]?.jsonPrimitive?.contentOrNull
                    ?: throw IllegalStateException("Falta patientId en la respuesta")
                val docPrefix = if (cleanDoc.length == 11) "CPF" else "DNI"
                val resolvedName = data["fullName"]?.jsonPrimitive?.contentOrNull
                    ?.takeIf { it.isNotBlank() }
                    ?: fullNameFallback?.trim()?.takeIf { it.isNotBlank() }
                    ?: "Paciente $docPrefix $cleanDoc"
                PrescriptionPatientItem(
                    patientId = patientId,
                    fullName = resolvedName,
                    dni = data["dni"]?.jsonPrimitive?.contentOrNull ?: cleanDoc,
                    birthDate = data["birthDate"]?.jsonPrimitive?.contentOrNull ?: birthDate?.trim(),
                    avatarUrl = null,
                    contact = data["contact"]?.jsonPrimitive?.contentOrNull ?: cleanContact.takeIf { it.isNotBlank() },
                    coverageName = data["coverageName"]?.jsonPrimitive?.contentOrNull,
                    identityStatus = data["identityStatus"]?.jsonPrimitive?.contentOrNull,
                    maskedAddress = data["maskedAddress"]?.jsonPrimitive?.contentOrNull,
                )
            }
        }
    }

    override suspend fun completeMissingIdentity(
        target: String,
        patientId: String?,
        fields: Map<String, String>,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            require(target == "patient" || target == "doctor") { "Destino de perfil inválido" }
            require(fields.isNotEmpty()) { "Completá el dato requerido antes de continuar" }
            if (target == "patient") {
                require(!patientId.isNullOrBlank()) { "Paciente requerido para guardar el dato" }
            }

            val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                ?: throw IllegalStateException("Sesión autenticada requerida")
            val baseUrl = BuildConfig.WEB_API_URL.trimEnd('/')
            val url = "$baseUrl/api/doctors/prescriptions/complete-identity"
            val payload = buildJsonObject {
                put("target", target)
                if (!patientId.isNullOrBlank()) {
                    put("patientId", patientId)
                }
                put(
                    "fields",
                    buildJsonObject {
                        fields.forEach { (key, value) -> put(key, value) }
                    },
                )
            }.toString()

            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $accessToken")
                .header("Origin", baseUrl)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            eventualHttpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val root = runCatching { Json.parseToJsonElement(raw).jsonObject }.getOrNull()
                    val errorObj = root?.get("error")
                    val message = (errorObj as? JsonObject)?.get("message")?.jsonPrimitive?.contentOrNull
                        ?: root?.get("message")?.jsonPrimitive?.contentOrNull
                        ?: "No se pudo guardar el dato en el perfil (HTTP ${resp.code})"
                    throw IllegalStateException(message)
                }
            }
        }
    }

    override suspend fun getDoctorEligibility(): Result<DoctorEligibility> = runCatching {
        val userId = checkNotNull(securePreferences.getString(SecurePreferences.KEY_USER_ID))
        val doctor = supabaseClient.readOwnDoctorProfile(userId)
        val access = com.autamedica.android.domain.model.DoctorAccess.resolve(userId, doctor)
        DoctorEligibility(
            isEligible = access.canIssue,
            access = access,
            doctorLicense = doctor.licenseNumber,
            countryCode = doctor.countryCode,
            validationStatus = doctor.verificationStatus,
            reasonResId = if (access.canIssue) null else R.string.doctor_eligibility_required_before_issue,
        )
    }.onFailure {
        if (it is kotlinx.coroutines.CancellationException) throw it
        SecureLog.warn("[Prescriptions] Professional eligibility unavailable")
    }

    /**
     * A pharmacy guest's name/DNI alone never grants access. The link must
     * already exist on the server before the doctor attempts a document.
     */
    private suspend fun requireDoctorPatientAccess(doctorId: String, patientId: String) {
        val linked = runCatching {
            supabaseClient.postgrest.from("doctor_patient")
                .select(Columns.list("patient_id")) {
                    filter { eq("doctor_id", doctorId); eq("patient_id", patientId) }
                    limit(1)
                }.decodeSingleOrNull<DoctorPatientLinkDto>() != null
        }.getOrDefault(false)
        val careTeam = runCatching {
            supabaseClient.postgrest.from("patient_care_team")
                .select(Columns.list("patient_id")) {
                    filter { eq("doctor_id", doctorId); eq("patient_id", patientId); eq("active", true) }
                    limit(1)
                }.decodeSingleOrNull<CareTeamPatientLinkDto>() != null
        }.getOrDefault(false)
        val appointment = runCatching {
            supabaseClient.postgrest.from("appointments")
                .select(Columns.list("patient_id")) {
                    filter { eq("doctor_id", doctorId); eq("patient_id", patientId) }
                    limit(1)
                }.decodeSingleOrNull<AppointmentPatientLinkDto>() != null
        }.getOrDefault(false)
        val verifiedDispatch = runCatching {
            supabaseClient.postgrest.from("pharmacy_dispatch_requests")
                .select(Columns.list("patient_id")) {
                    filter {
                        eq("assigned_doctor_id", doctorId)
                        eq("patient_id", patientId)
                        isIn("status", listOf("matched", "in_call", "transferring", "transferred", "completed"))
                    }
                    limit(1)
                }.decodeSingleOrNull<CareTeamPatientLinkDto>() != null
        }.getOrDefault(false)
        check(linked || careTeam || appointment || verifiedDispatch) {
            "No existe relación asistencial verificada con este paciente"
        }
    }

    private suspend fun resolvePatientMarket(): PatientCountryDto {
        val userId = requireNotNull(securePreferences.getString(SecurePreferences.KEY_USER_ID))
        return supabaseClient.postgrest.from("patients")
            .select(Columns.list("id", "care_country")) {
                filter {
                    eq("user_id", userId)
                    eq("active", true)
                }
            }.decodeSingle<PatientCountryDto>()
    }

    private suspend fun resolveDoctorId(): String {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
            ?: throw IllegalStateException("No authenticated user ID found")

        return supabaseClient.postgrest
            .from("doctors")
            .select(Columns.list("id")) {
                filter { eq("user_id", userId) }
            }
            .decodeSingleOrNull<RecordIdDto>()
            ?.id
            ?: throw IllegalStateException("No doctor profile found for user $userId")
    }

    private suspend fun resolveDoctorsInfo(
        doctorIds: List<String>
    ): Pair<Map<String, String>, Map<String, String>> {
        if (doctorIds.isEmpty()) return emptyMap<String, String>() to emptyMap<String, String>()

        val doctors = try {
            supabaseClient.postgrest
                .from("doctors")
                .select(Columns.list("id", "user_id", "license_number")) {
                    filter { isIn("id", doctorIds) }
                }
                .decodeList<DoctorRecordDto>()
        } catch (e: Exception) {
            SecureLog.error("[Prescriptions] Failed loading doctors info", e)
            emptyList()
        }

        val userIds = doctors.mapNotNull { it.userId }.distinct()
        val profiles = if (userIds.isNotEmpty()) {
            try {
                supabaseClient.postgrest
                    .from("profiles")
                    .select(Columns.list("user_id", "first_name", "last_name")) {
                        filter { isIn("user_id", userIds) }
                    }
                    .decodeList<DoctorProfileDto>()
            } catch (e: Exception) {
                SecureLog.error("[Prescriptions] Failed loading doctor profiles", e)
                emptyList()
            }
        } else {
            emptyList()
        }

        val profileByUser = profiles.associateBy { it.userId }
        val nameMap = mutableMapOf<String, String>()
        val licenseMap = mutableMapOf<String, String>()

        for (doc in doctors) {
            val prof = doc.userId?.let { profileByUser[it] }
            val fullName = if (prof != null) {
                val names = listOfNotNull(prof.firstName?.trim(), prof.lastName?.trim())
                    .filter { it.isNotEmpty() }
                    .joinToString(" ")
                if (names.isNotEmpty()) "Dr. $names" else "Dr. Médico Tratante"
            } else {
                "Dr. Médico Tratante"
            }
            nameMap[doc.id] = fullName
            doc.licenseNumber?.takeIf { it.isNotBlank() }?.let {
                licenseMap[doc.id] = it
            }
        }

        return nameMap to licenseMap
    }

    private suspend fun resolvePatientsInfo(
        patientIds: List<String>,
    ): Pair<Map<String, String>, Map<String, String>> =
        DoctorDocumentPatientResolver.resolvePatientsInfo(
            supabaseClient = supabaseClient,
            patientIds = patientIds,
            logTag = "Prescriptions",
        )

    private fun parseClinicalData(element: JsonElement?): ParsedClinicalData {
        if (element == null) {
            return ParsedClinicalData(medicationName = "Prescripción Médica")
        }

        val obj = element as? JsonObject ?: return ParsedClinicalData(medicationName = "Prescripción Médica")

        val directName = obj["medication_name"]?.jsonPrimitive?.contentOrNull
            ?: obj["medicationName"]?.jsonPrimitive?.contentOrNull
            ?: obj["drug_name"]?.jsonPrimitive?.contentOrNull
            ?: obj["name"]?.jsonPrimitive?.contentOrNull
        val directDosage = obj["dosage"]?.jsonPrimitive?.contentOrNull ?: ""
        val directFrequency = obj["frequency"]?.jsonPrimitive?.contentOrNull ?: ""
        val directDuration = obj["duration"]?.jsonPrimitive?.contentOrNull ?: ""
        val directInstructions = obj["instructions"]?.jsonPrimitive?.contentOrNull
            ?: obj["directions"]?.jsonPrimitive?.contentOrNull ?: ""
        val directDiagnosis = obj["diagnosis"]?.jsonPrimitive?.contentOrNull
        val directNotes = obj["notes"]?.jsonPrimitive?.contentOrNull
        val directPrescribedDate = obj["prescribed_date"]?.jsonPrimitive?.contentOrNull
            ?: obj["start_date"]?.jsonPrimitive?.contentOrNull

        // Parse items array if present
        val parsedItems = mutableListOf<PrescriptionItem>()
        val itemsArray = obj["items"] as? JsonArray
        if (itemsArray != null) {
            for (itemElem in itemsArray) {
                val itemObj = itemElem as? JsonObject ?: continue
                val medName = itemObj["name"]?.jsonPrimitive?.contentOrNull
                    ?: itemObj["generic_name"]?.jsonPrimitive?.contentOrNull
                    ?: itemObj["trade_name"]?.jsonPrimitive?.contentOrNull
                    ?: ""
                val generic = itemObj["generic_name"]?.jsonPrimitive?.contentOrNull ?: ""
                val dosage = itemObj["dosage"]?.jsonPrimitive?.contentOrNull ?: ""
                val freq = itemObj["frequency"]?.jsonPrimitive?.contentOrNull ?: ""
                val dur = itemObj["duration"]?.jsonPrimitive?.contentOrNull ?: ""
                val instr = itemObj["instructions"]?.jsonPrimitive?.contentOrNull ?: ""
                val vademecumId = itemObj["vademecum_drug_id"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                val qty = itemObj["quantity"]?.jsonPrimitive?.intOrNull?.coerceIn(1, 99) ?: 1
                val commercial = itemObj["commercial_name"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val presentation = itemObj["presentation"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val laboratory = itemObj["laboratory"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val farmalinkCodProducto = itemObj["farmalink_cod_producto"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val catalogCountry = itemObj["catalog_country"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val catalogItemId = itemObj["catalog_item_id"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                val catalogVersion = itemObj["catalog_version"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
                if (medName.isNotBlank()) {
                    parsedItems.add(
                        PrescriptionItem(
                            medicationName = medName.trim(),
                            genericName = generic.trim(),
                            dosage = dosage.trim(),
                            frequency = freq.trim(),
                            duration = dur.trim(),
                            instructions = instr.trim(),
                            vademecumDrugId = vademecumId,
                            quantity = qty,
                            commercialName = commercial,
                            presentation = presentation,
                            laboratory = laboratory,
                            farmalinkCodProducto = farmalinkCodProducto,
                            catalogCountry = catalogCountry,
                            catalogItemId = catalogItemId,
                            catalogVersion = catalogVersion,
                        )
                    )
                }
            }
        }

        if (parsedItems.isNotEmpty()) {
            val first = parsedItems.first()
            return ParsedClinicalData(
                medicationName = first.medicationName,
                dosage = first.dosage,
                frequency = first.frequency,
                duration = first.duration.ifBlank { directDuration },
                instructions = first.instructions.ifBlank { directInstructions },
                diagnosis = directDiagnosis?.trim()?.takeIf { it.isNotEmpty() },
                notes = directNotes?.trim()?.takeIf { it.isNotEmpty() },
                prescribedDate = directPrescribedDate?.trim()?.takeIf { it.isNotEmpty() },
                items = parsedItems,
            )
        }

        if (!directName.isNullOrBlank()) {
            val fallbackItem = PrescriptionItem(
                medicationName = directName.trim(),
                dosage = directDosage.trim(),
                frequency = directFrequency.trim(),
                duration = directDuration.trim(),
                instructions = directInstructions.trim(),
            )
            return ParsedClinicalData(
                medicationName = directName.trim(),
                dosage = directDosage.trim(),
                frequency = directFrequency.trim(),
                duration = directDuration.trim(),
                instructions = directInstructions.trim(),
                diagnosis = directDiagnosis?.trim()?.takeIf { it.isNotEmpty() },
                notes = directNotes?.trim()?.takeIf { it.isNotEmpty() },
                prescribedDate = directPrescribedDate?.trim()?.takeIf { it.isNotEmpty() },
                items = listOf(fallbackItem),
            )
        }

        // Medications array fallback
        val medicationsArray = obj["medications"] as? JsonArray
        val firstMed = medicationsArray?.firstOrNull() as? JsonObject
        if (firstMed != null) {
            val name = firstMed["name"]?.jsonPrimitive?.contentOrNull
                ?: firstMed["medication_name"]?.jsonPrimitive?.contentOrNull
            val dosage = firstMed["dosage"]?.jsonPrimitive?.contentOrNull ?: ""
            val frequency = firstMed["frequency"]?.jsonPrimitive?.contentOrNull ?: ""
            val duration = firstMed["duration"]?.jsonPrimitive?.contentOrNull ?: directDuration
            val instructions = firstMed["instructions"]?.jsonPrimitive?.contentOrNull ?: ""
            if (!name.isNullOrBlank()) {
                val medItem = PrescriptionItem(
                    medicationName = name.trim(),
                    dosage = dosage.trim(),
                    frequency = frequency.trim(),
                    duration = duration.trim(),
                    instructions = instructions.trim(),
                )
                return ParsedClinicalData(
                    medicationName = name.trim(),
                    dosage = dosage.trim(),
                    frequency = frequency.trim(),
                    duration = duration.trim(),
                    instructions = instructions.trim(),
                    diagnosis = directDiagnosis?.trim()?.takeIf { it.isNotEmpty() },
                    notes = directNotes?.trim()?.takeIf { it.isNotEmpty() },
                    prescribedDate = directPrescribedDate?.trim()?.takeIf { it.isNotEmpty() },
                    items = listOf(medItem),
                )
            }
        }

        return ParsedClinicalData(
            medicationName = "Prescripción Médica",
            dosage = directDosage,
            frequency = directFrequency,
            duration = directDuration,
            instructions = directInstructions,
            diagnosis = directDiagnosis?.trim()?.takeIf { it.isNotEmpty() },
            notes = directNotes?.trim()?.takeIf { it.isNotEmpty() },
            prescribedDate = directPrescribedDate?.trim()?.takeIf { it.isNotEmpty() },
        )
    }

    private data class ParsedClinicalData(
        val medicationName: String,
        val dosage: String = "",
        val frequency: String = "",
        val duration: String = "",
        val instructions: String = "",
        val diagnosis: String? = null,
        val notes: String? = null,
        val prescribedDate: String? = null,
        val items: List<PrescriptionItem> = emptyList(),
    )

    @Serializable
    private data class RecordIdDto(val id: String)

    @Serializable
    private data class MemedPrescriptionRowDto(
        val id: String,
        @SerialName("doctor_id") val doctorId: String,
        @SerialName("patient_id") val patientId: String,
        @SerialName("memed_id") val memedId: String,
        val status: String = "verified_at_provider",
        @SerialName("provider_data") val providerData: JsonElement? = null,
        @SerialName("digital_link_data") val digitalLinkData: JsonElement? = null,
        @SerialName("created_at") val createdAt: String,
    )

    private fun JsonObject.memedString(vararg keys: String): String? =
        keys.firstNotNullOfOrNull { key -> (this[key] as? JsonPrimitive)?.contentOrNull?.takeIf(String::isNotBlank) }

    @Serializable
    private data class PrescriptionRowDto(
        val id: String,
        val status: String = "activa",
        val cuir: String? = null,
        @SerialName("signed_pdf_url") val signedPdfUrl: String? = null,
        @SerialName("qr_code_content") val qrCodeContent: String? = null,
        @SerialName("clinical_data") val clinicalData: JsonElement? = null,
        @SerialName("doctor_id") val doctorId: String? = null,
        @SerialName("patient_id") val patientId: String? = null,
        @SerialName("created_at") val createdAt: String,
        @SerialName("country_code") val countryCode: String? = null,
        @SerialName("vendor_name") val vendorName: String? = null,
        @SerialName("signature_method") val signatureMethod: String? = null,
    )

    @Serializable
    private data class DoctorRecordDto(
        val id: String,
        @SerialName("user_id") val userId: String? = null,
        @SerialName("license_number") val licenseNumber: String? = null,
        @SerialName("license_type") val licenseType: String? = null,
        @SerialName("uf_brazil") val ufBrazil: String? = null,
        @SerialName("care_country") val careCountry: String? = null,
        val active: Boolean = false,
    )

    @Serializable
    private data class PatientCountryDto(
        val id: String,
        @SerialName("care_country") val countryCode: String? = null,
    )

    @Serializable
    private data class DoctorProfileDto(
        @SerialName("user_id") val userId: String,
        @SerialName("first_name") val firstName: String? = null,
        @SerialName("last_name") val lastName: String? = null,
        @SerialName("avatar_url") val avatarUrl: String? = null,
        val phone: String? = null,
        val email: String? = null,
    )

    @Serializable
    private data class DoctorPatientLinkDto(
        @SerialName("patient_id") val patientId: String,
    )

    @Serializable
    private data class AppointmentPatientLinkDto(
        @SerialName("patient_id") val patientId: String? = null,
    )

    @Serializable
    private data class CareTeamPatientLinkDto(
        @SerialName("patient_id") val patientId: String,
    )

    @Serializable
    private data class SelectorPatientRpcRowDto(
        @SerialName("patient_id") val patientId: String,
        @SerialName("full_name") val fullName: String? = null,
        val dni: String? = null,
        @SerialName("birth_date") val birthDate: String? = null,
        @SerialName("avatar_url") val avatarUrl: String? = null,
        val contact: String? = null,
        @SerialName("coverage_name") val coverageName: String? = null,
        @SerialName("sort_key") val sortKey: String? = null,
    )

    override suspend fun searchArPresentations(
        query: String,
        limit: Int,
    ): Result<List<ArPresentationOption>> {
        val clean = query.trim().take(80)
        if (clean.length < 2) return Result.success(emptyList())
        return try {
            val items = withContext(Dispatchers.IO) {
                val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                    ?: throw IllegalStateException("Sesión autenticada requerida")
                val baseUrl = (BuildConfig.WEB_API_URL.trimEnd('/') + "/api/doctors/prescriptions/ar-presentations")
                    .toHttpUrlOrNull()
                    ?: throw IllegalStateException("Configuración de servicio inválida")
                val url = baseUrl.newBuilder()
                    .addQueryParameter("q", clean)
                    .addQueryParameter("limit", limit.coerceIn(1, 25).toString())
                    .build()
                val req = Request.Builder()
                    .url(url)
                    .header("Authorization", "Bearer $accessToken")
                    .header("Accept", "application/json")
                    .get()
                    .build()
                val (statusCode, rawBody) = executeCancellableHttpCall(req)
                if (statusCode !in 200..299) {
                    throw IllegalStateException("No se pudieron consultar presentaciones AR (HTTP $statusCode)")
                }
                parseArPresentationsResponse(rawBody)
            }
            Result.success(items)
        } catch (ce: CancellationException) {
            throw ce
        } catch (err: Throwable) {
            SecureLog.warn("[Prescriptions] AR presentations search failed: ${err.message}")
            Result.failure(err)
        }
    }

    override suspend fun searchVademecumIngredients(
        query: String,
        limit: Int,
    ): Result<List<VademecumIngredientSuggestion>> = runCatching {
        val clean = query.trim()
        if (clean.length < 2) return@runCatching emptyList()
        val params = buildJsonObject {
            put("search_query", clean)
            put("max_results", limit.coerceIn(1, 50))
            put("p_include_unapproved", false)
        }
        val rows = supabaseClient.postgrest
            .rpc("search_vademecum_ingredients", params)
            .decodeList<JsonObject>()
        rows.mapNotNull { obj ->
            val id = obj.str("id") ?: return@mapNotNull null
            val innEs = obj.str("inn_es") ?: return@mapNotNull null
            VademecumIngredientSuggestion(
                id = id,
                innEs = innEs,
                innEn = obj.str("inn_en").orEmpty(),
                dcbPt = obj.str("dcb_pt"),
                familyId = obj.str("family_id"),
                category = obj.str("category").orEmpty(),
                monographStatus = obj.str("monograph_status") ?: "validated_monograph",
                guardiaAdultDosing = obj.str("guardia_adult_dosing"),
                renalAdjustmentSummary = obj.str("renal_adjustment_summary").orEmpty(),
                hepaticAdjustmentSummary = obj.str("hepatic_adjustment_summary").orEmpty(),
                pregnancyLactationSummary = obj.str("pregnancy_lactation_summary").orEmpty(),
            )
        }
    }.onFailure {
        SecureLog.warn("[Vademecum] Search ingredients failed: ${it.message}")
    }

    override suspend fun getPatientActiveTreatmentContext(
        patientId: String,
    ): Result<PatientActiveTreatmentContext> = runCatching {
        require(patientId.isNotBlank()) { "patientId requerido" }
        val params = buildJsonObject {
            put("p_patient_id", patientId.trim())
        }
        val payload = supabaseClient.postgrest
            .rpc("get_patient_active_treatment_context", params)
            .decodeAs<JsonObject>()
        parseTreatmentContextPayload(patientId.trim(), payload)
    }.onFailure {
        SecureLog.warn("[Vademecum] Failed loading patient active treatment context: ${it.message}")
    }

    override suspend fun evaluateTreatmentGuardia(
        request: RegimenEvaluationRequest,
    ): Result<RegimenEvaluationResult> = runCatching {
        val params = buildJsonObject {
            put("p_candidate_drugs", buildRegimenDrugJsonArray(request.candidateDrugs))
            put("p_comedication_drugs", buildRegimenDrugJsonArray(request.comedicationDrugs))
            put("p_patient_context", buildPatientContextJsonObject(request.patientContext))
            put("p_include_unapproved", false)
        }
        val payload = supabaseClient.postgrest
            .rpc("evaluate_treatment_guardia", params)
            .decodeAs<JsonObject>()
        parseRegimenEvaluationPayload(payload, request)
    }.onFailure {
        SecureLog.warn("[Vademecum] evaluate_treatment_guardia RPC failed: ${it.message}")
    }

    override suspend fun logVademecumRegimenEvaluation(
        patientId: String,
        request: RegimenEvaluationRequest,
        evaluation: RegimenEvaluationResult,
        overrideReason: String?,
        prescriptionId: String?,
    ): Result<String?> = runCatching {
        if (patientId.isBlank()) return@runCatching null
        val params = buildJsonObject {
            put("p_patient_id", patientId.trim())
            put("p_overall_decision", evaluation.overallDecision.name.lowercase())
            put("p_candidate_drugs", buildRegimenDrugJsonArray(request.candidateDrugs))
            put("p_comedication_drugs", buildRegimenDrugJsonArray(request.comedicationDrugs))
            put("p_patient_context", buildPatientContextJsonObject(request.patientContext))
            put("p_evaluation_snapshot", buildJsonObject {
                put("overall_decision", evaluation.overallDecision.name.lowercase())
                put("published_only", evaluation.publishedOnly)
                put("interactions_count", evaluation.interactions.size)
                put("duplications_count", evaluation.duplicationAlerts.size)
                put("context_alerts_count", evaluation.patientContextAlerts.size)
                put("unresolved_count", evaluation.unresolvedItems.size)
            })
            overrideReason?.trim()?.takeIf { it.isNotEmpty() }?.let { put("p_override_reason", it) }
            prescriptionId?.trim()?.takeIf { it.isNotEmpty() }?.let { put("p_prescription_id", it) }
        }
        supabaseClient.postgrest
            .rpc("log_vademecum_regimen_evaluation", params)
            .decodeAs<JsonPrimitive>()
            .contentOrNull
    }.onFailure {
        SecureLog.warn("[Vademecum] Audit log RPC failed: ${it.message}")
    }

    private fun buildRegimenDrugJsonArray(items: List<RegimenDrugInput>): JsonArray = buildJsonArray {
        for (item in items) {
            if (item.rawName.isBlank() && item.drugId.isNullOrBlank()) continue
            add(buildJsonObject {
                item.drugId?.takeIf { it.isNotBlank() }?.let { put("drug_id", it) }
                if (item.rawName.isNotBlank()) put("raw_name", item.rawName.trim())
                item.dosage?.takeIf { it.isNotBlank() }?.let { put("dosage", it.trim()) }
                put("source", item.source)
            })
        }
    }

    private fun buildPatientContextJsonObject(ctx: com.autamedica.android.domain.model.GuardiaPatientContextInput): JsonObject =
        buildJsonObject {
            ctx.ageYears?.let { put("age_years", it) }
            ctx.weightKg?.let { put("weight_kg", it) }
            ctx.egfrMlMin?.let { put("egfr_ml_min", it) }
            ctx.crclMlMin?.let { put("crcl_ml_min", it) }
            ctx.hepaticChildPugh?.takeIf { it.isNotBlank() }?.let { put("hepatic_child_pugh", it) }
            put("is_pregnant", ctx.isPregnant)
            ctx.gestationalWeeks?.let { put("gestational_weeks", it) }
            put("is_lactating", ctx.isLactating)
            put("allergy_classes", buildJsonArray { ctx.allergyClasses.forEach { add(it) } })
            put("cie10_codes", buildJsonArray { ctx.cie10Codes.forEach { add(it) } })
            put("clinical_flags", buildJsonArray { ctx.clinicalFlags.forEach { add(it) } })
            put("condition_keys", buildJsonArray { ctx.conditionKeys.forEach { add(it) } })
        }

    private fun parseTreatmentContextPayload(
        patientId: String,
        obj: JsonObject,
    ): PatientActiveTreatmentContext {
        val prescriptions = obj["active_prescriptions"] as? JsonArray
        // At the RPC limit we cannot establish that the entire baseline was returned.
        var historyComplete = obj.str("patient_id") == patientId && prescriptions != null && prescriptions.size < 25 &&
            listOf("allergies", "chronic_conditions").all { key ->
                (obj[key] as? JsonArray)?.all { it is JsonPrimitive && it.isString && it.content.isNotBlank() } == true
            }
        val activeRx = prescriptions.orEmpty().mapNotNull { elem ->
            val rxObj = elem as? JsonObject ?: return@mapNotNull null
            val rxId = rxObj.str("prescription_id") ?: return@mapNotNull null
            val items = rxObj["items"] as? JsonArray
            val parsedItems = items.orEmpty().mapNotNull parseItem@{ itemEl ->
                val iObj = itemEl as? JsonObject ?: return@parseItem null
                val medName = iObj.str("name") ?: iObj.str("medication_name") ?: iObj.str("generic_name") ?: ""
                if (medName.isBlank()) return@parseItem null
                ActiveBaselinePrescriptionItem(
                    medicationName = medName,
                    genericName = iObj.str("generic_name").orEmpty(),
                    dosage = iObj.str("dosage").orEmpty(),
                    vademecumDrugId = iObj.str("vademecum_drug_id"),
                )
            }
            if (items == null || items.size != parsedItems.size) historyComplete = false
            val baselineItems = parsedItems.ifEmpty {
                val primary = rxObj.str("primary_medication_name").orEmpty()
                if (primary.isNotBlank()) {
                    listOf(
                        ActiveBaselinePrescriptionItem(
                            medicationName = primary,
                            dosage = rxObj.str("primary_dosage").orEmpty(),
                        )
                    )
                } else {
                    emptyList()
                }
            }
            ActiveBaselinePrescription(
                prescriptionId = rxId,
                status = rxObj.str("status").orEmpty(),
                createdAt = rxObj.str("created_at").orEmpty(),
                diagnosis = rxObj.str("diagnosis"),
                items = baselineItems,
            )
        }
        return PatientActiveTreatmentContext(
            patientId = obj.str("patient_id") ?: patientId,
            historyComplete = historyComplete && prescriptions?.size == activeRx.size &&
                activeRx.all { it.items.isNotEmpty() },
            ageYears = obj.intVal("age_years"),
            gender = obj.str("gender"),
            allergies = obj.strList("allergies"),
            chronicConditions = obj.strList("chronic_conditions"),
            anamnesisMedicationsText = obj.str("anamnesis_medications_text"),
            activePrescriptions = activeRx,
        )
    }

    private fun parseRegimenEvaluationPayload(
        obj: JsonObject,
        request: RegimenEvaluationRequest,
    ): RegimenEvaluationResult {
        val summary = obj["summary"] as? JsonObject
        val unresolved = (obj["unresolved_items"] as? JsonArray).orEmpty().mapNotNull { el ->
            val u = el as? JsonObject ?: return@mapNotNull null
            GuardiaUnresolvedItem(
                regimenRole = u.str("regimen_role") ?: "candidate",
                rawName = u.str("raw_name") ?: "",
                reason = u.str("reason") ?: "not_in_vademecum",
            )
        }
        val interactions = (obj["interactions"] as? JsonArray).orEmpty().mapNotNull { el ->
            val i = el as? JsonObject ?: return@mapNotNull null
            GuardiaInteractionAlert(
                interactionId = i.str("interaction_id") ?: return@mapNotNull null,
                scope = i.str("interaction_scope") ?: "candidate_vs_comedication",
                leftDrugId = i.str("left_drug_id").orEmpty(),
                leftInnEs = i.str("left_inn_es").orEmpty(),
                leftRole = i.str("left_role").orEmpty(),
                rightDrugId = i.str("right_drug_id").orEmpty(),
                rightInnEs = i.str("right_inn_es").orEmpty(),
                rightRole = i.str("right_role").orEmpty(),
                interactionType = i.str("interaction_type").orEmpty(),
                severityTier = i.str("severity_tier") ?: "moderate_monitor",
                clinicalConsequence = i.str("clinical_consequence").orEmpty(),
                onsetWindow = i.str("onset_window").orEmpty(),
                actionNow = i.str("action_now").orEmpty(),
                monitoringRequired = i.str("monitoring_required").orEmpty(),
                mechanism = i.str("mechanism").orEmpty(),
                aucrOrMagnitude = i.str("aucr_or_magnitude"),
                sourceChapterId = i.str("source_chapter_id").orEmpty(),
                sourcePages = i.str("source_pages").orEmpty(),
            )
        }
        val duplications = (obj["duplication_alerts"] as? JsonArray).orEmpty().mapNotNull { el ->
            val d = el as? JsonObject ?: return@mapNotNull null
            GuardiaDuplicationAlert(
                duplicationType = d.str("duplication_type").orEmpty(),
                severityTier = d.str("severity_tier") ?: "major_action_required",
                sharedCode = d.str("shared_code").orEmpty(),
                sharedLabel = d.str("shared_label").orEmpty(),
                drugAInnEs = d.str("drug_a_inn_es"),
                drugBInnEs = d.str("drug_b_inn_es"),
                clinicalMessage = d.str("clinical_message").orEmpty(),
            )
        }
        val contextAlerts = (obj["patient_context_alerts"] as? JsonArray).orEmpty().mapNotNull { el ->
            val c = el as? JsonObject ?: return@mapNotNull null
            GuardiaContextAlert(
                ruleId = c.str("rule_id") ?: return@mapNotNull null,
                regimenRole = c.str("regimen_role") ?: "candidate",
                targetDrugId = c.str("target_drug_id").orEmpty(),
                targetInnEs = c.str("target_inn_es").orEmpty(),
                contextDomain = c.str("context_domain").orEmpty(),
                conditionKey = c.str("condition_key").orEmpty(),
                conditionLabelEs = c.str("condition_label_es").orEmpty(),
                thresholdSpec = c.str("threshold_spec").orEmpty(),
                severityTier = c.str("severity_tier") ?: "moderate_monitor",
                clinicalConsequence = c.str("clinical_consequence").orEmpty(),
                doseAdjustmentRule = c.str("dose_adjustment_rule").orEmpty(),
                actionNow = c.str("action_now").orEmpty(),
                monitoringRequired = c.str("monitoring_required").orEmpty(),
                sourceChapterId = c.str("source_chapter_id").orEmpty(),
                sourcePages = c.str("source_pages").orEmpty(),
            )
        }
        val adrs = (obj["guardia_red_flag_adrs"] as? JsonArray).orEmpty().mapNotNull { el ->
            val a = el as? JsonObject ?: return@mapNotNull null
            GuardiaRedFlagAdr(
                adrId = a.str("adr_id") ?: return@mapNotNull null,
                regimenRole = a.str("regimen_role") ?: "candidate",
                targetDrugId = a.str("target_drug_id").orEmpty(),
                targetInnEs = a.str("target_inn_es").orEmpty(),
                organSystem = a.str("organ_system").orEmpty(),
                reactionNameEs = a.str("reaction_name_es").orEmpty(),
                guardiaAlertTier = a.str("guardia_alert_tier").orEmpty(),
                actionNow = a.str("action_now").orEmpty(),
            )
        }
        val alternatives = (obj["justified_alternatives"] as? JsonArray).orEmpty().mapNotNull { el ->
            val alt = el as? JsonObject ?: return@mapNotNull null
            val key = if ("trigger_code" in alt) "trigger_code" else "blocking_scenario_key"
            val trigger = (alt[key] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return@mapNotNull null
            if (trigger.isBlank() || ("blocking_scenario_key" in alt && alt["blocking_scenario_key"] != alt[key])) {
                return@mapNotNull null
            }
            GuardiaJustifiedAlternative(
                triggerCode = trigger,
                alternativeId = alt.str("alternative_id") ?: return@mapNotNull null,
                problematicDrugId = alt.str("problematic_drug_id").orEmpty(),
                problematicInnEs = alt.str("problematic_inn_es").orEmpty(),
                blockingScenarioEs = alt.str("blocking_scenario_es").orEmpty(),
                alternativeDrugId = alt.str("alternative_drug_id").orEmpty(),
                alternativeInnEs = alt.str("alternative_inn_es").orEmpty(),
                clinicalJustification = alt.str("clinical_justification").orEmpty(),
                metabolicOrSafetyAdvantage = alt.str("metabolic_or_safety_advantage").orEmpty(),
                crossReactivityStatus = alt.str("cross_reactivity_status").orEmpty(),
            )
        }
        return RegimenEvaluationResult(
            publishedOnly = (obj["published_only"] as? JsonPrimitive)?.booleanOrNull ?: false,
            pendingApprovalCount = obj.intVal("pending_approval_count") ?: 0,
            overallDecision = GuardiaDecisionTier.fromRpc(obj.str("overall_decision")),
            requiresOverrideReason = (obj["requires_override_reason"] as? JsonPrimitive)?.booleanOrNull ?: false,
            resolvedCount = summary?.intVal("resolved_count") ?: 0,
            unresolvedCount = summary?.intVal("unresolved_count") ?: unresolved.size,
            unresolvedItems = unresolved,
            interactions = interactions,
            duplicationAlerts = duplications,
            patientContextAlerts = contextAlerts,
            guardiaRedFlagAdrs = adrs,
            justifiedAlternatives = alternatives,
            coverageVerified = obj.confirmsRegimen(request) &&
                interactions.size == (obj["interactions"] as? JsonArray)?.size &&
                duplications.size == (obj["duplication_alerts"] as? JsonArray)?.size &&
                contextAlerts.size == (obj["patient_context_alerts"] as? JsonArray)?.size &&
                adrs.size == (obj["guardia_red_flag_adrs"] as? JsonArray)?.size,
        )
    }

    // The display parser tolerates older payloads. Authorizing a replacement requires
    // explicit coverage of every input slot, including the proposed drug and co-medications.
    private fun JsonObject.confirmsRegimen(request: RegimenEvaluationRequest): Boolean {
        val resolved = this["resolved_regimen"] as? JsonArray ?: return false
        val summary = this["summary"] as? JsonObject ?: return false
        if (this["published_only"] != JsonPrimitive(true) || this["pending_approval_count"] != JsonPrimitive(0) ||
            this["unresolved_items"] != JsonArray(emptyList()) || summary.intVal("unresolved_count") != 0 ||
            summary.intVal("resolved_count") != resolved.size ||
            resolved.size != request.candidateDrugs.size + request.comedicationDrugs.size ||
            (this["requires_override_reason"] != JsonPrimitive(true) && this["requires_override_reason"] != JsonPrimitive(false))
        ) return false
        for ((key, count) in listOf(
            "interactions" to "interactions_count",
            "duplication_alerts" to "duplications_count",
            "patient_context_alerts" to "context_alerts_count",
            "guardia_red_flag_adrs" to "red_flag_adrs_count",
        )) {
            val rows = this[key] as? JsonArray ?: return false
            val tier = if (key == "guardia_red_flag_adrs") "guardia_alert_tier" else "severity_tier"
            if (summary.intVal(count) != rows.size || rows.any { (it as? JsonObject)?.str(tier) == null }) return false
        }
        fun covered(items: List<RegimenDrugInput>, role: String) = items.withIndex().all { (index, item) ->
            resolved.any { element ->
                val row = element as? JsonObject ?: return@any false
                row.str("regimen_role") == role && row.intVal("slot_index") == index + 1 &&
                    row.str("publication_status") == "approved_published" &&
                    row.str("resolution_state") == "resolved_validated" &&
                    row.str("monograph_status") == "validated_monograph" &&
                    (if (item.drugId != null) row.str("drug_id") == item.drugId
                    else row.str("raw_name") == item.rawName.trim() && row.str("drug_id") != null)
            }
        }
        return covered(request.candidateDrugs, "candidate") && covered(request.comedicationDrugs, "comedication")
    }

    private fun JsonObject.str(key: String): String? =
        (this[key] as? JsonPrimitive)?.contentOrNull?.takeIf { it.isNotBlank() }

    private fun JsonObject.intVal(key: String): Int? =
        (this[key] as? JsonPrimitive)?.intOrNull

    private fun JsonObject.strList(key: String): List<String> =
        (this[key] as? JsonArray).orEmpty()
            .mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim() }
            .filter { it.isNotBlank() }

    companion object {
        private val UUID_REGEX = Regex(
            "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
            RegexOption.IGNORE_CASE,
        )
    }
}

internal fun parseEventualPatientApiError(
    rawBody: String,
    isBrazilDocument: Boolean,
): Throwable {
    val root = runCatching { Json.parseToJsonElement(rawBody).jsonObject }.getOrNull()
    val errObj = root?.get("error")
    val detailParts = buildList {
        when (errObj) {
            is JsonObject -> {
                errObj["message"]?.jsonPrimitive?.contentOrNull?.let(::add)
                errObj["code"]?.jsonPrimitive?.contentOrNull?.let(::add)
            }
            else -> errObj?.jsonPrimitive?.contentOrNull?.let(::add)
        }
        root?.get("message")?.jsonPrimitive?.contentOrNull?.let(::add)
    }
    val combined = detailParts.joinToString(" ").lowercase(java.util.Locale.ROOT)

    if (combined.contains("eventual_patient_name_invalid") || combined.contains("eventual_patient_name_required")) {
        return IllegalArgumentException("NEED_MANUAL_NAME")
    }
    if (combined.contains("eventual_patient_cpf_invalid")) {
        return IllegalArgumentException("O CPF informado não é válido")
    }
    if (combined.contains("eventual_patient_dni_invalid")) {
        return IllegalArgumentException("El DNI debe tener 7 u 8 dígitos numéricos")
    }
    if (combined.contains("eventual_patient_contact_invalid")) {
        return IllegalArgumentException(
            if (isBrazilDocument) {
                "Informe um número de WhatsApp ou e-mail válido"
            } else {
                "Ingrese un número de WhatsApp (ej: +54911...) o correo válido"
            },
        )
    }
    if (combined.contains("doctor_verification_pending")) {
        return IllegalStateException(
            if (isBrazilDocument) {
                "Seu registro profissional ainda está em validação. Aguarde a aprovação para vincular pacientes avulsos."
            } else {
                "Tu matrícula profesional está pendiente de validación. Aguardá la aprobación para vincular pacientes eventuales."
            },
        )
    }
    if (combined.contains("doctor_profile_required") || combined.contains("eventual_patient_doctor_country_invalid")) {
        return IllegalStateException(
            if (isBrazilDocument) {
                "Complete seu perfil médico e país de atuação antes de vincular pacientes."
            } else {
                "Completá tu perfil médico y país de atención antes de vincular pacientes."
            },
        )
    }
    return IllegalStateException(
        if (isBrazilDocument) {
            "Não foi possível vincular o paciente pelo CPF. Confira os dados e tente novamente."
        } else {
            "No se pudo vincular el paciente por DNI. Verificá los datos e intentá nuevamente."
        },
    )
}

private val FARMALINK_CODE_REGEX = Regex("""^\d{1,12}$""")
private val FARMALINK_ALL_ZERO_REGEX = Regex("""^0+$""")

internal fun buildPrescriptionItemJsonObject(item: PrescriptionItem): JsonObject {
    val isFarmalinkArItem = !item.farmalinkCodProducto.isNullOrBlank() ||
        item.catalogCountry.equals("AR", ignoreCase = true) ||
        item.catalogItemId?.startsWith("farmalink:", ignoreCase = true) == true
    val safeQuantity = item.quantity.coerceIn(1, 99)
    return buildJsonObject {
        put("name", item.medicationName)
        put("generic_name", item.genericName.ifBlank { item.medicationName })
        if (isFarmalinkArItem) {
            // For Farmalink AR items, only send commercial_name when the presentation has a brand
            // so server-side rowMatchesCatalogItem never fails on generic rows (marca = null).
            item.commercialName?.trim()?.takeIf { it.isNotEmpty() }?.let {
                put("commercial_name", it)
                put("trade_name", it)
            }
        } else {
            val commercial = item.commercialName?.trim()?.takeIf { it.isNotEmpty() } ?: item.medicationName
            put("commercial_name", commercial)
            put("trade_name", commercial)
        }
        put("quantity", safeQuantity)
        put("dosage", item.dosage)
        put("frequency", item.frequency)
        put("duration", item.duration)
        put("instructions", item.instructions)
        item.presentation?.trim()?.takeIf { it.isNotEmpty() }?.let { put("presentation", it) }
        item.laboratory?.trim()?.takeIf { it.isNotEmpty() }?.let { put("laboratory", it) }
        item.farmalinkCodProducto?.trim()?.takeIf { it.isNotEmpty() }?.let { put("farmalink_cod_producto", it) }
        item.catalogCountry?.trim()?.takeIf { it.isNotEmpty() }?.let { put("catalog_country", it) }
        item.catalogItemId?.trim()?.takeIf { it.isNotEmpty() }?.let { put("catalog_item_id", it) }
        item.catalogVersion?.trim()?.takeIf { it.isNotEmpty() }?.let { put("catalog_version", it) }
        item.vademecumDrugId?.takeIf { it.isNotBlank() }?.let {
            put("vademecum_drug_id", it)
        }
    }
}

internal fun parseArPresentationsResponse(rawBody: String): List<ArPresentationOption> {
    val root = runCatching { Json.parseToJsonElement(rawBody) as? JsonObject }.getOrNull()
        ?: return emptyList()
    val isSuccess = (root["success"] as? JsonPrimitive)?.booleanOrNull == true ||
        (root["success"] as? JsonPrimitive)?.contentOrNull == "true"
    if (!isSuccess) return emptyList()

    val dataObj = root["data"] as? JsonObject ?: return emptyList()
    val itemsArr = dataObj["items"] as? JsonArray ?: return emptyList()
    return itemsArr.mapNotNull { element ->
        val obj = element as? JsonObject ?: return@mapNotNull null
        val codProducto = (obj["codProducto"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: (obj["cod_producto"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: return@mapNotNull null
        if (!FARMALINK_CODE_REGEX.matches(codProducto) || FARMALINK_ALL_ZERO_REGEX.matches(codProducto)) {
            return@mapNotNull null
        }
        val principioActivo = (obj["principioActivo"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: (obj["principio_activo"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: return@mapNotNull null
        if (principioActivo.isEmpty()) return@mapNotNull null

        val presentacion = (obj["presentacion"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: return@mapNotNull null
        if (presentacion.isEmpty()) return@mapNotNull null

        val catalogVersion = (obj["catalogVersion"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: (obj["catalog_version"] as? JsonPrimitive)?.contentOrNull?.trim()
            ?: return@mapNotNull null
        if (catalogVersion.isEmpty()) return@mapNotNull null

        val marca = (obj["marca"] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
        val laboratorio = (obj["laboratorio"] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }

        // Only populate reference PVP when the endpoint explicitly exposes a valid positive number.
        val rawPvp = listOf("pvpReferencia", "pvp_referencia", "pvpReferenceArs", "pvpArs", "pvp_ars", "pvp")
            .firstNotNullOfOrNull { key ->
                (obj[key] as? JsonPrimitive)?.doubleOrNull
            }
            ?.takeIf { it.isFinite() && it > 0.0 }
        val pvpUpdatedAt = listOf("pvpUpdatedAt", "pvp_updated_at")
            .firstNotNullOfOrNull { key ->
                (obj[key] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            }

        ArPresentationOption(
            codProducto = codProducto,
            principioActivo = principioActivo,
            marca = marca,
            presentacion = presentacion,
            laboratorio = laboratorio,
            catalogVersion = catalogVersion,
            pvpReferenceArs = rawPvp,
            pvpUpdatedAt = pvpUpdatedAt,
        )
    }
}
