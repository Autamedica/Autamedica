package com.autamedica.android.data.local

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Encrypted key-value store backed by Jetpack Security Crypto.
 *
 * TODO: Track migration from deprecated EncryptedSharedPreferences to DataStore + Android Keystore
 * with a verified migration path that preserves existing persisted session keys.
 */
@Singleton
class SecurePreferences @Inject constructor(
    @ApplicationContext context: Context,
) {
    private val prefs: SharedPreferences

    init {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        prefs = EncryptedSharedPreferences.create(
            context,
            "autamedica_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    fun getString(key: String): String? = prefs.getString(key, null)

    fun putString(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }

    fun remove(key: String) {
        prefs.edit().remove(key).apply()
    }

    // A hint for background notifications only. Foreground care always reloads from the server.
    fun notificationCountry(): String? =
        if (getString(KEY_USER_ROLE) == "patient" && getString(KEY_USER_ID) == getString("market_owner")) {
            getString("market_country")
        } else null

    fun saveNotificationCountry(owner: String?, country: String?) {
        prefs.edit().putString("market_owner", owner).putString("market_country", country).apply()
    }

    fun clear() {
        prefs.edit().clear().apply()
    }

    companion object {
        const val KEY_USER_ID = "user_id"
        const val KEY_USER_ROLE = "user_role"
    }
}
