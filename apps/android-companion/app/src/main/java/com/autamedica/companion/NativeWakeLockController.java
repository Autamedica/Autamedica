package com.autamedica.companion;

import android.content.Context;
import android.os.PowerManager;

import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Capability 2: Dedicated bounded, auto-expiring, queryable WakeLock controller (#1322).
 *
 * Separate from CompanionRuntimeService's internal FGS wake-lock and ScreenWakeController so
 * explicit Bridge acquire/release/status calls are deterministic and automatically release on expiry.
 */
final class NativeWakeLockController {
    private static final Object LOCK = new Object();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "native-wakelock-timer");
        t.setDaemon(true);
        return t;
    });

    private PowerManager.WakeLock activeLock;
    private ScheduledFuture<?> expiryTask;
    private String activeLevel = "partial";
    private String activeTag = "default";
    private long acquiredAtMs;
    private long durationMs;
    private long expiresAtMs;
    private int acquireCount;

    @SuppressWarnings("deprecation")
    JSONObject acquire(Context context, long requestedDurationMs, String rawLevel, String rawTag) throws Exception {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm == null) {
            return null;
        }
        long clampedMs = NativeCapabilityPolicy.clampWakeLockDurationMs(requestedDurationMs);
        String level = NativeCapabilityPolicy.normalizeWakeLockLevel(rawLevel);
        String tag = NativeCapabilityPolicy.sanitizeWakeLockTag(rawTag);
        int flags = "screen".equals(level)
            ? (PowerManager.SCREEN_DIM_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE)
            : PowerManager.PARTIAL_WAKE_LOCK;

        long nowMs = System.currentTimeMillis();
        synchronized (LOCK) {
            releaseLocked();
            PowerManager.WakeLock wl = pm.newWakeLock(flags, "AutamedicaCompanion:Native:" + tag);
            wl.setReferenceCounted(false);
            wl.acquire(clampedMs);
            activeLock = wl;
            activeLevel = level;
            activeTag = tag;
            acquiredAtMs = nowMs;
            durationMs = clampedMs;
            expiresAtMs = nowMs + clampedMs;
            acquireCount++;
            final PowerManager.WakeLock expectedLock = wl;
            expiryTask = scheduler.schedule(() -> autoReleaseIfMatching(expectedLock), clampedMs, TimeUnit.MILLISECONDS);
            return buildStatusLocked(nowMs);
        }
    }

    JSONObject release() throws Exception {
        long nowMs = System.currentTimeMillis();
        synchronized (LOCK) {
            boolean wasHeld = isHeldLocked(nowMs);
            releaseLocked();
            JSONObject status = buildStatusLocked(nowMs);
            status.put("wasHeld", wasHeld);
            status.put("released", true);
            return status;
        }
    }

    JSONObject status() throws Exception {
        long nowMs = System.currentTimeMillis();
        synchronized (LOCK) {
            if (activeLock != null && !isHeldLocked(nowMs)) {
                releaseLocked();
            }
            return buildStatusLocked(nowMs);
        }
    }

    void shutdown() {
        synchronized (LOCK) {
            releaseLocked();
        }
    }

    private void autoReleaseIfMatching(PowerManager.WakeLock expectedLock) {
        synchronized (LOCK) {
            if (activeLock == expectedLock) {
                releaseLocked();
            }
        }
    }

    private boolean isHeldLocked(long nowMs) {
        if (activeLock == null) return false;
        if (expiresAtMs > 0L && nowMs >= expiresAtMs) return false;
        try {
            return activeLock.isHeld();
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private void releaseLocked() {
        if (expiryTask != null) {
            expiryTask.cancel(false);
            expiryTask = null;
        }
        if (activeLock != null) {
            try {
                if (activeLock.isHeld()) {
                    activeLock.release();
                }
            } catch (RuntimeException ignored) {
                // Already auto-released by PowerManager timeout.
            }
            activeLock = null;
        }
        acquiredAtMs = 0L;
        durationMs = 0L;
        expiresAtMs = 0L;
    }

    private JSONObject buildStatusLocked(long nowMs) throws Exception {
        boolean held = isHeldLocked(nowMs);
        long remainingMs = held ? Math.max(0L, expiresAtMs - nowMs) : 0L;
        return new JSONObject()
            .put("ok", true)
            .put("capability", NativeCapabilityPolicy.CAP_WAKELOCK)
            .put("held", held)
            .put("level", held ? activeLevel : "")
            .put("tag", held ? activeTag : "")
            .put("acquiredAtMs", held ? acquiredAtMs : 0L)
            .put("durationMs", held ? durationMs : 0L)
            .put("expiresAtMs", held ? expiresAtMs : 0L)
            .put("remainingMs", remainingMs)
            .put("acquireCount", acquireCount)
            .put("maxDurationMs", NativeCapabilityPolicy.WAKELOCK_MAX_MS);
    }
}
