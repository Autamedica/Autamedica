package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Pure-Java data model for declarative accessibility element templates (#1090).
 * Zero Android or org.json dependencies so all core engine logic is unit-tested on the JVM.
 */
final class TemplateModel {
    private TemplateModel() {}

    enum StepAction {
        CLICK,
        LONG_CLICK,
        SCROLL_FORWARD,
        SCROLL_BACKWARD,
        SET_TEXT,
        WAIT_APPEAR,
        WAIT_DISAPPEAR,
        WAIT_WINDOW_CHANGE,
        ASSERT_STATE
    }

    enum ResolutionStatus {
        OK,
        NOT_FOUND,
        AMBIGUOUS,
        VALIDATION_FAILED
    }

    static final class UiNode {
        final String path;
        final String packageName;
        final String className;
        final String viewId;
        final String text;
        final String contentDesc;
        final String hint;
        final String stateDesc;
        final int[] bounds;
        final boolean visible;
        final boolean enabled;
        final boolean clickable;
        final boolean longClickable;
        final boolean editable;
        final boolean checkable;
        final boolean checked;
        final boolean selected;
        final boolean scrollable;
        final boolean password;
        final String subtitle;
        final boolean hasGroupMarker;

        UiNode(
                String path,
                String packageName,
                String className,
                String viewId,
                String text,
                String contentDesc,
                String hint,
                String stateDesc,
                int[] bounds,
                boolean visible,
                boolean enabled,
                boolean clickable,
                boolean longClickable,
                boolean editable,
                boolean checkable,
                boolean checked,
                boolean selected,
                boolean scrollable,
                boolean password,
                String subtitle,
                boolean hasGroupMarker) {
            this.path = safe(path);
            this.packageName = safe(packageName);
            this.className = safe(className);
            this.viewId = safe(viewId);
            this.text = safe(text);
            this.contentDesc = safe(contentDesc);
            this.hint = safe(hint);
            this.stateDesc = safe(stateDesc);
            this.bounds = (bounds != null && bounds.length == 4)
                ? new int[]{bounds[0], bounds[1], bounds[2], bounds[3]}
                : new int[]{0, 0, 0, 0};
            this.visible = visible;
            this.enabled = enabled;
            this.clickable = clickable;
            this.longClickable = longClickable;
            this.editable = editable;
            this.checkable = checkable;
            this.checked = checked;
            this.selected = selected;
            this.scrollable = scrollable;
            this.password = password;
            this.subtitle = safe(subtitle);
            this.hasGroupMarker = hasGroupMarker;
        }

        boolean hasBounds() {
            return bounds[2] > bounds[0] && bounds[3] > bounds[1];
        }

        float centerX() {
            return (bounds[0] + bounds[2]) * 0.5f;
        }

        float centerY() {
            return (bounds[1] + bounds[3]) * 0.5f;
        }
    }

    static final class Selector {
        final String viewId;
        final String textEquals;
        final String textContains;
        final String contentDescContains;
        final String className;
        final Boolean requireVisible;
        final Boolean requireEnabled;
        final Boolean requireSelected;
        final Boolean requireChecked;
        final String subtitleContains;

        Selector(
                String viewId,
                String textEquals,
                String textContains,
                String contentDescContains,
                String className,
                Boolean requireVisible,
                Boolean requireEnabled,
                Boolean requireSelected,
                Boolean requireChecked,
                String subtitleContains) {
            this.viewId = safe(viewId);
            this.textEquals = safe(textEquals);
            this.textContains = safe(textContains);
            this.contentDescContains = safe(contentDescContains);
            this.className = safe(className);
            this.requireVisible = requireVisible;
            this.requireEnabled = requireEnabled;
            this.requireSelected = requireSelected;
            this.requireChecked = requireChecked;
            this.subtitleContains = safe(subtitleContains);
        }

        boolean hasAnyLocator() {
            return !viewId.isEmpty() || !textEquals.isEmpty() || !textContains.isEmpty()
                || !contentDescContains.isEmpty() || !className.isEmpty();
        }

        static Builder builder() {
            return new Builder();
        }

        static final class Builder {
            private String viewId = "";
            private String textEquals = "";
            private String textContains = "";
            private String contentDescContains = "";
            private String className = "";
            private Boolean requireVisible = Boolean.TRUE;
            private Boolean requireEnabled;
            private Boolean requireSelected;
            private Boolean requireChecked;
            private String subtitleContains = "";

            Builder viewId(String v) { this.viewId = safe(v); return this; }
            Builder textEquals(String v) { this.textEquals = safe(v); return this; }
            Builder textContains(String v) { this.textContains = safe(v); return this; }
            Builder contentDescContains(String v) { this.contentDescContains = safe(v); return this; }
            Builder className(String v) { this.className = safe(v); return this; }
            Builder requireVisible(Boolean v) { this.requireVisible = v; return this; }
            Builder requireEnabled(Boolean v) { this.requireEnabled = v; return this; }
            Builder requireSelected(Boolean v) { this.requireSelected = v; return this; }
            Builder requireChecked(Boolean v) { this.requireChecked = v; return this; }
            Builder subtitleContains(String v) { this.subtitleContains = safe(v); return this; }

            Selector build() {
                return new Selector(
                    viewId, textEquals, textContains, contentDescContains, className,
                    requireVisible, requireEnabled, requireSelected, requireChecked, subtitleContains
                );
            }
        }
    }

    static final class TemplateStep {
        final String id;
        final StepAction action;
        final Selector selector;
        final String value;
        final long timeoutMs;
        final boolean irreversible;
        final Float fallbackX;
        final Float fallbackY;

        TemplateStep(
                String id,
                StepAction action,
                Selector selector,
                String value,
                long timeoutMs,
                boolean irreversible,
                Float fallbackX,
                Float fallbackY) {
            this.id = safe(id);
            this.action = action == null ? StepAction.ASSERT_STATE : action;
            this.selector = selector;
            this.value = safe(value);
            this.timeoutMs = Math.max(0L, Math.min(30_000L, timeoutMs));
            this.irreversible = irreversible;
            this.fallbackX = fallbackX;
            this.fallbackY = fallbackY;
        }

        boolean hasExplicitCoordinateFallback() {
            return fallbackX != null && fallbackY != null;
        }
    }

    static final class TemplateDefinition {
        final String id;
        final String version;
        final String expectedPackage;
        final String description;
        final List<TemplateStep> steps;

        TemplateDefinition(
                String id,
                String version,
                String expectedPackage,
                String description,
                List<TemplateStep> steps) {
            this.id = safe(id);
            this.version = safe(version);
            this.expectedPackage = safe(expectedPackage);
            this.description = safe(description);
            this.steps = steps == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(steps));
        }

        String toSummaryJson() {
            return "{\"id\":" + JsonUtil.quote(id)
                + ",\"version\":" + JsonUtil.quote(version)
                + ",\"expectedPackage\":" + JsonUtil.quote(expectedPackage)
                + ",\"description\":" + JsonUtil.quote(description)
                + ",\"stepCount\":" + steps.size()
                + "}";
        }
    }

    static final class StepOutcome {
        final int stepIndex;
        final String stepId;
        final StepAction action;
        final ResolutionStatus status;
        final String message;
        final String matchedText;
        final String matchedViewId;
        final boolean usedCoordinateFallback;
        final long elapsedMs;

        StepOutcome(
                int stepIndex,
                String stepId,
                StepAction action,
                ResolutionStatus status,
                String message,
                String matchedText,
                String matchedViewId,
                boolean usedCoordinateFallback,
                long elapsedMs) {
            this.stepIndex = stepIndex;
            this.stepId = safe(stepId);
            this.action = action;
            this.status = status;
            this.message = safe(message);
            this.matchedText = safe(matchedText);
            this.matchedViewId = safe(matchedViewId);
            this.usedCoordinateFallback = usedCoordinateFallback;
            this.elapsedMs = elapsedMs;
        }

        String statusCode() {
            switch (status) {
                case OK: return "ok";
                case NOT_FOUND: return "not_found";
                case AMBIGUOUS: return "ambiguous";
                case VALIDATION_FAILED:
                default: return "validation_failed";
            }
        }

        String toJson() {
            String redactedMatch = matchedText.isEmpty() ? "" : "[redacted:len=" + matchedText.length() + "]";
            return "{\"stepIndex\":" + stepIndex
                + ",\"stepId\":" + JsonUtil.quote(stepId)
                + ",\"action\":" + JsonUtil.quote(action == null ? "" : action.name().toLowerCase(Locale.ROOT))
                + ",\"status\":" + JsonUtil.quote(statusCode())
                + ",\"message\":" + JsonUtil.quote(message)
                + ",\"matchedText\":" + JsonUtil.quote(redactedMatch)
                + ",\"matchedViewId\":" + JsonUtil.quote(matchedViewId)
                + ",\"usedCoordinateFallback\":" + usedCoordinateFallback
                + ",\"elapsedMs\":" + elapsedMs
                + "}";
        }
    }

    static String safe(String value) {
        return value == null ? "" : value;
    }

    static final class JsonUtil {
        private JsonUtil() {}

        static String quote(String raw) {
            if (raw == null) return "null";
            StringBuilder out = new StringBuilder(raw.length() + 2);
            out.append('"');
            for (int i = 0; i < raw.length(); i++) {
                char c = raw.charAt(i);
                if (c == '\\' || c == '"') {
                    out.append('\\').append(c);
                } else if (c == '\r') {
                    out.append("\\r");
                } else if (c == '\n') {
                    out.append("\\n");
                } else if (c == '\t') {
                    out.append("\\t");
                } else if (c < 0x20) {
                    out.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                } else {
                    out.append(c);
                }
            }
            out.append('"');
            return out.toString();
        }

        static String intArray(int[] arr) {
            if (arr == null) return "[]";
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < arr.length; i++) {
                if (i > 0) sb.append(',');
                sb.append(arr[i]);
            }
            return sb.append(']').toString();
        }

        static String stringList(List<String> items) {
            if (items == null) return "[]";
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < items.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(quote(items.get(i)));
            }
            return sb.append(']').toString();
        }
    }
}
