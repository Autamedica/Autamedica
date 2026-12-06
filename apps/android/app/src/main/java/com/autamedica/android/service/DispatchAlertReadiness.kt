package com.autamedica.android.service

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import timber.log.Timber

/**
 * Snapshot of OS-level alert prerequisites required for reliable incoming
 * pharmacy-dispatch alerts when the screen is off or the app is backgrounded.
 */
data class DispatchAlertReadinessStatus(
    val notificationsEnabled: Boolean,
    val canUseFullScreenIntent: Boolean,
    val ignoringBatteryOptimizations: Boolean,
) {
    val needsAttention: Boolean
        get() = !notificationsEnabled || !canUseFullScreenIntent || !ignoringBatteryOptimizations
}

/**
 * Inspects OS permissions/power policies that can delay or suppress incoming
 * on-duty dispatch alerts (Android 14+ full-screen intent permission,
 * notifications disabled, or battery/Doze restrictions on OEM ROMs like MIUI).
 *
 * Uses only standard Android settings intents — zero extra manifest permissions.
 */
object DispatchAlertReadiness {

    fun inspect(context: Context): DispatchAlertReadinessStatus {
        val appContext = context.applicationContext ?: context
        val notificationsEnabled = runCatching {
            NotificationManagerCompat.from(appContext).areNotificationsEnabled()
        }.getOrDefault(true)

        val canUseFullScreenIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            runCatching {
                appContext.getSystemService(NotificationManager::class.java)
                    ?.canUseFullScreenIntent()
                    ?: true
            }.getOrDefault(true)
        } else {
            true
        }

        val ignoringBatteryOptimizations = runCatching {
            appContext.getSystemService(PowerManager::class.java)
                ?.isIgnoringBatteryOptimizations(appContext.packageName)
                ?: true
        }.getOrDefault(true)

        return DispatchAlertReadinessStatus(
            notificationsEnabled = notificationsEnabled,
            canUseFullScreenIntent = canUseFullScreenIntent,
            ignoringBatteryOptimizations = ignoringBatteryOptimizations,
        )
    }

    fun buildSettingsIntent(
        context: Context,
        status: DispatchAlertReadinessStatus,
    ): Intent {
        val packageUri = Uri.fromParts("package", context.packageName, null)
        val intent = when {
            !status.notificationsEnabled -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            }
            !status.canUseFullScreenIntent &&
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> {
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, packageUri)
            }
            !status.ignoringBatteryOptimizations -> {
                Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            }
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
        }
        return intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    fun openSettings(context: Context, status: DispatchAlertReadinessStatus) {
        val primary = buildSettingsIntent(context, status)
        val launched = runCatching {
            context.startActivity(primary)
            true
        }.getOrDefault(false)

        if (!launched) {
            runCatching {
                val fallback = Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", context.packageName, null),
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(fallback)
            }.onFailure { error ->
                Timber.w(error, "[DispatchAlertReadiness] Could not open system alert settings")
            }
        }
    }
}
