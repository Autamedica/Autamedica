package com.autamedica.companion;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Pure-Java runtime registry for declarative templates (#1098).
 *
 * Allows creating, updating, deleting, exporting, and importing versioned templates
 * without recompiling APKs, while keeping built-in templates immutable.
 * Zero Android or org.json dependencies so full CRUD/persistence is unit-tested on the JVM.
 */
final class RuntimeTemplateRegistry {
    static final int SCHEMA_VERSION = 1;
    static final int MAX_STEPS = 60;
    private static final Pattern ID_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9_-]{1,63}$");
    private static final Pattern SEMVER_PATTERN = Pattern.compile("^\\d+\\.\\d+\\.\\d+$");

    interface Backend {
        void save(PersistedTemplate row);
        boolean delete(String templateId);
        List<PersistedTemplate> loadAll();
        int count();
    }

    interface DefinitionParser {
        TemplateModel.TemplateDefinition parse(String rawJson) throws Exception;
    }

    static final class PersistedTemplate {
        final String id;
        final String version;
        final String expectedPackage;
        final String executionMode;
        final String rawJson;
        final long createdAtMs;
        final long updatedAtMs;

        PersistedTemplate(
                String id,
                String version,
                String expectedPackage,
                String executionMode,
                String rawJson,
                long createdAtMs,
                long updatedAtMs) {
            this.id = TemplateModel.safe(id).trim();
            this.version = TemplateModel.safe(version).trim();
            this.expectedPackage = TemplateModel.safe(expectedPackage).trim();
            this.executionMode = TemplateModel.safe(executionMode).trim();
            this.rawJson = TemplateModel.safe(rawJson);
            this.createdAtMs = createdAtMs;
            this.updatedAtMs = updatedAtMs;
        }
    }

    static final class ImportItem {
        final TemplateModel.TemplateDefinition definition;
        final String rawJson;

        ImportItem(TemplateModel.TemplateDefinition definition, String rawJson) {
            this.definition = definition;
            this.rawJson = TemplateModel.safe(rawJson);
        }
    }

    static final class RegistryException extends RuntimeException {
        final int httpStatus;
        final String reason;

        RegistryException(int httpStatus, String reason, String message) {
            super(message);
            this.httpStatus = httpStatus;
            this.reason = reason;
        }
    }

    private final Object lock = new Object();
    private final Map<String, TemplateModel.TemplateDefinition> templates = new LinkedHashMap<>();
    private Backend backend;

    void registerBuiltIn(TemplateModel.TemplateDefinition def) {
        if (def == null) return;
        validateDefinition(def);
        synchronized (lock) {
            templates.put(def.id, def.withPersistenceMetadata(true, 0L, 0L, def.rawDefinitionJson));
        }
    }

    int attachBackend(Backend persistence, DefinitionParser parser) {
        synchronized (lock) {
            this.backend = persistence;
            if (persistence == null || parser == null) return 0;
            int loaded = 0;
            for (PersistedTemplate row : persistence.loadAll()) {
                if (row == null || row.id.isEmpty()) continue;
                TemplateModel.TemplateDefinition existing = templates.get(row.id);
                if (existing != null && existing.builtIn) continue;
                try {
                    TemplateModel.TemplateDefinition parsed = parser.parse(row.rawJson);
                    validateDefinition(parsed);
                    templates.put(
                        parsed.id,
                        parsed.withPersistenceMetadata(false, row.createdAtMs, row.updatedAtMs, row.rawJson)
                    );
                    loaded++;
                } catch (Exception ignored) {
                    // Skip malformed historical rows cleanly without crashing bridge boot.
                }
            }
            return loaded;
        }
    }

    TemplateModel.TemplateDefinition create(
            TemplateModel.TemplateDefinition def,
            String rawJson,
            boolean overwrite,
            long nowMs) {
        validateDefinition(def);
        synchronized (lock) {
            TemplateModel.TemplateDefinition existing = templates.get(def.id);
            if (existing != null) {
                if (existing.builtIn) {
                    throw new RegistryException(403, "builtin_immutable",
                        "Built-in template '" + def.id + "' cannot be overwritten.");
                }
                if (!overwrite) {
                    throw new RegistryException(409, "template_exists",
                        "Template '" + def.id + "' already exists. Use PUT or overwrite=true.");
                }
            }
            long createdAt = existing != null ? existing.createdAtMs : nowMs;
            String storedRaw = TemplateModel.safe(rawJson);
            TemplateModel.TemplateDefinition persisted =
                def.withPersistenceMetadata(false, createdAt, nowMs, storedRaw);
            templates.put(persisted.id, persisted);
            if (backend != null) {
                backend.save(new PersistedTemplate(
                    persisted.id, persisted.version, persisted.expectedPackage,
                    persisted.executionMode, storedRaw, createdAt, nowMs
                ));
            }
            return persisted;
        }
    }

    TemplateModel.TemplateDefinition update(
            String id,
            TemplateModel.TemplateDefinition def,
            String rawJson,
            long nowMs) {
        String safeId = TemplateModel.safe(id).trim();
        if (def == null) {
            throw new RegistryException(400, "invalid_template", "Template definition is required.");
        }
        if (!safeId.equals(def.id)) {
            throw new RegistryException(400, "template_id_mismatch",
                "Path id '" + safeId + "' does not match body id '" + def.id + "'.");
        }
        validateDefinition(def);
        synchronized (lock) {
            TemplateModel.TemplateDefinition existing = templates.get(safeId);
            if (existing == null) {
                throw new RegistryException(404, "template_not_found",
                    "Template '" + safeId + "' does not exist.");
            }
            if (existing.builtIn) {
                throw new RegistryException(403, "builtin_immutable",
                    "Built-in template '" + safeId + "' cannot be modified.");
            }
            String storedRaw = TemplateModel.safe(rawJson);
            TemplateModel.TemplateDefinition persisted =
                def.withPersistenceMetadata(false, existing.createdAtMs, nowMs, storedRaw);
            templates.put(persisted.id, persisted);
            if (backend != null) {
                backend.save(new PersistedTemplate(
                    persisted.id, persisted.version, persisted.expectedPackage,
                    persisted.executionMode, storedRaw, existing.createdAtMs, nowMs
                ));
            }
            return persisted;
        }
    }

    boolean delete(String id) {
        String safeId = TemplateModel.safe(id).trim();
        synchronized (lock) {
            TemplateModel.TemplateDefinition existing = templates.get(safeId);
            if (existing == null) {
                throw new RegistryException(404, "template_not_found",
                    "Template '" + safeId + "' does not exist.");
            }
            if (existing.builtIn) {
                throw new RegistryException(403, "builtin_immutable",
                    "Built-in template '" + safeId + "' cannot be deleted.");
            }
            templates.remove(safeId);
            if (backend != null) {
                backend.delete(safeId);
            }
            return true;
        }
    }

    TemplateModel.TemplateDefinition get(String id) {
        String safeId = TemplateModel.safe(id).trim();
        synchronized (lock) {
            return templates.get(safeId);
        }
    }

    List<TemplateModel.TemplateDefinition> listAll() {
        synchronized (lock) {
            return new ArrayList<>(templates.values());
        }
    }

    int runtimeCount() {
        synchronized (lock) {
            int count = 0;
            for (TemplateModel.TemplateDefinition def : templates.values()) {
                if (!def.builtIn) count++;
            }
            return count;
        }
    }

    int totalCount() {
        synchronized (lock) {
            return templates.size();
        }
    }

    String listJson() {
        List<TemplateModel.TemplateDefinition> defs = listAll();
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < defs.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(defs.get(i).toSummaryJson());
        }
        sb.append(']');
        return "{\"ok\":true,\"count\":" + defs.size()
            + ",\"runtimeCount\":" + runtimeCount()
            + ",\"templates\":" + sb + "}";
    }

    String getDetailJson(String id) {
        TemplateModel.TemplateDefinition def = get(id);
        if (def == null) {
            throw new RegistryException(404, "template_not_found",
                "Template '" + TemplateModel.safe(id).trim() + "' does not exist.");
        }
        String raw = def.rawDefinitionJson.isEmpty() ? def.toSummaryJson() : def.rawDefinitionJson;
        return "{\"ok\":true,\"template\":" + def.toSummaryJson()
            + ",\"definition\":" + raw + "}";
    }

    String exportJson(String optionalId) {
        String filter = TemplateModel.safe(optionalId).trim();
        List<TemplateModel.TemplateDefinition> selected = new ArrayList<>();
        synchronized (lock) {
            if (!filter.isEmpty()) {
                TemplateModel.TemplateDefinition one = templates.get(filter);
                if (one == null) {
                    throw new RegistryException(404, "template_not_found",
                        "Template '" + filter + "' does not exist.");
                }
                selected.add(one);
            } else {
                for (TemplateModel.TemplateDefinition def : templates.values()) {
                    if (!def.builtIn) selected.add(def);
                }
            }
        }
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < selected.size(); i++) {
            if (i > 0) sb.append(',');
            TemplateModel.TemplateDefinition d = selected.get(i);
            sb.append(d.rawDefinitionJson.isEmpty() ? d.toSummaryJson() : d.rawDefinitionJson);
        }
        sb.append(']');
        return "{\"ok\":true,\"schemaVersion\":" + SCHEMA_VERSION
            + ",\"count\":" + selected.size()
            + ",\"templates\":" + sb + "}";
    }

    String importAll(List<ImportItem> items, boolean overwrite, long nowMs) {
        if (items == null || items.isEmpty()) {
            throw new RegistryException(400, "empty_import", "Import requires a non-empty templates array.");
        }
        // Fail-closed validation pass before mutating registry/storage.
        for (ImportItem item : items) {
            if (item == null || item.definition == null) {
                throw new RegistryException(400, "invalid_template", "Null template entry in import.");
            }
            validateDefinition(item.definition);
        }

        List<String> imported = new ArrayList<>();
        List<String> skipped = new ArrayList<>();
        List<String> errors = new ArrayList<>();
        for (ImportItem item : items) {
            try {
                create(item.definition, item.rawJson, overwrite, nowMs);
                imported.add(item.definition.id);
            } catch (RegistryException ex) {
                if (ex.httpStatus == 409) {
                    skipped.add(item.definition.id);
                } else {
                    errors.add(item.definition.id + ":" + ex.reason);
                }
            }
        }
        return "{\"ok\":" + errors.isEmpty()
            + ",\"imported\":" + TemplateModel.JsonUtil.stringList(imported)
            + ",\"skipped\":" + TemplateModel.JsonUtil.stringList(skipped)
            + ",\"errors\":" + TemplateModel.JsonUtil.stringList(errors)
            + ",\"runtimeCount\":" + runtimeCount()
            + "}";
    }

    static void validateDefinition(TemplateModel.TemplateDefinition def) {
        if (def == null) {
            throw new RegistryException(400, "invalid_template", "Template definition is required.");
        }
        if (!ID_PATTERN.matcher(def.id).matches()) {
            throw new RegistryException(400, "invalid_template_id",
                "Template id must match ^[a-z0-9][a-z0-9_-]{1,63}$.");
        }
        if (!SEMVER_PATTERN.matcher(def.version).matches()) {
            throw new RegistryException(400, "invalid_template_version",
                "Template version must follow semver X.Y.Z.");
        }
        if (def.expectedPackage.trim().isEmpty()) {
            throw new RegistryException(400, "expected_package_required",
                "Template '" + def.id + "' requires non-empty expected_package.");
        }
        if (def.steps.isEmpty()) {
            throw new RegistryException(400, "steps_required",
                "Template '" + def.id + "' requires at least 1 step.");
        }
        if (def.steps.size() > MAX_STEPS) {
            throw new RegistryException(400, "too_many_steps",
                "Template max " + MAX_STEPS + " steps.");
        }
        for (int i = 0; i < def.steps.size(); i++) {
            TemplateModel.TemplateStep step = def.steps.get(i);
            if (step == null || step.id.trim().isEmpty()) {
                throw new RegistryException(400, "invalid_step_id", "Step " + i + " requires non-empty id.");
            }
            boolean needsLocator = step.action != TemplateModel.StepAction.SCROLL_FORWARD
                && step.action != TemplateModel.StepAction.SCROLL_BACKWARD
                && step.action != TemplateModel.StepAction.WAIT_WINDOW_CHANGE
                && step.action != TemplateModel.StepAction.BACK
                && step.action != TemplateModel.StepAction.OPEN_APP
                && step.action != TemplateModel.StepAction.OPEN_URL;
            if (needsLocator && !step.hasLocator() && !step.hasExplicitCoordinateFallback()) {
                throw new RegistryException(400, "step_locator_required",
                    "Step '" + step.id + "' requires selector, selector_any_of, or explicit fallback coordinates.");
            }
            if ((step.action == TemplateModel.StepAction.OPEN_APP
                    || step.action == TemplateModel.StepAction.OPEN_URL)
                    && step.value.trim().isEmpty()) {
                throw new RegistryException(400, "step_value_required",
                    "Step '" + step.id + "' requires non-empty value for " + step.action.name() + ".");
            }
            if (step.action == TemplateModel.StepAction.EXTRACT_TEXT && step.saveAs.isEmpty()) {
                throw new RegistryException(400, "save_as_required",
                    "Step '" + step.id + "' requires non-empty save_as for EXTRACT_TEXT.");
            }
        }
        if (def.isBatchMode()) {
            if (def.batchConfig == null
                    || def.batchConfig.itemSelector == null
                    || !def.batchConfig.itemSelector.hasAnyLocator()) {
                throw new RegistryException(400, "batch_item_selector_required",
                    "batch_items template requires batch_config.item_selector.");
            }
        }
    }
}
