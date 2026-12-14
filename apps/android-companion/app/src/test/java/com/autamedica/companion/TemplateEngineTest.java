package com.autamedica.companion;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.Assert.*;

/**
 * Pure-Java JUnit4 test suite for issue #1090:
 * - Fail-closed unique selector matching (ambiguity ALWAYS stops)
 * - Study Mode PII redaction (messages, contacts, passwords, editables)
 * - Concurrency guard (own-action window, user touch, window switch, lock, stop, #1086 a11y off)
 * - Generic template engine (irreversible auth gate + explicit coordinate fallback tracking)
 * - WhatsApp forward-to-groups pilot flow (scroll-only, <=5 batches, 0 contacts, 0 duplicates, pre-send validation)
 */
public class TemplateEngineTest {

    @Test
    public void resolverEnforcesUniqueMatchAndStateValidation() {
        TemplateModel.UiNode sendA = node("0.1", "com.whatsapp", "ImageButton", "com.whatsapp:id/send",
            "Enviar", "Enviar", true, true, false, false, false, false, "", false);
        TemplateModel.UiNode sendB = node("0.2", "com.whatsapp", "ImageButton", "com.whatsapp:id/send",
            "Enviar", "Enviar", true, true, false, false, false, false, "", false);

        TemplateModel.Selector sel = TemplateModel.Selector.builder()
            .viewId("com.whatsapp:id/send")
            .requireVisible(Boolean.TRUE)
            .requireEnabled(Boolean.TRUE)
            .build();

        // 0 matches -> NOT_FOUND
        ElementSelectorResolver.ResolutionResult none = ElementSelectorResolver.resolveUnique(
            Collections.emptyList(), sel);
        assertEquals(TemplateModel.ResolutionStatus.NOT_FOUND, none.status);
        assertNull(none.node);

        // 2 matches -> AMBIGUOUS (never pick first!)
        ElementSelectorResolver.ResolutionResult amb = ElementSelectorResolver.resolveUnique(
            Arrays.asList(sendA, sendB), sel);
        assertEquals(TemplateModel.ResolutionStatus.AMBIGUOUS, amb.status);
        assertEquals(2, amb.matchCount);
        assertNull(amb.node);

        // 1 match failing enabled predicate -> VALIDATION_FAILED
        TemplateModel.UiNode disabledSend = node("0.1", "com.whatsapp", "ImageButton", "com.whatsapp:id/send",
            "Enviar", "Enviar", true, false, false, false, false, false, "", false);
        ElementSelectorResolver.ResolutionResult invalid = ElementSelectorResolver.resolveUnique(
            Collections.singletonList(disabledSend), sel);
        assertEquals(TemplateModel.ResolutionStatus.VALIDATION_FAILED, invalid.status);

        // 1 exact valid match -> OK
        ElementSelectorResolver.ResolutionResult ok = ElementSelectorResolver.resolveUnique(
            Collections.singletonList(sendA), sel);
        assertTrue(ok.isOk());
        assertEquals("0.1", ok.node.path);
    }

    @Test
    public void studyModeRedactsMessagesNotificationsPasswordsAndEditables() {
        List<TemplateModel.UiNode> nodes = Arrays.asList(
            node("0.1", "com.whatsapp", "TextView", "com.whatsapp:id/contactpicker_row_name",
                "Maria Silva", "Conversa secreta", true, true, false, false, false, false, "3 participantes", true),
            node("0.2", "com.autamedica.android", "EditText", "com.autamedica.android:id/password_input",
                "S3cretPass!", "", true, true, true, false, false, true, "", false),
            node("0.3", "com.autamedica.android", "Button", "com.autamedica.android:id/btn_ok",
                "OK", "Confirmar", true, true, false, false, false, false, "", false)
        );

        ElementSelectorResolver.StudyCapture waCapture =
            ElementSelectorResolver.captureStudyTree("com.whatsapp", "ContactPicker", nodes);
        String waJson = waCapture.toJson();
        assertTrue(waJson.contains("\"piiRedacted\":true"));
        assertFalse("Messaging app contact name must never leak", waJson.contains("Maria Silva"));
        assertFalse("Messaging app description must never leak", waJson.contains("Conversa secreta"));
        assertFalse("Password must never leak", waJson.contains("S3cretPass!"));
        assertTrue("Structural viewId must be preserved", waJson.contains("com.whatsapp:id/contactpicker_row_name"));

        ElementSelectorResolver.StudyCapture appCapture =
            ElementSelectorResolver.captureStudyTree("com.autamedica.android", "LoginActivity",
                Arrays.asList(nodes.get(1), nodes.get(2)));
        String appJson = appCapture.toJson();
        assertFalse(appJson.contains("S3cretPass!"));
        assertTrue("Short non-sensitive button label stays readable", appJson.contains("\"text\":\"OK\""));
    }

    @Test
    public void concurrencyGuardPausesOnUserTouchWindowSwitchLockStopAndRestrictedA11y() {
        FlowConcurrencyGuard guard = new FlowConcurrencyGuard();
        guard.startMonitoring("com.whatsapp");

        // Own action window ignores self-generated click.
        guard.beginOwnAction(1_000L, 500L);
        guard.onExternalAccessibilityEvent(FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
            "com.whatsapp", "ListView", 1_100L);
        assertEquals(FlowConcurrencyGuard.CheckResult.OK,
            guard.checkPreStep(0, true, true, false));

        // Companion overlay and IME packages are ignored.
        guard.onExternalAccessibilityEvent(FlowConcurrencyGuard.EVENT_TYPE_WINDOW_STATE_CHANGED,
            "com.autamedica.companion.debug", "Button", 2_000L);
        guard.onExternalAccessibilityEvent(FlowConcurrencyGuard.EVENT_TYPE_WINDOW_STATE_CHANGED,
            "com.google.android.inputmethod.latin", "SoftInput", 2_000L);
        assertEquals(FlowConcurrencyGuard.CheckResult.OK,
            guard.checkPreStep(1, true, true, false));

        // #1086 compatibility: disabled accessibility stops cleanly.
        assertEquals(FlowConcurrencyGuard.CheckResult.ACCESSIBILITY_UNAVAILABLE,
            guard.checkPreStep(2, false, true, false));

        // Locked or off screen stops cleanly.
        assertEquals(FlowConcurrencyGuard.CheckResult.SCREEN_LOCKED_OR_OFF,
            guard.checkPreStep(3, true, true, true));

        // External click outside own-action window pauses immediately.
        guard.onExternalAccessibilityEvent(FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
            "com.whatsapp", "LinearLayout", 3_000L);
        assertEquals(FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION,
            guard.checkPreStep(4, true, true, false));
        assertEquals("user_interaction_detected", guard.getPauseReason());

        // Unexpected window switch pauses on a fresh run.
        guard.startMonitoring("com.whatsapp");
        guard.onExternalAccessibilityEvent(FlowConcurrencyGuard.EVENT_TYPE_WINDOW_STATE_CHANGED,
            "com.android.chrome", "MainActivity", 4_000L);
        assertEquals(FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION,
            guard.checkPreStep(1, true, true, false));
        assertTrue(guard.getPauseReason().startsWith("unexpected_window_switch:com.android.chrome"));

        // Stop button / remote bridge stops immediately.
        guard.startMonitoring("com.whatsapp");
        guard.requestStop("overlay_stop_button");
        assertEquals(FlowConcurrencyGuard.CheckResult.STOPPED_BY_USER_OR_BRIDGE,
            guard.checkPreStep(0, true, true, false));
    }

    @Test
    public void genericTemplateEngineBlocksIrreversibleWithoutAuthAndRecordsCoordinateFallback() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        List<TemplateModel.UiNode> screen = Collections.singletonList(
            node("0.1", "com.example.app", "Button", "com.example.app:id/next",
                "Siguiente", "", true, true, false, false, false, false, "", false)
        );
        FakeGenericDriver driver = new FakeGenericDriver(screen);

        TemplateModel.TemplateDefinition irreversibleDef = new TemplateModel.TemplateDefinition(
            "demo_irreversible", "1.0.0", "com.example.app", "Irreversible gate test",
            Arrays.asList(
                new TemplateModel.TemplateStep(
                    "step_next", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/next").build(),
                    "", 1_000L, false, null, null
                ),
                new TemplateModel.TemplateStep(
                    "step_send", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/send").build(),
                    "", 1_000L, true, null, null
                )
            )
        );

        TemplateExecutionEngine.RunSnapshot awaiting =
            engine.runTemplate("r1", irreversibleDef, driver, new FlowConcurrencyGuard(), false);
        assertEquals("awaiting_authorization", awaiting.state);
        assertEquals(1, awaiting.currentStep);
        assertEquals(1, driver.clicks);

        // Explicit coordinate fallback is recorded transparently.
        TemplateModel.TemplateDefinition fallbackDef = new TemplateModel.TemplateDefinition(
            "demo_fallback", "1.0.0", "com.example.app", "Explicit fallback test",
            Collections.singletonList(
                new TemplateModel.TemplateStep(
                    "step_missing_with_fallback", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/nonexistent").build(),
                    "", 500L, false, 120f, 340f
                )
            )
        );
        TemplateExecutionEngine.RunSnapshot fallbackRun =
            engine.runTemplate("r2", fallbackDef, driver, new FlowConcurrencyGuard(), true);
        assertEquals("completed", fallbackRun.state);
        assertTrue(fallbackRun.usedCoordinateFallback);
        assertEquals(1, driver.coordinateTaps);
    }

    @Test
    public void whatsappForwardFlowSendsInBatchesOfFiveZeroContactsZeroDuplicatesAndValidatesPreSend() {
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo Familia", "Você, Ana, João", true, true),
            new FakePickerItem("Grupo Trabalho", "8 participantes", true, true),
            new FakePickerItem("SOLAR", "Disponível", true, false), // Individual contact lookalike!
            new FakePickerItem("Grupo Medicos AR", "12 participantes", true, true),
            new FakePickerItem("Grupo Antigo", "Você não é mais participante", true, true),
            new FakePickerItem("Grupo Solar Equipe", "5 participantes", true, true),
            new FakePickerItem("Grupo Avisos", "Somente admins podem enviar mensagens", true, true),
            new FakePickerItem("Grupo Futebol", "15 participantes", true, true),
            new FakePickerItem("Grupo Excluido", "6 participantes", true, true),
            new FakePickerItem("Grupo Condominio", "20 participantes", true, true),
            new FakePickerItem("Grupo Duplicado", "4 participantes", true, true),
            new FakePickerItem("Grupo Duplicado", "4 participantes", true, true), // Ambiguous duplicate!
            new FakePickerItem("Grupo Viagem", "7 participantes", true, true)
        );

        FlowDeduplicationStore dedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver driver = new FakeWhatsAppDriver(items);
        FlowConcurrencyGuard guard = new FlowConcurrencyGuard();

        // 1. Dry/unauthorized run stops cleanly before Send with 0 sends.
        WhatsAppForwardFlow.ForwardRequest unauthReq = new WhatsAppForwardFlow.ForwardRequest(
            "run-unauth", "promo-img-1", "Mis Mensajes", "img-1", "hash-abc",
            Collections.emptyList(), true, Collections.singletonList("Grupo Excluido"),
            5, false, 15
        );
        WhatsAppForwardFlow.ForwardReport unauthReport = WhatsAppForwardFlow.execute(unauthReq, driver, dedup, guard);
        assertEquals("awaiting_authorization", unauthReport.status);
        assertEquals(0, unauthReport.sentVerified.size());
        assertEquals(0, driver.sends);
        assertEquals(0, dedup.countAll());
        assertEquals(0, driver.typedTextCalls); // ZERO search typing!

        // 2. Authorized run executes 2 batches (5 + 2 = 7 verified), skipping contact/excluded/admin/left/ambiguous.
        driver.resetSelectionAndCounts();
        guard = new FlowConcurrencyGuard();
        WhatsAppForwardFlow.ForwardRequest authReq = new WhatsAppForwardFlow.ForwardRequest(
            "run-1", "promo-img-1", "Mis Mensajes", "img-1", "hash-abc",
            Collections.emptyList(), true, Collections.singletonList("Grupo Excluido"),
            5, true, 15
        );
        WhatsAppForwardFlow.ForwardReport report = WhatsAppForwardFlow.execute(authReq, driver, dedup, guard);
        assertEquals("completed", report.status);
        assertEquals(2, report.batchesExecuted);
        assertEquals(7, report.sentVerified.size());
        assertEquals(0, report.pending.size());
        assertFalse(report.sentVerified.contains("SOLAR"));
        assertFalse(report.sentVerified.contains("Grupo Excluido"));
        assertFalse(report.sentVerified.contains("Grupo Antigo"));
        assertFalse(report.sentVerified.contains("Grupo Avisos"));
        assertFalse(report.sentVerified.contains("Grupo Duplicado"));
        assertFalse(report.usedCoordinateFallback);
        assertEquals(0, driver.typedTextCalls);
        assertEquals(2, driver.sends);
        assertEquals(7, dedup.countAll());
        assertTrue(report.toJson().contains("\"totalDiscovered\":12"));

        // 3. Re-running with same flowId + contentHash sends 0 duplicates.
        driver.resetSelectionAndCounts();
        WhatsAppForwardFlow.ForwardReport rerun = WhatsAppForwardFlow.execute(authReq, driver, dedup, new FlowConcurrencyGuard());
        assertEquals("no_pending_groups", rerun.status);
        assertEquals(0, rerun.sentVerified.size());
        assertEquals(0, driver.sends);

        // 4. Pre-send validation gate blocks Send if an unexpected/contact chip is selected.
        FlowDeduplicationStore freshDedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver corruptDriver = new FakeWhatsAppDriver(items);
        corruptDriver.injectRogueSelectedChip = "SOLAR";
        WhatsAppForwardFlow.ForwardReport blocked = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-corrupt", "promo-img-2", "Mis Mensajes", "img-2", "hash-def",
                Collections.emptyList(), true, Collections.singletonList("Grupo Excluido"),
                5, true, 15
            ),
            corruptDriver, freshDedup, new FlowConcurrencyGuard()
        );
        assertEquals("validation_failed", blocked.status);
        assertEquals(0, corruptDriver.sends);
        assertEquals(0, freshDedup.countAll());

        // 5. User interaction mid-flow pauses cleanly and keeps remaining targets in pending.
        FlowDeduplicationStore pauseDedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver pauseDriver = new FakeWhatsAppDriver(items);
        FlowConcurrencyGuard pauseGuard = new FlowConcurrencyGuard();
        pauseGuard.startMonitoring("com.whatsapp");
        pauseDriver.onClickHook = clickCount -> {
            if (clickCount == 2) {
                pauseGuard.onExternalAccessibilityEvent(
                    FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
                    "com.whatsapp", "ListView", pauseDriver.nowMs() + 10_000L
                );
            }
        };
        WhatsAppForwardFlow.ForwardReport paused = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-pause", "promo-img-3", "Mis Mensajes", "img-3", "hash-ghi",
                Collections.emptyList(), true, Collections.singletonList("Grupo Excluido"),
                5, true, 15
            ),
            pauseDriver, pauseDedup, pauseGuard
        );
        assertEquals("paused_user_interaction", paused.status);
        assertEquals(0, pauseDriver.sends);
        assertEquals(7, paused.pending.size());
    }

    @Test
    public void dedupStoreNormalizesKeysHashesContentAndClearsCleanly() {
        FlowDeduplicationStore store = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        String hash = FlowDeduplicationStore.sha256Hex("img-1");
        assertEquals(64, hash.length());
        store.recordSent("wa_fwd", "  Grupo   Familia  ", hash, 1000L, "r1");
        assertTrue(store.hasSent("wa_fwd", "grupo familia", hash));
        assertFalse(store.hasSent("wa_fwd", "grupo familia", FlowDeduplicationStore.sha256Hex("img-2")));
        assertEquals(1, store.countAll());
        assertEquals(1, store.clearByFlow("wa_fwd"));
        assertEquals(0, store.countAll());
    }

    private static TemplateModel.UiNode node(
            String path, String pkg, String cls, String viewId, String text, String desc,
            boolean visible, boolean enabled, boolean editable, boolean checked, boolean selected,
            boolean password, String subtitle, boolean hasGroupMarker) {
        return new TemplateModel.UiNode(
            path, pkg, cls, viewId, text, desc, "", "",
            new int[]{10, 20, 400, 120},
            visible, enabled, true, false, editable, false, checked, selected, false,
            password, subtitle, hasGroupMarker
        );
    }

    private static final class FakePickerItem {
        final String title;
        final String subtitle;
        final boolean enabled;
        final boolean hasGroupMarker;
        boolean selected;

        FakePickerItem(String title, String subtitle, boolean enabled, boolean hasGroupMarker) {
            this.title = title;
            this.subtitle = subtitle;
            this.enabled = enabled;
            this.hasGroupMarker = hasGroupMarker;
        }
    }

    private static final class FakeWhatsAppDriver implements WhatsAppForwardFlow.UiDriver {
        private static final int PAGE_SIZE = 4;
        private final List<FakePickerItem> items;
        private int offset;
        private long clock = 1_000L;
        int sends;
        int clicks;
        int typedTextCalls;
        String injectRogueSelectedChip;
        java.util.function.IntConsumer onClickHook;

        FakeWhatsAppDriver(List<FakePickerItem> items) {
            this.items = new ArrayList<>();
            for (FakePickerItem item : items) {
                this.items.add(new FakePickerItem(item.title, item.subtitle, item.enabled, item.hasGroupMarker));
            }
        }

        void resetSelectionAndCounts() {
            offset = 0;
            sends = 0;
            clicks = 0;
            typedTextCalls = 0;
            injectRogueSelectedChip = null;
            onClickHook = null;
            for (FakePickerItem item : items) item.selected = false;
        }

        @Override public List<TemplateModel.UiNode> captureNodes() {
            List<TemplateModel.UiNode> out = new ArrayList<>();
            Set<String> selectedNames = new LinkedHashSet<>();
            for (FakePickerItem item : items) {
                if (item.selected) selectedNames.add(item.title);
            }
            if (injectRogueSelectedChip != null && !injectRogueSelectedChip.isEmpty()) {
                selectedNames.add(injectRogueSelectedChip);
            }
            int chipIdx = 0;
            for (String chipName : selectedNames) {
                out.add(node("chip." + chipIdx++, "com.whatsapp", "TextView",
                    "com.whatsapp:id/selected_item", chipName, chipName,
                    true, true, false, false, true, false, "", false));
            }
            int end = Math.min(items.size(), offset + PAGE_SIZE);
            for (int i = offset; i < end; i++) {
                FakePickerItem item = items.get(i);
                out.add(node("row." + i, "com.whatsapp", "LinearLayout",
                    "com.whatsapp:id/contactpicker_row", item.title, item.subtitle,
                    true, item.enabled, false, item.selected, item.selected, false,
                    item.subtitle, item.hasGroupMarker));
            }
            if (!selectedNames.isEmpty()) {
                out.add(node("btn.send", "com.whatsapp", "ImageButton",
                    "com.whatsapp:id/send", "Enviar", "Enviar",
                    true, true, false, false, false, false, "", false));
            }
            return out;
        }

        @Override public String getActivePackage() { return "com.whatsapp"; }
        @Override public boolean isAccessibilityConnected() { return true; }
        @Override public boolean isScreenInteractive() { return true; }
        @Override public boolean isDeviceLocked() { return false; }

        @Override public boolean clickNode(TemplateModel.UiNode node) {
            if ("btn.send".equals(node.path)) {
                sends++;
                for (FakePickerItem item : items) item.selected = false;
                offset = 0;
                return true;
            }
            if (node.path.startsWith("row.")) {
                int idx = Integer.parseInt(node.path.substring(4));
                items.get(idx).selected = true;
                clicks++;
                if (onClickHook != null) onClickHook.accept(clicks);
                return true;
            }
            return false;
        }

        @Override public boolean longClickNode(TemplateModel.UiNode node) { return false; }
        @Override public boolean setText(TemplateModel.UiNode node, String value) { typedTextCalls++; return false; }

        @Override public boolean scrollForward() {
            if (offset + PAGE_SIZE >= items.size()) return false;
            offset = Math.min(items.size() - PAGE_SIZE, offset + PAGE_SIZE);
            return true;
        }

        @Override public boolean scrollBackward() {
            if (offset <= 0) return false;
            offset = Math.max(0, offset - PAGE_SIZE);
            return true;
        }

        @Override public boolean tapCoordinate(float x, float y) { return false; }
        @Override public long nowMs() { return clock; }
        @Override public void sleepMs(long millis) { clock += Math.max(0L, millis); }
    }

    private static final class FakeGenericDriver implements WhatsAppForwardFlow.UiDriver {
        private final List<TemplateModel.UiNode> nodes;
        private long clock = 1_000L;
        int clicks;
        int coordinateTaps;

        FakeGenericDriver(List<TemplateModel.UiNode> nodes) {
            this.nodes = nodes;
        }

        @Override public List<TemplateModel.UiNode> captureNodes() { return nodes; }
        @Override public String getActivePackage() { return "com.example.app"; }
        @Override public boolean isAccessibilityConnected() { return true; }
        @Override public boolean isScreenInteractive() { return true; }
        @Override public boolean isDeviceLocked() { return false; }
        @Override public boolean clickNode(TemplateModel.UiNode node) { clicks++; return true; }
        @Override public boolean longClickNode(TemplateModel.UiNode node) { return false; }
        @Override public boolean setText(TemplateModel.UiNode node, String value) { return false; }
        @Override public boolean scrollForward() { return false; }
        @Override public boolean scrollBackward() { return false; }
        @Override public boolean tapCoordinate(float x, float y) { coordinateTaps++; return true; }
        @Override public long nowMs() { return clock; }
        @Override public void sleepMs(long millis) { clock += Math.max(0L, millis); }
    }
}
