package com.autamedica.companion;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;

/**
 * Transient, invisible activity launched by POST /v1/wake (#1112) to turn the screen on when the
 * device is asleep or locked. It shows over the keyguard without dismissing it, keeps the screen on
 * briefly and finishes itself; the screen wake lock held by {@link ScreenWakeController} keeps the
 * display on afterwards.
 */
public final class WakeActivity extends Activity {
    static final String EXTRA_HOLD_MS = "hold_ms";
    private static final long VISIBLE_MS = 1_500L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable finisher = this::finish;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyWakeFlags();
        scheduleFinish(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyWakeFlags();
        scheduleFinish(intent);
    }

    @Override protected void onDestroy() {
        handler.removeCallbacks(finisher);
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    private void applyWakeFlags() {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void scheduleFinish(Intent intent) {
        long hold = ScreenWakeController.clampHoldMs(
            intent == null ? ScreenWakeController.DEFAULT_HOLD_MS
                : intent.getLongExtra(EXTRA_HOLD_MS, ScreenWakeController.DEFAULT_HOLD_MS));
        handler.removeCallbacks(finisher);
        handler.postDelayed(finisher, Math.min(VISIBLE_MS, hold));
    }
}
