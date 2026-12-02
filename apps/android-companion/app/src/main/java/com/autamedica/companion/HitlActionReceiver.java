package com.autamedica.companion;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Handles one-tap notification actions ("Reanudar" / "Cancelar") for Human-in-the-Loop runs
 * so the user can resume or abort an AWAITING_USER run directly from the Android shade.
 */
public final class HitlActionReceiver extends BroadcastReceiver {
    public static final String ACTION_HITL_RESUME = "com.autamedica.companion.action.HITL_RESUME";
    public static final String ACTION_HITL_CANCEL = "com.autamedica.companion.action.HITL_CANCEL";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        CompanionBridgeHost.ensureStarted(context);
        ExecutionStateMachine sm = ExecutionStateMachine.shared();
        long nowMs = System.currentTimeMillis();

        if (ACTION_HITL_RESUME.equals(action)) {
            try {
                if (sm.getContext().state == ExecutionStateMachine.State.AWAITING_USER) {
                    sm.beginResume(nowMs);
                } else {
                    CompanionEventBus.shared().record("hitl_resumed", context.getPackageName(), "manual_notification_resume", false);
                }
            } catch (Exception ignored) {
                CompanionEventBus.shared().record("hitl_resumed", context.getPackageName(), "manual_notification_resume", false);
            }
            CompanionRuntimeService.clearUserActionNotification(context);
        } else if (ACTION_HITL_CANCEL.equals(action)) {
            try {
                ExecutionStateMachine.State state = sm.getContext().state;
                if (state == ExecutionStateMachine.State.RUNNING
                        || state == ExecutionStateMachine.State.AWAITING_USER
                        || state == ExecutionStateMachine.State.RESUMING) {
                    sm.fail("cancelled_by_user", "Cancelado por el usuario desde notificación HITL", nowMs);
                }
            } catch (Exception ignored) {}
            CompanionEventBus.shared().record("hitl_cancelled", context.getPackageName(), "cancelled_from_notification", false);
            CompanionRuntimeService.clearUserActionNotification(context);
        }
    }
}
