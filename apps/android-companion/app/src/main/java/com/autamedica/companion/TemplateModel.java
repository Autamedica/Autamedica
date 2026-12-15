package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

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
        ASSERT_STATE,
        BACK,
        OPEN_APP,
        OPEN_URL,
        EXTRACT_TEXT
    }

    enum OnFailurePolicy {
        PAUSE_RUN,
        SKIP_ITEM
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
        final List<Selector> selectorAnyOf;
        final List<Selector> preAssertAnyOf;
        final Selector postAssertGone;
        final OnFailurePolicy onPreconditionFail;
        final String saveAs;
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
            this(
                id, action, selector, Collections.emptyList(), Collections.emptyList(),
                null, OnFailurePolicy.PAUSE_RUN, "", value, timeoutMs, irreversible, fallbackX, fallbackY
            );
        }

        TemplateStep(
                String id,
                StepAction action,
                Selector selector,
                List<Selector> selectorAnyOf,
                List<Selector> preAssertAnyOf,
                Selector postAssertGone,
                OnFailurePolicy onPreconditionFail,
                String value,
                long timeoutMs,
                boolean irreversible,
                Float fallbackX,
                Float fallbackY) {
            this(
                id, action, selector, selectorAnyOf, preAssertAnyOf, postAssertGone,
                onPreconditionFail, "", value, timeoutMs, irreversible, fallbackX, fallbackY
            );
        }

        TemplateStep(
                String id,
                StepAction action,
                Selector selector,
                List<Selector> selectorAnyOf,
                List<Selector> preAssertAnyOf,
                Selector postAssertGone,
                OnFailurePolicy onPreconditionFail,
                String saveAs,
                String value,
                long timeoutMs,
                boolean irreversible,
                Float fallbackX,
                Float fallbackY) {
            this.id = safe(id);
            this.action = action == null ? StepAction.ASSERT_STATE : action;
            this.selector = selector;
            this.selectorAnyOf = selectorAnyOf == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(selectorAnyOf));
            this.preAssertAnyOf = preAssertAnyOf == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(preAssertAnyOf));
            this.postAssertGone = postAssertGone;
            this.onPreconditionFail = onPreconditionFail == null
                ? OnFailurePolicy.PAUSE_RUN
                : onPreconditionFail;
            this.saveAs = safe(saveAs).trim();
            this.value = safe(value);
            this.timeoutMs = Math.max(0L, Math.min(30_000L, timeoutMs));
            this.irreversible = irreversible;
            this.fallbackX = fallbackX;
            this.fallbackY = fallbackY;
        }

        boolean hasLocator() {
            if (selector != null && selector.hasAnyLocator()) return true;
            for (Selector alt : selectorAnyOf) {
                if (alt != null && alt.hasAnyLocator()) return true;
            }
            return false;
        }

        List<Selector> effectiveSelectors() {
            if (!selectorAnyOf.isEmpty()) return selectorAnyOf;
            if (selector != null) return Collections.singletonList(selector);
            return Collections.emptyList();
        }

        boolean hasExplicitCoordinateFallback() {
            return fallbackX != null && fallbackY != null;
        }
    }

    static final class BatchConfig {
        final Selector itemSelector;
        final int batchSize;
        final int maxScrolls;
        final boolean requireGroupOnly;
        final List<String> defaultExclusions;
        final String dedupScope;
        final List<TemplateStep> cleanupSteps;

        BatchConfig(
                Selector itemSelector,
                int batchSize,
                int maxScrolls,
                boolean requireGroupOnly,
                List<String> defaultExclusions,
                String dedupScope,
                List<TemplateStep> cleanupSteps) {
            this.itemSelector = itemSelector;
            this.batchSize = Math.max(1, Math.min(50, batchSize));
            this.maxScrolls = Math.max(0, Math.min(60, maxScrolls));
            this.requireGroupOnly = requireGroupOnly;
            List<String> ex = new ArrayList<>();
            if (defaultExclusions != null) {
                for (String token : defaultExclusions) {
                    String trimmed = safe(token).trim();
                    if (!trimmed.isEmpty()) ex.add(trimmed);
                }
            }
            this.defaultExclusions = Collections.unmodifiableList(ex);
            this.dedupScope = safe(dedupScope).trim();
            this.cleanupSteps = cleanupSteps == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(cleanupSteps));
        }
    }

    static final class TemplateDefinition {
        static final String MODE_DECLARATIVE_STEPS = "declarative_steps";
        static final String MODE_BATCH_ITEMS = "batch_items";

        final String id;
        final String version;
        final String expectedPackage;
        final String description;
        final List<TemplateStep> steps;
        final String executionMode;
        final Map<String, String> defaultVariables;
        final BatchConfig batchConfig;
        final boolean builtIn;
        final long createdAtMs;
        final long updatedAtMs;
        final String rawDefinitionJson;

        TemplateDefinition(
                String id,
                String version,
                String expectedPackage,
                String description,
                List<TemplateStep> steps) {
            this(
                id, version, expectedPackage, description, steps,
                MODE_DECLARATIVE_STEPS, Collections.emptyMap(), null, false, 0L, 0L, ""
            );
        }

        TemplateDefinition(
                String id,
                String version,
                String expectedPackage,
                String description,
                List<TemplateStep> steps,
                String executionMode,
                Map<String, String> defaultVariables,
                BatchConfig batchConfig,
                boolean builtIn,
                long createdAtMs,
                long updatedAtMs,
                String rawDefinitionJson) {
            this.id = safe(id);
            this.version = safe(version);
            this.expectedPackage = safe(expectedPackage);
            this.description = safe(description);
            this.steps = steps == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(steps));
            String mode = safe(executionMode).trim().toLowerCase(Locale.ROOT);
            this.executionMode = MODE_BATCH_ITEMS.equals(mode) ? MODE_BATCH_ITEMS : MODE_DECLARATIVE_STEPS;
            this.defaultVariables = defaultVariables == null
                ? Collections.emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(defaultVariables));
            this.batchConfig = batchConfig;
            this.builtIn = builtIn;
            this.createdAtMs = createdAtMs;
            this.updatedAtMs = updatedAtMs;
            this.rawDefinitionJson = safe(rawDefinitionJson);
        }

        TemplateDefinition withPersistenceMetadata(boolean isBuiltIn, long createdMs, long updatedMs, String rawJson) {
            return new TemplateDefinition(
                id, version, expectedPackage, description, steps,
                executionMode, defaultVariables, batchConfig,
                isBuiltIn, createdMs, updatedMs, rawJson
            );
        }

        boolean isBatchMode() {
            return MODE_BATCH_ITEMS.equals(executionMode);
        }

        String toSummaryJson() {
            return "{\"id\":" + JsonUtil.quote(id)
                + ",\"version\":" + JsonUtil.quote(version)
                + ",\"expectedPackage\":" + JsonUtil.quote(expectedPackage)
                + ",\"description\":" + JsonUtil.quote(description)
                + ",\"executionMode\":" + JsonUtil.quote(executionMode)
                + ",\"source\":" + JsonUtil.quote(builtIn ? "builtin" : "runtime")
                + ",\"stepCount\":" + steps.size()
                + ",\"createdAtMs\":" + createdAtMs
                + ",\"updatedAtMs\":" + updatedAtMs
                + "}";
        }
    }

    static final class ChainPhase {
        final String phaseId;
        final String templateId;
        final TemplateDefinition inlineDefinition;
        final String openPackage;
        final Map<String, String> inputBindings;
        final List<String> exportVariables;
        final boolean requiresExplicitAuthorization;
        final int batchSizeOverride;
        final List<String> extraExclusions;
        final long launchTimeoutMs;

        ChainPhase(
                String phaseId,
                String templateId,
                TemplateDefinition inlineDefinition,
                String openPackage,
                Map<String, String> inputBindings,
                List<String> exportVariables,
                boolean requiresExplicitAuthorization,
                int batchSizeOverride,
                List<String> extraExclusions,
                long launchTimeoutMs) {
            this.phaseId = safe(phaseId).trim();
            this.templateId = safe(templateId).trim();
            this.inlineDefinition = inlineDefinition;
            this.openPackage = safe(openPackage).trim();
            this.inputBindings = inputBindings == null
                ? Collections.emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(inputBindings));
            List<String> exports = new ArrayList<>();
            if (exportVariables != null) {
                for (String key : exportVariables) {
                    String trimmed = safe(key).trim();
                    if (!trimmed.isEmpty()) exports.add(trimmed);
                }
            }
            this.exportVariables = Collections.unmodifiableList(exports);
            this.requiresExplicitAuthorization = requiresExplicitAuthorization;
            this.batchSizeOverride = batchSizeOverride;
            List<String> ex = new ArrayList<>();
            if (extraExclusions != null) {
                for (String item : extraExclusions) {
                    String trimmed = safe(item).trim();
                    if (!trimmed.isEmpty()) ex.add(trimmed);
                }
            }
            this.extraExclusions = Collections.unmodifiableList(ex);
            this.launchTimeoutMs = Math.max(500L, Math.min(30_000L, launchTimeoutMs > 0L ? launchTimeoutMs : 5_000L));
        }
    }

    static final class ChainDefinition {
        final String id;
        final String version;
        final String description;
        final List<ChainPhase> phases;
        final Map<String, String> initialVariables;

        ChainDefinition(
                String id,
                String version,
                String description,
                List<ChainPhase> phases,
                Map<String, String> initialVariables) {
            this.id = safe(id).trim();
            this.version = safe(version).trim().isEmpty() ? "1.0.0" : safe(version).trim();
            this.description = safe(description);
            this.phases = phases == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(phases));
            this.initialVariables = initialVariables == null
                ? Collections.emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(initialVariables));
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

    static String normalizeMatchText(String raw) {
        String s = safe(raw).trim().toLowerCase(Locale.ROOT);
        if (s.isEmpty()) return "";
        StringBuilder out = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case 'á': case 'à': case 'ä': case 'â': case 'ã': case 'å': out.append('a'); break;
                case 'é': case 'è': case 'ë': case 'ê': out.append('e'); break;
                case 'í': case 'ì': case 'ï': case 'î': out.append('i'); break;
                case 'ó': case 'ò': case 'ö': case 'ô': case 'õ': out.append('o'); break;
                case 'ú': case 'ù': case 'ü': case 'û': out.append('u'); break;
                case 'ñ': out.append('n'); break;
                case 'ç': out.append('c'); break;
                default: out.append(c); break;
            }
        }
        return out.toString();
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

        static String stringMap(Map<String, String> items) {
            if (items == null || items.isEmpty()) return "{}";
            StringBuilder sb = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<String, String> entry : items.entrySet()) {
                if (!first) sb.append(',');
                first = false;
                sb.append(quote(entry.getKey())).append(':').append(quote(entry.getValue()));
            }
            return sb.append('}').toString();
        }
    }
}
