package com.autamedica.companion;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;

/**
 * Compact TYPE_ACCESSIBILITY_OVERLAY floating Stop button + FLAG_KEEP_SCREEN_ON controller (#1090).
 *
 * Requires NO extra Android permissions (native to AccessibilityService).
 * Automatically releases the overlay and restores screen sleep after timeoutMs, flow end, or stop.
 */
final class FlowOverlayController {
    private static final long MIN_TIMEOUT_MS = 5_000L;
    private static final long MAX_TIMEOUT_MS = 600_000L;

    private final Context context;
    private final WindowManager windowManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private View overlayView;
    private Runnable autoHideTask;

    FlowOverlayController(Context context) {
        this.context = context;
        this.windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
    }

    void show(long timeoutMs, Runnable onStopClicked) {
        long clamped = Math.max(MIN_TIMEOUT_MS, Math.min(MAX_TIMEOUT_MS, timeoutMs));
        mainHandler.post(() -> {
            hideOnMain();
            if (windowManager == null) return;
            try {
                Button stopButton = new Button(context);
                stopButton.setText("Detener flujo");
                stopButton.setAllCaps(false);
                stopButton.setTextColor(0xFFFFFFFF);
                stopButton.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
                int padH = dp(14);
                int padV = dp(8);
                stopButton.setPadding(padH, padV, padH, padV);

                GradientDrawable bg = new GradientDrawable();
                bg.setColor(0xE6B91C1C);
                bg.setCornerRadius(dp(20));
                stopButton.setBackground(bg);

                stopButton.setOnClickListener(v -> {
                    if (onStopClicked != null) {
                        onStopClicked.run();
                    }
                    hideOnMain();
                });

                WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                    PixelFormat.TRANSLUCENT
                );
                params.gravity = Gravity.TOP | Gravity.END;
                params.x = dp(12);
                params.y = dp(48);

                windowManager.addView(stopButton, params);
                overlayView = stopButton;

                autoHideTask = this::hideOnMain;
                mainHandler.postDelayed(autoHideTask, clamped);
            } catch (Exception error) {
                android.util.Log.w("AutamedicaCompanion",
                    "Flow overlay unavailable: " + error.getClass().getSimpleName());
                overlayView = null;
            }
        });
    }

    void hide() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            hideOnMain();
        } else {
            mainHandler.post(this::hideOnMain);
        }
    }

    private void hideOnMain() {
        if (autoHideTask != null) {
            mainHandler.removeCallbacks(autoHideTask);
            autoHideTask = null;
        }
        if (overlayView != null && windowManager != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {}
            overlayView = null;
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, context.getResources().getDisplayMetrics()
        ));
    }
}
