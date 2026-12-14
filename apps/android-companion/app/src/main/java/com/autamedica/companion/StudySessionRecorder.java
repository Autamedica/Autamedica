package com.autamedica.companion;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Pure-Java thread-safe multi-screen Audit/Study session recorder (#1098, #1100).
 *
 * - Strictly delegates every snapshot to ElementSelectorResolver.captureStudyTree()
 *   so PII redaction is fail-closed across every app and screen.
 * - Automatically records structural user interactions (type, package, class, viewId,
 *   bounds, text lengths — ZERO raw text/PII) as candidate template steps.
 */
final class StudySessionRecorder {
    static final int MAX_SCREENS = 40;
    static final int MAX_ACTIONS = 200;

    private static final String[] IME_KEYWORDS = {
        "inputmethod", "gboard", "latin", "swiftkey", "honeyboard", "sogou", "baidu"
    };

    static final class ScreenSnapshot {
        final int index;
        final String note;
        final ElementSelectorResolver.StudyCapture capture;

        ScreenSnapshot(int index, String note, ElementSelectorResolver.StudyCapture capture) {
            this.index = index;
            this.note = TemplateModel.safe(note).trim();
            this.capture = capture;
        }

        String toJson() {
            return "{\"index\":" + index
                + ",\"note\":" + TemplateModel.JsonUtil.quote(note)
                + ",\"capture\":" + capture.toJson()
                + "}";
        }
    }

    static final class RecordedAction {
        final int index;
        final long timestampMs;
        final String action;
        final String packageName;
        final String className;
        final String viewId;
        final int[] bounds;
        final int textLen;
        final int contentDescLen;

        RecordedAction(
                int index,
                long timestampMs,
                String action,
                String packageName,
                String className,
                String viewId,
                int[] bounds,
                int textLen,
                int contentDescLen) {
            this.index = index;
            this.timestampMs = timestampMs;
            this.action = TemplateModel.safe(action).trim();
            this.packageName = TemplateModel.safe(packageName).trim();
            this.className = TemplateModel.safe(className).trim();
            this.viewId = TemplateModel.safe(viewId).trim();
            this.bounds = (bounds != null && bounds.length == 4)
                ? new int[]{bounds[0], bounds[1], bounds[2], bounds[3]}
                : new int[]{0, 0, 0, 0};
            this.textLen = Math.max(0, textLen);
            this.contentDescLen = Math.max(0, contentDescLen);
        }

        String toJson() {
            return "{\"index\":" + index
                + ",\"timestampMs\":" + timestampMs
                + ",\"action\":" + TemplateModel.JsonUtil.quote(action)
                + ",\"package\":" + TemplateModel.JsonUtil.quote(packageName)
                + ",\"class\":" + TemplateModel.JsonUtil.quote(className)
                + ",\"viewId\":" + TemplateModel.JsonUtil.quote(viewId)
                + ",\"bounds\":" + TemplateModel.JsonUtil.intArray(bounds)
                + ",\"textLen\":" + textLen
                + ",\"contentDescLen\":" + contentDescLen
                + ",\"piiRedacted\":true"
                + "}";
        }

        String toSuggestedStepJson() {
            String mappedAction;
            if ("LONG_CLICK".equals(action)) {
                mappedAction = "LONG_CLICK";
            } else if ("SCROLL".equals(action)) {
                mappedAction = "SCROLL_FORWARD";
            } else if ("TEXT_CHANGED".equals(action)) {
                mappedAction = "SET_TEXT";
            } else {
                mappedAction = "CLICK";
            }
            StringBuilder sel = new StringBuilder("{");
            boolean first = true;
            if (!viewId.isEmpty()) {
                sel.append("\"view_id\":").append(TemplateModel.JsonUtil.quote(viewId));
                first = false;
            }
            if (!className.isEmpty()) {
                if (!first) sel.append(',');
                sel.append("\"class_name\":").append(TemplateModel.JsonUtil.quote(className));
                first = false;
            }
            if (!first) sel.append(',');
            sel.append("\"require_visible\":true}");

            StringBuilder out = new StringBuilder("{");
            out.append("\"id\":").append(TemplateModel.JsonUtil.quote("recorded_step_" + index));
            out.append(",\"action\":").append(TemplateModel.JsonUtil.quote(mappedAction));
            if (!"SCROLL_FORWARD".equals(mappedAction)) {
                out.append(",\"selector\":").append(sel);
            }
            if ("SET_TEXT".equals(mappedAction)) {
                out.append(",\"value\":").append(TemplateModel.JsonUtil.quote("{{input_" + index + "}}"));
            }
            out.append(",\"timeout_ms\":3000}");
            return out.toString();
        }
    }

    private final Object lock = new Object();
    private volatile boolean active;
    private String sessionId = "";
    private String name = "";
    private String targetPackage = "";
    private long startedAtMs;
    private long finishedAtMs;
    private final List<ScreenSnapshot> screens = new ArrayList<>();
    private final List<RecordedAction> actions = new ArrayList<>();

    boolean isActive() {
        return active;
    }

    String startSession(String sessionName, String pkg, long nowMs) {
        synchronized (lock) {
            sessionId = "study-" + UUID.randomUUID().toString().substring(0, 8);
            name = TemplateModel.safe(sessionName).trim();
            targetPackage = TemplateModel.safe(pkg).trim();
            active = true;
            startedAtMs = nowMs;
            finishedAtMs = 0L;
            screens.clear();
            actions.clear();
            return toJsonLocked();
        }
    }

    String recordSnapshot(
            int displayId,
            int windowId,
            String packageName,
            String windowClass,
            List<TemplateModel.UiNode> nodes,
            String note,
            long nowMs) {
        synchronized (lock) {
            if (!active) {
                throw new IllegalStateException("study_session_not_active");
            }
            if (screens.size() >= MAX_SCREENS) {
                throw new IllegalStateException("study_session_max_screens_reached");
            }
            ElementSelectorResolver.StudyCapture capture = ElementSelectorResolver.captureStudyTree(
                packageName, windowClass, displayId, windowId, nowMs, nodes
            );
            ScreenSnapshot snapshot = new ScreenSnapshot(screens.size(), note, capture);
            screens.add(snapshot);
            return "{\"ok\":true,\"sessionId\":" + TemplateModel.JsonUtil.quote(sessionId)
                + ",\"screenCount\":" + screens.size()
                + ",\"actionCount\":" + actions.size()
                + ",\"screen\":" + snapshot.toJson()
                + "}";
        }
    }

    void recordUserAction(
            String action,
            String packageName,
            String className,
            String viewId,
            int[] bounds,
            int textLen,
            int descLen,
            long nowMs) {
        if (!active) return;
        String pkg = TemplateModel.safe(packageName).trim();
        if (shouldIgnorePackage(pkg)) return;
        synchronized (lock) {
            if (!active || actions.size() >= MAX_ACTIONS) return;
            actions.add(new RecordedAction(
                actions.size(), nowMs, action, pkg, className, viewId, bounds, textLen, descLen
            ));
        }
    }

    String getCurrentSessionJson() {
        synchronized (lock) {
            return toJsonLocked();
        }
    }

    String stopSessionJson(long nowMs) {
        synchronized (lock) {
            active = false;
            finishedAtMs = nowMs;
            return toJsonLocked();
        }
    }

    private static boolean shouldIgnorePackage(String pkg) {
        if (pkg.isEmpty()) return true;
        String lower = pkg.toLowerCase(java.util.Locale.ROOT);
        if (lower.startsWith("com.autamedica.companion")) return true;
        for (String ime : IME_KEYWORDS) {
            if (lower.contains(ime)) return true;
        }
        return false;
    }

    private String toJsonLocked() {
        StringBuilder screensSb = new StringBuilder("[");
        for (int i = 0; i < screens.size(); i++) {
            if (i > 0) screensSb.append(',');
            screensSb.append(screens.get(i).toJson());
        }
        screensSb.append(']');

        StringBuilder actionsSb = new StringBuilder("[");
        StringBuilder suggestedSb = new StringBuilder("[");
        for (int i = 0; i < actions.size(); i++) {
            if (i > 0) {
                actionsSb.append(',');
                suggestedSb.append(',');
            }
            actionsSb.append(actions.get(i).toJson());
            suggestedSb.append(actions.get(i).toSuggestedStepJson());
        }
        actionsSb.append(']');
        suggestedSb.append(']');

        return "{\"ok\":true"
            + ",\"studyMode\":true"
            + ",\"piiRedacted\":true"
            + ",\"sessionId\":" + TemplateModel.JsonUtil.quote(sessionId)
            + ",\"name\":" + TemplateModel.JsonUtil.quote(name)
            + ",\"targetPackage\":" + TemplateModel.JsonUtil.quote(targetPackage)
            + ",\"active\":" + active
            + ",\"startedAtMs\":" + startedAtMs
            + ",\"finishedAtMs\":" + finishedAtMs
            + ",\"screenCount\":" + screens.size()
            + ",\"actionCount\":" + actions.size()
            + ",\"screens\":" + screensSb
            + ",\"recordedActions\":" + actionsSb
            + ",\"suggestedSteps\":" + suggestedSb
            + "}";
    }
}
