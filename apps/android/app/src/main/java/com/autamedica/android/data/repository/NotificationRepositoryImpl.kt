package com.autamedica.android.data.repository

import android.content.Context
import com.autamedica.android.data.local.SecurePreferences
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.NotificationPreferences
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.PushPayload
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.data.remote.currentAuthenticatedUserIdOrNull
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.service.NotificationHelper
import com.google.firebase.messaging.FirebaseMessaging
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.postgrest.query.filter.FilterOperator
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.RealtimeChannel
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import timber.log.Timber
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class NotificationRepositoryImpl @Inject constructor(
    @ApplicationContext private val context: Context,
    private val supabaseClient: SupabaseClient,
    private val authRepository: AuthRepository,
    private val securePreferences: SecurePreferences,
    @IoDispatcher private val ioDispatcher: CoroutineDispatcher,
) : NotificationRepository {

    private val scopeErrorHandler = CoroutineExceptionHandler { _, throwable ->
        SecureLog.warn("[Notifications] Background coroutine error", throwable)
    }
    private val repositoryScope = CoroutineScope(SupervisorJob() + ioDispatcher + scopeErrorHandler)
    private val fcmRegistrationMutex = Mutex()
    private var fcmSyncJob: Job? = null

    internal var fcmTokenFetcher: suspend () -> String? = {
        withTimeout(FCM_TOKEN_FETCH_TIMEOUT_MS) {
            FirebaseMessaging.getInstance().token.await()
        }
    }
    internal var nowMillisProvider: () -> Long = { System.currentTimeMillis() }

    init {
        repositoryScope.launch {
            authRepository.observeSession().collectLatest { user ->
                val sessionUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
                if (user == null || user.id != sessionUserId) return@collectLatest
                val pendingToken = securePreferences.getString(KEY_PENDING_FCM_TOKEN)
                    ?.takeIf { it.isNotBlank() }
                if (pendingToken != null) {
                    registerFcmToken(pendingToken)
                } else {
                    refreshFcmToken(force = false)
                }
            }
        }
    }

    private val _notifications = MutableStateFlow<List<PortalNotification>>(emptyList())
    private val _unreadCount = MutableStateFlow(0)

    private var realtimeChannel: RealtimeChannel? = null

    override fun observeNotifications(): StateFlow<List<PortalNotification>> = _notifications.asStateFlow()

    override fun observeUnreadCount(): StateFlow<Int> = _unreadCount.asStateFlow()

    override suspend fun registerFcmToken(token: String): Result<Unit> = withContext(ioDispatcher) {
        fcmRegistrationMutex.withLock {
            runCatching {
                require(token.isNotBlank()) { "Missing FCM token" }
                securePreferences.putString(KEY_PENDING_FCM_TOKEN, token)
                val userId = supabaseClient.currentAuthenticatedUserIdOrNull()
                    ?: return@runCatching Unit

                val persistedToken = supabaseClient.postgrest
                    .from("profiles")
                    .update(FcmTokenDto(fcmToken = token, platform = "android")) {
                        filter { eq("user_id", userId) }
                        select(Columns.list("fcm_token", "device_platform"))
                    }
                    .decodeSingleOrNull<FcmTokenDto>()

                check(persistedToken?.fcmToken == token && persistedToken.platform == "android") {
                    "Supabase did not confirm persistence of the active FCM token"
                }
                securePreferences.putString(KEY_FCM_TOKEN, token)
                securePreferences.putString(KEY_FCM_TOKEN_USER_ID, userId)
                securePreferences.putString(KEY_FCM_TOKEN_SYNCED_AT_MS, nowMillisProvider().toString())
                securePreferences.remove(KEY_PENDING_FCM_TOKEN)
                Timber.d("[Notifications] FCM token registered (active=1/1)")
                Unit
            }.onFailure { error ->
                if (error is CancellationException) throw error
                SecureLog.error("[Notifications] Failed to register FCM token", error)
            }
        }
    }

    override suspend fun refreshFcmToken(force: Boolean): Result<Unit> = withContext(ioDispatcher) {
        val userId = supabaseClient.currentAuthenticatedUserIdOrNull()
            ?: return@withContext Result.success(Unit)

        val token = try {
            fcmTokenFetcher()?.trim()?.takeIf { it.isNotBlank() }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            SecureLog.warn("[Notifications] Failed to fetch current FCM token", error)
            return@withContext Result.failure(error)
        } ?: return@withContext Result.failure(IllegalStateException("Missing FCM token"))

        val cachedToken = securePreferences.getString(KEY_FCM_TOKEN)?.takeIf { it.isNotBlank() }
        val pendingToken = securePreferences.getString(KEY_PENDING_FCM_TOKEN)?.takeIf { it.isNotBlank() }
        val syncedUserId = securePreferences.getString(KEY_FCM_TOKEN_USER_ID)
        val syncedAtMs = securePreferences.getString(KEY_FCM_TOKEN_SYNCED_AT_MS)?.toLongOrNull()
        val isStale = syncedAtMs == null || (nowMillisProvider() - syncedAtMs) >= FCM_REFRESH_INTERVAL_MS

        val needsRemoteSync = force ||
            cachedToken != token ||
            pendingToken != null ||
            syncedUserId != userId ||
            isStale

        if (!needsRemoteSync) {
            return@withContext Result.success(Unit)
        }

        registerFcmToken(token)
    }

    override fun scheduleFcmTokenSync(force: Boolean) {
        fcmSyncJob?.cancel()
        fcmSyncJob = repositoryScope.launch {
            for (attempt in 0 until FCM_SYNC_MAX_ATTEMPTS) {
                if (!isActive) return@launch
                val result = refreshFcmToken(force = force || attempt > 0)
                if (result.isSuccess) return@launch
                if (attempt < FCM_SYNC_MAX_ATTEMPTS - 1) {
                    delay(FCM_SYNC_INITIAL_RETRY_MS * (1L shl attempt))
                }
            }
        }
    }

    override suspend fun clearFcmToken(): Result<Unit> = withContext(ioDispatcher) {
        fcmSyncJob?.cancel()
        fcmSyncJob = null
        fcmRegistrationMutex.withLock {
            runCatching {
                val userId = supabaseClient.currentAuthenticatedUserIdOrNull()
                var remoteFailure: Throwable? = null
                if (userId != null) {
                    runCatching {
                        supabaseClient.postgrest
                            .from("profiles")
                            .update(FcmTokenDto(fcmToken = null, platform = null)) {
                                filter { eq("user_id", userId) }
                            }
                    }.onFailure { remoteFailure = it }
                }
                securePreferences.remove(KEY_FCM_TOKEN)
                securePreferences.remove(KEY_PENDING_FCM_TOKEN)
                securePreferences.remove(KEY_FCM_TOKEN_USER_ID)
                securePreferences.remove(KEY_FCM_TOKEN_SYNCED_AT_MS)
                realtimeChannel?.let {
                    runCatching { supabaseClient.realtime.removeChannel(it) }
                }
                realtimeChannel = null
                _notifications.value = emptyList()
                _unreadCount.value = 0
                Timber.d("[Notifications] FCM token and channels cleared (active=0/1)")
                remoteFailure?.let { throw it }
                Unit
            }.onFailure { error ->
                if (error is CancellationException) throw error
                SecureLog.error("[Notifications] Failed to clear FCM token", error)
            }
        }
    }

    override fun getCachedToken(): String? =
        securePreferences.getString(KEY_PENDING_FCM_TOKEN)
            ?: securePreferences.getString(KEY_FCM_TOKEN)

    override fun hasActiveFcmToken(): Boolean {
        val syncedToken = securePreferences.getString(KEY_FCM_TOKEN)
            ?.takeIf { it.isNotBlank() }
            ?: return false
        val pendingToken = securePreferences.getString(KEY_PENDING_FCM_TOKEN)
            ?.takeIf { it.isNotBlank() }
        if (pendingToken != null && pendingToken != syncedToken) return false
        val activeUserId = supabaseClient.currentAuthenticatedUserIdOrNull()
            ?: securePreferences.getString(SecurePreferences.KEY_USER_ID)
        val tokenUserId = securePreferences.getString(KEY_FCM_TOKEN_USER_ID)
        return activeUserId.isNullOrBlank() || tokenUserId == activeUserId
    }

    override suspend fun getNotificationPreferences(role: UserRole): Result<NotificationPreferences> =
        withContext(ioDispatcher) {
            runCatching {
                val userId = supabaseClient.currentAuthenticatedUserIdOrNull()
                    ?: throw IllegalStateException("No authenticated session")
                when (role) {
                    UserRole.DOCTOR -> loadDoctorNotificationPreferences(userId)
                    else -> loadPatientNotificationPreferences(userId)
                }
            }.onFailure { error ->
                if (error is CancellationException) throw error
                SecureLog.error("[Notifications] Failed loading notification preferences", error)
            }
        }

    override suspend fun updateNotificationPreferences(
        role: UserRole,
        emailEnabled: Boolean,
        pushEnabled: Boolean,
    ): Result<NotificationPreferences> = withContext(ioDispatcher) {
        runCatching {
            val userId = supabaseClient.currentAuthenticatedUserIdOrNull()
                ?: throw IllegalStateException("No authenticated session")
            val saved = when (role) {
                UserRole.DOCTOR -> saveDoctorNotificationPreferences(
                    userId = userId,
                    emailEnabled = emailEnabled,
                    pushEnabled = pushEnabled,
                )
                else -> savePatientNotificationPreferences(
                    userId = userId,
                    emailEnabled = emailEnabled,
                    pushEnabled = pushEnabled,
                )
            }
            if (saved.pushEnabled) {
                scheduleFcmTokenSync(force = false)
            }
            saved
        }.onFailure { error ->
            if (error is CancellationException) throw error
            SecureLog.error("[Notifications] Failed saving notification preferences", error)
        }
    }

    private suspend fun loadPatientNotificationPreferences(userId: String): NotificationPreferences {
        val row = supabaseClient.postgrest
            .from("patient_notification_preferences")
            .select(Columns.list("email_enabled", "push_enabled")) {
                filter { eq("user_id", userId) }
            }
            .decodeList<PatientNotificationPreferencesDto>()
            .firstOrNull()
        return NotificationPreferences(
            emailEnabled = row?.emailEnabled ?: true,
            pushEnabled = row?.pushEnabled ?: true,
        )
    }

    private suspend fun savePatientNotificationPreferences(
        userId: String,
        emailEnabled: Boolean,
        pushEnabled: Boolean,
    ): NotificationPreferences {
        val nowIso = Instant.now().toString()
        val updated = supabaseClient.postgrest
            .from("patient_notification_preferences")
            .update({
                set("email_enabled", emailEnabled)
                set("push_enabled", pushEnabled)
                set("updated_at", nowIso)
            }) {
                filter { eq("user_id", userId) }
                select(Columns.list("email_enabled", "push_enabled"))
            }
            .decodeList<PatientNotificationPreferencesDto>()
            .firstOrNull()

        val saved = updated ?: supabaseClient.postgrest
            .from("patient_notification_preferences")
            .insert(
                InsertPatientNotificationPreferencesDto(
                    userId = userId,
                    emailEnabled = emailEnabled,
                    pushEnabled = pushEnabled,
                    updatedAt = nowIso,
                ),
            ) {
                select(Columns.list("email_enabled", "push_enabled"))
            }
            .decodeSingle<PatientNotificationPreferencesDto>()

        return NotificationPreferences(
            emailEnabled = saved.emailEnabled,
            pushEnabled = saved.pushEnabled,
        )
    }

    private suspend fun loadDoctorNotificationPreferences(userId: String): NotificationPreferences {
        val doctorId = resolveDoctorId(userId) ?: return NotificationPreferences.defaultsFor(UserRole.DOCTOR)
        val row = supabaseClient.postgrest
            .from("doctor_dispatch_alert_preferences")
            .select(Columns.list("queue_invite_email_enabled", "queue_invite_push_enabled")) {
                filter { eq("doctor_id", doctorId) }
            }
            .decodeList<DoctorNotificationPreferencesDto>()
            .firstOrNull()
        return NotificationPreferences(
            emailEnabled = row?.emailEnabled ?: false,
            pushEnabled = row?.pushEnabled ?: false,
        )
    }

    private suspend fun saveDoctorNotificationPreferences(
        userId: String,
        emailEnabled: Boolean,
        pushEnabled: Boolean,
    ): NotificationPreferences {
        val doctorId = resolveDoctorId(userId)
            ?: throw IllegalStateException("doctor_profile_not_found")
        val nowIso = Instant.now().toString()
        val updated = supabaseClient.postgrest
            .from("doctor_dispatch_alert_preferences")
            .update({
                set("queue_invite_email_enabled", emailEnabled)
                set("queue_invite_push_enabled", pushEnabled)
                set("updated_at", nowIso)
            }) {
                filter {
                    eq("doctor_id", doctorId)
                    eq("user_id", userId)
                }
                select(Columns.list("queue_invite_email_enabled", "queue_invite_push_enabled"))
            }
            .decodeList<DoctorNotificationPreferencesDto>()
            .firstOrNull()

        val saved = updated ?: supabaseClient.postgrest
            .from("doctor_dispatch_alert_preferences")
            .insert(
                InsertDoctorNotificationPreferencesDto(
                    doctorId = doctorId,
                    userId = userId,
                    emailEnabled = emailEnabled,
                    pushEnabled = pushEnabled,
                    updatedAt = nowIso,
                ),
            ) {
                select(Columns.list("queue_invite_email_enabled", "queue_invite_push_enabled"))
            }
            .decodeSingle<DoctorNotificationPreferencesDto>()

        return NotificationPreferences(
            emailEnabled = saved.emailEnabled,
            pushEnabled = saved.pushEnabled,
        )
    }

    private suspend fun resolveDoctorId(userId: String): String? =
        supabaseClient.postgrest
            .from("doctors")
            .select(Columns.list("id")) {
                filter { eq("user_id", userId) }
            }
            .decodeList<DoctorIdLookupDto>()
            .firstOrNull()
            ?.id
            ?.takeIf { it.isNotBlank() }

    override suspend fun getNotifications(limit: Int): Result<List<PortalNotification>> = withContext(ioDispatcher) {
        runCatching {
            val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)
                ?: return@runCatching emptyList()

            // An empty successful response is authoritative: no invented messages
            // and no stale inbox content from a previous fetch. Only a network
            // failure may fall back to the in-memory cache.
            val remoteResult = runCatching {
                supabaseClient.postgrest
                    .from("portal_notifications")
                    .select {
                        filter {
                            eq("user_id", userId)
                        }
                        order(column = "created_at", order = Order.DESCENDING)
                        limit(limit.toLong())
                    }
                    .decodeList<PortalNotification>()
            }.onFailure { error ->
                SecureLog.warn("[Notifications] Failed to query portal_notifications, retaining cached messages", error)
            }

            val finalNotifications = resolvePortalInbox(remoteResult, _notifications.value)

            _notifications.value = finalNotifications
            _unreadCount.value = finalNotifications.count { !it.isRead }
            finalNotifications
        }.onFailure {
            SecureLog.error("[Notifications] Error getting notifications", it)
        }
    }

    override suspend fun markAsRead(id: String): Result<Unit> = withContext(ioDispatcher) {
        runCatching {
            val nowStr = Instant.now().toString()
            _notifications.update { currentList ->
                currentList.map { item ->
                    if (item.id == id) item.copy(readAt = nowStr) else item
                }
            }
            _unreadCount.value = _notifications.value.count { !it.isRead }

            runCatching {
                supabaseClient.postgrest
                    .from("portal_notifications")
                    .update(mapOf("read_at" to nowStr)) {
                        filter { eq("id", id) }
                    }
            }.onFailure {
                SecureLog.warn("[Notifications] Could not sync markAsRead to Supabase", it)
            }
            Unit
        }
    }

    override suspend fun markAllAsRead(): Result<Unit> = withContext(ioDispatcher) {
        runCatching {
            val nowStr = Instant.now().toString()
            val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID)

            _notifications.update { currentList ->
                currentList.map { it.copy(readAt = it.readAt ?: nowStr) }
            }
            _unreadCount.value = 0

            if (userId != null) {
                runCatching {
                    supabaseClient.postgrest
                        .from("portal_notifications")
                        .update(mapOf("read_at" to nowStr)) {
                            filter {
                                eq("user_id", userId)
                                exact("read_at", null)
                            }
                        }
                }.onFailure {
                    SecureLog.warn("[Notifications] Could not sync markAllAsRead to Supabase", it)
                }
            }
            Unit
        }
    }

    override suspend fun startRealtimeListener() {
        val userId = securePreferences.getString(SecurePreferences.KEY_USER_ID) ?: return
        if (realtimeChannel != null) return

        repositoryScope.launch {
            runCatching {
                val channel = supabaseClient.channel("portal-notifs-$userId")
                val changeFlow = channel.postgresChangeFlow<PostgresAction>(schema = "public") {
                    table = "portal_notifications"
                    filter("user_id", FilterOperator.EQ, userId)
                }

                channel.subscribe()
                realtimeChannel = channel
                Timber.d("[Notifications] Realtime channel subscribed for user $userId")

                changeFlow.collect { action ->
                    when (action) {
                        is PostgresAction.Insert -> {
                            val record = action.record
                            // Without a server ID, a Realtime event cannot be deduplicated.
                            val id = record["id"]?.jsonPrimitive?.content
                                ?.takeIf { it.isNotBlank() } ?: return@collect
                            val title = record["title"]?.jsonPrimitive?.content ?: "AutaMedica"
                            val body = record["body"]?.jsonPrimitive?.content ?: ""
                            val category = record["category"]?.jsonPrimitive?.content ?: "appointment"
                            val type = record["type"]?.jsonPrimitive?.content ?: "general"
                            val actionUrl = record["action_url"]?.jsonPrimitive?.content
                            val actionLabel = record["action_label"]?.jsonPrimitive?.content

                            val newNotification = PortalNotification(
                                id = id,
                                userId = userId,
                                audience = record["audience"]?.jsonPrimitive?.content,
                                category = category,
                                type = type,
                                title = title,
                                body = body,
                                actionUrl = actionUrl,
                                actionLabel = actionLabel,
                                readAt = record["read_at"]?.jsonPrimitive?.contentOrNull,
                                createdAt = Instant.now().toString(),
                            )

                            // Replayed INSERT events (or a concurrent inbox refresh)
                            // must never increase the badge or display a second toast.
                            _notifications.update { current ->
                                addPortalNotificationIfNew(current, newNotification)
                            }
                            _unreadCount.value = _notifications.value.count { !it.isRead }
                            // Realtime updates only the in-app inbox and badge. FCM is the
                            // sole owner of Android system notifications; never duplicate here.
                        }
                        is PostgresAction.Update -> {
                            getNotifications()
                        }
                        else -> Unit
                    }
                }
            }.onFailure {
                SecureLog.error("[Notifications] Failed realtime subscription", it)
            }
        }
    }

    override fun showLocalNotification(
        title: String,
        body: String,
        category: String,
        deepLink: String?,
    ) {
        val notifType = when (category.lowercase()) {
            "appointment" -> NotificationType.APPOINTMENT_NEW
            "chat", "message" -> NotificationType.MESSAGE_NEW
            "prescription" -> NotificationType.PRESCRIPTION_READY
            "call" -> NotificationType.CALL_STARTED
            else -> NotificationType.GENERAL
        }

        val payload = PushPayload(
            type = notifType,
            title = title,
            body = body,
            deepLink = deepLink,
        )

        // Purely an Android system notification. Persisting a new row here
        // would trigger PostgresAction.Insert and recurse indefinitely.
        // portal_notifications is written by the authorized backend only.
        NotificationHelper.show(context, payload)
    }

    companion object {
        private const val KEY_FCM_TOKEN = "fcm_token"
        private const val KEY_PENDING_FCM_TOKEN = "fcm_token_pending_registration"
        private const val KEY_FCM_TOKEN_USER_ID = "fcm_token_user_id"
        private const val KEY_FCM_TOKEN_SYNCED_AT_MS = "fcm_token_synced_at_ms"
        private const val FCM_TOKEN_FETCH_TIMEOUT_MS = 10_000L
        internal const val FCM_REFRESH_INTERVAL_MS = 6L * 60L * 60L * 1000L
        private const val FCM_SYNC_MAX_ATTEMPTS = 3
        private const val FCM_SYNC_INITIAL_RETRY_MS = 1_500L
    }
}

@Serializable
private data class FcmTokenDto(
    @SerialName("fcm_token") val fcmToken: String?,
    @SerialName("device_platform") val platform: String?,
)

@Serializable
private data class PatientNotificationPreferencesDto(
    @SerialName("email_enabled") val emailEnabled: Boolean = true,
    @SerialName("push_enabled") val pushEnabled: Boolean = true,
)

@Serializable
private data class InsertPatientNotificationPreferencesDto(
    @SerialName("user_id") val userId: String,
    @SerialName("email_enabled") val emailEnabled: Boolean,
    @SerialName("push_enabled") val pushEnabled: Boolean,
    @SerialName("updated_at") val updatedAt: String,
)

@Serializable
private data class DoctorIdLookupDto(
    val id: String,
)

@Serializable
private data class DoctorNotificationPreferencesDto(
    @SerialName("queue_invite_email_enabled") val emailEnabled: Boolean = false,
    @SerialName("queue_invite_push_enabled") val pushEnabled: Boolean = false,
)

@Serializable
private data class InsertDoctorNotificationPreferencesDto(
    @SerialName("doctor_id") val doctorId: String,
    @SerialName("user_id") val userId: String,
    @SerialName("queue_invite_email_enabled") val emailEnabled: Boolean,
    @SerialName("queue_invite_push_enabled") val pushEnabled: Boolean,
    @SerialName("updated_at") val updatedAt: String,
)
