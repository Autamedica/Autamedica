package com.autamedica.companion;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.PowerManager;

/**
 * Screen wake support for POST /v1/wake (#1112).
 *
 * Android does not expose "turn the screen on" as an accessibility global action. The sanctioned
 * path for a normal app is a screen wake lock with ACQUIRE_CAUSES_WAKEUP (normal WAKE_LOCK
 * permission) plus, when OEM firmware (MIUI) ignores it, a transient {@link WakeActivity} with
 * showWhenLocked/turnScreenOn. It never dismisses a secure keyguard.
 */
final class ScreenWakeController {
    static final long DEFAULT_HOLD_MS = 10_000L;
    static final long MIN_HOLD_MS = 1_000L;
    static final long MAX_HOLD_MS = 60_000L;
    private static final String WAKE_LOCK_TAG = "autamedica:companion-wake";
    private static final Object LOCK = new Object();
    private static PowerManager.WakeLock screenWakeLock;

    private ScreenWakeController() {}

    static long clampHoldMs(long raw) {
        if (raw <= 0) return DEFAULT_HOLD_MS;
        return Math.max(MIN_HOLD_MS, Math.min(MAX_HOLD_MS, raw));
    }

    /** Normalizes the "activity" argument: auto (only if still off), always, never. */
    static String normalizeActivityMode(Object raw) {
        if (raw instanceof Boolean) return ((Boolean) raw) ? "always" : "never";
        if (raw == null) return "auto";
        String v = String.valueOf(raw).trim().toLowerCase(java.util.Locale.ROOT);
        if ("always".equals(v) || "true".equals(v) || "1".equals(v)) return "always";
        if ("never".equals(v) || "false".equals(v) || "0".equals(v)) return "never";
        return "auto";
    }

    static boolean isAvailable(Context context) {
        return context.checkSelfPermission(Manifest.permission.WAKE_LOCK) == PackageManager.PERMISSION_GRANTED
            && context.getSystemService(Context.POWER_SERVICE) != null;
    }

    static boolean isWakeLockHeld() {
        synchronized (LOCK) {
            return screenWakeLock != null && screenWakeLock.isHeld();
        }
    }

    /**
     * Acquires (or replaces) a timed full-brightness wake lock that turns the screen on.
     * SCREEN_BRIGHT_WAKE_LOCK is deprecated for keeping the screen on from apps, but it is still the
     * only wake-lock level that honours ACQUIRE_CAUSES_WAKEUP for a background service.
     */
    @SuppressWarnings("deprecation")
    static void acquireScreenWakeLock(Context context, long holdMs) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm == null) throw new IllegalStateException("PowerManager unavailable");
        synchronized (LOCK) {
            if (screenWakeLock != null && screenWakeLock.isHeld()) {
                try { screenWakeLock.release(); } catch (RuntimeException ignored) {}
            }
            PowerManager.WakeLock wl = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                    | PowerManager.ACQUIRE_CAUSES_WAKEUP
                    | PowerManager.ON_AFTER_RELEASE,
                WAKE_LOCK_TAG);
            wl.setReferenceCounted(false);
            wl.acquire(clampHoldMs(holdMs));
            screenWakeLock = wl;
        }
    }

    static Intent buildWakeActivityIntent(Context context, long holdMs) {
        Intent intent = new Intent(context, WakeActivity.class);
        intent.putExtra(WakeActivity.EXTRA_HOLD_MS, clampHoldMs(holdMs));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
            | Intent.FLAG_ACTIVITY_NO_ANIMATION
            | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        return intent;
    }
}
