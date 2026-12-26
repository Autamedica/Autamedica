package com.autamedica.companion;

import android.content.ComponentName;
import android.content.Context;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.IBinder;
import android.os.RemoteException;

import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import rikka.shizuku.Shizuku;

/**
 * Manages a persistent, self-healing connection to Shizuku and its privileged
 * {@link ShizukuShellUserService} inside {@link CompanionBridgeHost} / FGS.
 *
 * Keeps the UserService bound with exponential backoff across transient binder drops
 * and notifies the owner if MIUI or a device reboot stops {@code shizuku_server}.
 */
final class ShizukuBridgeManager {
    static final int PERMISSION_REQUEST_CODE = 18779;
    private static final long WATCHDOG_INITIAL_DELAY_MS = 5_000L;
    private static final long WATCHDOG_INTERVAL_MS = 15_000L;
    private static final long POST_START_CHECK_DELAY_MS = 8_000L;
    private static final String REBOOT_NOTICE =
        "Tras reiniciar Android 13 sin root, shizuku_server se detiene y requiere reactivar Depuración inalámbrica / Shizuku.";

    static final class ExecResult {
        final int httpStatus;
        final JSONObject payload;

        ExecResult(int httpStatus, JSONObject payload) {
            this.httpStatus = httpStatus;
            this.payload = payload;
        }
    }

    private static final ShizukuBridgeManager SHARED = new ShizukuBridgeManager();

    private final Object lifecycleLock = new Object();
    private final Object stateLock = new Object();

    private volatile Context appContext;
    private volatile boolean started;
    private boolean listenersRegistered;
    private ScheduledExecutorService watchdog;

    private IShizukuShellService userService;
    private boolean bindingInProgress;
    private long bindStartedAtMs;
    private int consecutiveBindFailures;
    private long nextRetryAllowedAtMs;
    private long lastHealthyAtMs;
    private long lastDisconnectAtMs;
    private String lastError = "";
    private boolean alertPosted;

    private final Shizuku.OnBinderReceivedListener binderReceivedListener = () -> {
        CompanionEventBus.shared().record(
            "shizuku_binder_received", ShizukuBridgePolicy.SHIZUKU_PACKAGE, "", false
        );
        synchronized (stateLock) {
            consecutiveBindFailures = 0;
            nextRetryAllowedAtMs = 0L;
            alertPosted = false;
            lastError = "";
            stateLock.notifyAll();
        }
        Context ctx = appContext;
        if (ctx != null) {
            CompanionRuntimeService.clearShizukuAlert(ctx);
            CompanionRuntimeService.refreshNotification(ctx);
        }
        if (safePingBinder() && !safeIsPreV11() && hasPermission()) {
            tryStartBind(true);
        }
    };

    private final Shizuku.OnBinderDeadListener binderDeadListener = () -> {
        Context ctx = appContext;
        boolean shouldAlert = false;
        synchronized (stateLock) {
            userService = null;
            bindingInProgress = false;
            lastDisconnectAtMs = System.currentTimeMillis();
            lastError = "shizuku_binder_dead";
            if (CompanionRuntimeService.isRunning() && !alertPosted) {
                alertPosted = true;
                shouldAlert = true;
            }
            stateLock.notifyAll();
        }
        CompanionEventBus.shared().record(
            "shizuku_disconnected", ShizukuBridgePolicy.SHIZUKU_PACKAGE, "binder_dead", false
        );
        if (ctx != null) {
            if (shouldAlert) {
                CompanionRuntimeService.notifyShizukuUnavailable(
                    ctx,
                    "Shizuku se detuvo o fue cerrado. Tocá para reabrirlo y reconectar Autamedica Companion."
                );
            }
            CompanionRuntimeService.refreshNotification(ctx);
        }
    };

    private final Shizuku.OnRequestPermissionResultListener permissionResultListener =
        (requestCode, grantResult) -> {
            if (requestCode != PERMISSION_REQUEST_CODE) return;
            if (grantResult == PackageManager.PERMISSION_GRANTED) {
                CompanionEventBus.shared().record(
                    "shizuku_permission_granted", ShizukuBridgePolicy.SHIZUKU_PACKAGE, "", false
                );
                synchronized (stateLock) {
                    consecutiveBindFailures = 0;
                    nextRetryAllowedAtMs = 0L;
                    lastError = "";
                    stateLock.notifyAll();
                }
                tryStartBind(true);
            } else {
                synchronized (stateLock) {
                    lastError = "permission_denied";
                    stateLock.notifyAll();
                }
                CompanionEventBus.shared().record(
                    "shizuku_permission_denied", ShizukuBridgePolicy.SHIZUKU_PACKAGE, "", false
                );
            }
        };

    private final ServiceConnection userServiceConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder binder) {
            if (binder == null || !binder.pingBinder()) {
                synchronized (stateLock) {
                    userService = null;
                    bindingInProgress = false;
                    consecutiveBindFailures++;
                    nextRetryAllowedAtMs = System.currentTimeMillis()
                        + ShizukuBridgePolicy.computeBackoffMs(consecutiveBindFailures);
                    lastError = "invalid_user_service_binder";
                    stateLock.notifyAll();
                }
                return;
            }
            IShizukuShellService bound = IShizukuShellService.Stub.asInterface(binder);
            synchronized (stateLock) {
                userService = bound;
                bindingInProgress = false;
                consecutiveBindFailures = 0;
                nextRetryAllowedAtMs = 0L;
                lastHealthyAtMs = System.currentTimeMillis();
                lastError = "";
                alertPosted = false;
                stateLock.notifyAll();
            }
            Context ctx = appContext;
            if (ctx != null) {
                CompanionRuntimeService.clearShizukuAlert(ctx);
                CompanionRuntimeService.refreshNotification(ctx);
            }
            CompanionEventBus.shared().record(
                "shizuku_ready", ShizukuBridgePolicy.SHIZUKU_PACKAGE, "user_service_bound", false
            );
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            synchronized (stateLock) {
                userService = null;
                bindingInProgress = false;
                lastDisconnectAtMs = System.currentTimeMillis();
                lastError = "user_service_disconnected";
                stateLock.notifyAll();
            }
            Context ctx = appContext;
            if (ctx != null) {
                CompanionRuntimeService.refreshNotification(ctx);
            }
            CompanionEventBus.shared().record(
                "shizuku_user_service_disconnected", ShizukuBridgePolicy.SHIZUKU_PACKAGE, "", false
            );
            if (safePingBinder() && !safeIsPreV11() && hasPermission()) {
                tryStartBind(false);
            }
        }
    };

    private ShizukuBridgeManager() {}

    static ShizukuBridgeManager shared() {
        return SHARED;
    }

    void ensureStarted(Context context) {
        if (context == null) return;
        Context ctx = context.getApplicationContext();
        synchronized (lifecycleLock) {
            appContext = ctx;
            if (!listenersRegistered) {
                try {
                    Shizuku.addBinderReceivedListenerSticky(binderReceivedListener);
                    Shizuku.addBinderDeadListener(binderDeadListener);
                    Shizuku.addRequestPermissionResultListener(permissionResultListener);
                    listenersRegistered = true;
                } catch (Throwable error) {
                    synchronized (stateLock) {
                        lastError = formatError(error);
                    }
                    android.util.Log.w("AutamedicaCompanion", "Shizuku listener init failed: " + error.getClass().getSimpleName());
                }
            }
            if (watchdog == null || watchdog.isShutdown()) {
                watchdog = Executors.newSingleThreadScheduledExecutor(r -> {
                    Thread t = new Thread(r, "Autamedica-ShizukuWatchdog");
                    t.setDaemon(true);
                    return t;
                });
                watchdog.scheduleWithFixedDelay(
                    this::runWatchdogTickSafe,
                    WATCHDOG_INITIAL_DELAY_MS,
                    WATCHDOG_INTERVAL_MS,
                    TimeUnit.MILLISECONDS
                );
                watchdog.execute(this::runWatchdogTickSafe);
            }
            started = true;
        }
    }

    void schedulePostStartHealthCheck() {
        ScheduledExecutorService exec;
        synchronized (lifecycleLock) {
            exec = watchdog;
        }
        if (exec == null || exec.isShutdown()) return;
        try {
            exec.schedule(this::postStartHealthCheck, POST_START_CHECK_DELAY_MS, TimeUnit.MILLISECONDS);
        } catch (Throwable ignored) {}
    }

    void stop() {
        Context ctx;
        synchronized (lifecycleLock) {
            started = false;
            ctx = appContext;
            if (watchdog != null) {
                watchdog.shutdownNow();
                watchdog = null;
            }
            if (listenersRegistered) {
                try { Shizuku.removeBinderReceivedListener(binderReceivedListener); } catch (Throwable ignored) {}
                try { Shizuku.removeBinderDeadListener(binderDeadListener); } catch (Throwable ignored) {}
                try { Shizuku.removeRequestPermissionResultListener(permissionResultListener); } catch (Throwable ignored) {}
                listenersRegistered = false;
            }
        }
        IShizukuShellService svc;
        synchronized (stateLock) {
            svc = userService;
            userService = null;
            bindingInProgress = false;
            stateLock.notifyAll();
        }
        if (ctx != null && svc != null) {
            safeUnbindUserService(ctx, false);
        }
    }

    boolean isReady() {
        IShizukuShellService svc;
        synchronized (stateLock) {
            svc = userService;
        }
        return svc != null && safePingBinder() && isServiceBinderAlive(svc);
    }

    String getUiStatusLine() {
        JSONObject status = statusJson();
        String state = status.optString("state", "STOPPED");
        switch (state) {
            case "READY":
                return "ACTIVO (UID " + status.optInt("uid", -1) + ", UserService enlazado)";
            case "BINDING":
            case "AWAITING_BIND":
                return "ENLAZANDO UserService...";
            case "PERMISSION_REQUIRED":
                return "PERMISO PENDIENTE (autorizá en Shizuku)";
            case "PRE_V11_UNSUPPORTED":
                return "VERSIÓN SHIZUKU ANTIGUA (< v11)";
            case "NOT_INSTALLED":
                return "NO INSTALADO (" + ShizukuBridgePolicy.SHIZUKU_PACKAGE + ")";
            default:
                return "DETENIDO (abrí Shizuku / Depuración inalámbrica)";
        }
    }

    JSONObject statusJson() {
        Context ctx = appContext;
        boolean installed = isShizukuInstalled(ctx);
        boolean binderAlive = installed && safePingBinder();
        boolean preV11 = binderAlive && safeIsPreV11();
        boolean permissionGranted = binderAlive && !preV11 && hasPermission();
        int serverVersion = binderAlive ? safeGetVersion() : -1;

        IShizukuShellService svc;
        boolean bindingNow;
        int failures;
        long healthyAt;
        long disconnectAt;
        String err;
        synchronized (stateLock) {
            svc = userService;
            bindingNow = bindingInProgress;
            failures = consecutiveBindFailures;
            healthyAt = lastHealthyAtMs;
            disconnectAt = lastDisconnectAtMs;
            err = lastError;
        }

        boolean serviceAlive = svc != null && binderAlive && isServiceBinderAlive(svc);
        int uid = -1;
        if (serviceAlive) {
            try {
                uid = svc.pingUid();
            } catch (Throwable ignored) {
                serviceAlive = false;
            }
        }
        if (uid < 0 && binderAlive) {
            uid = safeGetUid();
        }

        ShizukuBridgePolicy.State state = ShizukuBridgePolicy.classifyState(
            installed, binderAlive, preV11, permissionGranted, serviceAlive, bindingNow
        );

        JSONObject json = new JSONObject();
        try {
            json.put("installed", installed)
                .put("packageName", ShizukuBridgePolicy.SHIZUKU_PACKAGE)
                .put("state", state.name())
                .put("ready", state == ShizukuBridgePolicy.State.READY)
                .put("binderAlive", binderAlive)
                .put("permissionGranted", permissionGranted)
                .put("userServiceBound", serviceAlive)
                .put("bindingInProgress", bindingNow)
                .put("uid", uid)
                .put("serverVersion", serverVersion)
                .put("preV11", preV11)
                .put("consecutiveBindFailures", failures)
                .put("lastHealthyAtMs", healthyAt)
                .put("lastDisconnectAtMs", disconnectAt)
                .put("lastError", err == null ? "" : err)
                .put("execLoopbackOnly", true)
                .put("rebootNotice", REBOOT_NOTICE);
        } catch (Exception ignored) {}
        return json;
    }

    JSONObject requestPermission() {
        boolean installed = isShizukuInstalled(appContext);
        boolean binderAlive = installed && safePingBinder();
        boolean preV11 = binderAlive && safeIsPreV11();
        boolean requested = false;
        String reason = "";

        if (!installed) {
            reason = "shizuku_not_installed";
        } else if (!binderAlive) {
            reason = "shizuku_not_running";
        } else if (preV11) {
            reason = "shizuku_pre_v11_unsupported";
        } else if (hasPermission()) {
            reason = "already_granted";
            tryStartBind(true);
        } else {
            try {
                Shizuku.requestPermission(PERMISSION_REQUEST_CODE);
                requested = true;
                reason = "permission_prompt_requested";
            } catch (Throwable error) {
                reason = "permission_request_failed";
                synchronized (stateLock) {
                    lastError = formatError(error);
                }
            }
        }

        JSONObject out = statusJson();
        try {
            out.put("ok", true)
                .put("requested", requested)
                .put("reason", reason);
        } catch (Exception ignored) {}
        return out;
    }

    JSONObject reconnect(long waitTimeoutMs) {
        long clampedWaitMs = ShizukuBridgePolicy.clampReconnectWaitMs(waitTimeoutMs);
        synchronized (stateLock) {
            consecutiveBindFailures = 0;
            nextRetryAllowedAtMs = 0L;
        }
        if (safePingBinder() && !safeIsPreV11() && hasPermission()) {
            getOrBindService(clampedWaitMs);
        } else {
            runWatchdogTickSafe();
        }
        JSONObject out = statusJson();
        try {
            out.put("ok", true);
        } catch (Exception ignored) {}
        return out;
    }

    ExecResult execShell(String command, int timeoutMs, int maxOutputBytes) {
        ShizukuBridgePolicy.validateCommand(command);
        int effectiveTimeoutMs = ShizukuBridgePolicy.clampTimeoutMs(timeoutMs);
        int effectiveMaxBytes = ShizukuBridgePolicy.clampMaxOutputBytes(maxOutputBytes);

        IShizukuShellService svc = getOrBindService(4_000L);
        if (svc == null) {
            return unavailableResult("shizuku_unavailable", describeUnavailableReason());
        }

        try {
            String raw = svc.execJson(command, effectiveTimeoutMs, effectiveMaxBytes);
            JSONObject parsed = new JSONObject(raw);
            parsed.put("loopbackOnly", true);
            return new ExecResult(200, parsed);
        } catch (RemoteException remoteError) {
            invalidateService(svc, formatError(remoteError));
            IShizukuShellService retrySvc = forceRebindAndWait(3_000L);
            if (retrySvc == null) {
                return unavailableResult("shizuku_remote_error", formatError(remoteError));
            }
            try {
                String rawRetry = retrySvc.execJson(command, effectiveTimeoutMs, effectiveMaxBytes);
                JSONObject parsedRetry = new JSONObject(rawRetry);
                parsedRetry.put("loopbackOnly", true);
                return new ExecResult(200, parsedRetry);
            } catch (Throwable secondError) {
                invalidateService(retrySvc, formatError(secondError));
                return unavailableResult("shizuku_remote_error", formatError(secondError));
            }
        } catch (Throwable unexpected) {
            return unavailableResult("shizuku_exec_error", formatError(unexpected));
        }
    }

    private ExecResult unavailableResult(String reason, String error) {
        JSONObject payload = statusJson();
        try {
            payload.put("ok", false)
                .put("reason", reason)
                .put("error", error == null ? reason : error)
                .put("loopbackOnly", true);
        } catch (Exception ignored) {}
        return new ExecResult(503, payload);
    }

    private String describeUnavailableReason() {
        JSONObject status = statusJson();
        String state = status.optString("state", "STOPPED");
        String err = status.optString("lastError", "");
        String base;
        switch (state) {
            case "NOT_INSTALLED":
                base = "Shizuku (" + ShizukuBridgePolicy.SHIZUKU_PACKAGE + ") is not installed.";
                break;
            case "PERMISSION_REQUIRED":
                base = "Shizuku permission has not been granted to Autamedica Companion yet.";
                break;
            case "PRE_V11_UNSUPPORTED":
                base = "Shizuku server version is older than v11 and does not support UserService.";
                break;
            case "BINDING":
            case "AWAITING_BIND":
                base = "Shizuku UserService did not finish binding within timeout.";
                break;
            default:
                base = "Shizuku service binder is not active. Start Shizuku via Wireless Debugging or ADB.";
                break;
        }
        return err.isEmpty() ? base : base + " (" + err + ")";
    }

    private IShizukuShellService getOrBindService(long waitMs) {
        IShizukuShellService existing;
        synchronized (stateLock) {
            existing = userService;
        }
        if (existing != null && isServiceBinderAlive(existing)) {
            return existing;
        }
        if (!safePingBinder() || safeIsPreV11() || !hasPermission()) {
            return null;
        }
        tryStartBind(true);
        return waitForService(waitMs);
    }

    private IShizukuShellService forceRebindAndWait(long waitMs) {
        Context ctx = appContext;
        if (ctx != null) {
            safeUnbindUserService(ctx, false);
        }
        synchronized (stateLock) {
            consecutiveBindFailures = 0;
            nextRetryAllowedAtMs = 0L;
        }
        if (!safePingBinder() || safeIsPreV11() || !hasPermission()) {
            return null;
        }
        tryStartBind(true);
        return waitForService(waitMs);
    }

    private IShizukuShellService waitForService(long waitMs) {
        long deadline = System.currentTimeMillis() + Math.max(100L, waitMs);
        synchronized (stateLock) {
            while (true) {
                if (userService != null && isServiceBinderAlive(userService)) {
                    return userService;
                }
                long remaining = deadline - System.currentTimeMillis();
                if (remaining <= 0L) {
                    return null;
                }
                try {
                    stateLock.wait(Math.min(remaining, 500L));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return null;
                }
            }
        }
    }

    private void postStartHealthCheck() {
        Context ctx = appContext;
        if (ctx == null || !started) return;
        if (!isShizukuInstalled(ctx)) return;
        if (!safePingBinder()) {
            boolean shouldAlert = false;
            synchronized (stateLock) {
                if (CompanionRuntimeService.isRunning() && !alertPosted) {
                    alertPosted = true;
                    shouldAlert = true;
                }
            }
            if (shouldAlert) {
                CompanionRuntimeService.notifyShizukuUnavailable(
                    ctx,
                    "Shizuku no está activo tras el arranque. Tocá para reabrir Shizuku / Depuración inalámbrica."
                );
            }
        } else {
            runWatchdogTickSafe();
        }
    }

    private void runWatchdogTickSafe() {
        try {
            runWatchdogTick();
        } catch (Throwable error) {
            android.util.Log.w("AutamedicaCompanion", "Shizuku watchdog error: " + error.getClass().getSimpleName());
        }
    }

    private void runWatchdogTick() {
        Context ctx = appContext;
        if (ctx == null) return;
        boolean installed = isShizukuInstalled(ctx);
        if (!installed) {
            synchronized (stateLock) {
                userService = null;
                bindingInProgress = false;
            }
            return;
        }

        boolean binderAlive = safePingBinder();
        if (!binderAlive) {
            boolean shouldAlert = false;
            synchronized (stateLock) {
                userService = null;
                bindingInProgress = false;
                if (CompanionRuntimeService.isRunning() && !alertPosted) {
                    alertPosted = true;
                    shouldAlert = true;
                }
            }
            if (shouldAlert) {
                CompanionRuntimeService.notifyShizukuUnavailable(
                    ctx,
                    "Shizuku detenido. Tocá para abrir Shizuku y reactivarlo."
                );
                CompanionRuntimeService.refreshNotification(ctx);
            }
            return;
        }

        if (safeIsPreV11() || !hasPermission()) {
            return;
        }

        IShizukuShellService svc;
        synchronized (stateLock) {
            svc = userService;
        }
        if (svc != null) {
            boolean alive = isServiceBinderAlive(svc);
            if (alive) {
                try {
                    if (svc.pingUid() >= 0) {
                        synchronized (stateLock) {
                            lastHealthyAtMs = System.currentTimeMillis();
                            alertPosted = false;
                        }
                        return;
                    }
                } catch (Throwable err) {
                    invalidateService(svc, formatError(err));
                }
            } else {
                invalidateService(svc, "user_service_binder_dead");
            }
            safeUnbindUserService(ctx, false);
        }

        tryStartBind(false);
    }

    private void tryStartBind(boolean force) {
        Context ctx = appContext;
        if (ctx == null) return;
        long now = System.currentTimeMillis();
        synchronized (stateLock) {
            if (userService != null && isServiceBinderAlive(userService)) {
                return;
            }
            if (bindingInProgress && (now - bindStartedAtMs) >= ShizukuBridgePolicy.BIND_STALL_TIMEOUT_MS) {
                bindingInProgress = false;
                consecutiveBindFailures++;
                nextRetryAllowedAtMs = now + ShizukuBridgePolicy.computeBackoffMs(consecutiveBindFailures);
                lastError = "bind_timeout";
            }
            if (bindingInProgress) {
                return;
            }
            if (!force && now < nextRetryAllowedAtMs) {
                return;
            }
            bindingInProgress = true;
            bindStartedAtMs = now;
        }

        try {
            Shizuku.bindUserService(buildUserServiceArgs(ctx), userServiceConnection);
        } catch (Throwable error) {
            synchronized (stateLock) {
                bindingInProgress = false;
                consecutiveBindFailures++;
                nextRetryAllowedAtMs = System.currentTimeMillis()
                    + ShizukuBridgePolicy.computeBackoffMs(consecutiveBindFailures);
                lastError = formatError(error);
                stateLock.notifyAll();
            }
            android.util.Log.w("AutamedicaCompanion", "Shizuku bind failed: " + error.getClass().getSimpleName());
        }
    }

    private void invalidateService(IShizukuShellService expected, String error) {
        synchronized (stateLock) {
            if (userService == expected) {
                userService = null;
                lastDisconnectAtMs = System.currentTimeMillis();
            }
            bindingInProgress = false;
            if (error != null && !error.isEmpty()) {
                lastError = error;
            }
            stateLock.notifyAll();
        }
        Context ctx = appContext;
        if (ctx != null) {
            CompanionRuntimeService.refreshNotification(ctx);
        }
    }

    private void safeUnbindUserService(Context ctx, boolean remove) {
        try {
            Shizuku.unbindUserService(buildUserServiceArgs(ctx), userServiceConnection, remove);
        } catch (Throwable ignored) {}
    }

    private static Shizuku.UserServiceArgs buildUserServiceArgs(Context ctx) {
        return new Shizuku.UserServiceArgs(
                new ComponentName(ctx.getPackageName(), ShizukuShellUserService.class.getName()))
            .daemon(true)
            .processNameSuffix("shizuku_shell")
            .tag("autamedica_shizuku_shell")
            .debuggable(BuildConfig.DEBUG)
            .version(BuildConfig.VERSION_CODE);
    }

    private static boolean isShizukuInstalled(Context ctx) {
        if (ctx == null) return false;
        try {
            PackageManager pm = ctx.getPackageManager();
            if (Build.VERSION.SDK_INT >= 33) {
                pm.getPackageInfo(
                    ShizukuBridgePolicy.SHIZUKU_PACKAGE,
                    PackageManager.PackageInfoFlags.of(0)
                );
            } else {
                pm.getPackageInfo(ShizukuBridgePolicy.SHIZUKU_PACKAGE, 0);
            }
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static boolean safePingBinder() {
        try {
            return Shizuku.pingBinder();
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static boolean safeIsPreV11() {
        try {
            return Shizuku.isPreV11();
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static boolean hasPermission() {
        try {
            return Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static int safeGetVersion() {
        try {
            return Shizuku.getVersion();
        } catch (Throwable ignored) {
            return -1;
        }
    }

    private static int safeGetUid() {
        try {
            return Shizuku.getUid();
        } catch (Throwable ignored) {
            return -1;
        }
    }

    private static boolean isServiceBinderAlive(IShizukuShellService svc) {
        if (svc == null) return false;
        try {
            IBinder binder = svc.asBinder();
            return binder != null && binder.isBinderAlive() && binder.pingBinder();
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static String formatError(Throwable error) {
        if (error == null) return "unknown_error";
        String msg = error.getMessage();
        return error.getClass().getSimpleName() + (msg != null && !msg.isEmpty() ? ": " + msg : "");
    }
}
