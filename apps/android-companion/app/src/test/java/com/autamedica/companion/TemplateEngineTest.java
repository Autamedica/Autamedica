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
            ElementSelectorResolver.captureStudyTree("com.autamedica.android", "PatientActivity",
                Arrays.asList(
                    nodes.get(1),
                    node("0.3", "com.autamedica.android", "TextView", "com.autamedica.android:id/row_label",
                        "Juan Perez", "Etiqueta", true, true, false, false, false, false, "", false)
                ));
        String appJson = appCapture.toJson();
        assertFalse(appJson.contains("S3cretPass!"));
        assertFalse("Short patient label in non-messaging app must also be redacted", appJson.contains("Juan Perez"));
        assertTrue(appJson.contains("[redacted:len=10]"));
        assertTrue(appJson.contains("com.autamedica.android:id/row_label"));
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
    public void genericTemplateEngineRejectsEmptyExpectedPackageAndWrongForegroundApp() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        List<TemplateModel.UiNode> screen = Collections.singletonList(
            node("0.1", "com.example.app", "Button", "com.example.app:id/next",
                "Siguiente", "", true, true, false, false, false, false, "", false)
        );
        FakeGenericDriver driver = new FakeGenericDriver(screen);

        TemplateModel.TemplateDefinition missingPkgDef = new TemplateModel.TemplateDefinition(
            "no_pkg", "1.0.0", "", "Missing package",
            Collections.singletonList(
                new TemplateModel.TemplateStep(
                    "s1", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/next").build(),
                    "", 500L, false, null, null
                )
            )
        );
        TemplateExecutionEngine.RunSnapshot missingPkgRun =
            engine.runTemplate("r-nopkg", missingPkgDef, driver, new FlowConcurrencyGuard(), true);
        assertEquals("expected_package_required", missingPkgRun.state);
        assertEquals(0, driver.clicks);

        driver.activePackage = "com.android.settings";
        TemplateModel.TemplateDefinition validPkgDef = new TemplateModel.TemplateDefinition(
            "wrong_fg", "1.0.0", "com.example.app", "Wrong foreground app",
            Collections.singletonList(
                new TemplateModel.TemplateStep(
                    "s1", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/next").build(),
                    "", 500L, false, null, null
                )
            )
        );
        TemplateExecutionEngine.RunSnapshot mismatchRun =
            engine.runTemplate("r-mismatch", validPkgDef, driver, new FlowConcurrencyGuard(), true);
        assertEquals("package_mismatch", mismatchRun.state);
        assertTrue(mismatchRun.pausedReason.contains("com.android.settings"));
        assertEquals(0, driver.clicks);
    }

    @Test
    public void whatsappForwardFlowRejectsWrongForegroundAppAndUnconfirmedSendDoesNotWriteDedup() {
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo Familia", "Você, Ana, João", true, true),
            new FakePickerItem("Grupo Trabalho", "8 participantes", true, true)
        );
        FlowDeduplicationStore dedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver wrongAppDriver = new FakeWhatsAppDriver(items);
        wrongAppDriver.activePackage = "com.android.chrome";
        WhatsAppForwardFlow.ForwardReport mismatch = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-wrong-app", "promo-x", "Mis Mensajes", "img-x", "hash-x",
                Collections.emptyList(), true, Collections.emptyList(), 5, true, 10
            ),
            wrongAppDriver, dedup, new FlowConcurrencyGuard()
        );
        assertEquals("package_mismatch", mismatch.status);
        assertEquals(0, wrongAppDriver.clicks);
        assertEquals(0, wrongAppDriver.sends);
        assertEquals(0, dedup.countAll());

        // Stuck Send (picker stays open with Send + chips visible) must NOT record dedup!
        FakeWhatsAppDriver stuckDriver = new FakeWhatsAppDriver(items);
        stuckDriver.simulateSendStuck = true;
        WhatsAppForwardFlow.ForwardReport unconfirmed = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-stuck", "promo-y", "Mis Mensajes", "img-y", "hash-y",
                Collections.emptyList(), true, Collections.emptyList(), 5, true, 10
            ),
            stuckDriver, dedup, new FlowConcurrencyGuard()
        );
        assertEquals("send_unconfirmed", unconfirmed.status);
        assertEquals(1, stuckDriver.sends);
        assertEquals(0, unconfirmed.sentVerified.size());
        assertEquals(2, unconfirmed.pending.size());
        assertEquals(0, dedup.countAll());
    }

    @Test
    public void whatsappForwardFlowRejectsEmptyTargetListWhenSendToAllIsFalse() {
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo Familia", "Você, Ana, João", true, true),
            new FakePickerItem("Grupo Trabalho", "8 participantes", true, true)
        );
        FlowDeduplicationStore dedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver driver = new FakeWhatsAppDriver(items);
        WhatsAppForwardFlow.ForwardReport report = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-empty-targets", "promo-z", "Mis Mensajes", "img-z", "hash-z",
                Collections.emptyList(), false, Collections.emptyList(), 5, true, 10
            ),
            driver, dedup, new FlowConcurrencyGuard()
        );
        assertEquals("target_groups_required", report.status);
        assertEquals("send_to_all_false_with_empty_targets", report.pausedReason);
        assertEquals(0, driver.clicks);
        assertEquals(0, driver.sends);
        assertEquals(0, dedup.countAll());
    }

    @Test
    public void genericRunReportRedactsMatchedTextFromJson() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        List<TemplateModel.UiNode> screen = Collections.singletonList(
            node("0.1", "com.example.app", "TextView", "com.example.app:id/label",
                "Paciente Juan Perez", "", true, true, false, false, false, false, "", false)
        );
        FakeGenericDriver driver = new FakeGenericDriver(screen);
        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            "redact_check", "1.0.0", "com.example.app", "Redaction check",
            Collections.singletonList(
                new TemplateModel.TemplateStep(
                    "assert_label", TemplateModel.StepAction.ASSERT_STATE,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/label").build(),
                    "", 500L, false, null, null
                )
            )
        );
        TemplateExecutionEngine.RunSnapshot snap =
            engine.runTemplate("r-redact", def, driver, new FlowConcurrencyGuard(), false);
        String json = snap.toJson();
        assertEquals("completed", snap.state);
        assertFalse("Run report must NEVER expose raw matchedText", json.contains("Juan Perez"));
        assertTrue(json.contains("[redacted:len=19]"));
    }

    @Test
    public void whatsappForwardFlowMarksCrossPageDuplicateNamesAsAmbiguous() {
        // PAGE_SIZE = 4: place "Grupo Repetido" at index 0 (page 1) and index 8 (page 3, non-overlapping).
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo Repetido", "5 participantes", true, true),
            new FakePickerItem("Grupo Alfa", "3 participantes", true, true),
            new FakePickerItem("Grupo Beta", "4 participantes", true, true),
            new FakePickerItem("Grupo Gamma", "6 participantes", true, true),
            new FakePickerItem("Grupo Delta", "7 participantes", true, true),
            new FakePickerItem("Grupo Epsilon", "8 participantes", true, true),
            new FakePickerItem("Grupo Zeta", "9 participantes", true, true),
            new FakePickerItem("Grupo Eta", "10 participantes", true, true),
            new FakePickerItem("Grupo Repetido", "5 participantes", true, true)
        );
        FlowDeduplicationStore dedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver driver = new FakeWhatsAppDriver(items);
        WhatsAppForwardFlow.ForwardReport report = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-cross-dup", "promo-dup", "Mis Mensajes", "img-dup", "hash-dup",
                Collections.emptyList(), true, Collections.emptyList(), 5, true, 15
            ),
            driver, dedup, new FlowConcurrencyGuard()
        );
        assertFalse("Cross-page duplicate must NEVER be selected",
            report.sentVerified.contains("Grupo Repetido"));
        assertTrue(report.toJson().contains("\"ambiguous_row\""));
    }

    @Test
    public void whatsappForwardFlowSurfacesTruncatedScanWhenMaxScrollsReached() {
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo 1", "5 participantes", true, true),
            new FakePickerItem("Grupo 2", "5 participantes", true, true),
            new FakePickerItem("Grupo 3", "5 participantes", true, true),
            new FakePickerItem("Grupo 4", "5 participantes", true, true),
            new FakePickerItem("Grupo 5", "5 participantes", true, true),
            new FakePickerItem("Grupo 6", "5 participantes", true, true),
            new FakePickerItem("Grupo 7", "5 participantes", true, true),
            new FakePickerItem("Grupo 8", "5 participantes", true, true),
            new FakePickerItem("Grupo 9", "5 participantes", true, true),
            new FakePickerItem("Grupo 10", "5 participantes", true, true)
        );
        FlowDeduplicationStore dedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver driver = new FakeWhatsAppDriver(items);
        // maxScrolls=1 discovers only pages 1-2 (<=8 rows) before stopping at the bound.
        WhatsAppForwardFlow.ForwardReport report = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-trunc", "promo-trunc", "Mis Mensajes", "img-trunc", "hash-trunc",
                Collections.emptyList(), true, Collections.emptyList(), 5, true, 1
            ),
            driver, dedup, new FlowConcurrencyGuard()
        );
        assertTrue(report.enumerationTruncated);
        assertEquals("max_scrolls_reached", report.pausedReason);
        assertTrue(report.toJson().contains("\"enumerationTruncated\":true"));
        assertNotEquals("Truncated scan must NEVER report completed", "completed", report.status);
    }

    @Test
    public void whatsappForwardFlowRejectsMissingContentIdentity() {
        List<FakePickerItem> items = Collections.singletonList(
            new FakePickerItem("Grupo Familia", "5 participantes", true, true)
        );
        FlowDeduplicationStore dedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FakeWhatsAppDriver driver = new FakeWhatsAppDriver(items);
        WhatsAppForwardFlow.ForwardReport report = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-no-content", "promo-empty", "", "", "",
                Collections.emptyList(), true, Collections.emptyList(), 5, true, 10
            ),
            driver, dedup, new FlowConcurrencyGuard()
        );
        assertEquals("content_identity_required", report.status);
        assertEquals(0, driver.clicks);
        assertEquals(0, driver.sends);
        assertEquals(0, dedup.countAll());
    }

    @Test
    public void genericTemplateEngineWaitWindowChangeDetectsInAppDialogOrActivityTransition() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        List<TemplateModel.UiNode> screen = Collections.singletonList(
            node("0.1", "com.example.app", "Button", "com.example.app:id/open",
                "Abrir", "", true, true, false, false, false, false, "", false)
        );
        FakeGenericDriver driver = new FakeGenericDriver(screen);
        driver.windowSignatureSequence = Arrays.asList(
            "com.example.app#10#MainActivity",
            "com.example.app#10#MainActivity",
            "com.example.app#11#ConfirmDialog"
        );
        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            "wait_dialog", "1.0.0", "com.example.app", "In-app window change",
            Collections.singletonList(
                new TemplateModel.TemplateStep(
                    "wait_confirm", TemplateModel.StepAction.WAIT_WINDOW_CHANGE,
                    null, "", 500L, false, null, null
                )
            )
        );
        TemplateExecutionEngine.RunSnapshot snap =
            engine.runTemplate("r-win", def, driver, new FlowConcurrencyGuard(), false);
        assertEquals("completed", snap.state);
        assertTrue(snap.toJson().contains("\"window_changed\""));

        // Synchronous dialog transition triggered by preceding CLICK must also be detected.
        FakeGenericDriver syncDriver = new FakeGenericDriver(screen);
        syncDriver.currentWindowSignature = "com.example.app#20#MainActivity";
        syncDriver.windowSignatureOnClick = "com.example.app#21#ConfirmDialog";
        TemplateModel.TemplateDefinition clickThenWait = new TemplateModel.TemplateDefinition(
            "click_then_wait_dialog", "1.0.0", "com.example.app", "Click opens dialog synchronously",
            Arrays.asList(
                new TemplateModel.TemplateStep(
                    "open_dialog", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.example.app:id/open").build(),
                    "", 500L, false, null, null
                ),
                new TemplateModel.TemplateStep(
                    "wait_confirm", TemplateModel.StepAction.WAIT_WINDOW_CHANGE,
                    null, "", 500L, false, null, null
                )
            )
        );
        TemplateExecutionEngine.RunSnapshot syncSnap =
            engine.runTemplate("r-win-sync", clickThenWait, syncDriver, new FlowConcurrencyGuard(), false);
        assertEquals("completed", syncSnap.state);
        assertEquals(1, syncDriver.clicks);
        assertTrue(syncSnap.toJson().contains("\"window_changed\""));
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

        // 2. Authorized run executes 1 verified batch (<=5) per picker invocation.
        driver.resetSelectionAndCounts();
        guard = new FlowConcurrencyGuard();
        WhatsAppForwardFlow.ForwardRequest authReq = new WhatsAppForwardFlow.ForwardRequest(
            "run-1", "promo-img-1", "Mis Mensajes", "img-1", "hash-abc",
            Collections.emptyList(), true, Collections.singletonList("Grupo Excluido"),
            5, true, 15
        );
        WhatsAppForwardFlow.ForwardReport batch1 = WhatsAppForwardFlow.execute(authReq, driver, dedup, guard);
        assertEquals("batch_completed", batch1.status);
        assertEquals(1, batch1.batchesExecuted);
        assertEquals(5, batch1.sentVerified.size());
        assertEquals(2, batch1.pending.size());
        assertFalse(driver.pickerOpen);
        assertFalse(batch1.sentVerified.contains("SOLAR"));
        assertFalse(batch1.sentVerified.contains("Grupo Excluido"));
        assertFalse(batch1.sentVerified.contains("Grupo Antigo"));
        assertFalse(batch1.sentVerified.contains("Grupo Avisos"));
        assertFalse(batch1.sentVerified.contains("Grupo Duplicado"));
        assertFalse(batch1.usedCoordinateFallback);
        assertEquals(0, driver.typedTextCalls);
        assertEquals(1, driver.sends);
        assertEquals(5, dedup.countAll());
        assertTrue(batch1.toJson().contains("\"totalDiscovered\":12"));

        // Reopen forward picker for batch 2 (remaining 2 groups).
        driver.reopenForwardPicker();
        WhatsAppForwardFlow.ForwardReport batch2 = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-2", "promo-img-1", "Mis Mensajes", "img-1", "hash-abc",
                Collections.emptyList(), true, Collections.singletonList("Grupo Excluido"),
                5, true, 15
            ),
            driver, dedup, new FlowConcurrencyGuard()
        );
        assertEquals("completed", batch2.status);
        assertEquals(1, batch2.batchesExecuted);
        assertEquals(2, batch2.sentVerified.size());
        assertEquals(0, batch2.pending.size());
        assertEquals(2, driver.sends);
        assertEquals(7, dedup.countAll());

        // 3. Re-running with same flowId + contentHash sends 0 duplicates.
        driver.reopenForwardPicker();
        int sendsBeforeRerun = driver.sends;
        WhatsAppForwardFlow.ForwardReport rerun = WhatsAppForwardFlow.execute(authReq, driver, dedup, new FlowConcurrencyGuard());
        assertEquals("no_pending_groups", rerun.status);
        assertEquals(0, rerun.sentVerified.size());
        assertEquals(sendsBeforeRerun, driver.sends);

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
        assertTrue(store.recordSent("wa_fwd", "  Grupo   Familia  ", hash, 1000L, "r1"));
        assertTrue(store.recordSent("other_flow", "Grupo Trabajo", hash, 1001L, "r2"));
        assertTrue(store.hasSent("wa_fwd", "grupo familia", hash));
        assertFalse(store.hasSent("wa_fwd", "grupo familia", FlowDeduplicationStore.sha256Hex("img-2")));
        assertEquals(2, store.countAll());

        try {
            store.clearScoped("", false);
            fail("Expected IllegalArgumentException for empty flow_id with all=false");
        } catch (IllegalArgumentException expected) {
            assertEquals("flow_id_or_all_required", expected.getMessage());
        }
        try {
            store.clearScoped("   ", false);
            fail("Expected IllegalArgumentException for blank flow_id with all=false");
        } catch (IllegalArgumentException expected) {
            assertEquals("flow_id_or_all_required", expected.getMessage());
        }
        assertEquals(2, store.countAll());

        assertEquals(1, store.clearScoped("wa_fwd", false));
        assertEquals(1, store.countAll());
        assertTrue(store.hasSent("other_flow", "grupo trabajo", hash));

        assertEquals(1, store.clearScoped("", true));
        assertEquals(0, store.countAll());
    }

    @Test
    public void whatsAppForwardDoesNotMarkSentVerifiedWhenDedupPersistFails() {
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo A", "2 participantes", true, true),
            new FakePickerItem("Grupo B", "3 participantes", true, true)
        );
        FakeWhatsAppDriver driver = new FakeWhatsAppDriver(items);
        FlowDeduplicationStore.Backend failingBackend = new FlowDeduplicationStore.Backend() {
            @Override public boolean hasSent(String flowId, String targetKey, String contentHash) {
                return false;
            }

            @Override public boolean recordSent(FlowDeduplicationStore.DeliveryRecord record) {
                return false;
            }

            @Override public List<FlowDeduplicationStore.DeliveryRecord> listByFlow(String flowId, int limit) {
                return Collections.emptyList();
            }

            @Override public int clearByFlow(String flowId) {
                return 0;
            }

            @Override public int clearAll() {
                return 0;
            }

            @Override public int countAll() {
                return 0;
            }
        };
        FlowDeduplicationStore dedup = new FlowDeduplicationStore(failingBackend);
        FlowConcurrencyGuard guard = new FlowConcurrencyGuard();
        guard.startMonitoring(WhatsAppForwardFlow.WHATSAPP_PACKAGE);

        WhatsAppForwardFlow.ForwardReport report = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-dedup-fail", "promo-img-fail", "Mis Mensajes", "img-fail", "hash-fail",
                Collections.emptyList(), true, Collections.emptyList(),
                5, true, 10
            ),
            driver, dedup, guard
        );

        assertEquals("dedup_persist_failed", report.status);
        assertTrue(report.sentVerified.isEmpty());
        assertEquals(2, report.pending.size());
        assertEquals(1, report.batchesExecuted);
        assertEquals(1, driver.sends);
        String json = report.toJson();
        assertTrue(json.contains("\"ok\":false"));
        assertTrue(json.contains("\"pausedReason\":\"dedup_insert_failed_count=2\""));
    }

    @Test
    public void runSnapshotReflectsSuccessOrFailureInTopLevelOkFlag() {
        List<String> okStates = Arrays.asList(
            "idle", "running", "completed", "batch_completed", "no_pending_groups"
        );
        for (String state : okStates) {
            TemplateExecutionEngine.RunSnapshot snap = new TemplateExecutionEngine.RunSnapshot(
                "r1", "tpl", "1.0.0", state, 0, "", false, 100L, 200L, "{}"
            );
            assertTrue("Expected ok=true for state " + state, snap.isOkState());
            assertTrue("Expected ok:true JSON for state " + state,
                snap.toJson().startsWith("{\"ok\":true,"));
        }

        List<String> failedStates = Arrays.asList(
            "not_found", "package_mismatch", "paused_user_interaction",
            "dedup_persist_failed", "already_running"
        );
        for (String state : failedStates) {
            TemplateExecutionEngine.RunSnapshot snap = new TemplateExecutionEngine.RunSnapshot(
                "r2", "tpl", "1.0.0", state, 1, "reason", false, 100L, 200L, "{}"
            );
            assertFalse("Expected ok=false for state " + state, snap.isOkState());
            assertTrue("Expected ok:false JSON for state " + state,
                snap.toJson().startsWith("{\"ok\":false,"));
        }
    }

    @Test
    public void whatsAppForwardReportsTargetsNotFoundWhenRequestedGroupMissing() {
        List<FakePickerItem> items = Arrays.asList(
            new FakePickerItem("Grupo Real", "2 participantes", true, true),
            new FakePickerItem("Grupo Otro", "3 participantes", true, true)
        );
        FakeWhatsAppDriver partialDriver = new FakeWhatsAppDriver(items);
        FlowDeduplicationStore partialDedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FlowConcurrencyGuard partialGuard = new FlowConcurrencyGuard();
        partialGuard.startMonitoring(WhatsAppForwardFlow.WHATSAPP_PACKAGE);

        WhatsAppForwardFlow.ForwardReport partialReport = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-missing-partial", "promo-missing", "Mis Mensajes", "img-m", "hash-m",
                Arrays.asList("Grupo Real", "Grupo Inexistente"), false, Collections.emptyList(),
                5, true, 10
            ),
            partialDriver, partialDedup, partialGuard
        );

        assertEquals("targets_not_found", partialReport.status);
        assertEquals(Collections.singletonList("Grupo Real"), partialReport.sentVerified);
        String partialJson = partialReport.toJson();
        assertTrue(partialJson.contains("\"ok\":false"));
        assertTrue(partialJson.contains("\"target_not_found\""));
        assertTrue(partialJson.contains("\"pausedReason\":\"missing_targets_count=1\""));

        FakeWhatsAppDriver noneDriver = new FakeWhatsAppDriver(items);
        FlowDeduplicationStore noneDedup = new FlowDeduplicationStore(new FlowDeduplicationStore.InMemoryBackend());
        FlowConcurrencyGuard noneGuard = new FlowConcurrencyGuard();
        noneGuard.startMonitoring(WhatsAppForwardFlow.WHATSAPP_PACKAGE);

        WhatsAppForwardFlow.ForwardReport noneReport = WhatsAppForwardFlow.execute(
            new WhatsAppForwardFlow.ForwardRequest(
                "run-missing-all", "promo-missing-all", "Mis Mensajes", "img-ma", "hash-ma",
                Collections.singletonList("No Existe"), false, Collections.emptyList(),
                5, true, 10
            ),
            noneDriver, noneDedup, noneGuard
        );

        assertEquals("targets_not_found", noneReport.status);
        assertTrue(noneReport.sentVerified.isEmpty());
        assertEquals(0, noneDriver.sends);
        assertTrue(noneReport.toJson().contains("\"ok\":false"));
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
        String activePackage = "com.whatsapp";
        boolean pickerOpen = true;
        boolean simulateSendStuck = false;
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
            activePackage = "com.whatsapp";
            pickerOpen = true;
            simulateSendStuck = false;
            injectRogueSelectedChip = null;
            onClickHook = null;
            for (FakePickerItem item : items) item.selected = false;
        }

        void reopenForwardPicker() {
            offset = 0;
            pickerOpen = true;
            for (FakePickerItem item : items) item.selected = false;
        }

        @Override public List<TemplateModel.UiNode> captureNodes() {
            List<TemplateModel.UiNode> out = new ArrayList<>();
            if (!pickerOpen) {
                out.add(node("chat.root", "com.whatsapp", "TextView", "com.whatsapp:id/conversation_title",
                    "Conversa", "", true, true, false, false, false, false, "", false));
                return out;
            }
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

        @Override public String getActivePackage() { return activePackage; }
        @Override public boolean isAccessibilityConnected() { return true; }
        @Override public boolean isScreenInteractive() { return true; }
        @Override public boolean isDeviceLocked() { return false; }

        @Override public boolean clickNode(TemplateModel.UiNode node) {
            if ("btn.send".equals(node.path)) {
                sends++;
                if (!simulateSendStuck) {
                    pickerOpen = false;
                    for (FakePickerItem item : items) item.selected = false;
                    offset = 0;
                }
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
        String activePackage = "com.example.app";
        List<String> windowSignatureSequence;
        String currentWindowSignature;
        String windowSignatureOnClick;
        private int windowPollIndex;
        int clicks;
        int coordinateTaps;

        FakeGenericDriver(List<TemplateModel.UiNode> nodes) {
            this.nodes = nodes;
        }

        @Override public List<TemplateModel.UiNode> captureNodes() { return nodes; }
        @Override public String getActivePackage() { return activePackage; }
        @Override public String getActiveWindowSignature() {
            if (windowSignatureSequence != null && !windowSignatureSequence.isEmpty()) {
                int idx = Math.min(windowPollIndex++, windowSignatureSequence.size() - 1);
                return windowSignatureSequence.get(idx);
            }
            return currentWindowSignature != null ? currentWindowSignature : activePackage;
        }
        @Override public boolean isAccessibilityConnected() { return true; }
        @Override public boolean isScreenInteractive() { return true; }
        @Override public boolean isDeviceLocked() { return false; }
        @Override public boolean clickNode(TemplateModel.UiNode node) {
            clicks++;
            if (windowSignatureOnClick != null) {
                currentWindowSignature = windowSignatureOnClick;
            }
            return true;
        }
        @Override public boolean longClickNode(TemplateModel.UiNode node) { return false; }
        @Override public boolean setText(TemplateModel.UiNode node, String value) { return false; }
        @Override public boolean scrollForward() { return false; }
        @Override public boolean scrollBackward() { return false; }
        @Override public boolean tapCoordinate(float x, float y) { coordinateTaps++; return true; }
        @Override public long nowMs() { return clock; }
        @Override public void sleepMs(long millis) { clock += Math.max(0L, millis); }
    }
}
