package com.autamedica.companion;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Translucent helper activity supporting two safe native operations (#1322):
 * 1. Explicit per-capability Android runtime permission requests (CAMERA, LOCATION, POST_NOTIFICATIONS).
 * 2. Focus-assisted clipboard read fallback on Android 10+ when background getPrimaryClip() is restricted.
 *    NEVER logs clipboard content.
 */
public final class NativePermissionActivity extends Activity {
    static final String EXTRA_REQUEST_ID = "request_id";
    static final String EXTRA_MODE = "mode";
    static final String EXTRA_PERMISSIONS = "permissions";
    static final String MODE_PERMISSIONS = "permissions";
    static final String MODE_CLIPBOARD_READ = "clipboard_read";
    private static final int REQ_CODE = 18820;

    private final AtomicBoolean completed = new AtomicBoolean(false);
    private String requestId = "";
    private String mode = MODE_PERMISSIONS;
    private String[] requestedPermissions = new String[0];

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        if (intent == null) {
            finish();
            return;
        }
        requestId = intent.getStringExtra(EXTRA_REQUEST_ID);
        mode = intent.getStringExtra(EXTRA_MODE);
        if (mode == null || mode.isEmpty()) mode = MODE_PERMISSIONS;
        if (requestId == null || requestId.isEmpty()) {
            finish();
            return;
        }

        NativePromptCoordinator.shared().attachCancelHandler(requestId, () -> runOnUiThread(() -> {
            if (!isFinishing()) finish();
        }));

        if (MODE_CLIPBOARD_READ.equals(mode)) {
            // Wait for window focus in onWindowFocusChanged(true)
            return;
        }

        requestedPermissions = intent.getStringArrayExtra(EXTRA_PERMISSIONS);
        if (requestedPermissions == null || requestedPermissions.length == 0) {
            completeAndFinish(NativePromptCoordinator.PromptResult.permissions(new LinkedHashMap<>()));
            return;
        }
        requestPermissions(requestedPermissions, REQ_CODE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && MODE_CLIPBOARD_READ.equals(mode) && !completed.get()) {
            String value = "";
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null && cm.hasPrimaryClip()) {
                    ClipData clip = cm.getPrimaryClip();
                    if (clip != null && clip.getItemCount() > 0) {
                        CharSequence text = clip.getItemAt(0).coerceToText(this);
                        if (text != null) value = text.toString();
                    }
                }
            } catch (Exception ignored) {
                value = "";
            }
            completeAndFinish(NativePromptCoordinator.PromptResult.text(value));
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_CODE) return;
        Map<String, Boolean> grants = new LinkedHashMap<>();
        if (permissions != null) {
            for (int i = 0; i < permissions.length; i++) {
                boolean granted = grantResults != null && i < grantResults.length
                    && grantResults[i] == PackageManager.PERMISSION_GRANTED;
                grants.put(permissions[i], granted);
            }
        }
        completeAndFinish(NativePromptCoordinator.PromptResult.permissions(grants));
    }

    private void completeAndFinish(NativePromptCoordinator.PromptResult result) {
        if (completed.compareAndSet(false, true)) {
            NativePromptCoordinator.shared().complete(requestId, result);
        }
        if (!isFinishing()) {
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        if (completed.compareAndSet(false, true) && requestId != null && !requestId.isEmpty()) {
            NativePromptCoordinator.shared().complete(
                requestId,
                NativePromptCoordinator.PromptResult.cancelled(mode, "Solicitud cerrada antes de completarse")
            );
        }
        super.onDestroy();
    }
}
