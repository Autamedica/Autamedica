package com.autamedica.companion;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.Assert.*;

/**
 * Pure-Java JUnit4 unit tests for issue #1322 (12 native Termux:API-equivalent capabilities):
 * - All 12 capability policies, bounds, sanitization, and distinguishable error HTTP codes
 * - Privacy-safe audit log (capability/action/outcome/duration/approvalUsed, zero sensitive dumps)
 * - Prompt coordinator bounded timeout, UI cancellation callback, and idempotent completion
 * - Durable JobScheduler store lifecycle (save, allocate non-colliding ID, execute, cancel)
 * - Configurable approval flags in CompanionFeatureFlags
 * - Bearer 401 enforcement across all 12 native routes through BridgeHttpFraming
 */
public class NativeCapabilitiesPolicyTest {

    @Test
    public void coversAll12CapabilitiesAndDistinguishableErrorStatuses() {
        assertEquals(12, NativeCapabilityPolicy.TOTAL_CAPABILITIES);
        assertEquals(12, NativeCapabilityPolicy.ALL_CAPABILITIES.size());

        assertEquals(400, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_INVALID_ARGUMENT));
        assertEquals(403, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_PERMISSION_DENIED));
        assertEquals(403, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_USER_REJECTED));
        assertEquals(403, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_APPROVAL_REJECTED));
        assertEquals(404, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_NOT_FOUND));
        assertEquals(408, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_TIMEOUT));
        assertEquals(408, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_APPROVAL_TIMEOUT));
        assertEquals(409, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_USER_CANCELLED));
        assertEquals(409, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_APPROVAL_CANCELLED));
        assertEquals(503, NativeCapabilityPolicy.httpStatusForReason(NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE));

        assertTrue(NativeCapabilityPolicy.isSensitiveCapability(NativeCapabilityPolicy.CAP_CAMERA));
        assertTrue(NativeCapabilityPolicy.isSensitiveCapability(NativeCapabilityPolicy.CAP_LOCATION));
        assertTrue(NativeCapabilityPolicy.isSensitiveCapability(NativeCapabilityPolicy.CAP_CLIPBOARD));
        assertTrue(NativeCapabilityPolicy.isSensitiveCapability(NativeCapabilityPolicy.CAP_APPROVAL));
        assertFalse(NativeCapabilityPolicy.isSensitiveCapability(NativeCapabilityPolicy.CAP_BATTERY));
        assertFalse(NativeCapabilityPolicy.isSensitiveCapability(NativeCapabilityPolicy.CAP_TOAST));
    }

    @Test
    public void batteryWakeLockAndWifiPoliciesAreBoundedAndSanitized() {
        // 1. Battery
        assertEquals(75, NativeCapabilityPolicy.computeBatteryPercent(75, 100));
        assertEquals(100, NativeCapabilityPolicy.computeBatteryPercent(120, 100));
        assertEquals(-1, NativeCapabilityPolicy.computeBatteryPercent(-1, 100));
        assertEquals("charging", NativeCapabilityPolicy.mapBatteryStatus(2));
        assertEquals("discharging", NativeCapabilityPolicy.mapBatteryStatus(3));
        assertEquals("full", NativeCapabilityPolicy.mapBatteryStatus(5));
        assertEquals("unplugged", NativeCapabilityPolicy.mapBatteryPlugged(0));
        assertEquals("ac", NativeCapabilityPolicy.mapBatteryPlugged(1));
        assertEquals("usb", NativeCapabilityPolicy.mapBatteryPlugged(2));
        assertEquals("wireless", NativeCapabilityPolicy.mapBatteryPlugged(4));
        assertEquals("dock", NativeCapabilityPolicy.mapBatteryPlugged(8));
        assertEquals("good", NativeCapabilityPolicy.mapBatteryHealth(2));
        assertEquals("overheat", NativeCapabilityPolicy.mapBatteryHealth(3));

        // 2. Wake-lock
        assertEquals(NativeCapabilityPolicy.WAKELOCK_DEFAULT_MS, NativeCapabilityPolicy.clampWakeLockDurationMs(0));
        assertEquals(NativeCapabilityPolicy.WAKELOCK_MIN_MS, NativeCapabilityPolicy.clampWakeLockDurationMs(50));
        assertEquals(NativeCapabilityPolicy.WAKELOCK_MAX_MS, NativeCapabilityPolicy.clampWakeLockDurationMs(999_999_999L));
        assertEquals("partial", NativeCapabilityPolicy.normalizeWakeLockLevel(""));
        assertEquals("screen", NativeCapabilityPolicy.normalizeWakeLockLevel("screen_dim"));
        assertEquals("test_tag_1", NativeCapabilityPolicy.sanitizeWakeLockTag("test tag/1"));

        // 3. Wi-Fi
        assertNull(NativeCapabilityPolicy.sanitizeSsid("<unknown ssid>"));
        assertEquals("MiRed5G", NativeCapabilityPolicy.sanitizeSsid("\"MiRed5G\""));
        assertNull(NativeCapabilityPolicy.sanitizeBssid("02:00:00:00:00:00"));
        assertEquals("aa:bb:cc:dd:ee:ff", NativeCapabilityPolicy.sanitizeBssid("AA:BB:CC:DD:EE:FF"));
        assertNull(NativeCapabilityPolicy.formatIpv4FromInt(0));
        assertEquals("192.168.1.42", NativeCapabilityPolicy.formatIpv4FromInt(0x2A01A8C0));
        assertEquals(4, NativeCapabilityPolicy.normalizeSignalLevel(4, 4));
        assertEquals(2, NativeCapabilityPolicy.normalizeSignalLevel(2, 4));
    }

    @Test
    public void notificationClipboardDialogCameraAndLocationValidation() {
        // 4. Notifications
        assertEquals("alert-1", NativeCapabilityPolicy.validateNotificationId(" alert-1 "));
        int mappedId = NativeCapabilityPolicy.notificationIdToInt("alert-1");
        assertTrue("Native notification IDs must stay isolated from FGS 18767..18776", mappedId >= 100_000);
        assertEquals("high", NativeCapabilityPolicy.normalizeNotificationPriority("urgent"));
        assertEquals("low", NativeCapabilityPolicy.normalizeNotificationPriority("low"));
        assertEquals("default", NativeCapabilityPolicy.normalizeNotificationPriority("other"));
        try {
            NativeCapabilityPolicy.validateNotificationId("../bad id");
            fail("Expected invalid notification id to fail");
        } catch (IllegalArgumentException expected) {}

        // 5. Clipboard
        assertEquals("hola", NativeCapabilityPolicy.validateClipboardWriteText("hola"));
        try {
            NativeCapabilityPolicy.validateClipboardWriteText(null);
            fail("Expected null clipboard text to fail");
        } catch (IllegalArgumentException expected) {}

        // 6. Dialog
        assertEquals("confirm", NativeCapabilityPolicy.normalizeDialogType("yes_no"));
        assertEquals("text", NativeCapabilityPolicy.normalizeDialogType("input"));
        assertEquals("select", NativeCapabilityPolicy.normalizeDialogType("radio"));
        assertEquals(NativeCapabilityPolicy.DIALOG_MAX_TIMEOUT_MS, NativeCapabilityPolicy.clampDialogTimeoutMs(999_999L));
        assertEquals(Arrays.asList("Op1", "Op2"), NativeCapabilityPolicy.validateDialogOptions(Arrays.asList(" Op1 ", "Op2")));
        try {
            NativeCapabilityPolicy.validateDialogOptions(Collections.emptyList());
            fail("Expected empty dialog options to fail");
        } catch (IllegalArgumentException expected) {}

        // 7. Camera
        assertEquals("back", NativeCapabilityPolicy.normalizeCameraFacing("rear"));
        assertEquals("front", NativeCapabilityPolicy.normalizeCameraFacing("selfie"));
        assertEquals(NativeCapabilityPolicy.CAMERA_MAX_TIMEOUT_MS, NativeCapabilityPolicy.clampCameraTimeoutMs(90_000L));
        assertEquals(NativeCapabilityPolicy.CAMERA_MIN_QUALITY, NativeCapabilityPolicy.clampCameraQuality(1));
        assertTrue(NativeCapabilityPolicy.isValidPhotoId("cam_1700000000_abcd1234"));
        assertFalse(NativeCapabilityPolicy.isValidPhotoId("../etc/passwd"));
        assertFalse(NativeCapabilityPolicy.isValidPhotoId("a/b"));

        // 8. Location
        assertEquals("high", NativeCapabilityPolicy.normalizeLocationAccuracy("gps"));
        assertEquals("balanced", NativeCapabilityPolicy.normalizeLocationAccuracy("balanced"));
        assertEquals("coarse", NativeCapabilityPolicy.normalizeLocationAccuracy("network"));
        assertEquals(NativeCapabilityPolicy.LOCATION_MAX_TIMEOUT_MS, NativeCapabilityPolicy.clampLocationTimeoutMs(999_999L));
    }

    @Test
    public void jobSchedulerToastVibrateAndApprovalValidation() {
        // 9. Job Scheduler
        assertEquals("once", NativeCapabilityPolicy.normalizeJobMode("deferred"));
        assertEquals("periodic", NativeCapabilityPolicy.normalizeJobMode("periodic"));
        assertEquals("unmetered", NativeCapabilityPolicy.normalizeJobNetworkType("wifi"));
        assertEquals("notify", NativeCapabilityPolicy.normalizeJobActionType("notification"));
        assertEquals(NativeCapabilityPolicy.JOB_MIN_PERIODIC_INTERVAL_MS,
            NativeCapabilityPolicy.validatePeriodicIntervalMs(NativeCapabilityPolicy.JOB_MIN_PERIODIC_INTERVAL_MS));
        try {
            NativeCapabilityPolicy.validatePeriodicIntervalMs(60_000L);
            fail("Expected <15min periodic interval to fail");
        } catch (IllegalArgumentException expected) {}

        // 10. Toast
        assertEquals("Hola mundo", NativeCapabilityPolicy.validateToastText("Hola mundo"));
        assertEquals("long", NativeCapabilityPolicy.normalizeToastDuration("long"));
        assertEquals("short", NativeCapabilityPolicy.normalizeToastDuration(""));
        try {
            NativeCapabilityPolicy.validateToastText("   ");
            fail("Expected blank toast text to fail");
        } catch (IllegalArgumentException expected) {}

        // 11. Vibrate
        assertEquals(NativeCapabilityPolicy.VIBRATE_MAX_MS, NativeCapabilityPolicy.clampVibrateDurationMs(60_000L));
        assertEquals(-1, NativeCapabilityPolicy.clampVibrateAmplitude(0));
        assertEquals(255, NativeCapabilityPolicy.clampVibrateAmplitude(500));
        long[] pat = NativeCapabilityPolicy.validateVibratePattern(Arrays.asList(0L, 150L, 100L, 250L));
        assertArrayEquals(new long[]{0L, 150L, 100L, 250L}, pat);
        try {
            NativeCapabilityPolicy.validateVibratePattern(Arrays.asList(5000L, 5000L, 5000L, 1000L));
            fail("Expected oversized vibrate pattern total to fail");
        } catch (IllegalArgumentException expected) {}

        // 12. Approval & runtime permissions
        assertEquals(NativeCapabilityPolicy.APPROVAL_MAX_TIMEOUT_MS, NativeCapabilityPolicy.clampApprovalTimeoutMs(999_999L));
        assertEquals("auto", NativeCapabilityPolicy.normalizeApprovalMethod(""));
        assertEquals("biometric", NativeCapabilityPolicy.normalizeApprovalMethod("biometric"));
        assertEquals("screen", NativeCapabilityPolicy.normalizeApprovalMethod("screen"));
        assertEquals(Collections.singletonList("android.permission.CAMERA"),
            NativeCapabilityPolicy.runtimePermissionsForCapability("camera", 33));
        assertEquals(Collections.singletonList("android.permission.POST_NOTIFICATIONS"),
            NativeCapabilityPolicy.runtimePermissionsForCapability("notification", 33));
        assertTrue(NativeCapabilityPolicy.runtimePermissionsForCapability("notification", 32).isEmpty());
    }

    @Test
    public void jobStorePersistsExecutesAndCancelsCleanly() {
        NativeJobSchedulerStore store = new NativeJobSchedulerStore(new NativeJobSchedulerStore.InMemoryBackend());
        int androidId1 = store.allocateAndroidJobId("sync-check");
        assertTrue(androidId1 >= NativeCapabilityPolicy.JOB_ANDROID_ID_BASE);

        NativeJobSchedulerStore.ScheduledJobRecord rec = new NativeJobSchedulerStore.ScheduledJobRecord(
            "sync-check", androidId1, "once", "record", "{}",
            5_000L, 0L, "any", true, false, false, true,
            NativeJobSchedulerStore.STATUS_SCHEDULED, 1_000L, 0L, 0, ""
        );
        store.save(rec);
        assertEquals(androidId1, store.allocateAndroidJobId("sync-check"));

        NativeJobSchedulerStore.ScheduledJobRecord ran = rec.withExecution(6_000L, "executed", true);
        store.save(ran);
        NativeJobSchedulerStore.ScheduledJobRecord loaded = store.findById("sync-check");
        assertNotNull(loaded);
        assertEquals(NativeJobSchedulerStore.STATUS_COMPLETED, loaded.status);
        assertEquals(1, loaded.runCount);
        assertEquals(6_000L, loaded.lastRunAtMs);

        // Periodic stays scheduled after run and cancels cleanly
        NativeJobSchedulerStore.ScheduledJobRecord periodic = new NativeJobSchedulerStore.ScheduledJobRecord(
            "heartbeat", store.allocateAndroidJobId("heartbeat"), "periodic", "notify", "{\"title\":\"Hi\"}",
            0L, 900_000L, "unmetered", false, true, false, true,
            NativeJobSchedulerStore.STATUS_SCHEDULED, 2_000L, 0L, 0, ""
        );
        store.save(periodic.withExecution(902_000L, "notified", true));
        assertEquals(NativeJobSchedulerStore.STATUS_SCHEDULED, store.findById("heartbeat").status);
        assertTrue(store.markCancelled("heartbeat"));
        assertEquals(NativeJobSchedulerStore.STATUS_CANCELLED, store.findById("heartbeat").status);
    }

    @Test
    public void auditLogRecordsMetadataOnlyAndFeatureFlagsControlApprovalPolicy() {
        NativeCapabilityAuditLog audit = new NativeCapabilityAuditLog(10);
        NativeCapabilityAuditLog.AuditRecord r1 = audit.record(
            1000L, NativeCapabilityPolicy.CAP_CLIPBOARD, "read", true, "ok", 14L, true
        );
        audit.record(2000L, NativeCapabilityPolicy.CAP_LOCATION, "current", false, "permission_denied", 3L, false);

        String line = NativeCapabilityAuditLog.formatSafeLogLine(r1);
        assertTrue(line.contains("cap=clipboard"));
        assertTrue(line.contains("action=read"));
        assertTrue(line.contains("outcome=ok"));
        assertTrue(line.contains("duration_ms=14"));
        assertTrue(line.contains("approval=true"));

        List<NativeCapabilityAuditLog.AuditRecord> onlyLocation = audit.recent(10, "location");
        assertEquals(1, onlyLocation.size());
        assertEquals("permission_denied", onlyLocation.get(0).outcome);

        CompanionFeatureFlags flags = new CompanionFeatureFlags(new CompanionFeatureFlags.InMemoryStorage());
        assertFalse(flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CAMERA));
        assertFalse(flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_LOCATION));
        assertFalse(flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CLIPBOARD));
        assertTrue(flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_BIOMETRIC));

        flags.setEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CAMERA, true);
        assertTrue(flags.isEnabled(CompanionFeatureFlags.FLAG_APPROVAL_CAMERA));
    }

    @Test
    public void promptCoordinatorEnforcesBoundedTimeoutAndCancelCallback() {
        NativePromptCoordinator coord = new NativePromptCoordinator();

        // 1. Timeout invokes UI cancel handler and ignores late completions
        String reqTimeout = coord.createRequest();
        AtomicBoolean uiDismissed = new AtomicBoolean(false);
        coord.attachCancelHandler(reqTimeout, () -> uiDismissed.set(true));

        NativePromptCoordinator.PromptResult timedOut = coord.awaitResult(reqTimeout, 120L);
        assertFalse(timedOut.ok);
        assertEquals("timeout", timedOut.action);
        assertEquals(NativeCapabilityPolicy.ERR_TIMEOUT, timedOut.reason);
        assertTrue("UI cancel handler must fire on timeout", uiDismissed.get());
        assertFalse("Late completion after timeout must be ignored",
            coord.complete(reqTimeout, NativePromptCoordinator.PromptResult.confirm(true)));

        // 2. Approval approved/rejected/cancelled are cleanly distinguishable
        String reqOk = coord.createRequest();
        assertTrue(coord.complete(reqOk, NativePromptCoordinator.PromptResult.approvalApproved("biometric")));
        assertFalse("Duplicate completion before await must be ignored",
            coord.complete(reqOk, NativePromptCoordinator.PromptResult.approvalRejected("biometric", "late")));
        NativePromptCoordinator.PromptResult resOk = coord.awaitResult(reqOk, 500L);
        assertTrue(resOk.ok);
        assertEquals("approved", resOk.action);
        assertEquals("biometric", resOk.method);

        String reqReject = coord.createRequest();
        assertTrue(coord.complete(reqReject, NativePromptCoordinator.PromptResult.approvalRejected("screen_confirmation", "no")));
        NativePromptCoordinator.PromptResult resReject = coord.awaitResult(reqReject, 500L);
        assertFalse(resReject.ok);
        assertEquals("rejected", resReject.action);
        assertEquals(NativeCapabilityPolicy.ERR_USER_REJECTED, resReject.reason);

        String reqCancel = coord.createRequest();
        assertTrue(coord.complete(reqCancel, NativePromptCoordinator.PromptResult.cancelled("dialog", "back")));
        NativePromptCoordinator.PromptResult resCancel = coord.awaitResult(reqCancel, 500L);
        assertFalse(resCancel.ok);
        assertEquals("cancelled", resCancel.action);
        assertEquals(NativeCapabilityPolicy.ERR_USER_CANCELLED, resCancel.reason);

        AtomicBoolean lateDismissed = new AtomicBoolean(false);
        coord.attachCancelHandler(reqTimeout, () -> lateDismissed.set(true));
        assertTrue("Cancel handler attached after timeout must still dismiss UI", lateDismissed.get());
        assertEquals("Completed and timed-out requests must not leak pending entries", 0, coord.activeCount());
    }

    @Test
    public void all12NativeBridgeRoutesRejectMissingOrInvalidBearerTokenWith401() throws Exception {
        final String validToken = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        String[][] routes = new String[][]{
            {"GET", "/v1/native/battery"},
            {"GET", "/v1/native/wakelock"},
            {"POST", "/v1/native/wakelock/acquire"},
            {"GET", "/v1/native/wifi"},
            {"POST", "/v1/native/notifications/post"},
            {"GET", "/v1/native/clipboard"},
            {"POST", "/v1/native/dialog"},
            {"POST", "/v1/native/camera/capture"},
            {"POST", "/v1/native/location"},
            {"POST", "/v1/native/jobs/schedule"},
            {"POST", "/v1/native/toast"},
            {"POST", "/v1/native/vibrate"},
            {"POST", "/v1/native/approval"},
            {"GET", "/v1/native/permissions"},
            {"GET", "/v1/native/audit"}
        };

        for (String[] route : routes) {
            String method = route[0];
            String path = route[1];
            byte[] rawReq = (
                method + " " + path + " HTTP/1.1\r\n"
                + "Host: 127.0.0.1:18765\r\n"
                + "Connection: close\r\n\r\n"
            ).getBytes(StandardCharsets.US_ASCII);

            AtomicBoolean dispatched = new AtomicBoolean(false);
            FakeSocket sock = new FakeSocket(InetAddress.getByName("127.0.0.1"), rawReq);
            BridgeHttpFraming.handleSocket(
                sock,
                TailscaleNetworkPolicy.ListenerKind.LOOPBACK,
                () -> true,
                () -> validToken,
                (m, p, q, b, out, ka) -> dispatched.set(true),
                null
            );

            String resp = sock.output.toString(StandardCharsets.UTF_8.name());
            assertFalse("Unauthenticated request must never dispatch for " + path, dispatched.get());
            assertTrue("Expected 401 for " + path + ", got: " + resp, resp.startsWith("HTTP/1.1 401 Unauthorized\r\n"));
        }
    }

    private static final class FakeSocket extends Socket {
        private final InetAddress remoteAddress;
        private final InputStream input;
        final ByteArrayOutputStream output = new ByteArrayOutputStream();

        FakeSocket(InetAddress remoteAddress, byte[] rawInput) {
            this.remoteAddress = remoteAddress;
            this.input = new ByteArrayInputStream(rawInput);
        }

        @Override public InetAddress getInetAddress() { return remoteAddress; }
        @Override public void setTcpNoDelay(boolean on) {}
        @Override public void setSoTimeout(int timeout) {}
        @Override public InputStream getInputStream() { return input; }
        @Override public OutputStream getOutputStream() { return output; }
        @Override public synchronized void close() {}
    }
}
