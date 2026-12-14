package com.autamedica.companion;

import android.os.SystemClock;
import android.view.Display;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Process-scoped coordinator wiring TemplateExecutionEngine, FlowDeduplicationStore (SQLite),
 * AccessibilityControlService, and FlowOverlayController (#1090).
 */
final class TemplateFlowCoordinator {
    private static final long DEFAULT_OVERLAY_TIMEOUT_MS = 180_000L;
    private static final TemplateFlowCoordinator SHARED = new TemplateFlowCoordinator();

    private final TemplateExecutionEngine engine = new TemplateExecutionEngine();
    private final FlowDeduplicationStore dedupStore = new FlowDeduplicationStore(null);
    private final AtomicBoolean runInFlight = new AtomicBoolean(false);
    private final ExecutorService runner = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "autamedica-template-runner");
        t.setDaemon(true);
        return t;
    });

    static TemplateFlowCoordinator shared() {
        return SHARED;
    }

    private TemplateFlowCoordinator() {}

    void attachStorage(FlowDeduplicationStore.Backend backend) {
        dedupStore.attachBackend(backend);
    }

    void onAccessibilityEvent(int eventType, String pkg, String windowClass) {
        engine.onAccessibilityEvent(eventType, pkg, windowClass, SystemClock.uptimeMillis());
    }

    boolean isRunning() {
        return runInFlight.get() || engine.isRunning();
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
        if (!snap.pausedReason.isEmpty() && !"completed".equals(snap.state)) {
            label = label + " — " + snap.pausedReason;
        }
        return label;
    }

    String listTemplatesJson() {
        return engine.listTemplatesJson();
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
            List<TemplateModel.UiNode> nodes = a11y.captureTemplateNodes(displayId, windowId);
            ElementSelectorResolver.StudyCapture capture = ElementSelectorResolver.captureStudyTree(pkg, "", nodes);
            return capture.toJson();
        } catch (Exception error) {
            return "{\"ok\":false,\"error\":" + TemplateModel.JsonUtil.quote(error.getClass().getSimpleName()) + "}";
        }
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
            FlowConcurrencyGuard guard = new FlowConcurrencyGuard();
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
                TemplateModel.TemplateDefinition def = parseDeclarativeTemplate(templateId, args);
                boolean authIrreversible = args.optBoolean("authorized_irreversible", false);
                task = () -> {
                    try {
                        a11y.showFlowOverlay(overlayTimeoutMs, () -> engine.requestStop("overlay_stop_button"));
                        resultHolder[0] = engine.runTemplate(runId, def, driver, guard, authIrreversible);
                    } finally {
                        try {
                            a11y.hideFlowOverlay();
                        } finally {
                            runInFlight.set(false);
                        }
                    }
                };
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

    private static TemplateModel.TemplateDefinition parseDeclarativeTemplate(String templateId, JSONObject args) throws Exception {
        String version = args.optString("template_version", "1.0.0");
        String expectedPkg = args.optString("expected_package", "").trim();
        if (expectedPkg.isEmpty()) {
            throw new IllegalArgumentException("Template '" + templateId + "' requires non-empty 'expected_package'");
        }
        String description = args.optString("description", "Template declarativo enviado por Bridge");
        JSONArray rawSteps = args.optJSONArray("steps");
        if (rawSteps == null || rawSteps.length() == 0) {
            throw new IllegalArgumentException("Template '" + templateId + "' requires non-empty 'steps' array");
        }
        if (rawSteps.length() > 60) {
            throw new IllegalArgumentException("Template max 60 steps");
        }
        List<TemplateModel.TemplateStep> steps = new ArrayList<>();
        for (int i = 0; i < rawSteps.length(); i++) {
            JSONObject s = rawSteps.getJSONObject(i);
            String stepId = s.optString("id", "step_" + i);
            TemplateModel.StepAction action = TemplateModel.StepAction.valueOf(
                s.optString("action", "ASSERT_STATE").trim().toUpperCase(Locale.ROOT)
            );
            TemplateModel.Selector selector = null;
            if (s.has("selector") && !s.isNull("selector")) {
                JSONObject sel = s.getJSONObject("selector");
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
                selector = b.build();
            }
            Float fx = s.has("fallback_x") && !s.isNull("fallback_x") ? (float) s.getDouble("fallback_x") : null;
            Float fy = s.has("fallback_y") && !s.isNull("fallback_y") ? (float) s.getDouble("fallback_y") : null;
            steps.add(new TemplateModel.TemplateStep(
                stepId,
                action,
                selector,
                s.optString("value", ""),
                s.optLong("timeout_ms", 5_000L),
                s.optBoolean("irreversible", false),
                fx,
                fy
            ));
        }
        return new TemplateModel.TemplateDefinition(templateId, version, expectedPkg, description, steps);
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

    private static WhatsAppForwardFlow.UiDriver createAndroidDriver(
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
