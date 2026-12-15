package com.autamedica.companion;

import android.accessibilityservice.AccessibilityService;
import android.app.ActivityOptions;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.Display;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Process-scoped coordinator wiring RuntimeTemplateRegistry, StudySessionRecorder,
 * TemplateExecutionEngine, FlowDeduplicationStore (SQLite), AccessibilityControlService,
 * and FlowOverlayController (#1090, #1098).
 */
final class TemplateFlowCoordinator {
    private static final long DEFAULT_OVERLAY_TIMEOUT_MS = 180_000L;
    private static final TemplateFlowCoordinator SHARED = new TemplateFlowCoordinator();

    private final TemplateExecutionEngine engine = new TemplateExecutionEngine();
    private final RuntimeTemplateRegistry registry = new RuntimeTemplateRegistry();
    private final StudySessionRecorder studyRecorder = new StudySessionRecorder();
    private final FlowDeduplicationStore dedupStore = new FlowDeduplicationStore(null);
    private final AtomicBoolean runInFlight = new AtomicBoolean(false);
    private volatile Context appContext;
    private final ExecutorService runner = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "autamedica-template-runner");
        t.setDaemon(true);
        return t;
    });

    static TemplateFlowCoordinator shared() {
        return SHARED;
    }

    private TemplateFlowCoordinator() {
        for (TemplateModel.TemplateDefinition builtIn : engine.listTemplates()) {
            registry.registerBuiltIn(builtIn);
        }
    }

    void attachContext(Context context) {
        if (context != null) {
            this.appContext = context.getApplicationContext();
        }
    }

    void attachStorage(FlowDeduplicationStore.Backend backend) {
        dedupStore.attachBackend(backend);
        if (backend instanceof RuntimeTemplateRegistry.Backend) {
            registry.attachBackend(
                (RuntimeTemplateRegistry.Backend) backend,
                rawJson -> parseDeclarativeTemplateFromJsonObject(new JSONObject(rawJson), null)
            );
        }
    }

    void onAccessibilityEvent(int eventType, String pkg, String windowClass) {
        onAccessibilityEvent(eventType, pkg, windowClass, FlowConcurrencyGuard.DEFAULT_DISPLAY_ID);
    }

    void onAccessibilityEvent(int eventType, String pkg, String windowClass, int displayId) {
        engine.onAccessibilityEvent(eventType, pkg, windowClass, displayId, SystemClock.uptimeMillis());
    }

    boolean isRunning() {
        return runInFlight.get() || engine.isRunning();
    }

    int getTotalTemplateCount() {
        return registry.totalCount();
    }

    int getRuntimeTemplateCount() {
        return registry.runtimeCount();
    }

    String getUiSummaryLine() {
        TemplateExecutionEngine.RunSnapshot snap = engine.getLastSnapshot();
        if (snap == null || snap.state.isEmpty() || "idle".equals(snap.state)) {
            return "INACTIVO";
        }
        String label = snap.state.toUpperCase(Locale.ROOT);
        if (!snap.templateId.isEmpty()) {
            label = label + " (" + snap.templateId + (snap.currentStep >= 0 ? " #" + snap.currentStep : "") + ")";
        }
        if (!snap.pausedReason.isEmpty() && !"completed".equals(snap.state) && !"batch_completed".equals(snap.state)) {
            label = label + " — " + snap.pausedReason;
        }
        return label;
    }

    String listTemplatesJson() {
        return registry.listJson();
    }

    String getTemplateJson(String id) {
        return registry.getDetailJson(id);
    }

    String exportTemplatesJson(String optionalId) {
        return registry.exportJson(optionalId);
    }

    JSONObject createTemplateFromBridge(JSONObject body) throws Exception {
        boolean overwrite = body.optBoolean("overwrite", false);
        JSONObject defObj = body.has("definition") && body.optJSONObject("definition") != null
            ? body.getJSONObject("definition")
            : body;
        TemplateModel.TemplateDefinition def = parseDeclarativeTemplateFromJsonObject(defObj, null);
        String rawJson = normalizeStoredDefinitionJson(defObj);
        TemplateModel.TemplateDefinition saved =
            registry.create(def, rawJson, overwrite, System.currentTimeMillis());
        return new JSONObject()
            .put("ok", true)
            .put("template", new JSONObject(saved.toSummaryJson()))
            .put("runtimeCount", registry.runtimeCount());
    }

    JSONObject updateTemplateFromBridge(String id, JSONObject body) throws Exception {
        JSONObject defObj = body.has("definition") && body.optJSONObject("definition") != null
            ? body.getJSONObject("definition")
            : body;
        TemplateModel.TemplateDefinition def = parseDeclarativeTemplateFromJsonObject(defObj, id);
        String rawJson = normalizeStoredDefinitionJson(defObj);
        TemplateModel.TemplateDefinition saved =
            registry.update(id, def, rawJson, System.currentTimeMillis());
        return new JSONObject()
            .put("ok", true)
            .put("template", new JSONObject(saved.toSummaryJson()))
            .put("runtimeCount", registry.runtimeCount());
    }

    JSONObject deleteTemplateFromBridge(String id) throws Exception {
        registry.delete(id);
        return new JSONObject()
            .put("ok", true)
            .put("deletedId", TemplateModel.safe(id).trim())
            .put("runtimeCount", registry.runtimeCount());
    }

    String importTemplatesFromBridge(JSONObject body) throws Exception {
        boolean overwrite = body.optBoolean("overwrite", false);
        JSONArray arr = body.optJSONArray("templates");
        if (arr == null || arr.length() == 0) {
            throw new RuntimeTemplateRegistry.RegistryException(
                400, "empty_import", "Import requires a non-empty 'templates' array."
            );
        }
        List<RuntimeTemplateRegistry.ImportItem> items = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.getJSONObject(i);
            TemplateModel.TemplateDefinition def = parseDeclarativeTemplateFromJsonObject(obj, null);
            items.add(new RuntimeTemplateRegistry.ImportItem(def, normalizeStoredDefinitionJson(obj)));
        }
        return registry.importAll(items, overwrite, System.currentTimeMillis());
    }

    boolean isStudySessionActive() {
        return studyRecorder.isActive();
    }

    void onStudyUserAction(
            String action,
            String pkg,
            String className,
            String viewId,
            int[] bounds,
            int textLen,
            int descLen) {
        studyRecorder.recordUserAction(action, pkg, className, viewId, bounds, textLen, descLen, System.currentTimeMillis());
    }

    String getChainStatusJson() {
        return engine.getLastSnapshot().toJson();
    }

    JSONObject startChainFromBridge(JSONObject args) throws Exception {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        if (a11y == null) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "accessibility_unavailable")
                .put("error", "Accesibilidad desactivada; no se reactiva automáticamente (compatibilidad #1086).");
        }
        if (!runInFlight.compareAndSet(false, true)) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "already_running")
                .put("error", "Ya hay un flujo de templates o cadena en ejecución.");
        }
        boolean handoffSucceeded = false;
        try {
            String chainRunId = "chain-" + UUID.randomUUID().toString().substring(0, 8);
            TemplateModel.ChainDefinition chain = parseChainDefinition(args);
            Set<String> authorizedPhases = new LinkedHashSet<>(readStringList(args, "authorized_phases"));
            boolean authorizedIrreversible = args.optBoolean("authorized_irreversible", false);
            boolean dryRun = args.optBoolean("dry_run", false);
            int displayId = args.optInt("display_id", Display.DEFAULT_DISPLAY);
            int windowId = args.optInt("window_id", -1);
            long overlayTimeoutMs = Math.max(10_000L, Math.min(600_000L,
                args.optLong("keep_screen_on_ms", DEFAULT_OVERLAY_TIMEOUT_MS)));
            boolean sync = args.optBoolean("sync", true);

            WhatsAppForwardFlow.UiDriver driver = createAndroidDriver(a11y, displayId, windowId);
            FlowConcurrencyGuard guard = new FlowConcurrencyGuard(displayId);
            TemplateExecutionEngine.RunSnapshot[] holder = new TemplateExecutionEngine.RunSnapshot[1];
            Runnable task = () -> {
                try {
                    a11y.showFlowOverlay(overlayTimeoutMs, () -> engine.requestStop("overlay_stop_button"));
                    holder[0] = engine.runChain(
                        chainRunId, chain, registry, authorizedPhases, authorizedIrreversible, dryRun,
                        driver, dedupStore, guard
                    );
                } finally {
                    try { a11y.hideFlowOverlay(); } finally { runInFlight.set(false); }
                }
            };
            if (sync) {
                handoffSucceeded = true;
                task.run();
                return new JSONObject((holder[0] != null ? holder[0] : engine.getLastSnapshot()).toJson());
            }
            runner.execute(task);
            handoffSucceeded = true;
            return new JSONObject().put("ok", true).put("chainRunId", chainRunId).put("state", "started");
        } finally {
            if (!handoffSucceeded) runInFlight.set(false);
        }
    }

    JSONObject resumeChainFromBridge(JSONObject args) throws Exception {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        if (a11y == null) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "accessibility_unavailable")
                .put("error", "Accesibilidad desactivada; no se reactiva automáticamente (compatibilidad #1086).");
        }
        String chainRunId = args.optString("chain_run_id", "").trim();
        if (chainRunId.isEmpty()) {
            throw new RuntimeTemplateRegistry.RegistryException(
                400, "chain_run_id_required", "resume requires non-empty chain_run_id."
            );
        }
        if (!runInFlight.compareAndSet(false, true)) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "already_running")
                .put("error", "Ya hay un flujo de templates o cadena en ejecución.");
        }
        boolean handoffSucceeded = false;
        try {
            Set<String> extraAuth = new LinkedHashSet<>(readStringList(args, "authorized_phases"));
            Map<String, String> extraVars = readStringMap(args, "variables");
            int displayId = args.optInt("display_id", Display.DEFAULT_DISPLAY);
            int windowId = args.optInt("window_id", -1);
            long overlayTimeoutMs = Math.max(10_000L, Math.min(600_000L,
                args.optLong("keep_screen_on_ms", DEFAULT_OVERLAY_TIMEOUT_MS)));
            boolean sync = args.optBoolean("sync", true);

            WhatsAppForwardFlow.UiDriver driver = createAndroidDriver(a11y, displayId, windowId);
            FlowConcurrencyGuard guard = new FlowConcurrencyGuard(displayId);
            TemplateExecutionEngine.RunSnapshot[] holder = new TemplateExecutionEngine.RunSnapshot[1];
            Runnable task = () -> {
                try {
                    a11y.showFlowOverlay(overlayTimeoutMs, () -> engine.requestStop("overlay_stop_button"));
                    holder[0] = engine.resumeChain(
                        chainRunId, extraAuth, extraVars, registry, driver, dedupStore, guard
                    );
                } finally {
                    try { a11y.hideFlowOverlay(); } finally { runInFlight.set(false); }
                }
            };
            if (sync) {
                handoffSucceeded = true;
                task.run();
                return new JSONObject((holder[0] != null ? holder[0] : engine.getLastSnapshot()).toJson());
            }
            runner.execute(task);
            handoffSucceeded = true;
            return new JSONObject().put("ok", true).put("chainRunId", chainRunId).put("state", "resumed");
        } finally {
            if (!handoffSucceeded) runInFlight.set(false);
        }
    }

    private static TemplateModel.ChainDefinition parseChainDefinition(JSONObject args) throws Exception {
        String id = args.optString("chain_id", args.optString("id", "runtime_chain")).trim();
        String version = args.optString("version", "1.0.0").trim();
        String description = args.optString("description", "");
        Map<String, String> initialVars = readStringMap(args, "variables");
        JSONArray rawPhases = args.optJSONArray("phases");
        if (rawPhases == null || rawPhases.length() == 0) {
            throw new RuntimeTemplateRegistry.RegistryException(
                400, "phases_required", "Chain requires non-empty 'phases' array."
            );
        }
        if (rawPhases.length() > 30) {
            throw new RuntimeTemplateRegistry.RegistryException(
                400, "too_many_phases", "Chain max 30 phases."
            );
        }
        List<TemplateModel.ChainPhase> phases = new ArrayList<>();
        for (int i = 0; i < rawPhases.length(); i++) {
            JSONObject p = rawPhases.getJSONObject(i);
            String phaseId = p.optString("phase_id", p.optString("id", "phase_" + i)).trim();
            String templateId = p.optString("template_id", "").trim();
            TemplateModel.TemplateDefinition inlineDef = p.has("definition") && p.optJSONObject("definition") != null
                ? parseDeclarativeTemplateFromJsonObject(p.getJSONObject("definition"), null)
                : null;
            phases.add(new TemplateModel.ChainPhase(
                phaseId,
                templateId,
                inlineDef,
                p.optString("open_package", "").trim(),
                readStringMap(p, "input_bindings"),
                readStringList(p, "export_variables"),
                p.optBoolean("requires_explicit_authorization", false),
                p.optInt("batch_size", 0),
                readStringList(p, "exclusions"),
                p.optLong("launch_timeout_ms", 5_000L)
            ));
        }
        return new TemplateModel.ChainDefinition(id, version, description, phases, initialVars);
    }

    String getRunStatusJson() {
        return engine.getLastSnapshot().toJson();
    }

    boolean stopActiveRun(String source) {
        boolean requested = engine.requestStop(source);
        if (requested) {
            AccessibilityControlService a11y = AccessibilityControlService.getInstance();
            if (a11y != null) {
                a11y.hideFlowOverlay();
            }
        }
        return requested;
    }

    String captureStudyModeJson(int displayId, int windowId) {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        if (a11y == null) {
            return "{\"ok\":false,\"reason\":\"accessibility_unavailable\"}";
        }
        try {
            String pkg = a11y.getActivePackageOnTarget(displayId, windowId);
            String winCls = extractWindowClass(a11y.getActiveWindowSignatureOnTarget(displayId, windowId));
            List<TemplateModel.UiNode> nodes = a11y.captureTemplateNodes(displayId, windowId);
            ElementSelectorResolver.StudyCapture capture = ElementSelectorResolver.captureStudyTree(
                pkg, winCls, displayId, windowId, System.currentTimeMillis(), nodes
            );
            return capture.toJson();
        } catch (Exception error) {
            return "{\"ok\":false,\"error\":" + TemplateModel.JsonUtil.quote(error.getClass().getSimpleName()) + "}";
        }
    }

    String startStudySession(JSONObject args) {
        String name = args.optString("name", "study_session");
        String targetPkg = args.optString("target_package", "");
        return studyRecorder.startSession(name, targetPkg, System.currentTimeMillis());
    }

    String captureStudySessionSnapshot(JSONObject args) {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        if (a11y == null) {
            return "{\"ok\":false,\"reason\":\"accessibility_unavailable\"}";
        }
        int displayId = args.optInt("display_id", Display.DEFAULT_DISPLAY);
        int windowId = args.optInt("window_id", -1);
        String note = args.optString("note", "");
        try {
            String pkg = a11y.getActivePackageOnTarget(displayId, windowId);
            String winCls = extractWindowClass(a11y.getActiveWindowSignatureOnTarget(displayId, windowId));
            List<TemplateModel.UiNode> nodes = a11y.captureTemplateNodes(displayId, windowId);
            return studyRecorder.recordSnapshot(
                displayId, windowId, pkg, winCls, nodes, note, System.currentTimeMillis()
            );
        } catch (IllegalStateException stateErr) {
            return "{\"ok\":false,\"reason\":" + TemplateModel.JsonUtil.quote(stateErr.getMessage()) + "}";
        } catch (Exception error) {
            return "{\"ok\":false,\"error\":" + TemplateModel.JsonUtil.quote(error.getClass().getSimpleName()) + "}";
        }
    }

    String getStudySessionJson() {
        return studyRecorder.getCurrentSessionJson();
    }

    String stopStudySessionJson() {
        return studyRecorder.stopSessionJson(System.currentTimeMillis());
    }

    String listDedupJson(String flowId, int limit) {
        List<FlowDeduplicationStore.DeliveryRecord> records = dedupStore.listByFlow(flowId, limit);
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < records.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(records.get(i).toJson());
        }
        sb.append(']');
        return "{\"ok\":true,\"totalCount\":" + dedupStore.countAll()
            + ",\"returnedCount\":" + records.size()
            + ",\"records\":" + sb + "}";
    }

    int clearDedup(String flowId, boolean all) {
        return dedupStore.clearScoped(flowId, all);
    }

    int getDedupCount() {
        return dedupStore.countAll();
    }

    JSONObject startRunByIdFromBridge(String templateId, JSONObject args) throws Exception {
        String safeId = TemplateModel.safe(templateId).trim();
        if (safeId.isEmpty()) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "template_id_required");
        }
        TemplateModel.TemplateDefinition registered = registry.get(safeId);
        if (registered == null) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "template_not_found")
                .put("error", "Template '" + safeId + "' is not registered.");
        }
        JSONObject copy = new JSONObject(args == null ? "{}" : args.toString());
        copy.put("template_id", safeId);
        return startRunFromBridge(copy);
    }

    JSONObject startRunFromBridge(JSONObject args) throws Exception {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        if (a11y == null) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "accessibility_unavailable")
                .put("error", "Accesibilidad desactivada; no se reactiva automáticamente (compatibilidad #1086).");
        }
        if (!runInFlight.compareAndSet(false, true)) {
            return new JSONObject()
                .put("ok", false)
                .put("reason", "already_running")
                .put("error", "Ya hay un flujo de templates en ejecución.");
        }

        boolean handoffSucceeded = false;
        try {
            String runId = "run-" + UUID.randomUUID().toString().substring(0, 8);
            String templateId = args.optString("template_id", WhatsAppForwardFlow.TEMPLATE_ID).trim();
            int displayId = args.optInt("display_id", Display.DEFAULT_DISPLAY);
            int windowId = args.optInt("window_id", -1);
            long overlayTimeoutMs = Math.max(10_000L, Math.min(600_000L,
                args.optLong("keep_screen_on_ms", DEFAULT_OVERLAY_TIMEOUT_MS)));
            boolean sync = args.optBoolean("sync", true);

            WhatsAppForwardFlow.UiDriver driver = createAndroidDriver(a11y, displayId, windowId);
            FlowConcurrencyGuard guard = new FlowConcurrencyGuard(displayId);
            TemplateExecutionEngine.RunSnapshot[] resultHolder = new TemplateExecutionEngine.RunSnapshot[1];

            Runnable task;
            if (WhatsAppForwardFlow.TEMPLATE_ID.equals(templateId)) {
                WhatsAppForwardFlow.ForwardRequest req = parseForwardRequest(runId, args);
                task = () -> {
                    try {
                        a11y.showFlowOverlay(overlayTimeoutMs, () -> engine.requestStop("overlay_stop_button"));
                        resultHolder[0] = engine.runWhatsAppForward(req, driver, dedupStore, guard);
                    } finally {
                        try {
                            a11y.hideFlowOverlay();
                        } finally {
                            runInFlight.set(false);
                        }
                    }
                };
            } else {
                TemplateModel.TemplateDefinition registered = registry.get(templateId);
                TemplateModel.TemplateDefinition def = (registered != null && !registered.builtIn && !args.has("steps"))
                    ? registered
                    : parseDeclarativeTemplateFromJsonObject(args, templateId);
                boolean authIrreversible = args.optBoolean("authorized_irreversible",
                    args.optBoolean("authorized_to_execute", false));
                boolean dryRun = args.optBoolean("dry_run", false);

                if (def.isBatchMode()) {
                    Map<String, String> vars = readStringMap(args, "variables");
                    int batchSizeOverride = args.optInt("batch_size", args.optInt("batch_limit", 0));
                    List<String> extraExclusions = readStringList(args, "exclusions");
                    TemplateBatchExecutor.BatchRequest batchReq = new TemplateBatchExecutor.BatchRequest(
                        runId, def, vars, batchSizeOverride, extraExclusions, authIrreversible, dryRun
                    );
                    task = () -> {
                        try {
                            a11y.showFlowOverlay(overlayTimeoutMs, () -> engine.requestStop("overlay_stop_button"));
                            resultHolder[0] = engine.runBatchTemplate(batchReq, driver, dedupStore, guard);
                        } finally {
                            try {
                                a11y.hideFlowOverlay();
                            } finally {
                                runInFlight.set(false);
                            }
                        }
                    };
                } else {
                    Map<String, String> vars = readStringMap(args, "variables");
                    task = () -> {
                        try {
                            a11y.showFlowOverlay(overlayTimeoutMs, () -> engine.requestStop("overlay_stop_button"));
                            resultHolder[0] = engine.runTemplate(
                                runId, def, vars, driver, guard, authIrreversible, dryRun
                            );
                        } finally {
                            try {
                                a11y.hideFlowOverlay();
                            } finally {
                                runInFlight.set(false);
                            }
                        }
                    };
                }
            }

            if (sync) {
                handoffSucceeded = true;
                task.run();
                TemplateExecutionEngine.RunSnapshot snap = resultHolder[0] != null
                    ? resultHolder[0]
                    : engine.getLastSnapshot();
                return new JSONObject(snap.toJson());
            }
            runner.execute(task);
            handoffSucceeded = true;
            return new JSONObject()
                .put("ok", true)
                .put("runId", runId)
                .put("templateId", templateId)
                .put("state", "started");
        } finally {
            if (!handoffSucceeded) {
                runInFlight.set(false);
            }
        }
    }

    private static WhatsAppForwardFlow.ForwardRequest parseForwardRequest(String runId, JSONObject args) {
        String flowId = args.optString("flow_id", WhatsAppForwardFlow.TEMPLATE_ID);
        String sourceChat = args.optString("source_chat", "");
        String messageHint = args.optString("message_hint", "");
        String contentHash = args.optString("content_hash", "");
        List<String> targets = readStringList(args, "target_groups");
        List<String> exclusions = readStringList(args, "exclusions");
        boolean sendToAll = args.optBoolean("send_to_all", targets.isEmpty());
        int batchLimit = args.optInt("batch_limit", WhatsAppForwardFlow.MAX_WHATSAPP_BATCH_SIZE);
        boolean authorizedToSend = args.optBoolean("authorized_to_send",
            args.optBoolean("authorized_irreversible", false));
        int maxScrolls = args.optInt("max_scrolls", 15);
        return new WhatsAppForwardFlow.ForwardRequest(
            runId, flowId, sourceChat, messageHint, contentHash,
            targets, sendToAll, exclusions, batchLimit, authorizedToSend, maxScrolls
        );
    }

    private static String normalizeStoredDefinitionJson(JSONObject defObj) throws Exception {
        JSONObject clean = new JSONObject(defObj.toString());
        clean.remove("overwrite");
        clean.remove("definition");
        if (!clean.has("id") && clean.has("template_id")) {
            clean.put("id", clean.optString("template_id", ""));
        }
        return clean.toString();
    }

    private static TemplateModel.TemplateDefinition parseDeclarativeTemplateFromJsonObject(
            JSONObject args,
            String idOverride) throws Exception {
        String templateId = TemplateModel.safe(idOverride).trim();
        if (templateId.isEmpty()) {
            templateId = args.optString("id", args.optString("template_id", "")).trim();
        }
        String version = args.optString("version", args.optString("template_version", "1.0.0")).trim();
        String expectedPkg = args.optString("expected_package", "").trim();
        String description = args.optString("description", "Template declarativo creado en runtime");
        String executionMode = args.optString("execution_mode", TemplateModel.TemplateDefinition.MODE_DECLARATIVE_STEPS);
        Map<String, String> defaultVars = readStringMap(args, "variables");

        TemplateModel.BatchConfig batchConfig = null;
        if (args.has("batch_config") && !args.isNull("batch_config")) {
            JSONObject bc = args.getJSONObject("batch_config");
            TemplateModel.Selector itemSel = bc.has("item_selector") && !bc.isNull("item_selector")
                ? parseSelector(bc.getJSONObject("item_selector"))
                : null;
            List<TemplateModel.TemplateStep> cleanupSteps = new ArrayList<>();
            JSONArray rawCleanup = bc.optJSONArray("cleanup_steps");
            if (rawCleanup != null) {
                for (int i = 0; i < rawCleanup.length(); i++) {
                    cleanupSteps.add(parseStep(rawCleanup.getJSONObject(i), i));
                }
            }
            batchConfig = new TemplateModel.BatchConfig(
                itemSel,
                bc.optInt("batch_size", 5),
                bc.optInt("max_scrolls", 15),
                bc.optBoolean("require_group_only", false),
                readStringList(bc, "default_exclusions"),
                bc.optString("dedup_scope", ""),
                cleanupSteps
            );
        }

        JSONArray rawSteps = args.optJSONArray("steps");
        List<TemplateModel.TemplateStep> steps = new ArrayList<>();
        if (rawSteps != null) {
            if (rawSteps.length() > RuntimeTemplateRegistry.MAX_STEPS) {
                throw new RuntimeTemplateRegistry.RegistryException(
                    400, "too_many_steps", "Template max " + RuntimeTemplateRegistry.MAX_STEPS + " steps."
                );
            }
            for (int i = 0; i < rawSteps.length(); i++) {
                steps.add(parseStep(rawSteps.getJSONObject(i), i));
            }
        }

        return new TemplateModel.TemplateDefinition(
            templateId, version, expectedPkg, description, steps,
            executionMode, defaultVars, batchConfig, false, 0L, 0L, ""
        );
    }

    private static TemplateModel.TemplateStep parseStep(JSONObject s, int index) throws Exception {
        String stepId = s.optString("id", "step_" + index);
        String rawAction = s.optString("action", "ASSERT_STATE").trim().toUpperCase(Locale.ROOT);
        TemplateModel.StepAction action;
        try {
            action = TemplateModel.StepAction.valueOf(rawAction);
        } catch (IllegalArgumentException badAction) {
            throw new RuntimeTemplateRegistry.RegistryException(
                400, "invalid_step_action", "Unknown step action '" + rawAction + "' at step " + stepId
            );
        }
        TemplateModel.Selector selector = s.has("selector") && !s.isNull("selector")
            ? parseSelector(s.getJSONObject("selector"))
            : null;
        List<TemplateModel.Selector> selectorAnyOf = parseSelectorList(s.optJSONArray("selector_any_of"));
        List<TemplateModel.Selector> preAssertAnyOf = parseSelectorList(s.optJSONArray("pre_assert_any_of"));
        TemplateModel.Selector postAssertGone = s.has("post_assert_gone") && !s.isNull("post_assert_gone")
            ? parseSelector(s.getJSONObject("post_assert_gone"))
            : null;
        String rawPolicy = s.optString("on_precondition_fail", "PAUSE_RUN").trim().toUpperCase(Locale.ROOT);
        TemplateModel.OnFailurePolicy policy = "SKIP_ITEM".equals(rawPolicy)
            ? TemplateModel.OnFailurePolicy.SKIP_ITEM
            : TemplateModel.OnFailurePolicy.PAUSE_RUN;

        Float fx = s.has("fallback_x") && !s.isNull("fallback_x") ? (float) s.getDouble("fallback_x") : null;
        Float fy = s.has("fallback_y") && !s.isNull("fallback_y") ? (float) s.getDouble("fallback_y") : null;
        return new TemplateModel.TemplateStep(
            stepId, action, selector, selectorAnyOf, preAssertAnyOf, postAssertGone, policy,
            s.optString("save_as", ""),
            s.optString("value", ""),
            s.optLong("timeout_ms", 5_000L),
            s.optBoolean("irreversible", false),
            fx, fy
        );
    }

    private static List<TemplateModel.Selector> parseSelectorList(JSONArray arr) throws Exception {
        if (arr == null || arr.length() == 0) return Collections.emptyList();
        List<TemplateModel.Selector> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject selObj = arr.optJSONObject(i);
            if (selObj != null) out.add(parseSelector(selObj));
        }
        return out;
    }

    private static TemplateModel.Selector parseSelector(JSONObject sel) {
        TemplateModel.Selector.Builder b = TemplateModel.Selector.builder()
            .viewId(sel.optString("view_id", ""))
            .textEquals(sel.optString("text_equals", ""))
            .textContains(sel.optString("text_contains", ""))
            .contentDescContains(sel.optString("content_desc_contains", ""))
            .className(sel.optString("class_name", ""))
            .subtitleContains(sel.optString("subtitle_contains", ""));
        if (sel.has("require_visible")) b.requireVisible(sel.optBoolean("require_visible"));
        if (sel.has("require_enabled")) b.requireEnabled(sel.optBoolean("require_enabled"));
        if (sel.has("require_selected")) b.requireSelected(sel.optBoolean("require_selected"));
        if (sel.has("require_checked")) b.requireChecked(sel.optBoolean("require_checked"));
        return b.build();
    }

    private static List<String> readStringList(JSONObject args, String key) {
        if (!args.has(key) || args.isNull(key)) return Collections.emptyList();
        JSONArray arr = args.optJSONArray(key);
        if (arr == null) return Collections.emptyList();
        List<String> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            String item = arr.optString(i, "").trim();
            if (!item.isEmpty()) out.add(item);
        }
        return out;
    }

    private static Map<String, String> readStringMap(JSONObject args, String key) {
        if (!args.has(key) || args.isNull(key)) return Collections.emptyMap();
        JSONObject obj = args.optJSONObject(key);
        if (obj == null) return Collections.emptyMap();
        Map<String, String> out = new LinkedHashMap<>();
        Iterator<String> keys = obj.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            if (k != null && !k.trim().isEmpty()) {
                out.put(k.trim(), obj.optString(k, ""));
            }
        }
        return out;
    }

    private static String extractWindowClass(String sig) {
        String safe = TemplateModel.safe(sig);
        int idx = safe.lastIndexOf('#');
        return idx >= 0 && idx + 1 < safe.length() ? safe.substring(idx + 1) : "";
    }

    private WhatsAppForwardFlow.UiDriver createAndroidDriver(
            AccessibilityControlService a11y,
            int displayId,
            int windowId) {
        return new WhatsAppForwardFlow.UiDriver() {
            @Override public List<TemplateModel.UiNode> captureNodes() {
                try {
                    return a11y.captureTemplateNodes(displayId, windowId);
                } catch (Exception ignored) {
                    return Collections.emptyList();
                }
            }

            @Override public String getActivePackage() {
                try {
                    return a11y.getActivePackageOnTarget(displayId, windowId);
                } catch (Exception ignored) {
                    return "";
                }
            }

            @Override public String getActiveWindowSignature() {
                try {
                    return a11y.getActiveWindowSignatureOnTarget(displayId, windowId);
                } catch (Exception ignored) {
                    return getActivePackage();
                }
            }

            @Override public boolean isAccessibilityConnected() {
                return AccessibilityControlService.isConnected();
            }

            @Override public boolean isScreenInteractive() {
                return a11y.isScreenInteractive();
            }

            @Override public boolean isDeviceLocked() {
                return a11y.isDeviceLocked();
            }

            @Override public boolean clickNode(TemplateModel.UiNode node) {
                return node != null && a11y.clickTemplateNodePath(node.path, displayId, windowId);
            }

            @Override public boolean longClickNode(TemplateModel.UiNode node) {
                return node != null && a11y.longClickTemplateNodePath(node.path, displayId, windowId);
            }

            @Override public boolean setText(TemplateModel.UiNode node, String value) {
                return node != null && a11y.setTextTemplateNodePath(node.path, value, displayId, windowId);
            }

            @Override public boolean scrollForward() {
                return a11y.scrollTemplateDirection(true, displayId, windowId);
            }

            @Override public boolean scrollBackward() {
                return a11y.scrollTemplateDirection(false, displayId, windowId);
            }

            @Override public boolean scrollForwardForItem(String itemViewId) {
                return a11y.scrollTemplateDirection(true, itemViewId, displayId, windowId);
            }

            @Override public boolean scrollBackwardForItem(String itemViewId) {
                return a11y.scrollTemplateDirection(false, itemViewId, displayId, windowId);
            }

            @Override public boolean pressBack() {
                try {
                    return a11y.globalAction(AccessibilityService.GLOBAL_ACTION_BACK);
                } catch (Exception ignored) {
                    return false;
                }
            }

            @Override public boolean openApp(String packageName) {
                Context ctx = AccessibilityControlService.getInstance();
                if (ctx == null) ctx = appContext;
                if (ctx == null || packageName == null || !packageName.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")) {
                    return false;
                }
                try {
                    Intent intent = ctx.getPackageManager().getLaunchIntentForPackage(packageName);
                    if (intent == null) return false;
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (displayId > 0 && Build.VERSION.SDK_INT >= 26) {
                        ActivityOptions opts = ActivityOptions.makeBasic();
                        opts.setLaunchDisplayId(displayId);
                        ctx.startActivity(intent, opts.toBundle());
                    } else {
                        ctx.startActivity(intent);
                    }
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }

            @Override public boolean openUrl(String url) {
                Context ctx = AccessibilityControlService.getInstance();
                if (ctx == null) ctx = appContext;
                if (ctx == null || url == null || url.length() > 2048) return false;
                try {
                    Uri uri = Uri.parse(url);
                    String scheme = uri.getScheme();
                    if (!"https".equals(scheme) && !"http".equals(scheme) && !"whatsapp".equals(scheme)) {
                        return false;
                    }
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(intent);
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }

            @Override public boolean tapCoordinate(float x, float y) {
                return a11y.tapTemplateCoordinate(x, y, displayId);
            }

            @Override public long nowMs() {
                return SystemClock.uptimeMillis();
            }

            @Override public void sleepMs(long millis) {
                try {
                    Thread.sleep(Math.max(0L, millis));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                }
            }
        };
    }
}
