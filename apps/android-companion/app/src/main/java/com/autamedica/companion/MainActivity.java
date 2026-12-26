package com.autamedica.companion;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.security.SecureRandom;

public final class MainActivity extends Activity {
    private static final String TOKEN_KEY = "control_token";
    private final android.os.Handler handler = new android.os.Handler();
    private String currentToken = "";
    private TextView statusView;
    private Button resumeHitlButton;
    private Button stopFlowButton;

    private final Runnable refreshStatus = new Runnable() {
        @Override public void run() {
            if (statusView != null) {
                boolean loopbackUp = CompanionBridgeHost.isLoopbackListening();
                boolean tailscaleUp = CompanionBridgeHost.isTailscaleListening();
                String tailscaleHost = CompanionBridgeHost.getTailscaleBindHost();
                boolean fgsUp = CompanionRuntimeService.isRunning();
                boolean a11yUp = AccessibilityControlService.isConnected();
                boolean notifUp = CompanionNotificationListener.isConnected();
                ExecutionStateMachine.RunContext ctx = ExecutionStateMachine.shared().getContext();

                StringBuilder sb = new StringBuilder();
                sb.append("Versión: ").append(BuildConfig.VERSION_NAME).append("\n");
                sb.append("Control Bridge (loopback): ")
                    .append(loopbackUp ? "ACTIVO (127.0.0.1:" + BuildConfig.CONTROL_PORT + ")" : "iniciando...")
                    .append("\n");
                sb.append("Control Bridge (Tailscale): ")
                    .append(tailscaleUp && !tailscaleHost.isEmpty()
                        ? "ACTIVO (" + tailscaleHost + ":" + BuildConfig.CONTROL_PORT + ")"
                        : "INACTIVO (solo loopback)")
                    .append("\n");
                sb.append("Chromium CDP: 127.0.0.1:").append(BuildConfig.CDP_PORT).append(" (solo loopback)\n");
                sb.append("Segundo plano (FGS): ").append(fgsUp ? "ACTIVO" : "detenido").append("\n");
                sb.append("Accesibilidad: ").append(a11yUp ? "ACTIVA" : "pendiente de autorización").append("\n");
                sb.append("Shizuku: ").append(ShizukuBridgeManager.shared().getUiStatusLine()).append("\n");
                sb.append("Notificaciones: ").append(notifUp ? "CONECTADAS" : "pendiente").append("\n");
                sb.append("Estado HITL: ").append(ctx.state.name());
                if (ctx.state == ExecutionStateMachine.State.AWAITING_USER && !ctx.pauseReason.isEmpty()) {
                    sb.append(" — ").append(ctx.pauseReason);
                }
                sb.append("\n");
                sb.append("Flujo templates: ").append(TemplateFlowCoordinator.shared().getUiSummaryLine()).append("\n");
                sb.append("Templates registrados: ").append(TemplateFlowCoordinator.shared().getTotalTemplateCount())
                    .append(" (").append(TemplateFlowCoordinator.shared().getRuntimeTemplateCount()).append(" runtime)\n");
                sb.append("Registro anti-duplicado: ").append(TemplateFlowCoordinator.shared().getDedupCount()).append(" envíos\n");
                boolean camOk = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
                boolean locOk = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean notifOk = Build.VERSION.SDK_INT < 33
                    || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
                sb.append("Capacidades nativas (12/12): cámara=").append(camOk ? "OK" : "pendiente")
                    .append(", ubicación=").append(locOk ? "OK" : "pendiente")
                    .append(", notif=").append(notifOk ? "OK" : "pendiente");
                statusView.setText(sb.toString());

                if (resumeHitlButton != null) {
                    resumeHitlButton.setVisibility(
                        ctx.state == ExecutionStateMachine.State.AWAITING_USER ? View.VISIBLE : View.GONE
                    );
                }
                if (stopFlowButton != null) {
                    stopFlowButton.setVisibility(
                        TemplateFlowCoordinator.shared().isRunning() ? View.VISIBLE : View.GONE
                    );
                }
            }
            handler.postDelayed(this, 1500);
        }
    };

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        currentToken = getOrCreateToken();
        // Start local HTTP/CDP bridge immediately (even before Accessibility is enabled)
        CompanionBridgeHost.ensureStarted(this);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(22), dp(26), dp(22), dp(28));

        TextView title = new TextView(this);
        title.setText("Autamedica Companion");
        title.setTextSize(24);
        title.setTextColor(0xFF10243A);
        root.addView(title, matchWrap());

        TextView intro = new TextView(this);
        intro.setText("Control autónomo desacoplado en FGS, accesibilidad Android completa (multi-ventana, gestos, Compose), Chromium WebView/CDP y HITL pasivo.");
        intro.setTextSize(15);
        intro.setPadding(0, dp(10), 0, dp(14));
        root.addView(intro, matchWrap());

        statusView = new TextView(this);
        statusView.setTextSize(14);
        statusView.setPadding(dp(12), dp(12), dp(12), dp(12));
        statusView.setBackgroundColor(0xFFEAF4EC);
        root.addView(statusView, matchWrap());

        resumeHitlButton = new Button(this);
        resumeHitlButton.setText("Ya completé verificación — Reanudar flujo HITL");
        resumeHitlButton.setVisibility(View.GONE);
        resumeHitlButton.setOnClickListener(v -> {
            try {
                ExecutionStateMachine sm = ExecutionStateMachine.shared();
                if (sm.getContext().state == ExecutionStateMachine.State.AWAITING_USER) {
                    sm.beginResume(System.currentTimeMillis());
                    CompanionRuntimeService.clearUserActionNotification(this);
                }
            } catch (Exception ignored) {}
            handler.post(refreshStatus);
        });
        root.addView(resumeHitlButton, matchWrap());

        stopFlowButton = new Button(this);
        stopFlowButton.setText("Detener flujo activo");
        stopFlowButton.setVisibility(View.GONE);
        stopFlowButton.setOnClickListener(v -> {
            TemplateFlowCoordinator.shared().stopActiveRun("app_stop_button");
            handler.post(refreshStatus);
        });
        root.addView(stopFlowButton, matchWrap());

        Button enable = new Button(this);
        enable.setText("1. Activar control de accesibilidad");
        enable.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        root.addView(enable, matchWrap());

        Button notifAccess = new Button(this);
        notifAccess.setText("2. Activar acceso a notificaciones");
        notifAccess.setOnClickListener(v -> {
            try {
                startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
            } catch (Exception ignored) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
            }
        });
        root.addView(notifAccess, matchWrap());

        Button runBackground = new Button(this);
        runBackground.setText("3. Mantener bridge + navegador activos (FGS)");
        runBackground.setOnClickListener(v -> {
            startBackgroundRuntime();
            Intent browser = new Intent(this, BrowserActivity.class);
            browser.putExtra("url", SecureVault.get(this, "browser.lastUrl", "https://www.google.com"));
            startActivity(browser);
        });
        root.addView(runBackground, matchWrap());

        Button stopBackground = new Button(this);
        stopBackground.setText("Detener sesión en segundo plano");
        stopBackground.setOnClickListener(v -> stopBackgroundRuntime());
        root.addView(stopBackground, matchWrap());

        Button shizukuBtn = new Button(this);
        shizukuBtn.setText("4. Autorizar / Reconectar Shizuku");
        shizukuBtn.setOnClickListener(v -> {
            org.json.JSONObject st = ShizukuBridgeManager.shared().statusJson();
            if (!st.optBoolean("installed")) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("market://details?id=" + ShizukuBridgePolicy.SHIZUKU_PACKAGE)));
                } catch (Exception ignored) {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://github.com/RikkaApps/Shizuku/releases")));
                }
                return;
            }
            if (!st.optBoolean("binderAlive")) {
                Intent launch = getPackageManager().getLaunchIntentForPackage(ShizukuBridgePolicy.SHIZUKU_PACKAGE);
                if (launch != null) {
                    startActivity(launch);
                } else {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + ShizukuBridgePolicy.SHIZUKU_PACKAGE)));
                }
                return;
            }
            if (!st.optBoolean("permissionGranted")) {
                ShizukuBridgeManager.shared().requestPermission();
                handler.post(refreshStatus);
                return;
            }
            shizukuBtn.setText("Reconectando Shizuku...");
            new Thread(() -> {
                ShizukuBridgeManager.shared().reconnect(5_000L);
                handler.post(() -> {
                    shizukuBtn.setText("4. Autorizar / Reconectar Shizuku");
                    handler.post(refreshStatus);
                });
            }, "shizuku-ui-reconnect").start();
        });
        root.addView(shizukuBtn, matchWrap());

        Button devSettings = new Button(this);
        devSettings.setText("Abrir Depuración inalámbrica / Opciones desarrollador");
        devSettings.setOnClickListener(v -> {
            try {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS));
            } catch (Exception ignored) {
                startActivity(new Intent(Settings.ACTION_SETTINGS));
            }
        });
        root.addView(devSettings, matchWrap());

        Button nativePerms = new Button(this);
        nativePerms.setText("5. Permisos nativos (Cámara, Ubicación, Notificaciones)");
        nativePerms.setOnClickListener(v -> requestNativeCapabilityPermissions());
        root.addView(nativePerms, matchWrap());

        Button battery = new Button(this);
        battery.setText("Configurar batería sin restricciones");
        battery.setOnClickListener(v -> {
            android.os.PowerManager power = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            if (Build.VERSION.SDK_INT >= 23 && power != null && !power.isIgnoringBatteryOptimizations(getPackageName())) {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getPackageName())));
                    return;
                } catch (Exception ignored) {}
            }
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ignored) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
            }
        });
        root.addView(battery, matchWrap());

        Button autostart = new Button(this);
        autostart.setText("Inicio automático MIUI / Ajustes de la app");
        autostart.setOnClickListener(v -> {
            try {
                Intent miui = new Intent();
                miui.setComponent(new ComponentName(
                    "com.miui.securitycenter",
                    "com.miui.permcenter.autostart.AutoStartManagementActivity"
                ));
                startActivity(miui);
            } catch (Exception ignored) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
            }
        });
        root.addView(autostart, matchWrap());

        Button miuiBgPopup = new Button(this);
        miuiBgPopup.setText("Permisos MIUI (ventanas en segundo plano)");
        miuiBgPopup.setOnClickListener(v -> {
            try {
                Intent perm = new Intent("miui.intent.action.APP_PERM_EDITOR");
                perm.setClassName(
                    "com.miui.securitycenter",
                    "com.miui.permcenter.permissions.PermissionsEditorActivity"
                );
                perm.putExtra("extra_pkgname", getPackageName());
                startActivity(perm);
            } catch (Exception ignored) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
            }
        });
        root.addView(miuiBgPopup, matchWrap());

        TextView tokenTitle = new TextView(this);
        tokenTitle.setText("Token privado de emparejamiento");
        tokenTitle.setTextSize(15);
        tokenTitle.setPadding(0, dp(18), 0, dp(8));
        root.addView(tokenTitle, matchWrap());

        TextView tokenView = new TextView(this);
        tokenView.setText(TailscaleNetworkPolicy.maskToken(currentToken));
        tokenView.setTextIsSelectable(false);
        tokenView.setTextSize(12);
        tokenView.setPadding(dp(12), dp(12), dp(12), dp(12));
        tokenView.setBackgroundColor(0xFFEAF0F6);
        root.addView(tokenView, matchWrap());

        Button copy = new Button(this);
        copy.setText("Copiar token MCP/CDP");
        copy.setOnClickListener(v -> {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            String toCopy = !currentToken.isEmpty() ? currentToken : SecureVault.get(this, TOKEN_KEY, "");
            if (clipboard != null && !toCopy.isEmpty()) {
                clipboard.setPrimaryClip(ClipData.newPlainText("Autamedica Companion token", toCopy));
                copy.setText("Token copiado");
            }
        });
        root.addView(copy, matchWrap());

        Button rotate = new Button(this);
        rotate.setText("Rotar token y revocar conexiones anteriores");
        rotate.setOnClickListener(v -> {
            String replacement = createToken();
            try {
                SecureVault.put(this, TOKEN_KEY, replacement);
                currentToken = replacement;
                tokenView.setText(TailscaleNetworkPolicy.maskToken(currentToken));
                copy.setText("Copiar token MCP/CDP");
            } catch (Exception error) {
                tokenView.setText("No se pudo guardar el token seguro: " + error.getClass().getSimpleName());
            }
        });
        root.addView(rotate, matchWrap());

        TextView vaultTitle = new TextView(this);
        vaultTitle.setText("Bóveda cifrada de claves");
        vaultTitle.setTextSize(17);
        vaultTitle.setPadding(0, dp(24), 0, dp(8));
        root.addView(vaultTitle, matchWrap());

        EditText keyName = new EditText(this);
        keyName.setSingleLine(true);
        keyName.setHint("Nombre de clave (ej. OPENAI_API_KEY)");
        keyName.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        root.addView(keyName, matchWrap());

        EditText keyValue = new EditText(this);
        keyValue.setSingleLine(true);
        keyValue.setHint("Valor secreto");
        keyValue.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        root.addView(keyValue, matchWrap());

        Button saveSecret = new Button(this);
        saveSecret.setText("Guardar clave cifrada");
        saveSecret.setOnClickListener(v -> {
            String name = keyName.getText().toString().trim();
            String value = keyValue.getText().toString();
            try {
                SecureVault.put(this, name, value);
                keyValue.setText("");
                keyName.setText("");
                saveSecret.setText("Clave guardada en Android Keystore");
            } catch (Exception error) {
                saveSecret.setText("Error: " + error.getClass().getSimpleName());
            }
        });
        root.addView(saveSecret, matchWrap());

        Button showSecrets = new Button(this);
        showSecrets.setText("Ver nombres de claves guardadas");
        showSecrets.setOnClickListener(v -> {
            java.util.Set<String> names = SecureVault.names(this);
            names.remove(TOKEN_KEY);
            showSecrets.setText(names.isEmpty() ? "No hay claves guardadas" : String.join(", ", names));
        });
        root.addView(showSecrets, matchWrap());

        Button clearDedup = new Button(this);
        clearDedup.setText("Limpiar registro anti-duplicado");
        clearDedup.setOnClickListener(v -> {
            int cleared = TemplateFlowCoordinator.shared().clearDedup("", true);
            clearDedup.setText("Registro limpiado (" + cleared + " entradas eliminadas)");
            handler.post(refreshStatus);
        });
        root.addView(clearDedup, matchWrap());

        TextView instructions = new TextView(this);
        instructions.setText("\nEl servidor local vive en el Foreground Service para sobrevivir suspensiones de Accesibilidad en MIUI. Tailscale (si está activo) solo escucha en 100.64.0.0/10 con Bearer obligatorio; CDP permanece solo en loopback. Las claves se cifran con Android Keystore (AES-256-GCM) y los CAPTCHAs/2FA siempre pausan para intervención manual.");
        instructions.setTextSize(13);
        instructions.setPadding(0, dp(16), 0, 0);
        root.addView(instructions, matchWrap());

        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        setContentView(scroll);
        requestNotificationPermission();
        handler.post(refreshStatus);
    }

    private void startBackgroundRuntime() {
        CompanionRuntimeService.start(this);
    }

    private void stopBackgroundRuntime() {
        CompanionRuntimeService.stop(this);
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 18770);
        }
    }

    private void requestNativeCapabilityPermissions() {
        java.util.ArrayList<String> missing = new java.util.ArrayList<>();
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.CAMERA);
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!missing.isEmpty()) {
            requestPermissions(missing.toArray(new String[0]), 18771);
        } else {
            handler.post(refreshStatus);
        }
    }

    @Override protected void onResume() {
        super.onResume();
        handler.removeCallbacks(refreshStatus);
        handler.post(refreshStatus);
    }

    @Override protected void onPause() {
        handler.removeCallbacks(refreshStatus);
        super.onPause();
    }

    private String getOrCreateToken() {
        String token = SecureVault.get(this, TOKEN_KEY, null);
        if (token == null || token.length() < 64) {
            String previous = getSharedPreferences("companion_private", MODE_PRIVATE).getString(TOKEN_KEY, null);
            token = previous != null && previous.length() >= 64 ? previous : createToken();
            try {
                SecureVault.put(this, TOKEN_KEY, token);
                getSharedPreferences("companion_private", MODE_PRIVATE).edit().remove(TOKEN_KEY).apply();
            } catch (Exception error) {
                throw new IllegalStateException("Android Keystore could not initialize the secure companion token", error);
            }
        }
        return token;
    }

    private String createToken() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        StringBuilder out = new StringBuilder(64);
        for (byte b : bytes) out.append(String.format(java.util.Locale.ROOT, "%02x", b));
        return out.toString();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }
}
