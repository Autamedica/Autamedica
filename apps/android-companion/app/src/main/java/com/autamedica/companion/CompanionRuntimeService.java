package com.autamedica.companion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.provider.Settings;

public final class CompanionRuntimeService extends Service {
    public static final String ACTION_START = "com.autamedica.companion.action.START_BACKGROUND_BROWSER";
    public static final String ACTION_STOP = "com.autamedica.companion.action.STOP_BACKGROUND_BROWSER";
    private static final String CHANNEL_ID = "autamedica_browser_runtime";
    private static final int NOTIFICATION_ID = 18767;
    private static final String HITL_CHANNEL_ID = "autamedica_hitl_alerts";
    private static final int HITL_NOTIFICATION_ID = 18770;
    private static final int A11Y_ALERT_NOTIFICATION_ID = 18773;
    private static final int SHIZUKU_ALERT_NOTIFICATION_ID = 18774;
    private static volatile boolean running;
    private static volatile CompanionRuntimeService activeInstance;
    private PowerManager.WakeLock wakeLock;

    static boolean notifyUserActionRequired(Context context, String runId, String reason, String url) {
        if (context == null) return false;
        if (!CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_HITL_NOTIFICATIONS)) {
            return false;
        }
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return false;
            ensureHitlChannel(nm);

            PendingIntent contentPending;
            if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) {
                Intent browserIntent = new Intent(context, BrowserActivity.class);
                browserIntent.putExtra("url", url);
                if (runId != null && !runId.isEmpty()) {
                    browserIntent.putExtra("hitl_run_id", runId);
                }
                browserIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                );
                contentPending = PendingIntent.getActivity(
                    context,
                    HITL_NOTIFICATION_ID,
                    browserIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
            } else {
                Intent mainIntent = new Intent(context, MainActivity.class);
                mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                contentPending = PendingIntent.getActivity(
                    context,
                    HITL_NOTIFICATION_ID,
                    mainIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
            }

            Intent resumeIntent = new Intent(context, HitlActionReceiver.class)
                .setAction(HitlActionReceiver.ACTION_HITL_RESUME);
            PendingIntent resumePending = PendingIntent.getBroadcast(
                context,
                18771,
                resumeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Intent cancelIntent = new Intent(context, HitlActionReceiver.class)
                .setAction(HitlActionReceiver.ACTION_HITL_CANCEL);
            PendingIntent cancelPending = PendingIntent.getBroadcast(
                context,
                18772,
                cancelIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String title = "Autamedica Companion: acción requerida";
            String body = (reason == null || reason.trim().isEmpty())
                ? "Tocá para completar la verificación y luego pulsá Reanudar"
                : reason.trim();
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, HITL_CHANNEL_ID)
                : new Notification.Builder(context);
            builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(contentPending)
                .addAction(android.R.drawable.ic_media_play, "Ya completé / Reanudar", resumePending)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Cancelar", cancelPending)
                .setAutoCancel(false);
            nm.notify(HITL_NOTIFICATION_ID, builder.build());
            return true;
        } catch (Exception error) {
            android.util.Log.w("AutamedicaCompanion", "Could not post HITL notification: " + error.getClass().getSimpleName());
            return false;
        }
    }

    static boolean notifyAccessibilityUnbound(Context context) {
        if (context == null) return false;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return false;
            ensureHitlChannel(nm);

            Intent settingsIntent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent openSettings = PendingIntent.getActivity(
                context,
                A11Y_ALERT_NOTIFICATION_ID,
                settingsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, HITL_CHANNEL_ID)
                : new Notification.Builder(context);
            builder.setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("Accesibilidad desvinculada (bridge activo)")
                .setContentText("WebView/CDP siguen activos. Tocá para reactivar el control nativo en Ajustes.")
                .setContentIntent(openSettings)
                .setAutoCancel(true);
            nm.notify(A11Y_ALERT_NOTIFICATION_ID, builder.build());
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    static void clearAccessibilityAlert(Context context) {
        if (context == null) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(A11Y_ALERT_NOTIFICATION_ID);
        } catch (Exception ignored) {}
    }

    static boolean notifyShizukuUnavailable(Context context, String reason) {
        if (context == null) return false;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return false;
            ensureHitlChannel(nm);

            Intent shizukuIntent = context.getPackageManager()
                .getLaunchIntentForPackage(ShizukuBridgePolicy.SHIZUKU_PACKAGE);
            if (shizukuIntent == null) {
                shizukuIntent = new Intent(context, MainActivity.class);
            }
            shizukuIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent openShizuku = PendingIntent.getActivity(
                context,
                18775,
                shizukuIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Intent devSettingsIntent = new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent openDevSettings = PendingIntent.getActivity(
                context,
                18776,
                devSettingsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String body = (reason == null || reason.trim().isEmpty())
                ? "Shizuku no está activo. Abrilo para reactivar Depuración inalámbrica y reconectar Companion."
                : reason.trim();
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, HITL_CHANNEL_ID)
                : new Notification.Builder(context);
            builder.setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("Shizuku desconectado")
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(openShizuku)
                .addAction(android.R.drawable.ic_menu_manage, "Opciones desarrollador", openDevSettings)
                .setAutoCancel(true);
            nm.notify(SHIZUKU_ALERT_NOTIFICATION_ID, builder.build());
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    static void clearShizukuAlert(Context context) {
        if (context == null) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(SHIZUKU_ALERT_NOTIFICATION_ID);
        } catch (Exception ignored) {}
    }

    static void refreshNotification(Context context) {
        CompanionRuntimeService instance = activeInstance;
        if (!running || instance == null || context == null) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, instance.buildNotification());
            }
        } catch (Exception ignored) {}
    }

    static void clearUserActionNotification(Context context) {
        if (context == null) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(HITL_NOTIFICATION_ID);
            }
        } catch (Exception ignored) {}
    }

    private static void ensureHitlChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(
                HITL_CHANNEL_ID,
                "Intervención humana y recuperación",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Avisos inmediatos para login, 2FA, verificación humana o reactivación de accesibilidad");
            nm.createNotificationChannel(channel);
        }
    }

    static boolean isRunning() {
        return running;
    }

    static boolean start(Context context) {
        try {
            Intent intent = new Intent(context, CompanionRuntimeService.class).setAction(ACTION_START);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
            else context.startService(intent);
            return true;
        } catch (Exception error) {
            android.util.Log.w("AutamedicaCompanion", "Could not start runtime service: " + error.getClass().getSimpleName());
            return false;
        }
    }

    static boolean stop(Context context) {
        try {
            Intent intent = new Intent(context, CompanionRuntimeService.class).setAction(ACTION_STOP);
            context.startService(intent);
            return true;
        } catch (Exception error) {
            android.util.Log.w("AutamedicaCompanion", "Could not stop runtime service: " + error.getClass().getSimpleName());
            return false;
        }
    }

    @Override public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopRuntime();
            stopSelf();
            return START_NOT_STICKY;
        }

        activeInstance = this;
        startForeground(NOTIFICATION_ID, buildNotification());
        acquireCpuLock();
        running = true;
        // Host HTTP control server + CDP proxy inside always-on FGS so bridge survives Accessibility unbinds
        CompanionBridgeHost.ensureStarted(this);
        ShizukuBridgeManager.shared().schedulePostStartHealthCheck();
        return START_STICKY;
    }

    private void acquireCpuLock() {
        if (wakeLock != null && wakeLock.isHeld()) return;
        PowerManager manager = (PowerManager) getSystemService(POWER_SERVICE);
        if (manager == null) return;
        wakeLock = manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AutamedicaCompanion:BrowserRuntime");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();
    }

    private Notification buildNotification() {
        Intent stop = new Intent(this, CompanionRuntimeService.class).setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(
            this, 18768, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent open = new Intent(this, MainActivity.class);
        PendingIntent openPending = PendingIntent.getActivity(
            this, 18769, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        String bridgeText = CompanionBridgeHost.isTailscaleListening()
            ? "Bridge loopback+Tailscale :" + BuildConfig.CONTROL_PORT
            : "Bridge loopback :" + BuildConfig.CONTROL_PORT;
        String shizukuSuffix = ShizukuBridgeManager.shared().isReady() ? ", Shizuku OK" : "";
        builder.setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Autamedica Companion " + BuildConfig.VERSION_NAME + " activo")
            .setContentText(bridgeText + ", CDP solo loopback :" + BuildConfig.CDP_PORT + shizukuSuffix)
            .setContentIntent(openPending)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Detener sesión", stopPending);
        return builder.build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Automatización en segundo plano", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Estado del servidor local y sesión de navegador de Autamedica Companion");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private void stopRuntime() {
        running = false;
        activeInstance = null;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        CompanionBridgeHost.stopIfIdle();
    }

    @Override public void onDestroy() {
        stopRuntime();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }
}
