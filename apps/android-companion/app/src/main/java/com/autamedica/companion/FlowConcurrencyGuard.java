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
    static final int DEFAULT_DISPLAY_ID = 0;
    static final int UNKNOWN_DISPLAY_ID = -1;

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

    static final class PauseDetail {
        final String reason;
        final String eventType;
        final int eventDisplayId;
        final int targetDisplayId;
        final long eventTimestampMs;
        final String eventPackage;
        final String windowClass;

        PauseDetail(
                String reason,
                String eventType,
                int eventDisplayId,
                int targetDisplayId,
                long eventTimestampMs,
                String eventPackage,
                String windowClass) {
            this.reason = TemplateModel.safe(reason);
            this.eventType = TemplateModel.safe(eventType);
            this.eventDisplayId = eventDisplayId;
            this.targetDisplayId = targetDisplayId;
            this.eventTimestampMs = eventTimestampMs;
            this.eventPackage = TemplateModel.safe(eventPackage);
            this.windowClass = TemplateModel.safe(windowClass);
        }

        String toJson() {
            return "{\"reason\":" + TemplateModel.JsonUtil.quote(reason)
                + ",\"eventType\":" + TemplateModel.JsonUtil.quote(eventType)
                + ",\"displayId\":" + eventDisplayId
                + ",\"targetDisplayId\":" + targetDisplayId
                + ",\"timestampMs\":" + eventTimestampMs
                + ",\"package\":" + TemplateModel.JsonUtil.quote(eventPackage)
                + ",\"windowClass\":" + TemplateModel.JsonUtil.quote(windowClass)
                + "}";
        }
    }

    private final Object lock = new Object();
    private int targetDisplayId;
    private String expectedPackage = "";
    private boolean monitoring;
    private long ownActionUntilMs;
    private long ownScrollUntilMs;
    private long ownClickSettleUntilMs;
    private int pendingOwnViewClicks;
    private boolean stopRequested;
    private boolean pausedByUser;
    private String pauseReason = "";
    private String concretePauseReason = "";
    private PauseDetail pauseDetail;
    private int pausedAtStep = -1;
    private String stopSource = "";

    FlowConcurrencyGuard() {
        this(DEFAULT_DISPLAY_ID);
    }

    FlowConcurrencyGuard(int targetDisplayId) {
        this.targetDisplayId = Math.max(DEFAULT_DISPLAY_ID, targetDisplayId);
    }

    int getTargetDisplayId() {
        synchronized (lock) {
            return targetDisplayId;
        }
    }

    void startMonitoring(String expectedPackage) {
        startMonitoring(expectedPackage, this.targetDisplayId);
    }

    void startMonitoring(String expectedPackage, int displayId) {
        synchronized (lock) {
            this.targetDisplayId = Math.max(DEFAULT_DISPLAY_ID, displayId);
            this.expectedPackage = TemplateModel.safe(expectedPackage);
            this.monitoring = true;
            this.ownActionUntilMs = 0L;
            this.ownScrollUntilMs = 0L;
            this.ownClickSettleUntilMs = 0L;
            this.pendingOwnViewClicks = 0;
            this.stopRequested = false;
            this.pausedByUser = false;
            this.pauseReason = "";
            this.concretePauseReason = "";
            this.pauseDetail = null;
            this.pausedAtStep = -1;
            this.stopSource = "";
        }
    }

    void stopMonitoring() {
        synchronized (lock) {
            this.monitoring = false;
            this.ownActionUntilMs = 0L;
            this.ownScrollUntilMs = 0L;
            this.ownClickSettleUntilMs = 0L;
            this.pendingOwnViewClicks = 0;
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

    void beginOwnClick(long nowMs, long windowMs) {
        synchronized (lock) {
            long clamped = Math.max(0L, Math.min(5_000L, windowMs));
            this.ownActionUntilMs = Math.max(this.ownActionUntilMs, nowMs + clamped);
            this.pendingOwnViewClicks = Math.min(4, this.pendingOwnViewClicks + 1);
            this.ownClickSettleUntilMs = Math.max(this.ownClickSettleUntilMs, nowMs + Math.max(1_500L, clamped));
        }
    }

    void endOwnClick(long nowMs, boolean dispatched) {
        synchronized (lock) {
            // Keep human touch/window-switch guard tight (120ms), while allowing up to 1500ms
            // for Android to deliver the 1-for-1 async TYPE_VIEW_CLICKED IPC callback for our click.
            this.ownActionUntilMs = Math.min(this.ownActionUntilMs, nowMs + 120L);
            if (!dispatched) {
                if (this.pendingOwnViewClicks > 0) this.pendingOwnViewClicks--;
            } else {
                this.ownClickSettleUntilMs = Math.max(this.ownClickSettleUntilMs, nowMs + 1_500L);
            }
        }
    }

    void requestStop(String source) {
        synchronized (lock) {
            this.stopRequested = true;
            this.stopSource = TemplateModel.safe(source).isEmpty() ? "remote_bridge" : source.trim();
            if (this.pauseReason.isEmpty()) {
                this.pauseReason = "stopped:" + this.stopSource;
            }
            if (this.concretePauseReason.isEmpty()) {
                this.concretePauseReason = "stopped:" + this.stopSource;
            }
            if (this.pauseDetail == null) {
                this.pauseDetail = new PauseDetail(
                    this.concretePauseReason, "REMOTE_STOP", targetDisplayId, targetDisplayId,
                    0L, "", ""
                );
            }
        }
    }

    void onExternalAccessibilityEvent(int eventType, String packageName, String windowClass, long nowMs) {
        onExternalAccessibilityEvent(eventType, packageName, windowClass, DEFAULT_DISPLAY_ID, nowMs);
    }

    void onExternalAccessibilityEvent(
            int eventType,
            String packageName,
            String windowClass,
            int eventDisplayId,
            long nowMs) {
        synchronized (lock) {
            if (!monitoring || stopRequested || pausedByUser) return;
            // Display scoping (#1103 Req. 2): activity on another display or unknown display never pauses this flow.
            if (eventDisplayId == UNKNOWN_DISPLAY_ID || eventDisplayId != targetDisplayId) return;

            String pkg = TemplateModel.safe(packageName).trim();
            boolean allowEmptyTouchPkg = (eventType == EVENT_TYPE_TOUCH_INTERACTION_START && pkg.isEmpty());
            if (!allowEmptyTouchPkg && isIgnoredPackage(pkg)) return;

            // Non-gesture accessibility events (#1103 Req. 3): scroll/content updates never count as human touch.
            if (eventType == EVENT_TYPE_VIEW_SCROLLED) return;

            String winCls = TemplateModel.safe(windowClass).trim();
            if (winCls.toLowerCase(Locale.ROOT).contains("toast")) return;

            if (eventType == EVENT_TYPE_WINDOW_STATE_CHANGED
                    && !expectedPackage.isEmpty()
                    && !pkg.isEmpty()
                    && !pkg.equals(expectedPackage)
                    && nowMs > ownActionUntilMs) {
                pausedByUser = true;
                pauseReason = "unexpected_window_switch:" + pkg;
                concretePauseReason = "unexpected_window_switch:" + pkg + "@display=" + eventDisplayId;
                pauseDetail = new PauseDetail(
                    concretePauseReason, "TYPE_WINDOW_STATE_CHANGED", eventDisplayId, targetDisplayId,
                    nowMs, pkg, winCls
                );
                return;
            }

            if (eventType == EVENT_TYPE_VIEW_CLICKED) {
                if (nowMs <= ownActionUntilMs) {
                    if (pendingOwnViewClicks > 0) pendingOwnViewClicks--;
                    return;
                }
                if (pendingOwnViewClicks > 0
                        && nowMs <= ownClickSettleUntilMs
                        && (expectedPackage.isEmpty() || pkg.equals(expectedPackage))) {
                    pendingOwnViewClicks--;
                    return;
                }
            }

            boolean isUserTouchOrClick = eventType == EVENT_TYPE_VIEW_CLICKED
                || eventType == EVENT_TYPE_TOUCH_INTERACTION_START;
            if (isUserTouchOrClick && nowMs > ownActionUntilMs) {
                pausedByUser = true;
                pauseReason = "user_interaction_detected";
                String evName = eventType == EVENT_TYPE_TOUCH_INTERACTION_START
                    ? "TYPE_TOUCH_INTERACTION_START"
                    : "TYPE_VIEW_CLICKED";
                String causePrefix = eventType == EVENT_TYPE_TOUCH_INTERACTION_START
                    ? "touch_interaction_start"
                    : "view_clicked";
                concretePauseReason = causePrefix + "@display=" + eventDisplayId + ":pkg=" + pkg;
                pauseDetail = new PauseDetail(
                    concretePauseReason, evName, eventDisplayId, targetDisplayId,
                    nowMs, pkg, winCls
                );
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
                concretePauseReason = "accessibility_unavailable@display=" + targetDisplayId;
                pauseDetail = new PauseDetail(
                    concretePauseReason, "SYSTEM_STATE", targetDisplayId, targetDisplayId,
                    0L, "", ""
                );
                return CheckResult.ACCESSIBILITY_UNAVAILABLE;
            }
            if (pausedByUser) {
                if (pausedAtStep < 0) pausedAtStep = stepIndex;
                return CheckResult.PAUSED_USER_INTERACTION;
            }
            if (!screenInteractive || deviceLocked) {
                if (pausedAtStep < 0) pausedAtStep = stepIndex;
                String cause = deviceLocked ? "device_locked" : "screen_off";
                pauseReason = cause;
                concretePauseReason = cause + "@display=" + targetDisplayId;
                pauseDetail = new PauseDetail(
                    concretePauseReason, "SYSTEM_STATE", targetDisplayId, targetDisplayId,
                    0L, "", ""
                );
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

    String getConcretePauseReason() {
        synchronized (lock) {
            return concretePauseReason.isEmpty() ? pauseReason : concretePauseReason;
        }
    }

    PauseDetail getPauseDetail() {
        synchronized (lock) {
            return pauseDetail;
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
