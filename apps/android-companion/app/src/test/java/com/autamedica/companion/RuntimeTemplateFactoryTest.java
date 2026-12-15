package com.autamedica.companion;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.Assert.*;

/**
 * Pure-Java JUnit4 test suite for issue #1098:
 * - Study Mode capture with displayId/windowId/capturedAtMs + multi-screen redacted recorder
 * - RuntimeTemplateRegistry CRUD, persistence reload, export/import, builtin immutability
 * - End-to-end runtime whatsapp_delete_groups acceptance (19 non-participant groups,
 *   Guardia/Cátedra/Clases Gratuitas exclusions, 0 individual contacts, active-group skip,
 *   0 duplicates, batch of 5 in < 30s with denominator + step/item timings)
 * - Human touch pause, remote stop, ambiguity fail-closed, missing variable & auth gate
 */
public class RuntimeTemplateFactoryTest {

    private static final class InMemoryRegistryBackend implements RuntimeTemplateRegistry.Backend {
        final Map<String, RuntimeTemplateRegistry.PersistedTemplate> rows = new LinkedHashMap<>();

        @Override public void save(RuntimeTemplateRegistry.PersistedTemplate row) {
            rows.put(row.id, row);
        }

        @Override public boolean delete(String templateId) {
            return rows.remove(templateId) != null;
        }

        @Override public List<RuntimeTemplateRegistry.PersistedTemplate> loadAll() {
            return new ArrayList<>(rows.values());
        }

        @Override public int count() {
            return rows.size();
        }
    }

    private static TemplateModel.UiNode node(
            String path,
            String pkg,
            String cls,
            String viewId,
            String text,
            String desc,
            boolean hasGroupMarker) {
        return new TemplateModel.UiNode(
            path, pkg, cls, viewId, text, desc, "", "",
            new int[]{0, 0, 100, 50},
            true, true, true, true, false, false, false, false, false, false,
            hasGroupMarker ? "grupo" : "",
            hasGroupMarker
        );
    }

    private static TemplateModel.TemplateDefinition buildWhatsAppDeleteTemplate() {
        TemplateModel.Selector itemSel = TemplateModel.Selector.builder()
            .viewId("com.whatsapp:id/conversations_row_contact_name")
            .requireVisible(Boolean.TRUE)
            .build();
        List<TemplateModel.TemplateStep> cleanup = Collections.singletonList(
            new TemplateModel.TemplateStep(
                "back_to_list", TemplateModel.StepAction.BACK, null, "", 2_000L, false, null, null
            )
        );
        TemplateModel.BatchConfig batchConfig = new TemplateModel.BatchConfig(
            itemSel,
            5,
            10,
            true,
            Arrays.asList("Guardia", "Cátedra", "Clases Gratuitas"),
            "whatsapp_delete_groups:non_participant:v1",
            cleanup
        );
        List<TemplateModel.TemplateStep> steps = Arrays.asList(
            new TemplateModel.TemplateStep(
                "open_group_chat",
                TemplateModel.StepAction.CLICK,
                TemplateModel.Selector.builder()
                    .viewId("com.whatsapp:id/conversations_row_contact_name")
                    .textEquals("{{item_text}}")
                    .requireVisible(Boolean.TRUE)
                    .build(),
                "", 3_000L, false, null, null
            ),
            new TemplateModel.TemplateStep(
                "verify_non_participant",
                TemplateModel.StepAction.ASSERT_STATE,
                null,
                Arrays.asList(
                    TemplateModel.Selector.builder().textContains("Ya no eres participante").requireVisible(Boolean.TRUE).build(),
                    TemplateModel.Selector.builder().textContains("Você não participa mais").requireVisible(Boolean.TRUE).build()
                ),
                Collections.emptyList(),
                null,
                TemplateModel.OnFailurePolicy.SKIP_ITEM,
                "", 2_000L, false, null, null
            ),
            new TemplateModel.TemplateStep(
                "back_for_context_delete", TemplateModel.StepAction.BACK, null, "", 2_000L, false, null, null
            ),
            new TemplateModel.TemplateStep(
                "select_group_for_delete",
                TemplateModel.StepAction.LONG_CLICK,
                TemplateModel.Selector.builder()
                    .viewId("com.whatsapp:id/conversations_row_contact_name")
                    .textEquals("{{item_text}}")
                    .requireVisible(Boolean.TRUE)
                    .build(),
                "", 3_000L, false, null, null
            ),
            new TemplateModel.TemplateStep(
                "tap_delete_icon",
                TemplateModel.StepAction.CLICK,
                null,
                Arrays.asList(
                    TemplateModel.Selector.builder().viewId("com.whatsapp:id/menuitem_delete").requireVisible(Boolean.TRUE).build(),
                    TemplateModel.Selector.builder().contentDescContains("Eliminar").requireVisible(Boolean.TRUE).build()
                ),
                Collections.emptyList(),
                null,
                TemplateModel.OnFailurePolicy.PAUSE_RUN,
                "", 3_000L, false, null, null
            ),
            new TemplateModel.TemplateStep(
                "confirm_delete_group",
                TemplateModel.StepAction.CLICK,
                null,
                Arrays.asList(
                    TemplateModel.Selector.builder().textEquals("Eliminar grupo").requireVisible(Boolean.TRUE).build(),
                    TemplateModel.Selector.builder().textEquals("Apagar grupo").requireVisible(Boolean.TRUE).build()
                ),
                Collections.emptyList(),
                TemplateModel.Selector.builder().viewId("com.whatsapp:id/menuitem_delete").requireVisible(Boolean.TRUE).build(),
                TemplateModel.OnFailurePolicy.PAUSE_RUN,
                "", 3_000L, true, null, null
            )
        );
        return new TemplateModel.TemplateDefinition(
            "whatsapp_delete_groups",
            "1.0.0",
            "com.whatsapp",
            "Runtime delete non-participant groups template",
            steps,
            TemplateModel.TemplateDefinition.MODE_BATCH_ITEMS,
            Collections.emptyMap(),
            batchConfig,
            false,
            0L,
            0L,
            "{\"id\":\"whatsapp_delete_groups\",\"version\":\"1.0.0\"}"
        );
    }

    /**
     * Stateful fake WhatsApp UI simulating 19 non-participant groups, 3 excluded groups,
     * 2 active-participant groups, and 3 individual contacts.
     */
    private static final class FakeWhatsAppDeleteDriver implements WhatsAppForwardFlow.UiDriver {
        enum Screen { LIST, CHAT, CONTEXT, CONFIRM }

        final List<TemplateModel.UiNode> rows = new ArrayList<>();
        final Set<String> activeGroups = new LinkedHashSet<>();
        final Set<String> deletedGroups = new LinkedHashSet<>();
        final List<String> touchedNames = new ArrayList<>();
        final AtomicLong clock = new AtomicLong(1_000L);
        Screen screen = Screen.LIST;
        String currentChat = "";
        int scrollCount;
        FlowConcurrencyGuard guardForTouch;
        FlowConcurrencyGuard guardForStop;
        String touchOnChat;
        String stopOnChat;

        FakeWhatsAppDeleteDriver() {
            int idx = 0;
            // 3 individual contacts (must NEVER be touched!)
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Uno", "", false));
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Dos", "", false));
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Tres", "", false));
            // 3 excluded groups (must NEVER be touched!)
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Guardia Clínica", "", true));
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Cátedra Farmacología", "", true));
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Clases Gratuitas 2026", "", true));
            // 2 active participant groups (must be skipped cleanly via precondition + BACK!)
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Uno", "", true));
            activeGroups.add("Activo Uno");
            rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Dos", "", true));
            activeGroups.add("Activo Dos");
            // 19 non-participant groups
            for (int g = 1; g <= 19; g++) {
                rows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Grupo Antiguo " + g, "", true));
            }
        }

        @Override public List<TemplateModel.UiNode> captureNodes() {
            clock.addAndGet(5L);
            if (screen == Screen.LIST) {
                List<TemplateModel.UiNode> visible = new ArrayList<>();
                for (TemplateModel.UiNode row : rows) {
                    if (!deletedGroups.contains(row.text)) visible.add(row);
                }
                return visible;
            }
            if (screen == Screen.CHAT) {
                if (guardForTouch != null && currentChat.equals(touchOnChat)) {
                    // Simulate user touch arriving after the 120ms post-action settling window.
                    guardForTouch.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
                        "com.whatsapp",
                        "MotionEvent",
                        clock.get() + 200L
                    );
                }
                if (guardForStop != null && currentChat.equals(stopOnChat)) {
                    guardForStop.requestStop("remote_bridge");
                }
                if (activeGroups.contains(currentChat)) {
                    return Collections.singletonList(
                        node("1.0", "com.whatsapp", "EditText", "com.whatsapp:id/entry", "Escribir mensaje", "", false)
                    );
                }
                return Collections.singletonList(
                    node("1.0", "com.whatsapp", "TextView", "com.whatsapp:id/read_only_banner", "Ya no eres participante de este grupo", "", false)
                );
            }
            if (screen == Screen.CONTEXT) {
                return Collections.singletonList(
                    node("2.0", "com.whatsapp", "ImageButton", "com.whatsapp:id/menuitem_delete", "", "Eliminar", false)
                );
            }
            return Collections.singletonList(
                node("3.0", "com.whatsapp", "Button", "android:id/button1", "Eliminar grupo", "", false)
            );
        }

        @Override public String getActivePackage() { return "com.whatsapp"; }
        @Override public boolean isAccessibilityConnected() { return true; }
        @Override public boolean isScreenInteractive() { return true; }
        @Override public boolean isDeviceLocked() { return false; }

        @Override public boolean clickNode(TemplateModel.UiNode n) {
            clock.addAndGet(10L);
            if (screen == Screen.LIST) {
                currentChat = n.text;
                touchedNames.add(n.text);
                screen = Screen.CHAT;
                return true;
            }
            if (screen == Screen.CONTEXT && "com.whatsapp:id/menuitem_delete".equals(n.viewId)) {
                screen = Screen.CONFIRM;
                return true;
            }
            if (screen == Screen.CONFIRM && "Eliminar grupo".equals(n.text)) {
                deletedGroups.add(currentChat);
                screen = Screen.LIST;
                return true;
            }
            return false;
        }

        @Override public boolean longClickNode(TemplateModel.UiNode n) {
            clock.addAndGet(10L);
            if (screen == Screen.LIST) {
                currentChat = n.text;
                screen = Screen.CONTEXT;
                return true;
            }
            return false;
        }

        @Override public boolean setText(TemplateModel.UiNode n, String value) { return false; }

        @Override public boolean scrollForward() {
            scrollCount++;
            return false; // All rows already in single virtual window
        }

        @Override public boolean scrollBackward() { return false; }

        @Override public boolean pressBack() {
            clock.addAndGet(5L);
            screen = Screen.LIST;
            return true;
        }

        @Override public boolean tapCoordinate(float x, float y) { return false; }
        @Override public long nowMs() { return clock.get(); }
        @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
    }

    @Test
    public void studyModeCaptureAndSessionRecorderRedactPiiAndIncludeMetadata() {
        List<TemplateModel.UiNode> nodes = Collections.singletonList(
            node("0.1", "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name",
                "Paciente Privado", "Mensaje sensible", true)
        );
        ElementSelectorResolver.StudyCapture capture = ElementSelectorResolver.captureStudyTree(
            "com.whatsapp", "HomeActivity", 0, 42, 123456L, nodes
        );
        String json = capture.toJson();
        assertTrue(json.contains("\"displayId\":0"));
        assertTrue(json.contains("\"windowId\":42"));
        assertTrue(json.contains("\"capturedAtMs\":123456"));
        assertTrue(json.contains("\"piiRedacted\":true"));
        assertTrue(json.contains("\"suggestedSelector\""));
        assertFalse(json.contains("Paciente Privado"));
        assertFalse(json.contains("Mensaje sensible"));

        StudySessionRecorder recorder = new StudySessionRecorder();
        recorder.startSession("wa_delete_audit", "com.whatsapp", 100L);
        String snapJson = recorder.recordSnapshot(0, 42, "com.whatsapp", "HomeActivity", nodes, "list_screen", 110L);
        assertTrue(snapJson.contains("\"screenCount\":1"));
        assertFalse(snapJson.contains("Paciente Privado"));
        String stopped = recorder.stopSessionJson(150L);
        assertTrue(stopped.contains("\"active\":false"));
        assertTrue(stopped.contains("\"screenCount\":1"));
    }

    @Test
    public void registrySupportsCrudPersistenceReloadExportImportAndProtectsBuiltIn() {
        InMemoryRegistryBackend backend = new InMemoryRegistryBackend();
        RuntimeTemplateRegistry registry = new RuntimeTemplateRegistry();
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        for (TemplateModel.TemplateDefinition builtIn : engine.listTemplates()) {
            registry.registerBuiltIn(builtIn);
        }
        registry.attachBackend(backend, raw -> buildWhatsAppDeleteTemplate());

        // Built-in whatsapp_forward_groups cannot be deleted or overwritten
        try {
            registry.delete(WhatsAppForwardFlow.TEMPLATE_ID);
            fail("Expected 403 deleting built-in template");
        } catch (RuntimeTemplateRegistry.RegistryException ex) {
            assertEquals(403, ex.httpStatus);
        }

        TemplateModel.TemplateDefinition waDel = buildWhatsAppDeleteTemplate();
        registry.create(waDel, waDel.rawDefinitionJson, false, 1000L);
        assertEquals(1, backend.count());
        assertEquals(1, registry.runtimeCount());

        // Duplicate create without overwrite -> 409
        try {
            registry.create(waDel, waDel.rawDefinitionJson, false, 1001L);
            fail("Expected 409 on duplicate template id");
        } catch (RuntimeTemplateRegistry.RegistryException ex) {
            assertEquals(409, ex.httpStatus);
        }

        // Update version
        TemplateModel.TemplateDefinition waDelV2 = new TemplateModel.TemplateDefinition(
            waDel.id, "1.0.1", waDel.expectedPackage, "Updated", waDel.steps,
            waDel.executionMode, waDel.defaultVariables, waDel.batchConfig,
            false, 0L, 0L, "{\"id\":\"whatsapp_delete_groups\",\"version\":\"1.0.1\"}"
        );
        registry.update(waDel.id, waDelV2, waDelV2.rawDefinitionJson, 2000L);
        assertEquals("1.0.1", registry.get(waDel.id).version);

        // Export & reload into a fresh registry instance simulating restart without recompile
        String exported = registry.exportJson(waDel.id);
        assertTrue(exported.contains("\"schemaVersion\":1"));
        assertTrue(exported.contains("whatsapp_delete_groups"));

        RuntimeTemplateRegistry reloaded = new RuntimeTemplateRegistry();
        int loadedCount = reloaded.attachBackend(backend, raw -> waDelV2);
        assertEquals(1, loadedCount);
        assertNotNull(reloaded.get("whatsapp_delete_groups"));

        // Delete runtime template
        assertTrue(reloaded.delete(waDel.id));
        assertEquals(0, backend.count());
    }

    @Test
    public void whatsappDeleteGroupsRuntimeTemplateMeetsAllAcceptanceCriteria() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        // Verify whatsapp_delete_groups is NOT hardcoded as a built-in
        assertNull(engine.getBuiltIn("whatsapp_delete_groups"));

        RuntimeTemplateRegistry registry = new RuntimeTemplateRegistry();
        TemplateModel.TemplateDefinition waDel = buildWhatsAppDeleteTemplate();
        registry.create(waDel, waDel.rawDefinitionJson, false, 100L);

        FlowDeduplicationStore dedup = new FlowDeduplicationStore(null);
        FakeWhatsAppDeleteDriver driver = new FakeWhatsAppDeleteDriver();
        FlowConcurrencyGuard guard = new FlowConcurrencyGuard();

        // Batch 1: 5 of 19 non-participant groups deleted cleanly in < 30s
        TemplateExecutionEngine.RunSnapshot batch1 = engine.runBatchTemplate(
            new TemplateBatchExecutor.BatchRequest("run-1", registry.get("whatsapp_delete_groups"),
                Collections.emptyMap(), 5, Collections.emptyList(), true, false),
            driver, dedup, guard
        );
        assertEquals("batch_completed", batch1.state);
        assertEquals(5, driver.deletedGroups.size());
        assertTrue(batch1.reportJson.contains("\"completed\":5"));
        assertTrue(batch1.reportJson.contains("\"remaining\":14"));
        assertTrue(batch1.reportJson.contains("\"individualContactsTouched\":0"));
        assertTrue(batch1.reportJson.contains("\"individualContactsSkipped\":3"));
        assertTrue(batch1.reportJson.contains("\"exclusionsSkipped\":3"));
        assertTrue(batch1.reportJson.contains("\"preconditionSkipped\":2"));
        assertTrue(batch1.reportJson.contains("\"totalMs\":"));
        assertTrue((batch1.finishedAtMs - batch1.startedAtMs) < 30_000L);
        assertFalse(driver.touchedNames.contains("Contacto Uno"));
        assertFalse(driver.touchedNames.contains("Guardia Clínica"));
        assertFalse(driver.touchedNames.contains("Cátedra Farmacología"));
        assertFalse(driver.touchedNames.contains("Clases Gratuitas 2026"));
        assertFalse(driver.deletedGroups.contains("Activo Uno"));
        assertFalse(driver.deletedGroups.contains("Activo Dos"));
        // Zero PII in report JSON
        assertFalse(batch1.reportJson.contains("Grupo Antiguo 1"));

        // Re-run advances cleanly with 0 duplicates (remaining 14 -> 9)
        TemplateExecutionEngine.RunSnapshot batch2 = engine.runBatchTemplate(
            new TemplateBatchExecutor.BatchRequest("run-2", registry.get("whatsapp_delete_groups"),
                Collections.emptyMap(), 5, Collections.emptyList(), true, false),
            driver, dedup, new FlowConcurrencyGuard()
        );
        assertEquals("batch_completed", batch2.state);
        assertEquals(10, driver.deletedGroups.size());
        assertTrue(batch2.reportJson.contains("\"completed\":5"));
        assertTrue(batch2.reportJson.contains("\"remaining\":9"));
    }

    @Test
    public void pausesOnHumanTouchAndStopsRemotelyAndEnforcesAuthAndAmbiguity() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        TemplateModel.TemplateDefinition waDel = buildWhatsAppDeleteTemplate();

        // 1. Human touch pauses immediately
        FakeWhatsAppDeleteDriver touchDriver = new FakeWhatsAppDeleteDriver();
        FlowConcurrencyGuard touchGuard = new FlowConcurrencyGuard();
        touchDriver.guardForTouch = touchGuard;
        touchDriver.touchOnChat = "Grupo Antiguo 1";
        TemplateExecutionEngine.RunSnapshot paused = engine.runBatchTemplate(
            new TemplateBatchExecutor.BatchRequest("run-touch", waDel, Collections.emptyMap(),
                5, Collections.emptyList(), true, false),
            touchDriver, new FlowDeduplicationStore(null), touchGuard
        );
        assertEquals("paused_user_interaction", paused.state);
        assertEquals(0, touchDriver.deletedGroups.size());

        // 2. Irreversible step without authorization pauses cleanly
        FakeWhatsAppDeleteDriver unauthDriver = new FakeWhatsAppDeleteDriver();
        TemplateExecutionEngine.RunSnapshot unauth = engine.runBatchTemplate(
            new TemplateBatchExecutor.BatchRequest("run-unauth", waDel, Collections.emptyMap(),
                5, Collections.emptyList(), false, false),
            unauthDriver, new FlowDeduplicationStore(null), new FlowConcurrencyGuard()
        );
        assertEquals("authorization_required", unauth.state);
        assertEquals(0, unauthDriver.deletedGroups.size());

        // 3. Remote stop requested during an active run aborts immediately
        FakeWhatsAppDeleteDriver stopDriver = new FakeWhatsAppDeleteDriver();
        FlowConcurrencyGuard stopGuard = new FlowConcurrencyGuard();
        stopDriver.guardForStop = stopGuard;
        stopDriver.stopOnChat = "Grupo Antiguo 1";
        TemplateExecutionEngine.RunSnapshot stopped = engine.runBatchTemplate(
            new TemplateBatchExecutor.BatchRequest("run-stop", waDel, Collections.emptyMap(),
                5, Collections.emptyList(), true, false),
            stopDriver, new FlowDeduplicationStore(null), stopGuard
        );
        assertEquals("stopped_by_user_or_bridge", stopped.state);
        assertEquals(0, stopDriver.deletedGroups.size());

        // 4. Ambiguous match across selectorAnyOf fails closed
        List<TemplateModel.UiNode> dupNodes = Arrays.asList(
            node("0.1", "com.whatsapp", "Button", "com.whatsapp:id/btn_a", "Eliminar grupo", "", false),
            node("0.2", "com.whatsapp", "Button", "com.whatsapp:id/btn_b", "Apagar grupo", "", false)
        );
        ElementSelectorResolver.ResolutionResult amb = ElementSelectorResolver.resolveUniqueAnyOf(
            dupNodes,
            Arrays.asList(
                TemplateModel.Selector.builder().textEquals("Eliminar grupo").build(),
                TemplateModel.Selector.builder().textEquals("Apagar grupo").build()
            )
        );
        assertEquals(TemplateModel.ResolutionStatus.AMBIGUOUS, amb.status);
        assertNull(amb.node);

        // 5. Unresolved variable fails closed
        try {
            TemplateExecutionEngine.interpolate("Hola {{missing}}", Collections.emptyMap());
            fail("Expected missing_variable exception");
        } catch (IllegalArgumentException ex) {
            assertEquals("missing_variable:missing", ex.getMessage());
        }
    }

    @Test
    public void studySessionRecordsRedactedUserActionsAsSuggestedSteps() {
        StudySessionRecorder recorder = new StudySessionRecorder();
        assertFalse(recorder.isActive());
        recorder.startSession("wa_touch_audit", "com.whatsapp", 10L);
        assertTrue(recorder.isActive());

        // Ignored packages (companion itself & keyboard)
        recorder.recordUserAction("CLICK", "com.autamedica.companion.debug", "Button", "btn_stop", new int[]{0, 0, 10, 10}, 4, 0, 15L);
        recorder.recordUserAction("CLICK", "com.google.android.inputmethod.latin", "Key", "", new int[]{0, 0, 10, 10}, 1, 0, 16L);

        // Real actions recorded strictly without raw text/PII
        recorder.recordUserAction("CLICK", "com.whatsapp", "TextView", "com.whatsapp:id/row", new int[]{0, 100, 1080, 220}, 18, 0, 20L);
        recorder.recordUserAction("LONG_CLICK", "com.whatsapp", "TextView", "com.whatsapp:id/row", new int[]{0, 100, 1080, 220}, 18, 0, 30L);
        recorder.recordUserAction("SCROLL", "com.whatsapp", "RecyclerView", "com.whatsapp:id/list", new int[]{0, 0, 1080, 2000}, 0, 0, 40L);

        String json = recorder.stopSessionJson(50L);
        assertFalse(recorder.isActive());
        assertTrue(json.contains("\"actionCount\":3"));
        assertTrue(json.contains("\"recordedActions\""));
        assertTrue(json.contains("\"suggestedSteps\""));
        assertTrue(json.contains("\"action\":\"LONG_CLICK\""));
        assertTrue(json.contains("\"action\":\"SCROLL_FORWARD\""));
        assertTrue(json.contains("\"textLen\":18"));
        assertFalse(json.contains("inputmethod"));
        assertFalse(json.contains("btn_stop"));
    }

    @Test
    public void batchExecutorEmitsIncrementalLiveProgressAfterEachItem() {
        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        TemplateModel.TemplateDefinition waDel = buildWhatsAppDeleteTemplate();
        FakeWhatsAppDeleteDriver driver = new FakeWhatsAppDeleteDriver();
        List<Integer> completedSeries = new ArrayList<>();
        List<Integer> remainingSeries = new ArrayList<>();

        TemplateBatchExecutor.BatchReport report = TemplateBatchExecutor.execute(
            new TemplateBatchExecutor.BatchRequest("run-live", waDel, Collections.emptyMap(),
                5, Collections.emptyList(), true, false),
            engine,
            driver,
            new FlowDeduplicationStore(null),
            new FlowConcurrencyGuard(),
            (partial, stepIdx) -> {
                if (!partial.items.isEmpty()
                        && "completed".equals(partial.items.get(partial.items.size() - 1).status)) {
                    completedSeries.add(partial.completed);
                    remainingSeries.add(partial.remaining);
                }
            }
        );

        assertEquals("batch_completed", report.status);
        assertEquals(Arrays.asList(1, 2, 3, 4, 5), completedSeries);
        assertEquals(Arrays.asList(18, 17, 16, 15, 14), remainingSeries);
    }

    private static final class FakeMultiAppDriver implements WhatsAppForwardFlow.UiDriver {
        final AtomicLong clock = new AtomicLong(5_000L);
        String activePkg = "com.autamedica.android";
        final List<String> enteredValues = new ArrayList<>();
        final List<String> sentTargets = new ArrayList<>();
        FlowConcurrencyGuard externalSwitchGuard;
        boolean triggerUnexpectedSwitch;

        @Override public List<TemplateModel.UiNode> captureNodes() {
            clock.addAndGet(2L);
            if (triggerUnexpectedSwitch && externalSwitchGuard != null) {
                triggerUnexpectedSwitch = false;
                externalSwitchGuard.onExternalAccessibilityEvent(
                    FlowConcurrencyGuard.EVENT_TYPE_WINDOW_STATE_CHANGED,
                    "com.random.attacker",
                    "MainActivity",
                    clock.get()
                );
            }
            if ("com.autamedica.android".equals(activePkg)) {
                return Arrays.asList(
                    node("0.0", activePkg, "TextView", "com.autamedica.android:id/rx_code", "RX-SYNTH-9042", "", false),
                    node("0.1", activePkg, "Button", "com.autamedica.android:id/rx_ok", "Validado", "", false)
                );
            }
            if ("com.whatsapp".equals(activePkg)) {
                return Arrays.asList(
                    node("1.0", activePkg, "EditText", "com.whatsapp:id/entry", "", "Mensaje", false),
                    node("1.1", activePkg, "ImageButton", "com.whatsapp:id/send", "Enviar", "Enviar", false)
                );
            }
            if ("com.linkedin.android".equals(activePkg)) {
                return Arrays.asList(
                    node("2.0", activePkg, "EditText", "com.linkedin.android:id/compose_body", "", "Post", false),
                    node("2.1", activePkg, "Button", "com.linkedin.android:id/post_submit", "Publicar", "Publicar", false)
                );
            }
            return Collections.singletonList(
                node("3.0", activePkg, "TextView", "com.google.android.youtube:id/title", "Video listo", "", false)
            );
        }

        @Override public String getActivePackage() { return activePkg; }
        @Override public boolean isAccessibilityConnected() { return true; }
        @Override public boolean isScreenInteractive() { return true; }
        @Override public boolean isDeviceLocked() { return false; }

        @Override public boolean clickNode(TemplateModel.UiNode n) {
            clock.addAndGet(5L);
            if ("com.whatsapp:id/send".equals(n.viewId) || "com.linkedin.android:id/post_submit".equals(n.viewId)) {
                sentTargets.add(n.viewId);
            }
            return true;
        }

        @Override public boolean longClickNode(TemplateModel.UiNode n) { return true; }

        @Override public boolean setText(TemplateModel.UiNode n, String value) {
            clock.addAndGet(4L);
            enteredValues.add(n.viewId + "=" + value);
            return true;
        }

        @Override public boolean scrollForward() { return true; }
        @Override public boolean scrollBackward() { return true; }

        @Override public boolean openApp(String packageName) {
            clock.addAndGet(15L);
            activePkg = packageName;
            return true;
        }

        @Override public boolean tapCoordinate(float x, float y) { return false; }
        @Override public long nowMs() { return clock.get(); }
        @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
    }

    private static TemplateModel.ChainPhase simplePhase(
            String phaseId,
            String pkg,
            TemplateModel.TemplateStep step,
            Map<String, String> inputBindings,
            List<String> exports,
            boolean requiresAuth) {
        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            "tpl_" + phaseId, "1.0.0", pkg, "phase " + phaseId, Collections.singletonList(step)
        );
        return new TemplateModel.ChainPhase(
            phaseId, def.id, def, pkg, inputBindings, exports, requiresAuth, 0, Collections.emptyList(), 2_000L
        );
    }

    @Test
    public void multiAppChainExecutesElevenPhasesWithAuthGatesAndZeroAiReasoning() {
        List<TemplateModel.ChainPhase> phases = Arrays.asList(
            simplePhase("p01_am_home", "com.autamedica.android",
                new TemplateModel.TemplateStep("assert_am", TemplateModel.StepAction.ASSERT_STATE,
                    TemplateModel.Selector.builder().viewId("com.autamedica.android:id/rx_ok").build(),
                    "", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false),
            simplePhase("p02_am_extract_rx", "com.autamedica.android",
                new TemplateModel.TemplateStep("extract_rx", TemplateModel.StepAction.EXTRACT_TEXT,
                    TemplateModel.Selector.builder().viewId("com.autamedica.android:id/rx_code").build(),
                    Collections.emptyList(), Collections.emptyList(), null,
                    TemplateModel.OnFailurePolicy.PAUSE_RUN, "rx_code", "", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.singletonList("rx_code"), false),
            simplePhase("p03_am_check", "com.autamedica.android",
                new TemplateModel.TemplateStep("check_ok", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.autamedica.android:id/rx_ok").build(),
                    "", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false),
            simplePhase("p04_wa_compose_doc1", "com.whatsapp",
                new TemplateModel.TemplateStep("draft_doc1", TemplateModel.StepAction.SET_TEXT,
                    TemplateModel.Selector.builder().viewId("com.whatsapp:id/entry").build(),
                    "Receta {{msg_rx}}", 1_000L, false, null, null),
                Collections.singletonMap("msg_rx", "{{rx_code}}"), Collections.emptyList(), false),
            simplePhase("p05_wa_send_doc1", "com.whatsapp",
                new TemplateModel.TemplateStep("send_doc1", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.whatsapp:id/send").build(),
                    "", 1_000L, true, null, null),
                Collections.emptyMap(), Collections.emptyList(), true),
            simplePhase("p06_wa_compose_doc2", "com.whatsapp",
                new TemplateModel.TemplateStep("draft_doc2", TemplateModel.StepAction.SET_TEXT,
                    TemplateModel.Selector.builder().viewId("com.whatsapp:id/entry").build(),
                    "Copia {{rx_code}}", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false),
            simplePhase("p07_wa_send_doc2", "com.whatsapp",
                new TemplateModel.TemplateStep("send_doc2", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.whatsapp:id/send").build(),
                    "", 1_000L, true, null, null),
                Collections.emptyMap(), Collections.emptyList(), true),
            simplePhase("p08_li_draft", "com.linkedin.android",
                new TemplateModel.TemplateStep("draft_li", TemplateModel.StepAction.SET_TEXT,
                    TemplateModel.Selector.builder().viewId("com.linkedin.android:id/compose_body").build(),
                    "Update {{rx_code}}", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false),
            simplePhase("p09_li_publish", "com.linkedin.android",
                new TemplateModel.TemplateStep("pub_li", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.linkedin.android:id/post_submit").build(),
                    "", 1_000L, true, null, null),
                Collections.emptyMap(), Collections.emptyList(), true),
            simplePhase("p10_yt_open", "com.google.android.youtube",
                new TemplateModel.TemplateStep("yt_title", TemplateModel.StepAction.ASSERT_STATE,
                    TemplateModel.Selector.builder().viewId("com.google.android.youtube:id/title").build(),
                    "", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false),
            simplePhase("p11_yt_verify", "com.google.android.youtube",
                new TemplateModel.TemplateStep("yt_verify", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().viewId("com.google.android.youtube:id/title").build(),
                    "", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false)
        );
        TemplateModel.ChainDefinition chain = new TemplateModel.ChainDefinition(
            "multifunc_11", "1.0.0", "Synthetic 11-phase chain (#1102)", phases, Collections.emptyMap()
        );

        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        RuntimeTemplateRegistry registry = new RuntimeTemplateRegistry();
        FakeMultiAppDriver driver = new FakeMultiAppDriver();

        // Run 1: executes phases 1..4 and pauses fail-closed BEFORE p05_wa_send_doc1
        TemplateExecutionEngine.RunSnapshot r1 = engine.runChain(
            "chain-11-test", chain, registry, Collections.emptySet(), false, false,
            driver, new FlowDeduplicationStore(null), new FlowConcurrencyGuard()
        );
        assertEquals("awaiting_phase_authorization", r1.state);
        assertEquals(4, r1.currentStep);
        assertTrue(r1.reportJson.contains("\"pendingPhaseId\":\"p05_wa_send_doc1\""));
        assertTrue(r1.reportJson.contains("\"completedPhases\":4"));
        assertTrue(r1.reportJson.contains("\"remainingPhases\":7"));
        assertTrue(r1.reportJson.contains("\"resumable\":true"));
        assertEquals(0, driver.sentTargets.size());
        assertTrue(driver.enteredValues.contains("com.whatsapp:id/entry=Receta RX-SYNTH-9042"));

        // Resume with exact auth for BOTH WhatsApp sends -> pauses before LinkedIn publish
        Set<String> waAuth = new LinkedHashSet<>(Arrays.asList("p05_wa_send_doc1", "p07_wa_send_doc2"));
        TemplateExecutionEngine.RunSnapshot r2 = engine.resumeChain(
            "chain-11-test", waAuth, Collections.emptyMap(), registry,
            driver, new FlowDeduplicationStore(null), new FlowConcurrencyGuard()
        );
        assertEquals("awaiting_phase_authorization", r2.state);
        assertTrue(r2.reportJson.contains("\"pendingPhaseId\":\"p09_li_publish\""));
        assertTrue(r2.reportJson.contains("\"completedPhases\":8"));
        assertEquals(2, driver.sentTargets.size());

        // Resume with exact auth for LinkedIn publish -> completes all 11/11 phases with 0 AI reasoning!
        TemplateExecutionEngine.RunSnapshot r3 = engine.resumeChain(
            "chain-11-test", Collections.singleton("p09_li_publish"), Collections.emptyMap(), registry,
            driver, new FlowDeduplicationStore(null), new FlowConcurrencyGuard()
        );
        assertEquals("completed", r3.state);
        assertTrue(r3.reportJson.contains("\"totalPhases\":11"));
        assertTrue(r3.reportJson.contains("\"completedPhases\":11"));
        assertTrue(r3.reportJson.contains("\"remainingPhases\":0"));
        assertTrue(r3.reportJson.contains("\"aiReasoningsUsed\":0"));
        assertEquals(3, driver.sentTargets.size());
        // Zero raw PII/extracted values in report JSON
        assertFalse(r3.reportJson.contains("RX-SYNTH-9042"));
    }

    @Test
    public void unexpectedExternalPackageSwitchStillPausesMultiAppChain() {
        List<TemplateModel.ChainPhase> phases = Collections.singletonList(
            simplePhase("p01_am_home", "com.autamedica.android",
                new TemplateModel.TemplateStep("assert_am", TemplateModel.StepAction.ASSERT_STATE,
                    TemplateModel.Selector.builder().viewId("com.autamedica.android:id/rx_ok").build(),
                    "", 1_000L, false, null, null),
                Collections.emptyMap(), Collections.emptyList(), false)
        );
        TemplateModel.ChainDefinition chain = new TemplateModel.ChainDefinition(
            "unexpected_switch", "1.0.0", "", phases, Collections.emptyMap()
        );
        FakeMultiAppDriver driver = new FakeMultiAppDriver();
        FlowConcurrencyGuard guard = new FlowConcurrencyGuard();
        driver.externalSwitchGuard = guard;
        driver.triggerUnexpectedSwitch = true;

        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        // Assert step succeeds first, then add second phase to hit pre-step guard after hijack
        TemplateModel.ChainDefinition twoPhase = new TemplateModel.ChainDefinition(
            "unexpected_switch_2", "1.0.0", "",
            Arrays.asList(
                phases.get(0),
                simplePhase("p02_am_check", "com.autamedica.android",
                    new TemplateModel.TemplateStep("click_am", TemplateModel.StepAction.CLICK,
                        TemplateModel.Selector.builder().viewId("com.autamedica.android:id/rx_ok").build(),
                        "", 1_000L, false, null, null),
                    Collections.emptyMap(), Collections.emptyList(), false)
            ),
            Collections.emptyMap()
        );
        TemplateExecutionEngine.RunSnapshot snap = engine.runChain(
            "chain-hijack", twoPhase, new RuntimeTemplateRegistry(), Collections.emptySet(), false, false,
            driver, new FlowDeduplicationStore(null), guard
        );
        assertEquals("paused_user_interaction", snap.state);
        assertTrue(snap.reportJson.contains("\"resumable\":true"));
    }

    @Test
    public void whatsappGroupMarkerClassifierDetectsNonParticipantGroupsWithZeroIndividualFalsePositives() {
        assertTrue(ElementSelectorResolver.isRowTitleViewId("com.whatsapp:id/conversations_row_contact_name"));
        assertTrue(ElementSelectorResolver.isRowTitleViewId("com.whatsapp:id/contactpicker_row_name"));
        assertTrue(ElementSelectorResolver.isRowTitleViewId("com.example:id/title"));
        assertFalse(ElementSelectorResolver.isRowTitleViewId("com.whatsapp:id/single_msg_tv"));

        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/group_badge", "", ""));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/contact_photo", "Foto del grupo", ""));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/contact_photo", "12 participantes", ""));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "Ya no eres participante"));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "No puedes enviar mensajes"));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "Você não participa mais"));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "Saliste del grupo"));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "Saliste"));

        assertFalse(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/contact_photo", "Foto de perfil", ""));
        assertFalse(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "saliste ya de casa?"));
        assertFalse(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "soy miembro del gym"));
        assertFalse(ElementSelectorResolver.containsWhatsAppGroupMarker("com.whatsapp:id/single_msg_tv", "", "Nos vemos mañana a las 10"));
    }

    @Test
    public void executeSingleStepPollsThroughAsyncUiTransitionDelayAndStopsOnTouch() {
        final AtomicLong clock = new AtomicLong(1_000L);
        final AtomicInteger clicks = new AtomicInteger(0);
        final AtomicInteger captures = new AtomicInteger(0);
        final FlowConcurrencyGuard[] touchGuardHolder = new FlowConcurrencyGuard[1];

        WhatsAppForwardFlow.UiDriver asyncDriver = new WhatsAppForwardFlow.UiDriver() {
            @Override public List<TemplateModel.UiNode> captureNodes() {
                int c = captures.incrementAndGet();
                if (touchGuardHolder[0] != null && c == 3) {
                    touchGuardHolder[0].onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
                        "com.whatsapp",
                        "MotionEvent",
                        clock.get() + 500L
                    );
                }
                if (clock.get() < 1_150L) {
                    return Collections.emptyList();
                }
                return Collections.singletonList(
                    node("0.1", "com.whatsapp", "Button", "android:id/button1", "Eliminar grupo", "", false)
                );
            }
            @Override public String getActivePackage() { return "com.whatsapp"; }
            @Override public boolean isAccessibilityConnected() { return true; }
            @Override public boolean isScreenInteractive() { return true; }
            @Override public boolean isDeviceLocked() { return false; }
            @Override public boolean clickNode(TemplateModel.UiNode n) { clicks.incrementAndGet(); return true; }
            @Override public boolean longClickNode(TemplateModel.UiNode n) { return false; }
            @Override public boolean setText(TemplateModel.UiNode n, String value) { return false; }
            @Override public boolean scrollForward() { return false; }
            @Override public boolean scrollBackward() { return false; }
            @Override public boolean tapCoordinate(float x, float y) { return false; }
            @Override public long nowMs() { return clock.get(); }
            @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
        };

        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            "async_dialog", "1.0.0", "com.whatsapp", "Async modal click",
            Collections.singletonList(
                new TemplateModel.TemplateStep(
                    "confirm_modal",
                    TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().textEquals("Eliminar grupo").requireVisible(Boolean.TRUE).build(),
                    "", 1_000L, false, null, null
                )
            )
        );

        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        TemplateExecutionEngine.RunSnapshot okRun = engine.runTemplate(
            "run-async-ok", def, asyncDriver, new FlowConcurrencyGuard(), true
        );
        assertEquals("completed", okRun.state);
        assertEquals(1, clicks.get());
        assertTrue((okRun.finishedAtMs - okRun.startedAtMs) >= 150L);
        assertTrue((okRun.finishedAtMs - okRun.startedAtMs) < 1_000L);

        // Reset clock before button appears; simulate user touch on capture #3.
        clock.set(1_000L);
        clicks.set(0);
        captures.set(0);
        FlowConcurrencyGuard touchGuard = new FlowConcurrencyGuard();
        touchGuardHolder[0] = touchGuard;

        TemplateExecutionEngine.RunSnapshot pausedRun = engine.runTemplate(
            "run-async-touch", def, asyncDriver, touchGuard, true
        );
        assertEquals("paused_user_interaction", pausedRun.state);
        assertEquals(0, clicks.get());
    }

    @Test
    public void batchExecutorHandlesMultiPagePaginationScrollBackAndRelocation() {
        final int PAGE_SIZE = 5;
        final List<TemplateModel.UiNode> allRows = new ArrayList<>();
        final Set<String> activeGroups = new LinkedHashSet<>();
        final Set<String> deletedGroups = new LinkedHashSet<>();
        final List<String> touchedNames = new ArrayList<>();
        final AtomicLong clock = new AtomicLong(1_000L);
        final int[] offset = {0};
        final int[] scrollBackwardCount = {0};
        final FakeWhatsAppDeleteDriver.Screen[] screen = {FakeWhatsAppDeleteDriver.Screen.LIST};
        final String[] currentChat = {""};

        int idx = 0;
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Uno", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Dos", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Tres", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Guardia Clínica", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Cátedra Farmacología", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Avisos-General", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Clases Gratuitas 2026", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Uno", "", true));
        activeGroups.add("Activo Uno");
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Dos", "", true));
        activeGroups.add("Activo Dos");
        for (int g = 1; g <= 19; g++) {
            allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Grupo Viejo " + g, "", true));
        }

        WhatsAppForwardFlow.UiDriver pagedDriver = new WhatsAppForwardFlow.UiDriver() {
            private List<TemplateModel.UiNode> currentVisibleRows() {
                List<TemplateModel.UiNode> remaining = new ArrayList<>();
                for (TemplateModel.UiNode row : allRows) {
                    if (!deletedGroups.contains(row.text)) remaining.add(row);
                }
                int startIdx = Math.max(0, Math.min(offset[0], Math.max(0, remaining.size() - PAGE_SIZE)));
                int endIdx = Math.min(remaining.size(), startIdx + PAGE_SIZE);
                return new ArrayList<>(remaining.subList(startIdx, endIdx));
            }

            @Override public List<TemplateModel.UiNode> captureNodes() {
                clock.addAndGet(5L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    return currentVisibleRows();
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CHAT) {
                    if (activeGroups.contains(currentChat[0])) {
                        return Collections.singletonList(
                            node("1.0", "com.whatsapp", "EditText", "com.whatsapp:id/entry", "Escribir mensaje", "", false)
                        );
                    }
                    return Collections.singletonList(
                        node("1.0", "com.whatsapp", "TextView", "com.whatsapp:id/read_only_banner", "Ya no eres participante de este grupo", "", false)
                    );
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT) {
                    return Collections.singletonList(
                        node("2.0", "com.whatsapp", "ImageButton", "com.whatsapp:id/menuitem_delete", "", "Eliminar", false)
                    );
                }
                return Collections.singletonList(
                    node("3.0", "com.whatsapp", "Button", "android:id/button1", "Eliminar grupo", "", false)
                );
            }
            @Override public String getActivePackage() { return "com.whatsapp"; }
            @Override public boolean isAccessibilityConnected() { return true; }
            @Override public boolean isScreenInteractive() { return true; }
            @Override public boolean isDeviceLocked() { return false; }
            @Override public boolean clickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    touchedNames.add(n.text);
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CHAT;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT && "com.whatsapp:id/menuitem_delete".equals(n.viewId)) {
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONFIRM;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONFIRM && "Eliminar grupo".equals(n.text)) {
                    deletedGroups.add(currentChat[0]);
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                    return true;
                }
                return false;
            }
            @Override public boolean longClickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONTEXT;
                    return true;
                }
                return false;
            }
            @Override public boolean setText(TemplateModel.UiNode n, String value) { return false; }
            @Override public boolean scrollForward() {
                clock.addAndGet(10L);
                int remainingSize = allRows.size() - deletedGroups.size();
                if (offset[0] + PAGE_SIZE >= remainingSize) return false;
                offset[0] = Math.min(remainingSize - PAGE_SIZE, offset[0] + PAGE_SIZE);
                return true;
            }
            @Override public boolean scrollBackward() {
                clock.addAndGet(10L);
                if (offset[0] <= 0) return false;
                scrollBackwardCount[0]++;
                offset[0] = Math.max(0, offset[0] - PAGE_SIZE);
                return true;
            }
            @Override public boolean pressBack() {
                clock.addAndGet(5L);
                screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                return true;
            }
            @Override public boolean tapCoordinate(float x, float y) { return false; }
            @Override public long nowMs() { return clock.get(); }
            @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
        };

        TemplateModel.TemplateDefinition base = buildWhatsAppDeleteTemplate();
        TemplateModel.BatchConfig pagedCfg = new TemplateModel.BatchConfig(
            base.batchConfig.itemSelector,
            5,
            15,
            true,
            Arrays.asList("Guardia", "Cátedra", "Avisos-General", "Clases Gratuitas"),
            "whatsapp_delete_groups:paged:v1",
            base.batchConfig.cleanupSteps
        );
        TemplateModel.TemplateDefinition pagedDef = new TemplateModel.TemplateDefinition(
            base.id, base.version, base.expectedPackage, base.description, base.steps,
            base.executionMode, base.defaultVariables, pagedCfg, false, 0L, 0L, base.rawDefinitionJson
        );

        TemplateBatchExecutor.BatchReport report = TemplateBatchExecutor.execute(
            new TemplateBatchExecutor.BatchRequest("run-paged", pagedDef, Collections.emptyMap(),
                5, Collections.emptyList(), true, false),
            new TemplateExecutionEngine(),
            pagedDriver,
            new FlowDeduplicationStore(null),
            new FlowConcurrencyGuard()
        );

        assertEquals("batch_completed", report.status);
        assertEquals(28, report.totalDiscovered);
        assertEquals(21, report.eligible);
        assertEquals(5, report.completed);
        assertEquals(14, report.remaining);
        assertEquals(3, report.individualContactsSkipped);
        assertEquals(4, report.exclusionsSkipped);
        assertEquals(2, report.preconditionSkipped);
        assertEquals(0, report.failed);
        assertTrue(scrollBackwardCount[0] > 0);
        assertTrue(report.totalMs < 30_000L);
        assertFalse(touchedNames.contains("Contacto Uno"));
        assertFalse(touchedNames.contains("Avisos-General"));
    }

    @Test
    public void singleShotDeclarativeTemplateInterpolatesVariablesHonorsDryRunAndFailsClosedOnMissingVar() {
        final AtomicLong clock = new AtomicLong(2_000L);
        final String[] activePkg = {"com.miui.home"};
        final String[] typedText = {""};
        final AtomicInteger clicks = new AtomicInteger(0);

        WhatsAppForwardFlow.UiDriver driver = new WhatsAppForwardFlow.UiDriver() {
            @Override public List<TemplateModel.UiNode> captureNodes() {
                if (!"com.example.target".equals(activePkg[0])) return Collections.emptyList();
                return Arrays.asList(
                    node("0.0", "com.example.target", "EditText", "com.example.target:id/box", "", "Campo", false),
                    node("0.1", "com.example.target", "Button", "com.example.target:id/ok", "Confirmar", "", false)
                );
            }
            @Override public String getActivePackage() { return activePkg[0]; }
            @Override public boolean isAccessibilityConnected() { return true; }
            @Override public boolean isScreenInteractive() { return true; }
            @Override public boolean isDeviceLocked() { return false; }
            @Override public boolean clickNode(TemplateModel.UiNode n) { clicks.incrementAndGet(); return true; }
            @Override public boolean longClickNode(TemplateModel.UiNode n) { return false; }
            @Override public boolean setText(TemplateModel.UiNode n, String value) { typedText[0] = value; return true; }
            @Override public boolean scrollForward() { return false; }
            @Override public boolean scrollBackward() { return false; }
            @Override public boolean openApp(String packageName) { activePkg[0] = packageName; return true; }
            @Override public boolean tapCoordinate(float x, float y) { return false; }
            @Override public long nowMs() { return clock.get(); }
            @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
        };

        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            "single_shot_vars", "1.0.0", "com.example.target", "Single shot vars & dry run",
            Arrays.asList(
                new TemplateModel.TemplateStep(
                    "launch", TemplateModel.StepAction.OPEN_APP, null, "com.example.target", 1_000L, false, null, null
                ),
                new TemplateModel.TemplateStep(
                    "enter_value", TemplateModel.StepAction.SET_TEXT,
                    TemplateModel.Selector.builder().viewId("com.example.target:id/{{field_id}}").build(),
                    "Hola {{target}}", 1_000L, false, null, null
                ),
                new TemplateModel.TemplateStep(
                    "send_final", TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder().textEquals("{{confirm_label}}").build(),
                    "", 1_000L, true, null, null
                )
            )
        );

        Map<String, String> vars = new LinkedHashMap<>();
        vars.put("field_id", "box");
        vars.put("target", "Clinica");
        vars.put("confirm_label", "Confirmar");

        TemplateExecutionEngine engine = new TemplateExecutionEngine();
        TemplateExecutionEngine.RunSnapshot drySnap = engine.runTemplate(
            "run-dry", def, vars, driver, new FlowConcurrencyGuard(), false, true
        );
        assertEquals("completed", drySnap.state);
        assertEquals("com.example.target", activePkg[0]);
        assertEquals("Hola Clinica", typedText[0]);
        assertEquals(0, clicks.get());
        assertTrue(drySnap.reportJson.contains("dry_run_skipped_irreversible"));

        TemplateExecutionEngine.RunSnapshot missingSnap = engine.runTemplate(
            "run-missing", def, Collections.singletonMap("field_id", "box"),
            driver, new FlowConcurrencyGuard(), false, true
        );
        assertEquals("missing_variable", missingSnap.state);
        assertTrue(missingSnap.pausedReason.contains("missing_variable"));
        assertEquals(0, clicks.get());
    }

    @Test
    public void horizontalScrollContainerClassifierRejectsViewPagerAndDetectsSubgroupPhoto() {
        assertTrue(ElementSelectorResolver.isHorizontalScrollContainer(
            "androidx.viewpager.widget.ViewPager", "com.whatsapp:id/pager"
        ));
        assertTrue(ElementSelectorResolver.isHorizontalScrollContainer(
            "android.widget.HorizontalScrollView", ""
        ));
        assertTrue(ElementSelectorResolver.isHorizontalScrollContainer(
            "androidx.recyclerview.widget.RecyclerView",
            "com.whatsapp:id/conversations_swipe_to_reveal_filter_recycler_view"
        ));
        assertFalse(ElementSelectorResolver.isHorizontalScrollContainer(
            "androidx.recyclerview.widget.RecyclerView", "android:id/list"
        ));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker(
            "com.whatsapp:id/subgroup_contact_photo", "", ""
        ));
        assertTrue(ElementSelectorResolver.containsWhatsAppGroupMarker(
            "com.whatsapp:id/community_announcement_group_photo", "", ""
        ));
    }

    @Test
    public void flowConcurrencyGuardToleratesProgrammaticScrollSettleWhilePausingOnHumanTouch() {
        FlowConcurrencyGuard guard = new FlowConcurrencyGuard();
        guard.startMonitoring("com.whatsapp");
        guard.beginOwnScroll(1_000L, 1_500L);
        guard.endOwnScroll(1_050L);

        // Trailing async TYPE_VIEW_SCROLLED settle at +600ms must NOT false-pause.
        guard.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED, "com.whatsapp", "RecyclerView", 1_650L
        );
        assertEquals(
            FlowConcurrencyGuard.CheckResult.OK,
            guard.checkPreStep(0, true, true, false)
        );

        // Genuine human touch at +200ms (> 120ms ownActionUntilMs) MUST pause immediately.
        guard.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START, "com.whatsapp", "MotionEvent", 1_250L
        );
        assertEquals(
            FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION,
            guard.checkPreStep(0, true, true, false)
        );
        org.junit.Assert.assertNotNull(guard.getPauseDetail());
        org.junit.Assert.assertTrue(
            guard.getConcretePauseReason().startsWith("touch_interaction_start@display=0")
        );

        // Non-gesture TYPE_VIEW_SCROLLED MUST be ignored even outside the settle window (#1103).
        FlowConcurrencyGuard guardLate = new FlowConcurrencyGuard();
        guardLate.startMonitoring("com.whatsapp");
        guardLate.beginOwnScroll(1_000L, 1_500L);
        guardLate.endOwnScroll(1_050L);
        guardLate.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED, "com.whatsapp", "RecyclerView", 2_400L
        );
        assertEquals(
            FlowConcurrencyGuard.CheckResult.OK,
            guardLate.checkPreStep(0, true, true, false)
        );
        org.junit.Assert.assertNull(guardLate.getPauseDetail());

        // Unexpected human click outside ownAction window MUST still pause with evidence.
        guardLate.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED, "com.whatsapp", "TextView", 2_400L
        );
        assertEquals(
            FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION,
            guardLate.checkPreStep(0, true, true, false)
        );
        org.junit.Assert.assertNotNull(guardLate.getPauseDetail());
    }

    @Test
    public void batchExecutorPassesItemViewIdToDirectionalScrollAndSurvivesAsyncScrollSettle() {
        final int PAGE_SIZE = 5;
        final List<TemplateModel.UiNode> allRows = new ArrayList<>();
        final Set<String> activeGroups = new LinkedHashSet<>();
        final Set<String> deletedGroups = new LinkedHashSet<>();
        final List<String> recordedScrollItemViewIds = new ArrayList<>();
        final AtomicLong clock = new AtomicLong(1_000L);
        final int[] offset = {0};
        final FakeWhatsAppDeleteDriver.Screen[] screen = {FakeWhatsAppDeleteDriver.Screen.LIST};
        final String[] currentChat = {""};
        final FlowConcurrencyGuard guard = new FlowConcurrencyGuard();

        int idx = 0;
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Uno", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Dos", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Tres", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Guardia Clínica", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Cátedra Farmacología", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Avisos-General", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Clases Gratuitas 2026", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Uno", "", true));
        activeGroups.add("Activo Uno");
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Dos", "", true));
        activeGroups.add("Activo Dos");
        for (int g = 1; g <= 19; g++) {
            allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Grupo Settle " + g, "", true));
        }

        WhatsAppForwardFlow.UiDriver driver = new WhatsAppForwardFlow.UiDriver() {
            private List<TemplateModel.UiNode> currentVisibleRows() {
                List<TemplateModel.UiNode> remaining = new ArrayList<>();
                for (TemplateModel.UiNode row : allRows) {
                    if (!deletedGroups.contains(row.text)) remaining.add(row);
                }
                int startIdx = Math.max(0, Math.min(offset[0], Math.max(0, remaining.size() - PAGE_SIZE)));
                int endIdx = Math.min(remaining.size(), startIdx + PAGE_SIZE);
                return new ArrayList<>(remaining.subList(startIdx, endIdx));
            }

            @Override public List<TemplateModel.UiNode> captureNodes() {
                clock.addAndGet(5L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) return currentVisibleRows();
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CHAT) {
                    if (activeGroups.contains(currentChat[0])) {
                        return Collections.singletonList(
                            node("1.0", "com.whatsapp", "EditText", "com.whatsapp:id/entry", "Escribir mensaje", "", false)
                        );
                    }
                    return Collections.singletonList(
                        node("1.0", "com.whatsapp", "TextView", "com.whatsapp:id/read_only_banner", "Ya no eres participante de este grupo", "", false)
                    );
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT) {
                    return Collections.singletonList(
                        node("2.0", "com.whatsapp", "ImageButton", "com.whatsapp:id/menuitem_delete", "", "Eliminar", false)
                    );
                }
                return Collections.singletonList(
                    node("3.0", "com.whatsapp", "Button", "android:id/button1", "Eliminar grupo", "", false)
                );
            }
            @Override public String getActivePackage() { return "com.whatsapp"; }
            @Override public boolean isAccessibilityConnected() { return true; }
            @Override public boolean isScreenInteractive() { return true; }
            @Override public boolean isDeviceLocked() { return false; }
            @Override public boolean clickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CHAT;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT && "com.whatsapp:id/menuitem_delete".equals(n.viewId)) {
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONFIRM;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONFIRM && "Eliminar grupo".equals(n.text)) {
                    deletedGroups.add(currentChat[0]);
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                    return true;
                }
                return false;
            }
            @Override public boolean longClickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONTEXT;
                    return true;
                }
                return false;
            }
            @Override public boolean setText(TemplateModel.UiNode n, String value) { return false; }
            @Override public boolean scrollForward() {
                clock.addAndGet(10L);
                int remainingSize = allRows.size() - deletedGroups.size();
                if (offset[0] + PAGE_SIZE >= remainingSize) return false;
                offset[0] = Math.min(remainingSize - PAGE_SIZE, offset[0] + PAGE_SIZE);
                guard.onExternalAccessibilityEvent(
                    FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED,
                    "com.whatsapp",
                    "androidx.recyclerview.widget.RecyclerView",
                    clock.get() + 500L
                );
                return true;
            }
            @Override public boolean scrollBackward() {
                clock.addAndGet(10L);
                if (offset[0] <= 0) return false;
                offset[0] = Math.max(0, offset[0] - PAGE_SIZE);
                guard.onExternalAccessibilityEvent(
                    FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED,
                    "com.whatsapp",
                    "androidx.recyclerview.widget.RecyclerView",
                    clock.get() + 500L
                );
                return true;
            }
            @Override public boolean scrollForwardForItem(String itemViewId) {
                recordedScrollItemViewIds.add(itemViewId);
                return scrollForward();
            }
            @Override public boolean scrollBackwardForItem(String itemViewId) {
                recordedScrollItemViewIds.add(itemViewId);
                return scrollBackward();
            }
            @Override public boolean pressBack() {
                clock.addAndGet(5L);
                screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                return true;
            }
            @Override public boolean tapCoordinate(float x, float y) { return false; }
            @Override public long nowMs() { return clock.get(); }
            @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
        };

        TemplateModel.TemplateDefinition base = buildWhatsAppDeleteTemplate();
        TemplateModel.BatchConfig cfg = new TemplateModel.BatchConfig(
            base.batchConfig.itemSelector,
            5,
            15,
            true,
            Arrays.asList("Guardia", "Cátedra", "Avisos-General", "Clases Gratuitas"),
            "whatsapp_delete_groups:settle:v1",
            base.batchConfig.cleanupSteps
        );
        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            base.id, base.version, base.expectedPackage, base.description, base.steps,
            base.executionMode, base.defaultVariables, cfg, false, 0L, 0L, base.rawDefinitionJson
        );

        guard.startMonitoring("com.whatsapp");
        TemplateBatchExecutor.BatchReport report = TemplateBatchExecutor.execute(
            new TemplateBatchExecutor.BatchRequest("run-settle", def, Collections.emptyMap(),
                5, Collections.emptyList(), true, false),
            new TemplateExecutionEngine(),
            driver,
            new FlowDeduplicationStore(null),
            guard
        );

        assertEquals("batch_completed", report.status);
        assertEquals(5, report.completed);
        assertEquals(14, report.remaining);
        assertFalse(recordedScrollItemViewIds.isEmpty());
        for (String id : recordedScrollItemViewIds) {
            assertEquals("com.whatsapp:id/conversations_row_contact_name", id);
        }
    }

    private TemplateBatchExecutor.BatchReport runDisplayScopedBatchDryRun(
        final String runId,
        final int guardDisplayId,
        final boolean injectOtherDisplayNoise,
        final boolean injectOwnDisplayTouchInPhase2
    ) {
        final int PAGE_SIZE = 5;
        final List<TemplateModel.UiNode> allRows = new ArrayList<>();
        final Set<String> activeGroups = new LinkedHashSet<>();
        final Set<String> deletedGroups = new LinkedHashSet<>();
        final AtomicLong clock = new AtomicLong(10_000L);
        final int[] offset = {0};
        final FakeWhatsAppDeleteDriver.Screen[] screen = {FakeWhatsAppDeleteDriver.Screen.LIST};
        final String[] currentChat = {""};
        final boolean[] injectedOwnTouch = {false};
        final FlowConcurrencyGuard guard = new FlowConcurrencyGuard(guardDisplayId);

        int idx = 0;
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Uno", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Dos", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Tres", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Guardia Clínica", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Cátedra Farmacología", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Avisos-General", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Clases Gratuitas 2026", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Uno", "", true));
        activeGroups.add("Activo Uno");
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Dos", "", true));
        activeGroups.add("Activo Dos");
        for (int g = 1; g <= 19; g++) {
            allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Grupo Settle " + g, "", true));
        }

        WhatsAppForwardFlow.UiDriver driver = new WhatsAppForwardFlow.UiDriver() {
            private List<TemplateModel.UiNode> currentVisibleRows() {
                List<TemplateModel.UiNode> remaining = new ArrayList<>();
                for (TemplateModel.UiNode row : allRows) {
                    if (!deletedGroups.contains(row.text)) remaining.add(row);
                }
                int startIdx = Math.max(0, Math.min(offset[0], Math.max(0, remaining.size() - PAGE_SIZE)));
                int endIdx = Math.min(remaining.size(), startIdx + PAGE_SIZE);
                return new ArrayList<>(remaining.subList(startIdx, endIdx));
            }

            @Override public List<TemplateModel.UiNode> captureNodes() {
                clock.addAndGet(5L);
                if (injectOtherDisplayNoise) {
                    int otherDisplay = guardDisplayId == 0 ? 205 : FlowConcurrencyGuard.DEFAULT_DISPLAY_ID;
                    long ts = clock.get() + 200L;
                    guard.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
                        "com.termux", "MotionEvent", otherDisplay, ts
                    );
                    guard.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
                        "com.whatsapp", "TextView", otherDisplay, ts + 5L
                    );
                    guard.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_WINDOW_STATE_CHANGED,
                        "com.termux", "TermuxActivity", otherDisplay, ts + 10L
                    );
                    guard.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED,
                        "com.whatsapp", "androidx.recyclerview.widget.RecyclerView", guardDisplayId, ts + 15L
                    );
                    guard.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
                        "com.whatsapp", "MotionEvent", FlowConcurrencyGuard.UNKNOWN_DISPLAY_ID, ts + 20L
                    );
                }
                if (injectOwnDisplayTouchInPhase2
                    && !injectedOwnTouch[0]
                    && screen[0] == FakeWhatsAppDeleteDriver.Screen.CHAT) {
                    injectedOwnTouch[0] = true;
                    clock.addAndGet(200L);
                    guard.onExternalAccessibilityEvent(
                        FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
                        "com.whatsapp",
                        "MotionEvent",
                        guardDisplayId,
                        clock.get()
                    );
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) return currentVisibleRows();
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CHAT) {
                    if (activeGroups.contains(currentChat[0])) {
                        return Collections.singletonList(
                            node("1.0", "com.whatsapp", "EditText", "com.whatsapp:id/entry", "Escribir mensaje", "", false)
                        );
                    }
                    return Collections.singletonList(
                        node("1.0", "com.whatsapp", "TextView", "com.whatsapp:id/read_only_banner", "Ya no eres participante de este grupo", "", false)
                    );
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT) {
                    return Collections.singletonList(
                        node("2.0", "com.whatsapp", "ImageButton", "com.whatsapp:id/menuitem_delete", "", "Eliminar", false)
                    );
                }
                return Collections.singletonList(
                    node("3.0", "com.whatsapp", "Button", "android:id/button1", "Eliminar grupo", "", false)
                );
            }
            @Override public String getActivePackage() { return "com.whatsapp"; }
            @Override public boolean isAccessibilityConnected() { return true; }
            @Override public boolean isScreenInteractive() { return true; }
            @Override public boolean isDeviceLocked() { return false; }
            @Override public boolean clickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CHAT;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT && "com.whatsapp:id/menuitem_delete".equals(n.viewId)) {
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONFIRM;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONFIRM && "Eliminar grupo".equals(n.text)) {
                    deletedGroups.add(currentChat[0]);
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                    return true;
                }
                return false;
            }
            @Override public boolean longClickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONTEXT;
                    return true;
                }
                return false;
            }
            @Override public boolean setText(TemplateModel.UiNode n, String value) { return false; }
            @Override public boolean scrollForward() {
                clock.addAndGet(10L);
                int remainingSize = allRows.size() - deletedGroups.size();
                if (offset[0] + PAGE_SIZE >= remainingSize) return false;
                offset[0] = Math.min(remainingSize - PAGE_SIZE, offset[0] + PAGE_SIZE);
                guard.onExternalAccessibilityEvent(
                    FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED,
                    "com.whatsapp",
                    "androidx.recyclerview.widget.RecyclerView",
                    guardDisplayId,
                    clock.get() + 500L
                );
                return true;
            }
            @Override public boolean scrollBackward() {
                clock.addAndGet(10L);
                if (offset[0] <= 0) return false;
                offset[0] = Math.max(0, offset[0] - PAGE_SIZE);
                guard.onExternalAccessibilityEvent(
                    FlowConcurrencyGuard.EVENT_TYPE_VIEW_SCROLLED,
                    "com.whatsapp",
                    "androidx.recyclerview.widget.RecyclerView",
                    guardDisplayId,
                    clock.get() + 500L
                );
                return true;
            }
            @Override public boolean pressBack() {
                clock.addAndGet(5L);
                screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                return true;
            }
            @Override public boolean tapCoordinate(float x, float y) { return false; }
            @Override public long nowMs() { return clock.get(); }
            @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
        };

        TemplateModel.TemplateDefinition base = buildWhatsAppDeleteTemplate();
        TemplateModel.BatchConfig cfg = new TemplateModel.BatchConfig(
            base.batchConfig.itemSelector,
            5,
            15,
            true,
            Arrays.asList("Guardia", "Cátedra", "Avisos-General", "Clases Gratuitas"),
            "whatsapp_delete_groups:" + runId + ":v1",
            base.batchConfig.cleanupSteps
        );
        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            base.id, base.version, base.expectedPackage, base.description, base.steps,
            base.executionMode, base.defaultVariables, cfg, false, 0L, 0L, base.rawDefinitionJson
        );

        assertEquals(guardDisplayId, guard.getTargetDisplayId());
        guard.startMonitoring("com.whatsapp");
        return TemplateBatchExecutor.execute(
            new TemplateBatchExecutor.BatchRequest(
                runId, def, Collections.emptyMap(), 5, Collections.emptyList(), false, true
            ),
            new TemplateExecutionEngine(),
            driver,
            new FlowDeduplicationStore(null),
            guard
        );
    }

    @Test
    public void secondaryDisplayDryRunIgnoresPhysicalDisplayActivityAndPausesOnlyOnOwnDisplayWithConcreteEvidence() {
        // Part A: secondary display (205) dry_run ignores physical display (0) activity,
        // non-gesture TYPE_VIEW_SCROLLED events, and UNKNOWN_DISPLAY_ID (-1) events.
        TemplateBatchExecutor.BatchReport secondaryClean = runDisplayScopedBatchDryRun(
            "run-1103-display205-clean", 205, true, false
        );
        assertEquals("batch_completed", secondaryClean.status);
        assertEquals(5, secondaryClean.completed);
        assertEquals(14, secondaryClean.remaining);
        org.junit.Assert.assertTrue(secondaryClean.totalDiscovered > 0);
        assertEquals(3, secondaryClean.individualContactsSkipped);
        org.junit.Assert.assertTrue(secondaryClean.totalMs > 0);
        org.junit.Assert.assertNull(secondaryClean.pauseDetail);
        String cleanJson = secondaryClean.toJson();
        org.junit.Assert.assertTrue(cleanJson.contains("\"dryRun\":true"));
        org.junit.Assert.assertTrue(cleanJson.contains("\"denominator\":"));
        org.junit.Assert.assertTrue(cleanJson.contains("\"timings\":"));
        org.junit.Assert.assertTrue(cleanJson.contains("dry_run_skipped_irreversible"));

        // Part B: genuine human touch on target display (205) pauses immediately with concrete
        // cause + PauseDetail evidence while preserving discovered denominators.
        TemplateBatchExecutor.BatchReport secondaryPaused = runDisplayScopedBatchDryRun(
            "run-1103-display205-touched", 205, true, true
        );
        assertEquals("paused_user_interaction", secondaryPaused.status);
        assertEquals("touch_interaction_start@display=205:pkg=com.whatsapp", secondaryPaused.pausedReason);
        org.junit.Assert.assertNotNull(secondaryPaused.pauseDetail);
        org.junit.Assert.assertTrue(secondaryPaused.totalDiscovered > 0);
        String pausedJson = secondaryPaused.toJson();
        org.junit.Assert.assertTrue(pausedJson.contains("\"pauseDetail\":"));
        org.junit.Assert.assertTrue(pausedJson.contains("\"eventType\":\"TYPE_TOUCH_INTERACTION_START\""));
        org.junit.Assert.assertTrue(pausedJson.contains("\"displayId\":205"));
        org.junit.Assert.assertTrue(pausedJson.contains("\"targetDisplayId\":205"));
        org.junit.Assert.assertTrue(pausedJson.contains("\"timestampMs\":"));
        org.junit.Assert.assertTrue(pausedJson.contains("\"package\":\"com.whatsapp\""));
        org.junit.Assert.assertFalse(pausedJson.contains("\"totalDiscovered\":0"));

        // Part C: flow running on default display (0) ignores touches injected on secondary display (205).
        TemplateBatchExecutor.BatchReport primaryClean = runDisplayScopedBatchDryRun(
            "run-1103-display0-clean", FlowConcurrencyGuard.DEFAULT_DISPLAY_ID, true, false
        );
        assertEquals("batch_completed", primaryClean.status);
        assertEquals(5, primaryClean.completed);
        assertEquals(14, primaryClean.remaining);
        org.junit.Assert.assertNull(primaryClean.pauseDetail);
    }

    @Test
    public void elementSelectorRejectsHorizontalBoundsAndOffscreenScrollContainers() {
        org.junit.Assert.assertTrue(ElementSelectorResolver.isVerticalScrollableNode(
            "androidx.recyclerview.widget.RecyclerView",
            "android:id/list",
            true,
            true,
            0, 432, 1080, 2164,
            true,
            false
        ));
        org.junit.Assert.assertFalse(ElementSelectorResolver.isVerticalScrollableNode(
            "androidx.viewpager.widget.ViewPager",
            "com.whatsapp:id/pager",
            true,
            true,
            0, 90, 1080, 2164,
            false,
            true
        ));
        // Offscreen sibling list inside ViewPager (width == 0)
        org.junit.Assert.assertFalse(ElementSelectorResolver.isVerticalScrollableNode(
            "androidx.recyclerview.widget.RecyclerView",
            "com.whatsapp:id/updates_list",
            true,
            true,
            1080, 90, 1080, 2164,
            true,
            false
        ));
        // Wide horizontal strip without explicit vertical actions (bounds [0, 256, 1080, 409])
        org.junit.Assert.assertFalse(ElementSelectorResolver.isVerticalScrollableNode(
            "androidx.recyclerview.widget.RecyclerView",
            "",
            true,
            true,
            0, 256, 1080, 409,
            false,
            false
        ));
        // Container supporting only horizontal scroll actions
        org.junit.Assert.assertFalse(ElementSelectorResolver.isVerticalScrollableNode(
            "androidx.recyclerview.widget.RecyclerView",
            "",
            true,
            true,
            0, 200, 1080, 1000,
            false,
            true
        ));
        // Non-visible container
        org.junit.Assert.assertFalse(ElementSelectorResolver.isVerticalScrollableNode(
            "androidx.recyclerview.widget.RecyclerView",
            "android:id/list",
            true,
            false,
            0, 432, 1080, 2164,
            true,
            false
        ));
    }

    @Test
    public void batchExecutorWaitsForAsyncScrollSettleAndPostBackListRecovery() {
        final int PAGE_SIZE = 5;
        final List<TemplateModel.UiNode> allRows = new ArrayList<>();
        final Set<String> activeGroups = new LinkedHashSet<>();
        final AtomicLong clock = new AtomicLong(10_000L);
        final int[] offset = {0};
        final int[] pendingOffset = {0};
        final long[] pendingScrollApplyAtMs = {0L};
        final long[] listReadyAtMs = {10_000L};
        final int[] prematureScrollWhileTransition = {0};
        final FakeWhatsAppDeleteDriver.Screen[] screen = {FakeWhatsAppDeleteDriver.Screen.LIST};
        final String[] currentChat = {""};
        final FlowConcurrencyGuard guard = new FlowConcurrencyGuard();

        int idx = 0;
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Uno", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Dos", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Contacto Tres", "", false));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Guardia Clínica", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Cátedra Farmacología", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Avisos-General", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Clases Gratuitas 2026", "", true));
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Uno", "", true));
        activeGroups.add("Activo Uno");
        allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Activo Dos", "", true));
        activeGroups.add("Activo Dos");
        for (int g = 1; g <= 19; g++) {
            allRows.add(node("0." + idx++, "com.whatsapp", "TextView", "com.whatsapp:id/conversations_row_contact_name", "Grupo Settle " + g, "", true));
        }

        WhatsAppForwardFlow.UiDriver asyncDriver = new WhatsAppForwardFlow.UiDriver() {
            private void applyPendingScrollIfReady() {
                if (pendingScrollApplyAtMs[0] > 0L && clock.get() >= pendingScrollApplyAtMs[0]) {
                    offset[0] = pendingOffset[0];
                    pendingScrollApplyAtMs[0] = 0L;
                }
            }

            private List<TemplateModel.UiNode> currentVisibleRows() {
                int startIdx = Math.max(0, Math.min(offset[0], Math.max(0, allRows.size() - PAGE_SIZE)));
                int endIdx = Math.min(allRows.size(), startIdx + PAGE_SIZE);
                return new ArrayList<>(allRows.subList(startIdx, endIdx));
            }

            @Override public List<TemplateModel.UiNode> captureNodes() {
                clock.addAndGet(5L);
                applyPendingScrollIfReady();
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    if (clock.get() < listReadyAtMs[0]) {
                        return Collections.singletonList(
                            node("0.0", "com.whatsapp", "FrameLayout", "", "", "", false)
                        );
                    }
                    return currentVisibleRows();
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CHAT) {
                    if (activeGroups.contains(currentChat[0])) {
                        return Collections.singletonList(
                            node("1.0", "com.whatsapp", "EditText", "com.whatsapp:id/entry", "Escribir mensaje", "", false)
                        );
                    }
                    return Collections.singletonList(
                        node("1.0", "com.whatsapp", "TextView", "com.whatsapp:id/read_only_banner", "Ya no eres participante de este grupo", "", false)
                    );
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT) {
                    return Collections.singletonList(
                        node("2.0", "com.whatsapp", "ImageButton", "com.whatsapp:id/menuitem_delete", "", "Eliminar", false)
                    );
                }
                return Collections.singletonList(
                    node("3.0", "com.whatsapp", "Button", "android:id/button1", "Eliminar grupo", "", false)
                );
            }
            @Override public String getActivePackage() { return "com.whatsapp"; }
            @Override public boolean isAccessibilityConnected() { return true; }
            @Override public boolean isScreenInteractive() { return true; }
            @Override public boolean isDeviceLocked() { return false; }
            @Override public boolean clickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CHAT;
                    return true;
                }
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.CONTEXT && "com.whatsapp:id/menuitem_delete".equals(n.viewId)) {
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONFIRM;
                    return true;
                }
                return false;
            }
            @Override public boolean longClickNode(TemplateModel.UiNode n) {
                clock.addAndGet(10L);
                if (screen[0] == FakeWhatsAppDeleteDriver.Screen.LIST) {
                    currentChat[0] = n.text;
                    screen[0] = FakeWhatsAppDeleteDriver.Screen.CONTEXT;
                    return true;
                }
                return false;
            }
            @Override public boolean setText(TemplateModel.UiNode n, String value) { return false; }
            @Override public boolean scrollForward() {
                clock.addAndGet(5L);
                applyPendingScrollIfReady();
                if (screen[0] != FakeWhatsAppDeleteDriver.Screen.LIST || clock.get() < listReadyAtMs[0]) {
                    prematureScrollWhileTransition[0]++;
                    return false;
                }
                if (offset[0] + PAGE_SIZE >= allRows.size()) return false;
                pendingOffset[0] = Math.min(allRows.size() - PAGE_SIZE, offset[0] + PAGE_SIZE);
                pendingScrollApplyAtMs[0] = clock.get() + 150L;
                return true;
            }
            @Override public boolean scrollBackward() {
                clock.addAndGet(5L);
                applyPendingScrollIfReady();
                if (screen[0] != FakeWhatsAppDeleteDriver.Screen.LIST || clock.get() < listReadyAtMs[0]) {
                    prematureScrollWhileTransition[0]++;
                    return false;
                }
                if (offset[0] <= 0) return false;
                pendingOffset[0] = Math.max(0, offset[0] - PAGE_SIZE);
                pendingScrollApplyAtMs[0] = clock.get() + 150L;
                return true;
            }
            @Override public boolean scrollForwardForItem(String itemViewId) { return scrollForward(); }
            @Override public boolean scrollBackwardForItem(String itemViewId) { return scrollBackward(); }
            @Override public boolean pressBack() {
                clock.addAndGet(5L);
                screen[0] = FakeWhatsAppDeleteDriver.Screen.LIST;
                listReadyAtMs[0] = clock.get() + 250L;
                return true;
            }
            @Override public boolean tapCoordinate(float x, float y) { return false; }
            @Override public long nowMs() { return clock.get(); }
            @Override public void sleepMs(long millis) { clock.addAndGet(millis); }
        };

        TemplateModel.TemplateDefinition base = buildWhatsAppDeleteTemplate();
        TemplateModel.BatchConfig cfg = new TemplateModel.BatchConfig(
            base.batchConfig.itemSelector,
            5,
            15,
            true,
            Arrays.asList("Guardia", "Cátedra", "Avisos-General", "Clases Gratuitas"),
            "whatsapp_delete_groups:async-recovery:v1",
            base.batchConfig.cleanupSteps
        );
        TemplateModel.TemplateDefinition def = new TemplateModel.TemplateDefinition(
            base.id, base.version, base.expectedPackage, base.description, base.steps,
            base.executionMode, base.defaultVariables, cfg, false, 0L, 0L, base.rawDefinitionJson
        );

        guard.startMonitoring("com.whatsapp");
        TemplateBatchExecutor.BatchReport report = TemplateBatchExecutor.execute(
            new TemplateBatchExecutor.BatchRequest(
                "run-async-recovery", def, Collections.emptyMap(), 5, Collections.emptyList(), false, true
            ),
            new TemplateExecutionEngine(),
            asyncDriver,
            new FlowDeduplicationStore(null),
            guard
        );

        assertEquals("batch_completed", report.status);
        assertEquals(5, report.completed);
        assertEquals(2, report.preconditionSkipped);
        assertEquals(0, report.failed);
        assertEquals(14, report.remaining);
        assertEquals(3, report.individualContactsSkipped);
        assertEquals(28, report.totalDiscovered);
        assertEquals(0, prematureScrollWhileTransition[0]);
        org.junit.Assert.assertTrue(report.toJson().contains("dry_run_skipped_irreversible"));
    }

    @Test
    public void flowConcurrencyGuardAbsorbsNestedDelayedOwnClickBurstWhilePausingOnTouchOrLateClick() {
        FlowConcurrencyGuard guard1 = new FlowConcurrencyGuard();
        guard1.startMonitoring("com.whatsapp");
        guard1.beginOwnClick(1_000L, 900L);
        guard1.endOwnClick(1_050L, true);
        // First immediate child click inside 120ms grace -> absorbed.
        guard1.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
            "com.whatsapp",
            "android.widget.RelativeLayout",
            FlowConcurrencyGuard.DEFAULT_DISPLAY_ID,
            1_065L
        );
        // Second nested/delayed TYPE_VIEW_CLICKED IPC arrives +815ms later (within 1500ms settle window) -> absorbed.
        guard1.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
            "com.whatsapp",
            "android.widget.LinearLayout",
            FlowConcurrencyGuard.DEFAULT_DISPLAY_ID,
            1_865L
        );
        assertEquals(FlowConcurrencyGuard.CheckResult.OK, guard1.checkPreStep(1, true, true, false));
        org.junit.Assert.assertNull(guard1.getPauseDetail());

        // Late TYPE_VIEW_CLICKED past 1500ms settle window MUST pause with concrete evidence.
        guard1.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
            "com.whatsapp",
            "android.widget.LinearLayout",
            FlowConcurrencyGuard.DEFAULT_DISPLAY_ID,
            2_700L
        );
        assertEquals(FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION, guard1.checkPreStep(1, true, true, false));
        assertEquals("view_clicked@display=0:pkg=com.whatsapp", guard1.getConcretePauseReason());
        org.junit.Assert.assertNotNull(guard1.getPauseDetail());

        // Genuine human touch at +200ms (> 120ms ownActionUntilMs) MUST still pause immediately.
        FlowConcurrencyGuard guard2 = new FlowConcurrencyGuard();
        guard2.startMonitoring("com.whatsapp");
        guard2.beginOwnClick(1_000L, 900L);
        guard2.endOwnClick(1_050L, true);
        guard2.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START,
            "com.whatsapp",
            "MotionEvent",
            FlowConcurrencyGuard.DEFAULT_DISPLAY_ID,
            1_250L
        );
        assertEquals(FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION, guard2.checkPreStep(1, true, true, false));
        assertEquals("touch_interaction_start@display=0:pkg=com.whatsapp", guard2.getConcretePauseReason());

        // External click from another package MUST still pause immediately at >120ms.
        FlowConcurrencyGuard guard3 = new FlowConcurrencyGuard();
        guard3.startMonitoring("com.whatsapp");
        guard3.beginOwnClick(1_000L, 900L);
        guard3.endOwnClick(1_050L, true);
        guard3.onExternalAccessibilityEvent(
            FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED,
            "com.android.settings",
            "android.widget.LinearLayout",
            FlowConcurrencyGuard.DEFAULT_DISPLAY_ID,
            1_250L
        );
        assertEquals(FlowConcurrencyGuard.CheckResult.PAUSED_USER_INTERACTION, guard3.checkPreStep(1, true, true, false));
        assertEquals("view_clicked@display=0:pkg=com.android.settings", guard3.getConcretePauseReason());
    }
}
