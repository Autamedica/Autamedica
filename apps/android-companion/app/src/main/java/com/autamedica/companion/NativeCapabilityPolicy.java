package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Pure-Java policy, bounds, sanitization, and error classification for the 12 native
 * Termux:API-equivalent capabilities in Autamedica Companion (#1322).
 *
 * Kept free of Android runtime stubs so JUnit unit tests exercise every rule directly.
 */
final class NativeCapabilityPolicy {
    static final int TOTAL_CAPABILITIES = 12;

    // Canonical capability names (12/12)
    static final String CAP_BATTERY = "battery";
    static final String CAP_WAKELOCK = "wakelock";
    static final String CAP_WIFI = "wifi";
    static final String CAP_NOTIFICATION = "notification";
    static final String CAP_CLIPBOARD = "clipboard";
    static final String CAP_DIALOG = "dialog";
    static final String CAP_CAMERA = "camera";
    static final String CAP_LOCATION = "location";
    static final String CAP_JOB_SCHEDULER = "job_scheduler";
    static final String CAP_TOAST = "toast";
    static final String CAP_VIBRATE = "vibrate";
    static final String CAP_APPROVAL = "approval";

    static final List<String> ALL_CAPABILITIES = Collections.unmodifiableList(Arrays.asList(
        CAP_BATTERY,
        CAP_WAKELOCK,
        CAP_WIFI,
        CAP_NOTIFICATION,
        CAP_CLIPBOARD,
        CAP_DIALOG,
        CAP_CAMERA,
        CAP_LOCATION,
        CAP_JOB_SCHEDULER,
        CAP_TOAST,
        CAP_VIBRATE,
        CAP_APPROVAL
    ));

    // Structured distinguishable error reasons
    static final String ERR_PERMISSION_DENIED = "permission_denied";
    static final String ERR_HARDWARE_UNAVAILABLE = "hardware_unavailable";
    static final String ERR_TIMEOUT = "timeout";
    static final String ERR_USER_CANCELLED = "user_cancelled";
    static final String ERR_USER_REJECTED = "user_rejected";
    static final String ERR_APPROVAL_REJECTED = "approval_rejected";
    static final String ERR_APPROVAL_CANCELLED = "approval_cancelled";
    static final String ERR_APPROVAL_TIMEOUT = "approval_timeout";
    static final String ERR_INVALID_ARGUMENT = "invalid_argument";
    static final String ERR_NOT_FOUND = "not_found";
    static final String ERR_BUSY = "busy";
    static final String ERR_BACKGROUND_RESTRICTED = "background_restricted";
    static final String ERR_INTERNAL_ERROR = "internal_error";

    // Bounded limits
    static final long WAKELOCK_MIN_MS = 1_000L;
    static final long WAKELOCK_DEFAULT_MS = 60_000L;
    static final long WAKELOCK_MAX_MS = 600_000L; // 10 minutes max

    static final int NOTIFICATION_MAX_ID_LEN = 128;
    static final int NOTIFICATION_MAX_TITLE_LEN = 256;
    static final int NOTIFICATION_MAX_CONTENT_LEN = 4_096;

    static final int CLIPBOARD_MAX_CHARS = 65_536;

    static final long DIALOG_MIN_TIMEOUT_MS = 1_000L;
    static final long DIALOG_DEFAULT_TIMEOUT_MS = 30_000L;
    static final long DIALOG_MAX_TIMEOUT_MS = 120_000L;
    static final int DIALOG_MAX_OPTIONS = 50;
    static final int DIALOG_MAX_TEXT_LEN = 2_048;

    static final long CAMERA_MIN_TIMEOUT_MS = 2_000L;
    static final long CAMERA_DEFAULT_TIMEOUT_MS = 15_000L;
    static final long CAMERA_MAX_TIMEOUT_MS = 30_000L;
    static final int CAMERA_DEFAULT_QUALITY = 85;
    static final int CAMERA_MIN_QUALITY = 10;
    static final int CAMERA_MAX_QUALITY = 100;
    static final int CAMERA_DEFAULT_MAX_WIDTH = 1920;
    static final int CAMERA_MAX_STORED_PHOTOS = 20;

    static final long LOCATION_MIN_TIMEOUT_MS = 1_000L;
    static final long LOCATION_DEFAULT_TIMEOUT_MS = 15_000L;
    static final long LOCATION_MAX_TIMEOUT_MS = 60_000L;

    static final long JOB_MIN_DELAY_MS = 0L;
    static final long JOB_MAX_DELAY_MS = 7L * 24L * 60L * 60L * 1000L; // 7 days
    static final long JOB_MIN_PERIODIC_INTERVAL_MS = 15L * 60L * 1000L; // Android JobInfo min 15 min
    static final long JOB_MAX_PERIODIC_INTERVAL_MS = 30L * 24L * 60L * 60L * 1000L; // 30 days
    static final int JOB_ANDROID_ID_BASE = 30_000;
    static final int JOB_ANDROID_ID_SPAN = 60_000;

    static final int TOAST_MAX_CHARS = 500;

    static final long VIBRATE_MIN_MS = 10L;
    static final long VIBRATE_DEFAULT_MS = 200L;
    static final long VIBRATE_MAX_MS = 10_000L;
    static final int VIBRATE_MAX_PATTERN_STEPS = 20;
    static final long VIBRATE_MAX_PATTERN_STEP_MS = 5_000L;
    static final long VIBRATE_MAX_PATTERN_TOTAL_MS = 15_000L;

    static final long APPROVAL_MIN_TIMEOUT_MS = 2_000L;
    static final long APPROVAL_DEFAULT_TIMEOUT_MS = 30_000L;
    static final long APPROVAL_MAX_TIMEOUT_MS = 120_000L;

    private static final Pattern SAFE_ID_PATTERN = Pattern.compile("[A-Za-z0-9._:-]{1,128}");
    private static final Pattern PHOTO_ID_PATTERN = Pattern.compile("[A-Za-z0-9_-]{4,64}");

    private NativeCapabilityPolicy() {}

    static boolean isSensitiveCapability(String capability) {
        if (capability == null) return false;
        String c = capability.trim().toLowerCase(Locale.ROOT);
        return CAP_CAMERA.equals(c)
            || CAP_LOCATION.equals(c)
            || CAP_CLIPBOARD.equals(c)
            || CAP_APPROVAL.equals(c);
    }

    static int httpStatusForReason(String reason) {
        if (reason == null || reason.isEmpty()) return 500;
        switch (reason) {
            case ERR_INVALID_ARGUMENT:
                return 400;
            case ERR_PERMISSION_DENIED:
            case ERR_USER_REJECTED:
            case ERR_APPROVAL_REJECTED:
                return 403;
            case ERR_NOT_FOUND:
                return 404;
            case ERR_TIMEOUT:
            case ERR_APPROVAL_TIMEOUT:
                return 408;
            case ERR_USER_CANCELLED:
            case ERR_APPROVAL_CANCELLED:
            case ERR_BUSY:
            case ERR_BACKGROUND_RESTRICTED:
                return 409;
            case ERR_HARDWARE_UNAVAILABLE:
                return 503;
            default:
                return 500;
        }
    }

    // --- 1. Battery ---

    static int computeBatteryPercent(int level, int scale) {
        if (level < 0 || scale <= 0) return -1;
        int pct = (int) Math.round((level * 100.0) / scale);
        return Math.max(0, Math.min(100, pct));
    }

    static String mapBatteryStatus(int status) {
        // Values match android.os.BatteryManager.BATTERY_STATUS_*
        switch (status) {
            case 2: return "charging";
            case 3: return "discharging";
            case 4: return "not_charging";
            case 5: return "full";
            default: return "unknown";
        }
    }

    static String mapBatteryPlugged(int plugged) {
        // Values match android.os.BatteryManager.BATTERY_PLUGGED_*
        if (plugged == 0) return "unplugged";
        if ((plugged & 1) != 0) return "ac";
        if ((plugged & 2) != 0) return "usb";
        if ((plugged & 4) != 0) return "wireless";
        if ((plugged & 8) != 0) return "dock";
        return "unknown";
    }

    static String mapBatteryHealth(int health) {
        // Values match android.os.BatteryManager.BATTERY_HEALTH_*
        switch (health) {
            case 2: return "good";
            case 3: return "overheat";
            case 4: return "dead";
            case 5: return "over_voltage";
            case 6: return "unspecified_failure";
            case 7: return "cold";
            default: return "unknown";
        }
    }

    // --- 2. Wake-lock ---

    static long clampWakeLockDurationMs(long requestedMs) {
        if (requestedMs <= 0L) return WAKELOCK_DEFAULT_MS;
        return Math.max(WAKELOCK_MIN_MS, Math.min(WAKELOCK_MAX_MS, requestedMs));
    }

    static String normalizeWakeLockLevel(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "partial";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("screen".equals(v) || "screen_dim".equals(v) || "full".equals(v)) return "screen";
        return "partial";
    }

    static String sanitizeWakeLockTag(String raw) {
        if (raw == null) return "default";
        String cleaned = raw.trim().replaceAll("[^A-Za-z0-9._-]", "_");
        if (cleaned.isEmpty()) return "default";
        return cleaned.length() > 32 ? cleaned.substring(0, 32) : cleaned;
    }

    // --- 3. Wi-Fi ---

    static String sanitizeSsid(String rawSsid) {
        if (rawSsid == null) return null;
        String s = rawSsid.trim();
        if (s.isEmpty() || "<unknown ssid>".equalsIgnoreCase(s)) return null;
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) {
            s = s.substring(1, s.length() - 1);
        }
        return s.isEmpty() || "<unknown ssid>".equalsIgnoreCase(s) ? null : s;
    }

    static String sanitizeBssid(String rawBssid) {
        if (rawBssid == null) return null;
        String b = rawBssid.trim().toLowerCase(Locale.ROOT);
        if (b.isEmpty() || "02:00:00:00:00:00".equals(b) || "00:00:00:00:00:00".equals(b)) {
            return null;
        }
        return b;
    }

    static String formatIpv4FromInt(int ipAddress) {
        if (ipAddress == 0) return null;
        return (ipAddress & 0xFF) + "."
            + ((ipAddress >> 8) & 0xFF) + "."
            + ((ipAddress >> 16) & 0xFF) + "."
            + ((ipAddress >> 24) & 0xFF);
    }

    static int normalizeSignalLevel(int level, int maxLevel) {
        if (maxLevel <= 0) return 0;
        int clamped = Math.max(0, Math.min(maxLevel, level));
        return (int) Math.round((clamped * 4.0) / maxLevel);
    }

    // --- 4. Notifications ---

    static String validateNotificationId(String rawId) {
        if (rawId == null || rawId.trim().isEmpty()) {
            throw new IllegalArgumentException("notification id is required");
        }
        String trimmed = rawId.trim();
        if (trimmed.length() > NOTIFICATION_MAX_ID_LEN || !SAFE_ID_PATTERN.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("invalid notification id (allowed: [A-Za-z0-9._:-], max 128 chars)");
        }
        return trimmed;
    }

    static int notificationIdToInt(String notificationId) {
        int hash = notificationId.hashCode() & 0x7FFFFFFF;
        return 100_000 + (hash % 800_000);
    }

    static String normalizeNotificationPriority(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "default";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("low".equals(v) || "min".equals(v)) return "low";
        if ("high".equals(v) || "max".equals(v) || "urgent".equals(v)) return "high";
        return "default";
    }

    // --- 5. Clipboard ---

    static String validateClipboardWriteText(String text) {
        if (text == null) {
            throw new IllegalArgumentException("clipboard text must not be null");
        }
        if (text.length() > CLIPBOARD_MAX_CHARS) {
            throw new IllegalArgumentException("clipboard text exceeds maximum length (" + CLIPBOARD_MAX_CHARS + ")");
        }
        return text;
    }

    // --- 6. Dialog ---

    static String normalizeDialogType(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "confirm";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("confirm".equals(v) || "yes_no".equals(v) || "yesno".equals(v)) return "confirm";
        if ("text".equals(v) || "input".equals(v) || "prompt".equals(v)) return "text";
        if ("select".equals(v) || "radio".equals(v) || "list".equals(v) || "choice".equals(v)) return "select";
        throw new IllegalArgumentException("unsupported dialog type: " + raw + " (use confirm, text, or select)");
    }

    static long clampDialogTimeoutMs(long requestedMs) {
        if (requestedMs <= 0L) return DIALOG_DEFAULT_TIMEOUT_MS;
        return Math.max(DIALOG_MIN_TIMEOUT_MS, Math.min(DIALOG_MAX_TIMEOUT_MS, requestedMs));
    }

    static List<String> validateDialogOptions(List<String> rawOptions) {
        if (rawOptions == null || rawOptions.isEmpty()) {
            throw new IllegalArgumentException("dialog type 'select' requires at least 1 option");
        }
        if (rawOptions.size() > DIALOG_MAX_OPTIONS) {
            throw new IllegalArgumentException("dialog options exceed max count (" + DIALOG_MAX_OPTIONS + ")");
        }
        List<String> clean = new ArrayList<>(rawOptions.size());
        for (String opt : rawOptions) {
            if (opt == null || opt.trim().isEmpty()) {
                throw new IllegalArgumentException("dialog options must be non-empty strings");
            }
            String trimmed = opt.trim();
            clean.add(trimmed.length() > 256 ? trimmed.substring(0, 256) : trimmed);
        }
        return clean;
    }

    // --- 7. Camera ---

    static String normalizeCameraFacing(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "back";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("front".equals(v) || "selfie".equals(v) || "1".equals(v)) return "front";
        if ("back".equals(v) || "rear".equals(v) || "0".equals(v)) return "back";
        throw new IllegalArgumentException("unsupported camera facing: " + raw + " (use back or front)");
    }

    static long clampCameraTimeoutMs(long requestedMs) {
        if (requestedMs <= 0L) return CAMERA_DEFAULT_TIMEOUT_MS;
        return Math.max(CAMERA_MIN_TIMEOUT_MS, Math.min(CAMERA_MAX_TIMEOUT_MS, requestedMs));
    }

    static int clampCameraQuality(int requestedQuality) {
        if (requestedQuality <= 0) return CAMERA_DEFAULT_QUALITY;
        return Math.max(CAMERA_MIN_QUALITY, Math.min(CAMERA_MAX_QUALITY, requestedQuality));
    }

    static boolean isValidPhotoId(String photoId) {
        return photoId != null && PHOTO_ID_PATTERN.matcher(photoId).matches();
    }

    // --- 8. Location ---

    static String normalizeLocationAccuracy(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "high";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("high".equals(v) || "fine".equals(v) || "gps".equals(v)) return "high";
        if ("balanced".equals(v)) return "balanced";
        if ("coarse".equals(v) || "low".equals(v) || "network".equals(v)) return "coarse";
        throw new IllegalArgumentException("unsupported location accuracy: " + raw + " (use high, balanced, or coarse)");
    }

    static long clampLocationTimeoutMs(long requestedMs) {
        if (requestedMs <= 0L) return LOCATION_DEFAULT_TIMEOUT_MS;
        return Math.max(LOCATION_MIN_TIMEOUT_MS, Math.min(LOCATION_MAX_TIMEOUT_MS, requestedMs));
    }

    // --- 9. Job Scheduler ---

    static String validateJobId(String rawId) {
        if (rawId == null || rawId.trim().isEmpty()) {
            throw new IllegalArgumentException("job_id is required");
        }
        String trimmed = rawId.trim();
        if (!SAFE_ID_PATTERN.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("invalid job_id (allowed: [A-Za-z0-9._:-], max 128 chars)");
        }
        return trimmed;
    }

    static int jobIdToAndroidInt(String jobId) {
        int hash = jobId.hashCode() & 0x7FFFFFFF;
        return JOB_ANDROID_ID_BASE + (hash % JOB_ANDROID_ID_SPAN);
    }

    static String normalizeJobMode(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "once";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("once".equals(v) || "deferred".equals(v) || "one_shot".equals(v)) return "once";
        if ("periodic".equals(v) || "recurring".equals(v)) return "periodic";
        throw new IllegalArgumentException("unsupported job mode: " + raw + " (use once or periodic)");
    }

    static String normalizeJobNetworkType(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "none";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        switch (v) {
            case "none": return "none";
            case "any": return "any";
            case "unmetered":
            case "wifi": return "unmetered";
            case "cellular":
            case "metered": return "cellular";
            default:
                throw new IllegalArgumentException("unsupported network constraint: " + raw + " (use none, any, unmetered, or cellular)");
        }
    }

    static String normalizeJobActionType(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "record";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        switch (v) {
            case "record":
            case "noop":
                return "record";
            case "notify":
            case "notification":
                return "notify";
            case "ensure_bridge":
            case "wake_bridge":
                return "ensure_bridge";
            case "toast":
                return "toast";
            case "vibrate":
                return "vibrate";
            default:
                throw new IllegalArgumentException("unsupported job action_type: " + raw + " (use record, notify, ensure_bridge, toast, or vibrate)");
        }
    }

    static long clampJobDelayMs(long delayMs) {
        if (delayMs < JOB_MIN_DELAY_MS) return JOB_MIN_DELAY_MS;
        return Math.min(JOB_MAX_DELAY_MS, delayMs);
    }

    static long validatePeriodicIntervalMs(long intervalMs) {
        if (intervalMs < JOB_MIN_PERIODIC_INTERVAL_MS) {
            throw new IllegalArgumentException(
                "periodic interval_ms must be at least " + JOB_MIN_PERIODIC_INTERVAL_MS + " ms (15 minutes, Android JobScheduler minimum)"
            );
        }
        return Math.min(JOB_MAX_PERIODIC_INTERVAL_MS, intervalMs);
    }

    // --- 10. Toast ---

    static String validateToastText(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new IllegalArgumentException("toast text is required");
        }
        if (raw.length() > TOAST_MAX_CHARS) {
            throw new IllegalArgumentException("toast text exceeds max length (" + TOAST_MAX_CHARS + ")");
        }
        return raw;
    }

    static String normalizeToastDuration(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "short";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("long".equals(v) || "1".equals(v)) return "long";
        if ("short".equals(v) || "0".equals(v)) return "short";
        throw new IllegalArgumentException("unsupported toast duration: " + raw + " (use short or long)");
    }

    // --- 11. Vibrate ---

    static long clampVibrateDurationMs(long requestedMs) {
        if (requestedMs <= 0L) return VIBRATE_DEFAULT_MS;
        return Math.max(VIBRATE_MIN_MS, Math.min(VIBRATE_MAX_MS, requestedMs));
    }

    static int clampVibrateAmplitude(int requestedAmplitude) {
        if (requestedAmplitude <= 0) return -1; // VibrationEffect.DEFAULT_AMPLITUDE
        return Math.max(1, Math.min(255, requestedAmplitude));
    }

    static long[] validateVibratePattern(List<Long> rawSteps) {
        if (rawSteps == null || rawSteps.isEmpty()) {
            throw new IllegalArgumentException("vibrate pattern_ms must have at least 1 step");
        }
        if (rawSteps.size() > VIBRATE_MAX_PATTERN_STEPS) {
            throw new IllegalArgumentException("vibrate pattern_ms exceeds max steps (" + VIBRATE_MAX_PATTERN_STEPS + ")");
        }
        long[] out = new long[rawSteps.size()];
        long total = 0L;
        for (int i = 0; i < rawSteps.size(); i++) {
            Long stepObj = rawSteps.get(i);
            long step = stepObj == null ? -1L : stepObj;
            if (step < 0L || step > VIBRATE_MAX_PATTERN_STEP_MS) {
                throw new IllegalArgumentException(
                    "each vibrate pattern step must be in [0, " + VIBRATE_MAX_PATTERN_STEP_MS + "] ms"
                );
            }
            total += step;
            if (total > VIBRATE_MAX_PATTERN_TOTAL_MS) {
                throw new IllegalArgumentException(
                    "total vibrate pattern duration exceeds max (" + VIBRATE_MAX_PATTERN_TOTAL_MS + " ms)"
                );
            }
            out[i] = step;
        }
        if (total == 0L) {
            throw new IllegalArgumentException("vibrate pattern_ms total duration must be > 0");
        }
        return out;
    }

    // --- 12. Approval / Biometric ---

    static long clampApprovalTimeoutMs(long requestedMs) {
        if (requestedMs <= 0L) return APPROVAL_DEFAULT_TIMEOUT_MS;
        return Math.max(APPROVAL_MIN_TIMEOUT_MS, Math.min(APPROVAL_MAX_TIMEOUT_MS, requestedMs));
    }

    static String normalizeApprovalMethod(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "auto";
        String v = raw.trim().toLowerCase(Locale.ROOT);
        if ("auto".equals(v) || "biometric".equals(v) || "screen".equals(v)) return v;
        throw new IllegalArgumentException("unsupported approval method: " + raw + " (use auto, biometric, or screen)");
    }

    static List<String> runtimePermissionsForCapability(String capability, int sdkInt) {
        if (capability == null) return Collections.emptyList();
        String cap = capability.trim().toLowerCase(Locale.ROOT);
        switch (cap) {
            case CAP_CAMERA:
                return Collections.singletonList("android.permission.CAMERA");
            case CAP_LOCATION:
                return Arrays.asList(
                    "android.permission.ACCESS_FINE_LOCATION",
                    "android.permission.ACCESS_COARSE_LOCATION"
                );
            case CAP_WIFI:
                return Collections.singletonList("android.permission.ACCESS_FINE_LOCATION");
            case CAP_NOTIFICATION:
                return sdkInt >= 33
                    ? Collections.singletonList("android.permission.POST_NOTIFICATIONS")
                    : Collections.emptyList();
            default:
                return Collections.emptyList();
        }
    }

    static Map<String, List<String>> allRuntimePermissionGroups(int sdkInt) {
        Map<String, List<String>> out = new LinkedHashMap<>();
        out.put(CAP_CAMERA, runtimePermissionsForCapability(CAP_CAMERA, sdkInt));
        out.put(CAP_LOCATION, runtimePermissionsForCapability(CAP_LOCATION, sdkInt));
        out.put(CAP_WIFI, runtimePermissionsForCapability(CAP_WIFI, sdkInt));
        out.put(CAP_NOTIFICATION, runtimePermissionsForCapability(CAP_NOTIFICATION, sdkInt));
        return out;
    }
}
