package com.autamedica.companion;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Pure-Java thread-safe multi-screen Audit/Study session recorder (#1098).
 * Strictly delegates every snapshot to ElementSelectorResolver.captureStudyTree()
 * so PII redaction is fail-closed across every app and screen.
 */
final class StudySessionRecorder {
    static final int MAX_SCREENS = 40;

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

    private final Object lock = new Object();
    private String sessionId = "";
    private String name = "";
    private String targetPackage = "";
    private boolean active;
    private long startedAtMs;
    private long finishedAtMs;
    private final List<ScreenSnapshot> screens = new ArrayList<>();

    String startSession(String sessionName, String pkg, long nowMs) {
        synchronized (lock) {
            sessionId = "study-" + UUID.randomUUID().toString().substring(0, 8);
            name = TemplateModel.safe(sessionName).trim();
            targetPackage = TemplateModel.safe(pkg).trim();
            active = true;
            startedAtMs = nowMs;
            finishedAtMs = 0L;
            screens.clear();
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
                + ",\"screen\":" + snapshot.toJson()
                + "}";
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

    private String toJsonLocked() {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < screens.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(screens.get(i).toJson());
        }
        sb.append(']');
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
            + ",\"screens\":" + sb
            + "}";
    }
}
