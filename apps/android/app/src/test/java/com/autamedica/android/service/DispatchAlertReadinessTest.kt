package com.autamedica.android.service

import android.app.Application
import android.provider.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class DispatchAlertReadinessTest {

    private val context: Application = RuntimeEnvironment.getApplication()

    @Test
    fun needsAttentionIsFalseOnlyWhenAllPrerequisitesAreSatisfied() {
        val allGood = DispatchAlertReadinessStatus(
            notificationsEnabled = true,
            canUseFullScreenIntent = true,
            ignoringBatteryOptimizations = true,
        )
        assertFalse(allGood.needsAttention)

        assertTrue(allGood.copy(notificationsEnabled = false).needsAttention)
        assertTrue(allGood.copy(canUseFullScreenIntent = false).needsAttention)
        assertTrue(allGood.copy(ignoringBatteryOptimizations = false).needsAttention)
    }

    @Test
    fun buildSettingsIntentPrioritizesNotificationsThenFullScreenThenBattery() {
        val noNotifications = DispatchAlertReadiness.buildSettingsIntent(
            context,
            DispatchAlertReadinessStatus(
                notificationsEnabled = false,
                canUseFullScreenIntent = false,
                ignoringBatteryOptimizations = false,
            ),
        )
        assertEquals(Settings.ACTION_APP_NOTIFICATION_SETTINGS, noNotifications.action)
        assertEquals(context.packageName, noNotifications.getStringExtra(Settings.EXTRA_APP_PACKAGE))

        val noFullScreen = DispatchAlertReadiness.buildSettingsIntent(
            context,
            DispatchAlertReadinessStatus(
                notificationsEnabled = true,
                canUseFullScreenIntent = false,
                ignoringBatteryOptimizations = false,
            ),
        )
        assertEquals(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, noFullScreen.action)
        assertEquals("package:${context.packageName}", noFullScreen.dataString)

        val batteryRestricted = DispatchAlertReadiness.buildSettingsIntent(
            context,
            DispatchAlertReadinessStatus(
                notificationsEnabled = true,
                canUseFullScreenIntent = true,
                ignoringBatteryOptimizations = false,
            ),
        )
        assertEquals(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS, batteryRestricted.action)

        val allGood = DispatchAlertReadiness.buildSettingsIntent(
            context,
            DispatchAlertReadinessStatus(
                notificationsEnabled = true,
                canUseFullScreenIntent = true,
                ignoringBatteryOptimizations = true,
            ),
        )
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, allGood.action)
    }
}
