package com.autamedica.android.data.remote

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.withTimeoutOrNull

/** Returns a Supabase session user only when an authenticated JWT is active. */
internal fun SupabaseClient.currentAuthenticatedUserIdOrNull(): String? {
    val session = auth.currentSessionOrNull() ?: return null
    if (session.accessToken.isBlank()) return null
    return session.user?.id?.takeIf { it.isNotBlank() }
}

/**
 * Awaits Supabase auth initialization (critical when FCM wakes a cold-started
 * process in the background) and returns the authenticated user ID only if a
 * non-blank JWT is active.
 */
internal suspend fun SupabaseClient.awaitAuthenticatedUserIdOrNull(
    timeoutMs: Long = 4_000L,
): String? {
    if (currentAuthenticatedUserIdOrNull() == null) {
        runCatching {
            withTimeoutOrNull(timeoutMs) {
                auth.awaitInitialization()
            }
        }
    }
    return currentAuthenticatedUserIdOrNull()
}
