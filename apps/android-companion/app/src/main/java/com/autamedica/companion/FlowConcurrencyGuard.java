package com.autamedica.companion;

import java.util.Locale;

/**
 * Pure-Java concurrency, screen-state, and user-intervention guard for template runs (#1090).
 *
 * - Never fights the user for the screen: if an unexpected package switch or an external
 *   click/touch/scroll occurs outside an active own-action window, pauses immediately.
 * - Compatible with #1086 (restricted app mode): if Accessibility is turned off, returns
 *   ACCESSIBILITY_UNAVAILABLE cleanly without ever trying to re-enable it.
 */
final class FlowConcurrencyGuard {
    static final int EVENT_TYPE_VIEW_CLICKED = 0x00000001;
    static final int EVENT_TYPE_WINDOW_STATE_CHANGED = 0x00000020;
    static final int EVENT_TYPE_VIEW_SCROLLED = 0x00001000;
    static final int EVENT_TYPE_TOUCH_INTERACTION_START = 0x00100000;

    private static final String[] IME_KEYWORDS = {
        "inputmethod", "gboard", "latin", "swiftkey", "honeyboard", "sogou", "baidu"
    };

    enum CheckResult {
        OK,
        ACCESSIBILITY_UNAVAILABLE,
        STOPPED_BY_USER_OR_BRIDGE,
        PAUSED_USER_INTERACTION,
        SCREEN_LOCKED_OR_OFF
    }

    private final Object lock = new Object();
    private String expectedPackage = "";
    private boolean monitoring;
    private long ownActionUntilMs;
    private long ownScrollUntilMs;
    private boolean stopRequested;
    private boolean pausedByUser;
    private String pauseReason = "";
    private int pausedAtStep = -1;
    private String stopSource = "";

    void startMonitoring(String expectedPackage) {
        synchronized (lock) {
            this.expectedPackage = TemplateModel.safe(expectedPackage);
            this.monitoring = true;
            this.ownActionUntilMs = 0L;
            this.ownScrollUntilMs = 0L;
            this.stopRequested = false;
            this.pausedByUser = false;
            this.pauseReason = "";
            this.pausedAtStep = -1;
            this.stopSource = "";
        }
    }

    void stopMonitoring() {
        synchronized (lock) {
            this.monitoring = false;
            this.ownActionUntilMs = 0L;
            this.ownScrollUntilMs = 0L;
        }
    }

    void updateExpectedPackage(String newExpectedPackage) {
        synchronized (lock) {
            this.expectedPackage = TemplateModel.safe(newExpectedPackage).trim();
        }
    }

    void beginOwnAction(long nowMs, long windowMs) {
        synchronized (lock) {
            long clamped = Math.max(0L, Math.min(5_000L, windowMs));
            this.ownActionUntilMs = Math.max(this.ownActionUntilMs, nowMs + clamped);
        }
    }

    void endOwnAction(long nowMs) {
        synchronized (lock) {
            // Keep a minimal post-dispatch settling grace window (120ms) for queued a11y events.
            this.ownActionUntilMs = Math.min(this.ownActionUntilMs, nowMs + 120L);
        }
    }

    void beginOwnScroll(long nowMs, long windowMs) {
        synchronized (lock) {
            long clamped = Math.max(0L, Math.min(5_000L, windowMs));
            this.ownActionUntilMs = Math.max(this.ownActionUntilMs, nowMs + clamped);
            this.ownScrollUntilMs = Math.max(this.ownScrollUntilMs, nowMs + clamped);
        }
    }

    void endOwnScroll(long nowMs) {
        synchronized (lock) {
            // Keep touch/click guard tight (120ms), but allow 1200ms for async RecyclerView scroll-settle events.
            this.ownActionUntilMs = Math.min(this.ownActionUntilMs, nowMs + 120L);
            this.ownScrollUntilMs = nowMs + 1_200L;
        }
    }

    void requestStop(String source) {
        synchronized (lock) {
            this.stopRequested = true;
            this.stopSource = TemplateModel.safe(source).isEmpty() ? "remote_bridge" : source.trim();
            if (this.pauseReason.isEmpty()) {
                this.pauseReason = "stopped:" + this.stopSource;
            }
        }
    }

    void onExternalAccessibilityEvent(int eventType, String packageName, String windowClass, long nowMs) {
        synchronized (lock) {
            if (!monitoring || stopRequested || pausedByUser) return;
            String pkg = TemplateModel.safe(packageName).trim();
            if (isIgnoredPackage(pkg)) return;

            if (eventType == EVENT_TYPE_WINDOW_STATE_CHANGED
                    && !expectedPackage.isEmpty()
                    && !pkg.isEmpty()
                    && !pkg.equals(expectedPackage)) {
                pausedByUser = true;
                pauseReason = "unexpected_window_switch:" + pkg;
                return;
            }

            if (eventType == EVENT_TYPE_VIEW_SCROLLED) {
                long scrollDeadline = Math.max(ownActionUntilMs, ownScrollUntilMs);
                if (nowMs > scrollDeadline) {
                    pausedByUser = true;
                    pauseReason = "user_interaction_detected";
                }
                return;
            }

            boolean isUserTouchOrClick = eventType == EVENT_TYPE_VIEW_CLICKED
                || eventType == EVENT_TYPE_TOUCH_INTERACTION_START;
            if (isUserTouchOrClick && nowMs > ownActionUntilMs) {
                pausedByUser = true;
                pauseReason = "user_interaction_detected";
            }
        }
    }

    CheckResult checkPreStep(
            int stepIndex,
            boolean accessibilityConnected,
            boolean screenInteractive,
            boolean deviceLocked) {
        synchronized (lock) {
            if (stopRequested) {
                if (pausedAtStep < 0) pausedAtStep = stepIndex;
                return CheckResult.STOPPED_BY_USER_OR_BRIDGE;
            }
            if (!accessibilityConnected) {
                if (pausedAtStep < 0) pausedAtStep = stepIndex;
                pauseReason = "accessibility_unavailable";
                return CheckResult.ACCESSIBILITY_UNAVAILABLE;
            }
            if (pausedByUser) {
                if (pausedAtStep < 0) pausedAtStep = stepIndex;
                return CheckResult.PAUSED_USER_INTERACTION;
            }
            if (!screenInteractive || deviceLocked) {
                if (pausedAtStep < 0) pausedAtStep = stepIndex;
                pauseReason = deviceLocked ? "device_locked" : "screen_off";
                return CheckResult.SCREEN_LOCKED_OR_OFF;
            }
            return CheckResult.OK;
        }
    }

    boolean isPausedOrStopped() {
        synchronized (lock) {
            return stopRequested || pausedByUser;
        }
    }

    String getPauseReason() {
        synchronized (lock) {
            return pauseReason;
        }
    }

    int getPausedAtStep() {
        synchronized (lock) {
            return pausedAtStep;
        }
    }

    String getStopSource() {
        synchronized (lock) {
            return stopSource;
        }
    }

    static boolean isIgnoredPackage(String pkg) {
        String lower = TemplateModel.safe(pkg).toLowerCase(Locale.ROOT);
        if (lower.isEmpty()) return true;
        if (lower.startsWith("com.autamedica.companion")) return true;
        if ("android".equals(lower) || "com.android.systemui".equals(lower)) {
            return false; // System dialogs/notifications/switches should pause cleanly if unexpected.
        }
        for (String ime : IME_KEYWORDS) {
            if (lower.contains(ime)) return true;
        }
        return false;
    }

    static String toReasonCode(CheckResult result) {
        if (result == null) return "unknown";
        switch (result) {
            case OK: return "ok";
            case ACCESSIBILITY_UNAVAILABLE: return "accessibility_unavailable";
            case STOPPED_BY_USER_OR_BRIDGE: return "stopped_by_user_or_bridge";
            case PAUSED_USER_INTERACTION: return "paused_user_interaction";
            case SCREEN_LOCKED_OR_OFF: return "screen_locked_or_off";
            default: return "unknown";
        }
    }
}
