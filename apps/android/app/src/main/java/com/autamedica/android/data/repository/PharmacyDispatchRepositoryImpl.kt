package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.logging.HttpLoggingInterceptor
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.DEFAULT_DISPATCH_AVG_CONSULT_MINUTES
import com.autamedica.android.domain.model.DispatchClaimResult
import com.autamedica.android.domain.model.DoctorDutyStatus
import com.autamedica.android.domain.model.DoctorGuardApproval
import com.autamedica.android.domain.model.DoctorPresenceConfirmation
import com.autamedica.android.domain.model.parsePresenceInstantOrNull
import com.autamedica.android.domain.model.PatientDocumentKind
import com.autamedica.android.domain.model.PatientIdentityDocument
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PharmacyQueueStatus
import com.autamedica.android.domain.model.estimateQueueWaitMinutes
import com.autamedica.android.domain.model.shouldRecoverCompletedDispatchRequest
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.data.remote.awaitAuthenticatedUserIdOrNull
import com.autamedica.android.data.remote.currentAuthenticatedUserIdOrNull
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.DispatchCheckoutResult
import com.autamedica.android.domain.repository.PharmacyEncounterDocument
import com.autamedica.android.logging.SecureLog
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.RealtimeChannel
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PharmacyDispatchRepositoryImpl @Inject constructor(
    private val supabaseClient: SupabaseClient,
    private val authRepository: AuthRepository,
    @IoDispatcher private val ioDispatcher: CoroutineDispatcher,
    private val httpClient: OkHttpClient,
    private val json: Json,
    private val securePreferences: SecurePreferences? = null,
) : PharmacyDispatchRepository {

    private val scopeErrorHandler = CoroutineExceptionHandler { _, throwable ->
        SecureLog.warn("[PharmacyDispatch] Background coroutine error", throwable)
    }
    private val scope = CoroutineScope(SupervisorJob() + ioDispatcher + scopeErrorHandler)

    private val _searchingRequests = MutableStateFlow<List<PharmacyDispatchRequest>>(emptyList())
    private var searchingQueueJob: Job? = null

    // Never write short-lived guest JWTs to logs, analytics or persistent storage.
    private val guestAccessTokens = ConcurrentHashMap<String, String>()
    // Guest JWTs last two hours on the server. Refresh no later than one hour
    // to avoid an unnecessary recovery POST (and DB write) every 3s poll.
    private val guestTokenRefreshDeadline = ConcurrentHashMap<String, Long>()
    private val guestRoomIds = ConcurrentHashMap<String, String>()
    private fun rememberGuestToken(requestId: String, token: String, roomId: String) {
        guestAccessTokens[requestId] = token
        guestTokenRefreshDeadline[requestId] = System.currentTimeMillis() + 3_600_000L
        guestRoomIds[requestId] = roomId
    }
    // An opaque 256-bit RECOVERY secret (not the JWT) is Keystore-encrypted via
    // SecurePreferences. It restores the same guest request after process death.
    private val guestRecoveryKey = "pharmacy_guest_queue_recovery_v1"
    // For referral guests created while signed in, bind local recovery to
    // the same account. Never resurrect another person's queue after login.
    private val guestRecoveryOwnerKey = "pharmacy_guest_queue_recovery_owner_v1"

    private fun savedGuestRecovery(): Pair<String, String>? {
        val saved = securePreferences?.getString(guestRecoveryKey) ?: return null
        val parts = saved.split(':', limit = 2)
        return if (parts.size == 2 &&
            parts[0].matches(Regex("^[0-9a-fA-F-]{36}$")) &&
            parts[1].matches(Regex("^[0-9a-f]{64}$"))) {
            parts[0] to parts[1]
        } else null
    }

    private fun clearGuestRecovery(requestId: String) {
        if (savedGuestRecovery()?.first == requestId) {
            securePreferences?.remove(guestRecoveryKey)
            securePreferences?.remove(guestRecoveryOwnerKey)
        }
        guestAccessTokens.remove(requestId)
        guestTokenRefreshDeadline.remove(requestId)
        guestRoomIds.remove(requestId)
    }

    private suspend fun resumeGuestRequestFromEncryptedDevice(requestId: String): PharmacyDispatchRequest? =
        withContext(ioDispatcher) {
            val ownerId = securePreferences?.getString(guestRecoveryOwnerKey)
            val activeUser = authRepository.getCurrentUser()?.id
            if (ownerId != activeUser) return@withContext null
            val recovery = savedGuestRecovery()?.takeIf { it.first == requestId }
                ?: return@withContext null
            val body = buildJsonObject {
                put("requestId", requestId)
                put("recoveryToken", recovery.second)
            }
            val requestBuilder = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/dispatch/resume")
                .post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            if (ownerId != null) {
                val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                    ?: error("Authenticated recovery requires an active session")
                requestBuilder.header("Authorization", "Bearer $accessToken")
            }
            val request = requestBuilder.build()

            guestClient.newCall(request).execute().use { response ->
                if (response.code == 401) {
                    clearGuestRecovery(requestId)
                    return@withContext null
                }
                check(response.isSuccessful) {
                    "Guest queue recovery endpoint failed (HTTP ${response.code})"
                }
                val rawBody = response.body?.string() ?: error("Empty guest recovery response")
                val data = json.parseToJsonElement(rawBody).jsonObject["data"]?.jsonObject
                    ?: error("Missing guest recovery data")
                val freshJwt = data["accessToken"]?.jsonPrimitive?.content
                    ?.takeIf { it.isNotBlank() } ?: error("Missing renewed guest access token")
                val dto = json.decodeFromJsonElement<DispatchRequestDto>(
                    data["request"] ?: error("Missing recovered guest request")
                )
                check(dto.id == requestId) { "Recovered guest request mismatch" }
                rememberGuestToken(requestId, freshJwt, dto.cloudflareRoomId)
                dto.toDomain()
            }
        }
    // The shared DEBUG HTTP client logs BODY and headers; this isolated client
    // removes logging interceptors to protect names, DNI, symptoms and tokens.
    private val guestClient: OkHttpClient by lazy {
        httpClient.newBuilder().apply {
            interceptors().removeAll { it is HttpLoggingInterceptor }
            networkInterceptors().removeAll { it is HttpLoggingInterceptor }
        }.build()
    }
    // Visible to the repository's MockWebServer tests; production defaults to WEB_API_URL.
    internal var guestApiOrigin = BuildConfig.WEB_API_URL.trimEnd('/')
    // Visible to JVM stream tests; production uses exponential backoff starting at 2s.
    internal var onDutyDoctorsPollDelayProvider: (Int) -> Long = ::nextOnDutyDoctorsPollDelayMs

    private suspend fun createGuestRequestViaSignedApi(payload: kotlinx.serialization.json.JsonObject, ownerUserId: String? = null): PharmacyDispatchRequest =
        withContext(ioDispatcher) {
            val requestBuilder = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/dispatch/request")
                .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            if (ownerUserId != null) {
                val accessToken = supabaseClient.auth.currentSessionOrNull()?.accessToken
                    ?: error("Authenticated referral requires an active session")
                requestBuilder.header("Authorization", "Bearer $accessToken")
            }
            val request = requestBuilder.build()

            guestClient.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val safeCode = extractSafeDispatchErrorCode(body)
                    val suffix = if (safeCode != null) " [$safeCode]" else ""
                    throw IllegalStateException("Guest dispatch API rejected intake (HTTP ${response.code})$suffix")
                }
                check(body.isNotBlank()) { "Empty guest dispatch API response" }
                val root = json.parseToJsonElement(body).jsonObject
                val data = root["data"]?.jsonObject ?: error("Missing signed dispatch response payload")
                val dto = json.decodeFromJsonElement<DispatchRequestDto>(
                    data["request"] ?: error("Missing signed dispatch request")
                )
                val token = data["accessToken"]?.jsonPrimitive?.content
                    ?.takeIf { it.isNotBlank() } ?: error("Missing signed guest access token")
                val recoveryToken = data["recoveryToken"]?.jsonPrimitive?.content
                    ?.takeIf { it.matches(Regex("^[0-9a-f]{64}$")) }
                    ?: error("Missing scoped guest queue recovery token")
                check(securePreferences != null) {
                    "Encrypted guest queue recovery unavailable on this device"
                }
                // The originating device alone retains this opaque credential.
                securePreferences.putString(guestRecoveryKey, "${dto.id}:$recoveryToken")
                if (ownerUserId != null) securePreferences.putString(guestRecoveryOwnerKey, ownerUserId)
                else securePreferences.remove(guestRecoveryOwnerKey)
                rememberGuestToken(dto.id, token, dto.cloudflareRoomId)
                val funded = data["fundedByCredit"]?.jsonPrimitive?.content?.toBooleanStrictOrNull() ?: false
                dto.toDomain().let { domain ->
                    if (funded && !domain.fundedByCredit) domain.copy(
                        fundedByCredit = true,
                        paymentFundingSource = "consultation_credit",
                    ) else domain
                }
            }
        }

    override suspend fun getGuestAccessTokenForRoom(roomId: String): String? =
        withContext(ioDispatcher) {
            val expectedRoom = roomId.trim()
            if (expectedRoom.isEmpty()) return@withContext null
            val recovery = savedGuestRecovery() ?: return@withContext null
            val requestId = recovery.first
            val ownerId = securePreferences?.getString(guestRecoveryOwnerKey)
            val activeUserId = authRepository.getCurrentUser()?.id
            // The encrypted recovery credential is account-bound when the queue
            // was created while signed in; never lend it to a different account.
            if (ownerId != activeUserId) return@withContext null

            val knownRoom = guestRoomIds[requestId]
            // A known room mismatch is a hard deny, never a reason to refresh
            // or recover a token for a different room.
            if (knownRoom != null && knownRoom != expectedRoom) return@withContext null

            var token = guestAccessTokens[requestId]
            val deadline = guestTokenRefreshDeadline[requestId] ?: 0L
            if (token.isNullOrBlank() || deadline <= System.currentTimeMillis() || knownRoom == null) {
                val restored = resumeGuestRequestFromEncryptedDevice(requestId)
                if (restored?.cloudflareRoomId != expectedRoom) return@withContext null
                token = guestAccessTokens[requestId]
            }

            token?.takeIf {
                it.isNotBlank() && guestRoomIds[requestId] == expectedRoom
            }
        }

    override suspend fun getGuestRequestStatusForRoom(roomId: String): PharmacyDispatchRequest? =
        withContext(ioDispatcher) {
            val token = getGuestAccessTokenForRoom(roomId) ?: return@withContext null
            val requestId = savedGuestRecovery()?.first ?: return@withContext null
            fetchGuestRequestViaSignedApi(requestId, token)
        }

    private suspend fun fetchGuestRequestViaSignedApi(requestId: String, token: String): PharmacyDispatchRequest? =
        withContext(ioDispatcher) {
            // Never place the signed guest token in a URL or in request logs.
            val request = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/dispatch/$requestId")
                .header("Authorization", "Bearer $token")
                .get()
                .build()

            guestClient.newCall(request).execute().use { response ->
                if (response.code == 401) {
                    // Short-lived JWT expired; renew using the Keystore-held
                    // recovery credential without re-submitting the intake.
                    return@withContext resumeGuestRequestFromEncryptedDevice(requestId)
                }
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string() ?: return@withContext null
                val data = json.parseToJsonElement(body).jsonObject["data"]?.jsonObject
                    ?: return@withContext null
                val dto = json.decodeFromJsonElement<DispatchRequestDto>(
                    data["request"] ?: return@withContext null
                )
                val apiQueueStatus = data["queueStatus"]?.let { element ->
                    runCatching {
                        json.decodeFromJsonElement<QueueStatusRpcDto>(element).toDomainOrNull()
                    }.getOrNull()
                }
                val domain = dto.toDomain()
                val resolvedQueueStatus = apiQueueStatus
                    ?: if (
                        domain.status in ACTIVE_QUEUE_STATUSES &&
                        supabaseClient.currentAuthenticatedUserIdOrNull() != null
                    ) {
                        runCatching { fetchQueueStatusViaRpc(requestId) }.getOrNull()
                    } else null
                // The scoped session is still needed for final payment status or signed PDFs.
                domain.copy(queueStatus = resolvedQueueStatus)
            }
        }

    override suspend fun getMyGuardApproval(): Result<DoctorGuardApproval> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated medical professional required for eligibility query"
        }
        val eligibility = supabaseClient.postgrest
            .rpc("get_my_guard_approval")
            .decodeAs<DoctorGuardApprovalDto>()
        DoctorGuardApproval(
            approved = eligibility.approved,
            code = eligibility.code,
            country = eligibility.careCountry,
            verificationStatus = eligibility.verificationStatus,
        )
    }.onFailure {
        SecureLog.warn("[PharmacyDispatch] Could not confirm Admin guard approval")
    }

    override suspend fun getDoctorDutyStatus(doctorId: String): Result<DoctorDutyStatus> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated doctor session required for duty status"
        }
        supabaseClient.postgrest
            .from("doctor_duty_status")
            .select(Columns.ALL) {
                filter { eq("doctor_id", doctorId) }
            }
            .decodeSingleOrNull<DoctorDutyStatusDto>()
            ?.toDomain()
            ?: DoctorDutyStatus(doctorId = doctorId)
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed fetching duty status", it)
    }

    override suspend fun setDoctorDutyStatus(
        doctorId: String,
        isOnDuty: Boolean,
        activeTiers: List<String>,
    ): Result<Unit> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated doctor session required to change duty status"
        }
        val params = buildJsonObject {
            put("p_doctor_id", doctorId)
            put("p_is_on_duty", isOnDuty)
            put("p_active_tiers", JsonArray(activeTiers.map { JsonPrimitive(it) }))
        }
        val confirmation = supabaseClient.postgrest
            .rpc("set_doctor_duty_status", params)
            .decodeAs<DoctorGuardDutyRpcDto>()
        check(confirmation.success && confirmation.isOnDuty == isOnDuty) {
            "Doctor guard state was not confirmed by the server"
        }
        Unit
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed setting duty status", it)
    }

    override suspend fun sendDoctorHeartbeat(doctorId: String): Result<Unit> = runCatching {
        // A cached doctor profile is not proof of an authenticated Supabase session.
        // Never send a clinical heartbeat with the anonymous API credential.
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated doctor session required for heartbeat"
        }
        val params = buildJsonObject {
            put("p_doctor_id", doctorId)
        }
        val confirmation = supabaseClient.postgrest
            .rpc("doctor_heartbeat", params)
            .decodeAs<DoctorGuardHeartbeatRpcDto>()
        check(confirmation.success) {
            "Doctor heartbeat was not accepted by the server"
        }
        Unit
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed sending doctor heartbeat", it)
    }

    private val agendaConfirmation = MutableStateFlow<Pair<String, String>?>(null)

    override fun observeAgendaConfirmation(userId: String): Flow<String?> =
        agendaConfirmation.map { it?.takeIf { (owner, _) -> owner == userId }?.second }

    override suspend fun sendDoctorPresenceHeartbeat(): Result<Unit> =
        renewOnlinePresence(manual = false).map { Unit }

    override suspend fun reconfirmDoctorPresence(): Result<DoctorPresenceConfirmation> =
        renewOnlinePresence(manual = true)

    // The authenticated RPC writes last_seen_at, one of #1429's qualifying signals.
    private suspend fun renewOnlinePresence(manual: Boolean): Result<DoctorPresenceConfirmation> = runCatching {
        val userId = checkNotNull(supabaseClient.currentAuthenticatedUserIdOrNull())
        val confirmation = supabaseClient.postgrest
            .rpc("heartbeat_my_doctor_presence")
            .decodeAs<DoctorOnlinePresenceHeartbeatRpcDto>()
        check(confirmation.online) {
            "Doctor online presence heartbeat was not accepted by the server"
        }
        val timestamp = confirmation.lastSeenAt?.trim()
        if (manual) {
            check(supabaseClient.currentAuthenticatedUserIdOrNull() == userId)
            check(timestamp != null && parsePresenceInstantOrNull(timestamp) != null)
            agendaConfirmation.value = userId to timestamp
        }
        DoctorPresenceConfirmation(online = true, lastSeenAt = timestamp)
    }.onFailure {
        if (it is CancellationException) throw it
        SecureLog.error("[DoctorPresence] Failed renewing authenticated online presence", it)
    }

    override fun observeSearchingRequests(): kotlinx.coroutines.flow.StateFlow<List<PharmacyDispatchRequest>> {
        // Never retain offers while logged out, even when a screen re-observes the flow.
        if (supabaseClient.currentAuthenticatedUserIdOrNull() == null) {
            _searchingRequests.value = emptyList()
        }
        // A single session-aware worker waits for login and resumes polling after auth.
        if (searchingQueueJob?.isActive != true) {
            searchingQueueJob = scope.launch {
                loadSearchingRequests()
                subscribeToSearchingQueue()
            }
        }
        return _searchingRequests.asStateFlow()
    }

    override fun observeIncomingOffers(): kotlinx.coroutines.flow.StateFlow<List<PharmacyDispatchRequest>> =
        observeSearchingRequests()

    override suspend fun getMyPendingOffer(offerId: String): Result<PharmacyDispatchRequest?> = runCatching {
        require(offerId.isNotBlank()) { "Offer ID required" }
        val sessionUserId = supabaseClient.awaitAuthenticatedUserIdOrNull()
        if (sessionUserId == null) {
            _searchingRequests.value = emptyList()
            return@runCatching null
        }
        val dtos = supabaseClient.postgrest
            .rpc("get_my_pending_dispatch_offers")
            .decodeAs<List<DispatchRequestDto>>()
        val offers = if (supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId) {
            dtos.map { it.toDomain() }.also { _searchingRequests.value = it }
        } else {
            _searchingRequests.value = emptyList()
            emptyList()
        }
        offers.firstOrNull { it.offerId == offerId }
    }.onFailure { error ->
        if (error is CancellationException) throw error
        SecureLog.error("[PharmacyDispatch] Failed verifying pending dispatch offer", error)
    }

    override val incomingOffers: kotlinx.coroutines.flow.StateFlow<List<PharmacyDispatchRequest>>
        get() = observeSearchingRequests()

    override suspend fun claimPharmacyRequest(
        requestId: String,
        doctorId: String,
    ): Result<DispatchClaimResult> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated physician required to claim a dispatch offer"
        }
        val params = buildJsonObject {
            put("p_request_id", requestId)
            put("p_doctor_id", doctorId)
        }
        val dto = supabaseClient.postgrest
            .rpc("claim_pharmacy_request_tier", params)
            .decodeAs<DispatchClaimRpcDto>()
        dto.toDomain()
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed claiming request", it)
    }

    /**
     * A patient may only leave the waiting queue after a confirmed cancellation.
     * Guests use the room-bound token returned by the signed intake API. Authenticated
     * owners use their own Supabase session with RLS and a 15-minute unassigned-request condition.
     */
    override suspend fun cancelPatientDispatchRequest(requestId: String): Result<Boolean> = runCatching {
        require(requestId.isNotBlank()) { "Missing request ID" }
        val tokenOwner = securePreferences?.getString(guestRecoveryOwnerKey)
        val activeSessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
        val activeUserId = authRepository.getCurrentUser()?.id
            ?.takeIf { it == activeSessionUserId }
        val guestToken = if (tokenOwner == activeUserId) guestAccessTokens[requestId] else null
        if (guestToken != null) {
            // Renew only when the in-memory guest JWT reaches its refresh
            // deadline. An unnecessary resume POST on every cancellation can
            // fail closed when the API is temporarily unavailable, even though
            // the current scoped token is still valid.
            val refreshDeadline = guestTokenRefreshDeadline[requestId] ?: 0L
            if (refreshDeadline <= System.currentTimeMillis()) {
                check(savedGuestRecovery()?.first == requestId) {
                    "Encrypted guest recovery unavailable"
                }
                check(resumeGuestRequestFromEncryptedDevice(requestId) != null) {
                    "Missing renewed guest access token"
                }
            }
            val currentToken = guestAccessTokens[requestId] ?: guestToken
            val payload = buildJsonObject {
                put("requestId", requestId)
                put("accessToken", currentToken)
            }
            val request = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/on-demand/cancel")
                .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()
            val confirmed = withContext(ioDispatcher) {
                guestClient.newCall(request).execute().use { response ->
                    check(response.isSuccessful) { "Guest cancellation API returned HTTP ${response.code}" }
                    val data = json.parseToJsonElement(response.body?.string() ?: error("Empty cancellation response"))
                        .jsonObject["data"]?.jsonObject ?: error("Missing cancellation response data")
                    val answer = data["cancelled"]?.jsonPrimitive?.content
                    check(answer == "true" || answer == "false") { "Missing cancellation confirmation" }
                    answer == "true"
                }
            }
            if (confirmed) clearGuestRecovery(requestId)
            confirmed
        } else {
            check(activeSessionUserId != null && activeUserId == activeSessionUserId) {
                "Missing authenticated owner or guest token"
            }
            // The old direct UPDATE was rejected by the protected clinical
            // table trigger. The RPC validates request ownership server-side.
            supabaseClient.postgrest
                .rpc("cancel_my_pharmacy_dispatch_request",
                     buildJsonObject { put("p_request_id", requestId) })
                .decodeAs<PatientCancelRpcDto>()
                .cancelled
        }
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Patient cancellation not confirmed", it)
    }

    override suspend fun declinePharmacyOffer(offerId: String): Result<Boolean> = runCatching {
        require(offerId.isNotBlank()) { "Missing offer ID" }
        val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
        check(sessionUserId != null && authRepository.getCurrentUser()?.id == sessionUserId) {
            "Authenticated physician required"
        }
        supabaseClient.postgrest
            .rpc("decline_my_pharmacy_dispatch_offer",
                 buildJsonObject { put("p_offer_id", offerId) })
            .decodeAs<DoctorDeclineRpcDto>()
            .declined
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Doctor offer refusal not confirmed", it)
    }

    override suspend fun updateDispatchRequestStatus(
        requestId: String,
        status: String,
    ): Result<Unit> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated session required for clinical dispatch transition"
        }
        require(status == "in_call" || status == "completed") {
            "Unsupported clinical dispatch transition"
        }
        val updates = buildMap {
            put("status", status)
            if (status == "in_call") put("call_started_at", java.time.OffsetDateTime.now().toString())
            if (status == "completed") put("call_ended_at", java.time.OffsetDateTime.now().toString())
        }
        val persisted = supabaseClient.postgrest
            .from("pharmacy_dispatch_requests")
            .update(updates) {
                filter { eq("id", requestId) }
                select(Columns.list("id", "status"))
            }
            .decodeSingleOrNull<DispatchStatusConfirmationDto>()
        check(persisted?.status == status) {
            "Clinical video transition was not confirmed by the server"
        }
        Unit
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed updating request status", it)
    }

    override suspend fun finishPharmacyRequest(
        doctorId: String,
        requestId: String,
    ): Result<Unit> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated doctor session required to finish a consultation"
        }
        val rpcParams = buildJsonObject {
            put("p_doctor_id", doctorId)
            if (requestId.isNotBlank()) put("p_request_id", requestId)
        }
        // The server RPC is the authorization boundary. Never fall back to
        // direct clinical writes when it rejects a request.
        supabaseClient.postgrest.rpc("finish_pharmacy_consultation", rpcParams)
        Unit
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed finishing request", it)
    }

    override suspend fun getActivePatientDispatchRequest(): Result<PharmacyDispatchRequest?> = runCatching {
        val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
        val currentUser = authRepository.getCurrentUser()?.takeIf { it.id == sessionUserId }
        val recovery = savedGuestRecovery()
        val recoveryOwner = securePreferences?.getString(guestRecoveryOwnerKey)
        if (recovery != null && recoveryOwner == currentUser?.id) {
            val restored = resumeGuestRequestFromEncryptedDevice(recovery.first)
            if (restored != null && restored.status in setOf("pending_payment", "searching", "matched", "in_call", "expired", "cancelled", "completed") &&
                (restored.status != "completed" || shouldRecoverCompletedDispatchRequest(restored))) {
                return@runCatching restored
            }
        }
        if (currentUser != null) {
            // Never reuse a previous guest's credential for a different
            // authenticated patient on a shared phone.
            return@runCatching supabaseClient.postgrest
                .from("pharmacy_dispatch_requests")
                .select(Columns.ALL) {
                    filter {
                        eq("requested_by_user_id", currentUser.id)
                        isIn("status", listOf("pending_payment", "searching", "matched", "in_call", "expired", "cancelled", "completed"))
                    }
                    order("created_at", Order.DESCENDING)
                    limit(1)
                }
                .decodeSingleOrNull<DispatchRequestDto>()
                ?.toDomain()
                ?.takeIf { it.status != "completed" || shouldRecoverCompletedDispatchRequest(it) }
        }
        null // Anonymous recovery was handled above, with an owner check.
    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed recovering patient's active waiting request", it)
    }

    override suspend fun createPatientDispatchRequest(
        patientDni: String,
        patientPhone: String,
        patientName: String?,
        tierRequested: String,
        symptomSummary: String?,
        patientCpf: String?,
        careCountry: String?,
        referralCode: String?,
        acceptedTeleconsultation: Boolean,
    ): Result<PharmacyDispatchRequest> = runCatching {
        require(careCountry == "AR" || careCountry == "BR") {
            "Seleccioná Argentina o Brasil como país de atención"
        }
        // The identity document is the person's own (DNI or CPF) and is accepted in
        // both countries; the care country never decides which document is valid.
        val document = requireNotNull(PatientIdentityDocument.resolve(patientDni, patientCpf)) {
            "Documento del paciente inválido"
        }
        val documentDigits = document.digits
        val documentIsCpf = document.kind == PatientDocumentKind.CPF
        val currentUser = authRepository.getCurrentUser()
        val commercialCode = referralCode?.trim()?.uppercase(java.util.Locale.ROOT)?.takeIf { it.isNotBlank() }
        require(commercialCode == null || commercialCode.matches(Regex("^[A-Z0-9_-]{3,32}$"))) {
            "Código de referencia inválido"
        }
        // UI state is not authorization evidence: verify the persisted active
        // patient jurisdiction against the currently authenticated Supabase session.
        if (currentUser != null) {
            val sessionUserId = supabaseClient.auth.currentSessionOrNull()?.user?.id
            check(sessionUserId == currentUser.id) { "invalid_mobile_session" }

            val activePatientRows = supabaseClient.postgrest
                .from("patients")
                .select(Columns.list("care_country")) {
                    filter {
                        eq("user_id", currentUser.id)
                        eq("active", true)
                    }
                }
                .decodeList<PatientDispatchCareCountryDto>()

            if (activePatientRows.isEmpty()) {
                throw IllegalStateException("patient_profile_missing")
            }

            val activePatientCountry = activePatientRows.first().careCountry
            check(activePatientCountry == careCountry) {
                if (activePatientCountry == null) {
                    "care_country_required"
                } else {
                    "care_country_dispatch_mismatch"
                }
            }
        }

        // Authenticated AR also goes through the signed server endpoint:
        // it reserves an available consultation credit atomically instead
        // of a direct insert that would show Pagar despite accredited credit.
        run {
            val guestPayload = buildJsonObject {
                put("careCountry", careCountry)
                put(if (documentIsCpf) "patientCpf" else "patientDni", documentDigits)
                if (careCountry == "BR") {
                    require(acceptedTeleconsultation) { "lgpd_consent_required" }
                    put("lgpdConsent", acceptedTeleconsultation)
                    put("telemedicineConsent", acceptedTeleconsultation)
                }
                put("patientPhone", patientPhone.trim())
                if (!patientName.isNullOrBlank()) put("patientName", patientName.trim())
                put("tier", tierRequested.ifBlank { "general" })
                if (!symptomSummary.isNullOrBlank()) put("symptomSummary", symptomSummary.trim())
                if (commercialCode != null) put("referralCode", commercialCode)
            }
            // The signed server endpoint validates jurisdiction, LGPD consent,
            // commercial QR provenance, and payment-first pricing configs using
            // service_role, and returns an account-bound recovery credential
            // required for checkout and queue restoration.
            return@runCatching createGuestRequestViaSignedApi(guestPayload, currentUser?.id)
        }

    }.onFailure {
        SecureLog.error("[PharmacyDispatch] Failed creating patient dispatch request", it)
    }

    override fun observePatientRequest(requestId: String): kotlinx.coroutines.flow.Flow<PharmacyDispatchRequest> = kotlinx.coroutines.flow.callbackFlow {
        val isAuthenticated = authRepository.getCurrentUser() != null
        val channel = if (isAuthenticated) {
            supabaseClient.channel("dispatch_request_${requestId}_${UUID.randomUUID()}")
        } else {
            null
        }
        val changeFlow = channel?.postgresChangeFlow<PostgresAction>(
            schema = "public",
        ) {
            table = "pharmacy_dispatch_requests"
        }

        suspend fun fetchCurrent() {
            runCatching {
                var guestToken = guestAccessTokens[requestId]
                if (guestToken == null && savedGuestRecovery()?.first == requestId) {
                    val resumed = resumeGuestRequestFromEncryptedDevice(requestId)
                    if (resumed != null) return@runCatching resumed
                    guestToken = guestAccessTokens[requestId]
                }
                if (guestToken != null) {
                    fetchGuestRequestViaSignedApi(requestId, guestToken)
                } else if (authRepository.getCurrentUser() != null) {
                    val domain = supabaseClient.postgrest
                        .from("pharmacy_dispatch_requests")
                        .select(Columns.ALL) {
                            filter { eq("id", requestId) }
                        }
                        .decodeSingleOrNull<DispatchRequestDto>()
                        ?.toDomain()
                    if (domain != null && domain.status in ACTIVE_QUEUE_STATUSES) {
                        val queueStatus = runCatching { fetchQueueStatusViaRpc(requestId) }
                            .onFailure { SecureLog.warn("[PharmacyDispatch] Queue status RPC unavailable") }
                            .getOrNull()
                        domain.copy(queueStatus = queueStatus)
                    } else {
                        domain
                    }
                } else {
                    // Never query protected pharmacy_dispatch_requests directly as anon (401).
                    null
                }
            }.getOrNull()?.let { trySend(it) }
        }

        // Emit initial state if available
        launch { fetchCurrent() }

        // Realtime change collection (only for authenticated owners; guests poll signed API)
        val realtimeJob = if (changeFlow != null) {
            launch {
                changeFlow.collect {
                    fetchCurrent()
                }
            }
        } else null

        // Polling ticker fallback (3000ms): guarantees state updates even if websocket reconnects/lags
        val pollJob = launch {
            while (isActive) {
                delay(3000L)
                fetchCurrent()
            }
        }

        if (channel != null) {
            runCatching { channel.subscribe() }.onFailure {
                SecureLog.warn("[PharmacyDispatch] Realtime subscribe failed, relying on polling: ${it.message}")
            }
        }

        awaitClose {
            realtimeJob?.cancel()
            pollJob.cancel()
            if (channel != null) {
                scope.launch { runCatching { supabaseClient.realtime.removeChannel(channel) } }
            }
        }
    }

    // Payment requests remain server-authorized and room-scoped. Never persist
    // the short-lived token, never trust a browser redirect as paid, and never
    // attach a payment to a different user's restored queue.
    private suspend fun paymentGuestToken(requestId: String): String {
        require(requestId.matches(Regex("^[0-9a-fA-F-]{36}$"))) { "Invalid payment request" }
        val owner = securePreferences?.getString(guestRecoveryOwnerKey)
        check(owner == authRepository.getCurrentUser()?.id) { "Payment credential belongs to another session" }
        val now = System.currentTimeMillis()
        if (guestAccessTokens[requestId] == null ||
            (guestTokenRefreshDeadline[requestId] ?: 0L) <= now) {
            check(savedGuestRecovery()?.first == requestId) {
                "Encrypted payment recovery unavailable"
            }
            check(resumeGuestRequestFromEncryptedDevice(requestId) != null) {
                "Cannot restore signed payment credential"
            }
        }
        return guestAccessTokens[requestId] ?: error("Signed payment credential unavailable")
    }

    private suspend fun paymentRequest(
        requestId: String,
        endpoint: String,
        expectedExternalAmountCents: Long? = null,
    ): DispatchCheckoutResult =
        withContext(ioDispatcher) {
            require(requestId.matches(Regex("^[0-9a-fA-F-]{36}$"))) { "Invalid payment request" }
            val guestToken = runCatching { paymentGuestToken(requestId) }.getOrNull()
            val bearerToken = if (guestToken == null) {
                val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
                val currentUserId = authRepository.getCurrentUser()?.id
                if (sessionUserId != null && sessionUserId == currentUserId) {
                    supabaseClient.auth.currentSessionOrNull()?.accessToken?.takeIf { it.isNotBlank() }
                } else {
                    null
                }
            } else {
                null
            }
            if (guestToken == null && bearerToken == null) {
                error("Signed payment credential unavailable")
            }
            val body = buildJsonObject {
                put("requestId", requestId)
                expectedExternalAmountCents?.let { put("expectedExternalAmountCents", it) }
                if (guestToken != null) {
                    put("accessToken", guestToken)
                }
            }
            val requestBuilder = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/dispatch/payment/$endpoint")
                .post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            if (bearerToken != null) {
                requestBuilder.header("Authorization", "Bearer $bearerToken")
            }
            guestClient.newCall(requestBuilder.build()).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val safeCode = extractSafeDispatchErrorCode(raw)
                    val suffix = if (safeCode != null) " [$safeCode]" else ""
                    error("Payment API unavailable (HTTP ${response.code})$suffix")
                }
                check(raw.isNotBlank()) { "Empty payment response" }
                val payment = json.parseToJsonElement(raw).jsonObject["data"]?.jsonObject
                    ?: error("Missing payment response data")
                val status = payment["status"]?.jsonPrimitive?.content ?: error("Missing payment status")
                check(status in setOf("not_started","initializing","pending","approved","refunded","cancelled","rejected","failed","unknown","expired")) {
                    "Unexpected payment status"
                }
                val url = payment["checkoutUrl"]?.jsonPrimitive?.content?.takeIf { it.startsWith("https://") }
                val funded = payment["fundedByCredit"]?.jsonPrimitive?.content?.toBooleanStrictOrNull() == true ||
                    payment["fundingSource"]?.jsonPrimitive?.content in setOf("consultation_credit", "patient_wallet")
                val totalAmountCents = payment["totalAmountCents"]?.jsonPrimitive?.content?.toLongOrNull()
                val walletAppliedCents = payment["walletAppliedCents"]?.jsonPrimitive?.content?.toLongOrNull() ?: 0L
                val externalAmountCents = payment["externalAmountCents"]?.jsonPrimitive?.content?.toLongOrNull()
                    ?: payment["amountCents"]?.jsonPrimitive?.content?.toLongOrNull()
                val walletReleased = payment["walletReleased"]?.jsonPrimitive?.content?.toBooleanStrictOrNull() ?: false
                DispatchCheckoutResult(
                    status = status,
                    checkoutUrl = url,
                    fundedByCredit = funded,
                    totalAmountCents = totalAmountCents,
                    walletAppliedCents = walletAppliedCents,
                    externalAmountCents = externalAmountCents,
                    walletReleased = walletReleased,
                )
            }
        }

    override suspend fun startDispatchCheckout(
        requestId: String,
        expectedExternalAmountCents: Long?,
    ): Result<DispatchCheckoutResult> = runCatching {
        paymentRequest(requestId, "create", expectedExternalAmountCents)
    }.onFailure { SecureLog.warn("[PharmacyDispatch] Secure Brazilian checkout unavailable", it) }

    override suspend fun submitDispatchBricksPayment(
        requestId: String,
        idempotencyKey: String,
        formData: BricksFormData,
        expectedExternalAmountCents: Long?,
    ): Result<BricksSubmissionResult> = runCatching {
        withContext(ioDispatcher) {
            require(requestId.matches(Regex("^[0-9a-fA-F-]{36}$"))) { "Invalid payment request" }
            require(idempotencyKey.matches(Regex("^[A-Za-z0-9_-]{16,96}$"))) { "invalid_bricks_idempotency_key" }
            val guestToken = runCatching { paymentGuestToken(requestId) }.getOrNull()
            val bearerToken = if (guestToken == null) {
                val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
                val currentUserId = authRepository.getCurrentUser()?.id
                if (sessionUserId != null && sessionUserId == currentUserId) {
                    supabaseClient.auth.currentSessionOrNull()?.accessToken?.takeIf { it.isNotBlank() }
                } else {
                    null
                }
            } else {
                null
            }
            if (guestToken == null && bearerToken == null) {
                error("Signed payment credential unavailable")
            }
            val body = buildJsonObject {
                put("requestId", requestId)
                expectedExternalAmountCents?.let { put("expectedExternalAmountCents", it) }
                if (guestToken != null) {
                    put("accessToken", guestToken)
                }
                put("currency", "ARS")
                put("idempotencyKey", idempotencyKey)
                put("formData", formData.toSafeJsonObject())
            }
            val requestBuilder = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/dispatch/payment/bricks")
                .post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            if (bearerToken != null) {
                requestBuilder.header("Authorization", "Bearer $bearerToken")
            }
            guestClient.newCall(requestBuilder.build()).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val safeCode = extractSafeDispatchErrorCode(raw)
                    val suffix = if (safeCode != null) " [$safeCode]" else ""
                    error("Bricks payment API unavailable (HTTP ${response.code})$suffix")
                }
                check(raw.isNotBlank()) { "Empty Bricks payment response" }
                val payment = json.parseToJsonElement(raw).jsonObject["data"]?.jsonObject
                    ?: error("Missing Bricks payment response data")
                val status = payment["status"]?.jsonPrimitive?.content ?: error("Missing payment status")
                val paymentId = payment["paymentId"]?.jsonPrimitive?.content?.takeIf { it.isNotBlank() }
                val amountCents = payment["amountCents"]?.jsonPrimitive?.content?.toLongOrNull()
                val totalAmountCents = payment["totalAmountCents"]?.jsonPrimitive?.content?.toLongOrNull()
                val walletAppliedCents = payment["walletAppliedCents"]?.jsonPrimitive?.content?.toLongOrNull() ?: 0L
                val externalAmountCents = payment["externalAmountCents"]?.jsonPrimitive?.content?.toLongOrNull() ?: amountCents
                val walletReleased = payment["walletReleased"]?.jsonPrimitive?.content?.toBooleanStrictOrNull() ?: false
                val currency = payment["currency"]?.jsonPrimitive?.content ?: "ARS"
                val funded = payment["fundedByCredit"]?.jsonPrimitive?.content?.toBooleanStrictOrNull() ?: false
                val reconciled = payment["reconciled"]?.jsonPrimitive?.content?.toBooleanStrictOrNull() ?: false
                BricksSubmissionResult(
                    status = status,
                    paymentId = paymentId,
                    amountCents = amountCents,
                    totalAmountCents = totalAmountCents,
                    walletAppliedCents = walletAppliedCents,
                    externalAmountCents = externalAmountCents,
                    walletReleased = walletReleased,
                    currency = currency,
                    fundedByCredit = funded,
                    reconciled = reconciled,
                )
            }
        }
    }.onFailure { SecureLog.warn("[PharmacyDispatch] Argentina Bricks checkout unavailable", it) }

    override suspend fun getDispatchPaymentStatus(requestId: String): Result<DispatchCheckoutResult> = runCatching {
        paymentRequest(requestId, "status")
    }.onFailure { SecureLog.warn("[PharmacyDispatch] Payment confirmation not available", it) }

    override suspend fun getPharmacyDispatchDocuments(
        requestId: String,
    ): Result<List<PharmacyEncounterDocument>> = runCatching {
        withContext(ioDispatcher) {
            require(requestId.matches(Regex("^[0-9a-fA-F-]{36}$"))) { "Invalid pharmacy request" }
            val token = paymentGuestToken(requestId)
            val request = Request.Builder()
                .url("$guestApiOrigin/api/pharmacy/dispatch/$requestId")
                .header("Authorization", "Bearer $token")
                .get()
                .build()
            guestClient.newCall(request).execute().use { response ->
                check(response.isSuccessful) { "Pharmacy documents unavailable (HTTP ${response.code})" }
                val body = response.body?.string() ?: error("Empty pharmacy document response")
                val data = json.parseToJsonElement(body).jsonObject["data"]?.jsonObject
                    ?: error("Missing pharmacy document payload")
                val documentRows = data["documents"] as? JsonArray ?: JsonArray(emptyList())
                json.decodeFromJsonElement<List<DispatchEncounterDocumentDto>>(documentRows)
                    .map { document ->
                        PharmacyEncounterDocument(
                            id = document.id,
                            kind = document.kind,
                            title = document.title,
                            provider = document.provider,
                            createdAt = document.createdAt,
                            status = document.status,
                            verificationCode = document.verificationCode,
                            accessCode = document.accessCode,
                            downloadUrl = if (document.downloadUrl.startsWith("https://")) {
                                document.downloadUrl
                            } else {
                                guestApiOrigin + document.downloadUrl
                            },
                        )
                    }
            }
        }
    }.onFailure {
        SecureLog.warn("[PharmacyDispatch] Encounter document retrieval unavailable")
    }

    private suspend fun fetchQueueStatusViaRpc(requestId: String): PharmacyQueueStatus? {
        if (!requestId.matches(Regex("^[0-9a-fA-F-]{36}$"))) return null
        if (supabaseClient.currentAuthenticatedUserIdOrNull() == null) return null
        val dto = supabaseClient.postgrest
            .rpc(
                "get_my_pharmacy_dispatch_queue_status",
                buildJsonObject { put("p_request_id", requestId) },
            )
            .decodeAs<QueueStatusRpcDto>()
        return dto.toDomainOrNull()
    }

    override suspend fun getPatientQueueStatus(requestId: String): Result<PharmacyQueueStatus?> = runCatching {
        if (!requestId.matches(Regex("^[0-9a-fA-F-]{36}$"))) return@runCatching null
        val guestToken = guestAccessTokens[requestId]
        if (guestToken != null) {
            return@runCatching fetchGuestRequestViaSignedApi(requestId, guestToken)?.queueStatus
        }
        if (supabaseClient.currentAuthenticatedUserIdOrNull() == null) {
            return@runCatching null
        }
        fetchQueueStatusViaRpc(requestId)
    }.onFailure {
        SecureLog.warn("[PharmacyDispatch] Failed fetching patient queue status")
    }

    override suspend fun getCountryOnDutyCapacity(careCountry: String): Result<Int> = runCatching {
        check(supabaseClient.currentAuthenticatedUserIdOrNull() != null) {
            "Authenticated session required for on-duty capacity"
        }
        require(careCountry == "AR" || careCountry == "BR") { "Invalid care country" }
        supabaseClient.postgrest
            .rpc("get_country_on_duty_capacity", buildJsonObject {
                put("p_care_country", careCountry)
            })
            .decodeAs<Int>()
            .coerceAtLeast(0)
    }.onFailure {
        SecureLog.warn("[PharmacyDispatch] Country radar capacity temporarily unavailable")
    }

    private suspend fun fetchActiveOnDutyDoctorsRpc(
        expectedSessionUserId: String,
    ): List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo> {
        return try {
            supabaseClient.postgrest
                .rpc("get_active_on_duty_doctors")
                .decodeAs<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>>()
        } catch (error: Throwable) {
            if (error is CancellationException && error !is TimeoutCancellationException) {
                throw error
            }
            currentCoroutineContext().ensureActive()
            val initialKind = classifyOnDutyDoctorsFetchFailure(
                error = error,
                sessionStillValid = supabaseClient.currentAuthenticatedUserIdOrNull() == expectedSessionUserId,
            )
            val hasRefreshToken =
                supabaseClient.auth.currentSessionOrNull()?.refreshToken?.isNotBlank() == true
            if (initialKind != OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED || !hasRefreshToken) {
                throw error
            }
            val refreshResult = runCatching {
                supabaseClient.auth.refreshCurrentSession()
            }
            if (refreshResult.isFailure) {
                val refreshErr = refreshResult.exceptionOrNull()
                if (refreshErr is CancellationException && refreshErr !is TimeoutCancellationException) {
                    throw refreshErr
                }
                currentCoroutineContext().ensureActive()
                throw error
            }
            if (supabaseClient.currentAuthenticatedUserIdOrNull() != expectedSessionUserId) {
                throw error
            }
            supabaseClient.postgrest
                .rpc("get_active_on_duty_doctors")
                .decodeAs<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>>()
        }
    }

    override suspend fun getActiveOnDutyDoctors(): Result<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> {
        val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
        if (sessionUserId == null) {
            SecureLog.breadcrumb(
                "pharmacy_dispatch.on_duty_doctors",
                "Skipped active on-duty doctors RPC without authenticated session",
            )
            return Result.failure(
                IllegalStateException("Authenticated doctor session required for active on-duty doctors"),
            )
        }
        return try {
            Result.success(fetchActiveOnDutyDoctorsRpc(sessionUserId))
        } catch (error: Throwable) {
            if (error is CancellationException && error !is TimeoutCancellationException) {
                throw error
            }
            currentCoroutineContext().ensureActive()
            when (
                classifyOnDutyDoctorsFetchFailure(
                    error = error,
                    sessionStillValid = supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId,
                )
            ) {
                OnDutyDoctorsFetchFailureKind.CANCELLED -> throw error
                OnDutyDoctorsFetchFailureKind.SESSION_CHANGED -> {
                    SecureLog.breadcrumb(
                        "pharmacy_dispatch.on_duty_doctors",
                        "Skipped active on-duty doctors result after session change",
                    )
                }
                OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED,
                OnDutyDoctorsFetchFailureKind.TRANSIENT -> {
                    SecureLog.warn(
                        "[PharmacyDispatch] Active on-duty doctors fetch temporarily unavailable",
                        error,
                    )
                }
                OnDutyDoctorsFetchFailureKind.UNEXPECTED -> {
                    SecureLog.error("[PharmacyDispatch] Failed fetching active on-duty doctors", error)
                }
            }
            Result.failure(error)
        }
    }

    override fun observeActiveOnDutyDoctors(): Flow<List<com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo>> = callbackFlow {
        val sessionJob = launch {
            authRepository.observeSession().collectLatest { user ->
                val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
                if (user == null || user.id != sessionUserId) {
                    trySend(emptyList())
                    return@collectLatest
                }

                var activeChannel: RealtimeChannel? = null
                var changeFlow: Flow<PostgresAction>? = null
                try {
                    if (shouldSubscribeDoctorDutyRealtime(user.role)) {
                        try {
                            val channel = supabaseClient.channel("doctor_duty_realtime_${UUID.randomUUID()}")
                            activeChannel = channel
                            val changes = channel.postgresChangeFlow<PostgresAction>(schema = "public") {
                                table = "doctor_duty_status"
                            }
                            channel.subscribe()
                            changeFlow = changes
                        } catch (cancelled: CancellationException) {
                            if (cancelled !is TimeoutCancellationException) throw cancelled
                            SecureLog.warn(
                                "[PharmacyDispatch] Active doctors realtime subscribe timed out; polling continues",
                                cancelled,
                            )
                        } catch (error: Exception) {
                            // Keep the polling fallback active while realtime reconnects.
                            SecureLog.warn("[PharmacyDispatch] Active doctors realtime unavailable; polling continues", error)
                        }
                    }

                    val fetchMutex = Mutex()
                    var consecutiveFailures = 0
                    var lastReportedUnexpectedSignature: String? = null
                    var keepObserving = true

                    suspend fun fetchCurrent() {
                        fetchMutex.withLock {
                            if (supabaseClient.currentAuthenticatedUserIdOrNull() != sessionUserId) {
                                trySend(emptyList())
                                keepObserving = false
                                return@withLock
                            }
                            try {
                                val doctors = fetchActiveOnDutyDoctorsRpc(sessionUserId)
                                if (supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId) {
                                    if (consecutiveFailures > 0) {
                                        SecureLog.breadcrumb(
                                            "pharmacy_dispatch.on_duty_doctors",
                                            "Recovered active on-duty doctors stream after $consecutiveFailures failed attempt(s)",
                                        )
                                    }
                                    consecutiveFailures = 0
                                    lastReportedUnexpectedSignature = null
                                    trySend(doctors)
                                } else {
                                    trySend(emptyList())
                                    keepObserving = false
                                }
                            } catch (error: Throwable) {
                                if (error is CancellationException && error !is TimeoutCancellationException) {
                                    throw error
                                }
                                currentCoroutineContext().ensureActive()
                                val kind = classifyOnDutyDoctorsFetchFailure(
                                    error = error,
                                    sessionStillValid = supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId,
                                )
                                when (kind) {
                                    OnDutyDoctorsFetchFailureKind.CANCELLED -> throw error
                                    OnDutyDoctorsFetchFailureKind.SESSION_CHANGED -> {
                                        trySend(emptyList())
                                        keepObserving = false
                                        SecureLog.breadcrumb(
                                            "pharmacy_dispatch.on_duty_doctors",
                                            "Stopped active on-duty doctors stream after session change",
                                        )
                                    }
                                    OnDutyDoctorsFetchFailureKind.AUTH_EXPIRED -> {
                                        consecutiveFailures += 1
                                        trySend(emptyList())
                                        if (consecutiveFailures == 1) {
                                            SecureLog.warn(
                                                "[PharmacyDispatch] Active on-duty doctors session expired; waiting for refresh",
                                                error,
                                            )
                                        }
                                    }
                                    OnDutyDoctorsFetchFailureKind.TRANSIENT -> {
                                        consecutiveFailures += 1
                                        if (consecutiveFailures == 1) {
                                            SecureLog.breadcrumb(
                                                "pharmacy_dispatch.on_duty_doctors",
                                                "Transient error fetching active on-duty doctors; retrying with backoff",
                                            )
                                        }
                                        SecureLog.warn(
                                            "[PharmacyDispatch] Active on-duty doctors fetch temporarily unavailable; retrying with backoff",
                                            error,
                                        )
                                    }
                                    OnDutyDoctorsFetchFailureKind.UNEXPECTED -> {
                                        consecutiveFailures += 1
                                        val signature = unexpectedOnDutyDoctorsFailureSignature(error)
                                        if (signature != lastReportedUnexpectedSignature) {
                                            lastReportedUnexpectedSignature = signature
                                            SecureLog.error(
                                                "[PharmacyDispatch] Failed fetching active on-duty doctors in realtime stream",
                                                error,
                                            )
                                        } else {
                                            SecureLog.warn(
                                                "[PharmacyDispatch] Active on-duty doctors fetch still failing; retrying with backoff",
                                                error,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    coroutineScope {
                        fetchCurrent()
                        val realtimeJob = changeFlow?.let { changes ->
                            launch {
                                try {
                                    changes.collect { fetchCurrent() }
                                } catch (cancelled: CancellationException) {
                                    if (cancelled !is TimeoutCancellationException) throw cancelled
                                    SecureLog.warn(
                                        "[PharmacyDispatch] Active doctors realtime stream timed out; polling continues",
                                        cancelled,
                                    )
                                } catch (error: Exception) {
                                    // Never let a Realtime channel drop cancel or kill the polling fallback.
                                    SecureLog.warn(
                                        "[PharmacyDispatch] Active doctors realtime stream interrupted; polling continues",
                                        error,
                                    )
                                }
                            }
                        }
                        try {
                            while (isActive &&
                                keepObserving &&
                                supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId
                            ) {
                                delay(onDutyDoctorsPollDelayProvider(consecutiveFailures))
                                fetchCurrent()
                            }
                        } finally {
                            realtimeJob?.cancel()
                        }
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    SecureLog.error("[PharmacyDispatch] Active doctors polling failed", error)
                } finally {
                    activeChannel?.let { channel ->
                        scope.launch { runCatching { supabaseClient.realtime.removeChannel(channel) } }
                    }
                }
            }
        }

        awaitClose { sessionJob.cancel() }
    }

    // ────────────────────────────────────────────────────────────
    //  Internals
    // ────────────────────────────────────────────────────────────

    private suspend fun loadSearchingRequests() {
        val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
        if (sessionUserId == null) {
            _searchingRequests.value = emptyList()
            return
        }
        runCatching {
            // Server resolves doctor from the verified JWT and restricts results
            // to unexpired offers in the same clinical jurisdiction.
            val dtos = supabaseClient.postgrest
                .rpc("get_my_pending_dispatch_offers")
                .decodeAs<List<DispatchRequestDto>>()
            if (supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId) {
                _searchingRequests.value = dtos.map { it.toDomain() }
            } else {
                _searchingRequests.value = emptyList()
            }
        }.onFailure {
            // Never keep another doctor's cached offers after auth changes.
            _searchingRequests.value = emptyList()
            SecureLog.error("[PharmacyDispatch] Failed loading own pending dispatch offers", it)
        }
    }

    private suspend fun subscribeToSearchingQueue() {
        while (scope.isActive) {
            val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
            if (sessionUserId == null) {
                _searchingRequests.value = emptyList()
                delay(1_000L)
                continue
            }

            var activeChannel: RealtimeChannel? = null
            try {
                loadSearchingRequests()
                val channel = supabaseClient.channel("pharmacy-dispatch-doctor-offers-${UUID.randomUUID()}")
                activeChannel = channel
                val changeFlow = channel.postgresChangeFlow<PostgresAction>(schema = "public") {
                    table = "dispatch_offers"
                }
                runCatching { channel.subscribe() }.onFailure {
                    SecureLog.warn("[PharmacyDispatch] Realtime subscribe failed, relying on polling: ${it.message}")
                }
                val realtimeJob = scope.launch {
                    changeFlow.collect {
                        if (supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId) {
                            loadSearchingRequests()
                        }
                    }
                }
                try {
                    while (scope.isActive &&
                        supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId
                    ) {
                        delay(1_000L)
                        if (supabaseClient.currentAuthenticatedUserIdOrNull() == sessionUserId) {
                            loadSearchingRequests()
                        }
                    }
                } finally {
                    realtimeJob.cancel()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                SecureLog.error("[PharmacyDispatch] Failed subscribing to searching queue", error)
            } finally {
                activeChannel?.let { channel ->
                    scope.launch { runCatching { supabaseClient.realtime.removeChannel(channel) } }
                }
                if (supabaseClient.currentAuthenticatedUserIdOrNull() != sessionUserId) {
                    _searchingRequests.value = emptyList()
                }
            }
            delay(1_000L)
        }
    }
}

// ── DTOs ────────────────────────────────────────────────────

@Serializable
private data class DispatchEncounterDocumentDto(
    val id: String,
    val kind: String,
    val title: String,
    val provider: String,
    val createdAt: String,
    val status: String,
    val verificationCode: String? = null,
    val accessCode: String? = null,
    val downloadUrl: String,
)

@Serializable
private data class DispatchStatusConfirmationDto(
    val id: String,
    val status: String,
)

@Serializable
private data class QueueStatusRpcDto(
    val found: Boolean = false,
    @SerialName("request_id") val requestId: String? = null,
    val status: String = "",
    @SerialName("queue_position") val queuePosition: Int = 0,
    @SerialName("requests_ahead") val requestsAhead: Int = 0,
    @SerialName("position_basis") val positionBasis: String = "searching_fifo",
    @SerialName("present_doctors_count") val presentDoctorsCount: Int = 0,
    @SerialName("attending_doctors_count") val attendingDoctorsCount: Int = 0,
    @SerialName("free_doctors_count") val freeDoctorsCount: Int = 0,
    @SerialName("assumed_avg_minutes") val assumedAvgMinutes: Int = DEFAULT_DISPATCH_AVG_CONSULT_MINUTES,
    @SerialName("estimated_minutes") val estimatedMinutes: Int = 0,
    @SerialName("estimate_basis") val estimateBasis: String = "present_doctors_formula",
    @SerialName("computed_at") val computedAt: String? = null,
) {
    fun toDomainOrNull(): PharmacyQueueStatus? {
        if (!found || queuePosition <= 0 || requestId.isNullOrBlank()) return null
        val safeAvg = assumedAvgMinutes.coerceAtLeast(1)
        val computedEstimate = if (estimatedMinutes > 0) {
            estimatedMinutes to estimateBasis
        } else {
            val fallback = estimateQueueWaitMinutes(
                status = status,
                queuePosition = queuePosition,
                presentDoctorsCount = presentDoctorsCount,
                freeDoctorsCount = freeDoctorsCount,
                avgConsultMinutes = safeAvg,
            )
            fallback.minutes to fallback.basis
        }
        return PharmacyQueueStatus(
            requestId = requestId,
            status = status,
            queuePosition = queuePosition,
            requestsAhead = requestsAhead.coerceAtLeast(0),
            positionBasis = positionBasis,
            presentDoctorsCount = presentDoctorsCount.coerceAtLeast(0),
            attendingDoctorsCount = attendingDoctorsCount.coerceAtLeast(0),
            freeDoctorsCount = freeDoctorsCount.coerceAtLeast(0),
            assumedAvgMinutes = safeAvg,
            estimatedMinutes = computedEstimate.first,
            estimateBasis = computedEstimate.second,
            computedAt = computedAt,
        )
    }
}

private val ACTIVE_QUEUE_STATUSES = setOf("pending_payment", "searching", "matched")

@Serializable
private data class PatientCancelRpcDto(val cancelled: Boolean)

@Serializable
private data class DoctorDeclineRpcDto(val declined: Boolean)


@Serializable
private data class DoctorGuardDutyRpcDto(
    val success: Boolean = false,
    @SerialName("is_on_duty") val isOnDuty: Boolean = false,
)

@Serializable
private data class DoctorGuardHeartbeatRpcDto(
    val success: Boolean = false,
)

@Serializable
private data class DoctorOnlinePresenceHeartbeatRpcDto(
    val online: Boolean = false,
    @SerialName("last_seen_at") val lastSeenAt: String? = null,
)

@Serializable
private data class DoctorGuardApprovalDto(
    val approved: Boolean = false,
    val code: String = "DOCTOR_PENDING_CLINICAL_APPROVAL",
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("verification_status") val verificationStatus: String = "pending",
)

@Serializable
private data class DoctorDutyStatusDto(
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("is_on_duty") val isOnDuty: Boolean = false,
    @SerialName("active_tiers") val activeTiers: List<String> = listOf("general"),
    @SerialName("current_active_request_id") val currentActiveRequestId: String? = null,
) {
    fun toDomain() = DoctorDutyStatus(
        doctorId = doctorId,
        isOnDuty = isOnDuty,
        activeTiers = activeTiers.ifEmpty { listOf("general") },
        currentActiveRequestId = currentActiveRequestId,
    )
}

@Serializable
private data class PatientDispatchCareCountryDto(
    @SerialName("care_country") val careCountry: String? = null,
)

@Serializable
private data class DispatchRequestDto(
    val id: String,
    @SerialName("patient_dni") val patientDni: String? = null,
    @SerialName("patient_cpf") val patientCpf: String? = null,
    @SerialName("patient_phone") val patientPhone: String,
    @SerialName("patient_name") val patientName: String? = null,
    @SerialName("tier_requested") val tierRequested: String = "general",
    @SerialName("symptom_summary") val symptomSummary: String? = null,
    val status: String = "searching",
    @SerialName("assigned_doctor_id") val assignedDoctorId: String? = null,
    @SerialName("cloudflare_room_id") val cloudflareRoomId: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("search_started_at") val searchStartedAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("care_country") val careCountry: String? = null,
    @SerialName("referral_partner_id") val referralPartnerId: String? = null,
    @SerialName("offer_id") val offerId: String? = null,
    @SerialName("offer_expires_at") val offerExpiresAt: String? = null,
    val currency: String? = null,
    @SerialName("price_minor") val priceMinor: Int? = null,
    @SerialName("payment_funding_source") val paymentFundingSource: String? = null,
    @SerialName("credit_id") val creditId: String? = null,
    val fundedByCredit: Boolean = false,
) {
    fun toDomain() = PharmacyDispatchRequest(
        id = id,
        offerId = offerId,
        offerExpiresAt = offerExpiresAt,
        careCountry = careCountry,
        referralPartnerId = referralPartnerId,
        currency = currency,
        priceMinor = priceMinor,
        patientDni = patientCpf?.takeIf { it.isNotBlank() } ?: patientDni.orEmpty(),
        patientPhone = patientPhone,
        patientName = patientName,
        tierRequested = tierRequested,
        symptomSummary = symptomSummary,
        status = status,
        assignedDoctorId = assignedDoctorId,
        cloudflareRoomId = cloudflareRoomId,
        createdAt = createdAt,
        searchStartedAt = searchStartedAt,
        updatedAt = updatedAt,
        fundedByCredit = fundedByCredit || !creditId.isNullOrBlank() ||
            paymentFundingSource in setOf("consultation_credit", "patient_wallet"),
        paymentFundingSource = paymentFundingSource,
    )
}

@Serializable
internal data class DispatchClaimRpcDto(
    val success: Boolean = false,
    val code: String = "",
    val message: String? = null,
    @SerialName("request_id") val requestId: String? = null,
    @SerialName("cloudflare_room_id") val cloudflareRoomId: String? = null,
    @SerialName("patient_dni") val patientDni: String? = null,
    @SerialName("patient_phone") val patientPhone: String? = null,
    @SerialName("tier_requested") val tierRequested: String? = null,
) {
    fun toDomain() = DispatchClaimResult(
        success = success,
        code = code,
        message = message,
        requestId = requestId,
        cloudflareRoomId = cloudflareRoomId,
        patientDni = patientDni,
        patientPhone = patientPhone,
        tierRequested = tierRequested,
    )
}

internal fun extractSafeDispatchErrorCode(rawBody: String): String? {
    if (rawBody.isBlank()) return null
    val candidates = runCatching {
        val root = Json { ignoreUnknownKeys = true }.parseToJsonElement(rawBody).jsonObject
        val errEl = root["error"]
        val direct = runCatching { errEl?.jsonPrimitive?.content }.getOrNull()
        val nestedMsg = runCatching { errEl?.jsonObject?.get("message")?.jsonPrimitive?.content }.getOrNull()
        val nestedCode = runCatching { errEl?.jsonObject?.get("code")?.jsonPrimitive?.content }.getOrNull()
        val topMsg = runCatching { root["message"]?.jsonPrimitive?.content }.getOrNull()
        listOfNotNull(direct, nestedMsg, nestedCode, topMsg).filter { it.isNotBlank() }
    }.getOrNull().orEmpty()

    for (rawCandidate in candidates) {
        val normalized = rawCandidate.trim().lowercase(java.util.Locale.ROOT)
        when {
            normalized in SAFE_DISPATCH_ERROR_CODES -> return normalized
            "no corresponde a un paciente habilitado" in normalized -> return "dispatch_patient_role_required"
            "selecciona tu país de atención" in normalized -> return "care_country_or_patient_profile_required"
            "cpf inválido" in normalized -> return "pharmacy_error_cpf_checksum"
        }
    }
    return null
}

private val SAFE_DISPATCH_ERROR_CODES = setOf(
    "lgpd_consent_required",
    "patient_inactive_or_country_mismatch",
    "care_country_required_or_mismatched",
    "care_country_dispatch_mismatch",
    "care_country_or_patient_profile_required",
    "invalid_mobile_session",
    "mobile_session_conflicts_with_cookie_session",
    "no_doctors_available_now",
    "pharmacy_express_payments_disabled",
    "global_pix_mp_payments_disabled",
    "jordan_checkout_not_ready",
    "pharmacy_dispatch_pricing_not_configured",
    "pharmacy_checkout_guest_security_not_configured",
    "patient_consent_persistence_failed",
    "doctor_availability_unavailable",
    "guest_token_not_configured",
    "guest_queue_recovery_unavailable",
    "referral_code_not_found",
    "referral_code_invalid",
    "dispatch_request_failed",
    "mercadopago_access_not_configured",
    "pharmacy_checkout_not_enabled",
    "pharmacy_commercial_channel_paused",
    "pharmacy_financial_rail_unavailable",
    "pharmacy_country_quote_not_verified",
    "pharmacy_payment_request_not_payable",
    "pharmacy_request_token_required",
    "checkout_already_initializing",
    "checkout_requires_manual_reconciliation",
    "checkout_provider_unavailable",
    "pharmacy_checkout_unavailable",
    "argentina_checkout_broker_unavailable",
    "argentina_checkout_reconciliation_unavailable",
    "invalid_bricks_idempotency_key",
    "invalid_bricks_payment_data",
    "pharmacy_bricks_available_for_ar_general_only",
    "pharmacy_bricks_payment_unavailable",
    "pharmacy_quote_price_changed",
    "billing_currency_conflict",
)
