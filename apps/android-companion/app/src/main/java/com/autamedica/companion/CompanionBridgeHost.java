package com.autamedica.companion;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.HashMap;
import java.util.Map;

/**
 * Process-scoped host for LocalControlServer and LocalCdpProxy.
 *
 * Decouples HTTP/CDP bridge availability from AccessibilityControlService so the local
 * control plane, WebView/CDP, SecureVault, NotificationListener, and HITL state machine
 * remain reachable even if Android/MIUI temporarily unbinds Accessibility.
 */
final class CompanionBridgeHost {
    private static final Object LOCK = new Object();
    private static volatile boolean subsystemsInitialized;
    private static volatile LocalControlServer controlServer;
    private static volatile LocalCdpProxy cdpProxy;

    private CompanionBridgeHost() {}

    static void ensureStarted(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        synchronized (LOCK) {
            initSubsystemsLocked(appCtx);
            if (controlServer == null) {
                controlServer = new LocalControlServer(appCtx);
            }
            controlServer.start();

            if (cdpProxy == null) {
                cdpProxy = new LocalCdpProxy(appCtx);
            }
            cdpProxy.start();

            ShizukuBridgeManager.shared().ensureStarted(appCtx);
        }
    }

    static void stopIfIdle() {
        synchronized (LOCK) {
            if (AccessibilityControlService.isConnected() || CompanionRuntimeService.isRunning()) {
                return;
            }
            ShizukuBridgeManager.shared().stop();
            NativeCapabilitiesManager.shared().shutdown();
            if (controlServer != null) {
                controlServer.stop();
                controlServer = null;
            }
            if (cdpProxy != null) {
                cdpProxy.stop();
                cdpProxy = null;
            }
        }
    }

    static boolean isServerRunning() {
        LocalControlServer srv = controlServer;
        return srv != null && srv.isListening();
    }

    static boolean isLoopbackListening() {
        LocalControlServer srv = controlServer;
        return srv != null && srv.isLoopbackListening();
    }

    static boolean isTailscaleListening() {
        LocalControlServer srv = controlServer;
        return srv != null && srv.isTailscaleListening();
    }

    static String getTailscaleBindHost() {
        LocalControlServer srv = controlServer;
        return srv == null ? "" : srv.getTailscaleBindHost();
    }

    static boolean isCdpListening() {
        LocalCdpProxy proxy = cdpProxy;
        return proxy != null && proxy.isListening();
    }

    static boolean isWebViewSocketAvailable() {
        LocalCdpProxy proxy = cdpProxy;
        return proxy != null && proxy.isWebViewSocketAvailable();
    }

    static String hostOwnerLabel() {
        if (CompanionRuntimeService.isRunning()) return "foreground_service";
        if (AccessibilityControlService.isConnected()) return "accessibility_service";
        if (isServerRunning()) return "app_process";
        return "stopped";
    }

    private static void initSubsystemsLocked(final Context ctx) {
        if (subsystemsInitialized) return;
        CompanionFeatureFlags.shared().attachStorage(new CompanionFeatureFlags.Storage() {
            private static final String PREFS = "companion_feature_flags";

            @Override public Map<String, Boolean> loadAll() {
                SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                Map<String, Boolean> out = new HashMap<>();
                for (Map.Entry<String, ?> entry : sp.getAll().entrySet()) {
                    if (entry.getValue() instanceof Boolean) {
                        out.put(entry.getKey(), (Boolean) entry.getValue());
                    }
                }
                return out;
            }

            @Override public void save(String key, boolean value) {
                ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putBoolean(key, value)
                    .apply();
            }
        });
        SqliteExecutionStore store = SqliteExecutionStore.getInstance(ctx);
        ExecutionStateMachine.shared().attachPersistence(store, store, CompanionEventBus.shared());
        TemplateFlowCoordinator.shared().attachContext(ctx);
        TemplateFlowCoordinator.shared().attachStorage(store);
        NativeCapabilitiesManager.shared().attach(ctx, store);
        subsystemsInitialized = true;
    }
}
