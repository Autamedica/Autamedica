package com.autamedica.companion;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.hardware.biometrics.BiometricManager;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.TransportInfo;
import android.net.wifi.SupplicantState;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Unified orchestrator for all 12 native Termux:API-equivalent capabilities in Companion (#1322).
 *
 * Enforces:
 * - Explicit runtime permission checks per capability with structured, distinguishable errors.
 * - Bounded timeouts on all waiting operations (dialog, approval, location, camera, wakelock).
 * - Optional on-screen/biometric approval gate (capability 12) for sensitive capabilities
 *   (camera, location, clipboard, approval) driven by CompanionFeatureFlags or per-request flag.
 * - Privacy-safe per-invocation audit trail (capability, action, outcome, duration, approvalUsed;
 *   NEVER logs clipboard text, coordinates, photos, notification text, or dialog inputs).
 */
final class NativeCapabilitiesManager {
    private static final String LOG_TAG = "AutamedicaCompanion";
    private static final String NATIVE_NOTIFICATION_TAG = "companion_native";
    private static final String CHANNEL_LOW = "autamedica_native_low";
    private static final String CHANNEL_DEFAULT = "autamedica_native_default";
    private static final String CHANNEL_HIGH = "autamedica_native_high";

    static final class CapabilityResponse {
        final int httpStatus;
        final boolean ok;
        final String outcome;
        final JSONObject payload;

        CapabilityResponse(int httpStatus, boolean ok, String outcome, JSONObject payload) {
            this.httpStatus = httpStatus;
            this.ok = ok;
            this.outcome = outcome == null ? (ok ? "ok" : "error") : outcome;
            this.payload = payload;
        }

        static CapabilityResponse ok(JSONObject payload) {
            return new CapabilityResponse(200, true, "ok", payload);
        }

        static CapabilityResponse fail(String capability, String reason, String errorMessage) {
            return fail(capability, reason, errorMessage, null);
        }

        static CapabilityResponse fail(String capability, String reason, String errorMessage, String permission) {
            int status = NativeCapabilityPolicy.httpStatusForReason(reason);
            JSONObject obj = new JSONObject();
            try {
                obj.put("ok", false);
                obj.put("capability", capability);
                obj.put("reason", reason);
                obj.put("error", errorMessage == null ? reason : errorMessage);
                if (permission != null && !permission.isEmpty()) {
                    obj.put("permission", permission);
                }
            } catch (Exception ignored) {}
            return new CapabilityResponse(status, false, reason, obj);
        }
    }

    private static final class PostedNotificationMeta {
        final String id;
        final int androidId;
        final String priority;
        final boolean ongoing;
        final long postedAtMs;

        PostedNotificationMeta(String id, int androidId, String priority, boolean ongoing, long postedAtMs) {
            this.id = id;
            this.androidId = androidId;
            this.priority = priority;
            this.ongoing = ongoing;
            this.postedAtMs = postedAtMs;
        }
    }

    private static final NativeCapabilitiesManager SHARED = new NativeCapabilitiesManager();

    private volatile Context appContext;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final NativeCapabilityAuditLog auditLog = new NativeCapabilityAuditLog();
    private final NativeWakeLockController wakeLockController = new NativeWakeLockController();
    private final ConcurrentHashMap<String, PostedNotificationMeta> postedNotifications = new ConcurrentHashMap<>();

    private NativeCapabilitiesManager() {}

    static NativeCapabilitiesManager shared() {
        return SHARED;
    }

    void attach(Context context, SqliteExecutionStore store) {
        if (context != null) {
            this.appContext = context.getApplicationContext();
        }
        if (store != null) {
            auditLog.attachBackend(store);
            NativeJobSchedulerStore.shared().attachBackend(store);
        }
    }

    void shutdown() {
        wakeLockController.shutdown();
    }

    void recordExternalAudit(
            String capability,
            String action,
            boolean ok,
            String outcome,
            long durationMs,
            boolean approvalUsed) {
        NativeCapabilityAuditLog.AuditRecord rec = auditLog.record(
            System.currentTimeMillis(), capability, action, ok, outcome, durationMs, approvalUsed
        );
        android.util.Log.i(LOG_TAG, NativeCapabilityAuditLog.formatSafeLogLine(rec));
    }

    // =========================================================================
    // Health / Permissions / Audit helpers
    // =========================================================================

    JSONObject healthSummary() {
        JSONObject out = new JSONObject();
        try {
            out.put("implementedCount", NativeCapabilityPolicy.TOTAL_CAPABILITIES);
            out.put("totalCount", NativeCapabilityPolicy.TOTAL_CAPABILITIES);
            out.put("denominator", NativeCapabilityPolicy.TOTAL_CAPABILITIES + "/" + NativeCapabilityPolicy.TOTAL_CAPABILITIES);
            JSONArray caps = new JSONArray();
            for (String c : NativeCapabilityPolicy.ALL_CAPABILITIES) {
                caps.put(c);
            }
            out.put("capabilities", caps);
            out.put("wakeLockHeld", wakeLockController.status().optBoolean("held", false));
            out.put("biometricStatus", getBiometricAvailabilityStatus());
            out.put("approvalPolicy", approvalPolicyJson());
            out.put("auditEntriesInMemory", auditLog.inMemoryCount());
        } catch (Exception ignored) {}
        return out;
    }

    CapabilityResponse getPermissionsStatus() {
        Context ctx = requireContext();
        if (ctx == null) {
            return CapabilityResponse.fail("permissions", NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "Contexto no inicializado");
        }
        try {
            JSONObject caps = new JSONObject();
            caps.put(NativeCapabilityPolicy.CAP_CAMERA, new JSONObject()
                .put("granted", hasPermission(ctx, Manifest.permission.CAMERA))
                .put("permission", Manifest.permission.CAMERA));
            boolean fineLoc = hasPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION);
            boolean coarseLoc = hasPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION);
            caps.put(NativeCapabilityPolicy.CAP_LOCATION, new JSONObject()
                .put("fineGranted", fineLoc)
                .put("coarseGranted", coarseLoc)
                .put("granted", fineLoc || coarseLoc));
            caps.put(NativeCapabilityPolicy.CAP_WIFI, new JSONObject()
                .put("wifiStateGranted", hasPermission(ctx, Manifest.permission.ACCESS_WIFI_STATE))
                .put("ssidLocationGranted", fineLoc));
            boolean notifPerm = Build.VERSION.SDK_INT < 33 || hasPermission(ctx, Manifest.permission.POST_NOTIFICATIONS);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            boolean notifEnabled = nm != null && nm.areNotificationsEnabled();
            caps.put(NativeCapabilityPolicy.CAP_NOTIFICATION, new JSONObject()
                .put("granted", notifPerm && notifEnabled)
                .put("runtimeGranted", notifPerm)
                .put("systemEnabled", notifEnabled));
            caps.put(NativeCapabilityPolicy.CAP_WAKELOCK, new JSONObject()
                .put("granted", hasPermission(ctx, Manifest.permission.WAKE_LOCK)));
            caps.put(NativeCapabilityPolicy.CAP_VIBRATE, new JSONObject()
                .put("granted", hasPermission(ctx, Manifest.permission.VIBRATE)));
            caps.put(NativeCapabilityPolicy.CAP_APPROVAL, approvalStatusJson());

            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("sdkInt", Build.VERSION.SDK_INT)
                .put("permissions", caps)
                .put("approvalPolicy", approvalPolicyJson()));
        } catch (Exception err) {
            return CapabilityResponse.fail("permissions", NativeCapabilityPolicy.ERR_INTERNAL_ERROR, safeError(err));
        }
    }

    CapabilityResponse requestRuntimePermissions(JSONObject args) {
        Context ctx = requireContext();
        if (ctx == null) {
            return CapabilityResponse.fail("permissions", NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "Contexto no inicializado");
        }
        try {
            List<String> requested = new ArrayList<>();
            String capability = args.optString("capability", "").trim();
            if (!capability.isEmpty()) {
                requested.addAll(NativeCapabilityPolicy.runtimePermissionsForCapability(capability, Build.VERSION.SDK_INT));
            }
            if (args.has("permissions") && !args.isNull("permissions")) {
                JSONArray arr = args.optJSONArray("permissions");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        String p = arr.optString(i, "").trim();
                        if (!p.isEmpty() && !requested.contains(p)) requested.add(p);
                    }
                }
            }
            if (requested.isEmpty()) {
                return CapabilityResponse.fail(
                    "permissions",
                    NativeCapabilityPolicy.ERR_INVALID_ARGUMENT,
                    "Indicá 'capability' (camera, location, wifi, notification) o lista 'permissions'"
                );
            }

            // Filter only missing runtime permissions
            List<String> missing = new ArrayList<>();
            JSONObject already = new JSONObject();
            for (String perm : requested) {
                boolean granted = hasPermission(ctx, perm);
                already.put(perm, granted);
                if (!granted) missing.add(perm);
            }
            if (missing.isEmpty()) {
                return CapabilityResponse.ok(new JSONObject()
                    .put("ok", true)
                    .put("prompted", false)
                    .put("grants", already));
            }

            long timeoutMs = NativeCapabilityPolicy.clampDialogTimeoutMs(args.optLong("timeout_ms", 30_000L));
            String reqId = NativePromptCoordinator.shared().createRequest();
            Intent intent = new Intent(ctx, NativePermissionActivity.class);
            intent.putExtra(NativePermissionActivity.EXTRA_REQUEST_ID, reqId);
            intent.putExtra(NativePermissionActivity.EXTRA_MODE, NativePermissionActivity.MODE_PERMISSIONS);
            intent.putExtra(NativePermissionActivity.EXTRA_PERMISSIONS, missing.toArray(new String[0]));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);

            try {
                launchActivity(ctx, intent);
            } catch (Exception launchErr) {
                NativePromptCoordinator.shared().cancelPending(
                    reqId, NativePromptCoordinator.PromptResult.failure(NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED, safeError(launchErr))
                );
                return CapabilityResponse.fail(
                    "permissions",
                    NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED,
                    "No se pudo abrir el diálogo de permisos en primer plano: " + safeError(launchErr)
                );
            }

            NativePromptCoordinator.PromptResult result = NativePromptCoordinator.shared().awaitResult(reqId, timeoutMs);
            if (!result.ok) {
                return CapabilityResponse.fail("permissions", result.reason, result.error);
            }
            for (Map.Entry<String, Boolean> e : result.permissionGrants.entrySet()) {
                already.put(e.getKey(), e.getValue());
            }
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("prompted", true)
                .put("grants", already));
        } catch (Exception err) {
            return CapabilityResponse.fail("permissions", NativeCapabilityPolicy.ERR_INTERNAL_ERROR, safeError(err));
        }
    }

    CapabilityResponse getAuditLog(int limit, String capabilityFilter) {
        try {
            List<NativeCapabilityAuditLog.AuditRecord> rows = auditLog.recent(limit, capabilityFilter);
            JSONArray arr = new JSONArray();
            for (NativeCapabilityAuditLog.AuditRecord r : rows) {
                arr.put(new JSONObject()
                    .put("id", r.id)
                    .put("timestampMs", r.timestampMs)
                    .put("capability", r.capability)
                    .put("action", r.action)
                    .put("ok", r.ok)
                    .put("outcome", r.outcome)
                    .put("durationMs", r.durationMs)
                    .put("approvalUsed", r.approvalUsed));
            }
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("count", arr.length())
                .put("entries", arr));
        } catch (Exception err) {
            return CapabilityResponse.fail("audit", NativeCapabilityPolicy.ERR_INTERNAL_ERROR, safeError(err));
        }
    }

    // =========================================================================
    // 1. Battery
    // =========================================================================

    CapabilityResponse getBatteryInfo() {
        return audited(NativeCapabilityPolicy.CAP_BATTERY, "status", false, () -> {
            Context ctx = requireContext();
            Intent batteryIntent = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            BatteryManager bm = (BatteryManager) ctx.getSystemService(Context.BATTERY_SERVICE);
            if (batteryIntent == null && bm == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_BATTERY,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "Información de batería no disponible en este dispositivo"
                );
            }

            int level = batteryIntent != null ? batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) : -1;
            int scale = batteryIntent != null ? batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, 100) : 100;
            int percent = NativeCapabilityPolicy.computeBatteryPercent(level, scale);
            if (percent < 0 && bm != null) {
                int propCap = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (propCap >= 0 && propCap <= 100) percent = propCap;
            }
            int statusRaw = batteryIntent != null
                ? batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, BatteryManager.BATTERY_STATUS_UNKNOWN)
                : BatteryManager.BATTERY_STATUS_UNKNOWN;
            int pluggedRaw = batteryIntent != null
                ? batteryIntent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
                : 0;
            int tempTenths = batteryIntent != null
                ? batteryIntent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE)
                : Integer.MIN_VALUE;
            int voltageMv = batteryIntent != null
                ? batteryIntent.getIntExtra(BatteryManager.EXTRA_VOLTAGE, -1)
                : -1;
            int healthRaw = batteryIntent != null
                ? batteryIntent.getIntExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_UNKNOWN)
                : BatteryManager.BATTERY_HEALTH_UNKNOWN;
            boolean present = batteryIntent == null || batteryIntent.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true);
            String technology = batteryIntent != null ? batteryIntent.getStringExtra(BatteryManager.EXTRA_TECHNOLOGY) : null;

            String statusStr = NativeCapabilityPolicy.mapBatteryStatus(statusRaw);
            String pluggedStr = NativeCapabilityPolicy.mapBatteryPlugged(pluggedRaw);
            String healthStr = NativeCapabilityPolicy.mapBatteryHealth(healthRaw);
            boolean charging = "charging".equals(statusStr) || ("full".equals(statusStr) && pluggedRaw != 0);

            JSONObject out = new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_BATTERY)
                .put("percentage", percent)
                .put("level", level)
                .put("scale", scale)
                .put("status", statusStr)
                .put("charging", charging)
                .put("plugged", pluggedStr)
                .put("pluggedRaw", pluggedRaw)
                .put("health", healthStr)
                .put("present", present)
                .put("technology", technology == null ? "" : technology);
            if (tempTenths != Integer.MIN_VALUE) {
                out.put("temperatureC", tempTenths / 10.0);
            }
            if (voltageMv >= 0) {
                out.put("voltageMv", voltageMv);
            }
            if (bm != null) {
                long currentUa = bm.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);
                if (currentUa != Long.MIN_VALUE) {
                    out.put("currentNowUa", currentUa);
                }
            }
            return CapabilityResponse.ok(out);
        });
    }

    // =========================================================================
    // 2. Wake-lock
    // =========================================================================

    CapabilityResponse getWakeLockStatus() {
        return audited(NativeCapabilityPolicy.CAP_WAKELOCK, "status", false, () ->
            CapabilityResponse.ok(wakeLockController.status())
        );
    }

    CapabilityResponse acquireWakeLock(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_WAKELOCK, "acquire", false, () -> {
            Context ctx = requireContext();
            if (!hasPermission(ctx, Manifest.permission.WAKE_LOCK)) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_WAKELOCK,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso WAKE_LOCK no concedido",
                    Manifest.permission.WAKE_LOCK
                );
            }
            long durationMs = args.optLong("duration_ms", NativeCapabilityPolicy.WAKELOCK_DEFAULT_MS);
            String level = args.optString("level", "partial");
            String tag = args.optString("tag", "default");
            JSONObject status = wakeLockController.acquire(ctx, durationMs, level, tag);
            if (status == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_WAKELOCK,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "PowerManager no disponible"
                );
            }
            return CapabilityResponse.ok(status);
        });
    }

    CapabilityResponse releaseWakeLock() {
        return audited(NativeCapabilityPolicy.CAP_WAKELOCK, "release", false, () ->
            CapabilityResponse.ok(wakeLockController.release())
        );
    }

    // =========================================================================
    // 3. Wi-Fi info
    // =========================================================================

    @SuppressWarnings("deprecation")
    CapabilityResponse getWifiInfo() {
        return audited(NativeCapabilityPolicy.CAP_WIFI, "info", false, () -> {
            Context ctx = requireContext();
            if (!hasPermission(ctx, Manifest.permission.ACCESS_WIFI_STATE)) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_WIFI,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso ACCESS_WIFI_STATE no concedido",
                    Manifest.permission.ACCESS_WIFI_STATE
                );
            }
            WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_WIFI,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "WifiManager no disponible en este dispositivo"
                );
            }

            boolean wifiEnabled = false;
            try {
                wifiEnabled = wm.isWifiEnabled();
            } catch (Exception ignored) {}

            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            boolean connected = false;
            String ipAddress = null;
            WifiInfo wifiInfo = null;

            if (cm != null && hasPermission(ctx, Manifest.permission.ACCESS_NETWORK_STATE)) {
                try {
                    Network active = cm.getActiveNetwork();
                    if (active != null) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                        if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            connected = true;
                            if (Build.VERSION.SDK_INT >= 29) {
                                TransportInfo ti = caps.getTransportInfo();
                                if (ti instanceof WifiInfo) {
                                    wifiInfo = (WifiInfo) ti;
                                }
                            }
                            LinkProperties lp = cm.getLinkProperties(active);
                            if (lp != null) {
                                for (LinkAddress la : lp.getLinkAddresses()) {
                                    InetAddress addr = la.getAddress();
                                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                                        ipAddress = addr.getHostAddress();
                                        break;
                                    }
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }

            if (wifiInfo == null) {
                try {
                    wifiInfo = wm.getConnectionInfo();
                } catch (Exception ignored) {}
            }

            boolean hasFineLocation = hasPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION);
            boolean locationEnabled = isLocationServiceEnabled(ctx);

            String ssid = null;
            String bssid = null;
            int linkSpeedMbps = -1;
            int txLinkSpeedMbps = -1;
            int rxLinkSpeedMbps = -1;
            int frequencyMhz = -1;
            int rssiDbm = -127;
            int signalLevel = 0;
            String supplicantState = "UNKNOWN";

            if (wifiInfo != null) {
                SupplicantState st = wifiInfo.getSupplicantState();
                if (st != null) {
                    supplicantState = st.name();
                    if (!connected && st == SupplicantState.COMPLETED && wifiInfo.getNetworkId() != -1) {
                        connected = true;
                    }
                }
                if (ipAddress == null) {
                    ipAddress = NativeCapabilityPolicy.formatIpv4FromInt(wifiInfo.getIpAddress());
                }
                linkSpeedMbps = wifiInfo.getLinkSpeed();
                if (Build.VERSION.SDK_INT >= 29) {
                    txLinkSpeedMbps = wifiInfo.getTxLinkSpeedMbps();
                    rxLinkSpeedMbps = wifiInfo.getRxLinkSpeedMbps();
                }
                frequencyMhz = wifiInfo.getFrequency();
                rssiDbm = wifiInfo.getRssi();
                if (Build.VERSION.SDK_INT >= 30) {
                    int maxLvl = wm.getMaxSignalLevel();
                    signalLevel = NativeCapabilityPolicy.normalizeSignalLevel(wm.calculateSignalLevel(rssiDbm), maxLvl);
                } else {
                    signalLevel = WifiManager.calculateSignalLevel(rssiDbm, 5);
                }
                if (hasFineLocation) {
                    ssid = NativeCapabilityPolicy.sanitizeSsid(wifiInfo.getSSID());
                    bssid = NativeCapabilityPolicy.sanitizeBssid(wifiInfo.getBSSID());
                }
            }

            JSONObject out = new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_WIFI)
                .put("wifiEnabled", wifiEnabled)
                .put("connected", connected)
                .put("ssid", ssid == null ? JSONObject.NULL : ssid)
                .put("bssid", bssid == null ? JSONObject.NULL : bssid)
                .put("ipAddress", ipAddress == null ? JSONObject.NULL : ipAddress)
                .put("linkSpeedMbps", linkSpeedMbps)
                .put("frequencyMhz", frequencyMhz)
                .put("rssiDbm", rssiDbm)
                .put("signalLevel", signalLevel)
                .put("supplicantState", supplicantState)
                .put("ssidPermissionGranted", hasFineLocation)
                .put("locationEnabled", locationEnabled);
            if (txLinkSpeedMbps >= 0) out.put("txLinkSpeedMbps", txLinkSpeedMbps);
            if (rxLinkSpeedMbps >= 0) out.put("rxLinkSpeedMbps", rxLinkSpeedMbps);
            if (!hasFineLocation) {
                out.put("ssidNote", "ACCESS_FINE_LOCATION requerido para leer SSID/BSSID en Android 8.1+");
            } else if (!locationEnabled && connected && ssid == null) {
                out.put("ssidNote", "Servicios de ubicación desactivados; Android oculta SSID/BSSID hasta habilitarlos");
            }
            return CapabilityResponse.ok(out);
        });
    }

    // =========================================================================
    // 4. Own Notifications (post / cancel / list)
    // =========================================================================

    CapabilityResponse postNotification(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_NOTIFICATION, "post", false, () -> {
            Context ctx = requireContext();
            if (Build.VERSION.SDK_INT >= 33 && !hasPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_NOTIFICATION,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso POST_NOTIFICATIONS denegado. Otorgalo antes de publicar notificaciones.",
                    Manifest.permission.POST_NOTIFICATIONS
                );
            }
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_NOTIFICATION,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "NotificationManager no disponible"
                );
            }
            if (!nm.areNotificationsEnabled()) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_NOTIFICATION,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Las notificaciones de Companion están deshabilitadas en Ajustes del sistema",
                    Manifest.permission.POST_NOTIFICATIONS
                );
            }

            String rawId = args.optString("id", "").trim();
            String id = rawId.isEmpty()
                ? ("n_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6))
                : NativeCapabilityPolicy.validateNotificationId(rawId);
            String title = args.optString("title", "Autamedica Companion").trim();
            if (title.length() > NativeCapabilityPolicy.NOTIFICATION_MAX_TITLE_LEN) {
                title = title.substring(0, NativeCapabilityPolicy.NOTIFICATION_MAX_TITLE_LEN);
            }
            String content = args.optString("content",
                args.optString("text", args.optString("body", ""))).trim();
            if (content.isEmpty()) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_NOTIFICATION,
                    NativeCapabilityPolicy.ERR_INVALID_ARGUMENT,
                    "Se requiere 'content' (o 'text') para publicar la notificación"
                );
            }
            if (content.length() > NativeCapabilityPolicy.NOTIFICATION_MAX_CONTENT_LEN) {
                content = content.substring(0, NativeCapabilityPolicy.NOTIFICATION_MAX_CONTENT_LEN);
            }
            String priority = NativeCapabilityPolicy.normalizeNotificationPriority(args.optString("priority", "default"));
            boolean ongoing = args.optBoolean("ongoing", false);
            boolean autoCancel = args.optBoolean("auto_cancel", !ongoing);

            ensureNativeNotificationChannels(nm);
            String channelId = "high".equals(priority) ? CHANNEL_HIGH
                : "low".equals(priority) ? CHANNEL_LOW : CHANNEL_DEFAULT;
            int androidId = NativeCapabilityPolicy.notificationIdToInt(id);

            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, channelId)
                : new Notification.Builder(ctx);
            builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(content)
                .setStyle(new Notification.BigTextStyle().bigText(content))
                .setOngoing(ongoing)
                .setAutoCancel(autoCancel);

            nm.notify(NATIVE_NOTIFICATION_TAG, androidId, builder.build());
            long nowMs = System.currentTimeMillis();
            postedNotifications.put(id, new PostedNotificationMeta(id, androidId, priority, ongoing, nowMs));

            // NOTE: Never return or log sensitive notification text in audit; metadata only.
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_NOTIFICATION)
                .put("id", id)
                .put("androidId", androidId)
                .put("priority", priority)
                .put("ongoing", ongoing)
                .put("postedAtMs", nowMs));
        });
    }

    CapabilityResponse cancelNotification(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_NOTIFICATION, "cancel", false, () -> {
            Context ctx = requireContext();
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_NOTIFICATION,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "NotificationManager no disponible"
                );
            }
            boolean all = args.optBoolean("all", false);
            if (all) {
                int cancelledCount = 0;
                for (PostedNotificationMeta meta : new ArrayList<>(postedNotifications.values())) {
                    nm.cancel(NATIVE_NOTIFICATION_TAG, meta.androidId);
                    postedNotifications.remove(meta.id);
                    cancelledCount++;
                }
                return CapabilityResponse.ok(new JSONObject()
                    .put("ok", true)
                    .put("capability", NativeCapabilityPolicy.CAP_NOTIFICATION)
                    .put("cancelledAll", true)
                    .put("cancelledCount", cancelledCount));
            }

            String id = NativeCapabilityPolicy.validateNotificationId(args.optString("id", ""));
            int androidId = NativeCapabilityPolicy.notificationIdToInt(id);
            nm.cancel(NATIVE_NOTIFICATION_TAG, androidId);
            boolean wasTracked = postedNotifications.remove(id) != null;
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_NOTIFICATION)
                .put("id", id)
                .put("androidId", androidId)
                .put("wasTracked", wasTracked)
                .put("cancelled", true));
        });
    }

    CapabilityResponse listOwnNotifications() {
        return audited(NativeCapabilityPolicy.CAP_NOTIFICATION, "list", false, () -> {
            JSONArray items = new JSONArray();
            for (PostedNotificationMeta meta : postedNotifications.values()) {
                items.put(new JSONObject()
                    .put("id", meta.id)
                    .put("androidId", meta.androidId)
                    .put("priority", meta.priority)
                    .put("ongoing", meta.ongoing)
                    .put("postedAtMs", meta.postedAtMs));
            }
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_NOTIFICATION)
                .put("count", items.length())
                .put("notifications", items));
        });
    }

    private static void ensureNativeNotificationChannels(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26) return;
        nm.createNotificationChannel(new NotificationChannel(
            CHANNEL_LOW, "Notificaciones Companion (baja)", NotificationManager.IMPORTANCE_LOW
        ));
        nm.createNotificationChannel(new NotificationChannel(
            CHANNEL_DEFAULT, "Notificaciones Companion", NotificationManager.IMPORTANCE_DEFAULT
        ));
        nm.createNotificationChannel(new NotificationChannel(
            CHANNEL_HIGH, "Notificaciones Companion (alta)", NotificationManager.IMPORTANCE_HIGH
        ));
    }

    // =========================================================================
    // 5. Clipboard (NEVER log content; optional approval gate)
    // =========================================================================

    CapabilityResponse readClipboard(boolean requestApprovalOverride, String approvalReason) {
        boolean needApproval = requestApprovalOverride
            || CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CLIPBOARD);
        return audited(NativeCapabilityPolicy.CAP_CLIPBOARD, "read", needApproval, () -> {
            if (needApproval) {
                CapabilityResponse denied = enforceApprovalGate(
                    NativeCapabilityPolicy.CAP_CLIPBOARD,
                    nonEmpty(approvalReason, "Lectura del portapapeles"),
                    NativeCapabilityPolicy.APPROVAL_DEFAULT_TIMEOUT_MS
                );
                if (denied != null) return denied;
            }
            Context ctx = requireContext();
            AccessibilityControlService a11y = AccessibilityControlService.getInstance();
            ClipboardReadAttempt direct = readClipboardDirect(ctx, a11y);
            String text;
            if (direct.restrictedInBackground) {
                // Focus-assisted fallback for Android 10+ background clipboard restriction
                text = readClipboardWithFocusFallback(ctx);
                if (text == null) {
                    return CapabilityResponse.fail(
                        NativeCapabilityPolicy.CAP_CLIPBOARD,
                        NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED,
                        "Android restringió la lectura del portapapeles en segundo plano y no se pudo obtener foco"
                    );
                }
            } else {
                text = direct.text;
            }
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_CLIPBOARD)
                .put("text", text)
                .put("length", text.length())
                .put("approvalUsed", needApproval));
        });
    }

    CapabilityResponse writeClipboard(JSONObject args) {
        boolean needApproval = args.optBoolean("require_approval", false)
            || CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CLIPBOARD);
        return audited(NativeCapabilityPolicy.CAP_CLIPBOARD, "write", needApproval, () -> {
            if (!args.has("text") || args.isNull("text")) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_CLIPBOARD,
                    NativeCapabilityPolicy.ERR_INVALID_ARGUMENT,
                    "Se requiere el campo 'text' para escribir el portapapeles"
                );
            }
            String text = NativeCapabilityPolicy.validateClipboardWriteText(args.optString("text", ""));
            if (needApproval) {
                CapabilityResponse denied = enforceApprovalGate(
                    NativeCapabilityPolicy.CAP_CLIPBOARD,
                    nonEmpty(args.optString("approval_reason", ""), "Escritura en el portapapeles"),
                    NativeCapabilityPolicy.clampApprovalTimeoutMs(args.optLong("approval_timeout_ms", 0L))
                );
                if (denied != null) return denied;
            }
            Context ctx = requireContext();
            AccessibilityControlService a11y = AccessibilityControlService.getInstance();
            boolean ok;
            if (a11y != null) {
                ok = a11y.setClipboard(text);
            } else {
                ok = onMain(() -> {
                    ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm == null) return false;
                    cm.setPrimaryClip(ClipData.newPlainText("autamedica", text));
                    return true;
                });
            }
            if (!ok) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_CLIPBOARD,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "ClipboardManager no disponible"
                );
            }
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_CLIPBOARD)
                .put("written", true)
                .put("length", text.length())
                .put("approvalUsed", needApproval));
        });
    }

    private static final class ClipboardReadAttempt {
        final String text;
        final boolean restrictedInBackground;

        ClipboardReadAttempt(String text, boolean restrictedInBackground) {
            this.text = text == null ? "" : text;
            this.restrictedInBackground = restrictedInBackground;
        }
    }

    private ClipboardReadAttempt readClipboardDirect(Context ctx, AccessibilityControlService a11y) throws Exception {
        return onMain(() -> {
            Context target = a11y != null ? a11y : ctx;
            ClipboardManager cm = (ClipboardManager) target.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) return new ClipboardReadAttempt("", false);
            if (!cm.hasPrimaryClip()) return new ClipboardReadAttempt("", false);
            ClipData clip = cm.getPrimaryClip();
            if (clip == null) {
                return new ClipboardReadAttempt("", true);
            }
            if (clip.getItemCount() == 0) return new ClipboardReadAttempt("", false);
            CharSequence seq = clip.getItemAt(0).coerceToText(target);
            return new ClipboardReadAttempt(seq == null ? "" : seq.toString(), false);
        });
    }

    private String readClipboardWithFocusFallback(Context ctx) {
        String reqId = NativePromptCoordinator.shared().createRequest();
        Intent intent = new Intent(ctx, NativePermissionActivity.class);
        intent.putExtra(NativePermissionActivity.EXTRA_REQUEST_ID, reqId);
        intent.putExtra(NativePermissionActivity.EXTRA_MODE, NativePermissionActivity.MODE_CLIPBOARD_READ);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        try {
            launchActivity(ctx, intent);
        } catch (Exception err) {
            NativePromptCoordinator.shared().cancelPending(
                reqId, NativePromptCoordinator.PromptResult.failure(NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED, safeError(err))
            );
            return null;
        }
        NativePromptCoordinator.PromptResult res = NativePromptCoordinator.shared().awaitResult(reqId, 2_500L);
        return res.ok ? (res.textValue == null ? "" : res.textValue) : null;
    }

    // =========================================================================
    // 6. Dialog (confirm / text / select with bounded timeout & cancel)
    // =========================================================================

    CapabilityResponse showDialog(JSONObject args) {
        String rawType = args.optString("type", "confirm");
        String actionLabel = rawType == null || rawType.trim().isEmpty() ? "confirm" : rawType.trim().toLowerCase(Locale.ROOT);
        return audited(NativeCapabilityPolicy.CAP_DIALOG, actionLabel, false, () -> {
            Context ctx = requireContext();
            String dialogType = NativeCapabilityPolicy.normalizeDialogType(rawType);
            long timeoutMs = NativeCapabilityPolicy.clampDialogTimeoutMs(args.optLong("timeout_ms", 0L));
            String title = clampString(args.optString("title", "Autamedica Companion"), 256);
            String message = clampString(args.optString("message", args.optString("prompt", "")), NativeCapabilityPolicy.DIALOG_MAX_TEXT_LEN);

            ArrayList<String> options = null;
            if ("select".equals(dialogType)) {
                List<String> rawOptions = new ArrayList<>();
                JSONArray arr = args.optJSONArray("options");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        rawOptions.add(arr.optString(i, ""));
                    }
                }
                options = new ArrayList<>(NativeCapabilityPolicy.validateDialogOptions(rawOptions));
            }

            String reqId = NativePromptCoordinator.shared().createRequest();
            Intent intent = new Intent(ctx, NativeDialogActivity.class);
            intent.putExtra(NativeDialogActivity.EXTRA_REQUEST_ID, reqId);
            intent.putExtra(NativeDialogActivity.EXTRA_DIALOG_TYPE, dialogType);
            intent.putExtra(NativeDialogActivity.EXTRA_TITLE, title);
            intent.putExtra(NativeDialogActivity.EXTRA_MESSAGE, message);
            intent.putExtra(NativeDialogActivity.EXTRA_POSITIVE_LABEL, clampString(args.optString("positive_label", ""), 64));
            intent.putExtra(NativeDialogActivity.EXTRA_NEGATIVE_LABEL, clampString(args.optString("negative_label", ""), 64));
            if ("text".equals(dialogType)) {
                intent.putExtra(NativeDialogActivity.EXTRA_HINT, clampString(args.optString("hint", ""), 256));
                intent.putExtra(NativeDialogActivity.EXTRA_INITIAL_TEXT, clampString(args.optString("initial_text", ""), 1024));
                intent.putExtra(NativeDialogActivity.EXTRA_INPUT_TYPE, args.optString("input_type", "text"));
                intent.putExtra(NativeDialogActivity.EXTRA_MULTILINE, args.optBoolean("multiline", false));
            } else if ("select".equals(dialogType)) {
                intent.putStringArrayListExtra(NativeDialogActivity.EXTRA_OPTIONS, options);
                intent.putExtra(NativeDialogActivity.EXTRA_MULTI_SELECT, args.optBoolean("multi_select", false));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);

            try {
                launchActivity(ctx, intent);
            } catch (Exception launchErr) {
                NativePromptCoordinator.shared().cancelPending(
                    reqId, NativePromptCoordinator.PromptResult.failure(NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED, safeError(launchErr))
                );
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_DIALOG,
                    NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED,
                    "No se pudo mostrar el diálogo desde segundo plano: " + safeError(launchErr)
                );
            }

            NativePromptCoordinator.PromptResult res = NativePromptCoordinator.shared().awaitResult(reqId, timeoutMs);
            if (!res.ok) {
                JSONObject errPayload = new JSONObject()
                    .put("ok", false)
                    .put("capability", NativeCapabilityPolicy.CAP_DIALOG)
                    .put("type", dialogType)
                    .put("action", res.action)
                    .put("reason", res.reason)
                    .put("error", res.error);
                return new CapabilityResponse(
                    NativeCapabilityPolicy.httpStatusForReason(res.reason),
                    false,
                    res.reason,
                    errPayload
                );
            }

            JSONObject out = new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_DIALOG)
                .put("type", dialogType)
                .put("action", res.action);
            if ("confirm".equals(dialogType)) {
                out.put("confirmed", Boolean.TRUE.equals(res.booleanValue));
            } else if ("text".equals(dialogType)) {
                out.put("text", res.textValue == null ? "" : res.textValue);
            } else if ("select".equals(dialogType)) {
                if (res.selectedIndex != null) out.put("selectedIndex", res.selectedIndex);
                if (res.selectedValue != null) out.put("selectedValue", res.selectedValue);
                JSONArray idxArr = new JSONArray();
                for (Integer idx : res.selectedIndices) idxArr.put(idx);
                JSONArray valArr = new JSONArray();
                for (String v : res.selectedValues) valArr.put(v);
                out.put("selectedIndices", idxArr);
                out.put("selectedValues", valArr);
            }
            return CapabilityResponse.ok(out);
        });
    }

    // =========================================================================
    // 7. Camera (list / headless capture / download photo)
    // =========================================================================

    CapabilityResponse listCameras() {
        return audited(NativeCapabilityPolicy.CAP_CAMERA, "list", false, () -> {
            Context ctx = requireContext();
            try {
                JSONArray cameras = NativeCameraCapture.listCameras(ctx);
                return CapabilityResponse.ok(new JSONObject()
                    .put("ok", true)
                    .put("capability", NativeCapabilityPolicy.CAP_CAMERA)
                    .put("count", cameras.length())
                    .put("cameras", cameras));
            } catch (SecurityException secErr) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_CAMERA,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso CAMERA denegado",
                    Manifest.permission.CAMERA
                );
            }
        });
    }

    CapabilityResponse capturePhoto(JSONObject args) {
        boolean needApproval = args.optBoolean("require_approval", false)
            || CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CAMERA);
        return audited(NativeCapabilityPolicy.CAP_CAMERA, "capture", needApproval, () -> {
            Context ctx = requireContext();
            String facing = NativeCapabilityPolicy.normalizeCameraFacing(args.optString("facing", "back"));
            String cameraId = args.optString("camera_id", "").trim();
            int quality = NativeCapabilityPolicy.clampCameraQuality(args.optInt("quality", 0));
            int maxWidth = Math.max(0, Math.min(4096, args.optInt("max_width", NativeCapabilityPolicy.CAMERA_DEFAULT_MAX_WIDTH)));
            long timeoutMs = NativeCapabilityPolicy.clampCameraTimeoutMs(args.optLong("timeout_ms", 0L));
            boolean includeBase64 = args.optBoolean("include_base64", false);

            if (!hasPermission(ctx, Manifest.permission.CAMERA)) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_CAMERA,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso CAMERA denegado. Solicitá permiso con POST /v1/native/permissions/request (capability=camera).",
                    Manifest.permission.CAMERA
                );
            }

            if (needApproval) {
                CapabilityResponse denied = enforceApprovalGate(
                    NativeCapabilityPolicy.CAP_CAMERA,
                    nonEmpty(args.optString("approval_reason", ""), "Captura de foto con cámara (" + facing + ")"),
                    NativeCapabilityPolicy.clampApprovalTimeoutMs(args.optLong("approval_timeout_ms", 0L))
                );
                if (denied != null) return denied;
            }

            NativeCameraCapture.CaptureOutcome outcome = NativeCameraCapture.capturePhoto(
                ctx, facing, cameraId, quality, maxWidth, timeoutMs, includeBase64
            );
            if (!outcome.ok) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_CAMERA,
                    outcome.reason,
                    outcome.error,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED.equals(outcome.reason) ? Manifest.permission.CAMERA : null
                );
            }
            outcome.payload.put("approvalUsed", needApproval);
            return CapabilityResponse.ok(outcome.payload);
        });
    }

    byte[] readCapturedPhoto(String photoId) throws Exception {
        Context ctx = requireContext();
        if (ctx == null) return null;
        return NativeCameraCapture.readPhotoBytes(ctx, photoId);
    }

    // =========================================================================
    // 8. Location (NEVER log coordinates; optional approval gate)
    // =========================================================================

    CapabilityResponse getLocation(JSONObject args) {
        boolean needApproval = args.optBoolean("require_approval", false)
            || CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_LOCATION);
        return audited(NativeCapabilityPolicy.CAP_LOCATION, "current", needApproval, () -> {
            Context ctx = requireContext();
            String accuracy = NativeCapabilityPolicy.normalizeLocationAccuracy(args.optString("accuracy", "high"));
            long timeoutMs = NativeCapabilityPolicy.clampLocationTimeoutMs(args.optLong("timeout_ms", 0L));
            long maxAgeMs = Math.max(0L, Math.min(3_600_000L, args.optLong("max_age_ms", 0L)));
            boolean fallbackLastKnown = args.optBoolean("fallback_last_known", false);

            boolean fineGranted = hasPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION);
            boolean coarseGranted = hasPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION);
            if ("high".equals(accuracy) && !fineGranted) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_LOCATION,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso ACCESS_FINE_LOCATION denegado para ubicación de alta precisión",
                    Manifest.permission.ACCESS_FINE_LOCATION
                );
            }
            if (!fineGranted && !coarseGranted) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_LOCATION,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permisos de ubicación denegados (ACCESS_FINE_LOCATION / ACCESS_COARSE_LOCATION)",
                    Manifest.permission.ACCESS_COARSE_LOCATION
                );
            }

            if (needApproval) {
                CapabilityResponse denied = enforceApprovalGate(
                    NativeCapabilityPolicy.CAP_LOCATION,
                    nonEmpty(args.optString("approval_reason", ""), "Consulta de ubicación actual (" + accuracy + ")"),
                    NativeCapabilityPolicy.clampApprovalTimeoutMs(args.optLong("approval_timeout_ms", 0L))
                );
                if (denied != null) return denied;
            }

            NativeLocationFetcher.LocationOutcome outcome = NativeLocationFetcher.fetchLocation(
                ctx, accuracy, timeoutMs, maxAgeMs, fallbackLastKnown
            );
            if (!outcome.ok) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_LOCATION,
                    outcome.reason,
                    outcome.error,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED.equals(outcome.reason)
                        ? Manifest.permission.ACCESS_FINE_LOCATION : null
                );
            }
            outcome.payload.put("approvalUsed", needApproval);
            return CapabilityResponse.ok(outcome.payload);
        });
    }

    // =========================================================================
    // 9. Job Scheduler (schedule / list / cancel — survives process restart)
    // =========================================================================

    CapabilityResponse scheduleJob(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_JOB_SCHEDULER, "schedule", false, () -> {
            Context ctx = requireContext();
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_JOB_SCHEDULER,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "JobScheduler no disponible"
                );
            }

            String rawId = args.optString("job_id", args.optString("id", "")).trim();
            String jobId = rawId.isEmpty()
                ? ("job_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6))
                : NativeCapabilityPolicy.validateJobId(rawId);
            String mode = NativeCapabilityPolicy.normalizeJobMode(args.optString("mode", "once"));
            String actionType = NativeCapabilityPolicy.normalizeJobActionType(args.optString("action_type", "record"));
            String networkType = NativeCapabilityPolicy.normalizeJobNetworkType(args.optString("network", "none"));
            boolean requiresCharging = args.optBoolean("requires_charging", false);
            boolean requiresBatteryNotLow = args.optBoolean("requires_battery_not_low", false);
            boolean requiresDeviceIdle = args.optBoolean("requires_device_idle", false);
            boolean persisted = args.optBoolean("persisted", true);
            long delayMs = 0L;
            long intervalMs = 0L;
            long overrideDeadlineMs = Math.max(0L, args.optLong("override_deadline_ms", 0L));

            if ("periodic".equals(mode)) {
                intervalMs = NativeCapabilityPolicy.validatePeriodicIntervalMs(args.optLong("interval_ms", 0L));
            } else {
                delayMs = NativeCapabilityPolicy.clampJobDelayMs(args.optLong("delay_ms", 5_000L));
            }

            JSONObject actionPayload = args.optJSONObject("payload");
            String payloadJson = actionPayload == null ? "{}" : actionPayload.toString();
            if (payloadJson.length() > 4096) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_JOB_SCHEDULER,
                    NativeCapabilityPolicy.ERR_INVALID_ARGUMENT,
                    "payload de trabajo demasiado grande (máximo 4096 bytes)"
                );
            }

            int androidJobId = NativeJobSchedulerStore.shared().allocateAndroidJobId(jobId);
            ComponentName serviceComponent = new ComponentName(ctx, CompanionNativeJobService.class);
            JobInfo.Builder builder = new JobInfo.Builder(androidJobId, serviceComponent)
                .setRequiredNetworkType(mapAndroidNetworkType(networkType))
                .setRequiresCharging(requiresCharging)
                .setRequiresBatteryNotLow(requiresBatteryNotLow)
                .setRequiresDeviceIdle(requiresDeviceIdle)
                .setPersisted(persisted);

            if ("periodic".equals(mode)) {
                builder.setPeriodic(intervalMs);
            } else {
                if (delayMs > 0L) {
                    builder.setMinimumLatency(delayMs);
                }
                if (overrideDeadlineMs > 0L) {
                    builder.setOverrideDeadline(Math.max(delayMs + 1_000L, overrideDeadlineMs));
                }
            }

            long nowMs = System.currentTimeMillis();
            NativeJobSchedulerStore.ScheduledJobRecord rec = new NativeJobSchedulerStore.ScheduledJobRecord(
                jobId, androidJobId, mode, actionType, payloadJson,
                delayMs, intervalMs, networkType, requiresCharging,
                requiresBatteryNotLow, requiresDeviceIdle, persisted,
                NativeJobSchedulerStore.STATUS_SCHEDULED, nowMs, 0L, 0, ""
            );
            NativeJobSchedulerStore.shared().save(rec);

            int scheduleResult = js.schedule(builder.build());
            if (scheduleResult != JobScheduler.RESULT_SUCCESS) {
                NativeJobSchedulerStore.shared().markCancelled(jobId);
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_JOB_SCHEDULER,
                    NativeCapabilityPolicy.ERR_INTERNAL_ERROR,
                    "Android JobScheduler rechazó la programación (RESULT_FAILURE)"
                );
            }

            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_JOB_SCHEDULER)
                .put("scheduled", true)
                .put("job", jobRecordToJson(rec, true)));
        });
    }

    CapabilityResponse listJobs(int limit) {
        return audited(NativeCapabilityPolicy.CAP_JOB_SCHEDULER, "list", false, () -> {
            Context ctx = requireContext();
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            Set<Integer> pendingIds = new HashSet<>();
            if (js != null) {
                List<JobInfo> allPending = js.getAllPendingJobs();
                if (allPending != null) {
                    for (JobInfo info : allPending) {
                        pendingIds.add(info.getId());
                    }
                }
            }
            List<NativeJobSchedulerStore.ScheduledJobRecord> stored = NativeJobSchedulerStore.shared().list(limit);
            JSONArray arr = new JSONArray();
            for (NativeJobSchedulerStore.ScheduledJobRecord rec : stored) {
                arr.put(jobRecordToJson(rec, pendingIds.contains(rec.androidJobId)));
            }
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_JOB_SCHEDULER)
                .put("count", arr.length())
                .put("pendingSystemCount", pendingIds.size())
                .put("jobs", arr));
        });
    }

    CapabilityResponse cancelJob(String jobId, boolean cancelAll) {
        return audited(NativeCapabilityPolicy.CAP_JOB_SCHEDULER, "cancel", false, () -> {
            Context ctx = requireContext();
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_JOB_SCHEDULER,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "JobScheduler no disponible"
                );
            }
            if (cancelAll) {
                List<NativeJobSchedulerStore.ScheduledJobRecord> all = NativeJobSchedulerStore.shared().list(200);
                for (NativeJobSchedulerStore.ScheduledJobRecord rec : all) {
                    js.cancel(rec.androidJobId);
                }
                int cancelled = NativeJobSchedulerStore.shared().markAllCancelled();
                return CapabilityResponse.ok(new JSONObject()
                    .put("ok", true)
                    .put("capability", NativeCapabilityPolicy.CAP_JOB_SCHEDULER)
                    .put("cancelledAll", true)
                    .put("cancelledCount", cancelled));
            }

            String validId = NativeCapabilityPolicy.validateJobId(jobId);
            NativeJobSchedulerStore.ScheduledJobRecord rec = NativeJobSchedulerStore.shared().findById(validId);
            if (rec == null) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_JOB_SCHEDULER,
                    NativeCapabilityPolicy.ERR_NOT_FOUND,
                    "Trabajo programado no encontrado: " + validId
                );
            }
            js.cancel(rec.androidJobId);
            NativeJobSchedulerStore.shared().markCancelled(validId);
            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_JOB_SCHEDULER)
                .put("jobId", validId)
                .put("androidJobId", rec.androidJobId)
                .put("cancelled", true));
        });
    }

    private static int mapAndroidNetworkType(String networkType) {
        switch (networkType) {
            case "any": return JobInfo.NETWORK_TYPE_ANY;
            case "unmetered": return JobInfo.NETWORK_TYPE_UNMETERED;
            case "cellular":
                return Build.VERSION.SDK_INT >= 28 ? JobInfo.NETWORK_TYPE_CELLULAR : JobInfo.NETWORK_TYPE_ANY;
            case "none":
            default:
                return JobInfo.NETWORK_TYPE_NONE;
        }
    }

    private static JSONObject jobRecordToJson(NativeJobSchedulerStore.ScheduledJobRecord rec, boolean pendingInSystem)
            throws Exception {
        return new JSONObject()
            .put("jobId", rec.jobId)
            .put("androidJobId", rec.androidJobId)
            .put("mode", rec.mode)
            .put("actionType", rec.actionType)
            .put("delayMs", rec.delayMs)
            .put("intervalMs", rec.intervalMs)
            .put("network", rec.networkType)
            .put("requiresCharging", rec.requiresCharging)
            .put("requiresBatteryNotLow", rec.requiresBatteryNotLow)
            .put("requiresDeviceIdle", rec.requiresDeviceIdle)
            .put("persisted", rec.persisted)
            .put("status", rec.status)
            .put("pendingInSystem", pendingInSystem)
            .put("createdAtMs", rec.createdAtMs)
            .put("lastRunAtMs", rec.lastRunAtMs)
            .put("runCount", rec.runCount)
            .put("lastResult", rec.lastResult);
    }

    // =========================================================================
    // 10. Toast (short / long; NEVER log text)
    // =========================================================================

    CapabilityResponse showToast(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_TOAST, "show", false, () -> {
            Context ctx = requireContext();
            String text = NativeCapabilityPolicy.validateToastText(args.optString("text", ""));
            String duration = NativeCapabilityPolicy.normalizeToastDuration(args.optString("duration", "short"));
            int androidDuration = "long".equals(duration) ? Toast.LENGTH_LONG : Toast.LENGTH_SHORT;

            onMain(() -> {
                Toast.makeText(ctx, text, androidDuration).show();
                return true;
            });

            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_TOAST)
                .put("shown", true)
                .put("duration", duration)
                .put("lengthChars", text.length()));
        });
    }

    // =========================================================================
    // 11. Vibrate (bounded duration or pattern)
    // =========================================================================

    @SuppressWarnings("deprecation")
    CapabilityResponse vibrate(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_VIBRATE, "vibrate", false, () -> {
            Context ctx = requireContext();
            if (!hasPermission(ctx, Manifest.permission.VIBRATE)) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_VIBRATE,
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso VIBRATE no concedido",
                    Manifest.permission.VIBRATE
                );
            }
            Vibrator vibrator = resolveVibrator(ctx);
            if (vibrator == null || !vibrator.hasVibrator()) {
                return CapabilityResponse.fail(
                    NativeCapabilityPolicy.CAP_VIBRATE,
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "El dispositivo no tiene vibrador disponible"
                );
            }

            if (args.optBoolean("cancel", false)) {
                vibrator.cancel();
                return CapabilityResponse.ok(new JSONObject()
                    .put("ok", true)
                    .put("capability", NativeCapabilityPolicy.CAP_VIBRATE)
                    .put("cancelled", true));
            }

            VibrationEffect effect;
            String mode;
            long totalMs;
            if (args.has("pattern_ms") && !args.isNull("pattern_ms")) {
                JSONArray rawArr = args.optJSONArray("pattern_ms");
                if (rawArr == null) {
                    return CapabilityResponse.fail(
                        NativeCapabilityPolicy.CAP_VIBRATE,
                        NativeCapabilityPolicy.ERR_INVALID_ARGUMENT,
                        "pattern_ms debe ser un array de milisegundos"
                    );
                }
                List<Long> steps = new ArrayList<>(rawArr.length());
                for (int i = 0; i < rawArr.length(); i++) {
                    steps.add(rawArr.optLong(i, -1L));
                }
                long[] pattern = NativeCapabilityPolicy.validateVibratePattern(steps);
                effect = VibrationEffect.createWaveform(pattern, -1);
                mode = "pattern";
                totalMs = 0L;
                for (long p : pattern) totalMs += p;
            } else {
                long durationMs = NativeCapabilityPolicy.clampVibrateDurationMs(
                    args.optLong("duration_ms", NativeCapabilityPolicy.VIBRATE_DEFAULT_MS)
                );
                int amp = NativeCapabilityPolicy.clampVibrateAmplitude(args.optInt("amplitude", -1));
                int androidAmp = amp < 0 ? VibrationEffect.DEFAULT_AMPLITUDE : amp;
                effect = VibrationEffect.createOneShot(durationMs, androidAmp);
                mode = "oneshot";
                totalMs = durationMs;
            }

            if (Build.VERSION.SDK_INT >= 33) {
                VibrationAttributes attrs = VibrationAttributes.createForUsage(VibrationAttributes.USAGE_NOTIFICATION);
                vibrator.vibrate(effect, attrs);
            } else {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                vibrator.vibrate(effect, attrs);
            }

            return CapabilityResponse.ok(new JSONObject()
                .put("ok", true)
                .put("capability", NativeCapabilityPolicy.CAP_VIBRATE)
                .put("vibrated", true)
                .put("mode", mode)
                .put("totalDurationMs", totalMs));
        });
    }

    CapabilityResponse cancelVibrate() {
        JSONObject args = new JSONObject();
        try { args.put("cancel", true); } catch (Exception ignored) {}
        return vibrate(args);
    }

    @SuppressWarnings("deprecation")
    private static Vibrator resolveVibrator(Context ctx) {
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm == null ? null : vm.getDefaultVibrator();
        }
        return (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
    }

    // =========================================================================
    // 12. Fingerprint / On-screen Approval Gate
    // =========================================================================

    CapabilityResponse getApprovalStatus() {
        return audited(NativeCapabilityPolicy.CAP_APPROVAL, "status", false, () ->
            CapabilityResponse.ok(approvalStatusJson().put("ok", true).put("capability", NativeCapabilityPolicy.CAP_APPROVAL))
        );
    }

    CapabilityResponse requestApproval(JSONObject args) {
        return audited(NativeCapabilityPolicy.CAP_APPROVAL, "request", true, () -> {
            String title = clampString(args.optString("title", "Aprobación requerida"), 128);
            String subtitle = clampString(args.optString("subtitle", "Autamedica Companion"), 128);
            String description = clampString(
                args.optString("description", args.optString("reason", "Confirmá en el dispositivo para continuar.")),
                512
            );
            String method = NativeCapabilityPolicy.normalizeApprovalMethod(args.optString("method", "auto"));
            boolean requireBiometricOnly = args.optBoolean("require_biometric_only", false);
            long timeoutMs = NativeCapabilityPolicy.clampApprovalTimeoutMs(args.optLong("timeout_ms", 0L));

            NativePromptCoordinator.PromptResult res = launchApprovalPrompt(
                title, subtitle, description, method, requireBiometricOnly, timeoutMs
            );

            JSONObject out = new JSONObject()
                .put("ok", res.ok)
                .put("capability", NativeCapabilityPolicy.CAP_APPROVAL)
                .put("approved", res.ok && Boolean.TRUE.equals(res.booleanValue))
                .put("decision", res.action)
                .put("method", res.method);
            if (!res.ok) {
                out.put("reason", res.reason);
                out.put("error", res.error);
                return new CapabilityResponse(
                    NativeCapabilityPolicy.httpStatusForReason(res.reason),
                    false,
                    res.reason,
                    out
                );
            }
            return CapabilityResponse.ok(out);
        });
    }

    private CapabilityResponse enforceApprovalGate(String capability, String description, long timeoutMs) throws Exception {
        NativePromptCoordinator.PromptResult res = launchApprovalPrompt(
            "Autorizar acción sensible",
            "Autamedica Companion — " + capability,
            description,
            "auto",
            false,
            timeoutMs
        );
        if (res.ok && Boolean.TRUE.equals(res.booleanValue)) {
            return null; // Approved
        }
        String mappedReason;
        if (NativeCapabilityPolicy.ERR_TIMEOUT.equals(res.reason)) {
            mappedReason = NativeCapabilityPolicy.ERR_APPROVAL_TIMEOUT;
        } else if (NativeCapabilityPolicy.ERR_USER_CANCELLED.equals(res.reason)) {
            mappedReason = NativeCapabilityPolicy.ERR_APPROVAL_CANCELLED;
        } else {
            mappedReason = NativeCapabilityPolicy.ERR_APPROVAL_REJECTED;
        }
        JSONObject payload = new JSONObject()
            .put("ok", false)
            .put("capability", capability)
            .put("approved", false)
            .put("decision", res.action)
            .put("approvalMethod", res.method)
            .put("reason", mappedReason)
            .put("error", res.error.isEmpty() ? "Acción sensible bloqueada: sin aprobación en el dispositivo" : res.error);
        return new CapabilityResponse(
            NativeCapabilityPolicy.httpStatusForReason(mappedReason),
            false,
            mappedReason,
            payload
        );
    }

    private NativePromptCoordinator.PromptResult launchApprovalPrompt(
            String title,
            String subtitle,
            String description,
            String method,
            boolean requireBiometricOnly,
            long timeoutMs) {
        Context ctx = requireContext();
        String reqId = NativePromptCoordinator.shared().createRequest();
        Intent intent = new Intent(ctx, NativeApprovalActivity.class);
        intent.putExtra(NativeApprovalActivity.EXTRA_REQUEST_ID, reqId);
        intent.putExtra(NativeApprovalActivity.EXTRA_TITLE, title);
        intent.putExtra(NativeApprovalActivity.EXTRA_SUBTITLE, subtitle);
        intent.putExtra(NativeApprovalActivity.EXTRA_DESCRIPTION, description);
        intent.putExtra(NativeApprovalActivity.EXTRA_METHOD, method);
        intent.putExtra(NativeApprovalActivity.EXTRA_REQUIRE_BIOMETRIC_ONLY, requireBiometricOnly);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);

        try {
            launchActivity(ctx, intent);
        } catch (Exception launchErr) {
            NativePromptCoordinator.shared().cancelPending(
                reqId,
                NativePromptCoordinator.PromptResult.failure(NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED, safeError(launchErr))
            );
            return NativePromptCoordinator.PromptResult.failure(
                NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED,
                "No se pudo abrir la pantalla de aprobación desde segundo plano: " + safeError(launchErr)
            );
        }
        return NativePromptCoordinator.shared().awaitResult(reqId, timeoutMs);
    }

    @SuppressWarnings("deprecation")
    private String getBiometricAvailabilityStatus() {
        Context ctx = appContext;
        if (ctx == null) return "unknown";
        if (Build.VERSION.SDK_INT >= 30) {
            BiometricManager bm = ctx.getSystemService(BiometricManager.class);
            if (bm == null) return "no_hardware";
            int code = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.BIOMETRIC_WEAK
            );
            return mapBiometricStatus(code);
        }
        if (Build.VERSION.SDK_INT == 29) {
            BiometricManager bm = ctx.getSystemService(BiometricManager.class);
            return bm == null ? "no_hardware" : mapBiometricStatus(bm.canAuthenticate());
        }
        return Build.VERSION.SDK_INT == 28 ? "api28_prompt_available" : "unsupported";
    }

    private static String mapBiometricStatus(int code) {
        switch (code) {
            case BiometricManager.BIOMETRIC_SUCCESS: return "available";
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE: return "no_hardware";
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE: return "hw_unavailable";
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED: return "none_enrolled";
            case BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED: return "security_update_required";
            default: return "unavailable";
        }
    }

    private JSONObject approvalStatusJson() throws Exception {
        String bioStatus = getBiometricAvailabilityStatus();
        boolean bioAvailable = "available".equals(bioStatus) || "api28_prompt_available".equals(bioStatus);
        return new JSONObject()
            .put("biometricAvailable", bioAvailable)
            .put("biometricStatus", bioStatus)
            .put("screenFallbackAvailable", true)
            .put("approvalPolicy", approvalPolicyJson());
    }

    private static JSONObject approvalPolicyJson() throws Exception {
        CompanionFeatureFlags flags = CompanionFeatureFlags.shared();
        return new JSONObject()
            .put(NativeCapabilityPolicy.CAP_CAMERA, flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CAMERA))
            .put(NativeCapabilityPolicy.CAP_LOCATION, flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_LOCATION))
            .put(NativeCapabilityPolicy.CAP_CLIPBOARD, flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CLIPBOARD))
            .put(NativeCapabilityPolicy.CAP_APPROVAL, flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_BIOMETRIC));
    }

    // =========================================================================
    // Internal helpers & Audit Wrapper
    // =========================================================================

    private interface CapabilityAction {
        CapabilityResponse run() throws Exception;
    }

    private CapabilityResponse audited(
            String capability,
            String action,
            boolean approvalUsed,
            CapabilityAction work) {
        long startUptime = SystemClock.uptimeMillis();
        CapabilityResponse resp;
        try {
            if (requireContext() == null) {
                resp = CapabilityResponse.fail(capability, NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "Companion context not initialized");
            } else {
                resp = work.run();
            }
        } catch (IllegalArgumentException badArg) {
            resp = CapabilityResponse.fail(capability, NativeCapabilityPolicy.ERR_INVALID_ARGUMENT, badArg.getMessage());
        } catch (SecurityException secErr) {
            resp = CapabilityResponse.fail(capability, NativeCapabilityPolicy.ERR_PERMISSION_DENIED, safeError(secErr));
        } catch (Exception err) {
            resp = CapabilityResponse.fail(capability, NativeCapabilityPolicy.ERR_INTERNAL_ERROR, safeError(err));
        }
        long durationMs = Math.max(0L, SystemClock.uptimeMillis() - startUptime);
        NativeCapabilityAuditLog.AuditRecord rec = auditLog.record(
            System.currentTimeMillis(),
            capability,
            action,
            resp.ok,
            resp.outcome,
            durationMs,
            approvalUsed
        );
        android.util.Log.i(LOG_TAG, NativeCapabilityAuditLog.formatSafeLogLine(rec));
        return resp;
    }

    private Context requireContext() {
        return appContext;
    }

    private static boolean hasPermission(Context ctx, String permission) {
        return ctx.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private static boolean isLocationServiceEnabled(Context ctx) {
        try {
            LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return false;
            if (Build.VERSION.SDK_INT >= 28) {
                return lm.isLocationEnabled();
            }
            return lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
                || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void launchActivity(Context ctx, Intent intent) throws Exception {
        onMain(() -> {
            AccessibilityControlService a11y = AccessibilityControlService.getInstance();
            Context launchCtx = a11y != null ? a11y : ctx;
            launchCtx.startActivity(intent);
            return true;
        });
    }

    private <T> T onMain(Callable<T> work) throws Exception {
        if (Looper.myLooper() == Looper.getMainLooper()) return work.call();
        CompletableFuture<T> future = new CompletableFuture<>();
        mainHandler.post(() -> {
            try { future.complete(work.call()); }
            catch (Throwable error) { future.completeExceptionally(error); }
        });
        return future.get(8, TimeUnit.SECONDS);
    }

    private static String clampString(String s, int maxLen) {
        if (s == null) return "";
        String t = s.trim();
        return t.length() > maxLen ? t.substring(0, maxLen) : t;
    }

    private static String nonEmpty(String s, String fallback) {
        return (s == null || s.trim().isEmpty()) ? fallback : s.trim();
    }

    private static String safeError(Throwable err) {
        if (err == null) return "unknown_error";
        String msg = err.getMessage();
        if (msg == null || msg.trim().isEmpty()) return err.getClass().getSimpleName();
        return err.getClass().getSimpleName() + ": " + msg;
    }
}
