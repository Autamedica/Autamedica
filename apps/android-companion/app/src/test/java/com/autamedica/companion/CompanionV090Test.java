package com.autamedica.companion;

import org.junit.Test;

import java.util.Collections;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.Assert.*;

/**
 * Unit tests for Autamedica Companion v0.9.0 upgrades:
 * - Multi-display & multi-window SnapshotRegistry scoping + unambiguous auto-heal matching
 * - Reactive CompanionEventBus.awaitIdle() settlement
 * - Passive read-only HumanGateDetector.inspectNative() classification
 * - AccessibilityNodeInspector action & window-type mappings
 */
public class CompanionV090Test {

    @Test
    public void snapshotTracksDisplayAndWindowAndValidatesStrictAutoHeal() {
        SnapshotRegistry reg = new SnapshotRegistry(30_000L);
        SnapshotRegistry.NodeEntry saveBtn = new SnapshotRegistry.NodeEntry(
            "e5", "0.2.1", "Button", "com.autamedica.android:id/btn_save",
            "Guardar consulta", "", "", new int[]{10, 20, 300, 90}, true, false, false, 42
        );
        SnapshotRegistry.Snapshot snap = reg.recordAt(
            "com.autamedica.android", 15L, 2, 42, Collections.singletonList(saveBtn), 1000L
        );

        assertEquals(2, snap.displayId);
        assertEquals(42, snap.windowId);
        assertEquals(42, snap.byRef.get("e5").windowId);

        // Exact strong match succeeds
        assertTrue(SnapshotRegistry.isStrongAutoHealMatch(
            saveBtn, "Button", "com.autamedica.android:id/btn_save", "Guardar consulta", "", "", false
        ));
        // Wrong text or viewId fails strict auto-heal
        assertFalse(SnapshotRegistry.isStrongAutoHealMatch(
            saveBtn, "Button", "com.autamedica.android:id/btn_delete", "Guardar consulta", "", "", false
        ));
        assertFalse(SnapshotRegistry.isStrongAutoHealMatch(
            saveBtn, "Button", "com.autamedica.android:id/btn_save", "Eliminar consulta", "", "", false
        ));
        // Generic unanchored container must NEVER auto-heal
        SnapshotRegistry.NodeEntry genericBox = new SnapshotRegistry.NodeEntry(
            "e6", "0.1", "View", "", "", "", "", new int[]{0, 0, 100, 100}, true, false, false, 42
        );
        assertFalse(SnapshotRegistry.isStrongAutoHealMatch(
            genericBox, "View", "", "", "", "", false
        ));
    }

    @Test
    public void eventBusAwaitIdleSettlesWhenQuietAndResetsOnActivity() throws Exception {
        CompanionEventBus bus = new CompanionEventBus();
        // Immediate settle when already quiet
        assertTrue(bus.awaitIdle(50L, 400L));

        // Reset quiet window when a mid-wait content change arrives
        bus.recordContentChanged("com.autamedica.android");
        AtomicBoolean settled = new AtomicBoolean(false);
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(1);
        long t0 = System.nanoTime();
        Thread waiter = new Thread(() -> {
            started.countDown();
            try {
                settled.set(bus.awaitIdle(140L, 1200L));
            } catch (InterruptedException ignored) {
            } finally {
                done.countDown();
            }
        });
        waiter.start();
        assertTrue(started.await(1, TimeUnit.SECONDS));
        Thread.sleep(60L);
        bus.recordContentChanged("com.autamedica.android");
        assertTrue(done.await(2, TimeUnit.SECONDS));
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - t0);
        assertTrue("awaitIdle should succeed after quiet window", settled.get());
        assertTrue("awaitIdle should wait at least ~170ms after mid-wait bump, got " + elapsedMs, elapsedMs >= 165L);
    }

    @Test
    public void nativeGateDetectorClassifiesBiometricPermissionOtpPaymentPasswordAndClean() {
        HumanGateDetector.GateSignal bio = HumanGateDetector.inspectNative(
            new HumanGateDetector.NativeScreenObservation(
                "com.android.systemui", "BiometricPrompt", "Confirmar identidad con huella digital",
                false, false, true, false
            )
        );
        assertTrue(bio.detected);
        assertEquals(HumanGateDetector.GateKind.BIOMETRIC_PROMPT, bio.kind);

        HumanGateDetector.GateSignal perm = HumanGateDetector.inspectNative(
            new HumanGateDetector.NativeScreenObservation(
                "com.google.android.permissioncontroller", "", "Permitir que Autamedica acceda a la cámara?",
                false, false, false, true
            )
        );
        assertTrue(perm.detected);
        assertEquals(HumanGateDetector.GateKind.PERMISSION_DIALOG, perm.kind);

        HumanGateDetector.GateSignal pay = HumanGateDetector.inspectNative(
            new HumanGateDetector.NativeScreenObservation(
                "com.mercadopago.wallet", "Checkout", "Confirmar pago R$ 150,00 Pix copia e cola",
                false, false, false, false
            )
        );
        assertTrue(pay.detected);
        assertEquals(HumanGateDetector.GateKind.PAYMENT_CONFIRMATION, pay.kind);

        HumanGateDetector.GateSignal otp = HumanGateDetector.inspectNative(
            new HumanGateDetector.NativeScreenObservation(
                "com.autamedica.android", "", "Ingresá el código de verificación SMS",
                false, true, false, false
            )
        );
        assertTrue(otp.detected);
        assertEquals(HumanGateDetector.GateKind.TWO_FACTOR_AUTH, otp.kind);

        HumanGateDetector.GateSignal login = HumanGateDetector.inspectNative(
            new HumanGateDetector.NativeScreenObservation(
                "com.autamedica.android", "Login", "Email y contraseña",
                true, false, false, false
            )
        );
        assertTrue(login.detected);
        assertEquals(HumanGateDetector.GateKind.LOGIN_REQUIRED, login.kind);

        HumanGateDetector.GateSignal clean = HumanGateDetector.inspectNative(
            new HumanGateDetector.NativeScreenObservation(
                "com.autamedica.android", "Inicio", "Turnos de hoy: 5 pacientes confirmados",
                false, false, false, false
            )
        );
        assertFalse(clean.detected);
        assertEquals(HumanGateDetector.GateKind.NONE, clean.kind);
    }

    @Test
    public void accessibilityNodeInspectorMapsActionsAndWindowTypes() {
        assertEquals("application", AccessibilityNodeInspector.windowTypeName(1));
        assertEquals("input_method", AccessibilityNodeInspector.windowTypeName(2));
        assertEquals("system", AccessibilityNodeInspector.windowTypeName(3));

        int expandId = AccessibilityNodeInspector.resolveActionId("expand");
        assertTrue(expandId > 0);
        assertEquals("expand", AccessibilityNodeInspector.mapActionName(expandId));

        int dismissId = AccessibilityNodeInspector.resolveActionId("dismiss");
        assertTrue(dismissId > 0);
        assertEquals("dismiss", AccessibilityNodeInspector.mapActionName(dismissId));

        int progressId = AccessibilityNodeInspector.resolveActionId("set_progress");
        assertTrue(progressId > 0);
        assertEquals("set_progress", AccessibilityNodeInspector.mapActionName(progressId));

        int scrollPosId = AccessibilityNodeInspector.resolveActionId("scroll_to_position");
        assertTrue(scrollPosId > 0);
        assertEquals("scroll_to_position", AccessibilityNodeInspector.mapActionName(scrollPosId));

        assertEquals(-1, AccessibilityNodeInspector.resolveActionId("unknown_action_xyz"));
        assertFalse(AccessibilityNodeInspector.isActionWorthExporting("focus"));
        assertTrue(AccessibilityNodeInspector.isActionWorthExporting("expand"));
    }
}
