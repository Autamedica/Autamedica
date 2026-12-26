package com.autamedica.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.view.WindowManager;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Capability 12: Biometric (fingerprint) approval gate with explicit on-screen confirmation
 * fallback (#1322).
 *
 * Returns a distinguishable decision: approved, rejected, cancelled, timeout, or hardware_unavailable.
 * Acts as the device-local human approval gate for sensitive capabilities (camera, location,
 * clipboard, and explicit approval checks).
 */
public final class NativeApprovalActivity extends Activity {
    static final String EXTRA_REQUEST_ID = "request_id";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_SUBTITLE = "subtitle";
    static final String EXTRA_DESCRIPTION = "description";
    static final String EXTRA_METHOD = "method"; // auto | biometric | screen
    static final String EXTRA_REQUIRE_BIOMETRIC_ONLY = "require_biometric_only";

    private final AtomicBoolean completed = new AtomicBoolean(false);
    private String requestId = "";
    private CancellationSignal biometricCancellation;
    private AlertDialog fallbackDialog;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyTurnScreenOn();
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        cancelActiveUi();
        handleIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private void applyTurnScreenOn() {
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    private void handleIntent(Intent intent) {
        if (intent == null) {
            finish();
            return;
        }
        requestId = intent.getStringExtra(EXTRA_REQUEST_ID);
        if (requestId == null || requestId.isEmpty()) {
            finish();
            return;
        }
        completed.set(false);
        NativePromptCoordinator.shared().attachCancelHandler(requestId, () -> runOnUiThread(this::cancelAndFinish));

        String title = nonEmpty(intent.getStringExtra(EXTRA_TITLE), "Aprobación requerida");
        String subtitle = nonEmpty(intent.getStringExtra(EXTRA_SUBTITLE), "Autamedica Companion");
        String description = nonEmpty(
            intent.getStringExtra(EXTRA_DESCRIPTION),
            "Confirmá en el dispositivo para autorizar esta acción sensible."
        );
        String method = nonEmpty(intent.getStringExtra(EXTRA_METHOD), "auto");
        boolean requireBiometricOnly = intent.getBooleanExtra(EXTRA_REQUIRE_BIOMETRIC_ONLY, false);

        if ("screen".equals(method)) {
            showScreenConfirmationDialog(title, subtitle, description);
            return;
        }

        if (Build.VERSION.SDK_INT >= 28 && isBiometricUsable()) {
            showBiometricPrompt(title, subtitle, description, requireBiometricOnly);
            return;
        }

        if (requireBiometricOnly || "biometric".equals(method)) {
            completeAndFinish(NativePromptCoordinator.PromptResult.unavailable(
                "Biometría/huella no disponible o sin credenciales registradas en el dispositivo"
            ));
            return;
        }

        showScreenConfirmationDialog(title, subtitle, description);
    }

    @SuppressWarnings("deprecation")
    private boolean isBiometricUsable() {
        if (Build.VERSION.SDK_INT >= 30) {
            BiometricManager bm = getSystemService(BiometricManager.class);
            if (bm == null) return false;
            int status = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.BIOMETRIC_WEAK
            );
            return status == BiometricManager.BIOMETRIC_SUCCESS;
        }
        if (Build.VERSION.SDK_INT == 29) {
            BiometricManager bm = getSystemService(BiometricManager.class);
            return bm != null && bm.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS;
        }
        return Build.VERSION.SDK_INT == 28;
    }

    private void showBiometricPrompt(
            String title,
            String subtitle,
            String description,
            boolean requireBiometricOnly) {
        if (Build.VERSION.SDK_INT < 28) {
            if (requireBiometricOnly) {
                completeAndFinish(NativePromptCoordinator.PromptResult.unavailable("BiometricPrompt requiere Android 9+"));
            } else {
                showScreenConfirmationDialog(title, subtitle, description);
            }
            return;
        }
        try {
            BiometricPrompt.Builder builder = new BiometricPrompt.Builder(this)
                .setTitle(title)
                .setSubtitle(subtitle)
                .setDescription(description)
                .setNegativeButton("Rechazar", getMainExecutor(), (dialog, which) ->
                    completeAndFinish(NativePromptCoordinator.PromptResult.approvalRejected(
                        "biometric", "Aprobación biométrica rechazada por el usuario"
                    ))
                );
            if (Build.VERSION.SDK_INT >= 29) {
                builder.setConfirmationRequired(true);
            }
            if (Build.VERSION.SDK_INT >= 30) {
                builder.setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
                );
            }
            BiometricPrompt prompt = builder.build();
            biometricCancellation = new CancellationSignal();
            prompt.authenticate(
                biometricCancellation,
                getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        completeAndFinish(NativePromptCoordinator.PromptResult.approvalApproved("biometric"));
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // Android lets the user retry until lockout or cancellation.
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, CharSequence errString) {
                        if (completed.get()) return;
                        if (errorCode == BiometricPrompt.BIOMETRIC_ERROR_HW_NOT_PRESENT
                                || errorCode == BiometricPrompt.BIOMETRIC_ERROR_HW_UNAVAILABLE
                                || errorCode == BiometricPrompt.BIOMETRIC_ERROR_NO_BIOMETRICS) {
                            if (requireBiometricOnly) {
                                completeAndFinish(NativePromptCoordinator.PromptResult.unavailable(
                                    "Biometría no disponible (" + errorCode + ")"
                                ));
                            } else {
                                showScreenConfirmationDialog(title, subtitle, description);
                            }
                            return;
                        }
                        if (errorCode == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT
                                || errorCode == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT) {
                            completeAndFinish(NativePromptCoordinator.PromptResult.approvalRejected(
                                "biometric", "Biometría bloqueada tras intentos fallidos"
                            ));
                            return;
                        }
                        completeAndFinish(NativePromptCoordinator.PromptResult.cancelled(
                            "biometric", "Verificación biométrica cancelada por el usuario"
                        ));
                    }
                }
            );
        } catch (Exception err) {
            if (requireBiometricOnly) {
                completeAndFinish(NativePromptCoordinator.PromptResult.unavailable(
                    "No se pudo abrir BiometricPrompt: " + err.getClass().getSimpleName()
                ));
            } else {
                showScreenConfirmationDialog(title, subtitle, description);
            }
        }
    }

    private void showScreenConfirmationDialog(String title, String subtitle, String description) {
        if (completed.get() || isFinishing()) return;
        String body = subtitle.isEmpty() ? description : (subtitle + "\n\n" + description);
        AlertDialog.Builder builder = new AlertDialog.Builder(this, android.R.style.Theme_Material_Light_Dialog_Alert)
            .setTitle(title)
            .setMessage(body)
            .setCancelable(true)
            .setPositiveButton("Aprobar", (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.approvalApproved("screen_confirmation"))
            )
            .setNegativeButton("Rechazar", (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.approvalRejected(
                    "screen_confirmation", "Aprobación rechazada en pantalla"
                ))
            )
            .setNeutralButton("Cancelar", (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.cancelled(
                    "screen_confirmation", "Aprobación cancelada por el usuario"
                ))
            )
            .setOnCancelListener(d ->
                completeAndFinish(NativePromptCoordinator.PromptResult.cancelled(
                    "screen_confirmation", "Aprobación cancelada por el usuario"
                ))
            );
        fallbackDialog = builder.create();
        fallbackDialog.setCanceledOnTouchOutside(false);
        fallbackDialog.show();
    }

    private void completeAndFinish(NativePromptCoordinator.PromptResult result) {
        if (completed.compareAndSet(false, true)) {
            NativePromptCoordinator.shared().complete(requestId, result);
        }
        cancelAndFinish();
    }

    private void cancelActiveUi() {
        if (biometricCancellation != null) {
            try { biometricCancellation.cancel(); } catch (Exception ignored) {}
            biometricCancellation = null;
        }
        if (fallbackDialog != null) {
            try {
                if (fallbackDialog.isShowing()) fallbackDialog.dismiss();
            } catch (Exception ignored) {}
            fallbackDialog = null;
        }
    }

    private void cancelAndFinish() {
        cancelActiveUi();
        if (!isFinishing()) {
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        cancelActiveUi();
        if (completed.compareAndSet(false, true) && requestId != null && !requestId.isEmpty()) {
            NativePromptCoordinator.shared().complete(
                requestId,
                NativePromptCoordinator.PromptResult.cancelled("", "Pantalla de aprobación cerrada")
            );
        }
        super.onDestroy();
    }

    private static String nonEmpty(String s, String fallback) {
        return (s == null || s.trim().isEmpty()) ? fallback : s.trim();
    }
}
